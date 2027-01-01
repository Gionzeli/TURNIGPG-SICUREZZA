# Privacy della lettura documenti con Gemini

## Motore e percorso dati

- Il percorso Gemini usa direttamente Gemini Developer API; non è una chiamata Firebase AI Logic / GoogleAIBackend.
- Il progetto mantiene un primo contesto OCR locale e un modulo di confronto OCR/Gemini (`document-ai-reconciliation.mjs`), ma il confronto completo non è operativo finché l'invio Gemini resta bloccato.
- Il percorso Gemini è presente nel codice, ma nel branch di sviluppo l'invio è attualmente bloccato da `prepareGeminiInput`.
- Il gate rifiuta il documento originale prima della chiamata a Google; quindi, finché resta attivo, nessun PDF, JPG, PNG o WEBP viene passato a Gemini tramite questo flusso.
- La pipeline di oscuramento irreversibile locale e rimozione dei metadati non è ancora implementata/verificata. Non considerare il semplice prompt che chiede a Gemini di ignorare i dati personali come una protezione.
- La riattivazione dovrà consentire esclusivamente la copia redatta verificata, conservando il layout, e solo dopo informativa e consenso esplicito.
- Quando il flusso sarà riattivato, la risposta dovrà essere JSON; l'app dovrà normalizzare e validare i campi, mostrare un'anteprima e salvare soltanto dopo conferma.

## Piano gratuito e limiti

- Il provider è Gemini Developer API, non Vertex AI / Agent Platform.
- Il modello operativo è fissato a gemini-3.8-flash; il livello di ragionamento è LOW.
- Il progetto resta sul piano Firebase Spark senza collegare un account di fatturazione. Non viene attivato un fallback a modelli o provider a pagamento.
- Una sola richiesta e un solo file per importazione. Limite locale file: 12 MB, per mantenere la richiesta inline sotto il limite complessivo documentato di 20 MB, considerando l'espansione Base64.
- Il PDF viene elaborato da Gemini pagina per pagina. Documenti lunghi o pesanti possono richiedere più tempo o superare le quote.
- Le quote RPM, TPM e RPD sono assegnate al progetto, possono variare e vanno verificate in Google AI Studio. Un errore 429 viene mostrato come limite quota/capacità; l'app non effettua cicli di retry e non cambia modello.
- Il livello gratuito Gemini Developer API può utilizzare i contenuti inviati per migliorare i prodotti Google. Non inviare documenti senza autorizzazione e senza aver informato l'interessato.

## Firebase e altri dati

Firebase continua a gestire autenticazione, membership e le altre funzioni configurate nell'app. Questa informativa riguarda il percorso di lettura documenti e non certifica la conformità legale complessiva né modifica automaticamente gli altri flussi Firebase.

## Regola di rilascio

Non dichiarare la lettura funzionante finché non è stata provata con PDF reali autorizzati di cedolino e turni, verificando:
1. avvio della chiamata Gemini;
2. gestione visibile degli errori Firebase/Google, senza timeout generici che nascondono il motivo;
3. JSON valido e campi verificati;
4. anteprima e conferma prima del salvataggio;
5. assenza di chiamate a motori locali o provider a pagamento.


## Blocco preventivo attivo nel branch di sviluppo

Dal commit aa3dba8194e3a35aa97c56219281df10eb30dedd, `prepareGeminiInput` rifiuta l'invio di qualsiasi documento finché l'oscuramento locale non sarà implementato e verificato. Il blocco è intenzionale: non è una funzione di anonimizzazione e non rende Gemini disponibile; impedisce soltanto che il PDF originale venga trasmesso fingendo che sia protetto. La riattivazione richiede una pipeline che produca una copia raster/PDF con oscuramenti irreversibili verificati, conservando il layout, e test su PDF autorizzati.


## Prototipo tecnico di rasterizzazione (non abilitato)

