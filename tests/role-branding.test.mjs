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
  assert.ok(html.includes('const APP_VER="3.668"'));
  assert.ok(html.includes('sw.js?v=turnigpg-tg-v3.668'));
});


test("il riepilogo Consulente non mostra differenze di zero minuti", () => {
  assert.ok(html.includes('delta!==0?" ("+(delta>0?"+":"−")+hoursLabel(Math.abs(delta))+")":""'));
});

test("il calendario gestisce tipologie turno legacy non riconosciute", () => {
  assert.ok(html.includes('workCount?Array(Math.min(2,workCount)).fill("🕘").join(" ")'));
  assert.ok(html.includes('(CI[L[0].type]||CI.turno)[1]'));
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
  assert.ok(html.includes('sicurezza:{label:"Turni Sicurezza",manifest:"manifest-sicurezza.webmanifest?v=3.668"'));
  assert.ok(html.includes('portierato:{label:"Turni Portierato",manifest:"manifest-portierato.webmanifest?v=3.668"'));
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
  assert.ok(html.includes("out.innerHTML=simpleResult+shiftAttendanceReconciliationHTML()+progressiveHtml+knownAccrualHtml+paidSummary+leaveProgressHtml"));
  assert.ok(html.includes("Ferie residue"));
  assert.ok(html.includes("Permessi residui"));
  assert.ok(html.includes("Dettagli completi · numeri, documenti e calcoli"));
  assert.ok(html.includes("const technicalDetailsHtml="));
  assert.ok(html.includes("numericAuditHtml+sourceCoverageHtml"));
});

test("i riquadri del calendario sono più alti e le icone possono andare a capo", () => {
  assert.ok(html.includes(".cd{box-sizing:border-box;aspect-ratio:auto;width:100%;height:auto;min-height:78px;max-height:none"));
  assert.ok(html.includes(".cd .cc{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:3px;min-height:22px;height:auto;width:100%;max-width:100%;overflow:visible;white-space:normal;line-height:20px;font-size:17px;letter-spacing:0}"));
  assert.ok(html.includes('rest=L.find(s=>["riposo","riposo_compensativo","smonto","ferie","permesso","malattia"].includes(s.type))'));
  assert.ok(html.includes(".cal{grid-template-columns:repeat(7,minmax(0,1fr));align-items:stretch;grid-auto-rows:minmax(78px,auto);gap:5px}"));
});


test("il controllo incrociato turni/statino viene mostrato nel risultato del Consulente", () => {
  assert.ok(html.includes("out.innerHTML=simpleResult+shiftAttendanceReconciliationHTML()+progressiveHtml"));
  assert.ok(html.includes("Apri il confronto delle singole giornate"));
  assert.ok(html.includes("Totale turni nell’app"));
  assert.ok(html.includes("Totale ore nello statino"));
});
