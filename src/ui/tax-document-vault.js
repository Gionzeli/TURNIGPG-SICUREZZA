import { TAX_DOCUMENT_TYPES } from "../core/tax/tax-document.mjs";
import { deleteTaxDocument, getTaxDocumentFile, listTaxDocuments, saveTaxDocument } from "../core/tax/tax-document-storage.mjs";
import { readTaxDocument } from "../core/tax/tax-document-reader.mjs";
import { listTaxDocumentReads, saveTaxDocumentRead, updateTaxDocumentField } from "../core/tax/tax-document-review-storage.mjs";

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
    #${ROOT_ID} .tax-doc-review{display:grid;gap:9px;padding:10px;border-radius:12px;background:var(--bg)}
    #${ROOT_ID} .tax-doc-field{display:grid;gap:6px;padding:9px;border:1px solid var(--bd);border-radius:10px}
    #${ROOT_ID} .tax-doc-field label{font-size:12px}
    #${ROOT_ID} .tax-doc-proposed{display:grid;gap:3px;margin:0;padding:10px;border-radius:9px;background:var(--card);overflow-wrap:anywhere}
    #${ROOT_ID} .tax-doc-proposed span{font-size:12px;color:var(--mu)}
    #${ROOT_ID} .tax-doc-proposed strong{font-size:1.08rem;color:var(--tx)}
    #${ROOT_ID} .tax-doc-field input,#${ROOT_ID} .tax-doc-field select{min-height:40px}
    #${ROOT_ID} .tax-doc-evidence{font-size:12px;color:var(--mu);margin:0;overflow-wrap:anywhere}
    #${ROOT_ID} .tax-doc-review pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;font-size:12px}
    #${ROOT_ID} .tax-doc-warning{padding:9px;border-radius:10px;background:var(--warn);color:var(--warn-tx);font-size:12px}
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
      <span class="tax-assistant-kicker">FASE C · LETTURA LOCALE</span>
      <h2 id="taxDocumentVaultTitle">Documenti del fascicolo</h2>
      <p class="hint">I PDF e le immagini vengono letti su richiesta direttamente nel browser. Il file originale non viene caricato. Per l’OCR, il motore e il modello italiano possono essere scaricati dal CDN; il contenuto del documento resta sul dispositivo.</p>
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
      <p class="tax-doc-status" data-tax-doc-status aria-live="polite">Lettura su richiesta · limite 25 MB · massimo 40 pagine per lettura.</p>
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
function renderReview(panel, read) {
  panel.replaceChildren();
  panel.hidden = false;
  const heading=document.createElement("strong");
  heading.textContent="Anteprima della lettura · "+read.method+" · "+read.readPages+"/"+read.pageCount+" pagine";
  panel.append(heading);
  const counts=read.fields.reduce((acc,field)=>{acc[field.status]=(acc[field.status]||0)+1;return acc;},{});
  const summary=document.createElement("p");summary.className="tax-doc-status";
  summary.textContent=(counts.pending||0)+" da verificare · "+(counts.confirmed||0)+" confermati · "+(counts.corrected||0)+" corretti · "+(counts.ignored||0)+" ignorati";
  panel.append(summary);
  for(const warning of read.warnings||[]){const p=document.createElement("p");p.className="tax-doc-warning";p.textContent=warning;panel.append(p);}
  if(!read.fields.length){const p=document.createElement("p");p.textContent="Nessun dato strutturato riconosciuto. Puoi consultare il testo estratto e verificare manualmente l’originale.";panel.append(p);}
  const hiddenId=document.createElement("input");hiddenId.type="hidden";hiddenId.dataset.taxReadId=read.id;hiddenId.value=read.id;panel.append(hiddenId);
  for(const field of read.fields){
    const row=document.createElement("div");row.className="tax-doc-field";
    const label=document.createElement("strong");label.textContent=field.label+" · pagina "+field.page;
    const proposed=document.createElement("p");proposed.className="tax-doc-proposed";
    const proposedLabel=document.createElement("span");proposedLabel.textContent="Valore proposto dal documento";
    const proposedValue=document.createElement("strong");
    const isMonetary=!["tax_code","tax_year"].includes(field.type);
    proposedValue.textContent=(field.value||"Dato non riconosciuto")+(isMonetary&&field.value?" €":"");
    proposed.append(proposedLabel,proposedValue);
    const inputLabel=document.createElement("label");inputLabel.textContent="Valore da confermare o correggere";
    const input=document.createElement("input");input.type="text";input.maxLength=300;input.value=field.confirmedValue??field.value;input.dataset.taxFieldValue=field.id;inputLabel.append(input);
    const selectLabel=document.createElement("label");selectLabel.textContent="Esito della verifica";
    const select=document.createElement("select");select.dataset.taxFieldStatus=field.id;
    for(const [value,text] of [["pending","Da verificare"],["confirmed","Confermato"],["corrected","Corretto manualmente"],["ignored","Ignorato"]]){const option=document.createElement("option");option.value=value;option.textContent=text;select.append(option);}
    select.value=field.status||"pending";selectLabel.append(select);
    const evidence=document.createElement("p");evidence.className="tax-doc-evidence";evidence.textContent="Evidenza: "+field.evidence+" · fonte: "+(field.method||"lettura locale")+(field.method==="OCR locale"?" · confidenza OCR indicativa "+field.confidence+"%":" · testo estratto, senza punteggio OCR");
    row.append(label,proposed,inputLabel,selectLabel,evidence);panel.append(row);
  }
  const details=document.createElement("details");const summaryText=document.createElement("summary");summaryText.textContent="Mostra tutto il testo letto";
  const pre=document.createElement("pre");pre.textContent=read.text||"Nessun testo estratto.";details.append(summaryText,pre);panel.append(details);
}
async function renderList(root, caseId, incomeMap) {
  const host = root.querySelector("[data-tax-doc-list]");
  host.replaceChildren();
  const docs = await listTaxDocuments(caseId);
  const reads = await listTaxDocumentReads(caseId);
  const latestReads = new Map();
  for(const read of reads) if(!latestReads.has(read.documentId)) latestReads.set(read.documentId,read);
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
    const latest=latestReads.get(doc.id);
    const pending=latest?.fields?.filter(field=>field.status==="pending").length||0;
    const reviewed=latest?.fields?.filter(field=>field.status==="confirmed"||field.status==="corrected").length||0;
    state.textContent = stateLabel + (latest ? " · letto: "+pending+" da verificare, "+reviewed+" confermati/corretti" : " · non letto") + " · " + (doc.size / 1024 / 1024).toFixed(2) + " MB";
    const actions = document.createElement("div"); actions.className = "tax-doc-actions";
    const readButton = document.createElement("button"); readButton.type="button"; readButton.dataset.taxDocRead=doc.id; readButton.dataset.taxDocType=doc.documentType; readButton.textContent=latest?"Rileggi documento":"Leggi in locale";
    const download = document.createElement("button"); download.type = "button"; download.dataset.taxDocDownload = doc.id; download.textContent = "Scarica copia";
    const remove = document.createElement("button"); remove.type = "button"; remove.dataset.taxDocDelete = doc.id; remove.textContent = "Elimina";
    actions.append(readButton,download,remove);
    const review=document.createElement("div");review.className="tax-doc-review";review.dataset.taxDocReview=doc.id;review.hidden=true;
    item.append(title,meta,state,actions,review);host.append(item);
    if(latest) renderReview(review,latest);
  }
}
export async function mountTaxDocumentVault({ after, getCase, getIncomeMap, reader = readTaxDocument }) {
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
      const readButton=event.target.closest("[data-tax-doc-read]");
      const download = event.target.closest("[data-tax-doc-download]");
      const remove = event.target.closest("[data-tax-doc-delete]");
      const taxCase = getCase();
      if (!taxCase) return;
      if(readButton){
        const id=readButton.dataset.taxDocRead;
        readButton.disabled=true;
        try{
          setStatus(root,"Lettura in corso sul dispositivo…");
          const source=await getTaxDocumentFile(taxCase.id,id);
          const result=await reader(source.file,root.querySelector("[data-tax-doc-status]"),{documentType:readButton.dataset.taxDocType});
          await saveTaxDocumentRead({caseId:taxCase.id,documentId:id,result});
          await renderList(root,taxCase.id,getIncomeMap());
          setStatus(root,"Lettura salvata localmente. Controlla ogni proposta: nessun valore è stato confermato automaticamente.");
        }catch(error){setStatus(root,error.message||"Lettura locale non riuscita.");}
        finally{readButton.disabled=false;}
      } else if (download) {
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
    root.querySelector("[data-tax-doc-list]").addEventListener("change",async event=>{
      const select=event.target.closest("[data-tax-field-status]");
      const input=event.target.closest("[data-tax-field-value]");
      const fieldId=select?.dataset.taxFieldStatus||input?.dataset.taxFieldValue;
      if(!fieldId)return;
      const row=event.target.closest(".tax-doc-field");
      const panel=event.target.closest("[data-tax-doc-review]");
      const taxCase=getCase();
      const readId=panel?.querySelector("[data-tax-read-id]")?.value;
      const currentRead=(await listTaxDocumentReads(taxCase?.id)).find(item=>item.id===readId);
      if(!currentRead)return;
      const field=currentRead.fields.find(item=>item.id===fieldId);
      const status=select?.value||field.status||"pending";
      // Non salvare a ogni battuta mentre il campo è ancora pending: il valore digitato serve quando si seleziona "Corretto manualmente".
      if(input && !select && status!=="corrected")return;
      const value=row.querySelector("[data-tax-field-value]").value;
      try{
        await updateTaxDocumentField({caseId:taxCase.id,readId:currentRead.id,fieldId,status,value});
        const fresh=(await listTaxDocumentReads(taxCase.id)).find(item=>item.id===currentRead.id);
        renderReview(panel,fresh);
        setStatus(root,"Verifica salvata nel fascicolo locale. I dati non modificano la mappa reddituale.");
        const state=panel.closest(".tax-doc-item")?.querySelector(".tax-doc-item p:nth-of-type(2)");
        if(state){const pending=fresh.fields.filter(f=>f.status==="pending").length;const reviewed=fresh.fields.filter(f=>f.status==="confirmed"||f.status==="corrected").length;state.textContent="Lettura: "+pending+" da verificare, "+reviewed+" confermati/corretti";}
      }catch(error){setStatus(root,error.message||"Salvataggio verifica non riuscito.");}
    });
  }
  const taxCase = getCase();
  root.hidden = !taxCase;
  if (!taxCase) { activeCaseId = null; return; }
  if (activeCaseId !== taxCase.id) activeCaseId = taxCase.id;
  sourceOptions(root,getIncomeMap());
  await renderList(root,taxCase.id,getIncomeMap());
}
