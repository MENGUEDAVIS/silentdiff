import { isIP } from "node:net";
import { createHmac } from "node:crypto";
export function forwardedAddress(headers: Pick<Headers, "get">) {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
}
export function networkHash(request: Request, secret: string): string {
  const forwarded = forwardedAddress(request.headers);
  const address = forwarded || request.headers.get("x-real-ip")?.trim() || "";
  return createHmac("sha256", secret)
    .update(isIP(address) ? address : "unknown")
    .digest("hex");
}
