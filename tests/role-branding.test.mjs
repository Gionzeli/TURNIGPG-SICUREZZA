import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyGpgRestDays } from "../src/core/payroll/gpg-rest-cycle.mjs";
import { createDocumentDeadlineEvents, buildDocumentCalendarBatch } from "../src/ui/document-calendar-export.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const engine = readFileSync(new URL("../src/core/payroll/labour-consultant-engine.mjs", import.meta.url), "utf8");

function symbolMarkup(id) {
  const start = html.indexOf(`<symbol id="${id}"`);
  assert.notEqual(start, -1, `simbolo mancante: ${id}`);
  const end = html.indexOf("</symbol>", start);
  assert.notEqual(end, -1, `simbolo non chiuso: ${id}`);
  return html.slice(start, end);
}

test("ogni mansione ha loghi piccoli e grandi con il proprio colore", () => {
  for (const [role, color, small, large] of [
    ["gpg", "#155EEF", "lgm", "lg"],
    ["sicurezza", "#087A50", "lgm-security", "lg-security"],
    ["portierato", "#087FA5", "lgm-portierato", "lg-portierato"],
  ]) {
    assert.ok(symbolMarkup(small).includes(`fill="${color}"`), `colore logo piccolo errato: ${role}`);
    assert.ok(symbolMarkup(large).includes(`fill="${color}"`), `colore logo grande errato: ${role}`);
    assert.ok(html.includes(`symbol:"#${small}",bigSymbol:"#${large}"`), `associazione logo errata: ${role}`);
  }
});


test("il riepilogo non trasforma date di calendario in riposi lavorati", () => {
  const match = html.match(/const isWorkedRestShift=s=>[^;]+;/);
  assert.ok(match, "classificatore delle ore di riposo lavorato mancante");
  const isWorkedRestShift = new Function("return (" + match[0].slice("const isWorkedRestShift=".length, -1) + ")")();
  for (const date of ["2026-12-07","2026-12-15","2026-12-23"]) assert.equal(isWorkedRestShift({type:"turno",date,start_time:"06:00",end_time:"14:00"}), false);
  assert.equal(isWorkedRestShift({type:"turno_riposo",date:"2026-12-17"}), true);
  assert.equal(isWorkedRestShift({type:"turno",date:"2026-12-17",rest_worked:true}), true);
});

test("applyRole aggiorna anche i loghi grandi di accesso e onboarding", () => {
  assert.ok(html.includes('document.querySelectorAll("svg.lgbig use").forEach(use=>use.setAttribute("href",identity.bigSymbol))'));
});

test("la navigazione evidenzia anche l’icona della sezione selezionata", () => {
  assert.ok(html.includes("#nav>button.active:before,#nav>button.pri:before,#nav>button[aria-current=\"page\"]:before"));
});


test("Altro contiene Informazione professionale e distingue gli aggiornamenti dell’app", () => {
  assert.ok(html.includes('<button type="button" data-p="agg">Aggiornamenti app</button><button type="button" data-p="info">Informazione professionale</button>'));
  assert.ok(!html.includes('<button data-p="info">Informazione professionale</button>'));
  assert.ok(html.includes('document.querySelectorAll("#nav button[data-p], #navMorePanel button[data-p]")'));
  assert.ok(html.includes('navMoreToggle.classList.toggle("active",["agg","info","support","adm","gate"].includes(p))'));
  assert.ok(html.includes('.nav-more-panel button[data-p="info"]:before{content:"ⓘ"}'));
});

test("aprire Altro nasconde anche Informazione professionale, evitando la sovrapposizione", () => {
  assert.ok(html.includes('CUR="more";["home","turni","paga","consulente","skill","dsm","gate","agg","info","support","adm"].forEach(x=>$("pg_"+x).hidden=true)'));
});

test("versione visualizzata e registrazione service worker sono allineate", () => {
  assert.ok(html.includes('const APP_VER="3.857"'));
  assert.ok(html.includes("Rilettura locale del cedolino archiviato"));
  assert.ok(html.includes("profile_mealVoucherTerritory"));
  assert.ok(html.includes("profile_mealVoucherHireDate"));
  assert.ok(html.includes("evaluatePayrollMealVoucherRule"));
  assert.ok(html.includes('sw.js?v=turnigpg-tg-v3.857'));
});



test("Modifica turno apre il modulo tramite il gestore delegato", () => {
  const start = html.indexOf("function openShiftEditor(id){");
  const end = html.indexOf("\nfunction dispatchShiftEdit", start);
  assert.notEqual(start, -1, "funzione Modifica turno mancante");
  assert.notEqual(end, -1, "fine della funzione Modifica turno non trovata");
  const editor = html.slice(start, end);
  const closeDetails = editor.indexOf('if(pop)pop.hidden=true;');
  const scrollEditor = editor.indexOf('form.scrollIntoView({behavior:"smooth",block:"start"});');
  assert.ok(editor.includes("editorFold.open=true;"), "pannello di inserimento non aperto");
  assert.ok(closeDetails >= 0, "dettaglio calendario non chiuso");
  assert.ok(scrollEditor > closeDetails, "il modulo deve essere portato a schermo dopo la chiusura del dettaglio");
  assert.ok(!editor.includes("editorFold.style.display"), "non forzare display: deve restare attivo il layout CSS della tessera");
  assert.ok(html.includes("function dispatchShiftEdit(event,button)"), "dispatcher Modifica mancante");
  assert.ok(html.includes('#list button[data-e]'), "pulsanti Modifica dell’elenco non gestiti");
  assert.ok(html.includes('#popc button[data-e]'), "pulsanti Modifica del calendario non gestiti");
  assert.ok(html.includes("dispatchShiftEdit(e,tg)"), "gestore delegato non inoltra Modifica");
  assert.ok(!html.includes("bindShiftEditButtons"), "non devono restare listener diretti duplicati");
});

test("i tre profili mantengono colori distinguibili anche con tema scuro esplicito o automatico", () => {
  for (const role of ["gpg", "sicurezza", "portierato"]) {
    assert.ok(html.includes(`:root[data-theme="dark"][data-role="${role}"]`), `tema scuro esplicito mancante: ${role}`);
    assert.ok(html.includes(`:root:not([data-theme="light"])[data-role="${role}"]`), `tema scuro automatico mancante: ${role}`);
  }
});

test("il sistema grafico condiviso uniforma superfici e stati di accessibilità", () => {
  assert.ok(html.includes("--app-card-border:color-mix(in srgb,var(--bd) 76%,transparent)"));
  assert.ok(html.includes("main[id^=\"pg_\"] .card,\nmain[id^=\"pg_\"] .kpi"));
  assert.ok(html.includes('main[id="pg_turni"] #cal .ch{min-height:28px'));
  assert.ok(html.includes('main[id="pg_turni"] #homeTurniReader{\n display:grid;gap:11px;'));
  assert.equal((html.match(/background:color-mix\(in srgb,var\(--bg\) 72%,transparent\);backdrop-filter:blur\(3px\);/g)||[]).length,2);
  assert.ok(html.includes('background:var(--soft);color:var(--soft-tx);font-weight:650}'));
  assert.ok(html.includes("button:focus-visible,a:focus-visible,summary:focus-visible"));
  assert.ok(html.includes("input:focus-visible,select:focus-visible,textarea:focus-visible,"));
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
});

test("la coerenza tra turni lavorati e causali di riposo viene verificata anche dopo il caricamento dei dati", () => {
  assert.ok(html.includes("function normalizeWorkedRestConflicts(){"));
  assert.ok(html.includes("normalizeWorkedRestConflicts();\nFIELDS.forEach"));
  assert.ok(html.includes("function showCalendarDay(date){\n normalizeWorkedRestConflicts();"));
  assert.ok(html.includes('["riposo","riposo_compensativo"].includes(x.type)'));
});

test("il classificatore applica soltanto le conferme esplicite ricevute", () => {
  const shifts = [
    {id:"weekly-2",date:"2026-12-02",type:"turno",start_time:"18:00",end_time:"06:00",hours:12},
    {id:"comp-3",date:"2026-12-03",type:"turno"},
    ...["04","05","06","07","08","09"].map(day=>({id:"ordinary-"+day,date:"2026-12-"+day,type:"turno",start_time:"06:00",end_time:"14:00",hours:8})),
    {id:"weekly-10",date:"2026-12-10",type:"turno",start_time:"06:00",end_time:"14:00",hours:8},
    {id:"comp-11",date:"2026-12-11",type:"turno"}
  ];
  const classified=classifyGpgRestDays(shifts,{confirmedWeeklyRestDates:["2026-12-02","2026-12-10"],confirmedCompensatoryRestDates:["2026-12-03","2026-12-11"]});
  assert.equal(classified.find(item=>item.date==="2026-12-02").rest_worked,true);
  assert.equal(classified.find(item=>item.date==="2026-12-03").rest_role,"compensatory_rest");
  assert.equal(classified.find(item=>item.date==="2026-12-10").rest_role,"weekly_rest");
  assert.equal(classified.find(item=>item.date==="2026-12-11").rest_worked,false);
});