Nel branch è presente `src/core/privacy/image-only-pdf.mjs`, che contiene:
- `renderPdfPageToMaskedJpeg`: renderizza una pagina PDF.js su canvas, applica maschere esplicite e produce JPEG raster;
- `paintOpaqueRedactionMasks`: disegna rettangoli neri opachi su un canvas già renderizzato, rifiutando coordinate mancanti o fuori pagina;
- `buildImageOnlyPdf`: incapsula immagini JPEG in un PDF minimale senza livello testuale, moduli, allegati, JavaScript o oggetti Info/Metadata del PDF.

Il modulo è isolato e coperto da test. Non è collegato al flusso di importazione e non è una redazione completa:
- non individua autonomamente tutte le informazioni personali;
- non controlla che le maschere coprano ogni dato sensibile;
- non ispeziona i metadati incorporati nei JPEG forniti;
- non certifica che i pixel delle immagini siano privi di dati personali.

Il risultato restituisce intenzionalmente `safeToShare: false`, `reviewRequired: true` e `metadataStatus: "not_verified"`. Non collegarlo a Gemini finché non esistono rilevazione completa, verifica pagina per pagina, rimozione metadati dimostrata e test con documenti autorizzati.


## Revisione geometrica collegata ai lettori (non è una redazione)

Entrambi i lettori (local-document-reader.js e shift-document-reader.js) restituiscono ora un oggetto privacyReview costruito sulle geometrie PDF.js e sulle parole OCR disponibili. La revisione:
- esamina separatamente i layout PDF testuali e OCR;
- segnala CF, IBAN, email, numeri telefonici e le etichette relative a nome/cognome, dipendente, matricola, indirizzo, residenza, telefono e contatti; prova inoltre a ricomporre identificativi spezzati su parole OCR adiacenti;
- quando etichetta e valore sono separati ma sulla stessa riga, segnala anche il riquadro del valore vicino;
- mantiene l'indice di tutte le pagine del documento; una pagina senza geometria leggibile viene marcata no-readable-layout e resta non verificata;
- espone sempre safeToShare: false, completenessVerified: false e metadataStatus: not_verified.

Questa revisione è un inventario di candidati, non una conferma che i dati siano stati oscurati. Le geometrie PDF sono riquadri di span, non parole singole; i risultati OCR dipendono dalla qualità della scansione. Nomi non etichettati, indirizzi senza etichetta, firme, QR/barcode e dati incorporati nelle immagini richiedono ancora una rilevazione specifica e una revisione visiva. Una pagina non leggibile blocca sempre la condivisione.


Il rasterizzatore controlla inoltre i marcatori JPEG prima della scansione: consente JFIF APP0 e i marcatori standard di profilo colore ICC/Adobe quando riconosciuti, e rifiuta EXIF/XMP/IPTC e i commenti JPEG; i marcatori APP non riconosciuti vengono rifiutati. Questo controllo riguarda i marcatori del JPEG prodotto dal canvas; non certifica da solo l'assenza di informazioni personali nei pixel e non abilita la condivisione.


## Revisione visiva locale disponibile nell'app

Dopo la lettura di un cedolino o di un PDF turni, l'app mostra il comando “Controlla privacy”. La finestra apre le pagine del documento originale solo nel browser, evidenzia i candidati geometrici disponibili, permette di aggiungere rettangoli manuali trascinando sul foglio e richiede di contrassegnare ogni pagina come controllata. Le pagine senza geometria vengono segnalate esplicitamente. Il controllo ricorda anche di verificare a vista nomi, firme, QR/barcode e dati incorporati nelle immagini.

Limite attuale: i rettangoli manuali sono temporanei; alla chiusura vengono conservati soltanto in memoria nel risultato del documento corrente, in coordinate normalizzate; l'utente può contrassegnare singolarmente le pagine esaminate. Non sono salvati su disco né nel backup e si perdono quando il risultato viene sostituito o la pagina viene ricaricata. Non viene ancora prodotto un PDF oscurato e verificato; i candidati ambra non sono maschere applicate. Il comando serve a ispezionare il documento e non cambia l'importazione locale. Gemini rimane bloccato e nessun documento viene inviato.


