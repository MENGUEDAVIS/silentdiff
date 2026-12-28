/* global window, document, PageTransitionEvent */
// Run against a local demo only, with an ephemeral browser profile.
import { URL } from "node:url";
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
assert(/^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535);
const origin = `http://localhost:${port}`;
assert(["chromium", "webkit"].includes(engine));
const launcher = createRequire(import.meta.url)(modulePath)[engine];
const browser = await launcher.launch({
  executablePath: executablePath || undefined,
  ignoreDefaultArgs:
    engine === "chromium" ? ["--disable-back-forward-cache"] : undefined,
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  await page.goto(origin + "/fr/login");
  await page.getByRole("button", { name: "Essayer la démo" }).click();
  await page.waitForURL(origin + "/fr/app");
  const signOut = 'form[action="/api/auth/logout"] button';
  const menu = { name: "Menu de navigation" };
  await page.getByRole("button", menu).click();
  await page.locator(signOut).waitFor();
  // Browser engines may evict the cached page. Exercise both persisted events
  // explicitly as well as a real back navigation after the second tab logs out.
  const hidden = await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    return document.body.hidden;
  });
  assert.equal(hidden, true);
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    }),
  ]);
  await page.getByRole("button", menu).waitFor();
  const other = await context.newPage();
  await other.goto(origin + "/fr/app");
  await page.goto(origin + "/fr/docs");
  await other.getByRole("button", menu).click();
  await other.locator(signOut).click();
  await other.waitForURL(origin + "/fr");
  await page.bringToFront();
  await page.goBack();
  await page.waitForURL(origin + "/fr/login");
  assert.equal(await page.locator(signOut).count(), 0);
  await page.getByRole("button", { name: "Essayer la démo" }).waitFor();
  console.log("Shared device logout and back navigation OK");
} finally {
  await browser.close();
}
