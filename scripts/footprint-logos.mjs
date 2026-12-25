// Rebuild with node scripts/footprint-logos.mjs after changing public/logos.
// Use the image processor already installed with Next.
import { createRequire } from "node:module";
import { readdir, writeFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const sharp = require(
  require.resolve("sharp", { paths: [require.resolve("next")] }),
);
const names = (await readdir("public/logos"))
  .filter((name) => /\.(png|svg)$/i.test(name) && name !== "google-sign-in.svg")
  .sort();
const size = 72,
  columns = 10;
const tiles = await Promise.all(
  names.map(async (name, i) => ({
    input: await sharp("public/logos/" + name, { density: 144 })
      .resize(size, size, { fit: "contain", background: "#0000" })
      .png()
      .toBuffer(),
    left: (i % columns) * size,
    top: Math.floor(i / columns) * size,
  })),
);
await sharp({
  create: {
    width: columns * size,
    height: Math.ceil(names.length / columns) * size,
    channels: 4,
    background: "#0000",
  },
})
  .composite(tiles)
  .webp({ quality: 90 })
  .toFile("src/components/footprint.webp");
await writeFile(
  "src/data/footprint-logos.json",
  JSON.stringify(
    { columns, paths: names.map((name) => "/logos/" + name) },
    null,
    2,
  ) + "\n",
);
