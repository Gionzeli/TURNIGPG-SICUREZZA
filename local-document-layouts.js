// Schemi di riferimento per l'estrazione locale dei documenti.
// Sono modelli strutturali, non copie di cedolini con dati personali.
// Le varianti Zucchetti riflettono i due impaginati gestiti dal parser:
// (1) etichetta e importo sulla stessa riga; (2) intestazioni di colonna e importi sottostanti.
// I PDF campione completi non sono inclusi nel repository: le coordinate esatte
// vengono quindi ricavate dal documento acquisito, mai inventate o fissate qui.

export const ZUCCHETTI_PAYROLL_LAYOUTS = [
  {
    id: "zucchetti-label-value",
    name: "Zucchetti — voce e importo sulla stessa riga",
    association: "same-row-adjacent-cell",
    labels: {
      paga_base: ["paga base", "minimo tabellare", "minimo contrattuale", "retribuzione base", "retribuzione tabellare", "stipendio base", "minimo ccnl"],
      scatti: ["scatti", "scatti anzianita", "scatti di anzianita"],
      altre_fisse: ["superminimo", "elemento distinto", "indennita fissa"],
      ore_mensili: ["ore mensili", "orario mensile", "ore contrattuali"],
      buono_pasto: ["buono pasto", "ticket restaurant", "ticket"]
    },
    rules: [
      "Accoppiare l'etichetta soltanto all'importo nella cella adiacente della stessa riga.",
      "Non confondere competenze, imponibile previdenziale, imponibile fiscale, trattenute e netto.",
      "Non dedurre la paga base dal totale delle competenze o dal totale del lavoro ordinario."
    ]
  },
  {
    id: "zucchetti-column-grid",
    name: "Zucchetti — intestazioni e valori in colonne",
    association: "header-to-column-projection",
    labels: {
      paga_base: ["paga base", "minimo tabellare", "minimo contrattuale", "retribuzione base", "retribuzione tabellare", "stipendio base", "minimo ccnl"],
      scatti: ["scatti", "scatti anzianita", "scatti di anzianita"],
      altre_fisse: ["superminimo", "elemento distinto", "indennita fissa"]
    },
    rules: [
      "Riconoscere prima le intestazioni e la posizione delle colonne.",
      "Associare gli importi alla colonna corrispondente anche quando il testo OCR è spezzato su righe diverse.",
      "Usare la geometria del PDF senza assumere che le coordinate crescano da sinistra a destra.",
      "Se più importi sono candidati o le colonne non sono distinguibili, lasciare il campo non riconosciuto."
    ],
    observedOcrClues: ["IMPORTOsBASE", "Paga base", "Scatti", "Retribuzione", "Ferie godute"]
  }
];

export const SHIFT_SHEET_LAYOUT = {
  id: "monthly-shift-grid",
  name: "Foglio turni — griglia giornaliera",
  columns: ["date", "shift_intervals", "post"],
  timePattern: "\\b([01]?\\d|2[0-3])\\s*[:,.]\\s*([0-5]\\d)\\b",
  acceptedSeparators: [":", ",", "."],
  rules: [
    "Leggere intestazioni e geometria della griglia prima di associare i valori.",
    "Ogni intervallo è formato da un orario di inizio e uno di fine.",
    "Due intervalli completi nella stessa giornata sono due turni distinti (es. 06:00–14:00 e 14:00–18:00).",
    "Non fondere due intervalli consecutivi e non scartare gli intervalli successivi al primo.",
    "Data e postazione devono provenire dalle rispettive colonne o da un contesto esplicito della tabella.",
    "Non trasformare note, totali o altre colonne in postazioni o orari.",
    "Orari incompleti o ambigui non devono generare un turno inventato."
  ],
  maxIntervalsPerDay: null
};
