# Regola buono pasto — GPG

Stato: specifica funzionale da integrare e testare nel motore economico. Non è ancora attiva nella PWA pubblicata.

## Regola richiesta

- Il buono pasto è riservato esclusivamente alla sezione contrattuale GPG / vigilanza privata armata.
- Non attribuirlo a Servizi di sicurezza né a Servizi fiduciari / portierato.
- Importo di riferimento attuale: **€ 5,29 per giornata di effettivo servizio** (non 5,29 centesimi).
- È riconosciuto quando la GPG presta effettivamente servizio su una postazione di lavoro.
- È riconosciuto anche se la prestazione ricade nel giorno classificato come riposo settimanale o riposo compensativo, purché il turno sia effettivamente lavorato e abbia una postazione.
- Non è riconosciuto per ferie, riposo non lavorato, smonto senza prestazione o altre assenze.
- Massimo un buono per data di servizio, anche in presenza di più turni/postazioni nella stessa giornata. Per i turni notturni a cavallo della mezzanotte, la giornata di servizio è riferita alla data di inizio del turno, salvo diversa regola aziendale documentata.
- Il valore va mantenuto come parametro con decorrenza, così da poter storicizzare eventuali variazioni future.

## Anomalia riscontrata nel codice attuale (main)

Nel file `index.html`:
1. Il checkbox `has_meal_voucher` è preselezionato e non è condizionato alla sezione GPG.
2. Il calcolo usa il flag manuale `s.has_meal_voucher`; se manca o non viene selezionato, il buono non viene conteggiato anche quando il turno è eleggibile.
3. Il valore predefinito `DEF.buono_pasto` è 0, quindi non applica il valore di riferimento di € 5,29.
4. La deduplicazione tramite insieme di date evita già più buoni nella stessa data e va conservata.

## Regola di eleggibilità da implementare

Una prestazione genera il diritto al buono se e solo se:
- `S.profile.section === "vigilanza_armata"`;
- il tipo è una prestazione effettiva di lavoro (inclusi turno ordinario, turno svolto nel riposo settimanale e turno svolto nel riposo compensativo);
- le ore lavorate sono maggiori di zero;
- è presente una postazione di lavoro valorizzata.

Il diritto non deve dipendere da un checkbox manuale per ogni turno. La UI deve mostrare il riconoscimento automatico e spiegare che si applica soltanto alle GPG. Il calcolo deve deduplicare per data di servizio.

## Test obbligatori

1. GPG + turno ordinario con postazione → 1 buono, € 5,29.
2. GPG + turno lavorato nel riposo settimanale con postazione → 1 buono, € 5,29.
3. GPG + turno lavorato nel riposo compensativo con postazione → 1 buono, € 5,29.
4. GPG + due postazioni/turni nella stessa data → 1 solo buono.
5. GPG + turno senza postazione o senza ore effettive → nessun buono.
6. GPG + ferie, riposo non lavorato o smonto senza servizio → nessun buono.
7. Servizi di sicurezza + turno con postazione → nessun buono.
8. Portierato / servizi fiduciari + turno con postazione → nessun buono.
9. Turno notturno a cavallo della mezzanotte → un solo buono sulla data di inizio del servizio.
10. Valore non impostato o pari a zero → applicare il valore di riferimento € 5,29, salvo una diversa decorrenza tariffaria configurata.

## Verifica retrospettiva

Per il cedolino di settembre 2026 è già stato letto un valore buoni pasto di 13 giornate × € 5,29 = € 68,77. Il sistema dovrà confrontare questo dato con le giornate di effettivo servizio GPG su postazione del mese, incluse eventuali prestazioni in giorni di riposo o compensativo. Non si può dichiarare un numero definitivo di giornate mancanti senza eseguire tale confronto sui turni completi e sul criterio aziendale di attribuzione.
