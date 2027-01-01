import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { __test } from "../local-document-reader.js";
import { __test as shift444 } from "../shift-document-reader.js";
import { adaptParsedPayroll } from "../src/core/payroll/payroll-ledger-adapter.mjs";

test("i lettori riprovano il modulo sul CDN alternativo e mantengono l'URL effettivo", async () => {
  for (const reader of [__test, shift444]) {
    const attempts = [];
    const loaded = await reader.importWithFallback(
      ["https://cdn-a.example/", "https://cdn-b.example/"],
      "reader.mjs",
      async url => {
        attempts.push(url);
        if (url.startsWith("https://cdn-a.")) throw new Error("CDN primario non disponibile");
        return { ready: true };
      }
    );
    assert.deepEqual(attempts, [
      "https://cdn-a.example/reader.mjs",
      "https://cdn-b.example/reader.mjs"
    ]);
    assert.equal(loaded.base, "https://cdn-b.example/");
    assert.deepEqual(loaded.module, { ready: true });
  }
});

test("PDF.js verifica il worker e sceglie il CDN alternativo se il primario non risponde", async () => {
  for (const reader of [__test, shift444]) {
    const attempts = [];
    const selected = await reader.findAvailableAsset(
      ["https://cdn-a.example/", "https://cdn-b.example/"],
      "pdf.worker.min.mjs",
      async (url, options) => {
        attempts.push({ url, options });
        if (url.startsWith("https://cdn-a.")) throw new Error("worker primario non disponibile");
        return { ok: true, body: { cancel: async () => {} } };
      }
    );
    assert.equal(selected, "https://cdn-b.example/pdf.worker.min.mjs");
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0].options.method, "GET");
    assert.equal(attempts[0].options.headers.Range, "bytes=0-0");
  }
});

test("PDF.js interrompe il caricamento se nessun CDN fornisce il worker", async () => {
  for (const reader of [__test, shift444]) {
    let attempts = 0;
    await assert.rejects(
      reader.findAvailableAsset(["https://cdn-a.example/", "https://cdn-b.example/"], "pdf.worker.min.mjs", async () => {
        attempts++;
        throw new Error("offline");
      }),
      /Impossibile raggiungere pdf\.worker\.min\.mjs dai server disponibili/
    );
    assert.equal(attempts, 2);
  }
});

test("il fallback dei lettori segnala entrambi i CDN indisponibili senza bloccare tentativi futuri", async () => {
  for (const reader of [__test, shift444]) {
    const attempts = [];
    await assert.rejects(
      reader.importWithFallback(["https://cdn-a.example/", "https://cdn-b.example/"], "asset.js", async url => {
        attempts.push(url);
        throw new Error("offline");
      }),
      /Impossibile caricare asset\.js dai server disponibili/
    );
    assert.equal(attempts.length, 2);
  }
});

test("Tesseract riprova worker e WASM sul CDN alternativo se il primario fallisce", async () => {
  for (const reader of [__test, shift444]) {
    const attempts = [];
    const worker = { recognize: async () => ({ data: { text: "ok" } }), terminate: async () => {} };
    const result = await reader.createTesseractWorkerWithFallback(async (_language, _count, options) => {
      attempts.push(options);
      if (attempts.length === 1) throw new Error("worker primario non disponibile");
      return worker;
    }, null);
    assert.equal(result, worker);
    assert.equal(attempts.length, 2);
    assert.match(attempts[0].workerPath, /cdn\.jsdelivr\.net/);
    assert.match(attempts[1].workerPath, /unpkg\.com/);
    assert.match(attempts[0].corePath, /cdn\.jsdelivr\.net/);
    assert.match(attempts[1].corePath, /unpkg\.com/);
    assert.equal(attempts[0].langPath, "https://tessdata.projectnaptha.com/4.0.0");
  }
});

test("Tesseract restituisce un errore esplicito se worker e WASM falliscono su entrambi i CDN", async () => {
  for (const reader of [__test, shift444]) {
    let attempts = 0;
    await assert.rejects(
      reader.createTesseractWorkerWithFallback(async () => {
        attempts++;
        throw new Error("offline");
      }, null),
      /Impossibile avviare OCR dai server disponibili/
    );
    assert.equal(attempts, 2);
  }
});

test("la normalizzazione Tesseract accetta export nominato e default senza perdere la funzione", () => {
  const named = () => "named";
  const nested = () => "nested";
  assert.equal(__test.normalizeTesseractModule({ createWorker: named }).createWorker, named);
  assert.equal(shift444.normalizeTesseractModule({ default: { createWorker: nested } }).createWorker, nested);
  assert.equal(shift444.normalizeTesseractModule({ default: named }).createWorker, named);
  assert.throws(() => __test.normalizeTesseractModule({}), /non espone una funzione createWorker valida/);
});


test("Il lettore turni amplia in memoria il CropBox anomalo fino al MediaBox senza modificare il PDF originale", () => {
  const source = Buffer.from("%PDF-1.3\n5 0 obj<</Type/Page/CropBox[0 0 595 714]/MediaBox[0 0 595 841]>>endobj\n%%EOF", "latin1");
  const repaired = shift444.expandClippedPdfPageBoxes(new Uint8Array(source));
  const originalText = source.toString("latin1");
  const repairedText = Buffer.from(repaired).toString("latin1");
  assert.match(originalText, /CropBox\[0 0 595 714\]/);
  assert.match(repairedText, /CropBox\[0 0 595 841\]/);
  assert.notEqual(repaired, source);
});

test("Il cedolino forza la ricostruzione orizzontale anche con frammenti PDF orientati verticalmente", () => {
  const item = (x, y, str) => ({ str, width: str.length * 4, transform: [0, 1, -1, 0, x, y] });
  const items = [
    item(20, 500, "PAGA BASE"),
    item(110, 500, "1.468,88000"),
    item(20, 480, "SCATTI"),
    item(110, 480, "84,52000")
  ];
  const lines = __test.textItemsToLines(items, 0, true);
  assert.match(lines.join("\n"), /PAGA BASE 1\.468,88000/);
  assert.match(lines.join("\n"), /SCATTI 84,52000/);
});

test("Securpol Zucchetti: considera testo nativo anche il layout con PERIODO DI RIFERIMENTO", () => {
  const text = `SECURPOL SPA
PERIODO DI RIFERIMENTO Settembre 2026
ELEMENTI DELLA RETRIBUZIONE
Paga base Scatti 1.468,88000 84,52000
Z00001 Retribuzione 896,19
F02010 IRPEF lorda 458,58
F09110 Addizionale regionale 67,49 33,75
F09130 Addizionale comunale 27,08 13,54`;
  assert.equal(__test.hasUsablePdfText(text), true);
  assert.equal(__test.hasUsablePdfText("testo casuale senza dati utili"), false);
  assert.equal(__test.hasUsablePdfText(""), false);
});

test("riconosce i sei turni G4 e il riposo programmato", () => {
  const text = `AZIENDA G4 VIGILANZA
PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026
16 lun 08:00 16:00 POLICLINICO - GINECOLOGIA OSTETRICIA 8,00
17 mar 06:00 14:00 POLICLINICO - PADIGLIONE OCULISTICO 8,00
18 mer 14:00 22:00 POLICLINICO - PSICHIATRIA 8,00
19 gio 22:00 06:00 POLICLINICO - NEUROPSICHIATRIA INFANTILE 8,00
20 ven 22:00 06:00 POLICLINICO - PS CAMERA CALDA 8,00
21 sab 22:00 06:00 POLICLINICO - PS CAMERA CALDA 8,00
22 dom RIPOSO SEMPLICE`;
  const shifts = __test.parseShifts(text);
  assert.equal(shifts.length, 7);
  assert.equal(shifts[0].date, "2026-11-16");
  assert.equal(shifts[0].start_time, "08:00");
  assert.equal(shifts[0].end_time, "16:00");
  assert.match(shifts[0].post, /GINECOLOGIA OSTETRICIA/);
  assert.equal(shifts[3].date, "2026-11-19");
  assert.equal(shifts[3].hours, 8);
  assert.equal(shifts[6].type, "riposo");
});


test("riconosce i turni Securpol con due servizi nello stesso giorno e riposo compensativo", () => {
  const text = `SECURPOL PUGLIA
PERIODO: 16/10/2026 - 22/10/2026
16/10/26 VEN 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO AREA VERDE
14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI INGRESSO VARCO VIA STORELLI
17/10/26 SAB 18,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI U.O. PSICHIATRIA UNIVERSITARIA
18/10/26 DOM 18,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI FARMACIA MODUGNO
19/10/26 LUN 18,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO OCULISTICO
20/10/26 MAR 22,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI P.S. VARCO VIALE ENNIO
21/10/26 MER RIPOSO COMPENSATIVO
22/10/26 GIO 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI INGRESSO P.S. VARCO PIETROCOLA`;
  const shifts = __test.parseShifts(text);
  assert.equal(shifts.length, 8);
  assert.equal(shifts[0].date, "2026-10-16");
  assert.equal(shifts[0].start_time, "06:00");
  assert.equal(shifts[1].date, "2026-10-16");
  assert.equal(shifts[1].start_time, "14:00");
  assert.match(shifts[0].post, /PRONTO SOCCORSO AREA VERDE/);
  assert.equal(shifts[6].type, "riposo_compensativo");
  assert.equal(shifts[7].date, "2026-10-22");
});


test("riconosce il cedolino Zucchetti Securpol: paga base, scatti, voci e netto", () => {
  const text = `SECURPOL SPA\nPERIODO DI RIFERIMENTO SETTEMBRE 2026
LIVELLO 4
GUARDIA PART.GIUR.
CNEL HV17
Paga base Scatti
RETRIBUZIONE
I I 1.468,88000 84,52000
PROSSIMO SCATTO 7-2027 TOTALE 1.553,40000
* * Z00001 Retribuzione 59,74615 15,00000 GG 896,19
* * Z00250 Ferie godute 59,74615 11,00000 GG 657,21
* * Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75
* * 000293 IND.LAV.DOMENICA 0,71000 16,00000 ORE 11,36
* * 004096 IND.LAV.NOTT. 4,18000 6,00000 GG 25,08
ZPS000 Trattenuta sindacale 1,00000 14,69
Z00000 Contributo IVS 2.234,00 9,19000 % 205,31
F02010 IRPEF lorda 458,58
F03020 Ritenute IRPEF 235,71
F09110 Addizionale regionale 2025 PUGLIA Residuo 67,49 33,75
F09130 Addizionale comunale 2025 Residuo 27,08 13,54
F09140 Acconto addiz. comunale 2026 Residuo 13,50 6,76
ZP9960 Arrotond. mese pr. 0,71
ARROTONDAMENTO 0,57
TOTALE COMPETENZE 2.234,43
TOTALE TRATTENUTE 592,00
NETTO DEL MESE 1.643,00`;
  const payroll = __test.parsePayroll(text);
  assert.equal(payroll.profile.cnel, "HV17");
  assert.equal(payroll.profile.company, "SECURPOL");
  assert.equal(payroll.profile.payroll_month, "SETTEMBRE 2026");
  assert.equal(payroll.profile.level, "4");
  assert.match(payroll.profile.role, /GUARDIA PART/);
  assert.equal(payroll.values.paga_base, 1468.88);
  assert.equal(payroll.values.scatti, 84.52);
  assert.match(payroll.evidence.paga_base, /PAGA BASE.*1\.468,88000/i);
  assert.match(payroll.evidence.scatti, /SCATTI.*84,52000/i);
  const items = payroll.payroll_items;
  const find = label => items.find(x => x.label === label);
  assert.equal(find("Retribuzione")?.competence, 896.19);
  assert.equal(find("Ferie godute")?.competence, 657.21);
  assert.equal(find("Straordinario 30%")?.competence, 472.75);
  assert.equal(find("Straordinario 30%")?.base, "11,67295");
  assert.equal(find("Straordinario 30%")?.quantity, "40,50000");
  assert.equal(find("Straordinario 30%")?.unit, "ORE");
  assert.equal(find("IND.LAV.DOMENICA")?.competence, 11.36);
  assert.equal(find("IND.LAV.NOTT.")?.competence, 25.08);
  assert.equal(find("Addizionale regionale 2025 PUGLIA Residuo")?.withholding, 33.75);
  assert.equal(find("Acconto addiz. comunale 2026 Residuo")?.withholding, 6.76);
  assert.equal(find("TOTALE COMPETENZE")?.competence, 2234.43);
  assert.equal(find("TOTALE TRATTENUTE")?.withholding, 592);
  assert.equal(find("NETTO DEL MESE")?.competence, 1643);
  assert.equal(find("Arrotond. mese pr.")?.adjustment, 0.71);
  assert.equal(find("ARROTONDAMENTO")?.adjustment, 0.57);
});