test("il Consulente non assegna date di riposo lavorato in modo automatico", () => {
  const engine=readFileSync(new URL("../src/core/payroll/labour-consultant-engine.mjs",import.meta.url),"utf8");
  assert.ok(engine.includes("classifyGpgRestDays(serviceClassifiedShifts)"));
  assert.ok(!engine.includes("confirmedWorkedRestDates"));
  assert.ok(!/2026-12-(07|08|15|16|23)/.test(engine));
});
test("il riepilogo Consulente non mostra differenze di zero minuti", () => {
  assert.ok(html.includes('delta!==0?" ("+(delta>0?"+":"−")+hoursLabel(Math.abs(delta))+")":""'));
});

test("il calendario originale mantiene i riquadri e l’interazione", () => {
  assert.ok(html.includes(".cd{box-sizing:border-box;aspect-ratio:1/1;width:100%"));
  assert.ok(html.includes("border-radius:12px"));
  assert.ok(html.includes("function calHTML(){"));
  assert.ok(html.includes('data-cd="'));
  assert.ok(html.includes("showCalendarDay(b.dataset.cd)"));
  assert.ok(html.includes("function showCalendarDay(date){"));
});


test("Consulente e Documenti sono disponibili anche ai collaboratori autorizzati", () => {
  assert.ok(html.includes("/* Consulente e Documenti sono disponibili a tutti i collaboratori autorizzati: stessa app dell’amministratore. */"));
  assert.ok(html.includes('if(b.dataset.p==="consulente"||b.dataset.p==="skill")b.hidden=false;'));
  assert.ok(!html.includes('if((p==="consulente"||p==="skill")&&!ADMIN&&!STANDALONE)p="gate";'));
});

test("il logo della guida iniziale segue la mansione del profilo", () => {
  assert.ok(html.includes('<use href="${X.role==="sicurezza"?"#lg-security":X.role==="portierato"?"#lg-portierato":"#lg"}"/>'));
  assert.ok(html.includes('function obRender(sp)'));
  assert.ok(html.includes('<svg class="lgbig" role="img" aria-label="Logo"><use href="${X.role==="sicurezza"?"#lg-security":X.role==="portierato"?"#lg-portierato":"#lg"}"/></svg>'));
});


test("l’archivio documentale è personale e utilizzabile dai collaboratori autorizzati", () => {
  assert.ok(html.includes("async function verifiedLocalOwnerId()"));
  assert.ok(html.includes("if(!ADMIN&&!okAccess())throw new Error(\"Accesso collaboratore non attivo: archivio personale bloccato.\")"));
  assert.ok(html.includes("const ownerId=await verifiedLocalOwnerId()"));
  assert.ok(!html.includes("Archivio e consulente sono disponibili soltanto nell’account amministratore"));
  assert.ok(!html.includes("Richieste documenti disponibili soltanto nell’account amministratore"));
});


test("nomi installabili e pagine di installazione corrispondono alle mansioni", () => {
  assert.ok(html.includes('sicurezza:{label:"Turni Sicurezza",manifest:"manifest-sicurezza.webmanifest?v=3.857"'));
  assert.ok(html.includes('portierato:{label:"Turni Portierato",manifest:"manifest-portierato.webmanifest?v=3.857"'));
});

test("gli aggiornamenti propongono la pagina di installazione coerente con la mansione salvata", () => {
  assert.ok(html.includes('id="roleInstallUpdate"'));
  assert.ok(html.includes('roleInstallLink.href=roleInstallTarget(installRole)'));
  assert.ok(html.includes('roleInstallLink.textContent="Installa "+roleNames[installRole]'));
  assert.ok(html.includes('const roleInstallLink=$("roleInstallLink"),roleInstallHelp=$("roleInstallHelp")'));
});


test("installazione da Aggiornamenti apre Chrome su Android", () => {
  assert.ok(html.includes("function roleInstallTarget(role)"));
  assert.ok(html.includes("package=com.android.chrome"));
  assert.ok(html.includes('roleInstallLink.href=roleInstallTarget(installRole)'));
  assert.ok(html.includes('location.href=roleInstallTarget(role)'));
});

test("Aggiornamenti mostra i tre URL completi copiabili delle pagine installazione", () => {
  for (const url of [
    "https://gionzeli.github.io/TURNIGPG-SICUREZZA/install-gpg.html",
    "https://gionzeli.github.io/TURNIGPG-SICUREZZA/install-sicurezza.html",
    "https://gionzeli.github.io/TURNIGPG-SICUREZZA/install-portierato.html",
  ]) assert.ok(html.includes(url), `URL installazione mancante: ${url}`);
});


test("le pagine installer non vengono intercettate dal fallback navigazione della PWA", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.ok(sw.includes('const isRoleInstaller = ["/install-gpg.html", "/install-sicurezza.html", "/install-portierato.html"]'));
  assert.ok(sw.includes('if (request.mode === "navigate" && isRoleInstaller) return;'));
});


test("la Busta paga mostra sempre il riepilogo ore senza simulazione economica", () => {
  const visible = html.indexOf('class="payslip-visible-facts"');
  assert.notEqual(visible, -1, "riepilogo ore sempre visibile mancante");
  assert.ok(html.includes('docSection+permissionSummaryHtml+attendanceLeave+reconcile+'));
  assert.ok(!html.includes('docSection+attendanceLeave+simulation+reconcile+'));
  assert.ok(!html.includes('<details class="payslip-simulation"'));
  assert.ok(!html.includes('payslip-visible-facts') || !html.slice(html.indexOf('const simulation='), html.indexOf('const reconcile=')).includes('payslip-visible-facts'),
    "il riepilogo ore non deve essere inserito nel contenuto richiudibile");
  assert.ok(html.includes('Ore totali lavorate'));
  assert.ok(html.includes('straordinario candidato'));
  assert.ok(html.includes('Riposi lavorati'));
  assert.ok(html.includes('Buoni pasto'));
});


test("la Busta paga non riutilizza voci o azienda di un cedolino appartenente a un altro mese", () => {
  assert.ok(html.includes("const items=payrollMatchesMonth?storedItems:[];"));
  assert.ok(html.includes("const taxes=payrollMatchesMonth?storedTaxes:[];"));
  assert.ok(html.includes('items=payload?(Array.isArray(payload.payrollItems)?payload.payrollItems:Array.isArray(payload.ledger?.lines)?payload.ledger.lines:[]):payrollMatchesMonth&&Array.isArray(X.payrollItems)?X.payrollItems:[]'));
  assert.ok(html.includes('attendance=storedAttendance&&String(storedAttendance.period||"")===String(monthOverride||"")?storedAttendance:null'));
  assert.ok(html.includes('const attendanceMatchesMonth=!!storedAttendance&&String(storedAttendance.period||"")===String(monthOverride||"")'));
  assert.ok(html.includes('[metaLine[1],metaLine[2]].filter(Boolean).join(" · ")'));
  assert.ok(html.includes('payrollMatchesMonth?(meta.company||"Azienda non identificata"):"Da confermare con il cedolino"'));
  assert.ok(html.includes("Cedolino archiviato: competenza"));
});


test("il Consulente mostra soltanto un esito verde o rosso con le anomalie documentate", () => {
  assert.ok(html.includes("consultantSourcesMissing"));
  assert.ok(html.includes("consultantAnomalies"));
  assert.ok(html.includes("TUTTO REGOLARE"));
  assert.ok(html.includes("ANOMALIE RETRIBUTIVE"));
  assert.ok(html.includes("DA VERIFICARE"));
  assert.ok(html.includes("CONTROLLO INCOMPLETO"));
  assert.ok(html.includes("out.innerHTML='<section class=\"consultant-overview\""));
  assert.ok(!html.includes("out.innerHTML=simpleResult+progressiveHtml+technicalDetailsHtml.replace"));
});

