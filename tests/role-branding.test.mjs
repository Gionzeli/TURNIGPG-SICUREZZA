import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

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

test("applyRole aggiorna anche i loghi grandi di accesso e onboarding", () => {
  assert.ok(html.includes('document.querySelectorAll("svg.lgbig use").forEach(use=>use.setAttribute("href",identity.bigSymbol))'));
});

test("versione visualizzata e registrazione service worker sono allineate", () => {
  assert.ok(html.includes('const APP_VER="3.675"'));
  assert.ok(html.includes('sw.js?v=turnigpg-tg-v3.674'));
});


test("il riepilogo Consulente non mostra differenze di zero minuti", () => {
  assert.ok(html.includes('delta!==0?" ("+(delta>0?"+":"−")+hoursLabel(Math.abs(delta))+")":""'));
});

test("il calendario circolare usa numeri grandi, indicatori colorati e mantiene l’interazione", () => {
  assert.ok(html.includes("border-radius:50%"));
  assert.ok(html.includes(".cd:active"));
  assert.ok(html.includes(".cd:focus-visible"));
  assert.ok(html.includes(".cd-code"));
  assert.ok(html.includes(".cd-codes"));
  assert.ok(html.includes("aspect-ratio:1"));
  assert.ok(html.includes("font-size:16px;font-weight:700"));
  assert.ok(html.includes("width:7px;height:7px"));
  assert.ok(html.includes('$("cal").onclick=e=>{const b=e.target.closest("[data-cd]");if(!b)return;showCalendarDay(b.dataset.cd)}'));
  assert.ok(html.includes('shiftPeriod(item)'));
  for (const label of ['Mattina','Pomeriggio','Notte','Riposo compensativo','Riposo lavorato','Ferie','Permessi']) assert.ok(html.includes(label), `legenda calendario mancante: ${label}`);
  assert.ok(html.includes('aria-label="${d}: ${title}"'));
  assert.ok(html.includes('data-cd="${iso}"'));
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
  assert.ok(html.includes('sicurezza:{label:"Turni Sicurezza",manifest:"manifest-sicurezza.webmanifest?v=3.674"'));
  assert.ok(html.includes('portierato:{label:"Turni Portierato",manifest:"manifest-portierato.webmanifest?v=3.674"'));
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


test("la Busta paga mostra sempre il riepilogo ore fuori dalla simulazione richiudibile", () => {
  const visible = html.indexOf('class="payslip-visible-facts"');
  assert.notEqual(visible, -1, "riepilogo ore sempre visibile mancante");
  assert.ok(html.includes('docSection+attendanceLeave+simulation+reconcile+'));
  assert.ok(html.includes('<details class="payslip-simulation"'));
  assert.ok(!html.includes('payslip-visible-facts') || !html.slice(html.indexOf('const simulation='), html.indexOf('const reconcile=')).includes('payslip-visible-facts'),
    "il riepilogo ore non deve essere inserito nel contenuto richiudibile");
  assert.ok(html.includes('Ore totali lavorate'));
  assert.ok(html.includes('Straordinario classificato'));
  assert.ok(html.includes('Riposi lavorati'));
  assert.ok(html.includes('Buoni pasto'));
});


test("la Busta paga non nasconde le voci del cedolino archiviato se cambia il mese selezionato", () => {
  assert.ok(html.includes("const items=storedItems;"));
  assert.ok(html.includes("const taxes=storedTaxes;"));
  assert.ok(html.includes("Cedolino archiviato: competenza"));
});


test("il risultato del Consulente mostra subito progressivo, importi del cedolino e saldi ferie", () => {
  assert.ok(html.includes("out.innerHTML=simpleResult+progressiveHtml+technicalDetailsHtml.replace"));
  assert.ok(html.includes("Ferie residue"));
  assert.ok(html.includes("Permessi residui"));
  assert.ok(html.includes("Dettagli completi · numeri, documenti e calcoli"));
  assert.ok(html.includes("const technicalDetailsHtml="));
  assert.ok(html.includes("numericAuditHtml+sourceCoverageHtml"));
  assert.ok(html.includes("shiftAttendanceReconciliationHTML()+knownAccrualHtml+paidSummary+leaveProgressHtml"));
  assert.ok(html.includes("Valore convenzionale delle quote retribuibili"));
});

test("il calendario rende visibili le sigle e mantiene la griglia interattiva", () => {
  assert.ok(html.includes(".cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))"));
  assert.ok(html.includes(".cd{position:relative;box-sizing:border-box;width:min(100%,48px);height:48px"));
  assert.ok(html.includes("border-radius:50%"));
  assert.ok(html.includes(".cd.has-entry"));
  assert.ok(html.includes(".cd-code"));
  assert.ok(html.includes(".cal-legend"));
  assert.ok(html.includes("width:7px;height:7px"));
  assert.ok(html.includes("font-size:16px;font-weight:700"));
  assert.ok(html.includes('function calHTML(){'));
  assert.ok(html.includes('"LUN","MAR","MER","GIO","VEN","SAB","DOM"'));
  assert.ok(html.includes("counts.set(key,(counts.get(key)||0)+1)"));
  assert.ok(html.includes('styles[type]||["?", "#EDF0F2","#4D5963"]'));
  assert.ok(html.includes('data-cd="${iso}"'));
});


test("il controllo incrociato turni/statino viene mostrato nel risultato del Consulente", () => {
  assert.ok(html.includes("shiftAttendanceReconciliationHTML()+knownAccrualHtml+paidSummary+leaveProgressHtml"));
  assert.ok(html.includes("Apri il confronto delle singole giornate"));
  assert.ok(html.includes("Totale turni nell’app"));
  assert.ok(html.includes("Totale ore nello statino"));
});
