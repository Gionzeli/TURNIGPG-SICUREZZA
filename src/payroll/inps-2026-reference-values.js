/**
 * Official INPS 2026 reference thresholds for the generality of employees.
 * These are NOT a complete GPG/security contribution rate table.
 * Applicability and any exclusions must be verified for the worker/employer.
 */
export const INPS_2026_GENERAL_EMPLOYEE_REFERENCES = Object.freeze({
  taxYear: 2026,
  effectiveFrom: "2026-01-01",
  effectiveTo: "2026-12-31",
  dailyMinimumWage: 58.13,
  weeklyMinimumWage: 244.74,
  monthlyFPLDMinimumPension: 611.85,
  annualFirstPensionableBand: 56224.00,
  annualContributionCeilingForPost1995FirstInsured: 122295.00,
  ivsGeneralRateReferencePercent: 33.00,
  additionalIvSOnePercentThreshold: 56224.00,
  sources: [
    {
      authority: "INPS",
      document: "Circolare n. 6 del 30 gennaio 2026",
      url: "https://www.inps.it/it/it/inps-comunica/notizie/dettaglio-news-page.news.2026.02.lavoratori-dipendenti-limite-minimo-di-retribuzione-giornaliera-2026.html",
      scope: "Minimali, massimali e altri valori contributivi 2026 per la generalità dei lavoratori dipendenti."
    },
    {
      authority: "INPS",
      document: "Circolare n. 27 dell'11 marzo 2026",
      url: "https://www.inps.it/content/dam/inps-site/it/scorporati/circolari-e-messaggi/2026/03/Circolare_15198/Allegati/16638_Circolare-numero-27-del-11-03-2026.pdf",
      scope: "Prima fascia pensionabile, massimale contributivo e aliquota IVS di riferimento per i lavoratori dipendenti non agricoli autorizzati dopo il 31 dicembre 1995."
    },
    {
      authority: "INPS",
      document: "Classificazione e inquadramento dei datori di lavoro",
      url: "https://www.inps.it/it/it/inps-comunica/diritti-e-obblighi-in-materia-di-sicurezza-sociale-nell-unione-e/per-le-imprese/datori-di-lavoro--classificazione-e-procedura-di-inquadramento.html",
      scope: "CSC e codici di autorizzazione determinano il regime contributivo del datore di lavoro."
    }
  ],
  safeguards: [
    "I valori generali non sostituiscono l'aliquota effettiva associata a CSC, CA, posizione assicurativa e profilo del lavoratore.",
    "Il 33% IVS è un riferimento complessivo e non deve essere attribuito interamente al lavoratore o all'azienda.",
    "Il massimale di 122.295 euro è riferito, tra gli altri requisiti, ai lavoratori privi di anzianità contributiva al 31 dicembre 1995 e iscritti dal 1 gennaio 1996.",
    "Il minimale giornaliero e settimanale richiedono le regole di applicazione e le eventuali eccezioni: il modulo non li applica automaticamente.",
    "La maggiorazione IVS dell'1% richiede la verifica della specifica posizione assicurativa e della retribuzione utile cumulata."
  ]
});