test("le giornate lavorate non mostrano anche un riposo ordinario o compensativo", () => {
  assert.ok(html.includes("function normalizeWorkedRestConflicts(){"));
  assert.ok(html.includes("normalizeWorkedRestConflicts();"));
  assert.ok(html.includes('["riposo","riposo_compensativo"].includes(x.type)'));
  assert.ok(html.includes("if(!save()){S.shifts=before;return false}"));
});
test("le ore dei riposi settimanali e compensativi lavorati vengono conteggiate insieme", () => {
  const match=html.match(/const isWorkedRestShift=(s=>[^;]+);/);
  assert.ok(match, "classificatore unico dei riposi lavorati mancante");
  const isWorkedRestShift=new Function("WORK","return ("+match[1]+")")(["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato","permesso_lavorato"]);
  assert.equal(isWorkedRestShift({type:"turno_riposo"}),true);
  assert.equal(isWorkedRestShift({type:"riposo_lavorato"}),true);
  assert.equal(isWorkedRestShift({type:"riposo_compensativo_lavorato"}),true);
  assert.equal(isWorkedRestShift({type:"riposo"}),false);
  assert.ok(html.includes("const isRest=isWorkedRestShift(s);if(isRest){restHours+=worked;restDates.add(s.date)}"));
  assert.ok(html.includes("if(isWorkedRestShift(s))tot.rest+=total"));
});

test("un riposo compensativo non viene inventato se manca la registrazione locale", () => {
  assert.ok(!html.includes("scheduled-compensatory-rest-2026-12-08"));
  assert.ok(html.includes("const storedList=S.shifts.filter(s=>s.date===date)"));
  assert.ok(html.includes("const list=storedList.sort"));
});


test("il calendario originale mantiene la griglia a sette colonne", () => {
  assert.ok(html.includes(".cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}"));
  assert.ok(html.includes(".cal{grid-template-columns:repeat(7,minmax(0,1fr));align-items:start}"));
  assert.ok(html.includes('["L","M","M","G","V","S","D"]'));
  assert.ok(html.includes("function calHTML(){"));
});


test("il confronto turni/statino alimenta le anomalie del Consulente", () => {
  assert.ok(html.includes("const attendanceTotals=report.attendance?.totals||{}"));
  assert.ok(html.includes("const attendanceRows=(report.attendance?.days||[]).filter(day=>day.status!==\"matched\")"));
  assert.ok(html.includes("Date delle presenze da riallineare"));
  assert.ok(html.includes("function shiftAttendanceReconciliationHTML(attendanceOverride=undefined,monthOverride=S.month)"));
});


test("il salvataggio locale conserva l'archivio turni senza migrazioni distruttive",()=>{
  assert.ok(html.includes('localStorage.setItem(KEY,JSON.stringify({params:S.params,profile:S.profile,shifts:S.shifts,month:S.month}))'));
  assert.ok(!html.includes("migratedOrdinaryHours"));
  assert.ok(!html.includes("removeInjectedDecemberWorkedRestEntries"));
  assert.ok(!html.includes("user-confirmed-2026-12-23-farmacia-modugno"));
});

test("la normalizzazione dei conflitti tra turno e riposo parte dopo uid", () => {
  const uidIndex=html.indexOf("const uid=()=>");
  const normalizeIndex=html.indexOf("function normalizeWorkedRestConflicts(){");
  assert.ok(uidIndex>=0 && normalizeIndex>uidIndex, "uid deve essere inizializzato prima della normalizzazione");
  assert.ok(html.includes("normalizeWorkedRestConflicts();\nFIELDS.forEach"));
  assert.ok(html.includes('["riposo","riposo_compensativo"].includes(x.type)'));
});

test("la normalizzazione conserva le prove esplicite di riposo lavorato e rimuove i conflitti non lavorati", () => {
  const classifierMatch = html.match(/const isWorkedRestShift=s=>[^;]+;/);
  assert.ok(classifierMatch, "classificatore dei riposi lavorati mancante");
  const isWorkedRestShift = new Function("return (" + classifierMatch[0].slice("const isWorkedRestShift=".length, -1) + ")")();
  const normalizerMatch = html.match(/function normalizeWorkedRestConflicts\(\)\{[\s\S]*?\n\}/);
  assert.ok(normalizerMatch, "normalizzatore dei conflitti mancante");
  const WORK = ["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato","permesso_lavorato"];
  const runNormalizer = state => {
    let saved = false;
    const normalize = new Function("S","WORK","isWorkedRestShift","save", normalizerMatch[0] + "; return normalizeWorkedRestConflicts;")(state,WORK,isWorkedRestShift,() => { saved = true; return true; });
    const changed = normalize();
    return { changed, saved, state };
  };
  const preserved = runNormalizer({shifts:[
    {id:"work-1",date:"2026-12-17",type:"turno"},
    {id:"rest-evidence",date:"2026-12-17",type:"riposo",rest_role:"weekly_rest",start_time:"06:00",end_time:"18:00",hours:12}
  ]});
  assert.equal(preserved.changed,false,"una prova di riposo lavorato non deve essere eliminata");
  assert.equal(preserved.state.shifts.length,2);
  assert.equal(preserved.state.shifts[1].id,"rest-evidence");
  const removed = runNormalizer({shifts:[
    {id:"work-2",date:"2026-12-18",type:"turno"},
    {id:"rest-unworked",date:"2026-12-18",type:"riposo"}
  ]});
  assert.equal(removed.changed,true,"la causale di riposo non lavorato in conflitto deve essere rimossa");
  assert.equal(removed.saved,true,"la modifica deve essere salvata");
  assert.deepEqual(removed.state.shifts.map(item => item.id),["work-2"]);
});

test("il dettaglio ore e il calcolo totale includono causali di riposo esplicitamente lavorate",()=>{assert.ok(html.includes('const isWorkEntry=s=>!!s&&(["weekly_rest","compensatory_rest"].includes(s.rest_role)?isWorkedRestShift(s):(WORK.includes(s.type)||isWorkedRestShift(s)));'));assert.ok(html.includes("if(!isWorkEntry(s))return;"));assert.ok(html.includes("const detailNow=new Date(),candidateSource=mergeTurni(L).filter(isWorkEntry).map(s=>({...s,_breakdown:effectiveShiftBreakdownMinutes(s,detailNow)})),HM=candidateSource.filter(s=>s._breakdown.totalMinutes>0)"));assert.ok(html.includes("function effectiveShiftHours(shift,now=new Date())"));});


test("le durate salvate vengono ricostruite dagli orari originali e non dal vecchio campo hours",()=>{
  assert.ok(html.includes('hours:Math.max(0,Math.min(48,tm(x.start_time)&&tm(x.end_time)?hours(tm(x.start_time),tm(x.end_time)):(Number(x.hours)||0)))'));
  assert.ok(html.includes("normalizedShifts=S.shifts.map(cleanShift).filter(Boolean)"));
  assert.ok(html.includes("if(JSON.stringify(normalizedShifts)!==JSON.stringify(shiftsBeforeNormalization))"));
});

test("la soglia giornaliera di 7h15 produce soltanto candidati per HV17/GPG",()=>{
  const start=html.indexOf("function dailyOvertimeMap(list){");
  const end=html.indexOf("\n// Inizializzazione anticipata",start);
  const fn=html.slice(start,end);
  assert.ok(fn.includes("if(!eligible)return out;"),"la soglia deve essere limitata al profilo HV17/GPG");
  assert.ok(fn.includes("const candidateMinutes=Math.max(0,next-435)-Math.max(0,elapsed-435)"),"i minuti oltre 7h15 devono essere classificati come candidati");
  assert.ok(fn.includes("out.set(row.shift.id,candidateMinutes/60)"),"i candidati devono restare associati ai turni");
});


test("postazioni duplicate con gli stessi orari non sommano due volte la stessa durata",()=>{
  assert.ok(html.includes("m.hours=Math.max(Number(m.hours)||0,Number(s.hours)||0)"));
  assert.ok(!html.includes("m.hours+=s.hours||0"));
});


test("Consulente distingue le anomalie retributive dalle verifiche documentali", () => {
  assert.ok(html.includes('consultantReviews.push({title:"Date delle presenze da riallineare"'));
  assert.ok(html.includes('consultantTitle=consultantSourcesMissing.length?"CONTROLLO INCOMPLETO":consultantAnomalies.length?"ANOMALIE RETRIBUTIVE":consultantReviews.length?"DA VERIFICARE":"TUTTO REGOLARE"'));
  assert.ok(html.includes('consultantReviews.push({title:item.label'));
  assert.ok(html.includes("const titleMap={vacation:\"Ferie\",paid_leave:\"Permessi\"")); 
  assert.ok(html.includes("item.attendanceEvidence||[]")); 
  assert.ok(html.includes("item.paidLineEvidence||[]"));
});


test("il riepilogo riconosce i ruoli dei riposi lavorati settimanali e compensativi", () => {
  assert.ok(html.includes('(["weekly_rest","compensatory_rest"].includes(s.rest_role)&&!!s.start_time&&!!s.end_time&&Number(s.hours)>0)'));
});

test("mergeTurni conserva le prove di riposo lavorato e il ruolo sulle righe duplicate", () => {
  assert.ok(html.includes('"is_rest_not_enjoyed","rest_worked","has_meal_voucher"'));
  assert.ok(html.includes('if(s.rest_role){if(!m.rest_role)m.rest_role=s.rest_role;else if(m.rest_role!==s.rest_role)m.rest_role="conflict"}'));
});


