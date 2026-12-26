import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.stack || error.message));
  page.on("request", request => requests.push(request.url()));
  await page.addInitScript(async () => {
    const existing = await indexedDB.databases();
    if (existing.some(db => db.name === "turnigpg-tax-assistant")) return;
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("turnigpg-tax-assistant", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("incomeMaps", { keyPath: "id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("incomeMaps", "readwrite");
        tx.objectStore("incomeMaps").put({
          id: "income-map-v1", schemaVersion: 1,
          categories: { employment: { relevance: "yes", sources: [{ id: "legacy-source", label: "Fonte precedente", payerOrInstitution: "", notes: "" }] } }
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  });
  await page.goto("http://127.0.0.1:8000/tests/browser/tax-income-map-flow.html", { waitUntil: "load" });
  const taxYear = new Date().getFullYear();
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });
  await page.locator("[data-tax-profile-select]").waitFor({ state: "visible" });
  await page.locator("[data-tax-legacy-note]").waitFor({ state: "visible" });
  await page.getByText(/dati della mappa precedente/).waitFor({ state: "visible" });
  await page.locator("[data-tax-change-year]").click();
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.getByRole("heading", { name: new RegExp("Quali entrate hai avuto nel " + taxYear) }).waitFor({ state: "visible" });
  await page.getByText(/0 fonti inserite/).waitFor({ state: "visible" });
  assert.equal(await page.getByText("Fonte precedente").count(), 0, "I dati legacy non devono essere assegnati automaticamente a un anno.");

  const employment = page.locator(".tax-income-category").filter({ hasText: "Lavoro dipendente o assimilato" });
  await employment.getByRole("button", { name: "Aggiungi una fonte" }).click();
  await employment.locator('input[name="label"]').fill("Datore di lavoro 1");
  await employment.locator('input[name="payerOrInstitution"]').fill("Azienda Alfa");
  await employment.getByRole("button", { name: "Salva fonte" }).click();
  await employment.getByText("Datore di lavoro 1").waitFor({ state: "visible" });
  await page.locator("#taxDocumentVault [name=linkedIncomeSourceId] option").filter({ hasText: "Datore di lavoro 1" }).waitFor({ state: "attached" });

  await employment.getByRole("button", { name: "Aggiungi una fonte" }).click();
  await employment.locator('input[name="label"]').fill("Datore di lavoro 2");
  await employment.locator('input[name="payerOrInstitution"]').fill("Azienda Beta");
  await employment.getByRole("button", { name: "Salva fonte" }).click();
  await employment.getByText("Datore di lavoro 2").waitFor({ state: "visible" });

  const pension = page.locator(".tax-income-category").filter({ hasText: "Pensione o prestazioni" });
  await pension.getByRole("button", { name: "Aggiungi una fonte" }).click();
  await pension.locator('input[name="label"]').fill("Prestazione 1");
  await pension.getByRole("button", { name: "Salva fonte" }).click();
  await pension.getByText("Prestazione 1").waitFor({ state: "visible" });
  await page.getByText(/3 fonti inserite in 2 categorie valutate/).waitFor({ state: "visible" });

  // Un secondo collaboratore sullo stesso dispositivo deve partire da un fascicolo vuoto.
  await page.locator("[data-tax-profile-name]").fill("Collaboratore Beta");
  await page.getByRole("button", { name: "Crea profilo" }).click();
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.getByText(/0 fonti inserite/).waitFor({ state: "visible" });
  assert.equal(await page.getByText("Datore di lavoro 1").count(), 0, "Il nuovo profilo non deve vedere le fonti dell’utente precedente.");
  await page.locator("[data-tax-profile-select]").selectOption("personal-default");
  await page.getByText(/3 fonti inserite in 2 categorie valutate/).waitFor({ state: "visible" });

  await page.locator("[data-tax-change-year]").click();
  await page.locator("#taxIncomeYear").selectOption(String(taxYear - 1));
  await page.getByRole("button", { name: "Apri o crea il fascicolo" }).click();
  await page.getByRole("heading", { name: new RegExp("Quali entrate hai avuto nel " + (taxYear - 1)) }).waitFor({ state: "visible" });
  await page.getByText(/0 fonti inserite/).waitFor({ state: "visible" });
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri o crea il fascicolo" }).click();
  await page.getByText(/3 fonti inserite in 2 categorie valutate/).waitFor({ state: "visible" });

  await page.waitForFunction(() => indexedDB.databases().then(list => list.some(db => db.name === "turnigpg-tax-assistant")));
  const storageState = await page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map(db => db.name),
    localStorage: Object.keys(localStorage)
  }));
  assert.ok(storageState.databases.includes("turnigpg-tax-assistant"));
  assert.ok(!storageState.localStorage.some(key => key.includes("taxCase")), "Il fascicolo non deve essere salvato in localStorage.");
  assert.ok(!storageState.localStorage.some(key => key.includes("incomeMap")), "La mappa non deve essere salvata in localStorage.");

  await page.reload({ waitUntil: "load" });
  const employmentRestored = page.locator(".tax-income-category").filter({ hasText: "Lavoro dipendente o assimilato" });
  await employmentRestored.getByText("Datore di lavoro 1").waitFor({ state: "visible" });
  await employmentRestored.getByText("Datore di lavoro 2").waitFor({ state: "visible" });
  await page.locator(".tax-income-category").filter({ hasText: "Pensione o prestazioni" }).getByText("Prestazione 1").waitFor({ state: "visible" });

  const employmentAfterReload = page.locator(".tax-income-category").filter({ hasText: "Lavoro dipendente o assimilato" });
  assert.equal(await employmentAfterReload.locator("[data-tax-income-remove]").count(), 2);
  await employmentAfterReload.locator("[data-tax-income-remove]").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".tax-income-category [data-tax-income-remove]").length === 2);
  assert.equal(await employmentAfterReload.locator("[data-tax-income-remove]").count(), 1, "La rimozione deve aggiornare la scheda visibile.");
  await page.reload({ waitUntil: "load" });
  const finalEmployment = page.locator(".tax-income-category").filter({ hasText: "Lavoro dipendente o assimilato" });
  await finalEmployment.getByText("Datore di lavoro 2").waitFor({ state: "visible" });
  assert.equal(await finalEmployment.getByText("Datore di lavoro 1").count(), 0, "La rimozione deve restare salvata dopo il reload.");

  assert.deepEqual(errors, [], errors.join("\n"));
  assert.ok(requests.every(url => url.startsWith("http://127.0.0.1:8000/")), "La mappa fiscale ha effettuato richieste esterne.");
  console.log("PASS — tax assistant browser: separate annual cases, multi-source income map, IndexedDB persistence, delete, no external requests");
} finally {
  await browser.close();
}
