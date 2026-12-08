# Requisiti funzionali — turni, riposi e cedolino speculare

Questo documento raccoglie i requisiti richiesti per la nuova architettura. È una specifica di prodotto, non una dichiarazione che tutte le funzioni siano già disponibili.

## 1. Turni, riposi e permessi

- Distinguere riposo settimanale, riposo compensativo, permesso, ferie, festività e assenza.
- Il calendario turni deve permettere di dichiarare quali giornate sono riposi programmati: non dedurre il riposo dal solo fatto che sia domenica o festivo.
- Se è presente un turno in una giornata marcata come riposo, evidenziare chiaramente **riposo lavorato**, ore effettivamente lavorate e data; conservare la prova dal foglio turni.
- Distinguere le ore di lavoro in riposo dalle ore domenicali e festive: le categorie possono sovrapporsi ma non vanno sommate due volte.
- Per i turni a cavallo della mezzanotte, attribuire le ore alla corretta data civile e verificare su quale data ricade il riposo.
- Registrare permessi per tipologia, quantità, data e saldo; distinguere ore/giorni richiesti, goduti e residui.
- Il motore retributivo dovrà applicare la disciplina di riposi lavorati e permessi soltanto dopo aver identificato il CCNL, il livello, l'orario individuale e la regola contrattuale applicabile.

## 2. Lettori documentali da aggiornare

### Cedolino paga
- Riconoscere più layout e versioni aziendali (inclusi Securpol, G4 e altri datori di lavoro), mantenendo il riferimento a pagina e riga.
- Leggere automaticamente ogni voce del cedolino e trascriverla in una scheda speculare, senza aggregare voci diverse.
- Separare descrizione originale, codice voce, quantità, base di calcolo, aliquota, competenze, trattenute e importo.
- Conservare il testo originale e segnalare voci non riconosciute o ambigue; non inventare valori.

### Ferie, permessi e riposi
- Aggiornare il lettore della sezione ferie/permessi del cedolino: maturato, goduto, residuo, unità di misura e periodo.
- Distinguere ferie, ROL, ex festività, permessi personali e altre causali.
- Confrontare i saldi del cedolino con i movimenti disponibili, evidenziando differenze senza correggere automaticamente il dato sorgente.

### Foglio turni
- Leggere turni ordinari, spezzati, notturni, domenicali, festivi e riposi programmati/lavorati.
- Evidenziare le giornate di riposo lavorate e collegarle alle voci retributive pertinenti, senza presumere una maggiorazione prima di aver verificato il contratto applicabile.

## 3. Cedolino speculare e parametri personali

Creare una scheda personale speculare al cedolino che riporti tutte le voci rilevate, con:
- codice e descrizione esatta come stampati;
- categoria contabile (competenza, contributo, imposta, trattenuta, dato informativo);
- quantità, imponibile/base, aliquota, importo e segno;
- periodo di competenza, progressivo annuo e fonte/pagina;
- stato di lettura e conferma/correzione dell'utente.

Voci da mantenere distinte quando presenti:
- retribuzione base/minimo, contingenza o elementi distinti, scatti, superminimo, indennità e altri elementi fissi;
- ore ordinarie, straordinario per tipologia, notturno, domenicale, festivo, reperibilità e riposi lavorati;
- imponibile previdenziale, contributi INPS del lavoratore e relative basi/aliquote;
- imponibile fiscale, IRPEF lorda, detrazioni, trattamento integrativo e IRPEF netta;
- addizionale regionale, comunale e, se presente nel documento, provinciale;
- TFR, fondi, anticipi, cessione del quinto, pignoramenti, quote associative e ogni altra trattenuta nominativa;
- ferie, permessi, ROL, ex festività e relativi saldi;
- netto pagato e progressivi.

Non confondere contributi INPS a carico del lavoratore con quelli a carico del datore. Non ricavare aliquote o imponibili mancanti dal solo netto.

## 4. Regola per “altre trattenute”

La riga riepilogativa **Altre trattenute** deve contenere soltanto il totale delle trattenute effettivamente presenti nel cedolino ma non già rappresentate da una voce specifica nella tabella.

Le addizionali regionali/comunali (e provinciali se presenti) devono avere righe proprie e non essere ricomprese una seconda volta nel totale residuale. La stessa regola vale per INPS, IRPEF, cessione del quinto, pignoramenti e altre trattenute già esposte singolarmente. Il sistema deve impedire il doppio conteggio e mostrare la riconciliazione tra righe e totale.

## 5. Suggerimenti, problemi e assistenza

Aggiungere un'area dedicata con:
- tabella suggerimenti: titolo, descrizione, categoria, autore/account, data, stato, priorità e risposta;
- tabella problemi/segnalazioni: documento o schermata coinvolta, descrizione, passaggi per riprodurre, gravità, stato, assegnatario e cronologia;
- canale di assistenza/supporto al servizio, con presa in carico e risposta;
- possibilità di allegare screenshot o documento solo con consenso e avviso privacy; oscurare automaticamente o chiedere di oscurare dati personali non necessari;
- nessuna informazione sanitaria, fiscale o retributiva nei log tecnici ordinari.

## 6. Contratto e aumenti: regole versionate

Ogni tabella retributiva deve essere legata a codice CCNL, parti firmatarie, settore/sfera di applicazione, livello, parametro, decorrenza e fonte verificabile. L'aumento di un livello di riferimento va parametrato agli altri livelli solo secondo le tabelle ufficiali, non con una percentuale inventata.

Riferimenti preliminari da verificare prima di caricare regole:
- [Accordo integrativo del 16 febbraio 2024 e tranche indicate da UNIV](https://www.univigilanza.it/385/SIGLATA-INTEGRAZIONE-AL-CCNL-VIGILANZA-PRIVATA-E-SERVIZI-DI-SICUREZZA.html).
- [Tabelle economiche pubblicate da FILCAMS CGIL](https://www.filcams.cgil.it/article/vigilanza_privata/vigilanza_privata_e_servizi_di_sicurezza_2023_2026).
- Tabelle e comunicazioni delle parti firmatarie, nonché decreto ministeriale sul costo del lavoro.
- Verificare sempre quale CCNL è effettivamente applicato dal datore di lavoro: “portierato”, “servizi fiduciari” e “servizi di sicurezza” non sono etichette intercambiabili in ogni caso.

Verifica preliminare delle tranche comunicate per l'accordo integrativo del 16 febbraio 2024: per GpG/amministrativi è indicata una tranche di €60 dal 1° dicembre 2026 (incremento complessivo indicato €250 sul livello di riferimento); per i Servizi di Sicurezza è indicata una tranche di €20 dal 1° dicembre 2026 (incremento complessivo indicato €400 sul livello di riferimento). Quindi i €60 non sono un aumento indistinto uguale per tutti: riguardano la tranche finale della tabella GpG/amministrativi, mentre per i Servizi di Sicurezza la tranche finale indicata è €20. Gli importi degli altri livelli vanno letti nelle tabelle parametrate ufficiali. Il termine “portierato” da solo non basta a stabilire il profilo: occorre controllare il CCNL/codice applicato e la sfera di applicazione.

Nessun importo o coefficiente entra nel calcolo automatico finché non è verificato su fonte contrattuale, livello e data di decorrenza.
