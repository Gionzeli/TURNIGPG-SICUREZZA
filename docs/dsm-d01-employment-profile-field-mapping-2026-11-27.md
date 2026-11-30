# D-01 — verifica di mapping dei campi del profilo lavorativo

**Data:** 2026-11-27  
**Tipo:** verifica tecnica e proposta di mapping; non è una nuova approvazione di schema o storage.  
**Branch autorizzato:** `codex/employee-shift-date-range-query`  
**Ambito:** esclusivamente i campi semantici già approvati in D-01 per la lettura del proprio profilo.  
**Esclusioni:** nessuna callable/API, migrazione, sincronizzazione, scrittura su Firebase reale, cache offline o integrazione con l'app operativa.

## 1. Esito

La verifica del codice legacy consente di identificare i nomi e alcuni vocabolari dei cinque campi contrattuali, ma **non** consente di trattare il profilo locale come fonte canonica né di trasferire automaticamente i suoi valori nel backend.

Il backend attuale crea `accounts/{accountId}/employees/{employeeId}` con i soli campi identificativi minimi:
`accountId`, `employeeId`, `status`, `revision`, timestamp e riferimenti di audit.
Non contiene nome, CCNL, sezione, livello, mansione o decorrenza.

Il binding UID↔Employee risolve l'identità e non restituisce i campi del documento Employee. Il test Emulator aggiunto sul commit `c2b8a6742742c47729c89dc8e605855c7f77eb06` verifica esplicitamente che il resolver non esponga campi di profilo, retribuzione, IBAN o assenza.

**Conclusione aggiornata:** il mapping semantico è sufficientemente chiaro per il DTO e la collocazione fisica `accounts/{accountId}/employees/{employeeId}/employmentProfiles/current` è stata approvata dalla decisione D-01 specifica del 2026-11-27 (vedere sezione 12). Restano aperte la provenienza/verifica dei valori, la semantica temporale di `effectiveDate` e la fonte del display label canonico. Il codice isolato di mapper, loader e callable è presente, ma questi gate impediscono ancora il wiring UI e l'uso operativo.

## 2. Mapping semantico proposto

| Campo D-01 | Campo legacy | Tipo/candidato | Vincoli osservabili o proposti | Esito |
|---|---|---|---|---|
| CCNL | `profile.ccnl` | stringa codice | Il client attuale propone `HV17`; valori sconosciuti o vuoti non devono essere interpretati come un CCNL valido | Mappabile, vocabolario canonico da confermare |
| Sezione | `profile.section` | enum stringa | `vigilanza_armata`, `servizi_sicurezza`, `servizi_fiduciari`; la UI la considera valida solo con CCNL HV17 | Mappabile, relazione enum da confermare |
| Livello | `profile.level` | stringa | Testo libero; nessun enum canonico o normalizzazione affidabile rilevata | Non normalizzare né inferire |
| Mansione/ruolo operativo | `profile.role` | stringa | Testo libero; non equivale automaticamente a ruolo di autorizzazione DSM | Non usare mai per autorizzare |
| Decorrenza | `profile.effective_date` | data ISO `YYYY-MM-DD` o null | Facoltativa nella UI; non deve essere inventata se assente | Mappabile come data facoltativa, semantica temporale da confermare |

La UI legacy salva questi valori localmente nel browser. La sua validazione e i suoi valori predefiniti sono dettagli d'interfaccia, non validazione server-side né prova di veridicità contrattuale.

## 3. Campi che restano esclusi

Non devono essere copiati nel DTO D-01:
- parametri retributivi, paga base, scatti, straordinari, indennità e maggiorazioni;
- trattenute, INPS, IRPEF, cessione del quinto e altre voci payroll;
- alias personalizzati delle voci di cedolino;
- IBAN, coordinate o strumenti di pagamento;
- dati di assenza, motivi, categorie sanitarie, note o documenti;
- skill, attestati e documenti, finché non esiste un mapping e una policy separati.

I campi `level` e `role` sono oggi testo libero. Prima di esporli devono essere limitati in lunghezza, rifiutare contenuti non conformi e non essere interpretati come permessi, ruoli IAM o qualifiche verificate.

## 4. Identità minima: gap esplicito

D-01 include semanticamente i campi minimi necessari a identificare il record Employee collegato. Il documento Employee attuale non ha un nome o display label. Non è sicuro:
- dedurre il nome dal nome visualizzato Firebase;
- copiare il nome da una richiesta d'invito o registrazione;
- usare email, telefono o UID come etichetta del profilo lavorativo;
- restituire altri dati personali solo per riempire la sezione identità.

Quindi l'ID Employee opaco può identificare tecnicamente il record, ma non è ancora definito un campo nominativo da mostrare. Il nome/display label richiede una fonte canonica e una decisione su accesso, accuratezza e retention.

## 5. Contratto DTO candidato

Dopo approvazione dello schema fisico e della provenienza dei dati, la risposta self-service dovrebbe avere forma esplicita e chiusa, senza passthrough Firestore:

