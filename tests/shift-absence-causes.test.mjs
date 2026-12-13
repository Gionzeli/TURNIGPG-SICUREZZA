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
