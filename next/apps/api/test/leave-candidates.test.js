import test from "node:test";
import assert from "node:assert/strict";
import { findLeaveCandidates } from "../src/leave-candidates.js";

test("recognizes vacation accrued, used and residual balances", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 3,
    text: [
      "Ferie maturate 120,00 ore",
      "Ferie godute 40,00 ore",
      "Ferie residue 80,00 ore"
    ].join("\n")
  }]);
  assert.deepEqual(rows.map(row => row.fieldKey), [
    "vacation_accrued", "vacation_used", "vacation_residual"
  ]);
  assert.deepEqual(rows.map(row => row.candidateValue), ["120,00", "40,00", "80,00"]);
  assert.ok(rows.every(row => row.unit === "hours"));
});

test("recognizes ROL and ex-holiday balances separately", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 3,
    text: "ROL maturati 16,00\nROL goduti 4,00\nROL residui 12,00\nEx festività residue 8,00"
  }]);
  assert.ok(rows.some(row => row.fieldKey === "rol_accrued"));
  assert.ok(rows.some(row => row.fieldKey === "rol_used"));
  assert.ok(rows.some(row => row.fieldKey === "rol_residual"));
  assert.ok(rows.some(row => row.fieldKey === "ex_holidays_residual"));
});

test("does not guess when a line contains multiple possible balances", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 3,
    text: "Ferie residue 80,00 72,00"
  }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].candidateValue, null);
  assert.deepEqual(rows[0].alternatives, ["80,00", "72,00"]);
  assert.equal(rows[0].ambiguous, true);
});

test("preserves source page and extraction metadata", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 2,
    source: "ocr",
    ocrConfidence: 0.94,
    text: "Banca ore residua 7,50 ore"
  }]);
  assert.equal(rows[0].fieldKey, "bank_hours_residual");
  assert.equal(rows[0].pageNumber, 2);
  assert.equal(rows[0].extractionSource, "ocr");
  assert.equal(rows[0].ocrConfidence, 0.94);
});


test("reads Zucchetti ratei table columns without confusing prior-year residual with monthly accrual", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 3,
    text: [
      "Ferie A.P. Residuo AP Maturato Goduto Saldo",
      "34,25000 17,25000 13,00000 38,50000 GG."
    ].join("\n")
  }]);
  assert.deepEqual(rows.map(row => [row.fieldKey, row.candidateValue, row.unit]), [
    ["vacation_accrued", "17,25000", "days"],
    ["vacation_used", "13,00000", "days"],
    ["vacation_residual", "38,50000", "days"]
  ]);
  assert.ok(rows.every(row => row.ambiguous === false));
});


test("reads separate permessi balances from a Zucchetti ratei table", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 3,
    text: "Permessi A.P. Residuo AP Maturato Goduto Saldo\n12,00000 8,00000 2,00000 18,00000 ORE"
  }]);
  assert.deepEqual(rows.map(row => [row.fieldKey, row.candidateValue, row.unit]), [
    ["permits_accrued", "8,00000", "hours"],
    ["permits_used", "2,00000", "hours"],
    ["permits_residual", "18,00000", "hours"]
  ]);
});


test("reads the Securpol Zucchetti ratei layout when the column header is separate from the Ferie row", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 3,
    text: [
      "Residuo AP Maturato Goduto Saldo",
      "Ferie 34,25000 17,25000 13,00000 38,50000 GG."
    ].join("\n")
  }]);
  assert.deepEqual(rows.map(row => [row.fieldKey, row.candidateValue, row.unit]), [
    ["vacation_accrued", "17,25000", "days"],
    ["vacation_used", "13,00000", "days"],
    ["vacation_residual", "38,50000", "days"]
  ]);
});


test("maps G4 multi-column leave balances by PDF horizontal positions", () => {
  const headers = [
    ["FERIE", "A.P.", 27, 15, 43, 10],
    ["FERIE", "MAT.", 77, 15, 93, 12],
    ["FERIE", "GOD.", 120, 15, 136, 13],
    ["FERIE", "RES.", 166, 15, 182, 13],
    ["PERMESSI", "A.P.", 211, 26, 239, 10],
    ["PERMESSI", "MAT.", 256, 26, 284, 12],
    ["PERMESSI", "GOD.", 301, 26, 329, 13],
    ["PERMESSI", "RES.", 347, 26, 374, 13]
  ];
  const items = headers.flatMap(([label, suffix, x, width, suffixX, suffixWidth]) => [
    { text: label, x, y: 100, width, height: 6 },
    { text: suffix, x: suffixX, y: 100, width: suffixWidth, height: 6 }
  ]);
  items.push(
    { text: "16,51", x: 84, y: 87, width: 30, height: 10 },
    { text: "8,56", x: 138, y: 87, width: 24, height: 10 },
    { text: "7,95", x: 186, y: 87, width: 24, height: 10 },
    { text: "36,00", x: 264, y: 87, width: 30, height: 10 },
    { text: "36,00", x: 360, y: 87, width: 30, height: 10 }
  );
  const rows = findLeaveCandidates([{
    pageNumber: 2,
    text: "FERIE A.P. FERIE MAT. FERIE GOD. FERIE RES. PERMESSI A.P. PERMESSI MAT. PERMESSI GOD. PERMESSI RES.\n16,51 8,56 7,95 36,00 36,00",
    items
  }]);
  assert.deepEqual(rows.map(row => [row.fieldKey, row.candidateValue, row.unit]), [
    ["vacation_accrued", "16,51", "unknown"],
    ["vacation_used", "8,56", "unknown"],
    ["vacation_residual", "7,95", "unknown"],
    ["permits_accrued", "36,00", "unknown"],
    ["permits_residual", "36,00", "unknown"]
  ]);
});

test("does not guess G4 multi-column balances from flattened text when PDF coordinates are unavailable", () => {
  const rows = findLeaveCandidates([{
    pageNumber: 2,
    text: [
      "FERIE A.P. FERIE MAT. FERIE GOD. FERIE RES. PERMESSI A.P. PERMESSI MAT. PERMESSI GOD. PERMESSI RES. ROL A.P. ROL MAT. ROL GOD. ROL RES.",
      "16,51 8,56 7,95 36,00 36,00"
    ].join("\n")
  }]);
  assert.deepEqual(rows, []);
});
