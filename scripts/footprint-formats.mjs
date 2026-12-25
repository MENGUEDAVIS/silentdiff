// Offline comparison only. Never takes files or personal names as input.
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { createRequire } from "node:module";
import { argv } from "node:process";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import console from "node:console";
const [modulePath = "playwright", executablePath] = argv.slice(2);
const b = await createRequire(import.meta.url)(modulePath).chromium.launch({
  executablePath,
});
const cwd = await mkdtemp(join(tmpdir(), "footprint-"));
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const names = Array.from(
    { length: 131 },
    (_, i) =>
      [
        "WhatsApp",
        "MTN Cameroon",
        "Orange Money CM",
        "YouTube",
        "Google Drive",
        "X",
        "Canva",
        "Notion",
        "TikTok",
        "LinkedIn",
      ][i] || "Service " + i,
  );
  const render = async (names) =>
    p.setContent(
      "<style>body{font:18px/32px Arial;margin:0;padding:12px}div{break-inside:avoid}</style>" +
        names.map((n) => "<div>" + n + "</div>").join(""),
    );
  const extract = (tool, args, expected) => {
    const start = performance.now();
    const lines = execFileSync(tool, args, { cwd, encoding: "utf8" })
      .split(/\s*\n\s*/)
      .map((l) => l.trim())
      .filter(Boolean);
    console.log(
      args[0],
      lines.length,
      expected.filter((n) => lines.includes(n)).length,
      lines.filter((n) => !expected.includes(n)).length,
      Math.round(performance.now() - start) + "ms",
    );
    return lines;
  };
  await render(names);
  await p.pdf({ path: join(cwd, "list.pdf"), format: "A4" });
  extract("pdftotext", ["list.pdf", "-"], names);
  extract("pdftotext", ["-l", "1", "list.pdf", "-"], names);
  const found = [];
  for (const [start, end] of [
    [0, 20],
    [15, 35],
  ]) {
    await render(names.slice(start, end));
    const path = "frame" + start + ".png";
    await p.screenshot({ path: join(cwd, path) });
    found.push(
      ...extract(
        "tesseract",
        [path, "stdout", "--psm", "6"],
        names.slice(start, end),
      ),
    );
  }
  console.log("overlap", found.length - new Set(found).size);
  execFileSync("sips", ["-Z", "300", "frame0.png", "--out", "poor.png"], {
    cwd,
  });
  extract(
    "tesseract",
    ["poor.png", "stdout", "--psm", "6"],
    names.slice(0, 20),
  );
  await p.setContent(
    '<img src="data:image/png;base64,' +
      (await readFile(join(cwd, "frame0.png"))).toString("base64") +
      '">',
  );
  await p.pdf({ path: join(cwd, "image.pdf") });
  extract("pdftotext", ["image.pdf", "-"], names.slice(0, 20));
} finally {
  await b.close();
  await rm(cwd, { recursive: true });
}