```js
{
  employeeId: "opaque-canonical-id",
  employmentProfile: {
    ccnl: "HV17",
    section: "vigilanza_armata",
    level: "4",
    role: "Guardia particolare giurata",
    effectiveDate: "2026-09-01"
  }
}
```

L'esempio è interamente sintetico e illustra solo la forma del DTO. I valori non sono dati reali né un default da applicare. I campi non disponibili devono essere `null` o omessi secondo un contratto unico da definire; non vanno ricostruiti dal browser o da documenti payroll.

## 6. Gate necessari prima del codice runtime

1. **Completato:** percorso Firestore `employmentProfiles/current` approvato dalla decisione D-01 specifica del 2026-11-27; schema versionato e proprietario sono descritti nella decisione.
2. Definire la provenienza autorizzata dei cinque campi e la procedura manuale di inserimento/verifica; nessuna importazione automatica da LocalStorage.
3. Definire se `effectiveDate` vale per l'intero profilo o per ciascun termine contrattuale, e come rappresentare variazioni nel tempo. D-01 non approva storico o accesso storico.
4. Definire se il DTO include solo `employeeId` o anche un display label canonico. Non inventare un nome.
5. **Completato nel codice isolato:** permission self dedicata `dsm:employee:employment-profile:read:self`, distinta da `dsm:read:own-scope`, assegnata al member.
6. **Completato nel codice isolato:** loader server-side e callable verificano il contesto canonico, binding UID↔Employee e DTO allowlist; resta da completare la validazione della provenienza dei valori e da eseguire i test end-to-end prima del wiring UI.
7. Mantenere e ampliare i test Emulator negativi per UID non associato, binding revocato/incoerente, Employee/account inattivi, campi extra, payload malformati e tentativi di leggere un altro Employee.
8. Verificare con test end-to-end che la callable non restituisca mai documenti grezzi e che non vi siano scritture client dirette.

## 7. Stato implementativo

- D-01 policy semantica: approvata.
- Campi legacy identificati: sì, ma solo come riferimenti di mapping, non come fonte canonica.
- Schema fisico del profilo lavorativo: approvato nel percorso `employmentProfiles/current`.
- Provenienza e verifica dei valori: ancora da definire.
- Permission dedicata, mapper DTO, loader e callable self profile: presenti nel codice isolato; non collegati alla UI e non autorizzati per uso operativo.
- Migrazione/sincronizzazione legacy: non autorizzata.
- Produzione e Firebase reale: non coinvolti.

## 8. Mapper DTO puro e verifica CI

È stato aggiunto `functions/src/membership/employment-profile-dto.js`, con test in `functions/test/employment-profile-dto.test.js`.

Il mapper:
- proietta esclusivamente `ccnl`, `section`, `level`, `role`, `effectiveDate`;
- normalizza i valori opzionali assenti/vuoti a `null`;
- accetta solo il codice CCNL `HV17` e le tre sezioni elencate sopra, con sezione subordinata a CCNL;
- limita e normalizza le stringhe di livello/mansione e rifiuta caratteri di controllo;
- valida la data calendario nel formato `YYYY-MM-DD`;
- ignora proprietà estranee e restituisce un oggetto congelato.

Il modulo è deliberatamente puro: **non** autorizza il chiamante, non legge Firestore, non stabilisce il percorso di storage e non è collegato a una callable. I commenti del modulo richiedono al futuro chiamante di verificare prima il principal e il binding Employee attivo e di caricare i dati da una fonte canonica approvata.

**Verifica CI sul commit `77de4eb609755338cc90fed032635d30428740cb`:**
- `membership-service-tests`: success.
- `indexeddb-browser-tests`: success.
- Il log del backend conferma `npm test` eseguito sotto Firebase Auth/Functions/Firestore Emulator: 123 test, 123 passati, 0 falliti.
- I cinque test del mapper D-01 sono presenti nell'esecuzione (test 44–48), tutti passati.
- La suite browser riporta 97 test superati e i test browser aggiuntivi completati con esito PASS.

Questi risultati verificano il codice e i test sintetici in CI; non dimostrano integrazione applicativa, sicurezza certificata, correttezza della futura fonte dati o comportamento su Firebase reale.

## 9. Prossimo passo e limiti

Il mapper puro è pronto come componente di proiezione. Il loader, l'handler callable e la permission self dedicata sono stati aggiunti successivamente (vedere sezione 10), quindi questo paragrafo è una fotografia storica precedente e non descrive più l'inventario corrente del codice.

I gate di attivazione restano lo schema fisico specifico, la provenienza, la semantica temporale e l'identità/display label. La presenza della permission nel codice non approva da sola la fonte dati né autorizza il collegamento alla UI o l'uso in produzione. Non è una certificazione di sicurezza né un'autorizzazione al deploy.

## 10. Riconciliazione implementazione presente vs autorizzazione runtime (2026-11-29)

