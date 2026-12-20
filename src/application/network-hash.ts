import { isIP } from "node:net";
import { createHmac } from "node:crypto";
export function networkHash(request: Request, secret: string): string {
  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .at(-1)
    ?.trim();
  const address = forwarded || request.headers.get("x-real-ip")?.trim() || "";
  return createHmac("sha256", secret)
    .update(isIP(address) ? address : "unknown")
    .digest("hex");
}