test("l’importazione PDF conserva la causale del riposo già confermata dall’utente", () => {
  assert.ok(html.includes("const preservedRestRole=String(existing.rest_role||\"\")"));
  assert.ok(html.includes("rest_role:incoming.rest_role||preservedRestRole"));
  assert.ok(html.includes("if(preservedUserRest){existing.rest_worked=true"));
});

test("il classificatore include i riposi con causale, orari e durata anche se il tipo importato è riposo",()=>{
  const match=html.match(/const isWorkedRestShift=(s=>[^;]+);/);
  assert.ok(match);
  const classify=new Function("WORK","return ("+match[1]+")")(["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato","permesso_lavorato"]);
  assert.equal(classify({type:"riposo",rest_role:"weekly_rest",start_time:"06:00",end_time:"18:00",hours:12}),true);
  assert.equal(classify({type:"riposo",rest_role:"compensatory_rest",start_time:"06:00",end_time:"14:00",hours:8}),true);
  assert.equal(classify({type:"riposo",rest_role:"weekly_rest"}),false);
});
test("il vecchio monte ferie annuale salvato in ore viene convertito in giorni",()=>{
  assert.ok(html.includes('String(q.ferieUnit||"").toLowerCase()==="giorni"?Number(q.ferie):Number(q.ferie)/ferieHoursPerDay'));
  assert.ok(html.includes('X.quota.ferieUnit="giorni"'));
});
test("il dettaglio ore separa diurne, notturne, domeniche, festività e categorie sovrapposte",()=>{
   assert.ok(html.includes("/vigilanza\\s+privata/i"), "il profilo deve riconoscere la sezione vigilanza privata");
   assert.ok(html.includes("/^\\d{4}-\\d{2}-\\d{2}$/"), "il dettaglio deve riconoscere le date ISO");
   assert.ok(html.includes("/^(?:[01]\\d|2[0-3]):[0-5]\\d$/"), "il dettaglio deve riconoscere gli orari HH:mm");
  assert.ok(html.includes("sundayMinutes:0,holidayMinutes:0"));
  assert.ok(html.includes('name">Domenicali</span>'));
  assert.ok(html.includes('name">Festive</span>'));
  assert.ok(html.includes("candidateDay"));
  assert.ok(html.includes("candidateNight"));
  assert.ok(html.includes("Piantonamento"));
  assert.ok(html.includes("Riposi lavorati"));
});
test("il dettaglio ore consente di aprire ogni giornata e vedere i singoli turni",()=>{
  assert.ok(html.includes("Dettaglio giornaliero e singoli turni"));
  assert.ok(html.includes("rows.map(s=>'<div class=\"line\"><span>'"));
  assert.ok(html.includes("Ordinarie diurne"));
  assert.ok(html.includes("Ordinarie notturne"));
});
test("il dettaglio espone le giornate e le durate conteggiate come riposi lavorati",()=>{
  assert.ok(html.includes("Prova delle ore di riposo lavorato"));
  assert.ok(html.includes("const restEvidence=HM.filter(isWorkedRestShift)"));
  assert.ok(html.includes("restRoleUncounted=L.filter"));
});
test("la cronologia normalizza sia il formato nuovo sia quello storico",()=>{
  assert.ok(html.includes('v:String(u.v??u.version??"0")'));
  assert.ok(html.includes('t:String(u.t??u.title??"")'));
  assert.ok(html.includes('b:String(u.b??u.description??"")'));
});

test("la versione 3.708 prevale sulla vecchia 3.7001 nella cronologia",()=>{assert.ok(html.includes("ver=u=>Number(u.v)||0"));assert.ok(html.includes(".sort((x,y)=>ver(y)-ver(x)"));});

test("nessuna migrazione automatica elimina conferme o dati dei riposi lavorati", () => {
  assert.ok(!html.includes("removeInjectedDecemberWorkedRestEntries"));
  assert.ok(!html.includes("user-confirmed-2026-12-23-farmacia-modugno"));
  assert.ok(!html.includes("scheduled-compensatory-rest-2026-12-08"));
  assert.ok(html.includes("function normalizeWorkedRestConflicts(){"));
  assert.ok(html.includes("const before=S.shifts;S.shifts=next;"));
  assert.ok(html.includes("if(!save()){S.shifts=before;return false}"));
});
test("il dettaglio dei riposi lavorati non li etichetta come feriali",()=>{
 assert.ok(html.includes('[wk&&!s.is_sunday&&!isWorkedRestShift(s),"📅 Feriale"'));
 assert.ok(html.includes('["Causale del giorno","⏳ Riposo settimanale lavorato · non è un giorno feriale"]'));
});



test("il Consulente mostra sempre i controlli eseguiti e non certifica un verde senza confronti verificati", () => {
  assert.ok(html.includes('const consultantAuditChecks=['), "registro dei controlli visibile mancante");
  assert.ok(html.includes('consultantAuditChecks.filter(item=>!item.ok&&!item.informational)'), "i controlli incompleti devono impedire l'esito verde");
  assert.ok(html.includes("Controlli eseguiti"), "il risultato deve mostrare i singoli controlli");
  assert.ok(html.includes('report.attendance?.status==="matched"'), "il confronto turni/statino deve essere verificato");
  assert.ok(html.includes('expectedItems.length>0&&expectedItems.every(item=>item.status==="matched")'), "non dichiarare regolari le voci senza un confronto");
});
test("i colori dei turni distinguono diurno, pomeridiano, notturno e festivo", () => {
  const periodMatch = html.match(/const shiftPeriod=s=>\{[\s\S]*?\};/);
  assert.ok(periodMatch, "classificatore fascia oraria mancante");
  const shiftPeriod = new Function("return (" + periodMatch[0].slice("const shiftPeriod=".length, -1) + ")")();
  assert.equal(shiftPeriod({start_time:"06:00",end_time:"14:00"}), "D");
  assert.equal(shiftPeriod({start_time:"14:00",end_time:"22:00"}), "P");
  assert.equal(shiftPeriod({start_time:"22:00",end_time:"06:00",is_night:true}), "N");
  const colorMatch = html.match(/const shiftVisualColor=\(s,iso=s\.date\)=>\{[\s\S]*?\};/);
  assert.ok(colorMatch, "mappatura colori dei turni mancante");
  const color = new Function("isWorkedRestShift", "holiday", "shiftPeriod",
    "return (" + colorMatch[0].slice("const shiftVisualColor=".length, -1) + ")"
  )(() => false, iso => iso === "2026-12-25", shiftPeriod);
  assert.equal(color({start_time:"06:00",date:"2026-12-24"}), "#1A73E8");
  assert.equal(color({start_time:"14:00",date:"2026-12-24"}), "#008577");
  assert.equal(color({start_time:"22:00",is_night:true,date:"2026-12-24"}), "#5E35B1");
  assert.equal(color({start_time:"06:00",date:"2026-12-25"}), "#F29900");
});


test("la schermata Turni mantiene calendario, lettore e storico distinti e leggibili", () => {
  assert.ok(html.includes('main[id="pg_turni"] #cal>summary'));
  assert.ok(html.includes('main[id="pg_turni"] #homeTurniReader #ait'));
  assert.ok(html.includes('main[id="pg_turni"] #legacyCompatibility>summary'));
  assert.ok(html.includes('id="homeTurniReader"'));
  assert.ok(html.includes('id="legacyCompatibility"'));
});


test("la schermata Busta paga mantiene cedolino, riepiloghi e archivio con gerarchia visiva dedicata", () => {
  assert.ok(html.includes('main[id="pg_paga"] #payrollStatement'));
  assert.ok(html.includes('main[id="pg_paga"] #mealFold'));
  assert.ok(html.includes('main[id="pg_paga"] #payrollArchive'));
  assert.ok(html.includes('main[id="pg_paga"] #legacyPayrollTools'));
  assert.ok(html.includes('/* Busta paga: riepilogo, cedolino e archivio con gerarchia più chiara. */'));
});


test("le sezioni secondarie della Busta paga sono riquadri interattivi in griglia", () => {
  assert.ok(html.includes('id="payrollQuickTiles"'));
  assert.ok(html.includes('main[id="pg_paga"] .payroll-quick-tiles>details[open]'));
  assert.ok(html.includes('main[id="pg_paga"] #legacyPayrollTools .foldbody'));
  assert.ok(html.includes('id="mealFold"'));
  assert.ok(html.includes('id="legacyPayrollTools"'));
});


test("la Busta paga usa la trattenuta sindacale del cedolino e mantiene separato il saldo annuale ferie", () => {
  assert.ok(html.includes('remaining=annualRemaining'));
  assert.ok(html.includes('remainingUnit="giorni"'));
  assert.ok(html.includes('out[g].unit=["ore","giorni"].includes'));
});