test("Securpol: separa le righe economiche accodate e conserva i riposi non goduti senza duplicare lo straordinario", () => {
  const text = [
    "SECURPOL SPA",
    "PERIODO DI RIFERIMENTO SETTEMBRE 2026",
    "PAGA BASE 1.468,88000 SCATTI 84,52000",
    "* * Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75 €Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75 €",
    "* * 001367 RIPOSI NON GODUTI 40% 83,64462 2,00000 GG 167,29",
    "* * Z00001 Retribuzione 59,74615 15,00000 GG 896,19",
    "TOTALE COMPETENZE 2.234,43"
  ].join("\n");
  const payroll = __test.parsePayroll(text);
  const items = payroll.payroll_items;
  const riposi = items.filter(x => /RIPOSI NON GODUTI/i.test(x.label));
  const straordinari = items.filter(x => /STRAORDINARIO 30%/i.test(x.label));
  assert.equal(riposi.length, 1, JSON.stringify(items, null, 2));
  assert.equal(riposi[0].code, "001367");
  assert.equal(riposi[0].competence, 167.29);
  assert.equal(straordinari.length, 1, JSON.stringify(items, null, 2));
  assert.equal(straordinari[0].competence, 472.75);
});

test("Securpol Zucchetti: riconosce tutte le trattenute e separa imponibili, detrazioni e arrotondamenti", () => {
  const text = `SECURPOL SPA
PERIODO DI RIFERIMENTO SETTEMBRE 2026
* * Z00001 Retribuzione 59,74615 15,00000 GG 896,19
* * Z00250 Ferie godute 59,74615 11,00000 GG 657,21
* * Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75
* * 000293 IND.LAV.DOMENICA 0,71000 16,00000 ORE 11,36
* * 001226 Buoni pasto CIT BARI BAT 5,29000 13,00000 GG (68,77)
* * 001367 RIPOSI NON GODUTI 40% 83,64462 2,00000 GG 167,29
* * 004095 PIANT.FISSO DIURNO 0,65000 7,00000 GG 4,55
* * 004096 IND.LAV.NOTT. (SNPF) 4,18000 6,00000 GG 25,08
400033 Cessione salari Residuo 5.184,00 64,00
ZP9960 Arrotond. mese pr. 0,71
ZPS000 Trattenuta sindacale 1,00000 14,69
000729 Fondo assistenza sanitaria C/Ditta (10,00)
Z00000 Contributo IVS 2.234,00 9,19000 % 205,31
Z00055 FIS D.Lgs.148/2015 oltre 15dip 2.234,00 0,26667 % 5,96
Z00071 Contributo CIGS 2.234,00 0,30000 % 6,71
000097 CONTR COASCO 1.468,88 0,10000 % 1,47
F02000 Imponibile IRPEF 1.993,82
F02010 IRPEF lorda 458,58
F02500 Detrazioni lav.dip. 140,68
F02801 Ulteriore detrazione L.207/24 82,19
F03020 Ritenute IRPEF 235,71
F03321 Imponibile magg/ind. L.199/25 c10 22,63
F03326 Imposta sostitutiva L.199/25 c10 3,39
F09110 Addizionale regionale 2025 PUGLIA Residuo 67,49 33,75
F09130 Addizionale comunale 2025 SANNICANDRO DI BAR Residuo 27,08 13,54
F09140 Acconto addiz. comunale 2026 Residuo 13,50 6,76
TOTALE COMPETENZE 2.234,43
TOTALE TRATTENUTE 592,00
NETTO DEL MESE 1.643,00`;
  const items = __test.parsePayroll(text).payroll_items;
  const find = label => items.find(x => x.label === label);
  assert.equal(find("Contributo CIGS")?.withholding, 6.71);
  assert.equal(find("CONTR COASCO")?.withholding, 1.47);
  assert.equal(find("Imponibile IRPEF")?.tax_base, 1993.82);
  assert.equal(find("IRPEF lorda")?.tax_base, 458.58);
  assert.equal(find("Detrazioni lav.dip.")?.tax_deduction, 140.68);
  assert.equal(find("Ulteriore detrazione L.207/24")?.tax_deduction, 82.19);
  assert.equal(find("Ritenute IRPEF")?.withholding, 235.71);
  assert.equal(find("Imponibile magg/ind. L.199/25 c10")?.tax_base, 22.63);
  assert.equal(find("Imposta sostitutiva L.199/25 c10")?.withholding, 3.39);
  assert.equal(find("Acconto addiz. comunale 2026 Residuo")?.withholding, 6.76);
  assert.equal(find("Arrotond. mese pr.")?.adjustment, 0.71);
  const individualDeductions = items.filter(x => x.code && x.withholding !== null);
  const adjustments = items.filter(x => x.code && x.adjustment !== null);
  const reconciledTotal = individualDeductions.reduce((sum, x) => sum + x.withholding, 0) +
    adjustments.reduce((sum, x) => sum + x.adjustment, 0);
  assert.equal(Math.round(reconciledTotal * 100) / 100, 592.00);
  assert.equal(find("TOTALE COMPETENZE")?.competence, 2234.43);
  assert.equal(find("TOTALE TRATTENUTE")?.withholding, 592.00);
  assert.equal(find("NETTO DEL MESE")?.competence, 1643.00);
});

test("classifica separatamente le addizionali regionali e comunali e l'IRPEF", () => {
  const text = `SECURPOL SPA
9117 RATA ADDIZ.REGIONALE A.P. 26,27
9119 RATA ADD.COMUNALE A.P. 10,74
9120 ADDIZIONALE COMUNALE ACCONTO 5,00
9121 ADDIZIONALE PROVINCIALE 3,50
9100 IRPEF ERARIO 120,50`;
  const result = __test.parsePayroll(text);
  assert.deepEqual(result.local_taxes.map(x => [x.code,x.kind,x.amount,x.period]), [
    ["9117","regionale",26.27,"anno precedente"],
    ["9119","comunale",10.74,"anno precedente"],
    ["9120","comunale",5,"acconto"],
    ["9121","provinciale",3.5,"non specificato"],
    ["9100","irpef",120.5,"non specificato"]
  ]);
});

test("Securpol layout: conserva paga base e scatti quando seguono voci straordinario", () => {
  const payrollText = `SECURPOL SPA
PERIODO DI RIFERIMENTO Settembre 2026
Livello 4 CNEL HV17
Ore ordinarie 87,00
Ore straordinarie 6,00
Paga base 1.234,56000 Scatti 45,67000
Z40030 Straordinario 30% 10,12345 6,00000 ORE 60,74
001367 RIPOSI NON GODUTI 40% 70,00000 1,00000 GG 70,00`;
  const statinoText = `Settembre 2026
LU 1 FE 7,15
MA 2
ME 3 7,15 0,30 ST 0,30
Ore ordinarie 87,00hm FE FERIE 72,30hm ST STRAORDINARIO 6,00hm`;
  const payroll = __test.parsePayroll(payrollText, [], statinoText);
  assert.equal(payroll.profile.company, "SECURPOL");
  assert.equal(payroll.profile.cnel, "HV17");
  assert.equal(payroll.profile.level, "4");
  assert.equal(payroll.values.paga_base, 1234.56);
  assert.equal(payroll.values.scatti, 45.67);
  assert.match(payroll.evidence.paga_base, /PAGA BASE.*1\.234,56000/i);
  assert.match(payroll.evidence.scatti, /SCATTI.*45,67000/i);
  assert.equal(payroll.values.ore_mensili, undefined);
  assert.equal(payroll.evidence.ore_mensili, undefined);
});

test("Securpol: ricompone un mese completo distinguendo turni, ferie e riposi", () => {
  const roster = `PERIODO: 01/09/2026 - 30/09/2026
01/09/26 MAR FERIE - DA PIANO FERIE AZ
02/09/26 MER TURNO DI RIPOSO
03/09/26 GIO 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
04/09/26 VEN 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
05/09/26 SAB FERIE - DA PIANO FERIE AZ
06/09/26 DOM FERIE - DA PIANO FERIE AZ
07/09/26 LUN 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
08/09/26 MAR 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
09/09/26 MER FERIE - DA PIANO FERIE AZ
10/09/26 GIO FERIE - DA PIANO FERIE AZ
11/09/26 VEN 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
12/09/26 SAB 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
13/09/26 DOM FERIE - DA PIANO FERIE AZ
14/09/26 LUN FERIE - DA PIANO FERIE AZ
15/09/26 MAR 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
16/09/26 MER 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
17/09/26 GIO FERIE - DA PIANO FERIE AZ
18/09/26 VEN FERIE - DA PIANO FERIE AZ
19/09/26 SAB 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
20/09/26 DOM 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
21/09/26 LUN FERIE - DA PIANO FERIE AZ
22/09/26 MAR RIPOSO COMPENSATIVO (6+1+1)
23/09/26 MER 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
24/09/26 GIO 06,00 14,00 VIGILANZA FISSA POSTAZIONE TEST
25/09/26 VEN RIPOSO COMPENSATIVO (6+1+1)
26/09/26 SAB TURNO DI RIPOSO
27/09/26 DOM RIPOSO COMPENSATIVO (6+1+1)
28/09/26 LUN RIPOSO COMPENSATIVO (6+1+1)
29/09/26 MAR TURNO DI RIPOSO
30/09/26 MER TURNO DI RIPOSO`;
  const shifts = __test.parseShifts(roster);
  const dates = [...new Set(shifts.map(item => item.date))].sort();
  const workDates = [...new Set(shifts.filter(item => item.type === "turno").map(item => item.date))];
  const leaveDates = [...new Set(shifts.filter(item => item.type === "ferie").map(item => item.date))];
  const restDates = [...new Set(shifts.filter(item => ["riposo","riposo_compensativo"].includes(item.type)).map(item => item.date))];
  const shiftHours = Math.round(shifts.filter(item => item.type === "turno").reduce((sum,item) => sum + item.hours,0)*100)/100;
  assert.equal(dates.length, 30);
  assert.equal(workDates.length, 12);
  assert.equal(leaveDates.length, 10);
  assert.equal(restDates.length, 8);
  assert.equal(shiftHours, 96);
});

test("Securpol: legge lo statino presenze della prima pagina senza trasformare le giornate vuote in riposi", () => {
  const statino = `Settembre 2026
MA 1 FE 7,15
ME 2
GI 3
ME 16 7,15 0,45 ST 0,45
Ore ordinarie 94,15hm FE FERIE 79,45hm ST STRAORDINARIO 40,30hm`;
  const attendance = __test.parsePayrollAttendanceFromText(statino);
  assert.equal(attendance.period, "SETTEMBRE 2026");
  assert.deepEqual(attendance.totals, {ordinary:94.25,ferie:79.75,straordinario:40.5,straordinario_feriale:40.5,straordinario_festivo:null});
  assert.deepEqual(attendance.days[0], {
    date:"2026-09-01",weekday:"MA",ordinary_hours:null,overtime_hours:null,
    ferie_hours:7.25,codes:["FE"],status:"presenza o causale registrata"
  });
  assert.equal(attendance.days[1].date, "2026-09-02");
  assert.equal(attendance.days[1].status, "nessuna presenza o causale indicata");
  const workedDay=attendance.days.find(day=>day.date==="2026-09-16");
  assert.deepEqual([workedDay.ordinary_hours,workedDay.overtime_hours],[7.25,0.75]);
  const payroll = __test.parsePayroll("SECURPOL SPA\\nSETTEMBRE 2026", [], statino);
  assert.deepEqual(payroll.attendance.totals, attendance.totals);
});