Se tutte le pagine sono state contrassegnate come controllate, la finestra consente di generare e scaricare sul dispositivo una copia PDF raster image-only. La copia contiene le maschere manuali nere applicate ai pixel; non conserva il livello testuale PDF. Anche quando il generatore termina correttamente, l'output riporta sempre safeToShare=false e non è collegato a Gemini. È un artefatto da controllare ulteriormente, non una certificazione che ogni PII sia stato individuato.


## Estensione rilevazione PII — dicembre 2026

Il rilevatore prova ora a ricomporre CF, IBAN, email e numeri telefonici anche quando il testo è diviso in parole adiacenti sulla stessa riga. L'associazione etichetta-valore considera anche nome, cognome, nominativo, intestatario, IBAN, codice fiscale, email, telefono e indirizzo, con ricerca del valore a destra o subito sotto l'etichetta. Le nuove aree sono soltanto candidati evidenziati: possono essere imprecise o incomplete e richiedono controllo umano. Non è stato aggiunto alcun riconoscimento automatico affidabile di firme, QR/barcode, metadati o nomi non associati a etichette. `safeToShare` resta sempre `false`.

## Rilevamento locale QR e barcode — dicembre 2026

Durante la revisione visiva, il browser può usare la Barcode Detection API per cercare QR code e formati barcode supportati nella pagina già renderizzata localmente. Quando trova un codice, evidenzia il solo riquadro geometrico in viola e invita l'utente a controllarlo e, se contiene dati personali, a disegnare manualmente la maschera nera. Il payload decodificato non viene letto dal codice applicativo, mostrato, memorizzato o inviato.

Il supporto dipende dal browser e dal dispositivo. Se l'API manca, non supporta i formati richiesti o genera un errore, la finestra dichiara che il rilevamento automatico non è disponibile e mantiene obbligatorio il controllo visivo pagina per pagina. Un risultato "nessun codice rilevato" non dimostra che la pagina sia priva di QR o barcode.

Le firme, le sigle manoscritte e i timbri non sono classificati automaticamente: devono ancora essere cercati a vista e oscurati manualmente. Il rilevamento QR/barcode è un aiuto alla revisione, non una maschera automatica, non una verifica di completezza e non abilita la condivisione. `safeToShare` resta sempre `false` e Gemini resta bloccato.

## Ispezione preliminare di campioni reali — dicembre 2026

È stata eseguita una consultazione locale delle pagine dei campioni PDF già presenti nella Libreria, senza inviarli a servizi esterni:
- un cedolino Securpol di settembre 2026, di tre pagine: la pagina finale contiene un QR code;
- un cedolino G4 di settembre 2026, di due pagine: la pagina finale contiene un riquadro firma e un QR code.

Questa ispezione conferma che il controllo non può fermarsi alla prima pagina e che il percorso di revisione deve mantenere il controllo visivo di firme e codici anche quando BarcodeDetector non è disponibile. Non è stato eseguito un collaudo end-to-end di questi PDF nell'app, non è stata misurata la copertura del rilevatore QR sui documenti e non è stata certificata alcuna copia redatta. I campioni restano locali e non sono stati trasmessi a Gemini.


### Etichette di firma

Il lettore segnala ora le etichette testuali riconosciute come “firma” o “firma del dipendente” come candidati `signature_label`. Il riquadro evidenzia soltanto l'etichetta OCR: non rileva la grafia della firma, non individua in modo affidabile firme o timbri grafici e non li oscura automaticamente. L'area della firma e i timbri devono essere individuati e oscurati manualmente nella revisione pagina per pagina. La categoria `signature` resta non supportata e il documento resta non condivisibile.


## Blocco copia senza maschere — dicembre 2026

La creazione della copia PDF raster viene ora rifiutata se non è stata aggiunta almeno un'area manuale da oscurare. Il controllo è applicato sia nell'interfaccia sia nel generatore, così non può essere aggirato chiamando direttamente il modulo. Restano obbligatorie la conferma visiva di tutte le pagine e la verifica umana della copertura delle maschere. La presenza di almeno una maschera non dimostra che tutti i dati personali siano stati coperti: `safeToShare` e `shareAuthorized` restano `false`, e Gemini rimane bloccato.


