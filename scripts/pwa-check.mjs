/* global navigator, caches */
// Ephemeral profile against a local demo. Do not use a real account.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { argv } from "node:process";
import console from "node:console";
const [
  modulePath = "playwright",
  executablePath,
  port = "3177",
  engine = "chromium",
] = argv.slice(2);
assert(["chromium", "webkit"].includes(engine));
assert(/^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535);
const origin = `http://localhost:${port}`;
const launcher = createRequire(import.meta.url)(modulePath)[engine];
const browser = await launcher.launch({
  executablePath: executablePath || undefined,
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(origin + "/fr/login");
  await page.getByRole("button", { name: "Essayer la démo" }).click();
  await page.waitForURL(origin + "/fr/app");
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.active,
  );
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page.reload();
  assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
  await context.setOffline(true);
  const response = await page.reload();
  assert.equal(response?.status(), 503);
  assert.equal(response.headers()["cache-control"], "no-store");
  await page
    .getByText("Votre espace est inaccessible.", { exact: false })
    .waitFor();
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  await context.setOffline(false);
  await page.reload();
  await page.getByRole("button", { name: "Menu de navigation" }).waitFor();
  console.log("Service worker update check and offline recovery OK");
} finally {
  await browser.close();
}
