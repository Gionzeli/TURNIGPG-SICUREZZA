import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("http://127.0.0.1:8000/tests/browser/tax-assistant-flow.html");

  const choices = ["unsure", "yes", "no", "na", "unsure"];
  for (const choice of choices) {
    await page.locator(`[data-tax-answer="${choice}"]`).click();
    await page.locator("[data-tax-next]").click();
  }

  await page.getByText("Guida conclusa · verifiche aperte", { exact: true }).waitFor();
  await page.getByText("1 controllate · 3 da verificare/chiarire · 1 non pertinenti", { exact: false }).waitFor();
  const expectedRows = [
    "Redditi — Da chiarire",
    "Familiari — Dichiari di aver controllato",
    "Spese — Da verificare",
    "Altri dati e pagamenti — Dichiarato non pertinente",
    "Controllo finale — Da chiarire"
  ];
  for (let index = 0; index < expectedRows.length; index++) {
    const row = page.locator(`[data-tax-review-step="${index}"]`);
    await row.waitFor({ state: "visible" });
    assert.equal((await row.textContent()).trim(), expectedRows[index]);
  }

  await page.getByRole("button", { name: "Rivedi Familiari: Dichiari di aver controllato" }).click();
  await page.getByText("Hai verificato i dati dei familiari e le eventuali variazioni dell'anno?", { exact: true }).waitFor();
  await page.locator('[data-tax-answer="no"]').click();
  await page.locator("[data-tax-next]").click();
  await page.reload();
  await page.getByText("Hai controllato le spese indicate nella precompilata e quelle che potrebbero mancare?", { exact: true }).waitFor();
  await page.locator("[data-tax-back]").click();
  await page.getByText("Hai verificato i dati dei familiari e le eventuali variazioni dell'anno?", { exact: true }).waitFor();
  assert.equal(await page.locator('[data-tax-answer="no"]').getAttribute("aria-pressed"), "true");
  assert.deepEqual(errors, []);
  console.log("PASS — tax guide summary distinguishes verified, pending and not-applicable answers; any section can be reopened and edits persist");
} finally {
  await browser.close();
}