### Regressione layout G4 — campione reale consultato, dati esclusi dai test
È stato consultato localmente un cedolino G4 originale di due pagine per verificare la disposizione dei campi, senza inserire il PDF o i suoi dati personali nel repository. È stato aggiunto un test sintetico che riproduce le posizioni relative dei campi dipendente, matricola, cognome/nome, codice fiscale, comune di residenza e IBAN. Il test controlla la generazione dei candidati, non la copertura completa né la correttezza delle maschere. Le pagine restano da revisionare manualmente e la condivisione resta disabilitata.


### Campo C/C nel cedolino Securpol
Nel campione originale Securpol consultato localmente, l'ultima pagina presenta coordinate di conto corrente etichettate "C/C" e un QR. È stato aggiunto il riconoscimento di etichette C/C / conto corrente / numero conto / coordinate bancarie per segnalare il valore adiacente come candidato da oscurare. Il QR resta soggetto a rilevamento browser non garantito e controllo visivo pagina per pagina. Il PDF originale non è stato inserito nel repository e non è stato inviato a servizi remoti.


### Gate della revisione per candidati PII e codici
La conferma pagina nella revisione visuale è stata rafforzata: i candidati con geometria prodotti dal layout/OCR e i riquadri QR/barcode rilevati dal browser vengono mantenuti come target di controllo. La pagina non può essere contrassegnata come controllata finché ciascun target automatico non risulta coperto da una maschera manuale opaca per il 100% della sua area (un singolo rettangolo deve soddisfare la soglia). Le maschere sono normalizzate alle dimensioni pagina e il controllo fail-closed è testato unitariamente. Questo riduce le omissioni per elementi rilevati, ma **non** prova che l'OCR o BarcodeDetector abbiano individuato tutti i dati: il controllo visivo integrale di ogni pagina, firma e timbro resta obbligatorio; nessuna autorizzazione Gemini viene concessa.


## Controllo copertura candidati nel generatore PDF — dicembre 2026

Il generatore della copia raster ora riceve anche l'inventario dei candidati privacy per pagina. Prima di renderizzare il PDF, verifica che:
- l'inventario contenga esattamente una voce per ogni pagina del documento;
- ogni candidato abbia coordinate normalizzate valide;
- ogni candidato sia coperto da una maschera manuale della stessa pagina per il 100% della sua area;
- inventari mancanti, pagine mancanti, coordinate fuori pagina o coperture insufficienti blocchino la creazione.

Il controllo è applicato nel modulo generatore, non soltanto nel pulsante dell'interfaccia, e ha test unitari dedicati. È una difesa aggiuntiva contro l'esportazione accidentale di candidati automatici non oscurati; non prova che il rilevatore abbia trovato ogni dato personale e non rileva da solo firme grafiche, timbri, nomi non etichettati o dati incorporati nelle immagini. Il PDF resta non certificato, `safeToShare=false`, e Gemini resta bloccato.


## Persistenza locale della revisione — 16 dicembre 2026

Maschere manuali e conferme di pagina vengono conservate in IndexedDB sul dispositivo, associate all'hash SHA-256 del contenuto esatto del file e al numero di pagine. Vengono memorizzati soltanto coordinate normalizzate e numeri di pagina: non viene archiviata una copia del PDF originale nel database della revisione. Quando lo stesso file viene riaperto, le maschere e le conferme vengono ripristinate; se il file cambia, l'hash cambia e la revisione precedente non viene applicata. Le conferme ripristinate sono ricontrollate rispetto ai candidati appena rilevati. Se il browser non offre SHA-256 o IndexedDB, l'interfaccia avvisa che le modifiche restano soltanto in memoria.