Una ricognizione successiva ha rilevato che il repository contiene ora `employment-profile-dto.js`, `employee-employment-profile-firestore-loader.js` e `employee-employment-profile-callable-handlers.js`; inoltre `membership-policy.js` assegna al ruolo `member` la permission `dsm:employee:employment-profile:read:self`. Quindi le precedenti frasi “permission ... non implementata” e “callable self profile non implementata” descrivono uno stato storico e non sono più accurate come inventario del codice.

**Stato corretto:** mapper, loader e handler callable sono presenti come codice isolato e coperti da test sintetici/Emulator nel repository. Il loader legge `accounts/{accountId}/employees/{employeeId}/employmentProfiles/current`, valida membership, binding UID↔Employee e documento Employee, poi restituisce il DTO allowlist. La permission è già nel codice della policy membership per `member`.

**Gate di attivazione alla data della ricognizione:** provenienza/verifica dei cinque campi, semantica temporale e display label canonico. La collocazione fisica `employmentProfiles/current` è stata successivamente confermata come approvata dalla decisione D-01 specifica del 2026-11-27; vedere le sezioni 11 e 12, che prevalgono su questa fotografia iniziale. Non collegare la callable al client, non aggiungere scritture, non attivare Firebase reale e non considerare il profilo pronto all'uso finché i gate residui e i test end-to-end non sono chiusi.

Questa distinzione è intenzionale: **codice esistente ≠ schema approvato ≠ integrazione UI ≠ autorizzazione alla produzione**. Il test CI browser IndexedDB non esegue né certifica il backend Functions/Firestore Emulator.


## 11. Verifica incrociata con la decisione Firestore (2026-11-29)

La decisione `docs/dsm-employee-firestore-decision.md` approva Firestore come datastore Employee per prototipo isolato e definisce `accounts/{accountId}/employees/{employeeId}` come documento identitario minimo. La tabella generale dei percorsi non elenca tutte le sottocollezioni di dominio e, in particolare, non ripete `employmentProfiles/current`.

La collocazione del profilo è però approvata da una decisione D-01 più specifica, già presente nel repository: `docs/dsm-d01-employment-profile-self-read-implementation-2026-11-27.md`, sezione “Collocazione canonica approvata”. Essa definisce il percorso:

`accounts/{accountId}/employees/{employeeId}/employmentProfiles/current`

Questa decisione specifica integra la decisione storage generale per il solo documento del profilo lavorativo D-01. Il documento separato dall'identità Employee prevede `accountId`, `employeeId`, `status`, `schemaVersion`, `revision` e i cinque campi allowlist `ccnl`, `section`, `level`, `role`, `effectiveDate`.

**Conclusione aggiornata:** il percorso fisico D-01 è approvato e non costituisce più un gate aperto. La decisione del percorso non approva tuttavia la provenienza o la veridicità dei valori, non definisce uno storico dei termini e non risolve la mancanza di un nominativo/display label canonico. Il loader esistente non va cambiato per il solo motivo della mancata enumerazione del percorso nella tabella storage generale.

### Evidenze e separazione delle decisioni

- Firestore datastore e gerarchia account/Employee: approvati per prototipo isolato.
- D-01 allowlist semantica self: approvata.
- Documento `employmentProfiles/current`: collocazione approvata nella decisione D-01 specifica del 2026-11-27.
- Permission nel codice per member self-profile: presente.
- Provenienza e verifica manuale dei cinque valori: ancora da definire.
- Semantica temporale/versionamento di `effectiveDate` e gestione delle variazioni: ancora da definire.
- Display label/nome canonico e relativa fonte: ancora da definire.
- Test end-to-end, wiring UI, migrazione e produzione: non autorizzati.


## 12. Rettifica della verifica incrociata sul percorso fisico (2026-11-29)

La conclusione della sezione 11 secondo cui l'approvazione del percorso `employmentProfiles/current` non sarebbe dimostrata è superata da una decisione specifica già presente nel repository: `docs/dsm-d01-employment-profile-self-read-implementation-2026-11-27.md`, sezione “Collocazione canonica approvata”. Tale documento registra l'approvazione esplicita della collocazione:

`accounts/{accountId}/employees/{employeeId}/employmentProfiles/current`

La decisione specifica D-01 integra la decisione Firestore generale, che definisce la struttura Employee di base ma non elenca tutte le sottocollezioni di dominio. Di conseguenza il percorso non è più un gate aperto e il loader non deve essere modificato per questo motivo.

Restano invece effettivamente aperti:
1. provenienza autorizzata dei cinque valori e processo manuale di inserimento/verifica;
2. semantica di `effectiveDate`, versionamento e gestione delle variazioni nel tempo (senza presumere uno storico autorizzato);
3. eventuale display label/nome canonico e relativa fonte;
4. test end-to-end e decisione separata prima del wiring UI o dell'uso operativo.

La decisione del percorso non certifica la correttezza dei valori presenti nel documento, non autorizza importazioni dal browser, scritture client, cache offline, accesso manager, migrazioni o produzione. Il precedente paragrafo 11 va letto con questa rettifica.