test("il dettaglio del cedolino conserva le trattenute lette senza sommarle una seconda volta", () => {
  assert.ok(html.includes('function payrollArchiveHTML(sourceOverride=null,monthOverride=S.month)'));
  assert.ok(html.includes('(item.withholding!=null?"Trattenute "+fmt(item.withholding)'));
  assert.ok(html.includes('Le voci sono conservate come lette dal documento; non vengono sommate automaticamente una seconda volta ai totali del cedolino.'));
});


test("il residuo annuale ferie non usa il saldo del cedolino e le quote non impostate restano vuote", () => {
  assert.ok(html.includes('quotaDays=Number(q.ferie)>0?(String(q.ferieUnit||"").toLowerCase()==="giorni"?Number(q.ferie):Number(q.ferie)/ferieHoursPerDay):(Number(q.ferieHours)>0?Number(q.ferieHours)/ferieHoursPerDay:null)'));
  assert.ok(html.includes('Monte ferie spettante non impostato'));
  assert.ok(html.includes('(quotaDays!==null?quotaDays:"")'));
  assert.ok(html.includes('Number(q.perm)>0?q.perm:""'));
  assert.ok(html.includes('Il saldo dell’ultimo cedolino resta separato'));
});

test("la Busta paga recupera il saldo ferie dal cedolino archiviato senza confonderlo con la quota annuale", () => {
  assert.ok(html.includes("refreshArchivedLeavePayslip"), "manca il recupero asincrono dall’archivio locale");
  assert.ok(html.includes("archive.getExtraction(doc.id)"), "manca la lettura dell’estrazione del cedolino");
  assert.ok(html.includes("archivedPayrollReferenceItems"), "manca il recupero delle voci archiviate per la trattenuta sindacale");
  assert.ok(html.includes("archivedPayrollReferenceMonth"), "manca la competenza del riferimento sindacale");
  assert.ok(html.includes('if(!/^\\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth)'), "il filtro della competenza deve riconoscere YYYY-MM");
  assert.ok(html.includes("archivedLeavePayslipForDisplay||X.leavePayslip"), "il saldo archiviato non alimenta il riquadro ferie");
  assert.ok(html.includes("leavePayslipHTML(lp,lpMonth)"), "manca l’indicazione della competenza del saldo");
  assert.ok(html.includes("Monte ferie spettante non impostato"), "il residuo annuale deve restare distinto");
});




test("la Busta paga ordina il prospetto per risultato, calcolo, trattenute e note",()=>{
 assert.ok(html.indexOf('<div class="card" id="forecast"') < html.indexOf('<details class="card fold" id="resid"'));
 assert.ok(html.includes('class="forecast-section"><h4>Risultato fino a oggi e previsione</h4>'));
 assert.ok(html.includes('class="forecast-section"><h4>Come si forma il maturato</h4>'));
 assert.ok(html.includes('class="forecast-section"><h4>Contributi e imposte stimati</h4>'));
 assert.ok(html.includes('class="forecast-section"><h4>Trattenute da riconciliare</h4>'));
 assert.ok(html.includes('<details class="forecast-notes"><summary>Come leggere questa stima</summary>'));
 assert.ok(html.includes('Nessun saldo viene stimato o inventato.'));
 assert.ok(html.includes('const hasReadableBalance=!!(ferieRows||permessiRows)'));
});
test("la Busta paga mostra il prospetto provvisorio progressivo senza trattare la quantità sindacale come euro",()=>{
 assert.ok(html.includes('forecast.hidden=false'));
 assert.ok(html.includes('Prospetto provvisorio progressivo'));
 assert.ok(html.includes('effectiveShiftHours(s,nowDate)'));
 assert.ok(html.includes('Quantità sindacale (non importo)'));
 assert.ok(html.includes('archivedPayrollReferenceItems'));
 assert.ok(html.includes('riferimento storico, non applicato al mese corrente'));
 assert.ok(html.includes('non comprende trattenute non riconciliate'));
 assert.ok(!html.includes('ded=inps+irpef+p.sindacato'));
});

test("le quattro sezioni operative dei Turni sono tessere quadrate uniformi con apertura a finestra",()=>{
 assert.ok(html.includes('class="turni-detail-tiles"'));
 for(const id of ["legacyCompatibility","days","hourBreakdownFold","monthTurnsFold"]) assert.ok(html.includes('id="'+id+'"'));
 assert.ok(html.includes('id="daysContent"'));
 assert.ok(html.includes('main[id="pg_turni"] .turni-detail-tiles>details.fold:not([open]){'));
 assert.ok(html.includes('main[id="pg_turni"] .turni-detail-tiles>details.fold[open]{'));
 assert.ok(html.includes('position:fixed!important'));
 assert.ok(html.includes('height:100dvh'));
 assert.ok(html.includes('content:"×"'));
 assert.ok(html.includes('Tocca il quadrato per aprire'));
});


test("Inserimento manuale e storico è una tessera autonoma con finestra propria",()=>{
 const pageStart=html.indexOf('<main id="pg_turni"'),pageEnd=html.indexOf('</main>',pageStart); const group=html.slice(pageStart,pageEnd);
 assert.ok(group.includes('id="legacyCompatibility"'));
 assert.ok(group.indexOf('id="legacyCompatibility"') < group.indexOf('id="days"'));
 assert.match(group,/id="legacyCompatibility"[\s\S]*?<\/details>[\s\S]*?id="days"/);
});

test("Inserimento manuale e storico è una tessera autonoma nel gruppo Turni",()=>{
 const pageStart=html.indexOf('<main id="pg_turni"'),pageEnd=html.indexOf('</main>',pageStart); const group=html.slice(pageStart,pageEnd);
 assert.ok(group.includes('id="legacyCompatibility"'));
 assert.ok(group.indexOf('id="legacyCompatibility"') < group.indexOf('id="days"'));
 assert.match(group,/id="legacyCompatibility"[\s\S]*?<\/details>[\s\S]*?id="days"/);
 assert.ok(html.includes('turni-detail-tiles>#legacyCompatibility[open]'));
});


test("Consulente del lavoro: gerarchia grafica ordinata senza cambiare la funzione",()=>{
  assert.ok(html.includes('Consulente del lavoro'));
  assert.ok(html.includes('CONTROLLO DEL CEDOLINO'));
  assert.ok(html.includes('consultant-start-title'));
  assert.ok(html.includes('consultant-run'));
  assert.ok(html.includes('Consulente: gerarchia grafica più chiara')===false);
  assert.ok(html.includes('/* Consulente del lavoro: percorso visivo ordinato, senza modifiche al controllo. */'));
});


test("Documenti: categorie professionali complete e scorciatoie selezionano il tipo senza modificare gli allegati",()=>{
 assert.ok(html.includes("document-category-grid"));
 for(const label of ["GPG","Portierato","Sicurezza","Formazione","GPC e vigilanza ambientale"]) assert.ok(html.includes(label));
 for(const type of ["Ordine di servizio postazione","Procedura operativa postazione","Decreto di nomina GPG","Giuramento GPG","Porto d’armi","Decreto guardia campestre","Nomina guardia zoofila","Contratto / assunzione","Antincendio","Primo soccorso","BLSD / DAE","Attestato addetto controllo ASC","Qualifica sicurezza portuale","Qualifica sicurezza ferroviaria","Qualifica sicurezza aeroportuale","Idoneità mansione"]) assert.ok(html.includes("<option>"+type+"</option>"));
 assert.ok(html.includes("data-skill-preset"));
 assert.ok(html.includes("document-category-tile"));
});

test("Informazione professionale copre GPG, portierato e sicurezza con archivio fonti",()=>{assert.ok(html.includes('id="pg_info"'));for(const term of ["GPG e vigilanza privata","Portierato e servizi fiduciari","Sicurezza sul lavoro","TULPS","D.Lgs. 81/2008","CCNL vigilanza privata"])assert.ok(html.includes(term));assert.ok(html.includes("data-info-tab"));});
test("Ordini di servizio: allegati associabili a una postazione",()=>{assert.ok(html.includes('id="skillLocation"'));assert.ok(html.includes("Ordine di servizio postazione"));assert.ok(html.includes('site:$("skillLocation")'));});


