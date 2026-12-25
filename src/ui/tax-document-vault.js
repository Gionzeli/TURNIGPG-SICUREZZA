import { TAX_DOCUMENT_TYPES } from "../core/tax/tax-document.mjs";
import { deleteTaxDocument, getTaxDocumentFile, listTaxDocuments, saveTaxDocument } from "../core/tax/tax-document-storage.mjs";

const ROOT_ID = "taxDocumentVault";
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[char]));
let mountedRoot = null;
let activeCaseId = null;

function addStyles() {
  if (document.getElementById("taxDocumentVaultStyles")) return;
  const style = document.createElement("style");
  style.id = "taxDocumentVaultStyles";
  style.textContent = `
    #${ROOT_ID}{display:grid;gap:12px;margin-top:14px}
    #${ROOT_ID} h2{margin:0;font-size:1.15rem}
    #${ROOT_ID} .tax-doc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:9px}
    #${ROOT_ID} label{display:grid;gap:4px;margin:0;font-size:12px;color:var(--mu)}
    #${ROOT_ID} input,#${ROOT_ID} select{width:100%;min-height:44px;border:1px solid var(--bd);border-radius:10px;padding:8px 10px;background:var(--card);color:var(--tx);font:inherit}
    #${ROOT_ID} .tax-doc-form{display:grid;gap:10px;padding:12px;border-radius:14px;background:var(--bg)}
    #${ROOT_ID} .tax-doc-actions{display:flex;gap:8px;flex-wrap:wrap}
    #${ROOT_ID} .tax-doc-actions button{min-height:42px;padding:9px 14px}
    #${ROOT_ID} .tax-doc-list{display:grid;gap:8px}
    #${ROOT_ID} .tax-doc-item{display:grid;gap:7px;padding:12px;border:1px solid var(--bd);border-radius:13px;min-width:0}
    #${ROOT_ID} .tax-doc-item p{margin:0;color:var(--mu);font-size:12px;overflow-wrap:anywhere}
    #${ROOT_ID} .tax-doc-item strong{overflow-wrap:anywhere}
    #${ROOT_ID} .tax-doc-status{margin:0;font-size:12px;color:var(--mu)}
    #${ROOT_ID} .tax-doc-empty{padding:12px;border-radius:12px;background:var(--bg);font-size:13px;color:var(--mu)}
  `;
  document.head.append(style);
}
function getSources(map) {
  const result = [];
  for (const [categoryId, category] of Object.entries(map?.categories || {})) {
    for (const source of category.sources || []) result.push({ id: source.id, label: source.label, categoryId });
  }
  return result;
}
function buildMarkup() {
  const types = TAX_DOCUMENT_TYPES.map(item => `<option value="${item.id}">${esc(item.label)}</option>`).join("");
  return `
    <section id="${ROOT_ID}" class="card" aria-labelledby="taxDocumentVaultTitle" hidden>
      <span class="tax-assistant-kicker">FASE B · DOCUMENTI LOCALI</span>
      <h2 id="taxDocumentVaultTitle">Documenti del fascicolo</h2>
      <p class="hint">Aggiungi PDF o immagini dal dispositivo. I file originali restano in questo fascicolo e non vengono inviati o letti automaticamente.</p>
      <form class="tax-doc-form" data-tax-doc-form>
        <label>Documento da aggiungere
          <input type="file" name="file" accept="${ACCEPT}" required>
        </label>
        <div class="tax-doc-grid">
          <label>Tipo di documento
            <select name="documentType" required><option value="">Scegli il tipo</option>${types}</select>
          </label>
          <label>Data del documento (se nota)
            <input type="date" name="documentDate">
          </label>
          <label>Chi lo ha rilasciato (facoltativo)
            <input name="issuer" maxlength="140" placeholder="Ente, datore, banca…">
          </label>
          <label>Collega a una fonte di reddito (facoltativo)
            <select name="linkedIncomeSourceId"><option value="">Non collegato</option></select>
          </label>
          <label>Versione che questo documento sostituisce (facoltativo)
            <select name="supersedesDocumentId"><option value="">Non è una rettifica</option></select>
          </label>
        </div>
        <div class="tax-doc-actions"><button type="submit" class="pri">Archivia documento</button><button type="reset">Annulla selezione</button></div>
      </form>
      <p class="tax-doc-status" data-tax-doc-status aria-live="polite">Nessun file viene caricato su server. Limite per file: 25 MB.</p>
      <div class="tax-doc-list" data-tax-doc-list></div>
    </section>`;
}
function sourceOptions(root, map) {
  const select = root.querySelector('[name="linkedIncomeSourceId"]');
  const current = select.value;
  select.replaceChildren(new Option("Non collegato", ""));
  for (const source of getSources(map)) select.add(new Option(source.label, source.id));
  if ([...select.options].some(option => option.value === current)) select.value = current;
}
function revisionOptions(root, docs) {
  const select = root.querySelector('[name="supersedesDocumentId"]');
  const current = select.value;
  select.replaceChildren(new Option("Non è una rettifica", ""));
  for (const doc of docs) select.add(new Option(doc.originalFileName + " · " + doc.taxYear, doc.id));
  if ([...select.options].some(option => option.value === current)) select.value = current;
}
function setStatus(root, message) {
  root.querySelector("[data-tax-doc-status]").textContent = message;
}
async function renderList(root, caseId, incomeMap) {
  const host = root.querySelector("[data-tax-doc-list]");
  host.replaceChildren();
  const docs = await listTaxDocuments(caseId);
  revisionOptions(root, docs);
  if (!docs.length) {
    const empty = document.createElement("p"); empty.className = "tax-doc-empty";
    empty.textContent = "Non hai ancora archiviato documenti in questa annualità.";
    host.append(empty); return;
  }
  const typeLabels = new Map(TAX_DOCUMENT_TYPES.map(item => [item.id,item.label]));
  const sourceLabels = new Map(getSources(incomeMap).map(source => [source.id,source.label]));
  const supersededIds = new Set(docs.map(doc => doc.supersedesDocumentId).filter(Boolean));
  for (const doc of docs) {
    const item = document.createElement("article"); item.className = "tax-doc-item";
    const title = document.createElement("strong"); title.textContent = doc.originalFileName;
    const meta = document.createElement("p");
    const date = doc.documentDate ? " · data " + doc.documentDate : "";
    const issuer = doc.issuer ? " · " + doc.issuer : "";
    const source = doc.linkedIncomeSourceId ? " · fonte: " + (sourceLabels.get(doc.linkedIncomeSourceId) || "fonte non più presente nella mappa") : "";
    meta.textContent = (typeLabels.get(doc.documentType) || "Documento") + " · redditi " + doc.taxYear + date + issuer + source;
    const state = document.createElement("p");
    const stateLabel = doc.status === "versione_sostitutiva" ? "Versione sostitutiva archiviata" : supersededIds.has(doc.id) ? "Versione precedente conservata" : "Originale archiviato";
    state.textContent = stateLabel + " · non letto · " + (doc.size / 1024 / 1024).toFixed(2) + " MB";
    const actions = document.createElement("div"); actions.className = "tax-doc-actions";
    const download = document.createElement("button"); download.type = "button"; download.dataset.taxDocDownload = doc.id; download.textContent = "Scarica copia";
    const remove = document.createElement("button"); remove.type = "button"; remove.dataset.taxDocDelete = doc.id; remove.textContent = "Elimina";
    actions.append(download,remove); item.append(title,meta,state,actions); host.append(item);
  }
}
export async function mountTaxDocumentVault({ after, getCase, getIncomeMap }) {
  if (!after || !after.parentNode) return;
  addStyles();
  if (!document.getElementById(ROOT_ID)) after.insertAdjacentHTML("afterend", buildMarkup());
  const root = document.getElementById(ROOT_ID);
  if (mountedRoot !== root) {
    mountedRoot = root;
    root.querySelector("[data-tax-doc-form]").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const taxCase = getCase();
      const file = form.elements.file.files?.[0];
      if (!taxCase || !file) { setStatus(root,"Apri un fascicolo e seleziona un file."); return; }
      const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
      setStatus(root,"Verifica locale del file in corso…");
      try {
        const result = await saveTaxDocument({
          caseId: taxCase.id, file,
          metadata: {
            taxYear: taxCase.taxYear,
            documentType: form.elements.documentType.value,
            documentDate: form.elements.documentDate.value,
            issuer: form.elements.issuer.value,
            linkedIncomeSourceId: form.elements.linkedIncomeSourceId.value,
            supersedesDocumentId: form.elements.supersedesDocumentId.value
          }
        });
        if (result.duplicate) {
          setStatus(root,"Questo file è già presente nel fascicolo come «" + result.duplicate.originalFileName + "». Non è stata creata una seconda copia.");
        } else {
          setStatus(root,"Documento archiviato sul dispositivo. L’originale è conservato; nessun dato è stato estratto o confermato.");
          form.reset();
        }
        await renderList(root,taxCase.id,getIncomeMap());
        sourceOptions(root,getIncomeMap());
      } catch (error) { setStatus(root,error.message || "Archiviazione non riuscita."); }
      finally { submit.disabled = false; }
    });
    root.querySelector("[data-tax-doc-list]").addEventListener("click", async event => {
      const download = event.target.closest("[data-tax-doc-download]");
      const remove = event.target.closest("[data-tax-doc-delete]");
      const taxCase = getCase();
      if (!taxCase) return;
      if (download) {
        try {
          const result = await getTaxDocumentFile(taxCase.id,download.dataset.taxDocDownload);
          const url = URL.createObjectURL(result.file);
          const anchor = document.createElement("a");
          anchor.href = url; anchor.download = result.document.originalFileName;
          document.body.append(anchor); anchor.click(); anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          setStatus(root,"Copia del documento preparata dal solo archivio locale.");
        } catch (error) { setStatus(root,error.message); }
      } else if (remove) {
        const doc = remove.dataset.taxDocDelete;
        if (!window.confirm("Eliminare questo documento dall’archivio fiscale locale? L’operazione non può essere annullata.")) return;
        try {
          await deleteTaxDocument(taxCase.id,doc);
          await renderList(root,taxCase.id,getIncomeMap());
          setStatus(root,"Documento eliminato dall’archivio locale.");
        } catch (error) { setStatus(root,error.message); }
      }
    });
  }
  const taxCase = getCase();
  root.hidden = !taxCase;
  if (!taxCase) { activeCaseId = null; return; }
  if (activeCaseId !== taxCase.id) activeCaseId = taxCase.id;
  sourceOptions(root,getIncomeMap());
  await renderList(root,taxCase.id,getIncomeMap());
}
