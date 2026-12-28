import { createHash, randomBytes } from "node:crypto";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import {
  authorizationUrl,
  exchangeGoogleCode,
  verifyGoogleIdToken,
} from "@/adapters/google-oidc";

const client = {
  clientId: "local.apps.googleusercontent.com",
  clientSecret: randomBytes(32).toString("hex"),
  redirectUri: "https://silentdiff.example/api/auth/google/callback",
};
const challenge = {
  nonce: randomBytes(32).toString("base64url"),
  verifier: randomBytes(32).toString("base64url"),
};

describe("Google ID token and server code exchange", () => {
  let privateKey: CryptoKey, keys: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    keys = createLocalJWKSet({
      keys: [
        { ...(await exportJWK(pair.publicKey)), kid: "local", alg: "RS256" },
      ],
    });
  });

  function signed(patch: Record<string, unknown> = {}, key = privateKey) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      iss: "https://accounts.google.com",
      sub: "stable-subject",
      aud: client.clientId,
      exp: now + 300,
      iat: now,
      nonce: challenge.nonce,
      email: "Reader@Example.test",
      email_verified: true,
      name: "Ada",
      ...patch,
    })
      .setProtectedHeader({ kid: "local", alg: "RS256" })
      .sign(key);
  }
  async function verify(patch: Record<string, unknown>) {
    return verifyGoogleIdToken(
      await signed(patch),
      client.clientId,
      challenge.nonce,
      keys,
    );
  }
  it("requests just identity and exchanges the code with the same server redirect URI and PKCE", async () => {
    const url = authorizationUrl(client, challenge, "request-state", "fr");
    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: client.clientId,
      response_type: "code",
      scope: "openid email profile",
      state: "request-state",
      nonce: challenge.nonce,
      hl: "fr",
      redirect_uri: client.redirectUri,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256")
        .update(challenge.verifier)
        .digest("base64url"),
    });
    expect(url.href).not.toContain(client.clientSecret);
    expect(url.href).not.toContain(challenge.verifier);
    const identity = await exchangeGoogleCode(
      client,
      "one-time-code",
      challenge,
      async (endpoint, signal, body) => {
        expect(endpoint).toBe("https://oauth2.googleapis.com/token");
        expect(signal.aborted).toBe(false);
        expect(Object.fromEntries(new URLSearchParams(body))).toEqual({
          code: "one-time-code",
          client_id: client.clientId,
          client_secret: client.clientSecret,
          redirect_uri: client.redirectUri,
          grant_type: "authorization_code",
          code_verifier: challenge.verifier,
        });
        return Response.json({
          id_token: await signed({
            hd: "example.test",
            picture: "https://lh3.googleusercontent.com/a/test=s96-c",
          }),
          access_token: "unused",
          refresh_token: "unused",
        });
      },
      keys,
    );
    expect(identity).toEqual({
      subject: "stable-subject",
      name: "Ada",
      email: "reader@example.test",
      picture: "https://lh3.googleusercontent.com/a/test=s96-c",
      authoritative: true,
    });
  });

  it("accepts only the configured Android presenter for the web audience and correct nonce", async () => {
    const android = "android.apps.googleusercontent.com";
    const mobile = async (patch: Record<string, unknown>) =>
      verifyGoogleIdToken(
        await signed(patch),
        client.clientId,
        challenge.nonce,
        keys,
        new Date(),
        android,
      );
    expect((await mobile({ azp: android })).subject).toBe("stable-subject");
    for (const patch of [
      {},
      { azp: client.clientId },
      { azp: android, aud: android },
      { azp: android, aud: [client.clientId, "other"] },
      { azp: android, nonce: "wrong" },
    ]) {
      await expect(mobile(patch)).rejects.toThrow();
    }
    await expect(verify({ azp: android })).rejects.toThrow();
  });

  it.each([
    ["wrong issuer", { iss: "https://id.example.test" }],
    ["wrong audience", { aud: "a-different-client" }],
    ["different authorized party", { azp: "a-different-client" }],
    [
      "multiple audiences without authorized party",
      { aud: [client.clientId, "other"] },
    ],
    ["expired", { exp: 100 }],
    ["absent exp", { exp: undefined }],
    ["issued in the future", { iat: Math.floor(Date.now() / 1000) + 600 }],
    ["too old", { iat: Math.floor(Date.now() / 1000) - 800 }],
    ["missing subject", { sub: "" }],
    ["missing nonce", { nonce: undefined }],
    ["nonce mismatch", { nonce: "wrong-state" }],
    ["missing address", { email: undefined }],
    ["missing verified flag", { email_verified: undefined }],
    ["unverified email", { email_verified: false }],
    ["non-boolean verification", { email_verified: "true" }],
  ] as const)("refuses %s", async (_, patch) => {
    await expect(verify(patch)).rejects.toThrow();
  });

  it("rejects a valid signature from another RSA key, even with the expected key ID", async () => {
    const other = await generateKeyPair("RS256");
    await expect(
      verifyGoogleIdToken(
        await signed({}, other.privateKey),
        client.clientId,
        challenge.nonce,
        keys,
      ),
    ).rejects.toThrow();
  });

  it("accepts Google's short issuer and distinguishes the authority for third-party addresses", async () => {
    expect(
      await verify({ iss: "accounts.google.com", name: undefined }),
    ).toMatchObject({ name: "reader", authoritative: false, picture: null });
    expect((await verify({ email: "reader@gmail.com" })).authoritative).toBe(
      true,
    );
  });

  it("keeps the account usable when optional profile details are absent or malformed", async () => {
    const profile = await verify({ name: null, picture: null });
    expect(profile).toMatchObject({ name: "reader", picture: null });
    expect(
      await verify({
        name: "Sam\u0000Lee",
        picture: "https://lh3.googleusercontent.com/a/" + "é".repeat(600),
      }),
    ).toMatchObject({ name: "Sam Lee", picture: null });
  });

  it.each([
    "http://lh3.googleusercontent.com/a/user",
    "https://127.0.0.1/photo",
    "https://lh3.googleusercontent.com.attacker.example/image",
    "https://lh3.googleusercontent.com:1234/a",
    "javascript:alert(1)",
  ])("discards an unexpected photo location %s", async (picture) => {
    expect((await verify({ picture })).picture).toBeNull();
  });
  it("fails closed on rejected exchanges, missing tokens and invalid JSON", async () => {
    for (const response of [
      new Response(null, { status: 403 }),
      Response.json({ access_token: "unused" }),
      new Response("not json"),
    ]) {
      await expect(
        exchangeGoogleCode(
          client,
          "code",
          challenge,
          async () => response,
          keys,
        ),
      ).rejects.toThrow();
    }
  });
});