test("Scadenzario documenti: usa soltanto il preavviso aziendale impostato",()=>{assert.deepEqual(createDocumentDeadlineEvents([{id:"decreto-gpg",title:"Decreto GPG",expiry:"2027-05-01"}],{today:"2026-12-24"}),[]);const events=createDocumentDeadlineEvents([{id:"decreto-gpg",title:"Decreto GPG",expiry:"2027-05-01",companyNoticeDays:90}],{today:"2026-12-24"});assert.deepEqual(events.map(x=>[x.stage,x.date]),[["prepare","2027-01-01"],["submit","2027-01-31"]]);const ics=buildDocumentCalendarBatch(events);assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,2);assert.equal((ics.match(/BEGIN:VALARM/g)||[]).length,2);assert.ok(ics.includes("TZID=Europe/Rome"));});
test("Tre prove di tiro annuali e ricevuta marca da bollo sono disponibili nei Documenti",()=>{for(const term of ["Prova di tiro annuale 1/3","Prova di tiro annuale 2/3","Prova di tiro annuale 3/3","Ricevuta marca da bollo €16","shootingPracticeTracker"])assert.ok(html.includes(term));});


test("Altro usa quadrati colorati e mantiene le destinazioni previste", () => {
  assert.ok(html.includes('id="navMorePanel"'));
  for (const target of ['data-p="agg"','data-p="support"','data-p="adm"','data-p="gate"']) assert.ok(html.includes(target));
  assert.ok(html.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(html.includes('nav-more-panel button[data-p="agg"]'));
  assert.ok(html.includes('nav-more-panel button[data-p="support"]'));
});

test("il PIN resta attivo nella sessione e il gesto Indietro naviga dentro l’app", () => {
  assert.ok(html.includes('const PIN_SESSION_KEY="turnigpg.pin.unlocked"'));
  assert.ok(html.includes('localStorage.getItem(PIN_SESSION_KEY)==="1"'));
  assert.ok(html.includes('localStorage.setItem(PIN_SESSION_KEY,"1")'));
  assert.ok(html.includes('localStorage.removeItem(PIN_SESSION_KEY)'));
  assert.ok(html.includes('sessionStorage.getItem("turnigpg.pin.session-unlocked")==="1"'), "Migrazione della vecchia sessione per scheda.");
  assert.ok(html.includes('window.addEventListener("popstate"'));
  assert.ok(html.includes('const APP_NAV_KEY="__turnigpgAppNavigation"'));
  assert.ok(html.includes("current.page!==page"), "Non creare voci di cronologia duplicate sulla stessa schermata.");
  assert.ok(!html.includes('else if(X.pin&&hid&&Date.now()-hid>60000)lock(true)'));
  assert.ok(html.includes('Tornare all’app o cambiare schermata non interrompe la sessione.'));
});

test("le schermate mobili mantengono leggibili dettaglio ore, navigazione e grafico vuoto", () => {
  assert.ok(html.includes('class="head">Ordinarie / candidato</span>'));
  assert.ok(html.includes('class="hh pending'));
  assert.ok(html.includes('scrollIntoView({block:"nearest",inline:"nearest",behavior:"smooth"})'));
  assert.ok(html.includes('class="chart-empty"'));
  assert.ok(html.includes('const hasChartData=est.some(v=>Number(v)>0)||real.some(v=>v!=null&&Number(v)>0)'));
  assert.ok(html.includes('const APP_VER="3.857"'));
});

test("il PIN resta sbloccato tra schede e viene cancellato solo da Esci", () => {
  assert.ok(html.includes('const PIN_SESSION_KEY="turnigpg.pin.unlocked"'));
  assert.ok(html.includes('localStorage.getItem(PIN_SESSION_KEY)==="1"'));
  assert.ok(html.includes('localStorage.setItem(PIN_SESSION_KEY,"1")'));
  assert.ok(html.includes('localStorage.removeItem(PIN_SESSION_KEY)'));
  assert.ok(html.includes('window.addEventListener("storage"'));
  assert.ok(html.includes('if(e.key===PIN_SESSION_KEY&&e.newValue!=="1")'));
  assert.ok(html.includes('sessionStorage.removeItem("turnigpg.pin.session-unlocked")'));
});


test("i controlli secondari di Documenti e Informazione professionale rispettano il tema Material 3", () => {
  assert.ok(html.includes(".doc-window-close{\n  background:var(--soft)!important;"));
  assert.ok(html.includes("#pg_info .info-tabs button.pri{\n  background:var(--pr)!important;"));
  assert.ok(html.includes("#pg_info #infoRefresh{\n  background:var(--pr)!important;"));
  assert.ok(html.includes("#pg_info .news-card .tg{\n  background:var(--soft)!important;"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("il menu Altro usa superfici e contrasto adattivi Material 3", () => {
  assert.ok(html.includes(".nav-more-panel button[data-p]{\n background:var(--app-tile-surface)!important;"));
  assert.ok(html.includes(".nav-more-panel button[data-p]:before{\n display:inline-grid;place-items:center;flex:none;width:20px;height:20px;margin-right:7px;\n border-radius:7px;background:var(--soft)!important;"));
  assert.ok(html.includes("outline:3px solid var(--app-focus-ring)!important;"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});

test("Material 3 global surface normalization follows theme and role tokens", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes('APP_VER="3.857"'));
  assert.ok(html.includes("3.791 — normalizzazione finale delle superfici"));
  assert.ok(html.includes("background:var(--card)!important"));
  assert.ok(html.includes("main[id^=\"pg_\"] .kpi:nth-child(n)"));
  assert.ok(html.includes("#nav>button.active:before"));
});

test("Material 3 detail components use adaptive theme tokens", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes('APP_VER="3.857"'));
  assert.ok(html.includes("3.791 — rifinitura adattiva"));
  assert.ok(html.includes("#pg_skill .document-dashboard-tile>span"));
  assert.ok(html.includes("#pg_info .info-sector:nth-child(n)"));
  assert.ok(html.includes("#pg_info .info-feed-toolbar .tg.ok"));
  assert.ok(html.includes(".doc-window{"));
  assert.ok(html.includes(".reader-card{"));
});


test("l'intestazione usa in modo uniforme il colore e il contrasto della mansione", () => {
  assert.ok(html.includes("/* 3.791 — intestazione principale coerente con la palette della mansione. */"));
  assert.ok(html.includes("header{\n background:var(--pr)!important;"));
  assert.ok(html.includes("header button{\n background:color-mix(in srgb,var(--pr-tx) 14%,transparent)!important;"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("la sezione attiva della navigazione usa il colore adattivo del profilo", () => {
  assert.ok(html.includes("/* 3.791 — stato selezionato della navigazione coordinato al profilo. */"));
  assert.ok(html.includes("#nav>button.pri,"));
  assert.ok(html.includes(".nav-more-panel button[data-p].pri,"));
  assert.ok(html.includes("background:var(--pr)!important;"));
  assert.ok(html.includes("color:#E2E8F0!important;"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});

test("l'intestazione blu del cedolino mostra tutte le scritte in bianco pieno", () => {
  assert.ok(html.includes("/* 3.791 — intestazione del cedolino blu con tutte le scritte bianche. */"));
  assert.ok(html.includes("header.payslip-header,"));
  assert.ok(html.includes("background:var(--pr)!important;"));
  assert.ok(html.includes("header.payslip-header *"));
  assert.ok(html.includes("-webkit-text-fill-color:#FFFFFF!important;"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("la barra del mese usa superfici Material 3 e controlli compatti su smartphone", () => {
  assert.ok(html.includes("/* 3.799 — barra del mese coordinata alle superfici Material 3. */"));
  assert.ok(html.includes("#mbar:not([hidden])"));
  assert.ok(html.includes("border-radius:var(--app-radius)"));
  assert.ok(html.includes("#mbar #calendarBatch{grid-column:1/-1}"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("le opzioni del turno usano selezioni Material 3 senza cambiare i campi", () => {
  assert.ok(html.includes("/* 3.799 — opzioni del turno come selezioni Material 3. */"));
  assert.ok(html.includes('main[id="pg_turni"] .wk .chk'));
  assert.ok(html.includes("background:color-mix(in srgb,var(--pr) 9%,var(--card))"));
  assert.ok(html.includes("accent-color:var(--pr)"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("la scheda di inserimento manuale turni usa superfici Material 3", () => {
  assert.ok(html.includes("/* 3.799 — scheda di inserimento manuale coordinata a Material 3. */"));
  assert.ok(html.includes('main[id="pg_turni"] #f{'));
  assert.ok(html.includes("border-radius:20px"));
  assert.ok(html.includes('main[id="pg_turni"] #f #save'));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("le tessere espandibili Turni hanno stati di focus e hover visibili", () => {
  assert.ok(html.includes("/* 3.799 — stati di interazione accessibili per le tessere espandibili. */"));
  assert.ok(html.includes("summary:focus-visible{outline:3px solid"));
  assert.ok(html.includes("@media(hover:hover)"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("la tessera di inserimento manuale Turni ha focus e hover coerenti", () => {
  assert.ok(html.includes("/* 3.802 — focus e interazione coerenti per la tessera di inserimento manuale. */"));
  assert.ok(html.includes('#legacyCompatibility>summary:focus-visible{outline:3px solid'));
  assert.ok(html.includes('#legacyCompatibility:not([open]):hover'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(html.includes('const APP_VER="3.857"'));
});

test("il calendario Turni evidenzia giorno corrente e focus accessibile", () => {
  assert.ok(html.includes("/* 3.800 — stati del calendario più chiari e accessibili. */"));
  assert.ok(html.includes("button.cd:focus-visible{position:relative"));
  assert.ok(html.includes("button.cd.td{border:2px solid var(--pr)"));
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("la pagina Aiuto mantiene la guida accessibile senza duplicare la condivisione", () => {
  assert.ok(html.includes("/* 3.814 — Aiuto e condivisione allineati alle superfici Material 3. */"));
  assert.ok(html.includes('data-p="support">Aiuto</button>'));
  assert.ok(html.includes("<h1>Aiuto</h1>"));
  assert.ok(html.includes("main#pg_support>section.card"));
  assert.ok(html.includes("main#pg_support summary:focus-visible"));
  assert.ok(!html.includes('id="support_share"'));
  assert.ok(!html.includes('id="support_copy"'));
  assert.ok(!html.includes("<h3>Condividi l’app</h3>"));
  assert.ok(html.includes('id="invsh"'));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("il pannello Collaboratori usa superfici Material 3 accessibili", () => {
  assert.ok(html.includes("/* 3.814 — Pannello collaboratori allineato a Material 3. */"));
  assert.ok(html.includes("#pg_adm #adm_cards>.card"));
  assert.ok(html.includes("#pg_adm #inviteFold textarea"));
  assert.ok(html.includes("#pg_adm summary:focus-visible"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("il workspace Turni e cronologia DSM usa superfici Material 3 accessibili", () => {
  assert.ok(html.includes("/* 3.815 — workspace Turni e cronologia DSM allineato a Material 3. */"));
  assert.ok(html.includes("#dsm-core-workspace-root .dsm-workspace>nav"));
  assert.ok(html.includes('button[aria-pressed="true"]'));
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
  assert.ok(html.includes('const APP_VER="3.857"'));
});


test("Informazione professionale usa schede Material 3 adattive e controlli accessibili",()=>{
 assert.ok(html.includes("/* 3.816 — Informazione professionale: schede, filtri e fonti uniformati a Material 3. */"));
 assert.ok(html.includes("#pg_info .info-tabs>button.pri"));
 assert.ok(html.includes("#pg_info .info-feed-toolbar"));
 assert.ok(html.includes("#pg_info .info-sector a:focus-visible"));
 assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
 assert.ok(html.includes('const APP_VER="3.857"'));
});


test("il contrasto globale migliora in modalità notturna senza cambiare la navigazione approvata", () => {
  assert.ok(html.includes('--bg:#0B0E14;--card:#171C26;--tx:#F4F6FC;--mu:#D4DBE8;--bd:#68758A;'));
  assert.ok(html.includes('--sc:#343E50;--sc-tx:#F2F5FC;'));
  assert.ok(html.includes('button.pri{background:var(--pr);color:var(--pr-tx);border-color:var(--pr);font-weight:750}'));
  assert.ok(html.includes('input::placeholder,textarea::placeholder{color:var(--mu);opacity:1}'));
  assert.ok(html.includes('#nav>button.active{color:#E2E8F0}') || html.includes('#nav>button.active,\n:root[data-theme="dark"] #nav>button.pri'));
});


test("la finestra Informazioni sul turno resta sopra i pannelli espansi anche in landscape", () => {
  assert.match(html, /#pop\{position:fixed;inset:0;z-index:110;/);
  assert.match(html, /main\[id="pg_turni"\] \.turni-detail-tiles>details\.fold\[open\][\s\S]{0,180}?z-index:100/);
  assert.match(html, /@media\(orientation:landscape\) and \(max-height:520px\)[\s\S]{0,500}#pop/);
});


test("il rinnovo resta manuale e prepara la segnalazione WhatsApp con identità e mesi richiesti", () => {
  assert.ok(html.includes("id=\"dn_months\""));
  assert.ok(html.includes("id=\"dn_renew_wa\""));
  assert.ok(html.includes("function dnRenewLink()"));
  assert.ok(html.includes("String(ME||\"non disponibile\")"));
  assert.ok(html.includes('Mesi richiesti: "+months'));
  assert.ok(html.includes('"https://wa.me/"+ADMIN_WA+"?text="+encodeURIComponent(message)'));
  assert.ok(html.includes("soltanto dopo la verifica dell’accredito"));
});


test("il Consulente permette di scorrere i cedolini archiviati e controlla il mese selezionato", () => {
  assert.ok(html.includes('id="consultantMonthPrev"'));
  assert.ok(html.includes('id="consultantMonthNext"'));
  assert.ok(html.includes('data-consultant-month-step="-1"'));
  assert.ok(html.includes('data-consultant-month-step="1"'));
  assert.ok(html.includes('const selectedMonth=$("archiveMonthFilter")?.value||consultantSelectedMonth||S.month;'));
  assert.ok(html.includes('const monthIndex=months.indexOf(month||"")'));
  assert.ok(html.includes('if(!archivedPayrollEntry&&!legacyPayrollMatches)'));
  assert.ok(html.includes("Competenza controllata: <b>"));
  assert.ok(!html.includes("archivedPayrollMonths[archivedPayrollMonths.length-1]"));
});

test("Modifica turno usa un solo gestore delegato per elenco e calendario",()=>{
 const start=html.indexOf("function openShiftEditor(id){");
 const end=html.indexOf("\nfunction dispatchShiftEdit",start);
 assert.ok(start>=0&&end>start);
 const editor=html.slice(start,end);
 assert.ok(editor.includes("editorFold.hidden=false"));
 assert.ok(editor.includes("editorFold.open=true;"));
 assert.ok(!editor.includes("editorFold.style.display"));
 assert.ok(!editor.includes('editorFold.style.visibility="visible"'));
 assert.ok(editor.includes('form.scrollIntoView({behavior:"smooth",block:"start"});'));
 assert.ok(editor.indexOf('if(pop)pop.hidden=true;')<editor.indexOf('form.scrollIntoView({behavior:"smooth",block:"start"});'));
 assert.ok(html.includes("function dispatchShiftEdit(event,button)"));
 assert.ok(html.includes('#list button[data-e]'));
 assert.ok(html.includes('#popc button[data-e]'));
 assert.ok(html.includes("dispatchShiftEdit(e,tg)"));
 assert.ok(!html.includes("bindShiftEditButtons"));
 assert.ok(!html.includes("if(!tg||tg.dataset.e)return"));
 assert.ok(html.includes('APP_VER="3.857"'));
});

test("Busta paga scorre i soli cedolini archiviati e mostra il mese selezionato",()=>{
 assert.ok(html.includes('data-payslip-month-step="-1"'));
 assert.ok(html.includes('data-payslip-month-step="1"'));
 assert.ok(html.includes("async function refreshArchivedPayslipDisplay(force=false)"));
 assert.ok(html.includes('archive.list({type:"cedolino"})'));
 assert.ok(html.includes("archive.getExtraction(doc.id)"));
 assert.ok(html.includes("function renderArchivedPayslipDisplay()"));
 assert.ok(html.includes("const selectedShifts=S.shifts.filter(s=>s.date&&s.date.startsWith(month))"));
 assert.ok(html.includes("payrollArchiveHTML(source,month)"));
 assert.ok(html.includes("payrollStatementHTML(c,label,documentHtml,reconciliationHtml,month,source)"));
 const extraStart=html.indexOf("function extra(){");
 const pagaStart=html.indexOf('if(CUR==="paga"){',extraStart);
 const consultantStart=html.indexOf('if(CUR==="consulente"){',pagaStart);
 const pagaBlock=html.slice(pagaStart,consultantStart);
 assert.ok(pagaBlock.includes("void refreshArchivedLeavePayslip();void refreshArchivedPayslipDisplay()"));
});


test("aprire Busta paga carica l'archivio cedolini e abilita le frecce di competenza",()=>{
 const showStart=html.indexOf("function show(p)");
 const showEnd=html.indexOf("/* Navigazione Android",showStart);
 const showCode=html.slice(showStart,showEnd);
 assert.ok(showCode.includes('if(p==="paga"){void refreshArchivedLeavePayslip(true);void refreshArchivedPayslipDisplay(true)}'));
 assert.ok(html.includes('document.addEventListener("click",event=>{'));
 assert.ok(html.includes("#payrollStatement [data-payslip-month-step]"));
 assert.ok(html.includes("requestArchivedPayslipMonth(direction);"));
 assert.ok(!html.includes("previous.onclick")&&!html.includes("next.onclick"));
 assert.ok(html.includes('previous.disabled=month<="2000-01"'));
 assert.ok(html.includes('next.disabled=month>=([String(S.month||""),today().slice(0,7)].filter(Boolean).sort().at(-1)||month)'));
 assert.ok(html.includes('const APP_VER="3.857"'));
});


test("il riepilogo calcola candidati straordinario soltanto per profilo HV17/GPG e senza sovrapposizioni",()=>{
 const match=html.match(/function dailyOvertimeMap\(list\)\{[\s\S]*?\n\}/);
 assert.ok(match,"calcolo dei candidati straordinario mancante");
 const build=new Function("S","X","isWorkEntry",match[0]+"; return dailyOvertimeMap;");
 const isWorkEntry=shift=>["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato","permesso_lavorato"].includes(shift.type);
 const shifts=[{id:"a",date:"2026-12-01",type:"turno",start_time:"06:00",end_time:"14:00"}];
 const eligible=build({profile:{ccnl:"HV17",section:"vigilanza_armata"}},{role:"gpg"},isWorkEntry);
 assert.equal(eligible(shifts).get("a"),0.75,"8 ore devono produrre 45 minuti candidati oltre 7h15");
 const split=eligible([{id:"a",date:"2026-12-02",type:"turno",start_time:"06:00",end_time:"14:00"},{id:"b",date:"2026-12-02",type:"turno",start_time:"14:00",end_time:"18:00"}]);
 assert.equal(split.get("a"),0.75);
 assert.equal(split.get("b"),4);
 const otherProfile=build({profile:{ccnl:"HV17",section:"servizi_sicurezza"}},{role:"gpg"},isWorkEntry);
 assert.equal(otherProfile(shifts).get("a"),0,"non estendere la soglia GPG alle altre sezioni");
 const importedProfile=build({profile:{section:"VIGILANZA PRIVATA",role:"GUARDIA PART. GIUR."}},{payrollItemsMeta:{cnel:"HV17"}},isWorkEntry);
 assert.equal(importedProfile(shifts).get("a"),0.75,"riconoscere il profilo HV17/GPG già letto dal cedolino archiviato");
 const overlap=eligible([{id:"a",date:"2026-12-03",type:"turno",start_time:"06:00",end_time:"14:00"},{id:"b",date:"2026-12-03",type:"turno",start_time:"12:00",end_time:"18:00"}]);
 assert.equal(overlap.get("a"),0);
 assert.equal(overlap.get("b"),0,"le sovrapposizioni non devono generare candidati");
 const incomplete=eligible([{id:"a",date:"2026-12-04",type:"turno",start_time:"06:00",end_time:"14:00"},{id:"b",date:"2026-12-04",type:"turno",hours:4}]);
 assert.equal(incomplete.get("a"),0,"un orario mancante nella giornata rende il totale non verificabile");
});

test("lo straordinario candidato non viene sommato automaticamente alla retribuzione stimata",()=>{
 assert.ok(html.includes("candidateOvertime"));
 assert.ok(html.includes("const extraGross=dayCalc.al+dayCalc.restComp"));
 assert.ok(html.includes("straordinario candidato escluso"));
});


test("il saldo ferie archiviato viene verificato sul PDF originale per entrambe le unità", () => {
  assert.ok(!html.includes('if(leave.ferie?.unit!=="giorni")'), "an old extraction incorrectly labelled as days must not bypass PDF rereading");
  assert.match(html, /if\(hasParsedLeave&&\(!leave\|\|parsedUnit==="giorni"\|\|parsedUnit==="ore"\)\)leave=parsedLeave/);
  assert.match(html, /const parsedUnit=String\(parsedLeave\?\.ferie\?\.unit\|\|""\)\.toLowerCase\(\)/);
});


test("il netto del cedolino conserva sfondo primario e testo ad alto contrasto dopo la normalizzazione", () => {
  const normalizer = html.lastIndexOf('main[id^="pg_"] .kpi:nth-child(n),');
  const netOverride = html.lastIndexOf('main[id="pg_paga"] #payrollStatement .kpi.net,');
  assert.ok(normalizer >= 0, "normalizzazione globale KPI non trovata");
  assert.ok(netOverride > normalizer, "eccezione del netto deve prevalere sulla normalizzazione globale");
  const override = html.slice(netOverride, html.indexOf("</style>", netOverride));
  assert.match(override, /\.kpi\.net:nth-child\(n\)\s*\{[\s\S]*?background:\s*var\(--pr\)!important/);
  assert.match(override, /color:\s*var\(--pr-tx\)!important/);
  assert.match(override, /\.kpi\.net :is\(h1,h2,h3,h4,strong,b,small\)\{color:inherit!important\}/);
});


test("il congedo familiare generico appare in calendario, Busta paga e Consulente senza trattamento presunto", () => {
  assert.ok(html.includes('congedo_familiare_da_verificare:["Congedo familiare · trattamento da verificare","tg"]'));
  assert.ok(html.includes('congedo_familiare_da_verificare:"Congedo familiare · trattamento da verificare"'));
  assert.ok(html.includes('"family_serious_leave_unspecified"'));
  assert.ok(html.includes('(item.category==="union_leave_unspecified"||item.category==="family_serious_leave_unspecified")?"Trattamento economico da verificare"'));
});

test("i pannelli espandibili della Busta paga mostrano apertura e focus in stile Material 3",()=>{
 assert.ok(html.includes("/* Material 3 Expressive — stati chiari per i pannelli espandibili della Busta paga. */"));
 assert.ok(html.includes('main[id="pg_paga"] .payroll-quick-tiles>details[open]'));
 assert.ok(html.includes("border-color:color-mix(in srgb,var(--pr) 42%,var(--app-card-border,var(--bd)))"));
 assert.ok(html.includes('main[id="pg_paga"] .payroll-quick-tiles>details>summary:focus-visible'));
 assert.ok(html.includes('main[id="pg_paga"] #legacyPayrollTools .foldbody>details>summary:focus-visible'));
 assert.ok(html.includes("@media(prefers-reduced-motion:reduce){\n main[id=\"pg_paga\"] .payroll-quick-tiles>details{transition:none}"));
});

test("Documenti usa schede Material 3 coerenti, accessibili e leggibili nei temi chiaro e scuro",()=>{
 assert.ok(html.includes("/* Material 3 Expressive — uniforma le schede della sezione Documenti in chiaro e scuro. */"));
 assert.ok(html.includes("#pg_skill .document-dashboard-tile,\n#pg_skill .document-category-tile{"));
 assert.ok(html.includes("background:color-mix(in srgb,var(--soft) 28%,var(--card))!important"));
 assert.ok(html.includes("color:var(--tx)!important"));
 assert.ok(html.includes("#pg_skill .document-dashboard-tile:focus-visible"));
 assert.ok(html.includes("@media(prefers-reduced-motion:reduce){\n #pg_skill .document-dashboard-tile,"));
});


test("il saldo ferie viene riletto dal PDF originale anche se l'estrazione archiviata non contiene leave", () => {
  const start = html.indexOf("async function refreshArchivedLeavePayslip");
  const end = html.indexOf("let payrollRequestsModule", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const source = html.slice(start, end);
  assert.match(source, /if\(!leaveResult\)\s*\{/);
  assert.match(source, /const original=await archive\.get\(doc\.id\)/);
  assert.match(source, /reader\.readLocalDocument\(original\.blob,"p"\)/);
  assert.match(source, /if\(hasParsedLeave&&\(!leave\|\|parsedUnit==="giorni"\|\|parsedUnit==="ore"\)\)leave=parsedLeave/);
  assert.doesNotMatch(source, /if\(!leaveResult&&payload\.leave&&typeof payload\.leave==="object"\)/);
});


test("la navigazione del cedolino raggiunge il mese corrente anche se S.month è rimasto al mese precedente", () => {
  const start = html.indexOf("function renderArchivedPayslipDisplay");
  const end = html.indexOf('let archivedLeavePayslipForDisplay', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  assert.match(source, /const currentMonth=today\(\)\.slice\(0,7\)/);
  assert.match(source, /String\(S\.month\|\|""\),currentMonth/);
  assert.match(source, /month>=\(\[String\(S\.month\|\|""\),today\(\)\.slice\(0,7\)\]/);
  assert.match(source, /target>latestMonth/);
});

test("il cedolino resta centrato e non taglia intestazione e mese sui telefoni", () => {
  assert.match(html, /main\[id="pg_paga"\] #payrollStatement,main\[id="pg_paga"\] \.payslip-stage,main\[id="pg_paga"\] \.payslip-paper\{width:100%;max-width:100%;min-width:0/);
  assert.match(html, /@media\(max-width:560px\)\{main\[id="pg_paga"\] \.payslip-header\{display:flex;flex-direction:column/);
  assert.match(html, /main\[id="pg_paga"\] \.payslip-month-nav\{display:flex;flex-wrap:wrap/);
});
