import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractPayrollMealVoucherUnit, evaluatePayrollMealVoucherRule } from "../src/core/services/payroll-meal-voucher-unit.mjs";
import { __test } from "../local-document-reader.js";

test("collega il parser reale Securpol e G4 al parametro personale", () => {
  const securpol = __test.parsePayroll("SECURPOL SPA\n001226 Buoni pasto CIT BARI BAT 5,29000 13,00000 GG (68,77)");
  assert.equal(extractPayrollMealVoucherUnit(securpol.payroll_items).value, 5.29);

  const g4 = __test.parsePayroll("G4 VIGILANZA S.P.A.\n001226 Buoni pasto 13,00000 GG 2,00000 26,00");
  assert.equal(extractPayrollMealVoucherUnit(g4.payroll_items).value, 2);
});

test("riconosce 5,29 euro per buono dal cedolino Securpol quando il totale quadrato", () => {
  const result = extractPayrollMealVoucherUnit([{ label: "Buoni pasto CIT BARI BAT", base: "5,29000", quantity: "13,00000", benefit: 68.77 }]);
  assert.equal(result.value, 5.29);
  assert.match(result.evidence, /5,29.*13.*68,77/);
});

test("riconosce 2 euro per buono dal layout G4 quando il totale quadrato", () => {
  const result = extractPayrollMealVoucherUnit([{ label: "Buoni pasto", quantity: "13,00000", base: "2,00000", benefit: 26 }]);
  assert.equal(result.value, 2);
  assert.match(result.evidence, /2,00.*13.*26,00/);
});

test("non scambia il totale mensile per il valore unitario quando i numeri non quadrano", () => {
  const result = extractPayrollMealVoucherUnit([{ label: "Buoni pasto", base: "5,29000", quantity: "13,00000", benefit: 26 }]);
  assert.equal(result.value, null);
  assert.match(result.reason, /non sono tutti leggibili o coerenti/);
});

test("non sceglie arbitrariamente se un cedolino contiene tariffe diverse", () => {
  const result = extractPayrollMealVoucherUnit([
    { label: "Buoni pasto A", base: "2,00", quantity: "10,00", benefit: 20 },
    { label: "Buoni pasto B", base: "5,29", quantity: "10,00", benefit: 52.90 }
  ]);
  assert.equal(result.value, null);
  assert.match(result.reason, /valori unitari diversi/);
});

test("riconosce il layout G4 dalla posizione di GG anche senza intestazione aziendale", () => {
  const parsed = __test.parsePayroll("SECURPOL SPA\n001226 Buoni pasto 13,00000 GG 2,00000 26,00");
  const row = parsed.payroll_items.find(item => /buoni\s+pasto/i.test(item.label));
  assert.equal(row?.quantity, "13,00000");
  assert.equal(row?.base, "2,00000");
  assert.equal(extractPayrollMealVoucherUnit(parsed.payroll_items).value, 2);
});

test("riconosce il layout Securpol dalla posizione di GG anche senza intestazione aziendale", () => {
  const parsed = __test.parsePayroll("G4 VIGILANZA S.P.A.\n001226 Buoni pasto CIT BARI BAT 5,29000 13,00000 GG (68,77)");
  const row = parsed.payroll_items.find(item => /buoni\s+pasto/i.test(item.label));
  assert.equal(row?.base, "5,29000");
  assert.equal(row?.quantity, "13,00000");
  assert.equal(extractPayrollMealVoucherUnit(parsed.payroll_items).value, 5.29);
});

test("il parser reale riconosce codice 007995 e descrizione singolare",()=>{const parsed=__test.parsePayroll("SECURPOL SPA\n007995 Buono pasto CIT BARI BAT 10,00000 GG 2,00000 20,00");const row=parsed.payroll_items.find(x=>String(x.code).replace(/^0+/,"")==="7995");assert.ok(row);assert.equal(extractPayrollMealVoucherUnit(parsed.payroll_items).value,2);});
test("applica art. 16 solo a GPG Bari-BAT entro i primi 18 mesi documentati",()=>{const items=[{code:"007995",label:"Buono pasto CIT BARI BAT",base:"2,00",quantity:"10",benefit:"20,00"}],p={ccnl:"HV17",section:"vigilanza_armata",mealVoucherTerritory:"cip_bari_bat",mealVoucherHireDate:"2026-01-15"};assert.equal(evaluatePayrollMealVoucherRule(items,p,"2026-06").status,"conforme");assert.equal(evaluatePayrollMealVoucherRule(items,p,"2027-08").status,"da_verificare");});
test("non calcola la transizione dopo il 18° mese",()=>{const items=[{code:"007995",label:"Buono pasto",base:"2,00",quantity:"10",benefit:"20,00"}],p={ccnl:"HV17",section:"vigilanza_armata",mealVoucherTerritory:"cip_bari_bat",mealVoucherHireDate:"2025-01-15"},r=evaluatePayrollMealVoucherRule(items,p,"2026-12");assert.equal(r.status,"da_verificare");assert.match(r.message,/Nessuna transizione automatica/);});
test("confronta il trattamento GPG nazionale/precedente a 5,29 euro",()=>{const items=[{code:"007995",label:"Buoni pasto",base:"5,29",quantity:"10",benefit:"52,90"}],p={ccnl:"HV17",section:"vigilanza_armata",mealVoucherTerritory:"old_gpg_529"};assert.equal(evaluatePayrollMealVoucherRule(items,p,"2026-06").status,"conforme");});

test("la tariffa letta aggiorna il parametro usato dal calendario anche se il controllo contrattuale resta da verificare",()=>{const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");assert.match(html,/if\(voucherRule\.value!==null\)\s*\{\s*parsed\.buono_pasto=voucherRule\.value;\s*fresh\.buono_pasto=voucherRule\.value;/);assert.match(html,/S\.params=fresh/);assert.match(html,/voucherDays\*S\.params\.buono_pasto/);});
