import test from "node:test";
import assert from "node:assert/strict";
import { __test } from "../shift-document-reader.js";

const parse = text => __test.parseShifts("PERIODO 01/12/2026 - 31/12/2026\n"+text);

test("riconosce permesso Legge 104 giornaliero", () => {
  const [x] = parse("03/12/2026 GIOVEDI\nPERMESSO LEGGE 104");
  assert.equal(x.type, "permesso_104");
  assert.equal(x.hours, 0);
  assert.equal(x.durationUnit, "days-unquantified");
});

test("riconosce permesso 104 orario", () => {
  const [x] = parse("04/12/2026 VENERDI\nPERMESSO 104 09:00-12:00");
  assert.equal(x.type, "permesso_104");
  assert.equal(x.hours, 3);
  assert.equal(x.durationUnit, "hours");
});

test("distingue congedo parentale da permesso generico", () => {
  const [x] = parse("05/12/2026 SABATO\nCONGEDO PARENTALE");
  assert.equal(x.type, "congedo_parentale");
});

test("riconosce congedo straordinario e maternità/paternità", () => {
  assert.equal(parse("06/12/2026 DOMENICA\nCONGEDO STRAORDINARIO")[0].type, "congedo_straordinario_151");
  assert.equal(parse("07/12/2026 LUNEDI\nCONGEDO DI MATERNITA")[0].type, "maternita_paternita");
});

test("distingue malattia figlio, infortunio e malattia ordinaria", () => {
  assert.equal(parse("08/12/2026 MARTEDI\nMALATTIA FIGLIO")[0].type, "malattia_figlio");
  assert.equal(parse("09/12/2026 MERCOLEDI\nINFORTUNIO INAIL")[0].type, "infortunio");
  assert.equal(parse("10/12/2026 GIOVEDI\nMALATTIA")[0].type, "malattia");
});

test("mantiene ferie, permesso generico e riposo distinti", () => {
  assert.equal(parse("11/12/2026 VENERDI\nFERIE")[0].type, "ferie");
  assert.equal(parse("12/12/2026 SABATO\nPERMESSO")[0].type, "permesso");
  assert.equal(parse("13/12/2026 DOMENICA\nRIPOSO COMPENSATIVO")[0].type, "riposo_compensativo");
});


test("PDF simulato Securpol: estrazione testo e riconoscimento turni, 104 e parentale", () => {
  const extracted = `mar 01/12/2026
06:00–14:00
RONDA ISPETTIVA
mer 02/12/2026
14:00–22:00
VARCO ENNIO
gio 03/12/2026
—
PERMESSO LEGGE 104 — giornata intera
ven 04/12/2026
06:00–10:00
PERMESSO LEGGE 104 — 4 ORE
ven 04/12/2026
10:00–14:00
PORTINERIA CENTRALE
sab 05/12/2026
—
CONGEDO PARENTALE — giornata intera
dom 06/12/2026
06:00–14:00
PRONTO SOCCORSO
lun 07/12/2026
—
RIPOSO SETTIMANALE`;
  const rows = __test.parseShifts("PERIODO 01/12/2026 - 07/12/2026\n"+extracted);
  assert.equal(rows.filter(x=>x.type==="turno").length, 4);
  assert.equal(rows.find(x=>x.type==="permesso_104" && x.date==="2026-12-03").durationUnit, "days-unquantified");
  assert.equal(rows.find(x=>x.type==="permesso_104" && x.date==="2026-12-04").hours, 4);
  assert.equal(rows.find(x=>x.type==="congedo_parentale").type, "congedo_parentale");
  assert.ok(rows.some(x=>x.type==="riposo"));
});

test("PDF simulato G4: riconosce 104 a ore, parentale, notte e riposo compensativo", () => {
  const extracted = `mar 08/12/2026
06:00–14:00
CONTROLLO ACCESSI
mer 09/12/2026
—
PERMESSO L. 104/1992 — 3 ORE
mer 09/12/2026
14:00–19:00
PORTINERIA PADIGLIONE B
gio 10/12/2026
—
CONGEDO PARENTALE
ven 11/12/2026
22:00–06:00
RONDA NOTTURNA
sab 12/12/2026
—
RIPOSO COMPENSATIVO
dom 13/12/2026
07:00–15:00
VARCO PRINCIPALE
lun 14/12/2026
—
RIPOSO`;
  const rows = __test.parseShifts("PERIODO 08/12/2026 - 14/12/2026\n"+extracted);
  assert.equal(rows.find(x=>x.type==="permesso_104").hours, 3);
  assert.ok(rows.some(x=>x.type==="congedo_parentale"));
  assert.ok(rows.some(x=>x.type==="riposo_compensativo"));
  assert.ok(rows.some(x=>x.type==="turno" && x.start_time==="22:00" && x.end_time==="06:00" && x.hours===8));
  assert.equal(rows.filter(x=>x.type==="turno").length, 4);
});


test("riconosce riposo settimanale lavorato e compensativo lavorato con le rispettive causali",()=>{
 const rows=parse(`mar 15/12/2026
06:00-14:00
RIPOSO LAVORATO VARCO ENNIO
mer 16/12/2026
14:00-22:00
RIPOSO COMPENSATIVO LAVORATO PORTINERIA CENTRALE
gio 17/12/2026
—
SMONTO`);
 const weekly=rows.find(x=>x.date==="2026-12-15");
 const compensatory=rows.find(x=>x.date==="2026-12-16");
 const smonto=rows.find(x=>x.date==="2026-12-17");
 assert.equal(weekly?.type,"riposo_lavorato");
 assert.equal(weekly?.hours,8);
 assert.equal(compensatory?.type,"riposo_compensativo_lavorato");
 assert.equal(compensatory?.hours,8);
 assert.equal(smonto?.type,"smonto");
});


test("riconosce permessi sindacali retribuiti e non retribuiti, assemblee e congedi familiari distinti", () => {
  assert.equal(parse("15/12/2026 MARTEDI\\nPERMESSO SINDACALE RETRIBUITO")[0].type, "permesso_sindacale_retribuito");
  assert.equal(parse("16/12/2026 MERCOLEDI\\nPERMESSO SINDACALE NON RETRIBUITO")[0].type, "permesso_sindacale_non_retribuito");
  assert.equal(parse("17/12/2026 GIOVEDI\\nASSEMBLEA SINDACALE")[0].type, "assemblea_sindacale");
  assert.equal(parse("18/12/2026 VENERDI\\nCONGEDO PER GRAVI MOTIVI FAMILIARI")[0].type, "congedo_gravi_motivi_familiari");
  assert.equal(parse("19/12/2026 SABATO\\nPERMESSO PER LUTTO")[0].type, "permesso_lutto_grave_infermita");
});


test("mantiene da verificare il congedo familiare non specificato", () => {
  const [x] = parse("20/12/2026 DOMENICA\nCONGEDO FAMILIARE");
  assert.equal(x.type, "congedo_familiare_da_verificare");
  assert.equal(x.hours, 0);
});
