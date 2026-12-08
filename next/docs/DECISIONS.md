# Decisioni tecniche

- La nuova applicazione vive sotto `next/` e non importa file JavaScript, service worker, manifest, cache o storage della PWA precedente.
- La branch `next-architecture` è il perimetro di lavoro; la branch `main` resta intatta.
- I documenti originali sono conservati in storage privato, mai in una directory pubblica del frontend.
- I documenti sono identificati da hash SHA-256; le estrazioni devono mantenere pagina e frammento di origine.
- Il caricamento iniziale accetta solo PDF, con limite di 15 MB e token provvisorio per uso locale.
- Il token provvisorio non sostituisce autenticazione utenti e autorizzazione multiutente di produzione.
- I dati estratti non diventano dati confermati automaticamente.
- Le identità dei documenti di test devono restare separate: ZELANO GIANFRANCO / SECURPOL SPA; FILOGRANO KRISTIAN / G4 Vigilanza; BUCCI NICOLA / turni G4. Non associare documenti solo in base al nome dell'azienda o al mese.