test("Securpol novembre: somma ST e SH nello straordinario e conserva la causale festiva", () => {
  const statino = `Novembre 2026
DO 1 7,15 4,45 SH 4,45
LU 2 7,15 4,45 ST 4,45
MA 3 7,15 4,45 ST 4,45
ME 4 7,15 0,45 ST 0,45
Ore ordinarie 174,00hm
FE FERIE 7,15hm
ST STRAORDINARIO 85,15hm
SH STRAORD.FEST. 4,45hm`;
  const attendance = __test.parsePayrollAttendanceFromText(statino);
  assert.equal(attendance.totals.straordinario_feriale, 85.25);
  assert.equal(attendance.totals.straordinario_festivo, 4.75);
  assert.equal(attendance.totals.straordinario, 90);
  assert.deepEqual(attendance.days[0].codes, ["SH"]);
  assert.equal(attendance.days[0].overtime_hours, 4.75);
  assert.equal(attendance.days[1].overtime_hours, 4.75);
  const payroll = __test.parsePayroll("SECURPOL SPA\\nNOVEMBRE 2026", [], statino);
  assert.equal(payroll.attendance.totals.straordinario, 90);

  const october = __test.parsePayrollAttendanceFromText(`Ottobre 2026
GI 1 7,15 0,45 ST 0,45
DO 4 7,15 4,45 SH 4,45
Ore ordinarie 188,30hm
ST STRAORDINARIO 82,45hm
SH STRAORD.FEST. 4,45hm`);
  assert.equal(october.totals.straordinario_feriale, 82.75);
  assert.equal(october.totals.straordinario_festivo, 4.75);
  assert.equal(october.totals.straordinario, 87.5);
  assert.equal(october.days[1].codes.includes("SH"), true);
  assert.equal(october.days[1].overtime_hours, 4.75);
});

test("riconosce i campi principali e le voci di un cedolino G4 HV17", () => {
  const text = `G4 VIGILANZA S.P.A.
SERVIZI FIDUCIARI
MESE RETRIBUITO SETTEMBRE 2026
LIVELLO COD. % P. TIME ORE CCNL GG. DATA CESSAZIONE LIV CCNL 1.296,43 22 PORTIERE PRIVATO 85 D 4 173,00 22
P.B.T.C. 1.281,43 SCATTI ANZ 15,00
8002 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43
8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96
8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97
8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93
866 INDENNITA' SESTO GIORNO 3,00 5,89286 17,68
8025 LAVORO STRAORD. 25% 1,00 9,36727 9,37
0001 CONTRIBUTI SOCIALI 1.593,00 9,19000 % 146,40
173 QUATTORDICESIMA RES.MESE 1,00 108,03583 108,04
9117 RATA ADDIZ.REGIONALE A.P. 26,27
9119 RATA ADD.COMUNALE A.P. 10,74
9999 CTR C/AZIE FASIV antic. f 10,00
9838 IMPOSTA SOST. 5% L.199/25 12,70
Codice CNEL HV17
TOTALE LORDO IMPON. CONTR. SOC. CONTRIBUTO 1 CONTRIBUTO 2 CONTRIBUTO 3 CONTRIBUTO 4 CONTRIBUTO 5 TOTALE CONTRIBUTI SOCIALI
1.593,38 1.593,00 155,48 2,78 158,26
IMP. T.S. TFR ANTE 2001 NETTO %
TOTALE TRATTENUTE IRPEF T.S.
12,70
IMP. T.S. ARR. A.P. % IRPEF A.P. ONERI DEDUCIBILI IMPONIBILE IRPEF IRPEF LORDA TOTALE DETRAZIONI TOTALE TRATTENUTE IRPEF
1.183,93 272,30 225,21 47,09
ACCONTO RATA PRESTITO RESIDUO PRESTITO TRATT. SINDACALE COVELCO ARROTOND. PRECED. TRATTENUTE CORPO TOTALE TRATTENUTE
12,81 0,88 37,01 268,75
NETTO BUSTA ATTUALE
0,54 1.382,00
FERIE A.P. FERIE MAT. FERIE GOD. FERIE RES.
16,51 8,56 7,95 36,00`;
  const payroll = __test.parsePayroll(text);
  assert.equal(payroll.profile.cnel, "HV17");
  assert.equal(payroll.profile.company, "G4 VIGILANZA");
  assert.equal(payroll.profile.payroll_month, "SETTEMBRE 2026");
  assert.equal(payroll.profile.role, "PORTIERE PRIVATO");
  assert.equal(payroll.profile.level, "4");
  assert.equal(payroll.values.ore_mensili, 173);
  assert.match(payroll.evidence.ore_mensili, /ORE CCNL.*173,00/i);
  assert.equal(payroll.values.paga_base, 1281.43);
  assert.equal(payroll.values.scatti, 15);
  const items = payroll.payroll_items;
  const find = label => items.find(x => x.label === label);
  assert.equal(find("LAVORO ORDINARIO (giorni)")?.competence, 1296.43);
  assert.equal(find("LAVORO ORDINARIO (giorni)")?.quantity, "22,00");
  assert.equal(find("LAVORO ORDINARIO (giorni)")?.base, "58,92864");
  assert.equal(find("STRAOR. DOMEN./FEST. 50%")?.competence, 44.96);
  assert.equal(find("STRAOR. DOMEN./FEST. 50%")?.quantity, "4,00");
  assert.equal(find("STRAOR. DOMEN./FEST. 50%")?.base, "11,24072");
  assert.equal(find("CONTRIBUTI SOCIALI")?.base, "1.593,00");
  assert.equal(find("CONTRIBUTI SOCIALI")?.rate, "9,19000%");
  assert.equal(find("CONTRIBUTI SOCIALI")?.withholding, 146.4);
  assert.equal(find("LAV.DOMEN. solo magg. 15%")?.competence, 35.97);
  assert.equal(find("LAV. STRAORD. NOTT.35%")?.competence, 80.93);
  assert.equal(find("INDENNITA' SESTO GIORNO")?.competence, 17.68);
  assert.equal(find("QUATTORDICESIMA RES.MESE")?.competence, 108.04);
  assert.equal(find("IMPOSTA SOST. 5% L.199/25")?.withholding, 12.70);
  assert.equal(find("RATA ADDIZ.REGIONALE A.P.")?.withholding, 26.27);
  assert.equal(find("RATA ADD.COMUNALE A.P.")?.withholding, 10.74);
  assert.equal(items.some(item => /FASIV/i.test(item.label)), false);
  assert.equal(find("TOTALE LORDO")?.competence, 1593.38);
  assert.equal(find("TOTALE CONTRIBUTI SOCIALI")?.withholding, 158.26, JSON.stringify(items.filter(x => /TOTALE|NETTO/.test(x.label))));
  assert.equal(find("NETTO BUSTA")?.competence, 1382);
  assert.equal(find("TOTALE TRATTENUTE IRPEF T.S.")?.withholding, 12.70);
  assert.equal(find("TOTALE TRATTENUTE IRPEF")?.withholding, 47.09);
  assert.equal(find("TOTALE TRATTENUTE")?.withholding, 268.75);
});


test("G4 Zucchetti: legge i saldi ferie e permessi dalle colonne senza spostare i valori", () => {
  const item = (x, y, str) => ({ str, width: str.length * 4, transform: [1, 0, 0, 1, x, y] });
  const items = [
    item(27, 623.5, "FERIE A.P."), item(77, 623.5, "FERIE MAT."),
    item(120, 623.5, "FERIE GOD."), item(166, 623.5, "FERIE RES."),
    item(211, 623.5, "PERMESSI A.P."), item(256, 623.5, "PERMESSI MAT."),
    item(302, 623.5, "PERMESSI GOD."), item(347, 623.5, "PERMESSI RES."),
    item(84.5, 636.5, "16,51"), item(138.5, 636.5, "8,56"),
    item(186.5, 636.5, "7,95"), item(264.5, 636.5, "36,00"),
    item(360.5, 636.5, "36,00")
  ];
  const payroll = __test.parsePayroll("G4 VIGILANZA S.P.A.\nTOTALE TRATTENUTE 268,75", [{items,rotate:0}]);
  assert.deepEqual(payroll.leave, {
    ferie: {opening:null,maturate:16.51,godute:8.56,residue:7.95,unit:null},
    permessi: {opening:null,maturate:36,godute:null,residue:36,unit:null}
  });
});

test("Securpol Zucchetti: legge residuo, maturato, goduto e saldo ferie", () => {
  const item = (x, y, str) => ({ str, width: str.length * 4, transform: [1, 0, 0, 1, x, y] });
  const items = [
    item(122, 704.1, "Residuo"), item(152, 704.1, "AP"),
    item(187.8, 704.1, "Maturato"), item(251.7, 704.1, "Goduto"), item(316.2, 704.1, "Saldo"),
    item(30.3, 714.5, "Ferie"), item(122.1, 714.5, "34,25000"),
    item(187.8, 714.5, "17,25000"), item(251.7, 714.5, "13,00000"),
    item(316.2, 714.5, "38,50000")
  ];
  const payroll = __test.parsePayroll("SECURPOL SPA\nFerie 34,25000 17,25000 13,00000 38,50000", [{items,rotate:0}]);
  assert.deepEqual(payroll.leave, {
    ferie: {opening:34.25,maturate:17.25,godute:13,residue:38.5,unit:null},
    permessi: {opening:null,maturate:null,godute:null,residue:null,unit:null}
  });
});

test("Non somma contributi figurativi o a carico azienda come trattenute personali", () => {
  const payroll = __test.parsePayroll(`SECURPOL SPA
004101 CONTRIBUTO COASCO (FIG.) 1.468,88000 1,00000 MESE (1.468,88)
000729 Fondo assistenza sanitaria C/Ditta (10,00)
001226 Buoni pasto 5,29000 13,00000 GG (68,77)
004095 PIANT.FISSO DIURNO 0,65000 7,00000 GG 4,55`);
  const labels = payroll.payroll_items.map(item => item.label);
  assert.equal(labels.some(label => /COASCO \\(FIG\\.\\)/i.test(label)), false);
  assert.equal(labels.some(label => /Fondo assistenza sanitaria/i.test(label)), false);
  assert.equal(payroll.payroll_items.find(item => /Buoni pasto/i.test(item.label))?.withholding, null);
  assert.equal(payroll.payroll_items.find(item => /Buoni pasto/i.test(item.label))?.benefit, 68.77);
  assert.equal(payroll.payroll_items.find(item => /PIANT.FISSO DIURNO/i.test(item.label))?.competence, 4.55);
});

test("ricostruisce le 11 voci del PDF Securpol ruotato con due postazioni nello stesso giorno", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [
    item(648, 10, "04/12/26 VEN 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"),
    item(636, 10, "14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO TRIAGE P.ZZA GIULIO CESARE 11 BARI 70100 BA"),
    item(612, 10, "05/12/26 SAB 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"),
    item(600, 10, "14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO AREA VERDE P.ZZA GIULIO CESARE 11 BARI 70100 BA"),
    item(576, 10, "06/12/26 DOM 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"),
    item(564, 10, "14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO OCULISTICO P.ZZA GIULIO CESARE 11 BARI 70100 BA"),
    item(540, 10, "07/12/26 LUN 18,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI FARMACIA MODUGNO P.ZZA GIULIO CESARE 11 BARI 70100 BA"),
    item(516, 10, "08/12/26 MAR RIPOSO COMPENSATIVO (6+1+"),
    item(492, 10, "09/12/26 MER 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"),
    item(468, 10, "10/12/26 GIO 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"),
    item(456, 10, "14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI INGRESSO VARCO VIA STORELLI P.ZZA GIULIO CESARE 11 BARI 70100 BA")
  ];
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts(reconstructed);
  assert.equal(shifts.length, 11, JSON.stringify({reconstructed, shifts}, null, 2));
  assert.deepEqual(shifts.map(x => x.date), [
    "2026-12-04", "2026-12-04", "2026-12-05", "2026-12-05",
    "2026-12-06", "2026-12-06", "2026-12-07", "2026-12-08",
    "2026-12-09", "2026-12-10", "2026-12-10"
  ]);
  assert.equal(shifts[1].post.includes("TRIAGE"), true);
  assert.equal(shifts[5].post.includes("OCULISTICO"), true);
  assert.equal(shifts[6].start_time, "18:00");
  assert.equal(shifts[6].end_time, "06:00");
  assert.equal(shifts[7].type, "riposo_compensativo");
  assert.equal(shifts[10].post.includes("STORELLI"), true);
});


