import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.stack || error.message));
  page.on("request", request => requests.push(request.url()));
  await page.goto("http://127.0.0.1:8000/tests/browser/tax-income-map-flow.html", { waitUntil: "load" });
  await page.addStyleTag({ content: "[hidden]{display:none!important}" });

  const taxYear = new Date().getFullYear();
  await page.getByRole("heading", { name: "Da quale anno vuoi partire?" }).waitFor({ state: "visible" });
  await page.locator("#taxIncomeYear").selectOption(String(taxYear));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await page.locator("[data-tax-case-status]").filter({ hasText: "Fascicolo attivo" }).waitFor({ state: "visible" });

  const incomeMap = page.locator("#taxIncomeMapCard");
  const guide = page.locator(".tax-assistant-guide");
  await incomeMap.waitFor({ state: "attached" });
  await guide.waitFor({ state: "attached" });
  assert.equal(await incomeMap.isVisible(), false, "La mappa manuale delle entrate deve restare nascosta.");
  assert.equal(await guide.isVisible(), false, "Le domande devono restare nascoste finché la precompilata non è disponibile.");
  assert.equal(await page.locator("[data-tax-portal-controls]").isVisible(), false, "L'accesso al portale non deve essere presentato come disponibile.");
  await page.getByText(new RegExp("La precompilata per i redditi " + taxYear + " .* non è ancora disponibile")).waitFor({ state: "visible" });

  // L'anno precedente è già consultabile: si apre la guida, ma non ricompare la compilazione manuale.
  await page.locator("[data-tax-change-year]").click();
  await page.locator("#taxIncomeYear").selectOption(String(taxYear - 1));
  await page.getByRole("button", { name: "Apri il fascicolo" }).click();
  await guide.waitFor({ state: "visible" });
  assert.equal(await incomeMap.isVisible(), false, "La mappa manuale deve restare nascosta anche quando la guida è disponibile.");
  assert.equal(await page.locator("[data-tax-portal-controls]").isVisible(), true);
  await page.getByRole("heading", { name: "Redditi", exact: true }).waitFor({ state: "visible" });

  assert.deepEqual(errors, [], errors.join("\\n"));
  assert.ok(requests.every(url => url.startsWith("http://127.0.0.1:8000/")), "La guida fiscale ha effettuato richieste esterne.");
  console.log("PASS — tax guide browser: current-year questions and manual income map stay hidden until the precompiled return is available");
} finally {
  await browser.close();
}