Questa persistenza migliora la continuità del controllo ma non dimostra che tutti i dati personali siano stati rilevati o oscurati. Non autorizza l'invio a Gemini e non modifica il gate `LOCAL_REDACTION_VERIFIED = false`.


Prima di creare una nuova copia dopo la riapertura di una revisione salvata, l'interfaccia richiede anche di ricalcolare i candidati automatici su tutte le pagine del documento. Le sole conferme ripristinate da IndexedDB non bastano per abilitare l'esportazione: il generatore deve ricevere un inventario fresco e completo, una voce per ciascuna pagina.


## Conferma visiva esplicita per pagina — 16 dicembre 2026

La revisione richiede ora una casella di conferma separata su ogni pagina prima di poterla contrassegnare come controllata. La casella dichiara che l'utente ha esaminato l'intera pagina, incluse firme, timbri, QR/barcode e dati personali incorporati nelle immagini, e ha oscurato manualmente gli elementi personali. La conferma della pagina viene conservata insieme alle maschere locali; se una maschera viene aggiunta o rimossa, la conferma della pagina viene revocata e deve essere ripetuta. La conferma visiva non è una prova automatica di completezza: il PDF prodotto resta non verificato, `safeToShare=false`, e il gate Gemini resta chiuso.


## Audit statico dei campioni PDF locali — 16 dicembre 2026

Verifica eseguita sui due campioni già presenti nella Libreria, senza caricarli nel repository e senza trasmetterli a servizi esterni.

- Campione Securpol originale: 3 pagine; conserva un livello testuale e metadati PDF non vuoti. L'OCR locale ha rilevato indicatori compatibili con dati identificativi in più pagine. È un originale con dati personali: non deve essere condiviso.
- Campione G4 già oscurato: 2 pagine; la seconda conserva un livello testuale estraibile di circa 4.000 caratteri e immagini incorporate. L'assenza di alcuni indicatori testuali controllati e i metadati vuoti non dimostrano che tutte le informazioni siano state eliminate; le bande nere visibili non certificano la rimozione del testo sottostante.
- In entrambi i campioni non sono stati rilevati allegati incorporati, annotazioni o widget PDF nell'ispezione strutturale.
- Questo è un audit statico preliminare con PyMuPDF e OCR locale, non una prova end-to-end del generatore dell'app. Nessuna copia è stata dichiarata sicura o condivisibile.

Esito: i campioni non sono autorizzati all'invio a Gemini. Il campione G4 non va trattato come fixture anonima certificata; il documento Securpol originale resta locale. Per la verifica end-to-end occorre produrre una copia con il generatore dell'app, quindi controllare raster, testo estraibile, metadati, allegati, annotazioni e contenuti recuperabili della copia risultante.


## Rettifica stato implementazione privacy — 16 dicembre 2026

Le sezioni precedenti descrivono anche passaggi intermedi e non devono essere lette come stato corrente quando sono superate dagli aggiornamenti seguenti.

- La revisione visiva è ora collegata ai lettori ed è integrata con il generatore buildReviewedImageOnlyPdf; le maschere manuali e le conferme vengono persistite localmente in IndexedDB quando disponibile.
- Il generatore richiede una conferma visiva esplicita per ogni pagina, un inventario fresco con una voce per ogni pagina e la copertura del 100% di ciascun candidato rilevato da parte di una maschera manuale della stessa pagina. La soglia è 100%, non 90%.
- L'output è un PDF raster image-only: non conserva il livello testuale PDF originale e il generatore ricostruisce un PDF minimale senza oggetti di metadati documentali. I marcatori dei JPEG prodotti vengono controllati prima dell'inserimento.
- Queste protezioni non rilevano necessariamente ogni dato personale nei pixel. Nomi non etichettati, firme, timbri e codici non rilevati automaticamente richiedono ancora ispezione visiva e oscuramento manuale.
- Non è ancora stato eseguito il collaudo end-to-end del PDF generato dall'app usando i campioni reali autorizzati, né l'analisi di recuperabilità del contenuto raster. Il valore safeToShare resta false, LOCAL_REDACTION_VERIFIED resta false e Gemini resta bloccato.
- L'audit statico dei campioni originali non sostituisce la verifica dell'output generato: non usare i documenti originali o il campione G4 come prova di anonimizzazione.


