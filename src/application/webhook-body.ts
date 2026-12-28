export const MAX_WEBHOOK_BYTES = 1_048_576;

export function readWebhookBody(request: Request) {
  return readBoundedBody(request, MAX_WEBHOOK_BYTES);
}

export async function readBoundedBody(
  request: Request | Response,
  maxBytes: number,
): Promise<Buffer | null> {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readBoundedJson(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  const body = await readBoundedBody(request, maxBytes);
  if (!body) return null;
  try {
    return JSON.parse(body.toString("utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}