test("Securpol: raggruppa frammenti di testo verticali con coordinate reali del PDF", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [];
  const addDay = (date, weekday, x, first, second) => {
    items.push(item(x, 940.4, date + " " + weekday));
    const addColumn = (cx, parts) => {
      if (!parts) return;
      const ys = [863.6, 801.2, 642.8, 465.2];
      parts.forEach((part, i) => items.push(item(cx, ys[i], part)));
    };
    addColumn(x + 0.6, first);
    addColumn(x - 15.5, second);
  };
  const common = ["06,00 14,00", "VIGILANZA FISSA", "AOUC POLICLINICO BARI", "RONDA ISPETTIVA VIA G. AMENDOLA"];
  const second = (time, post) => [time, "VIGILANZA FISSA", "AOUC POLICLINICO BARI", post];
  addDay("04/12/26", "VEN", 648.2, common, second("14,00 18,00", "PRONTO SOCCORSO TRIAGE"));
  addDay("05/12/26", "SAB", 612.2, common, second("14,00 18,00", "PRONTO SOCCORSO AREA VERDE"));
  addDay("06/12/26", "DOM", 576.2, common, second("14,00 18,00", "PRONTO SOCCORSO OCULISTICO"));
  addDay("07/12/26", "LUN", 540.2, ["18,00 6,00", "VIGILANZA FISSA", "AOUC POLICLINICO BARI", "FARMACIA MODUGNO"]);
  items.push(item(516.2, 940.4, "08/12/26 MAR"), item(516.8, 801.2, "RIPOSO COMPENSATIVO"));
  addDay("09/12/26", "MER", 492.2, common);
  addDay("10/12/26", "GIO", 468.2, common, second("14,00 18,00", "INGRESSO VARCO VIA STORELLI"));

  const reconstructed = __test.textItemsToLines(items).join("\n");
  const firstOnly = __test.parseShifts("04/12/26 VEN 06,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA");
  assert.equal(firstOnly.length, 1, JSON.stringify(firstOnly));
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 10/12/2026\n" + reconstructed);
  assert.equal(shifts.length, 11, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual(shifts.map(x => x.date), [
    "2026-12-04", "2026-12-04", "2026-12-05", "2026-12-05",
    "2026-12-06", "2026-12-06", "2026-12-07", "2026-12-08",
    "2026-12-09", "2026-12-10", "2026-12-10"
  ]);
  assert.equal(shifts[0].start_time, "06:00");
  assert.equal(shifts[1].post.includes("TRIAGE"), true);
  assert.equal(shifts[3].post.includes("AREA VERDE"), true);
  assert.equal(shifts[5].post.includes("OCULISTICO"), true);
  assert.deepEqual([shifts[6].start_time, shifts[6].end_time, shifts[6].hours], ["18:00", "06:00", 12]);
  assert.equal(shifts[7].type, "riposo_compensativo");
  assert.equal(shifts[10].post.includes("STORELLI"), true);
});


test("Securpol: trova l'ancora data anche se PDF.js restituisce prima un frammento della stessa colonna", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [
    item(648, 940.4, "VEN"), item(648.6, 940.4, "04/12/26"),
    item(648.6, 863.6, "06,00 14,00"),
    item(648.6, 801.2, "VIGILANZA FISSA"),
    item(648.6, 642.8, "AOUC POLICLINICO BARI"),
    item(648.6, 465.2, "RONDA ISPETTIVA"),
    item(612, 940.4, "SAB"), item(612.6, 940.4, "05/12/26"),
    item(612.6, 863.6, "06,00 14,00"),
    item(612.6, 801.2, "VIGILANZA FISSA"),
    item(612.6, 642.8, "AOUC POLICLINICO BARI"),
    item(612.6, 465.2, "RONDA ISPETTIVA"),
    item(576, 940.4, "DOM"), item(576.6, 940.4, "06/12/26"),
    item(576.6, 863.6, "06,00 14,00"),
    item(576.6, 801.2, "VIGILANZA FISSA"),
    item(576.6, 642.8, "AOUC POLICLINICO BARI"),
    item(576.6, 465.2, "RONDA ISPETTIVA"),
    item(540, 940.4, "LUN"), item(540.6, 940.4, "07/12/26"),
    item(540.6, 863.6, "18,00 6,00"),
    item(540.6, 801.2, "VIGILANZA FISSA"),
    item(540.6, 642.8, "AOUC POLICLINICO BARI"),
    item(540.6, 465.2, "FARMACIA MODUGNO"),
    item(516, 940.4, "MAR"), item(516.6, 940.4, "08/12/26"),
    item(516.6, 801.2, "RIPOSO COMPENSATIVO"),
    item(492, 940.4, "MER"), item(492.6, 940.4, "09/12/26"),
    item(492.6, 863.6, "06,00 14,00"),
    item(492.6, 801.2, "VIGILANZA FISSA"),
    item(492.6, 642.8, "AOUC POLICLINICO BARI"),
    item(492.6, 465.2, "RONDA ISPETTIVA")
  ];
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 09/12/2026\n" + reconstructed);
  assert.ok(reconstructed.includes("07/12/26"));
  const night = shifts.find(x => x.date === "2026-12-07");
  assert.ok(night, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual([night.start_time, night.end_time, night.hours], ["18:00", "06:00", 12]);
  assert.match(night.post, /FARMACIA MODUGNO/);
});


test("Securpol PDF reale: unisce data e giorno separati da baseline diverse e conserva il notturno del 7 dicembre", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [];
  const addDay = (date, weekday, x, start, end, post, second) => {
    // Simula gli item PDF.js separati: data e weekday non condividono la stessa X.
    items.push(item(x, 940.4, date), item(x + 11.5, 940.4, weekday));
    if (start) {
      items.push(item(x + 7, 863.6, start + " " + end));
      items.push(item(x + 7, 801.2, "VIGILANZA FISSA"));
      items.push(item(x + 7, 642.8, "AOUC POLICLINICO BARI"));
      items.push(item(x + 7, 465.2, post));
    }
    if (second) {
      const sx = x - 12;
      items.push(item(sx, 863.6, second.start + " " + second.end));
      items.push(item(sx, 801.2, "VIGILANZA FISSA"));
      items.push(item(sx, 642.8, "AOUC POLICLINICO BARI"));
      items.push(item(sx, 465.2, second.post));
    }
  };
  addDay("04/12/26", "VEN", 648.156, "06,00", "14,00", "RONDA ISPETTIVA VIA G. AMENDOLA", {start:"14,00",end:"18,00",post:"PRONTO SOCCORSO TRIAGE"});
  addDay("05/12/26", "SAB", 612.156, "06,00", "14,00", "RONDA ISPETTIVA VIA G. AMENDOLA", {start:"14,00",end:"18,00",post:"PRONTO SOCCORSO AREA VERDE"});
  addDay("06/12/26", "DOM", 576.156, "06,00", "14,00", "RONDA ISPETTIVA VIA G. AMENDOLA", {start:"14,00",end:"18,00",post:"PRONTO SOCCORSO OCULISTICO"});
  addDay("07/12/26", "LUN", 540.156, "18,00", "06,00", "FARMACIA MODUGNO");
  addDay("08/12/26", "MAR", 516.156, "", "", "", null);
  items.push(item(523.156, 801.2, "RIPOSO COMPENSATIVO"));
  addDay("09/12/26", "MER", 492.156, "06,00", "14,00", "RONDA ISPETTIVA VIA G. AMENDOLA");
  addDay("10/12/26", "GIO", 468.156, "06,00", "14,00", "RONDA ISPETTIVA VIA G. AMENDOLA", {start:"14,00",end:"18,00",post:"INGRESSO VARCO VIA STORELLI"});
  items.push(item(759.3, 787.2, "Data 3/12/26 Ora 17:52:37"));
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 10/12/2026\n" + reconstructed);
  assert.equal(shifts.length, 11, JSON.stringify({ reconstructed, shifts }, null, 2));
  const night = shifts.find(x => x.date === "2026-12-07");
  assert.ok(night, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual([night.start_time, night.end_time, night.hours], ["18:00", "06:00", 12]);
  assert.match(night.post, /FARMACIA MODUGNO/);
  assert.equal(shifts.find(x => x.date === "2026-12-08")?.type, "riposo_compensativo");
});


test("Securpol ruotato: il turno notturno conserva l'ordine 18:00-06:00 dei frammenti PDF separati", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const x = 865;
  const items = [
    item(x, 940, "07/12/26 LUN"),
    item(x, 826, "18,00"),
    item(x, 775, "6,00"),
    item(x, 715, "VIGILANZA FISSA"),
    item(x, 461, "AOUC POLICLINICO BARI"),
    item(x, 260, "FARMACIA MODUGNO P.ZZA GIULIO CESARE 11 BARI 70100 BA")
  ];
  const line = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 10/12/2026\n" + line);
  assert.equal(shifts.length, 1, JSON.stringify({line,shifts}, null, 2));
  assert.deepEqual([shifts[0].date, shifts[0].start_time, shifts[0].end_time, shifts[0].hours], ["2026-12-07","18:00","06:00",12]);
  assert.match(shifts[0].post, /FARMACIA MODUGNO/);
});


test("Securpol: associa il giorno alla data anche con baseline PDF.js disallineate", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [
    item(540.2, 940.4, "07/12/26"), item(551.7, 925.0, "LUN"),
    item(547.2, 863.6, "18,00 6,00"), item(547.2, 801.2, "VIGILANZA FISSA"),
    item(547.2, 642.8, "AOUC POLICLINICO BARI"), item(547.2, 465.2, "FARMACIA MODUGNO"),
    item(516.2, 940.4, "08/12/26"), item(527.7, 925.0, "MAR"),
    item(516.8, 801.2, "RIPOSO COMPENSATIVO")
  ];
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 10/12/2026\n" + reconstructed);
  const night = shifts.find(x => x.date === "2026-12-07");
  assert.ok(night, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual([night.start_time, night.end_time, night.hours], ["18:00", "06:00", 12]);
  assert.match(night.post, /FARMACIA MODUGNO/);
});


test("Securpol OCR: ricompone orari separati su righe verticali e postazione del 7 dicembre", () => {
  const text = [
    "PERIODO: 04/12/2026 - 10/12/2026",
    "04/12/26 VEN",
    "06,00 14,00",
    "VIGILANZA FISSA",
    "AOUC POLICLINICO BARI",
    "RONDA ISPETTIVA VIA G. AMENDOLA",
    "14,00 18,00",
    "VIGILANZA FISSA",
    "AOUC POLICLINICO BARI",
    "PRONTO SOCCORSO TRIAGE",
    "07/12/26 LUN",
    "18,00",
    "6,00",
    "VIGILANZA FISSA",
    "AOUC POLICLINICO BARI",
    "FARMACIA MODUGNO P.ZZA GIULIO CESARE 11 BARI",
    "08/12/26 MAR",
    "RIPOSO COMPENSATIVO"
  ].join("\n");
  const shifts = __test.parseShifts(text);
  assert.equal(shifts.length, 4, JSON.stringify(shifts, null, 2));
  assert.deepEqual(shifts.slice(0, 3).map(x => [x.date, x.start_time, x.end_time, x.hours]), [
    ["2026-12-04", "06:00", "14:00", 8],
    ["2026-12-04", "14:00", "18:00", 4],
    ["2026-12-07", "18:00", "06:00", 12]
  ]);
  assert.match(shifts[2].post, /FARMACIA MODUGNO/);
  assert.equal(shifts[3].type, "riposo_compensativo");
});


test("Securpol PDF del 7 dicembre: data, orari e postazione sulla stessa colonna reale", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, 950-y] });
  const items = [
    // Coordinate PDF.js nello stesso verso del PDF originale: data prima, postazione dopo.
    item(543.3, 9.6, "07/12/26 LUN"),
    item(543.3, 81.6, "18,00"),
    item(543.3, 134.4, "6,00"),
    item(543.3, 148.8, "VIGILANZA FISSA"),
    item(543.3, 307.2, "AOUC POLICLINICO BARI"),
    item(543.3, 484.8, "FARMACIA MODUGNO P.ZZA GIULIO CESARE 11 BARI 70100 BA"),
    item(579.3, 9.6, "06/12/26 DOM"),
    item(519.3, 9.6, "08/12/26 MAR"),
    item(519.9, 148.8, "RIPOSO COMPENSATIVO")
  ];
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 10/12/2026\n" + reconstructed);
  const night = shifts.find(x => x.date === "2026-12-07");
  assert.ok(night, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual([night.start_time, night.end_time, night.hours], ["18:00", "06:00", 12]);
  assert.match(night.post, /FARMACIA MODUGNO/);
});


