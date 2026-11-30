# Registro decisioni per lo schema organizzativo DSM

**Stato:** ORG-01–ORG-10 approvate dall'utente il 2026-11-27; vedere `dsm-organizational-schema-decision.md`.
**Ambito:** confronto tra codice attuale, contratti documentali e decisioni ancora necessarie.
**Riferimento:** branch `dsm-enterprise/core-v1`; nessuna modifica a Firebase operativo, Rules, migrazioni o deploy.

Questo registro evita di confondere i comportamenti già codificati con le scelte di prodotto ancora da approvare. I percorsi e i default del documento `dsm-organizational-schema-decision.md` sono approvati per implementazione isolata ed Emulator; non per produzione.

## 1. Fatti verificati nel codice attuale

| Tema | Evidenza attuale | Cosa NON dimostra |
|---|---|---|
| Membership | `accounts/{accountId}/members/{uid}` è letto da `resolveAuthorization`. | Non prova che account/sedi/reparti abbiano già percorsi canonici definitivi. |
| Stato membership | `membership-policy.js` accetta solo `status: "active"`. | Non definisce sospensione, scadenza, validità futura o retention. |
| Ruoli | Allowlist: `member`, `manager`, `admin`. | Non costituisce approvazione della matrice completa per tutte le operazioni DSM. |
| Scope | Un solo `scopeType` per membership; `scopeIds` è un array di ID univoci. | Non definisce se assegnazioni multiple siano desiderate dal prodotto. |
| Manager | Codice attuale: scope `site`, almeno un ID; permessi fissi di lettura/gestione sede e reparti. | Non definisce chi può assegnare/rimuovere manager o trasferirli. |
| Member | Codice attuale: scope `site` o `department`, almeno un ID; permesso `dsm:read:own-scope`. | Non definisce il modello dati per l'accesso ai singoli record DSM. |
| Admin | Codice attuale: scope `account`, array vuoto; permessi fissi account/membership/nomine. | Non definisce i limiti di bootstrap, nomina, approvazione e revoca. |
| Risorse | Resolver puro con loader iniettati controlla ID e relazioni account/sede/reparto. | Non esistono loader Firestore canonici e non vengono controllati stati di archiviazione. |
| API dati | L'entry point Functions dichiara `protectedDataApisImplemented: false`. | Il resolver di membership non è una API dati protetta. |
| Trasferimenti | Non è presente un flusso di trasferimento sede/reparto nell'entry point verificato. | Atomicità, audit e autorizzazioni di trasferimento non sono implementati. |

## 2. Contratto corrente: forma della membership

Il codice attuale valida una membership con questa forma logica (esempio illustrativo, non fixture da caricare):

```json
{
  "uid": "<uid>",
  "accountId": "<accountId>",
  "status": "active",
  "role": "manager",
  "scopeType": "site",
  "scopeIds": ["<siteId>"]
}
```

Le proprietà `permissions` inviate o memorizzate nella membership non sono fonte di autorità: i permessi sono derivati dalla allowlist nel codice.

Attenzione: `scopeIds` consente attualmente più ID per manager e member. Questo è un comportamento del validatore, non una decisione esplicita sul prodotto. L'eventuale disabilitazione delle assegnazioni multiple richiede modifica di policy e test dedicati.

## 3. Contratto account multipli — decisione risolta

La decisione ORG-03 del 2026-11-27 ha scelto il **selettore account non autorevole**: `accountId` può essere indicato dal client solo per selezionare l'account da tentare; il backend deve verificare la membership canonica attiva per la coppia account/UID derivata dal token verificato. Ruolo, scope e permessi non sono mai accettati dal client.

Il callable `resolveAuthorization` che richiede `accountId` è coerente con questa scelta a livello di modello. La descrizione precedente del contratto `firebase-server-authorization-contract.md` senza `accountId` va considerata documentazione da riallineare, non una decisione alternativa ancora aperta. Non modificare il callable per rimuovere il selettore. Ogni API dati deve comunque ripetere i controlli server-side su membership e risorse canoniche.