## Blocco JPEG con metadati anche nell'assemblatore PDF — 16/12/2026
- Irrigidito `buildImageOnlyPdf`: ora controlla ogni JPEG prima di inserirlo nel PDF e rifiuta input non verificabili o con marcatori metadata EXIF/XMP/IPTC/commenti, anche se la funzione viene invocata direttamente senza passare dal generatore revisionato.
- Aggiornati i test con un JPEG minimo che raggiunge il marker di scansione; aggiunte regressioni per JPEG con EXIF e commenti.
- Commit: `73d7946d64037cf29f43fdf8c86eeda98a95a8b6` (codice) e `ce4322d11e560ffb460841bf76941f335e6acf5a` (test).
- Tutti e tre i workflow sul commit di test `ce4322d11e560ffb460841bf76941f335e6acf5a` risultano completati con esito `success`: Local document reader checks, Payroll rule catalog tests e GPG document vault tests.
- Questo controllo riguarda i marcatori JPEG e la struttura del PDF generato; non dimostra che i pixel siano privi di dati personali. Il collaudo con PDF reali attraverso l'app e la verifica indipendente di recuperabilità restano aperti. `safeToShare=false`, `LOCAL_REDACTION_VERIFIED=false`; Gemini resta bloccato.


## Revisione visiva locale del cedolino Securpol — 16/12/2026
- Esaminato localmente il campione Securpol originale di tre pagine già presente nella Libreria, senza caricarlo nel repository e senza inviarlo a servizi esterni.
- La revisione visiva ha confermato che le aree da controllare non sono limitate alla prima pagina: dati anagrafici e indirizzo nella pagina iniziale; identificativi del dipendente e codice fiscale nelle pagine successive; coordinate bancarie e QR nella pagina finale.
- Non sono stati copiati nel repository nomi, codici, coordinate bancarie o altri valori personali. Il PDF originale resta invariato.
- Questa ispezione serve a individuare i casi da coprire nel test Securpol; non è stata prodotta né validata una copia oscurata reale. Le maschere devono essere applicate e confermate pagina per pagina nel generatore dell'app, poi sottoposte a verifica indipendente. Gemini resta bloccato.


## Layout Securpol e stabilità PDF.js — versione 3.485
- Il rilevatore privacy classifica ora anche la dicitura `Codice dipendente` come identificativo del lavoratore, oltre a `Matricola`; la regressione usa valori sintetici e non include dati del cedolino reale.
- La chiusura della finestra di revisione attende `pdf.destroy()` prima di risolvere la Promise di chiusura. Questo evita la riapertura mentre PDF.js sta ancora smantellando il documento/worker precedente.
- Test browser di chiusura e riapertura, classificazione Securpol e controlli parser superati sul commit `58fd4b02c851362fe3dde4976ba840621e139ed2`.
- Versione PWA e Service Worker allineata a `3.485`; tutti e tre i workflow sul commit finale `f78f669c58d478592e3eb3b1fa2e2897589ed78d` sono terminati con esito `success`.
- La revisione del layout reale Securpol è rimasta locale e non ha prodotto una copia oscurata. L'esito non autorizza Gemini: `safeToShare=false` e `LOCAL_REDACTION_VERIFIED=false` restano invariati.


## Prova locale di rasterizzazione manuale su Securpol — 16/12/2026

È stata eseguita una prova locale separata dal generatore JavaScript dell'app, usando il campione Securpol originale già presente nella sessione privata. Le maschere sono state posizionate manualmente dopo l'ispezione visiva delle tre pagine:

- Pagina 1: blocco identificativo del dipendente/indirizzo e codice fiscale.
- Pagine 2 e 3: codice dipendente, nominativo, codice fiscale/matricola e date personali nel riquadro anagrafico.
- Pagina 3: blocco coordinate bancarie e QR.