test("Securpol: conserva il turno 07/12 quando data, orari e postazione sono frammenti verticali separati", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, 950-y] });
  const items = [];
  const day = (date, weekday, x, parts) => {
    items.push(item(x, 9.6, date + " " + weekday));
    for (const [y, value] of parts) items.push(item(x + 0.6, y, value));
  };
  day("04/12/26", "VEN", 648.2, [[81.6,"6,00 14,00"],[148.8,"VIGILANZA FISSA"],[307.2,"AOUC POLICLINICO BARI"],[484.8,"RONDA ISPETTIVA"]]);
  day("05/12/26", "SAB", 612.2, [[81.6,"6,00 14,00"],[148.8,"VIGILANZA FISSA"],[307.2,"AOUC POLICLINICO BARI"],[484.8,"RONDA ISPETTIVA"]]);
  day("06/12/26", "DOM", 576.2, [[81.6,"6,00 14,00"],[148.8,"VIGILANZA FISSA"],[307.2,"AOUC POLICLINICO BARI"],[484.8,"RONDA ISPETTIVA"]]);
  day("07/12/26", "LUN", 543.3, [[81.6,"18,00"],[134.4,"6,00"],[148.8,"VIGILANZA FISSA"],[307.2,"AOUC POLICLINICO BARI"],[484.8,"FARMACIA MODUGNO P.ZZA GIULIO CESARE 11 BARI 70100 BA"]]);
  day("08/12/26", "MAR", 516.2, [[81.6,"RIPOSO COMPENSATIVO"]]);
  day("09/12/26", "MER", 492.2, [[81.6,"6,00 14,00"],[148.8,"VIGILANZA FISSA"],[307.2,"AOUC POLICLINICO BARI"],[484.8,"RONDA ISPETTIVA"]]);
  day("10/12/26", "GIO", 468.2, [[81.6,"6,00 14,00"],[148.8,"VIGILANZA FISSA"],[307.2,"AOUC POLICLINICO BARI"],[484.8,"RONDA ISPETTIVA"]]);
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 04/12/2026 - 10/12/2026\n" + reconstructed);
  const night = shifts.find(x => x.date === "2026-12-07");
  assert.ok(night, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual([night.start_time, night.end_time, night.hours], ["18:00", "06:00", 12]);
  assert.match(night.post, /FARMACIA MODUGNO/);
});


