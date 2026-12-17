import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { loadConfig } from "@/config";

// Only the opt-in diagnostics read a local file. Explicit environment values win.
export function loadScriptConfig() {
  const file = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
  return loadConfig({ ...file, ...process.env });
}
