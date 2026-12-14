import { lookup } from "node:dns/promises";
import { request } from "node:https";
import {
  isBlockedIpAddress,
  UnsafeUrlError,
  validateAndNormalizePublicUrl,
} from "@/domain/url";

const MAX_BYTES = 4 * 1024 * 1024;

export async function resolvePublicDocument(rawUrl: string) {
  const { canonicalUrl, hostname } = validateAndNormalizePublicUrl(rawUrl);
  const addresses = await lookup(hostname.replace(/^\[|\]$/g, ""), {
    all: true,
  });
  const first = addresses[0];
  if (!first || addresses.some(({ address }) => isBlockedIpAddress(address))) {
    throw new UnsafeUrlError(
      "URL_PRIVATE_IP_FORBIDDEN",
      "The host does not resolve exclusively to public IP addresses.",
    );
  }
  return { canonicalUrl, addresses, first };
}

// Keep the original TLS host but pin the connection to the validated answers.
// Each redirect goes back through validation and opens a fresh socket.
export async function requestPublicDocument(
  rawUrl: string,
  signal: AbortSignal,
): Promise<Response> {
  const { canonicalUrl, addresses, first } =
    await resolvePublicDocument(rawUrl);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const req = request(
      canonicalUrl,
      {
        signal,
        agent: false,
        lookup: (_host, options, done) =>
          options.all
            ? done(null, addresses)
            : done(null, first.address, first.family),
        headers: {
          "User-Agent": "SilentDiffMonitor/1.0",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
          "Accept-Encoding": "identity",
        },
      },
      (response) => {
        const status =
          response.statusCode &&
          response.statusCode >= 200 &&
          response.statusCode <= 599
            ? response.statusCode
            : 502;
        if (status !== 200) {
          const location = response.headers.location;
          response.destroy();
          resolve(
            new Response(null, {
              status,
              headers: location ? { location } : {},
            }),
          );
          return;
        }
        const type = response.headers["content-type"];
        if (
          (type &&
            !/^(text\/(html|plain)|application\/xhtml\+xml)(;|$)/i.test(
              type,
            )) ||
          (response.headers["content-encoding"] ?? "identity") !== "identity"
        ) {
          response.destroy();
          reject(new Error("The document is not supported text."));
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        response.on("error", reject);
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            response.destroy(new Error("Document size limit exceeded."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          if (!response.complete) reject(new Error("Incomplete response."));
          else resolve(new Response(Buffer.concat(chunks).toString("utf8")));
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}