test("Securpol 11-17/12: ricostruisce colonne con frammenti X disallineati", () => {
  // Coordinate rilevate sul PDF reale: ogni giorno è una colonna X; data, orari,
  // causale e postazione sono distribuiti su baseline Y differenti.
  // La matrice neutra simula i PDF.js che non marcano il testo come ruotato.
  const item = (x, y, str) => ({ str, transform: [1, 0, 0, 1, x, 950-y] });
  const items = [];
  const work = (date, weekday, x, hours) => {
    items.push(item(x, 10, date + " " + weekday));
    items.push(item(x + 0.608, 81.6, hours));
    items.push(item(x + 0.608, 148.8, "VIGILANZA FISSA"));
    items.push(item(x + 0.608, 307.2, "AOUC POLICLINICO BARI"));
    items.push(item(x + 0.608, 484.8, "RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"));
  };
  work("11/12/26", "VEN", 648.156, "6,00 18,00");
  work("12/12/26", "SAB", 624.156, "6,00 14,00");
  work("13/12/26", "DOM", 600.156, "6,00 14,00");
  work("14/12/26", "LUN", 576.156, "6,00 14,00");
  items.push(item(552.156, 10, "15/12/26 MAR"), item(552.764, 148.8, "TURNO DI RIPOSO"));
  items.push(item(528.156, 10, "16/12/26 MER"), item(528.764, 148.8, "RIPOSO COMPENSATIVO (6+1+"));
  work("17/12/26", "GIO", 504.156, "6,00 14,00");

  // Coordinate X dei frammenti di servizio spostate di 8.5 pt rispetto
  // all'ancora data: restano nella colonna più vicina ma non condividono la X.
  for (const entry of items) {
    if (!/^(?:11\/12|12\/12|13\/12|14\/12|15\/12|16\/12|17\/12)/.test(entry.str)) {
      entry.transform[4] += 8.5;
    }
  }
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 11/12/2026 - 17/12/2026\n" + reconstructed);
  assert.equal(shifts.length, 7, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual(shifts.map(x => x.date), [
    "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14",
    "2026-12-15", "2026-12-16", "2026-12-17"
  ]);
  assert.deepEqual(shifts.slice(0, 4).map(x => [x.start_time, x.end_time]), [
    ["06:00", "18:00"], ["06:00", "14:00"], ["06:00", "14:00"], ["06:00", "14:00"]
  ]);
  assert.ok(shifts.slice(0, 4).every(x => /RONDA ISPETTIVA VIA G\. AMENDOLA/.test(x.post)));
  assert.equal(shifts[4].type, "riposo");
  assert.equal(shifts[5].type, "riposo_compensativo");
  assert.deepEqual([shifts[6].start_time, shifts[6].end_time], ["06:00", "14:00"]);
});


test("Securpol: la rotazione della pagina PDF guida la ricostruzione delle colonne", () => {
  const item = (x, y, str) => ({ str, transform: [1, 0, 0, 1, x, 950-y] });
  const items = [];
  const add = (date, weekday, x, hours, post) => {
    items.push(item(x, 10, date + " " + weekday));
    if (hours) items.push(item(x + 10, 81.6, hours));
    if (post) items.push(item(x + 10, 484.8, post));
  };
  add("11/12/26", "VEN", 648, "6,00 18,00", "RONDA ISPETTIVA VIA G. AMENDOLA");
  add("12/12/26", "SAB", 624, "6,00 14,00", "RONDA ISPETTIVA VIA G. AMENDOLA");
  add("13/12/26", "DOM", 600, "6,00 14,00", "RONDA ISPETTIVA VIA G. AMENDOLA");
  add("14/12/26", "LUN", 576, "6,00 14,00", "RONDA ISPETTIVA VIA G. AMENDOLA");
  add("15/12/26", "MAR", 552, "", "TURNO DI RIPOSO");
  add("16/12/26", "MER", 528, "", "RIPOSO COMPENSATIVO");
  add("17/12/26", "GIO", 504, "6,00 14,00", "RONDA ISPETTIVA VIA G. AMENDOLA");
  const reconstructed = __test.textItemsToLines(items, 90).join("\n");
  const shifts = __test.parseShifts("PERIODO: 11/12/2026 - 17/12/2026\n" + reconstructed);
  assert.equal(shifts.length, 7, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual(shifts.map(x => x.date), ["2026-12-11","2026-12-12","2026-12-13","2026-12-14","2026-12-15","2026-12-16","2026-12-17"]);
  assert.ok(shifts.slice(0, 4).every(x => /RONDA ISPETTIVA VIA G[.] AMENDOLA/.test(x.post)));
  assert.equal(shifts[4].type, "riposo");
  assert.equal(shifts[5].type, "riposo_compensativo");
  assert.deepEqual([shifts[6].start_time, shifts[6].end_time], ["06:00", "14:00"]);
});


test("Securpol 11-17/12: fixture con geometria e contenuto del PDF originale", () => {
  // Coordinate ricavate dai blocchi del PDF V5_71736 (n).PDF:
  // una colonna per giornata, X dei frammenti distanti circa 0,6 pt.
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [];
  const day = (date, weekday, x, hours, reason) => {
    items.push(item(x, 940.4, date + " " + weekday));
    if (hours) items.push(item(x + 0.608, 868.4, hours));
    if (reason) items.push(item(x + 0.608, 801.2, reason));
    if (hours) {
      items.push(item(x + 0.608, 642.8, "AOUC POLICLINICO BARI"));
      items.push(item(x + 0.608, 465.2, "RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"));
    }
  };
  day("11/12/26", "VEN", 648.156, "6,00 18,00", "VIGILANZA FISSA");
  day("12/12/26", "SAB", 624.156, "6,00 14,00", "VIGILANZA FISSA");
  day("13/12/26", "DOM", 600.156, "6,00 14,00", "VIGILANZA FISSA");
  day("14/12/26", "LUN", 576.156, "6,00 14,00", "VIGILANZA FISSA");
  day("15/12/26", "MAR", 552.156, "", "TURNO DI RIPOSO");
  day("16/12/26", "MER", 528.156, "", "RIPOSO COMPENSATIVO (6+1+");
  day("17/12/26", "GIO", 504.156, "6,00 14,00", "VIGILANZA FISSA");
  const reconstructed = __test.textItemsToLines(items).join("\n");
  const shifts = __test.parseShifts("PERIODO: 11/12/2026 - 17/12/2026\n" + reconstructed);
  assert.equal(shifts.length, 7, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual(shifts.map(x => x.date), [
    "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14",
    "2026-12-15", "2026-12-16", "2026-12-17"
  ]);
  assert.deepEqual(shifts.slice(0, 4).map(x => [x.start_time, x.end_time]), [
    ["06:00", "18:00"], ["06:00", "14:00"], ["06:00", "14:00"], ["06:00", "14:00"]
  ]);
  assert.ok(shifts.slice(0, 4).every(x => /RONDA ISPETTIVA VIA G[.] AMENDOLA/.test(x.post)));
  assert.equal(shifts[4].type, "riposo");
  assert.equal(shifts[5].type, "riposo_compensativo");
  assert.deepEqual([shifts[6].start_time, shifts[6].end_time], ["06:00", "14:00"]);
});


test("Securpol 11-17/12: esclude il piè di pagina dalla postazione dell’ultimo turno", () => {
  const text = [
    "Data 10/12/26 Ora 18:35:04",
    "SECURPOL PUGLIA",
    "Dipendente: 71736 ZELANO GIANFRANCO Compagnia: V5 GPG-SECURPOL SPA-BARI PERIODO: 11/12/2026 - 17/12/2026 Prog. 321",
    "11/12/26 VEN 6,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA",
    "12/12/26 SAB 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA",
    "13/12/26 DOM 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA",
    "14/12/26 LUN 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA",
    "15/12/26 MAR TURNO DI RIPOSO",
    "16/12/26 MER RIPOSO COMPENSATIVO (6+1+",
    "17/12/26 GIO 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA",
    "(SERVIZI PER DIPENDENTE)",
    "Per ricevuta",
    "ZELANO GIANFRANCO"
  ].join("\n");
  const shifts = __test.parseShifts(text);
  assert.equal(shifts.length, 7, JSON.stringify(shifts, null, 2));
  assert.deepEqual(shifts.map(x => x.date), [
    "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14",
    "2026-12-15", "2026-12-16", "2026-12-17"
  ]);
  assert.equal(shifts[5].type, "riposo_compensativo");
  assert.deepEqual([shifts[6].start_time, shifts[6].end_time], ["06:00", "14:00"]);
  assert.equal(shifts[6].post, "RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA");
  assert.doesNotMatch(shifts[6].post, /SERVIZI PER DIPENDENTE|PER RICEVUTA|ZELANO/i);
});


test("PDF Securpol reale: coordinate verticali con data a Y minore, sette giornate complete", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [];
  const addDay = (date, weekday, x, rest = "") => {
    items.push(item(x, 10, date + " " + weekday));
    if (rest) {
      items.push(item(x + 0.6, 148.8, rest));
      return;
    }
    items.push(item(x + 0.6, 81.6, "6,00 " + (date === "11/12/26" ? "18,00" : "14,00")));
    items.push(item(x + 0.6, 148.8, "VIGILANZA FISSA"));
    items.push(item(x + 0.6, 307.2, "AOUC POLICLINICO BARI"));
    items.push(item(x + 0.6, 484.8, "RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"));
  };
  addDay("11/12/26", "VEN", 648.156);
  addDay("12/12/26", "SAB", 624.156);
  addDay("13/12/26", "DOM", 600.156);
  addDay("14/12/26", "LUN", 576.156);
  addDay("15/12/26", "MAR", 552.156, "TURNO DI RIPOSO");
  addDay("16/12/26", "MER", 528.156, "RIPOSO COMPENSATIVO (6+1+");
  addDay("17/12/26", "GIO", 504.156);
  const reconstructed = __test.textItemsToLines(items, 0).join("\n");
  const shifts = __test.parseShifts(reconstructed);
  assert.equal(shifts.length, 7, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual(shifts.map(x => x.date), [
    "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14",
    "2026-12-15", "2026-12-16", "2026-12-17"
  ]);
  assert.equal(shifts[0].start_time, "06:00");
  assert.equal(shifts[0].end_time, "18:00");
  assert.match(shifts[0].post, /RONDA ISPETTIVA/);
  assert.equal(shifts[4].type, "riposo");
  assert.equal(shifts[5].type, "riposo_compensativo");
  assert.equal(shifts[6].start_time, "06:00");
  assert.equal(shifts[6].end_time, "14:00");
});


test("fallback ordine originale PDF.js: ricompone le giornate Securpol e i due riposi", () => {
  const rawItems = [
    "Data", "10/12/26", "Ora", "18:35:04",
    "PERIODO:", "11/12/2026", "-", "17/12/2026",
    "11/12/26", "VEN", "6,00", "18,00", "VIGILANZA", "FISSA", "AOUC", "POLICLINICO", "BARI", "RONDA", "ISPETTIVA", "VIA G. AMENDOLA SNC BARI 70100 BA",
    "12/12/26", "SAB", "6,00", "14,00", "VIGILANZA", "FISSA", "AOUC", "POLICLINICO", "BARI", "RONDA", "ISPETTIVA", "VIA G. AMENDOLA SNC BARI 70100 BA",
    "13/12/26", "DOM", "6,00", "14,00", "VIGILANZA", "FISSA", "AOUC", "POLICLINICO", "BARI", "RONDA", "ISPETTIVA", "VIA G. AMENDOLA SNC BARI 70100 BA",
    "14/12/26", "LUN", "6,00", "14,00", "VIGILANZA", "FISSA", "AOUC", "POLICLINICO", "BARI", "RONDA", "ISPETTIVA", "VIA G. AMENDOLA SNC BARI 70100 BA",
    "15/12/26", "MAR", "TURNO DI RIPOSO",
    "16/12/26", "MER", "RIPOSO COMPENSATIVO (6+1+",
    "17/12/26", "GIO", "6,00", "14,00", "VIGILANZA", "FISSA", "AOUC", "POLICLINICO", "BARI", "RONDA", "ISPETTIVA", "VIA G. AMENDOLA SNC BARI 70100 BA",
    "SERVIZI PER DIPENDENTE"
  ];
  const shifts = __test.parseShifts(rawItems.join("\n"));
  assert.equal(shifts.length, 7, JSON.stringify(shifts, null, 2));
  assert.deepEqual(shifts.map(x => x.type), ["turno","turno","turno","turno","riposo","riposo_compensativo","turno"]);
  assert.equal(shifts[0].start_time, "06:00");
  assert.equal(shifts[0].end_time, "18:00");
  assert.match(shifts[0].post, /RONDA ISPETTIVA/);
  assert.equal(shifts[6].date, "2026-12-17");
});


test("LETTore turni congelato 3.444: PDF Securpol 11-17 dicembre, 5 turni e 2 riposi", () => {
  const item = (x, y, str) => ({ str, transform: [0, 1, -1, 0, x, y] });
  const items = [];
  const day = (date, weekday, x, hours, reason) => {
    items.push(item(x, 940.4, date + " " + weekday));
    if (hours) items.push(item(x + 0.608, 868.4, hours));
    if (reason) items.push(item(x + 0.608, 801.2, reason));
    if (hours) {
      items.push(item(x + 0.608, 642.8, "AOUC POLICLINICO BARI"));
      items.push(item(x + 0.608, 465.2, "RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA"));
    }
  };
  day("11/12/26", "VEN", 648.156, "6,00 18,00", "VIGILANZA FISSA");
  day("12/12/26", "SAB", 624.156, "6,00 14,00", "VIGILANZA FISSA");
  day("13/12/26", "DOM", 600.156, "6,00 14,00", "VIGILANZA FISSA");
  day("14/12/26", "LUN", 576.156, "6,00 14,00", "VIGILANZA FISSA");
  day("15/12/26", "MAR", 552.156, "", "TURNO DI RIPOSO");
  day("16/12/26", "MER", 528.156, "", "RIPOSO COMPENSATIVO (6+1+");
  day("17/12/26", "GIO", 504.156, "6,00 14,00", "VIGILANZA FISSA");
  const reconstructed = shift444.textItemsToLines(items).join("\n");
  const shifts = shift444.parseShifts("PERIODO: 11/12/2026 - 17/12/2026\n" + reconstructed);
  assert.equal(shifts.length, 7, JSON.stringify({ reconstructed, shifts }, null, 2));
  assert.deepEqual(shifts.map(x => x.type), ["turno","turno","turno","turno","riposo","riposo_compensativo","turno"]);
  assert.deepEqual(shifts.slice(0, 4).map(x => [x.start_time, x.end_time]), [
    ["06:00","18:00"],["06:00","14:00"],["06:00","14:00"],["06:00","14:00"]
  ]);
  assert.ok(shifts.slice(0, 4).every(x => /RONDA ISPETTIVA VIA G[.] AMENDOLA/.test(x.post)));
  assert.deepEqual([shifts[6].start_time, shifts[6].end_time], ["06:00","14:00"]);
});



test("Securpol: usa il testo PDF originale come seconda via se la ricostruzione colonne perde i turni", () => {
  const primary = "11/12/26 VEN 6,00 18,00";
  const raw = `PERIODO: 11/12/2026 - 17/12/2026
11/12/26 VEN 6,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
12/12/26 SAB 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
13/12/26 DOM 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
14/12/26 LUN 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
15/12/26 MAR TURNO DI RIPOSO
16/12/26 MER RIPOSO COMPENSATIVO (6+1+
17/12/26 GIO 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI RONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA`;
  const shifts = shift444.parseShiftCandidates(primary, raw);
  assert.equal(shifts.length, 7);
  assert.deepEqual(shifts.map(x => x.type), ["turno","turno","turno","turno","riposo","riposo_compensativo","turno"]);
  assert.deepEqual(shifts.slice(0, 4).map(x => [x.start_time, x.end_time]), [
    ["06:00","18:00"],["06:00","14:00"],["06:00","14:00"],["06:00","14:00"]
  ]);
  assert.equal(shifts[6].date, "2026-12-17");
  assert.match(shifts[6].post, /RONDA ISPETTIVA/);
});

// Test branch: reader turni isolato dal lettore cedolini moderno.

// Avvio verifica isolata dopo aver registrato il workflow sul repository.

test("Securpol PDF: riconosce gli orari adiacenti restituiti dall'estrazione PDF", () => {
  const raw = `PERIODO:25/12/2026-31/12/2026
25/12/26VEN 6,0014,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
26/12/26SAB 6,0014,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
14,0018,00VIGILANZA FISSAAOUC POLICLINICO BARIPRONTO SOCCORSO OCULISTICO P.ZZA GIULIO CESARE 11 BARI 70100 BA
27/12/26DOM 6,0018,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
28/12/26LUN 6,0014,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
29/12/26MAR 6,0014,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
30/12/26MER 6,0014,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA
31/12/26GIO 6,0014,00VIGILANZA FISSAAOUC POLICLINICO BARIRONDA ISPETTIVA VIA G. AMENDOLA SNC BARI 70100 BA`;
  const shifts = shift444.parseShifts(raw);
  assert.equal(shifts.length, 8, JSON.stringify(shifts, null, 2));
  assert.deepEqual(shifts.map(x => [x.date,x.start_time,x.end_time]), [
    ["2026-12-25","06:00","14:00"],
    ["2026-12-26","06:00","14:00"],
    ["2026-12-26","14:00","18:00"],
    ["2026-12-27","06:00","18:00"],
    ["2026-12-28","06:00","14:00"],
    ["2026-12-29","06:00","14:00"],
    ["2026-12-30","06:00","14:00"],
    ["2026-12-31","06:00","14:00"]
  ]);
  assert.match(shifts[2].post,/PRONTO SOCCORSO OCULISTICO/i);
  assert.ok(shifts.every(x => /RONDA ISPETTIVA|PRONTO SOCCORSO/i.test(x.post)));
});

test("Zucchetti Securpol: ricompone voci spezzate tra descrizione e importo", () => {
  const text = `SECURPOL SPA
PERIODO DI RIFERIMENTO SETTEMBRE 2026
ZOO001 Retribuzione -
Competenze 896,19 €
ZO0250 Ferie godute -
Competenze 657,21 €
Z40030 Straordinario 30% -
Competenze 472,75 €
001367 RIPOSI NON GODUTI 40% -
Competenze 167,29 €
ZO0071 Contributo CIGS -
Trattenute 6,71 €
FO2010 IRPEF lorda -
Competenze 458,58 €
FO3020 Ritenute IRPEF -
Trattenute 235,71 €
FO3326 Imposta sostitutiva L.199/25 c10 -
Trattenute 3,39 €
F09110 Addizionale regionale 2025 PUGLIA residuo 67,49 -
Trattenute 33,75 €
F09130 Addizionale comunale 2025 SANNICANDRO DI BAR residuo 27,08 -
Trattenute 13,54 €`;
  const result = __test.parsePayroll(text);
  const items = result.payroll_items;
  const find = label => items.find(x => x.label === label);
  assert.equal(find("Retribuzione")?.competence, 896.19);
  assert.equal(find("Ferie godute")?.competence, 657.21);
  assert.equal(find("Straordinario 30%")?.competence, 472.75);
  assert.equal(find("RIPOSI NON GODUTI 40%")?.competence, 167.29);
  assert.equal(find("Contributo CIGS")?.withholding, 6.71);
  assert.equal(find("IRPEF lorda")?.tax_base, 458.58);
  assert.equal(find("Ritenute IRPEF")?.withholding, 235.71);
  assert.equal(find("Imposta sostitutiva L.199/25 c10")?.withholding, 3.39);
  assert.equal(find("Addizionale regionale 2025 PUGLIA residuo")?.withholding, 33.75);
  assert.equal(find("Addizionale comunale 2025 SANNICANDRO DI BAR residuo")?.withholding, 13.54);
  assert.deepEqual(result.local_taxes.map(x => [x.kind,x.amount]), [
    ["irpef",458.58],["irpef",235.71],["regionale",33.75],["comunale",13.54]
  ]);
});


test("il lettore turni effettivo classifica i riposi espliciti dopo la lettura PDF", () => {
  const raw = `PERIODO: 11/12/2026 - 17/12/2026
11/12/26 VEN 22,00 6,00 VIGILANZA FISSA POSTAZIONE A
12/12/26 SAB TURNO DI RIPOSO
13/12/26 DOM RIPOSO COMPENSATIVO
14/12/26 LUN 06,00 14,00 VIGILANZA FISSA POSTAZIONE B`;
  const parsed = shift444.parseShiftCandidates(raw, raw);
  const classified = shift444.classifyGpgRestDays(parsed);
  assert.equal(classified.find(x => x.date === "2026-12-12")?.type, "riposo");
  assert.equal(classified.find(x => x.date === "2026-12-12")?.rest_role, "smonto");
  assert.equal(classified.find(x => x.date === "2026-12-13")?.rest_role, "compensatory_rest");
  assert.equal(classified.find(x => x.date === "2026-12-12")?.cycle_basis, "inferred_previous_shift");
});


test("non interpreta una causale smonto con orari come un riposo senza turno", () => {
  const parsed = shift444.parseShiftCandidates("12/12/2026 SMONTO 06:00 14:00 POSTAZIONE A");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, "turno");
  assert.equal(parsed[0].start_time, "06:00");
  assert.equal(parsed[0].end_time, "14:00");
});


test("classifica il compensativo lavorato come tale quando il PDF riporta anche gli orari", () => {
  const parsed = shift444.parseShiftCandidates(
    "18/09/2026 RIPOSO COMPENSATIVO 06:00 14:00 VARCO PRINCIPALE"
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, "riposo_compensativo_lavorato");
  assert.equal(parsed[0].hours, 8);
  assert.match(parsed[0].post, /VARCO PRINCIPALE/);
});


test("Securpol settembre 2026: acquisisce 1-3 settembre dal PDF reale senza confondere ferie e riposi", () => {
  const raw = `SECURPOL PUGLIA
PERIODO: 01/09/2026 - 03/09/2026
01/09/26 MAR FERIE - DA PIANO FERIE AZ
02/09/26 MER TURNO DI RIPOSO
03/09/26 GIO RIPOSO COMPENSATIVO (6+1+`;
  const parsed = shift444.parseShiftCandidates(raw, raw);
  assert.equal(parsed.length, 3, JSON.stringify(parsed, null, 2));
  assert.deepEqual(parsed.map(x => [x.date, x.type]), [
    ["2026-09-01", "ferie"],
    ["2026-09-02", "riposo"],
    ["2026-09-03", "riposo_compensativo"]
  ]);
  assert.ok(parsed.every(x => x.hours === 0 && !x.start_time && !x.end_time));
  const classified = shift444.classifyGpgRestDays(parsed);
  assert.equal(classified.find(x => x.date === "2026-09-02")?.type, "riposo");
  assert.equal(classified.find(x => x.date === "2026-09-02")?.rest_role, "rest_unspecified");
  assert.equal(classified.find(x => x.date === "2026-09-03")?.type, "riposo_compensativo");
});

test("Securpol settembre 2026: legge turni notturni e spezzati dal PDF reale 18-22 settembre", () => {
  const raw = `SECURPOL PUGLIA
PERIODO: 18/09/2026 - 22/09/2026
18/09/26 VEN 22,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI U.O. PSICHIATRIA UNIVERSITARIA
19/09/26 SAB RIPOSO COMPENSATIVO (6+1+
20/09/26 DOM 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO AREA VERDE
21/09/26 LUN 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI INGRESSO VARCO VIA STORELLI
14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI PRONTO SOCCORSO OCULISTICO
22/09/26 MAR 14,00 22,00 VIGILANZA FISSA AOUC POLICLINICO BARI U.O. PSICHIATRIA UNIVERSITARIA`;
  const parsed = shift444.parseShiftCandidates(raw, raw);
  assert.equal(parsed.length, 6, JSON.stringify(parsed, null, 2));
  assert.deepEqual(parsed.map(x => [x.date, x.type, x.start_time, x.end_time]), [
    ["2026-09-18", "turno", "22:00", "06:00"],
    ["2026-09-19", "riposo_compensativo", "", ""],
    ["2026-09-20", "turno", "06:00", "14:00"],
    ["2026-09-21", "turno", "06:00", "14:00"],
    ["2026-09-21", "turno", "14:00", "18:00"],
    ["2026-09-22", "turno", "14:00", "22:00"]
  ]);
  const classified = shift444.classifyGpgRestDays(parsed);
  assert.equal(classified.find(x => x.date === "2026-09-19")?.rest_role, "compensatory_rest");
  assert.equal(classified.filter(x => x.date === "2026-09-21").length, 2);
});

test("il lettore conserva coordinate parola OCR per immagini e pagine PDF scansionate", () => {
  const layout = __test.createOcrLayoutPage({
    imageWidth: 340,
    imageHeight: 180,
    words: [
      { text: "CODICE", confidence: 98, bbox: { x0: 12, y0: 20, x1: 80, y1: 42 } },
      { text: "FISCALE", confidence: 95, bbox: { x0: 84, y0: 20, x1: 151, y1: 42 } },
      { text: "fuori", confidence: 99, bbox: { x0: 330, y0: 20, x1: 350, y1: 42 } }
    ]
  }, 2, { viewport: { width: 340, height: 180, scale: 1.7 }, rotation: 90 });
  assert.equal(layout.pageNumber, 2);
  assert.equal(layout.coordinateSpace, "rendered-image-pixels");
  assert.equal(layout.normalizedCoordinateSpace, "page-fraction-0-to-1");
  assert.deepEqual(layout.words[0].normalized, {
    x0: 12 / 340, y0: 20 / 180, x1: 80 / 340, y1: 42 / 180
  });
  assert.deepEqual([layout.imageWidth, layout.imageHeight], [340, 180]);
  assert.deepEqual(layout.viewport, { width: 340, height: 180, scale: 1.7 });
  assert.equal(layout.rotation, 90);
  assert.deepEqual(layout.words.map(word => word.text), ["CODICE", "FISCALE"]);
  assert.deepEqual(layout.words[0].bbox, { x0: 12, y0: 20, x1: 80, y1: 42 });
});

test("il lettore non dichiara coordinate se Tesseract non restituisce parole utilizzabili", () => {
  assert.equal(__test.createOcrLayoutPage({ imageWidth: 100, imageHeight: 100, words: [] }, 1), null);
  assert.equal(__test.createOcrLayoutPage({ imageWidth: 0, imageHeight: 100, words: [] }, 1), null);
});


test("Securpol 13-15 novembre 2026 preserves the actual PDF shift and compensatory-rest label", () => {
  const raw = `13/11/26 VEN 22,00 6,00 VIGILANZA FISSA AOUC POLICLINICO BARI FARMACIA MODUGNO
14/11/26 SAB RIPOSO COMPENSATIVO (6+1+
15/11/26 DOM 6,00 14,00 VIGILANZA FISSA AOUC POLICLINICO BARI PSICHIATRIA
                14,00 18,00 VIGILANZA FISSA AOUC POLICLINICO BARI VARCO STORELLI`;
  const parsed = shift444.parseShiftCandidates(raw, raw);
  const day13 = parsed.find(x => x.date === "2026-11-13");
  const day14 = parsed.find(x => x.date === "2026-11-14");
  const day15 = parsed.filter(x => x.date === "2026-11-15");
  assert.equal(day13.type, "turno");
  assert.equal(day13.start_time, "22:00");
  assert.equal(day13.end_time, "06:00");
  assert.match(day13.post, /FARMACIA MODUGNO/);
  assert.equal(day14.type, "riposo_compensativo");
  assert.equal(day14.sourceCausale, "RIPOSO COMPENSATIVO (6+1+");
  assert.equal(day15.length, 2);
  assert.ok(day15.every(x => x.type === "turno"));
  // La qualifica del 13 come riposo settimanale lavorato è una conferma separata:
  // non è una causale stampata nell'ordine di servizio.
  const confirmed = shift444.classifyGpgRestDays(parsed.map(x => x.date === "2026-11-13"
    ? { ...x, rest_role: "weekly_rest", rest_worked: true, cycle_basis: "user_confirmed" }
    : x));
  const confirmed13 = confirmed.find(x => x.date === "2026-11-13");
  assert.equal(confirmed13.type, "turno");
  assert.equal(confirmed13.rest_role, "weekly_rest");
  assert.equal(confirmed13.rest_worked, true);
  assert.equal(confirmed13.cycle_basis, "user_confirmed");
  assert.equal(confirmed.find(x => x.date === "2026-11-14")?.rest_role, "compensatory_rest");
});

test("G4 keeps the exact company causale RIPOSO SEMPLICE while exposing a normalized category", () => {
  const raw = `AZIENDA: G4 VIGILANZA S.P.A.
PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026
22 dom RIPOSO SEMPLICE`;
  const parsed = shift444.parseShiftCandidates(raw, raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].date, "2026-11-22");
  assert.equal(parsed[0].type, "riposo");
  assert.equal(parsed[0].sourceCausale, "RIPOSO SEMPLICE");
  assert.equal(shift444.classifyGpgRestDays(parsed)[0].rest_role, "rest_unspecified");
});


test("La conferma del riposo lavorato valida la data e non sovrascrive le causali PDF", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /!\s*\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\//);
  assert.match(html, /targetRows=rows\.filter\(s=>s\.start_time&&s\.end_time\)/);
  assert.match(html, /s\.cycle_basis==="explicit_pdf"&&s\.rest_role/);
  assert.match(html, /else if\(s\.rest_confirmation_source==="user"\)/);
  assert.match(html, /delete s\.rest_role;delete s\.rest_worked;delete s\.cycle_basis/);
});