La copia di prova è stata ricostruita come PDF raster image-only, senza copiare gli oggetti del PDF originale. Controllo indipendente locale: 3 pagine; livello testuale estraibile vuoto su tutte; una sola immagine raster per pagina; metadati documentali vuoti; nessun allegato incorporato e nessuna annotazione. Una seconda scansione OCR locale non ha trovato corrispondenze per i pattern di codice fiscale, IBAN o email nei pixel della copia; questo controllo OCR non è esaustivo.

La tabella presenze, le voci retributive e gli importi non coperti dalle maschere restano visibili. Il file di prova e il campione originale sono rimasti locali e non sono stati aggiunti al repository né inviati a servizi esterni.

**Limite fondamentale:** questa prova è stata realizzata con uno script locale di audit e PyMuPDF, non con buildReviewedImageOnlyPdf né con la finestra di revisione dell'app. Dimostra che una rasterizzazione manuale con queste aree può preservare il cedolino utile eliminando il livello testuale e i metadati, ma non certifica ancora il generatore dell'app, la precisione delle sue maschere o l'assenza di ogni dato personale nei pixel. safeToShare=false, LOCAL_REDACTION_VERIFIED=false; Gemini resta bloccato.


## Rettifica della prima prova e seconda copia locale — 16/12/2026

La prima copia di prova descritta sopra NON era sufficientemente oscurata: l'ispezione visiva ha rilevato che le intestazioni ripetute alle pagine 2 e 3 conservavano dati identificativi e codice fiscale. La precedente frase sul superamento dei controlli OCR va quindi letta solo come esito dei pattern OCR, non come prova di anonimizzazione; la copia iniziale non è autorizzata alla condivisione.

È stata creata una seconda copia locale di audit aggiungendo l'oscuramento dell'intera fascia anagrafica superiore delle pagine 2 e 3. Verifica indipendente sulla seconda copia: 3 pagine; testo PDF estraibile vuoto su tutte; una sola immagine raster per pagina; metadati documentali vuoti; nessun elemento annotativo o widget; scansione OCR locale senza corrispondenze per i pattern di codice fiscale e IBAN. Le tabelle presenze e le voci economiche restano leggibili. La seconda copia è un artefatto temporaneo di audit, non generato dall'app e non autorizzato alla condivisione.

Resta da replicare la maschera delle intestazioni ripetute nella finestra privacy dell'app, verificare che la revisione mostri chiaramente i candidati di tutte le pagine e produrre la copia attraverso buildReviewedImageOnlyPdf. `safeToShare=false`, `LOCAL_REDACTION_VERIFIED=false`; Gemini resta bloccato.


## Confronto OCR locale / Gemini — versione PWA 3.493

- La revisione privacy restituisce ora in memoria alla schermata chiamante la copia PDF raster generata, insieme a hash SHA-256 del PDF sorgente e della copia derivata, numero di pagine e contatori delle maschere. La copia resta marcata safeToShare=false, shareAuthorized=false e reviewRequired=true; non viene salvata nell'archivio documenti né inviata.
- Aggiunto document-ai-reconciliation.mjs: costruisce un contesto OCR limitato a campi numerici e date/orari/postazioni consentite, escludendo testo grezzo, evidenze testuali, etichette libere e dati identificativi. Confronta le letture senza applicare automaticamente correzioni.
- firebase-ai-reader.js può ricevere la prima lettura strutturata locale e includerla nel prompt come confronto, chiedendo a Gemini di verificare ogni dato sul PDF protetto. L'input Gemini resta però subordinato a prepareGeminiInput.
- NESSUNA riattivazione dell'invio: LOCAL_REDACTION_VERIFIED=false resta invariato. La rilevazione dei nomi non etichettati, firme/timbri, indirizzi e dati dentro immagini non è completa; il controllo umano e l'audit indipendente dei pixel restano necessari. Questa versione prepara il flusso e prova la provenienza della copia, ma non autorizza la condivisione né certifica conformità GDPR.