## 4. Decisioni approvate — sintesi vigente

Le decisioni vincolanti sono nel documento `dsm-organizational-schema-decision.md`; questa sintesi non lo sostituisce.

| ID | Decisione vigente del 2026-11-27 | Limite operativo |
|---|---|---|
| ORG-01 | Gerarchia Firestore flat sotto `accounts/{accountId}` per sites, departments, members e organizationAudit. | Implementazione isolata ed Emulator soltanto. |
| ORG-02 | Account/site/department: `active` o `archived`; risorse non attive o ambigue negano. | Nessuna modifica alle risorse Firebase operative. |
| ORG-03 | Multi-account con `accountId` client non autorevole, verificato contro membership canonica. | Nessuna selezione implicita o fiducia nei claims client. |
| ORG-04 | Scope multipli ammessi nello stesso `scopeType`, con risorse attive nello stesso account. | Nessuna estensione dei ruoli oltre la matrice approvata. |
| ORG-05 | Membership effective-dated con `active`, `suspended`, `revoked`, `validFrom` e `validUntil`; clock server. | Record legacy senza lifecycle negati; nessuna migrazione automatica. |
| ORG-06 | Matrice per ruolo e operazione definita nel documento decisionale. | Payroll, salute ed export non autorizzati dalla matrice base. |
| ORG-07 | Trasferimento department→site transazionale, con controllo scope/versione e audit atomico. | Solo backend isolato; niente trasferimenti live. |
| ORG-08 | ID opachi generati server-side, immutabili e non riutilizzati. | Il client non sceglie ID per creare o riassegnare risorse. |
| ORG-09 | Audit append-only, minimizzato, senza TTL automatico. | Retention/accesso da revisionare prima dell'uso reale. |
| ORG-10 | Ogni API dati deve verificare token, membership, lifecycle, permission, scope, DTO e audit server-side. | Nessuna API Employee viene attivata automaticamente da questa approvazione. |

Le tabelle e i default della vecchia sezione 4 non sono più proposte in attesa di approvazione: sono superati dalla decisione vincolante.

## 5. Sequenza di implementazione e gate ancora validi

L'approvazione ORG-01–ORG-10 ha già chiuso le decisioni di schema elencate sopra. Restano necessari, nell'ordine:

1. Riallineare i contratti documentali secondari (in particolare `firebase-server-authorization-contract.md`) alla scelta ORG-03 senza cambiare il comportamento sicuro del callable.
2. Implementare o completare validatori, lifecycle e loader canonici esclusivamente nel backend isolato e su Firestore Emulator.
3. Aggiungere test Emulator positivi, negativi e concorrenti per record mancanti/archiviati, relazioni incoerenti, membership scadute/revocate, scope e trasferimenti.
4. Implementare e verificare ogni API dati singolarmente, con autorizzazione server-side, DTO allowlist, query tenant-scoped e audit atomico.
5. Eseguire la suite backend Functions/Auth/Firestore Emulator sul commit esatto e revisionare i log; la CI browser/IndexedDB non sostituisce questi test.

Questi passi non autorizzano deploy, Rules operative, migrazioni, dati reali, credenziali reali o attivazione delle callable nell'app.

## 6. Stato dopo approvazione

ORG-01–ORG-10 sono approvate per codice isolato e test Emulator. La decisione vincolante e i dettagli sono in `dsm-organizational-schema-decision.md`. I vecchi default sono stati risolti: gerarchia flat, lifecycle attivo/archiviato, membership effective-dated, multi-account con account selector non autorevole, scope multipli, matrice per operazione, trasferimento transazionale, ID server-side, audit append-only senza TTL automatico e API protette con verifica server-side per ogni chiamata.

## 7. Non autorizzazione

L'approvazione non autorizza percorsi o modifiche al progetto Firebase operativo, Rules operative, migrazioni, accesso a dati reali, credenziali, deploy o modifiche all'app di produzione. I loader approvati possono essere implementati solo nel backend isolato e testati su Emulator. La PR deve restare aperta e draft finché le decisioni non sono revisionate.