test("lo statino distingue permessi e assenze non retribuite dalle ore ordinarie", () => {
  const parsed = __test.parsePayrollAttendanceFromText(`STATINO PRESENZE DICEMBRE 2026
MA 1 8,00
ME 2 4,00 PE
GI 3 ANR
VE 4 8,00`);
  assert.equal(parsed.days.find(day => day.date === "2026-12-01").ordinary_hours, 8);
  assert.equal(parsed.days.find(day => day.date === "2026-12-02").ordinary_hours, null);
  assert.equal(parsed.days.find(day => day.date === "2026-12-02").paid_leave_hours, 4);
  assert.equal(parsed.days.find(day => day.date === "2026-12-03").unpaidDays, 1);
  assert.equal(parsed.days.find(day => day.date === "2026-12-03").ordinary_hours, null);
});

test("lo statino conserva le ore ordinarie quando la riga include anche straordinario", () => {
  const parsed = __test.parsePayrollAttendanceFromText(`STATINO PRESENZE DICEMBRE 2026
LU 1 8,00 2,00 ST`);
  assert.equal(parsed.days[0].ordinary_hours, 8);
  assert.equal(parsed.days[0].overtime_hours, 2);
});


test("G4: conserva quantità e unità in giorni nella riga del lavoro ordinario", () => {
  const text = `G4 VIGILANZA S.P.A.
PERIODO DI RIFERIMENTO SETTEMBRE 2026
HV17
000001 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43`;
  const item = __test.parsePayroll(text).payroll_items.find(row => /LAVORO ORDINARIO/i.test(row.label));
  assert.ok(item, "riga ordinaria G4 non riconosciuta");
  assert.equal(item.quantity, "22,00");
  assert.equal(item.unit, "GIORNI");
  assert.equal(item.base, "58,92864");
  assert.equal(item.competence, 1296.43);
});


test("Securpol Zucchetti: ricostruisce tutte le 30 righe dello statino mensile senza inventare i riposi", () => {
  const statino = `PERIODO DI RIFERIMENTO Settembre 2026
MA 1 FE 7,15
ME 2
GI 3
VE 4 FE 7,15
SA 5 FE 7,15
DO 6 FE 7,15
LU 7 FE 7,15
MA 8 FE 7,15
ME 9 FE 7,15
GI 10
VE 11
SA 12 FE 7,15
DO 13 FE 7,15
LU 14 FE 7,15
MA 15 FE 7,15
ME 16 7,15 0,45 ST 0,45
GI 17 7,15 4,45 ST 4,45
VE 18 7,15 1,30 ST 1,30
SA 19
DO 20 7,15 0,45 ST 0,45
LU 21 7,15 4,45 ST 4,45
MA 22 7,15 0,45 ST 0,45
ME 23 7,15 0,45 ST 0,45
GI 24 7,15 4,45 ST 4,45
VE 25 7,15 4,45 ST 4,45
SA 26 7,15 2,45 ST 2,45
DO 27
LU 28 7,15 4,45 ST 4,45
MA 29 7,15 4,45 ST 4,45
ME 30 7,15 4,45 ST 4,45
Ore ordinarie 94,15hm FE FERIE 79,45hm ST STRAORDINARIO 40,30hm`;
  const attendance = __test.parsePayrollAttendanceFromText(statino);
  assert.equal(attendance.period, "SETTEMBRE 2026");
  assert.equal(attendance.days.length, 30);
  assert.deepEqual(attendance.totals, {
    ordinary: 94.25, ferie: 79.75, straordinario: 40.5,
    straordinario_feriale: 40.5, straordinario_festivo: null
  });
  assert.equal(attendance.days.find(day => day.date === "2026-09-16").ordinary_hours, 7.25);
  assert.equal(attendance.days.find(day => day.date === "2026-09-16").overtime_hours, 0.75);
  for (const date of ["2026-09-02", "2026-09-03", "2026-09-10", "2026-09-11", "2026-09-19", "2026-09-27"]) {
    const row = attendance.days.find(day => day.date === date);
    assert.ok(row);
    assert.equal(row.status, "nessuna presenza o causale indicata");
    assert.deepEqual(row.codes, []);
  }
});


