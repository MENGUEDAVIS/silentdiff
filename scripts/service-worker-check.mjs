// Exercise a real worker replacement and a broken connection without disabling
// networking in the browser itself. The page contains only a synthetic marker.
/* global navigator, caches */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { argv } from "node:process";
import { URL } from "node:url";
import console from "node:console";
const [modulePath = "playwright", executablePath, engine = "webkit"] =
  argv.slice(2);
assert(["chromium", "webkit"].includes(engine));
const source = await readFile(
  new URL("../public/sw.js", import.meta.url),
  "utf8",
);
let revision = 1;
let available = true;
const server = createServer((req, res) => {
  if (!available) {
    req.socket.destroy();
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/sw.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(source + "\n// synthetic release " + revision);
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end("<main>synthetic-account</main>");
  }
});
const launcher = createRequire(import.meta.url)(modulePath)[engine];
const browser = await launcher.launch({
  executablePath: executablePath || undefined,
});
try {
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(origin + "/fr/app");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js", {
      updateViaCache: "none",
    });
  });
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.active,
  );
  await page.reload();
  assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
  revision++;
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.waiting,
  );
  await page.close();
  const next = await context.newPage();
  next.setDefaultTimeout(8000);
  await next.goto(origin + "/fr/app");
  await next.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return (
      !reg?.waiting &&
      reg?.active?.state === "activated" &&
      !!navigator.serviceWorker.controller
    );
  });
  available = false;
  const response = await next.reload();
  assert.equal(response?.status(), 503);
  assert.equal(response.headers()["cache-control"], "no-store");
  assert.doesNotMatch(await next.content(), /synthetic-account/);
  assert.deepEqual(await next.evaluate(() => caches.keys()), []);
  available = true;
  await next.reload();
  await next.getByText("synthetic-account").waitFor();
  console.log(engine, "worker replacement and network interruption OK");
} finally {
  server.close();
  server.closeAllConnections();
  await browser.close();
}
