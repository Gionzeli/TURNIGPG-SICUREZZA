import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url()));
  await page.goto("http://127.0.0.1:8000/tests/browser/tax-assistant-flow.html");
  await page.addStyleTag({ content: "[hidden]{display:none!important}" });

  const taxYear = new Date().getFullYear();
  const declarationYear = taxYear - 1;
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });

  // Per l'anno corrente non si anticipano domande o accesso alla precompilata.
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.locator(".tax-assistant-guide").waitFor({ state: "attached" });
  assert.equal(await page.locator(".tax-assistant-guide").isVisible(), false);
  assert.equal(await page.locator("#taxIncomeMapCard").isVisible(), false);
  await page.locator("[data-tax-portal-notice]").waitFor({ state: "visible" });

  // Per un'annualità già disponibile, la guida si apre un passaggio alla volta.
  await page.locator("[data-tax-change-year]").click();
  await page.locator("#taxIncomeYear").selectOption(String(declarationYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.locator('[data-tax-answer="unsure"]').waitFor({ state: "visible" });
  assert.equal(await page.locator("#taxIncomeMapCard").isVisible(), false);

  const choices = ["unsure", "yes", "no", "na", "unsure"];
  for (const choice of choices) {
    await page.locator(`[data-tax-answer="${choice}"]`).click();
    await page.locator("[data-tax-next]").click();
  }

  await page.getByRole("heading", { name: "Guida conclusa · verifiche aperte", exact: true }).waitFor();
  await page.getByText("Hai completato le domande iniziali. Segui i passaggi sul portale ufficiale e torna qui se desideri una spiegazione.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Mostra le sezioni da rivedere" }).click();

  const expectedRows = [
    "Redditi — Risposto: Non lo so · Da chiarire",
    "Spese mediche — Risposto: Sì · Da verificare",
    "Casa e affitto — Risposto: No · Da verificare",
    "Altre spese — Risposto: Non mi riguarda · Da confermare",
    "Investimenti e familiari — Risposto: Non lo so · Da chiarire"
  ];
  for (const row of expectedRows) await page.getByText(row, { exact: true }).waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-tax-review-step]").count(), 5);
  assert.equal(await page.locator("[data-tax-verify-step]").count(), 5);

  await page.reload();
  await page.getByRole("heading", { name: "Guida conclusa · verifiche aperte", exact: true }).waitFor();
  await page.getByRole("button", { name: "Mostra le sezioni da rivedere" }).click();
  for (const row of expectedRows) await page.getByText(row, { exact: true }).waitFor({ state: "visible" });

  // Un nuovo collaboratore parte senza risposte ereditate.
  await page.locator("[data-tax-profile-name]").fill("Collaboratore Test");
  await page.getByRole("button", { name: "Crea profilo" }).click();
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });
  await page.locator("#taxIncomeYear").selectOption(String(declarationYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.locator('[data-tax-answer="unsure"]').waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-tax-review-step]").count(), 0, "Il nuovo profilo non deve ereditare le risposte del profilo personale.");
  assert.equal(await page.locator("[data-tax-verify-step]").count(), 0, "Il nuovo profilo non deve ereditare verifiche.");

  // Tornando al profilo personale si ritrovano le risposte originali.
  await page.locator("[data-tax-profile-select]").selectOption("personal-default");
  await page.getByRole("heading", { name: "Guida conclusa · verifiche aperte", exact: true }).waitFor();
  await page.getByRole("button", { name: "Mostra le sezioni da rivedere" }).click();
  for (const row of expectedRows) await page.getByText(row, { exact: true }).waitFor({ state: "visible" });

  assert.deepEqual(errors, []);
  assert.ok(requests.every(url => url.startsWith("http://127.0.0.1:8000/")), "La guida fiscale ha effettuato richieste esterne.");
  console.log("PASS — tax guide browser: separate annual cases, guided answers, persistence by profile/year, no manual income map, no external requests");
} finally {
  await browser.close();
}