test("Securpol: legge le righe giornaliere dello statino settembre e lascia vuote le date senza causale", () => {
  const statino = `STATINO PRESENZE SETTEMBRE 2026
MA 1 FE 7,15
ME 2
GI 3
VE 4 FE 7,15
SA 5 FE 7,15
DO 6 FE 7,15
LU 7 FE 7,15
MA 8 FE 7,15
ME 9 FE 7,15
GI 10
VE 11
SA 12 FE 7,15
DO 13 FE 7,15
LU 14 FE 7,15
MA 15 FE 7,15
ME 16 7,15 0,45 ST 0,45
GI 17 7,15 4,45 ST 4,45
VE 18 7,15 1,30 ST 1,30
SA 19
DO 20 7,15 0,45 ST 0,45
LU 21 7,15 4,45 ST 4,45
MA 22 7,15 0,45 ST 0,45
ME 23 7,15 0,45 ST 0,45
GI 24 7,15 4,45 ST 4,45
VE 25 7,15 4,45 ST 4,45
SA 26 7,15 2,45 ST 2,45
DO 27
LU 28 7,15 4,45 ST 4,45
MA 29 7,15 4,45 ST 4,45
ME 30 7,15 4,45 ST 4,45
ORE ORDINARIE 94,15hm FE FERIE 79,45hm ST STRAORDINARIO 40,30hm`;
  const parsed = __test.parsePayrollAttendanceFromText(statino, "SETTEMBRE 2026");
  assert.equal(parsed.period, "SETTEMBRE 2026");
  assert.equal(parsed.days.length, 30);
  assert.equal(parsed.totals.ordinary, 94.25);
  assert.equal(parsed.totals.ferie, 79.75);
  assert.equal(parsed.totals.straordinario, 40.5);
  assert.equal(parsed.days.find(day => day.date === "2026-09-16").ordinary_hours, 7.25);
  assert.equal(parsed.days.find(day => day.date === "2026-09-16").overtime_hours, 0.75);
  for (const date of ["2026-09-02", "2026-09-03", "2026-09-10", "2026-09-11", "2026-09-19", "2026-09-27"]) {
    const row = parsed.days.find(day => day.date === date);
    assert.ok(row);
    assert.equal(row.status, "nessuna presenza o causale indicata");
    assert.deepEqual(row.codes, []);
  }
});


test("il lettore conserva le qualifiche di servizio esplicite per le indennità GPG", () => {
  const raw = ["PERIODO: 11/12/2026 - 14/12/2026",
    "11/12/26 VEN 22,00 6,00 VIGILANZA FISSA POSTAZIONE A",
    "12/12/26 SAB 22,00 6,00 VIGILANZA FISSA RONDA ISPETTIVA POSTAZIONE B",
    "13/12/26 DOM 06,00 14,00 TRASPORTO VALORI POSTAZIONE C",
    "14/12/26 LUN 06,00 14,00 PIANTONAMENTO BANCARIO ANTIRAPINA POSTAZIONE D"].join("\n");
  const shifts = shift444.parseShifts(raw);
  assert.equal(shifts.length, 4);
  assert.equal(shifts[0].is_piantonato, true);
  assert.equal(shifts[0].service_type_evidence, "VIGILANZA FISSA");
  assert.equal(shifts[1].is_piantonato, undefined, "una ronda non deve diventare piantonamento fisso");
  assert.equal(shifts[2].is_road_transport, true);
  assert.equal(shifts[2].service_type_evidence, "TRASPORTO VALORI");
  assert.equal(shifts[3].is_bank_anti_robbery, true);
  assert.equal(shifts[3].service_type_evidence, "PIANTONAMENTO BANCARIO ANTIRAPINA");
});

test("Securpol November Zucchetti statino converts HH,MM totals and keeps ordinary, overtime and festive overtime separate", () => {
  const text = `SECURPOL SPA
PERIODO DI RIFERIMENTO NOVEMBRE 2026
DO 1 7,15 4,45 SH 4,45
LU 2 7,15 4,45 ST 4,45
MA 3 7,15 4,45 ST 4,45
ME 4 7,15 0,45 ST 0,45
GI 5
VE 6
SA 7 7,15 4,45 ST 4,45
DO 8 7,15 4,45 ST 4,45
LU 9 7,15 4,45 ST 4,45
MA 10 7,15 4,45 ST 4,45
ME 11 7,15 4,45 ST 4,45
GI 12 FE 7,15
VE 13 7,15 0,45 ST 0,45
SA 14
DO 15 7,15 4,45 ST 4,45
LU 16 7,15 4,45 ST 4,45
MA 17 7,15 4,45 ST 4,45
ME 18 7,15 4,45 ST 4,45
GI 19 7,15 0,45 ST 0,45
Ore ordinarie 174,00hm FE FERIE 7,15hm SH STRAORD.FEST. 4,45hm ST STRAORDINARIO 85,15hm`;
  const payroll = __test.parsePayroll(text, [], text);
  assert.equal(payroll.profile.payroll_month, "NOVEMBRE 2026");
  assert.equal(payroll.attendance.period, "NOVEMBRE 2026");
  assert.equal(payroll.attendance.totals.ordinary, 174);
  assert.equal(payroll.attendance.totals.straordinario_feriale, 85.25);
  assert.equal(payroll.attendance.totals.straordinario_festivo, 4.75);
  assert.equal(payroll.attendance.totals.straordinario, 90);
  const day1 = payroll.attendance.days.find(day => day.date === "2026-11-01");
  assert.equal(day1.ordinary_hours, 7.25);
  assert.equal(day1.overtime_hours, 4.75);
  const day12 = payroll.attendance.days.find(day => day.date === "2026-11-12");
  assert.equal(day12.ferie_hours, 7.25);
  assert.equal(day12.ordinary_hours, null);
});

test("Securpol Zucchetti: riconosce i totali ufficiali quando il font esporta le spaziature come lettera s", () => {
  const text = `SECURPOL SPA
PERIODO DI RIFERIMENTO NOVEMBRE 2026
TOTALEsCOMPETENZE
3.042,21
TOTALEsTRATTENUTE
905,66
ARROTONDAMENTO NETTOsDELsMESE
0,45
2.137,00 €`;
  const parsed = __test.parsePayroll(text);
  assert.deepEqual(parsed.summary, {
    grossCompetence: 3042.21,
    totalWithholding: 905.66,
    netPay: 2137,
    rounding: 0.45
  });
  const adapted = adaptParsedPayroll(parsed);
  assert.equal(adapted.summary.grossCompetence, 3042.21);
  assert.equal(adapted.summary.totalWithholding, 905.66);
  assert.equal(adapted.summary.netPay, 2137);
  assert.equal(adapted.summary.rounding, 0.45);
  assert.equal(adapted.reconciliation.arithmetic.status, "balanced");
  assert.equal(adapted.reconciliation.arithmetic.expectedNet, 2137);
  assert.equal(adapted.reconciliation.arithmetic.difference, 0);
});


test("Securpol Zucchetti: riconosce GG stampato accanto alla sezione RATEI e conserva il saldo in giorni", () => {
  const item = (x, y, str) => ({ str, width: str.length * 4, transform: [1, 0, 0, 1, x, y] });
  const page = { rotate: 0, items: [
    item(100, 500, "RESIDUO"), item(200, 500, "MATURATO"),
    item(300, 500, "GODUTO"), item(400, 500, "SALDO"),
    item(40, 488, "Ferie"), item(100, 488, "34,25000"),
    item(200, 488, "21,08333"), item(300, 488, "15,00000"),
    item(400, 488, "40,33333"),
    item(430, 478, "GG.")
  ] };
  const leave = __test.parsePayrollLeaveFromPdfPages([page]);
  assert.deepEqual(leave.ferie, {
    opening: 34.25, maturate: 21.08, godute: 15, residue: 40.33, unit: "giorni"
  });
});

test("G4: recupera ferie e permessi anche quando il PDF separa intestazioni e valori in due righe", () => {
  const text = `G4 VIGILANZA S.P.A.
FERIE A.P. FERIE MAT. FERIE GOD. FERIE RES. PERMESSI A.P. PERMESSI MAT. PERMESSI GOD. PERMESSI RES.
0,00 16,51 8,56 7,95 0,00 36,00 0,00 36,00 ORE`;
  const payroll = __test.parsePayroll(text);
  assert.deepEqual(payroll.leave, {
    ferie: {opening:0,maturate:16.51,godute:8.56,residue:7.95,unit:"ore"},
    permessi: {opening:0,maturate:36,godute:0,residue:36,unit:"ore"}
  });
});

test("G4: integra i saldi permessi dal testo quando il riconoscimento geometrico PDF trova solo le ferie", () => {
  const item = (x, y, str) => ({ str, width: str.length * 4, transform: [1, 0, 0, 1, x, y] });
  const items = [
    item(27,623.5,"FERIE A.P."),item(77,623.5,"FERIE MAT."),
    item(120,623.5,"FERIE GOD."),item(166,623.5,"FERIE RES."),
    item(211,623.5,"PERMESSI A.P."),item(256,623.5,"PERMESSI MAT."),
    item(302,623.5,"PERMESSI GOD."),item(347,623.5,"PERMESSI RES."),
    item(27.5,636.5,"0,00"),item(84.5,636.5,"16,51"),
    item(138.5,636.5,"8,56"),item(186.5,636.5,"7,95")
  ];
  const text = `G4 VIGILANZA S.P.A.
FERIE A.P. FERIE MAT. FERIE GOD. FERIE RES. PERMESSI A.P. PERMESSI MAT. PERMESSI GOD. PERMESSI RES.
0,00 16,51 8,56 7,95 0,00 36,00 0,00 36,00 ORE`;
  const payroll = __test.parsePayroll(text, [{items,rotate:0}]);
  assert.deepEqual(payroll.leave, {
    ferie: {opening:0,maturate:16.51,godute:8.56,residue:7.95,unit:"ore"},
    permessi: {opening:0,maturate:36,godute:0,residue:36,unit:"ore"}
  });
});


test("nei ratei ferie l'unità GG prevale su ORE presenti in altre righe vicine", () => {
  const item = (x, y, str) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const pdfPages = [{
    rotate: 0,
    items: [
      item(10, 500, "RESIDUO"), item(100, 500, "MATURATO"),
      item(200, 500, "GODUTO"), item(300, 500, "SALDO"),
      item(0, 488, "FERIE"), item(10, 488, "34,25000"),
      item(100, 488, "21,08333"), item(200, 488, "15,00000"),
      item(300, 488, "40,33333"), item(380, 488, "GG."),
      item(10, 466, "ORE"), item(40, 466, "173,00")
    ]
  }];
  const leave = __test.parsePayrollLeaveFromPdfPages(pdfPages);
  assert.equal(leave?.ferie?.unit, "giorni");
  assert.equal(leave?.ferie?.opening, 34.25);
  assert.equal(leave?.ferie?.maturate, 21.08);
  assert.equal(leave?.ferie?.godute, 15);
  assert.equal(leave?.ferie?.residue, 40.33);
});


test("la dicitura GG del riquadro RATEI prevale su ORE rilevate in righe PDF vicine", () => {
  const item = (x, y, str) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const pdfPages = [{
    rotate: 0,
    items: [
      item(10, 500, "RESIDUO"), item(100, 500, "MATURATO"),
      item(200, 500, "GODUTO"), item(300, 500, "SALDO"),
      item(0, 488, "FERIE"), item(10, 488, "34,25000"),
      item(100, 488, "21,08333"), item(200, 488, "15,00000"),
      item(300, 488, "40,33333"), item(380, 488, "ORE")
    ]
  }];
  const raw = "RATEI Residuo AP Maturato Goduto Saldo Ferie 34,25000 21,08333 15,00000 40,33333 GG.";
  const parsed = __test.parsePayroll(raw, pdfPages, raw);
  assert.equal(parsed.leave?.ferie?.unit, "giorni");
  assert.equal(parsed.leave?.ferie?.opening, 34.25);
  assert.equal(parsed.leave?.ferie?.maturate, 21.08);
  assert.equal(parsed.leave?.ferie?.godute, 15);
  assert.equal(parsed.leave?.ferie?.residue, 40.33);
});


test("keeps sgravi and defiscalizzazioni separate from cash withholdings", () => {
  const result = __test.parsePayroll(`SECURPOL SPA
F07001 Sgravio fiscale mensile 25,00
F07002 Defiscalizzazione lavoro notturno 18,50
F03020 Ritenute IRPEF 120,00`);
  const relief = result.local_taxes.filter(item => item.kind === "agevolazione_fiscale");
  assert.deepEqual(relief.map(item => [item.label, item.amount]), [
    ["Sgravio fiscale mensile", 25],
    ["Defiscalizzazione lavoro notturno", 18.5]
  ]);
  const items = result.payroll_items;
  assert.equal(items.find(item => /Sgravio fiscale/i.test(item.label))?.withholding, null);
  assert.equal(items.find(item => /Defiscalizzazione/i.test(item.label))?.withholding, null);
  assert.equal(items.find(item => /Sgravio fiscale/i.test(item.label))?.tax_deduction, 25);
});


test("un livello testuale parziale del PDF non viene considerato sufficiente per saltare l'OCR dei turni", () => {
  const partial = `PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026
16 lun 08:00`;
  const complete = `PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026
16 lun 08:00 16:00 POLICLINICO - GINECOLOGIA OSTETRICIA`;
  assert.equal(shift444.countCompleteShiftRecords(partial), 0);
  assert.equal(shift444.countCompleteShiftRecords(complete), 1);
});
