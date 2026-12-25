import {
  INCOME_CATEGORIES,
  createIncomeMap,
  setCategoryRelevance,
  addIncomeSource,
  removeIncomeSource
} from "../core/tax/income-map.mjs";
import { loadIncomeMap, saveIncomeMap } from "../core/tax/income-map-storage.mjs";
import { listTaxCases, getCurrentTaxCase, openTaxCase } from "../core/tax/tax-case-storage.mjs";
import { mountTaxDocumentVault } from "./tax-document-vault.js";
/* Assistente fiscale progressivo: accompagna alla precompilata senza autenticazione interna. */
(() => {
  const ROOT_ID = "taxAssistantCard";
  const PORTAL_URL = "https://infoprecompilata.agenziaentrate.gov.it/portale/accedi-precompilata";
  const STEPS = [
    {
      title: "Redditi",
      question: "Nella precompilata trovi tutti i redditi che hai ricevuto durante l'anno?",
      help: "Apri la sezione dei redditi e confrontala con i documenti che possiedi. Considera ogni fonte: lavoro, pensione, prestazioni, attività autonoma, affitti, investimenti o altre entrate. Se hai avuto più datori o più fonti, controllale tutte.",
      yes: "Bene. Verifica comunque che ogni Certificazione Unica e ogni altra fonte che ti riguarda sia presente e riferita all'anno corretto.",
      no: "Non modificare ancora nulla. Individua quale reddito manca e cerca il documento presso chi lo ha pagato o nel relativo portale ufficiale.",
      unsure: "Se non sai quali redditi dovrebbero esserci, parti dai documenti ricevuti durante l'anno e dalle Certificazioni Uniche. Puoi controllare anche Agenzia delle Entrate e INPS.",
      na: "Se ritieni di non avere altre fonti di reddito, confronta comunque la sezione con i documenti dell'anno prima di proseguire."
    },
    {
      title: "Familiari",
      question: "Hai verificato i dati dei familiari e le eventuali variazioni dell'anno?",
      help: "Controlla i dati proposti nella precompilata. Considera eventuali cambiamenti avvenuti durante l'anno e verifica che le informazioni siano corrette per il periodo interessato.",
      yes: "Bene. Se la situazione è cambiata durante l'anno, verifica che siano riportati correttamente i periodi e i dati richiesti.",
      no: "Apri la sezione dedicata ai familiari e confronta i dati con la tua situazione reale. Se trovi una differenza, annotala per correggerla sul portale ufficiale.",
      unsure: "Non dare per scontato che un familiare sia fiscalmente a carico. Controlla le condizioni e i dati richiesti nell'annualità della dichiarazione.",
      na: "Se non hai familiari da indicare o non ci sono variazioni, verifica che i dati presenti siano coerenti con la tua situazione."
    },
    {
      title: "Spese",
      question: "Hai controllato le spese indicate nella precompilata e quelle che potrebbero mancare?",
      help: "Controlla le spese sanitarie e le altre spese proposte. Pensa anche a scuola, assicurazioni, mutuo, affitto e altre spese documentate, se pertinenti. La presenza di una ricevuta non significa automaticamente che la spesa sia detraibile o deducibile.",
      yes: "Bene. Verifica intestatario, importo, anno e requisiti della singola spesa prima di confermarla.",
      no: "Raccogli ricevute e attestazioni dell'anno. Confrontale con quanto già presente e segna le voci mancanti da verificare sul portale.",
      unsure: "Parti dalle spese per cui hai ricevute o attestazioni. L'app non può stabilire la detraibilità senza verificare le regole ufficiali dell'anno.",
      na: "Se non hai altre spese da segnalare, controlla almeno che quelle già presenti siano corrette e riferite all'anno giusto."
    },
    {
      title: "Altri dati e pagamenti",
      question: "La tua situazione comprende altri elementi da controllare?",
      help: "Pensa, se pertinenti, a immobili e terreni, locazioni, redditi esteri o finanziari, crediti, ritenute, versamenti F24 e altri pagamenti. Non devi avere necessariamente queste situazioni: serve solo verificare quelle che ti riguardano.",
      yes: "Apri le sezioni corrispondenti e confronta i dati con documenti, attestazioni e pagamenti dell'anno.",
      no: "Se hai verificato che queste situazioni non ti riguardano, puoi proseguire. Se non sei sicuro, consulta i documenti e le sezioni pertinenti.",
      unsure: "Non selezionare o aggiungere dati a caso. Verifica prima se possiedi immobili, hai ricevuto redditi finanziari o esteri, oppure hai effettuato pagamenti fiscali.",
      na: "Se nessuna di queste situazioni ti riguarda, puoi proseguire dopo aver verificato i dati già presenti."
    },
    {
      title: "Controllo finale",
      question: "Hai confrontato il riepilogo della dichiarazione con i documenti e risolto gli avvisi?",
      help: "Rileggi il riepilogo, controlla eventuali differenze, dati mancanti, duplicati e avvisi. Se un punto non è chiaro, fermati e chiedi chiarimenti prima di confermare.",
      yes: "Hai completato questa guida. La verifica finale e l'eventuale invio restano sul portale ufficiale dell'Agenzia delle Entrate.",
      no: "Torna alle sezioni da completare e risolvi gli avvisi direttamente sul portale ufficiale.",
      unsure: "Non confermare finché non hai capito gli avvisi e le differenze. Per i casi dubbi puoi rivolgerti a un CAF o a un professionista abilitato.",
      na: "Se non ci sono avvisi e hai verificato i dati, puoi passare alle operazioni finali sul portale ufficiale."
    }
  ];
  const ANSWERS = [
    ["yes", "Sì, ho controllato"],
    ["no", "No, devo verificare"],
    ["unsure", "Non so, devo capire"],
    ["na", "Non mi riguarda"]
  ];
  let method = "";
  let stepIndex = 0;
  let completed = false;
  const answers = Object.create(null);
  const STORAGE_KEY = "turnigpg.taxAssistant.v1";
  let incomeMap = createIncomeMap();
  let activeTaxCase = null;
  function persistState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({method,stepIndex,completed,answers:{...answers}})); } catch (_) {}
  }
  function restoreState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!saved || typeof saved !== "object") return;
      method = ["SPID","CIE","CNS"].includes(saved.method) ? saved.method : "";
      stepIndex = Number.isInteger(saved.stepIndex) && saved.stepIndex >= 0 && saved.stepIndex < STEPS.length ? saved.stepIndex : 0;
      if (saved.answers && typeof saved.answers === "object") for (let i=0;i<STEPS.length;i++) if (ANSWERS.some(([key])=>key===saved.answers[i])) answers[i]=saved.answers[i];
      completed = saved.completed === true && stepIndex === STEPS.length - 1 && !!answers[stepIndex];
    } catch (_) {}
  }

  async function persistIncomeMap() {
    try {
      if (!activeTaxCase) throw new Error("Apri prima un fascicolo fiscale per un anno preciso.");
      await saveIncomeMap(incomeMap, activeTaxCase.id);
      const status = document.querySelector("[data-tax-income-status]");
      if (status) status.textContent = "Informazioni salvate nell’archivio fiscale locale di questo dispositivo.";
      return true;
    } catch (error) {
      const status = document.querySelector("[data-tax-income-status]");
      if (status) status.textContent = error.message + " Le modifiche correnti restano disponibili solo finché la pagina rimane aperta.";
      return false;
    }
  }
  function ensureStyles() {
    if (document.getElementById("taxAssistantStyles")) return;
    const style = document.createElement("style");
    style.id = "taxAssistantStyles";
    style.textContent = `
      #pg_consulente .tax-assistant-card{display:grid;gap:15px;margin-top:14px}
      #pg_consulente .tax-assistant-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
      #pg_consulente .tax-assistant-kicker{font-size:.7rem;font-weight:800;letter-spacing:.08em;color:var(--pr)}
      #pg_consulente .tax-assistant-head h2{margin:5px 0;font-size:1.25rem}
      #pg_consulente .tax-assistant-mark{display:grid;place-items:center;flex:0 0 42px;height:42px;border-radius:14px;background:var(--soft);color:var(--soft-tx);font-weight:900;font-size:22px}
      #pg_consulente .tax-assistant-access,#pg_consulente .tax-assistant-guide{display:grid;gap:10px}
      #pg_consulente .tax-assistant-access h3,#pg_consulente .tax-assistant-guide h3{margin:0}
      #pg_consulente .tax-assistant-methods,#pg_consulente .tax-assistant-answers{display:flex;gap:8px;flex-wrap:wrap}
      #pg_consulente .tax-assistant-methods button,#pg_consulente .tax-assistant-answers button{min-width:76px;border:1px solid var(--bd);border-radius:13px;background:var(--card);color:var(--tx);font-weight:750;padding:10px 14px;min-height:44px}
      #pg_consulente .tax-assistant-methods button[aria-pressed=true],#pg_consulente .tax-assistant-answers button[aria-pressed=true]{background:var(--soft);border-color:var(--pr);color:var(--soft-tx)}
      #pg_consulente .tax-assistant-selected{margin:0;font-size:13px;color:var(--mu)}
      #pg_consulente .tax-assistant-open{display:inline-flex;justify-content:center;align-items:center;min-height:48px;padding:12px 16px;border-radius:14px;background:var(--pr);color:var(--pr-tx);font-weight:800;text-decoration:none}
      #pg_consulente .tax-assistant-security,#pg_consulente .tax-assistant-foot,#pg_consulente .tax-assistant-guidance{margin:0;padding:11px 13px;border-radius:13px;background:var(--soft);color:var(--soft-tx);font-size:13px;line-height:1.5}
      #pg_consulente .tax-assistant-progress{height:7px;border-radius:99px;background:var(--bg);overflow:hidden}
      #pg_consulente .tax-assistant-progress span{display:block;height:100%;background:var(--pr);transition:width .2s}
      #pg_consulente .tax-assistant-nav{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
      #pg_consulente .tax-assistant-nav button{min-height:44px;padding:10px 16px}
      #pg_consulente .tax-assistant-nav .tax-assistant-next{background:var(--pr);color:var(--pr-tx)}
      #pg_consulente .tax-assistant-question{font-size:1.05rem;font-weight:750;margin:0}
      #pg_consulente .tax-assistant-help{margin:0;font-size:14px;line-height:1.5}
      #pg_consulente .tax-assistant-step-label{font-size:12px;color:var(--mu);font-weight:700}
      #pg_consulente .tax-assistant-review-summary{display:grid;gap:7px}
      #pg_consulente .tax-assistant-review-summary button{min-height:42px;text-align:left;padding:9px 12px;border:1px solid var(--bd);border-radius:11px;background:var(--card);color:var(--tx);font:inherit;font-size:13px;font-weight:700}
      #pg_consulente .tax-assistant-review-summary button[data-status="verified"]{border-color:#2e7d32;background:#e8f5e9;color:#1b5e20}
      #pg_consulente .tax-assistant-review-summary button[data-status="pending"]{border-color:#ed8f00;background:#fff4df;color:#754500}
      #pg_consulente .tax-assistant-review-summary button[data-status="not-applicable"]{border-color:#9e9e9e;background:#f1f1f1;color:#4f4f4f}
      @media(max-width:420px){#pg_consulente .tax-assistant-card{padding:14px}#pg_consulente .tax-assistant-open{width:100%;text-align:center}#pg_consulente .tax-assistant-answers{display:grid;grid-template-columns:1fr}#pg_consulente .tax-assistant-answers button{text-align:left}}
      #pg_consulente .tax-assistant-answers[hidden]{display:none!important}
      #pg_consulente .tax-income-map{display:grid;gap:14px;margin-top:14px}
      #pg_consulente .tax-income-category{border:1px solid var(--bd);border-radius:16px;padding:13px;display:grid;gap:9px}
      #pg_consulente .tax-income-category h4{margin:0;font-size:15px}
      #pg_consulente .tax-income-examples{margin:0;color:var(--mu);font-size:12px}
      #pg_consulente .tax-income-actions{display:flex;gap:7px;flex-wrap:wrap}
      #pg_consulente .tax-income-actions button{min-height:38px;padding:8px 12px}
      #pg_consulente .tax-income-actions button[aria-pressed=true]{background:var(--soft);color:var(--soft-tx);outline:1px solid var(--pr)}
      #pg_consulente .tax-income-source{background:var(--bg);border-radius:12px;padding:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
      #pg_consulente .tax-income-source p{margin:2px 0;font-size:13px}
      #pg_consulente .tax-income-source button{flex:none;padding:7px 10px;height:34px}
      #pg_consulente .tax-income-form{display:grid;gap:8px;padding:10px;background:var(--bg);border-radius:12px}
      #pg_consulente .tax-income-form label{margin:0;font-size:12px}
      #pg_consulente .tax-income-form input,#pg_consulente .tax-income-form textarea{width:100%;min-height:42px;border:1px solid var(--bd);border-radius:10px;padding:8px 10px;background:var(--card);color:var(--tx);font:inherit}
      #pg_consulente .tax-income-summary{font-size:13px;color:var(--mu);margin:0}
      #pg_consulente .tax-income-status{font-size:12px;color:var(--mu);margin:0}
      #pg_consulente .tax-annuality{display:grid;gap:12px;margin-top:14px}
      #pg_consulente .tax-annuality h2{margin:0;font-size:1.15rem}
      #pg_consulente .tax-annuality select{width:100%;min-height:46px;border:1px solid var(--bd);border-radius:12px;padding:8px 12px;background:var(--card);color:var(--tx);font:inherit}
      #pg_consulente .tax-annuality button{min-height:46px;padding:10px 15px;border-radius:12px;background:var(--pr);color:var(--pr-tx);font-weight:800}
      #pg_consulente .tax-annuality-note{margin:0;padding:11px 13px;border-radius:12px;background:var(--soft);color:var(--soft-tx);font-size:13px}
      #pg_consulente .tax-annuality-status{font-size:13px;color:var(--mu);margin:0}
      #pg_consulente .tax-annuality[hidden],#pg_consulente .tax-income-map[hidden]{display:none!important}
    `;
    document.head.appendChild(style);
  }

  function cardMarkup() {
    return `
      <section id="${ROOT_ID}" class="card tax-assistant-card" aria-labelledby="taxAssistantTitle">
        <div class="tax-assistant-head">
          <div><span class="tax-assistant-kicker">GUIDA ALLA PRECOMPILATA</span>
            <h2 id="taxAssistantTitle">Assistente dichiarazione dei redditi</h2>
            <p class="hint">Ti accompagna nella dichiarazione dell'Agenzia delle Entrate. Non devi ricompilare il modello qui.</p>
          </div>
          <span class="tax-assistant-mark" aria-hidden="true">€</span>
        </div>
        <div class="tax-assistant-access">
          <h3>Prima di iniziare: come accedi?</h3>
          <p class="hint">Scegli il metodo che possiedi. L'autenticazione avviene soltanto sul sito ufficiale.</p>
          <div class="tax-assistant-methods" role="group" aria-label="Metodo di accesso">
            ${["SPID","CIE","CNS"].map(x=>`<button type="button" data-tax-method="${x}" aria-pressed="false">${x}</button>`).join("")}
          </div>
          <p class="tax-assistant-selected" aria-live="polite">Puoi scegliere il metodo ora oppure direttamente sul portale.</p>
          <a class="tax-assistant-open" href="${PORTAL_URL}" target="_blank" rel="noopener noreferrer">Apri la precompilata sul sito ufficiale ↗</a>
          <p class="tax-assistant-security">Non inserire SPID, PIN, password o codici OTP nell'app. L'assistente non accede al Cassetto fiscale e non vede la tua dichiarazione.</p>
        </div>
        <div class="tax-assistant-guide" aria-live="polite">
          <div class="tax-assistant-step-label" data-tax-step-label>Passo 1 di ${STEPS.length}</div>
          <div class="tax-assistant-progress" role="progressbar" aria-label="Avanzamento guida" aria-valuemin="0" aria-valuemax="${STEPS.length}" aria-valuenow="1"><span data-tax-progress style="width:${100/STEPS.length}%"></span></div>
          <h3 data-tax-title>Redditi</h3>
          <p class="tax-assistant-question" data-tax-question></p>
          <p class="tax-assistant-help" data-tax-help></p>
          <div class="tax-assistant-answers" role="group" aria-label="Risposta"></div>
          <p class="tax-assistant-guidance" data-tax-guidance hidden aria-live="polite"></p>
          <div class="tax-assistant-nav">
            <button type="button" data-tax-back disabled>Indietro</button>
            <button type="button" class="tax-assistant-next" data-tax-next disabled>Continua</button>
          </div>
        </div>
        <p class="tax-assistant-foot">Le risposte e il punto in cui sei arrivato vengono salvati soltanto su questo dispositivo, per riprendere la guida anche dopo aver chiuso l'app. Non vengono inviati all'Agenzia né a servizi esterni. Per azzerare il percorso, cancella i dati del sito dal browser. Le correzioni, la conferma e l'invio si fanno sul portale ufficiale.</p>
      </section>`;
  }

  function annualityMarkup() {
    const currentYear = new Date().getFullYear();
    const options = Array.from({length: currentYear - 1999}, (_, i) => currentYear - i).map(year => `<option value="${year}"${year === currentYear ? " selected" : ""}>Redditi ${year} · dichiarazione ${year + 1}</option>`).join("");
    return `<section id="taxAnnualityCard" class="card tax-annuality" aria-labelledby="taxAnnualityTitle">
      <span class="tax-assistant-kicker">FASE B · FASCICOLO FISCALE LOCALE</span>
      <h2 id="taxAnnualityTitle">Di quale anno vuoi occuparti?</h2>
      <p class="hint">Scegli l’anno in cui hai percepito i redditi, non l’anno in cui presenti la dichiarazione. Ogni annualità ha un fascicolo distinto.</p>
      <label for="taxIncomeYear">Anno dei redditi</label><select id="taxIncomeYear">${options}</select>
      <button type="button" data-tax-open-case>Apri o crea il fascicolo</button>
      <p class="tax-annuality-status" data-tax-case-status aria-live="polite">Nessun fascicolo aperto. La scelta dell’anno avviene solo quando premi il pulsante.</p>
      <p class="tax-annuality-note">Le regole fiscali, le detrazioni, i limiti e i modelli non sono ancora attivati: saranno utilizzati soltanto dopo la verifica delle fonti ufficiali specifiche dell’anno.</p>
      <p class="tax-annuality-status" data-tax-legacy-note hidden></p>
    </section>`;
  }

  function incomeMapMarkup() {
    return `<section id="taxIncomeMapCard" class="card tax-income-map" aria-labelledby="taxIncomeMapTitle" hidden>
      <div><span class="tax-assistant-kicker">FASE A · MAPPA DELLE ENTRATE</span><h2 id="taxIncomeMapTitle">Quali entrate hai avuto nel <span data-tax-income-year></span>?</h2>
      <p class="hint">Puoi indicare più situazioni contemporaneamente e aggiungere più fonti nella stessa categoria. Non devi decidere tutto adesso: puoi lasciare una voce da chiarire o riprenderla più avanti.</p></div>
      <p class="tax-income-summary" data-tax-income-summary></p><p class="tax-income-status" data-tax-income-status aria-live="polite">Le informazioni sono salvate solo su questo dispositivo. Nessun documento viene caricato.</p>
      <div data-tax-income-categories></div>
    </section>`;
  }
  function renderAnnualityCases(root, cases) {
    const status = root.querySelector("[data-tax-case-status]");
    status.textContent = cases.length ? "Fascicoli già creati: " + cases.map(item => item.taxYear).join(", ") + ". Seleziona un anno per aprirlo." : "Non hai ancora creato fascicoli fiscali. Scegli un anno per iniziare.";
  }
  function renderActiveCase(annualityRoot, incomeRoot, cases) {
    const year = activeTaxCase.taxYear;
    annualityRoot.querySelector("#taxIncomeYear").value = String(year);
    annualityRoot.querySelector("[data-tax-case-status]").textContent = "Fascicolo aperto: redditi " + year + " · dichiarazione " + (year + 1) + ". " + (cases.length - 1) + " altre annualità disponibili.";
    incomeRoot.hidden = false;
    incomeRoot.querySelector("[data-tax-income-year]").textContent = String(year);
    incomeRoot.querySelector("[data-tax-income-status]").textContent = "Archivio separato per l’anno " + year + ". Le informazioni sono salvate solo su questo dispositivo.";
  }

  function renderIncomeMap(root) {
    const host = root.querySelector("[data-tax-income-categories]");
    if (!host) return;
    host.replaceChildren();
    let total = 0, active = 0;
    for (const category of INCOME_CATEGORIES) {
      const state = incomeMap.categories[category.id];
      total += state.sources.length;
      if (state.relevance !== "unreviewed") active++;
      const card = document.createElement("article");
      card.className = "tax-income-category";
      const heading = document.createElement("h4"); heading.textContent = category.label;
      const examples = document.createElement("p"); examples.className = "tax-income-examples"; examples.textContent = category.examples;
      const actions = document.createElement("div"); actions.className = "tax-income-actions";
      const statusOptions = [["unsure","Non so"],["later","Verifico dopo"],["no","Non mi riguarda"]];
      for (const [value,label] of statusOptions) {
        const button = document.createElement("button"); button.type = "button"; button.dataset.taxIncomeRelevance = value; button.dataset.taxIncomeCategory = category.id; button.textContent = label;
        button.setAttribute("aria-pressed", String(state.relevance === value)); button.disabled = state.sources.length > 0; actions.append(button);
      }
      const add = document.createElement("button"); add.type = "button"; add.dataset.taxIncomeAdd = category.id; add.textContent = "Aggiungi una fonte"; actions.append(add);
      const list = document.createElement("div"); list.dataset.taxIncomeSourceList = category.id;
      for (const source of state.sources) {
        const item = document.createElement("div"); item.className = "tax-income-source";
        const details = document.createElement("div"); const name = document.createElement("strong"); name.textContent = source.label; details.append(name);
        if (source.payerOrInstitution) { const payer = document.createElement("p"); payer.textContent = source.payerOrInstitution; details.append(payer); }
        if (source.notes) { const note = document.createElement("p"); note.textContent = source.notes; details.append(note); }
        const remove = document.createElement("button"); remove.type = "button"; remove.dataset.taxIncomeRemove = source.id; remove.dataset.taxIncomeCategory = category.id; remove.textContent = "Rimuovi";
        item.append(details, remove); list.append(item);
      }
      const form = document.createElement("form"); form.className = "tax-income-form"; form.hidden = true; form.dataset.taxIncomeForm = category.id;
      form.innerHTML = `<label>Nome della fonte *<input name="label" maxlength="100" required placeholder="Es. Datore di lavoro 1, immobile 1"></label><label>Chi ti ha pagato o a chi si riferisce<input name="payerOrInstitution" maxlength="120" placeholder="Facoltativo"></label><label>Nota da ricordare<textarea name="notes" rows="2" maxlength="300" placeholder="Facoltativa"></textarea></label><div class="tax-income-actions"><button type="submit">Salva fonte</button><button type="button" data-tax-income-cancel="${category.id}">Annulla</button></div>`;
      card.append(heading, examples, actions, list, form); host.append(card);
    }
    root.querySelector("[data-tax-income-summary]").textContent = total + " fonti inserite in " + active + " categorie valutate. Puoi aggiungere altre fonti in qualsiasi momento.";
  }

  function renderCompleted(root) {
    const reviewed = STEPS.map((step, index) => {
      const answer = answers[index] || "";
      const status = answer === "yes" ? "verified" : answer === "na" ? "not-applicable" : "pending";
      const label = answer === "yes" ? "Dichiari di aver controllato" : answer === "na" ? "Dichiarato non pertinente" : answer === "no" ? "Da verificare" : "Da chiarire";
      return { step, index, status, label };
    });
    const pending = reviewed.filter(item => item.status === "pending").length;
    const verified = reviewed.filter(item => item.status === "verified").length;
    const notApplicable = reviewed.filter(item => item.status === "not-applicable").length;
    root.querySelector("[data-tax-step-label]").textContent = "Percorso concluso · " + STEPS.length + " sezioni";
    root.querySelector("[data-tax-progress]").style.width = "100%";
    root.querySelector('[role="progressbar"]').setAttribute("aria-valuenow", String(STEPS.length));
    root.querySelector("[data-tax-title]").textContent = pending ? "Guida conclusa · verifiche aperte" : "Guida conclusa";
    root.querySelector("[data-tax-question]").textContent = pending
      ? "Hai attraversato tutte le sezioni, ma alcune risultano ancora da verificare o chiarire."
      : "Hai completato le risposte della guida. Le verifiche restano quelle che hai dichiarato.";
    root.querySelector("[data-tax-help]").textContent = "Riepilogo delle risposte: puoi riaprire qualsiasi sezione e modificare la risposta.";
    const answerGroup = root.querySelector(".tax-assistant-answers");
    answerGroup.replaceChildren();
    answerGroup.hidden = true;
    answerGroup.setAttribute("aria-hidden", "true");
    const guidance = root.querySelector("[data-tax-guidance]");
    guidance.hidden = false;
    guidance.textContent = "Risposte: " + verified + " controllate · " + pending + " da verificare/chiarire · " + notApplicable + " non pertinenti. Questi stati registrano le tue risposte: l'app non ha letto né verificato la dichiarazione.";
    let summary = root.querySelector("[data-tax-review-summary]");
    if (!summary) {
      summary = document.createElement("div");
      summary.dataset.taxReviewSummary = "";
      summary.className = "tax-assistant-review-summary";
      guidance.insertAdjacentElement("afterend", summary);
    }
    summary.hidden = false;
    summary.replaceChildren();
    for (const item of reviewed) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.taxReviewStep = String(item.index);
      button.dataset.status = item.status;
      button.textContent = item.step.title + " — " + item.label;
      button.setAttribute("aria-label", "Rivedi " + item.step.title + ": " + item.label);
      summary.append(button);
    }
    const back = root.querySelector("[data-tax-back]");
    back.disabled = false;
    back.textContent = "Rivedi controlli";
    root.querySelector("[data-tax-next]").hidden = true;
  }

  function renderStep(root) {
    const step = STEPS[stepIndex];
    const answer = answers[stepIndex] || "";
    root.querySelector("[data-tax-step-label]").textContent = "Passo " + (stepIndex + 1) + " di " + STEPS.length;
    const progress = root.querySelector("[data-tax-progress]");
    progress.style.width = ((stepIndex + 1) / STEPS.length * 100) + "%";
    const bar = root.querySelector('[role="progressbar"]');
    bar.setAttribute("aria-valuenow", String(stepIndex + 1));
    root.querySelector("[data-tax-title]").textContent = step.title;
    root.querySelector("[data-tax-question]").textContent = step.question;
    root.querySelector("[data-tax-help]").textContent = step.help;
    const reviewSummary = root.querySelector("[data-tax-review-summary]");
    if (reviewSummary) reviewSummary.hidden = true;
    const group = root.querySelector(".tax-assistant-answers");
    group.hidden = false;
    group.removeAttribute("aria-hidden");
    group.innerHTML = ANSWERS.map(([value,label]) =>
      `<button type="button" data-tax-answer="${value}" aria-pressed="${String(answer === value)}">${label}</button>`
    ).join("");
    const guidance = root.querySelector("[data-tax-guidance]");
    guidance.hidden = !answer;
    guidance.textContent = answer ? step[answer] : "";
    const back = root.querySelector("[data-tax-back]");
    back.disabled = stepIndex === 0;
    back.textContent = "Indietro";
    const next = root.querySelector("[data-tax-next]");
    next.hidden = false;
    next.disabled = !answer;
    next.textContent = stepIndex === STEPS.length - 1 ? "Fine" : "Continua";
  }

  let mounting = false;
  async function mount() {
    ensureStyles();
    const page = document.getElementById("pg_consulente");
    if (!page || document.getElementById(ROOT_ID) || mounting) return;
    mounting = true;
    const workspace = document.getElementById("consultantWorkspace");
    if (!workspace || !workspace.parentNode) { mounting = false; return; }
    workspace.insertAdjacentHTML("afterend", cardMarkup());
    document.getElementById(ROOT_ID).insertAdjacentHTML("afterend", annualityMarkup());
    document.getElementById("taxAnnualityCard").insertAdjacentHTML("afterend", incomeMapMarkup());
    const root = document.getElementById(ROOT_ID);
    if (method) {
      const selectedMethod = root.querySelector(`[data-tax-method="${method}"]`);
      if (selectedMethod) selectedMethod.setAttribute("aria-pressed", "true");
      const selectedLabel = root.querySelector(".tax-assistant-selected");
      if (selectedLabel) selectedLabel.textContent = "Hai scelto " + method + ". Usa lo stesso metodo quando accedi sul sito dell’Agenzia.";
    }
    const incomeRoot = document.getElementById("taxIncomeMapCard");
    const annualityRoot = document.getElementById("taxAnnualityCard");
    try {
      const legacyMap = await loadIncomeMap();
      const cases = await listTaxCases();
      const currentCase = await getCurrentTaxCase();
      const legacyCount = Object.values(legacyMap.categories).reduce((sum, item) => sum + item.sources.length, 0);
      const legacyMarked = Object.values(legacyMap.categories).some(item => item.relevance !== "unreviewed");
      if (legacyCount || legacyMarked) {
        const note = annualityRoot.querySelector("[data-tax-legacy-note]");
        note.hidden = false;
        note.textContent = "Sono presenti dati della mappa precedente (" + legacyCount + " fonti) senza annualità. Restano conservati e non sono stati copiati in nessun fascicolo: potrai riclassificarli dopo aver verificato l’anno corretto.";
      }
      if (currentCase) {
        annualityRoot.querySelector("#taxIncomeYear").value = String(currentCase.taxYear);
        activeTaxCase = currentCase;
        incomeMap = await loadIncomeMap(activeTaxCase.id);
        renderActiveCase(annualityRoot, incomeRoot, cases);
      } else {
        renderAnnualityCases(annualityRoot, cases);
      }
    } catch (error) { annualityRoot.querySelector("[data-tax-case-status]").textContent = error.message; }
    renderIncomeMap(incomeRoot);
    await mountTaxDocumentVault({ after: incomeRoot, getCase: () => activeTaxCase, getIncomeMap: () => incomeMap });
    annualityRoot.querySelector("#taxIncomeYear").addEventListener("change", () => {
      if (activeTaxCase && Number(annualityRoot.querySelector("#taxIncomeYear").value) !== activeTaxCase.taxYear) {
        incomeRoot.hidden = true;
        const documentRoot = document.getElementById("taxDocumentVault");
        if (documentRoot) documentRoot.hidden = true;
        annualityRoot.querySelector("[data-tax-case-status]").textContent = "Hai scelto un’altra annualità. Premi «Apri o crea il fascicolo» per passare ai suoi dati senza modificare il fascicolo attuale.";
      }
    });
    annualityRoot.addEventListener("click", async event => {
      if (!event.target.closest("[data-tax-open-case]")) return;
      const button = annualityRoot.querySelector("[data-tax-open-case]");
      const status = annualityRoot.querySelector("[data-tax-case-status]");
      button.disabled = true;
      try {
        const year = Number(annualityRoot.querySelector("#taxIncomeYear").value);
        activeTaxCase = await openTaxCase(year);
        incomeMap = await loadIncomeMap(activeTaxCase.id);
        const cases = await listTaxCases();
        renderActiveCase(annualityRoot, incomeRoot, cases);
        renderIncomeMap(incomeRoot);
        await mountTaxDocumentVault({ after: incomeRoot, getCase: () => activeTaxCase, getIncomeMap: () => incomeMap });
      } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    });
    incomeRoot.addEventListener("click", async event => {
      const relevance = event.target.closest("[data-tax-income-relevance]");
      if (relevance) {
        incomeMap = setCategoryRelevance(incomeMap, relevance.dataset.taxIncomeCategory, relevance.dataset.taxIncomeRelevance);
        await persistIncomeMap(); renderIncomeMap(incomeRoot);
        await mountTaxDocumentVault({ after: incomeRoot, getCase: () => activeTaxCase, getIncomeMap: () => incomeMap }); return;
      }
      const addSource = event.target.closest("[data-tax-income-add]");
      if (addSource) { const form = incomeRoot.querySelector(`[data-tax-income-form="${addSource.dataset.taxIncomeAdd}"]`); form.hidden = !form.hidden; if (!form.hidden) form.querySelector('[name="label"]').focus(); return; }
      const cancel = event.target.closest("[data-tax-income-cancel]");
      if (cancel) { const form = incomeRoot.querySelector(`[data-tax-income-form="${cancel.dataset.taxIncomeCancel}"]`); form.reset(); form.hidden = true; return; }
      const remove = event.target.closest("[data-tax-income-remove]");
      if (remove) { incomeMap = removeIncomeSource(incomeMap, remove.dataset.taxIncomeCategory, remove.dataset.taxIncomeRemove); await persistIncomeMap(); renderIncomeMap(incomeRoot); await mountTaxDocumentVault({ after: incomeRoot, getCase: () => activeTaxCase, getIncomeMap: () => incomeMap }); return; }
    });
    incomeRoot.addEventListener("submit", async event => {
      const form = event.target.closest("[data-tax-income-form]");
      if (!form) return;
      event.preventDefault();
      const data = new FormData(form);
      try {
        incomeMap = addIncomeSource(incomeMap, form.dataset.taxIncomeForm, {
          label: data.get("label"), payerOrInstitution: data.get("payerOrInstitution"), notes: data.get("notes")
        });
        await persistIncomeMap(); renderIncomeMap(incomeRoot);
        await mountTaxDocumentVault({ after: incomeRoot, getCase: () => activeTaxCase, getIncomeMap: () => incomeMap });
      } catch (error) { incomeRoot.querySelector("[data-tax-income-status]").textContent = error.message; }
    });
    root.addEventListener("click", event => {
      const reviewButton = event.target.closest("[data-tax-review-step]");
      if (reviewButton) {
        stepIndex = Number(reviewButton.dataset.taxReviewStep);
        completed = false;
        persistState();
        renderStep(root);
        return;
      }
      const methodButton = event.target.closest("[data-tax-method]");
      if (methodButton) {
        method = methodButton.dataset.taxMethod;
        root.querySelectorAll("[data-tax-method]").forEach(el => el.setAttribute("aria-pressed", String(el === methodButton)));
        root.querySelector(".tax-assistant-selected").textContent = "Hai scelto " + method + ". Usa lo stesso metodo quando accedi sul sito dell'Agenzia.";
        persistState();
        return;
      }
      const answerButton = event.target.closest("[data-tax-answer]");
      if (answerButton) {
        answers[stepIndex] = answerButton.dataset.taxAnswer;
        persistState();
        renderStep(root);
        return;
      }
      if (event.target.closest("[data-tax-back]") && completed) {
        completed = false;
        stepIndex = STEPS.length - 1;
        persistState();
        renderStep(root);
        return;
      }
      if (event.target.closest("[data-tax-back]") && stepIndex > 0) {
        stepIndex--;
        persistState();
        renderStep(root);
        return;
      }
      if (event.target.closest("[data-tax-next]") && answers[stepIndex]) {
        if (stepIndex < STEPS.length - 1) {
          stepIndex++;
          persistState();
          renderStep(root);
        } else {
          completed = true;
          persistState();
          renderCompleted(root);
        }
      }
    });
    if (completed) renderCompleted(root);
    else renderStep(root);
    mounting = false;
  }

  restoreState();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  const observer = new MutationObserver(() => mount());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("pageshow", mount);
})();