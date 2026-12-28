import { createHash } from "node:crypto";
import { request } from "node:https";
import {
  createRemoteJWKSet,
  customFetch,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import { z } from "zod";
import { resolvePublicDocument } from "@/adapters/public-document";
import type { GoogleOAuthConfig } from "@/config";
import { validateAndNormalizePublicUrl } from "@/domain/url";
import type { Locale } from "@/i18n/messages";

// Fixed Google discovery metadata. Neither the browser nor a token chooses a server.
const AUTHORIZATION = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const CERTS = "https://www.googleapis.com/oauth2/v3/certs";

export interface GoogleIdentity {
  subject: string;
  email: string;
  name: string;
  picture: string | null;
  authoritative: boolean;
}

export interface GoogleChallenge {
  verifier: string;
  nonce: string;
}

export function authorizationUrl(
  client: GoogleOAuthConfig,
  challenge: GoogleChallenge,
  state: string,
  locale: Locale,
) {
  const url = new URL(AUTHORIZATION);
  url.search = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce: challenge.nonce,
    code_challenge: createHash("sha256")
      .update(challenge.verifier)
      .digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
    hl: locale,
  }).toString();
  return url;
}

// Pin the TLS connection to public DNS answers. Do not follow redirects or retry
// a token exchange. Only these two fixed HTTPS endpoints ever receive a request.
async function googleRequest(
  url: typeof TOKEN | typeof CERTS,
  signal: AbortSignal,
  body?: string,
) {
  const { addresses, first } = await resolvePublicDocument(url, signal);
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      {
        method: body ? "POST" : "GET",
        signal,
        agent: false,
        lookup: (_host, options, done) =>
          options.all
            ? done(null, addresses)
            : done(null, first.address, first.family),
        headers: {
          Accept: "application/json",
          ...(body
            ? {
                "Content-Type": "application/x-www-form-urlencoded",
                "Content-Length": Buffer.byteLength(body),
              }
            : {}),
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(new Error("Google request rejected."));
          return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > 128 * 1024)
            res.destroy(new Error("Google response too large."));
          else chunks.push(chunk);
        });
        res.on("end", () => {
          if (!res.complete) reject(new Error("Incomplete Google response."));
          else resolve(new Response(Buffer.concat(chunks).toString("utf8")));
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export class GoogleKeysUnavailable extends Error {}

const googleKeys = createRemoteJWKSet(new URL(CERTS), {
  [customFetch]: (_url, { signal }) =>
    googleRequest(CERTS, signal).catch(() => {
      throw new GoogleKeysUnavailable();
    }),
});

const claimsSchema = z.object({
  sub: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[\x21-\x7e]+$/),
  email: z.string().email().max(254),
  email_verified: z.literal(true),
  nonce: z.string(),
  hd: z.string().trim().min(1).optional(),
  azp: z.string().optional(),
  name: z.string().nullish(),
  picture: z.string().nullish(),
});

function profilePhoto(raw: string | null | undefined) {
  if (!raw || raw.length > 2048 || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    !/^lh\d+\.googleusercontent\.com$/.test(url.hostname) ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    url.href.length > 2048
  )
    return null;
  return validateAndNormalizePublicUrl(raw).canonicalUrl;
}

export async function verifyGoogleIdToken(
  token: string,
  clientId: string,
  nonce: string,
  keys: JWTVerifyGetKey = googleKeys,
  now = new Date(),
  androidClientId?: string,
): Promise<GoogleIdentity> {
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: clientId,
    requiredClaims: ["exp", "iat", "sub", "nonce"],
    currentDate: now,
    maxTokenAge: "10 minutes",
  });
  const claims = claimsSchema.parse(payload);
  if (
    claims.nonce !== nonce ||
    (androidClientId !== undefined
      ? claims.azp !== androidClientId || payload.aud !== clientId
      : (claims.azp !== undefined || Array.isArray(payload.aud)) &&
        claims.azp !== clientId)
  )
    throw new Error("Google identity does not match this request.");
  const email = claims.email.toLowerCase();
  return {
    subject: claims.sub,
    email,
    name: (
      claims.name?.replace(/\p{Cc}/gu, " ").trim() ||
      email.split("@")[0] ||
      "User"
    ).slice(0, 80),
    picture: profilePhoto(claims.picture),
    // For third-party mailboxes Google may only have verified ownership in the past.
    authoritative: email.endsWith("@gmail.com") || Boolean(claims.hd),
  };
}

export async function exchangeGoogleCode(
  client: GoogleOAuthConfig,
  code: string,
  challenge: GoogleChallenge,
  send = googleRequest,
  keys: JWTVerifyGetKey = googleKeys,
) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: client.clientId,
    client_secret: client.clientSecret,
    redirect_uri: client.redirectUri,
    code_verifier: challenge.verifier,
  });
  const response = await send(
    TOKEN,
    AbortSignal.timeout(10_000),
    body.toString(),
  );
  if (!response.ok) throw new Error("Google code exchange failed.");
  const raw: unknown = await response.json();
  const { id_token } = z
    .object({ id_token: z.string().min(1).max(16384) })
    .parse(raw);
  return verifyGoogleIdToken(id_token, client.clientId, challenge.nonce, keys);
}
