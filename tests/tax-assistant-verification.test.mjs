import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/ui/tax-assistant-page.js", import.meta.url), "utf8");

test("una risposta positiva non viene classificata automaticamente come verificata", () => {
  assert.ok(source.includes('const isVerified = verified[index] === true;'));
  assert.ok(source.includes('const status = isVerified ? "verified" : "pending";'));
  assert.ok(!source.includes('answer === "yes" ? "verified"'));
  assert.ok(!source.includes('answer === "no" ? "verified"'));
  assert.ok(!source.includes('answer === "na" ? "not-applicable"'));
});

test("la verifica richiede una conferma esplicita e viene salvata separatamente dalle risposte", () => {
  assert.ok(source.includes("data-tax-verify-step"));
  assert.ok(source.includes('verify.textContent = item.isVerified ? "Annulla verifica" : "Conferma: ho controllato sul portale";'));
  assert.ok(source.includes("verified:{...verified}"));
  assert.ok(source.includes("delete verified[stepIndex]"));
});

test("le vecchie risposte vengono riprese senza trasformarle in verifiche", () => {
  assert.ok(source.includes('if (saved.verified && typeof saved.verified === "object")'));
  assert.ok(source.includes("saved.verified[i] === true && answers[i]"));
});


test("la scelta dell'anno precede la guida e ogni annualità salva un percorso separato", () => {
  assert.ok(source.includes('const storageKeyForYear = year => "turnigpg.taxAssistant.profile." + activeProfileId + "." + year;'));
  assert.ok(source.includes('let activeProfileId = "personal-default";'));
  assert.ok(source.includes('activeProfileId === "personal-default"'));
  assert.ok(source.includes('localStorage.setItem(storageKeyForYear(activeGuideYear)'));
  assert.ok(source.includes('restoreState(activeTaxCase.taxYear)'));
  assert.ok(source.includes('restoreState(year)'));
  assert.ok(source.includes('workspace.insertAdjacentHTML("afterend", annualityMarkup())'));
  assert.ok(source.indexOf('workspace.insertAdjacentHTML("afterend", annualityMarkup())') < source.indexOf('document.getElementById("taxAnnualityCard").insertAdjacentHTML("afterend", cardMarkup())'));
  assert.ok(source.includes('aria-labelledby="taxAssistantTitle" hidden'));
  assert.ok(source.includes('root.hidden = false'));
});

test("il vecchio percorso fiscale viene migrato all'anno corrente senza promuovere risposte a verifiche", () => {
  assert.ok(source.includes('activeProfileId === "personal-default"'));
  assert.ok(source.includes('localStorage.getItem("turnigpg.taxAssistant.v1." + activeGuideYear)'));
  assert.ok(source.includes('activeGuideYear === new Date().getFullYear() ? localStorage.getItem(LEGACY_STORAGE_KEY) : null'));
  assert.ok(source.includes('if (raw && !localStorage.getItem(currentKey)) localStorage.setItem(currentKey'));
  assert.ok(source.includes('saved.verified[i] === true && answers[i]'));
});


test("la schermata attiva è compatta e i dettagli della guida sono nascosti finché richiesti", () => {
  assert.ok(source.includes('annualityRoot.classList.add("is-active")'));
  assert.ok(source.includes('data-tax-change-year'));
  assert.ok(source.includes('data-tax-show-docs hidden>Ho un documento da aggiungere (facoltativo)'));
  assert.ok(source.includes('data-tax-toggle-review'));
  assert.ok(source.includes('summary.hidden = !detailsWereOpen'));
  assert.ok(!source.includes('tax-assistant-mark" aria-hidden="true">€'));
  assert.ok(source.includes('data-consultant-home>← Torna alle funzioni del Consulente'));
});


test("la precompilata non viene presentata come disponibile prima dell'anno successivo", () => {
  assert.ok(source.includes("function portalAvailableForYear(year)"));
  assert.ok(source.includes("return Number(year) < now.getFullYear() && now.getMonth() >= 4;"));
  assert.ok(source.includes("controls.hidden = !available"));
  assert.ok(source.includes("if (answers[item.index] && portalReady)"));
  assert.ok(source.includes("La precompilata per i redditi "));
  assert.ok(source.includes("non è ancora disponibile. Puoi preparare il fascicolo")); 
  assert.ok(source.includes("guide.hidden = !available"));
});


test("il fascicolo attivo nasconde davvero la scelta dell'anno e la riapre solo su richiesta", () => {
  assert.ok(source.includes('element.hidden = true;'));
  assert.ok(source.includes('annualityRoot.querySelectorAll(selector).forEach(element => { element.hidden = false; })'));
});

test("prima della precompilata le risposte sono consultabili ma non modificabili né confermabili", () => {
  assert.ok(source.includes('document.createElement(portalReady ? "button" : "span")'));
  assert.ok(source.includes('back.hidden = !portalReady;'));
  assert.ok(source.includes('portalReady ? "Mostra le sezioni da rivedere" : "Mostra le risposte salvate"'));
});
