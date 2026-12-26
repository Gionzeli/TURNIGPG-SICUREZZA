import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("http://127.0.0.1:8000/tests/browser/tax-assistant-flow.html");

  const taxYear = new Date().getFullYear();
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.locator('[data-tax-answer="unsure"]').waitFor({ state: "visible" });

  const choices = ["unsure", "yes", "no", "na", "unsure"];
  for (const choice of choices) {
    await page.locator(`[data-tax-answer="${choice}"]`).click();
    await page.locator("[data-tax-next]").click();
  }

  await page.getByText("Domande iniziali completate · controlli in attesa", { exact: true }).waitFor();
  await page.getByText(/5 risposte salvate · 0 controlli confermati · 5 da verificare quando sarà disponibile la precompilata\. Mappa entrate: 0 categorie valutate · 0 fonti inserite/).waitFor();
  await page.getByRole("button", { name: "Mostra le risposte salvate" }).click();

  const expectedRows = [
    "Redditi — Risposto: Non lo so · Da chiarire",
    "Spese mediche — Risposto: Sì · Da verificare",
    "Casa e affitto — Risposto: No · Da verificare",
    "Altre spese — Risposto: Non mi riguarda · Da confermare",
    "Investimenti e familiari — Risposto: Non lo so · Da chiarire"
  ];
  for (const row of expectedRows) await page.getByText(row, { exact: true }).waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-tax-review-step]").count(), 0, "Prima della precompilata le sezioni non devono diventare modificabili.");
  assert.equal(await page.locator("[data-tax-verify-step]").count(), 0, "Prima della precompilata non si possono confermare controlli.");

  await page.reload();
  await page.getByText("Domande iniziali completate · controlli in attesa", { exact: true }).waitFor();
  await page.locator("[data-tax-profile-select]").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Mostra le risposte salvate" }).click();
  for (const row of expectedRows) await page.getByText(row, { exact: true }).waitFor({ state: "visible" });

  // A new collaborator gets a separate guide, even on the same device and tax year.
  await page.locator("[data-tax-profile-name]").fill("Collaboratore Test");
  await page.getByRole("button", { name: "Crea profilo" }).click();
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.locator('[data-tax-answer="unsure"]').waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-tax-review-step]").count(), 0, "Il nuovo profilo non deve ereditare le risposte del profilo personale.");
  assert.equal(await page.locator("[data-tax-verify-step]").count(), 0, "Il nuovo profilo non deve ereditare verifiche.");

  // Switching back restores the personal profile's saved answers without mixing them.
  await page.locator("[data-tax-profile-select]").selectOption("personal-default");
  await page.getByText("Domande iniziali completate · controlli in attesa", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Mostra le risposte salvate" }).click();
  for (const row of expectedRows) await page.getByText(row, { exact: true }).waitFor({ state: "visible" });
  assert.deepEqual(errors, []);
  console.log("PASS — tax guide answers persist by profile/year, new collaborators start separately, and checks stay locked until the precompiled return is available");
} finally {
  await browser.close();
}
