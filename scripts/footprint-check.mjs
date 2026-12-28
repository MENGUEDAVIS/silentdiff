/* global document, innerWidth, localStorage, sessionStorage, history, location */
// Against the local demo on loopback. Synthetic names only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { argv } from "node:process";
import { mkdir } from "node:fs/promises";
import console from "node:console";
const [
  engine = "chromium",
  modulePath = "playwright",
  executablePath,
  port = "3177",
] = argv.slice(2);
assert(/^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535);
assert(["chromium", "webkit"].includes(engine));
const browser = createRequire(import.meta.url)(modulePath)[engine];
await mkdir(".reports/footprint", { recursive: true });
const b = await browser.launch({ executablePath: executablePath || undefined });
try {
  const ctx = await b.newContext({
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const open = async (path) => {
    await p.goto(`http://127.0.0.1:${port}/` + path);
    await p.addStyleTag({ content: "nextjs-portal {display:none!important}" });
    await p.waitForTimeout(450);
  };
  const shot = async (file) => {
    await p.waitForTimeout(200);
    await p.screenshot({
      path: ".reports/footprint/" + engine + "-" + file + ".png",
    });
  };
  const btn = (name) => p.getByRole("button", { name });
  const width = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await open("fr");
  await shot("landing");
  await p.getByRole("link", { name: /Faire mon bilan/ }).click();
  await p.waitForURL("**/fr/footprint");
  await p.waitForLoadState("load");
  await p.waitForTimeout(600);
  const req = [];
  const record = (r) => req.push(r.resourceType());
  p.on("request", record);
  await p.locator("select").first().selectOption("CM");
  await btn("Orange Money CM").tap();
  await btn("MTN MoMo CM").tap();
  await btn("MTN Cameroon").tap();
  await btn("WhatsApp").tap();
  for (const w of [320, 360, 390, 412, 430, 768, 1024, 1440]) {
    await p.setViewportSize({ width: w, height: w === 320 ? 700 : 844 });
    await width();
    if ([320, 390, 1440].includes(w)) await shot("picker" + w);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("select").first().selectOption("CA");
  await p.getByRole("searchbox").fill("WhastApp");
  assert.equal(await btn("WhatsApp").getAttribute("aria-pressed"), "true");
  await btn(/Voir mon bilan/).tap();
  await width();
  assert.equal(await p.locator("blockquote").count(), 3);
  await shot("report");
  assert.equal(
    await p.locator('article a:not([rel~="noreferrer"])').count(),
    0,
  );
  const other = await ctx.newPage();
  await other.goto(p.url());
  assert(
    await other.getByRole("button", { name: /Voir mon bilan/ }).isDisabled(),
  );
  await other.close();
  await p.goBack();
  await p.getByRole("searchbox").waitFor();
  await p.getByRole("searchbox").fill("");
  await btn(/Ma sélection/).click();
  await p
    .locator("textarea")
    .fill(
      "Google Account\nwhatsapp.com\nSecretLocalTest\n" +
        Array.from({ length: 499 }, (_, i) => "Service " + i).join("\n"),
    );
  await btn("Ajouter à la liste").click();
  await width();
  assert.match(
    await p.locator("main [role=status]").first().innerText(),
    /500 .*Doublons : 1 .*écartées : 1/,
  );
  await shot("import");
  await btn("Corriger SecretLocalTest").click();
  await p.locator("textarea").fill("YouTube");
  await btn(/^Corriger$/).click();
  await p.getByRole("checkbox", { name: /YouTube/ }).check();
  await btn("Retirer YouTube").click();
  await btn(/Tout sélectionner/).click();
  await btn(/Voir mon bilan/).click();
  assert.equal(await p.locator("article").count(), 24);
  await btn("Effacer le bilan local").click();
  await btn("Effacer sur cet appareil").click();
  assert.equal(await btn(/Voir mon bilan/).isDisabled(), true);
  assert(
    !(
      await p.evaluate(() =>
        JSON.stringify([
          localStorage,
          sessionStorage,
          history.state,
          location.href,
        ]),
      )
    ).includes("SecretLocalTest"),
  );
  console.log(engine, req, errors);
  assert.deepEqual(req, []);
  p.off("request", record);
  await open("en/footprint");
  await p.locator("select").first().selectOption("CM");
  await p.locator(".theme-toggle").click();
  p.on("request", record);
  await ctx.setOffline(true);
  await btn("MTN Cameroon").focus();
  await p.keyboard.press("Space");
  await shot("dark");
  await btn(/View checkup/).click();
  assert.equal(await p.locator("blockquote").count(), 1);
  assert.deepEqual(req, []);
  await ctx.setOffline(false);
  await width();
  p.off("request", record);
  await open("fr/footprint");
  await p.locator("select").first().selectOption("CM");
  await btn("MTN MoMo CM").tap();
  await btn("WhatsApp").tap();
  await btn(/Voir mon bilan/).tap();
  const article = p
    .locator("article")
    .filter({ hasText: "MTN MoMo CM" })
    .first();
  const ask = article.getByText("Poser ma question", { exact: true });
  await ask.click();
  const prompt = article.locator("textarea");
  await prompt.waitFor();
  await p.setViewportSize({ width: 320, height: 750 });
  await width();
  await prompt.scrollIntoViewIfNeeded();
  await shot("question");
  let submissions = 0;
  const question = "Au Cameroun, comment contester un débit inconnu ?";
  await p.route("**/api/app/before-you-agree/inspect", async (route) => {
    submissions++;
    const data = route.request().postData() ?? "";
    assert(data.includes("MTN MoMo Cameroun") && data.includes(question));
    assert(!/WhatsApp|Orange Money|MTN Cameroon|SecretLocalTest/.test(data));
    await route.fulfill({
      json: { next: "/fr/before-you-agree/lecture?status=limited" },
    });
  });
  await prompt.fill(question);
  assert.equal(submissions, 0);
  const posted = p.waitForResponse((r) =>
    r.url().endsWith("/api/app/before-you-agree/inspect"),
  );
  await article.locator('button[name="consent"]').click();
  await posted;
  await article
    .locator('button[name="consent"]:not([aria-disabled="true"])')
    .waitFor();
  assert.equal(submissions, 1);
  await ask.click();
  await p.setViewportSize({ width: 390, height: 844 });

  assert.deepEqual(errors, []);
  console.log(engine, "OK");
} finally {
  await b.close();
}
