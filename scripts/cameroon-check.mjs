/* global document, innerWidth, navigator */
// Run only against the local QA instance on a disposable PostgreSQL database.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { argv } from "node:process";
import { mkdir } from "node:fs/promises";
import console from "node:console";
const [engine = "chromium", modulePath = "playwright", executablePath] =
  argv.slice(2);
assert(["chromium", "webkit"].includes(engine));
const browser = createRequire(import.meta.url)(modulePath)[engine];
const dir = ".reports/cameroon";
await mkdir(dir, { recursive: true });
const b = await browser.launch({ executablePath });
try {
  for (const locale of ["fr", "en"]) {
    const ctx = await b.newContext({ hasTouch: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            if (text.length > 50) document.body.dataset.copied = "yes";
          },
        },
      }),
    );
    for (const path of [
      locale === "fr" ? "cameroun" : "cameroon",
      "before-you-agree/compare",
    ]) {
      const guide = path.includes("compare");
      await page.setViewportSize({ width: 390, height: 844 });
      const response = await page.goto(
        "http://127.0.0.1:3177/" + locale + "/" + path,
      );
      assert.equal(response.status(), 200);
      await page.waitForTimeout(400);
      if (guide) {
        assert.equal(await page.locator("details").count(), 10);
        await page.locator("details summary").first().focus();
        await page.keyboard.press("Enter");
        await page.locator("details[open]").first().waitFor();
      } else {
        const search = page.getByRole("searchbox");
        await search.fill("MoMo");
        await page.waitForFunction(
          () =>
            Array.from(document.querySelectorAll("article")).filter(
              (a) => a.offsetWidth,
            ).length === 1,
        );
        await search.clear();
        await page.waitForFunction(
          () =>
            Array.from(document.querySelectorAll("article")).filter(
              (a) => a.offsetWidth,
            ).length === 6,
        );
      }
      for (const width of [320, 360, 375, 390, 412, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        for (const theme of ["light", "dark"]) {
          if (
            (await page.evaluate(
              () => document.documentElement.dataset.theme || "light",
            )) !== theme
          ) {
            const menu = page.locator(".mobile-menu-toggle");
            if (await menu.isVisible()) await menu.tap();
            await page.locator(".theme-toggle").first().click();
            if (
              (await menu.isVisible()) &&
              (await menu.getAttribute("aria-expanded")) === "true"
            )
              await menu.tap();
          }
          assert.equal(
            await page.evaluate(
              () => document.documentElement.dataset.theme || "light",
            ),
            theme,
          );
          await page.waitForTimeout(100);
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            locale + path + width + theme,
          );
          if ([320, 390, 1440].includes(width))
            await page.screenshot({
              path:
                dir +
                "/" +
                [
                  engine,
                  locale,
                  guide ? "guide" : "observatory",
                  width,
                  theme,
                ].join("-") +
                ".png",
            });
        }
      }
      await page.setViewportSize({ width: 375, height: 812 });
      if (guide) {
        await page
          .getByRole("button", { name: /Copier le modèle|Copy template/ })
          .tap();
        await page.locator("body[data-copied=yes]").waitFor();
      } else {
        const name = page.locator("input[name=name]");
        await name.fill("Test Cameroon");
        const result = page.waitForResponse((r) =>
          r.url().endsWith("/api/suggestions"),
        );
        await name
          .locator("xpath=ancestor::form")
          .locator("button")
          .last()
          .tap();
        assert.equal((await result).status(), 202);
      }
      console.log(engine, locale, path, "OK");
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
} finally {
  await b.close();
}
