import { modelInput } from "@/domain/model-input";
import { createConnection } from "node:net";

// The worker is local, with no HTTP listener, document store or credentials.
// Wire format: one query followed by candidate passages, then float32 LE rows.
export async function embedReading(
  socketPath: string,
  texts: readonly string[],
): Promise<string[]> {
  const width = 384 * 4;
  const bytes = Buffer.alloc(width * texts.length);
  const socket = createConnection({ path: socketPath });
  const timer = setTimeout(
    () => socket.destroy(new Error("Embedding timeout")),
    8000,
  );
  try {
    socket.write(modelInput(texts) + "\n");
    let offset = 0;
    for await (const chunk of socket) {
      if (!Buffer.isBuffer(chunk) || offset + chunk.length > bytes.length)
        throw new Error("Unexpected vector payload");
      offset += chunk.copy(bytes, offset);
    }
    if (offset !== bytes.length) throw new Error("Missing vectors");
    return texts.map((_, i) => {
      const v = Array.from({ length: 384 }, (_, j) =>
        bytes.readFloatLE(i * width + 4 * j),
      );
      if (!v.every(Number.isFinite) || Math.abs(Math.hypot(...v) - 1) > 0.001)
        throw new Error("Invalid embedding");
      return JSON.stringify(v);
    });
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}
