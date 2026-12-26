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
import { listTaxProfiles, getActiveTaxProfileId, setActiveTaxProfile, createTaxProfile } from "../core/tax/tax-profile-storage.mjs";
/* Assistente fiscale progressivo: accompagna alla precompilata senza autenticazione interna. */
(() => {
  const ROOT_ID = "taxAssistantCard";
  const PORTAL_URL = "https://infoprecompilata.agenziaentrate.gov.it/portale/accedi-precompilata";
  const STEPS = [
    { title:"Redditi", question:"Hai ricevuto stipendi, pensioni o altri redditi nell'anno selezionato?", help:"L'Agenzia propone già molti redditi e Certificazioni Uniche nella precompilata.", yes:"Controlleremo che siano presenti tutti i redditi.", no:"Verificheremo comunque i dati già presenti.", unsure:"Non devi saperlo adesso: lo controlliamo nella precompilata.", na:"Va bene. Controlleremo comunque i dati già presenti." },
    { title:"Spese mediche", question:"Hai avuto spese mediche o acquistato farmaci?", help:"Molte spese sono già presenti nella sezione sanitaria della precompilata.", yes:"Controlliamo il totale già caricato e soltanto le eventuali spese mancanti.", no:"Verifichiamo comunque se risultano spese già comunicate.", unsure:"Le spese comunicate da farmacie e strutture sanitarie si possono controllare sul portale.", na:"Nessun problema: passiamo oltre." },
    { title:"Casa e affitto", question:"Hai pagato un affitto o un mutuo?", help:"Ti guideremo alla sezione corretta e ti diremo se serve un documento.", yes:"Controlliamo se i dati risultano già nella precompilata e se manca qualcosa.", no:"Passiamo oltre, senza inserire dati inutili.", unsure:"Verifichiamo insieme la sezione dedicata alla casa.", na:"Nessun problema: passiamo oltre." },
    { title:"Altre spese", question:"Hai altre spese detraibili o familiari a carico?", help:"Per esempio scuola, assicurazioni, spese per familiari e altre spese comunicate all'Agenzia.", yes:"Controlliamo le voci presenti e ti chiediamo soltanto di confermare ciò che ti riguarda.", no:"Controlliamo comunque il riepilogo della precompilata.", unsure:"Non devi conoscere le detrazioni: verifichiamo le voci proposte dall'Agenzia.", na:"Va bene. Passiamo al riepilogo finale." },
    { title:"Investimenti e familiari", question:"Hai investimenti finanziari o familiari da verificare?", help:"Per esempio fondi, SICAV, piani di accumulo o figli a carico. La banca può fornire il riepilogo fiscale; per i familiari verifichiamo i requisiti.", yes:"Controlleremo i dati finanziari già comunicati e, se necessario, il rendiconto fiscale della banca. Verificheremo anche i dati dei familiari.", no:"Controlleremo comunque se la precompilata contiene informazioni già comunicate.", unsure:"Non devi conoscere il tipo di investimento o le regole sui familiari: individueremo insieme i dati da verificare.", na:"Va bene. Passiamo al riepilogo finale." }
  ];
  const ANSWERS = [
    ["yes", "Sì"],
    ["no", "No"],
    ["unsure", "Non lo so"],
    ["na", "Non mi riguarda"]
  ];
  let method = "";
  let stepIndex = 0;
  let completed = false;
  const answers = Object.create(null);
  // Una risposta non equivale a una verifica: questa mappa cambia solo con conferma esplicita dell’utente.
  const verified = Object.create(null);
  const LEGACY_STORAGE_KEY = "turnigpg.taxAssistant.v1";
  let activeGuideYear = null;
  let activeProfileId = "personal-default";
  const storageKeyForYear = year => "turnigpg.taxAssistant.profile." + activeProfileId + "." + year;
  let incomeMap = createIncomeMap();
  let activeTaxCase = null;
  function persistState() {
    try { if (activeGuideYear) localStorage.setItem(storageKeyForYear(activeGuideYear), JSON.stringify({method,stepIndex,completed,answers:{...answers},verified:{...verified}})); } catch (_) {}
  }
  function restoreState(year) {
    activeGuideYear = Number(year);
    method = ""; stepIndex = 0; completed = false;
    for (const key of Object.keys(answers)) delete answers[key];
    for (const key of Object.keys(verified)) delete verified[key];
    try {
      const currentKey = storageKeyForYear(activeGuideYear);
      const raw = localStorage.getItem(currentKey) || (activeProfileId === "personal-default" ? (localStorage.getItem("turnigpg.taxAssistant.v1." + activeGuideYear) || (activeGuideYear === new Date().getFullYear() ? localStorage.getItem(LEGACY_STORAGE_KEY) : null)) : null);
      const saved = JSON.parse(raw || "null");
      if (!saved || typeof saved !== "object") return;
      method = ["SPID","CIE","CNS"].includes(saved.method) ? saved.method : "";
      stepIndex = Number.isInteger(saved.stepIndex) && saved.stepIndex >= 0 && saved.stepIndex < STEPS.length ? saved.stepIndex : 0;
      if (saved.answers && typeof saved.answers === "object") for (let i=0;i<STEPS.length;i++) if (ANSWERS.some(([key])=>key===saved.answers[i])) answers[i]=saved.answers[i];
      if (saved.verified && typeof saved.verified === "object") for (let i=0;i<STEPS.length;i++) if (saved.verified[i] === true && answers[i]) verified[i]=true;
      completed = saved.completed === true && stepIndex === STEPS.length - 1 && !!answers[stepIndex];
      if (raw && !localStorage.getItem(currentKey)) localStorage.setItem(currentKey, JSON.stringify({method,stepIndex,completed,answers:{...answers},verified:{...verified}}));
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
      #pg_consulente .tax-assistant-card[hidden]{display:none!important}
      #pg_consulente .tax-assistant-back{justify-self:start;margin-top:-3px}

      #pg_consulente .tax-assistant-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
      #pg_consulente .tax-assistant-kicker{font-size:.7rem;font-weight:800;letter-spacing:.08em;color:var(--pr)}
      #pg_consulente .tax-assistant-head h2{margin:5px 0;font-size:1.25rem}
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
      #pg_consulente .tax-assistant-review-summary .tax-assistant-verify{justify-self:start;min-height:36px;padding:8px 12px;font-size:12px;background:var(--soft);color:var(--soft-tx)}
      @media(max-width:420px){#pg_consulente .tax-assistant-card{padding:14px}#pg_consulente .tax-assistant-open{width:100%;text-align:center}#pg_consulente .tax-assistant-answers{display:grid;grid-template-columns:1fr}#pg_consulente .tax-assistant-answers button{text-align:left}}
      #pg_consulente .tax-assistant-answers[hidden]{display:none!important}
      #pg_consulente .tax-income-map{display:none!important;gap:14px;margin-top:14px}.tax-income-map.tax-advanced-open{display:grid!important}#taxDocumentVault{display:none!important}#taxDocumentVault.tax-advanced-open{display:grid!important}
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
      #pg_consulente .tax-annuality{display:grid;gap:12px;margin-top:14px}\n      #pg_consulente .tax-profile-switcher{display:grid;gap:7px;padding:12px;border:1px solid var(--bd);border-radius:14px}\n      #pg_consulente .tax-profile-switcher label{font-size:13px;font-weight:750}\n      #pg_consulente .tax-profile-switcher select,#pg_consulente .tax-profile-create input{width:100%;min-height:44px;border:1px solid var(--bd);border-radius:10px;padding:8px 11px;background:var(--card);color:var(--tx);font:inherit}\n      #pg_consulente .tax-profile-create{display:grid;grid-template-columns:1fr auto;gap:7px}\n      #pg_consulente .tax-profile-create button{min-height:44px;padding:8px 12px}
      #pg_consulente .tax-annuality h2{margin:0;font-size:1.15rem}
      #pg_consulente .tax-annuality select{width:100%;min-height:46px;border:1px solid var(--bd);border-radius:12px;padding:8px 12px;background:var(--card);color:var(--tx);font:inherit}
      #pg_consulente .tax-annuality button{min-height:46px;padding:10px 15px;border-radius:12px;background:var(--pr);color:var(--pr-tx);font-weight:800}
      #pg_consulente .tax-annuality-note{margin:0;padding:11px 13px;border-radius:12px;background:var(--soft);color:var(--soft-tx);font-size:13px}
      #pg_consulente .tax-annuality-status{font-size:13px;color:var(--mu);margin:0}
      #pg_consulente .tax-annuality.is-active{gap:8px;padding:12px 14px}
      #pg_consulente .tax-annuality.is-active [data-tax-year-intro],#pg_consulente .tax-annuality.is-active [data-tax-year-picker],#pg_consulente .tax-annuality.is-active [data-tax-open-case],#pg_consulente .tax-annuality.is-active .tax-annuality-note{display:none!important}
      #pg_consulente .tax-annuality.is-active [data-tax-change-year]{display:inline-flex!important;justify-self:start;min-height:36px;padding:7px 11px;background:var(--soft);color:var(--soft-tx)}
      #pg_consulente .tax-assistant-review-toggle{justify-self:start;min-height:40px;padding:8px 12px;border:1px solid var(--bd);border-radius:11px;background:var(--card);color:var(--tx);font-weight:750}
      #pg_consulente .tax-assistant-review-summary[hidden]{display:none!important}
      #pg_consulente .tax-annuality[hidden],#pg_consulente .tax-income-map[hidden]{display:none!important}
    `;
    document.head.appendChild(style);
  }

  function cardMarkup() {
    return `
      <section id="${ROOT_ID}" class="card tax-assistant-card" aria-labelledby="taxAssistantTitle" hidden>
        <div class="tax-assistant-head">
          <div><span class="tax-assistant-kicker">GUIDA ALLA PRECOMPILATA</span>
            <h2 id="taxAssistantTitle">Assistente dichiarazione dei redditi</h2>
            <p class="hint">Ti accompagna nella dichiarazione dell'Agenzia delle Entrate. Non devi ricompilare il modello qui.</p>
          </div>
        </div>
        <div class="tax-assistant-access">
          <div data-tax-portal-controls>
          <h3>Prima di iniziare: come accedi?</h3>
          <p class="hint">Scegli il metodo che possiedi. L'autenticazione avviene soltanto sul sito ufficiale.</p>
          <div class="tax-assistant-methods" role="group" aria-label="Metodo di accesso">
            ${["SPID","CIE","CNS"].map(x=>`<button type="button" data-tax-method="${x}" aria-pressed="false">${x}</button>`).join("")}
          </div>
          <p class="tax-assistant-selected" aria-live="polite">Puoi scegliere il metodo ora oppure direttamente sul portale.</p>
          <a class="tax-assistant-open" href="${PORTAL_URL}" target="_blank" rel="noopener noreferrer">Apri la precompilata sul sito ufficiale ↗</a>
          </div>
          <p class="tax-assistant-guidance tax-assistant-portal-notice" data-tax-portal-notice hidden></p>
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
        <p class="tax-assistant-foot">Le risposte sono salvate separatamente per anno, solo su questo dispositivo. Non vengono inviate all’Agenzia. Le verifiche e l’invio si fanno sul portale ufficiale.</p>
        <button type="button" class="tax-assistant-back" data-consultant-home>← Torna alle funzioni del Consulente</button>
      </section>`;
  }

  function annualityMarkup() {
    const currentYear = new Date().getFullYear();
    const options = Array.from({length: currentYear - 1999}, (_, i) => currentYear - i).map(year => `<option value="${year}"${year === currentYear ? " selected" : ""}>Redditi ${year} · dichiarazione ${year + 1}</option>`).join("");
    return `<section id="taxAnnualityCard" class="card tax-annuality" aria-labelledby="taxAnnualityTitle">
      <div class="tax-profile-switcher"><label for="taxProfileSelect">Profilo fiscale</label><select id="taxProfileSelect" data-tax-profile-select></select><p class="hint">Ogni profilo mantiene fascicoli, risposte e documenti separati su questo dispositivo. Non è un account protetto da password.</p><div class="tax-profile-create"><input type="text" maxlength="60" data-tax-profile-name placeholder="Nome del nuovo collaboratore" aria-label="Nome del nuovo profilo"><button type="button" data-tax-profile-create>Crea profilo</button></div><p class="tax-annuality-status" data-tax-profile-status aria-live="polite"></p></div>
      <span class="tax-assistant-kicker" data-tax-year-intro>PRIMO PASSO · ANNO DI RIFERIMENTO</span>
      <h2 id="taxAnnualityTitle" data-tax-year-intro>Da quale anno vuoi partire?</h2>
      <p class="hint" data-tax-year-intro>Prima scegli l’anno dei redditi. Risposte, documenti e controlli resteranno nel fascicolo di quell’anno.</p>
      <label for="taxIncomeYear" data-tax-year-picker>Anno dei redditi</label><select id="taxIncomeYear" data-tax-year-picker>${options}</select>
      <button type="button" data-tax-open-case>Apri il fascicolo</button>
      <p class="tax-annuality-status" data-tax-case-status aria-live="polite">Scegli l’anno e premi «Apri il fascicolo».</p>
      <button type="button" data-tax-change-year hidden>Cambia anno</button>
      <button type="button" data-tax-show-docs hidden>Ho un documento da aggiungere (facoltativo)</button>
      <p class="tax-annuality-note">Molti redditi e molte spese sono già presenti nella precompilata. L’app ti accompagna nel controllo, ma non accede al tuo account e non invia la dichiarazione al posto tuo.</p>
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
  function renderProfileSelector(root) {\n    const select = root.querySelector("[data-tax-profile-select]");\n    const profiles = listTaxProfiles();\n    select.replaceChildren(...profiles.map(profile => new Option(profile.name, profile.id)));\n    select.value = activeProfileId;\n  }\n\n  function renderProfileSelector(root) {
    const select = root.querySelector("[data-tax-profile-select]");
    const profiles = listTaxProfiles();
    select.replaceChildren(...profiles.map(profile => new Option(profile.name, profile.id)));
    select.value = activeProfileId;
  }

  function renderAnnualityCases(root, cases) {
    const status = root.querySelector("[data-tax-case-status]");
    status.textContent = cases.length ? "Fascicoli già creati: " + cases.map(item => item.taxYear).join(", ") + ". Seleziona un anno per aprirlo." : "Non hai ancora creato fascicoli fiscali. Scegli un anno per iniziare.";
  }
  function portalAvailableForYear(year) {
    const now = new Date();
    // La precompilata viene resa disponibile nell'anno successivo: fino a maggio non
    // mostriamo accesso e conferme, evitando di confondere l'anno dei redditi con quello della dichiarazione.
    return Number(year) < now.getFullYear() && now.getMonth() >= 4;
  }

  function renderPortalAvailability(root, year) {
    const available = portalAvailableForYear(year);
    const controls = root.querySelector("[data-tax-portal-controls]");
    const notice = root.querySelector("[data-tax-portal-notice]");
    if (controls) controls.hidden = !available;
    if (notice) {
      notice.hidden = available;
      notice.textContent = "La precompilata per i redditi " + year + " (dichiarazione " + (Number(year) + 1) + ") non è ancora disponibile. Puoi preparare il fascicolo e aggiungere i documenti; quando l’Agenzia pubblicherà la dichiarazione, potrai accedere dal portale ufficiale.";
    }
  }

  function renderActiveCase(annualityRoot, incomeRoot, cases) {
    const year = activeTaxCase.taxYear;
    renderPortalAvailability(document.getElementById(ROOT_ID), year);
    annualityRoot.classList.add("is-active");
    // Nasconde anche via attributo hidden: il selettore nativo non deve restare esposto nel fascicolo attivo.
    for (const selector of ["[data-tax-year-intro]", "[data-tax-year-picker]", "[data-tax-open-case]", ".tax-annuality-note"]) {
      annualityRoot.querySelectorAll(selector).forEach(element => { element.hidden = true; });
    }
    annualityRoot.querySelector("[data-tax-change-year]").hidden = false;
    annualityRoot.querySelector("[data-tax-show-docs]").hidden = false;
    annualityRoot.querySelector("#taxIncomeYear").value = String(year);
    const otherCases = cases.length - 1;
    annualityRoot.querySelector("[data-tax-case-status]").textContent = "Fascicolo attivo · Redditi " + year + " / dichiarazione " + (year + 1) + (otherCases ? " · " + otherCases + (otherCases === 1 ? " altro fascicolo archiviato." : " altri fascicoli archiviati.") : ".");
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
      const answerLabel = ANSWERS.find(([key]) => key === answer)?.[1] || "Nessuna risposta";
      const isVerified = verified[index] === true;
      const status = isVerified ? "verified" : "pending";
      const label = isVerified ? "Verificato da te" :
        answer === "unsure" ? "Risposto: " + answerLabel + " · Da chiarire" :
        answer === "na" ? "Risposto: " + answerLabel + " · Da confermare" :
        "Risposto: " + answerLabel + " · Da verificare";
      return { step, index, status, label, answerLabel, isVerified };
    });
    const pending = reviewed.filter(item => item.status === "pending").length;
    const verifiedCount = reviewed.filter(item => item.status === "verified").length;
    const portalReady = portalAvailableForYear(activeGuideYear);
    const answered = reviewed.filter(item => !!answers[item.index]).length;
    root.querySelector("[data-tax-step-label]").textContent = "Percorso concluso · " + STEPS.length + " sezioni";
    root.querySelector("[data-tax-progress]").style.width = "100%";
    root.querySelector('[role="progressbar"]').setAttribute("aria-valuenow", String(STEPS.length));
    root.querySelector("[data-tax-title]").textContent = pending
      ? (portalReady ? "Guida conclusa · verifiche aperte" : "Preparazione completata · controlli in attesa")
      : "Guida conclusa";
    root.querySelector("[data-tax-question]").textContent = pending
      ? (portalReady
          ? "La guida è pronta. Restano " + pending + " controlli da verificare sul portale."
          : "La precompilata per la dichiarazione " + (Number(activeGuideYear) + 1) + " non è ancora disponibile. I controlli si faranno quando l’Agenzia la pubblicherà.")
      : "Hai completato i controlli che hai confermato.";
    root.querySelector("[data-tax-help]").textContent = portalReady
      ? "Le risposte sono salvate. Apri i dettagli solo quando vuoi rivedere una sezione."
      : "Le risposte sono salvate sul dispositivo. Per ora puoi preparare il fascicolo e aggiungere i documenti; non devi ripetere il percorso.";
    const answerGroup = root.querySelector(".tax-assistant-answers");
    answerGroup.replaceChildren();
    answerGroup.hidden = true;
    answerGroup.setAttribute("aria-hidden", "true");
    const guidance = root.querySelector("[data-tax-guidance]");
    guidance.hidden = false;
    guidance.textContent = answered + " risposte salvate · " + verifiedCount + " controlli confermati · " + pending + (portalReady ? " ancora da verificare." : " da verificare quando sarà disponibile la precompilata.") + " L’app non accede alla dichiarazione.";
    let summary = root.querySelector("[data-tax-review-summary]");
    const detailsWereOpen = !!summary && !summary.hidden;
    if (!summary) {
      summary = document.createElement("div");
      summary.dataset.taxReviewSummary = "";
      summary.className = "tax-assistant-review-summary";
      summary.hidden = true;
      guidance.insertAdjacentElement("afterend", summary);
    }
    let toggle = root.querySelector("[data-tax-toggle-review]");
    if (!toggle) { toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "tax-assistant-review-toggle"; toggle.dataset.taxToggleReview = ""; summary.insertAdjacentElement("beforebegin", toggle); }
    toggle.hidden = false;
    summary.hidden = !detailsWereOpen;
    toggle.textContent = summary.hidden ? (portalReady ? "Mostra le sezioni da rivedere" : "Mostra le risposte salvate") : "Nascondi i dettagli";
    summary.replaceChildren();
    for (const item of reviewed) {
      const row = document.createElement("div");
      row.style.cssText = "display:grid;gap:5px;padding-bottom:7px;border-bottom:1px solid var(--bd)";
      const review = document.createElement(portalReady ? "button" : "span");
      if (portalReady) {
        review.type = "button";
        review.dataset.taxReviewStep = String(item.index);
        review.setAttribute("aria-label", "Rivedi " + item.step.title + ": " + item.label);
      }
      review.dataset.status = item.status;
      review.textContent = item.step.title + " — " + item.label;
      row.append(review);
      if (answers[item.index] && portalReady) {
        const verify = document.createElement("button");
        verify.type = "button";
        verify.dataset.taxVerifyStep = String(item.index);
        verify.className = "tax-assistant-verify";
        verify.textContent = item.isVerified ? "Annulla verifica" : "Conferma: ho controllato sul portale";
        verify.setAttribute("aria-label", (item.isVerified ? "Annulla" : "Conferma") + " la verifica di " + item.step.title);
        row.append(verify);
      }
      summary.append(row);
    }
    const back = root.querySelector("[data-tax-back]");
    back.disabled = false;
    back.hidden = !portalReady;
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
    const reviewToggle = root.querySelector("[data-tax-toggle-review]");
    if (reviewToggle) reviewToggle.hidden = true;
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
    back.hidden = false;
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
    workspace.insertAdjacentHTML("afterend", annualityMarkup());
    document.getElementById("taxAnnualityCard").insertAdjacentHTML("afterend", cardMarkup());
    document.getElementById(ROOT_ID).insertAdjacentHTML("afterend", incomeMapMarkup());
    const root = document.getElementById(ROOT_ID);
    if (method) {
      const selectedMethod = root.querySelector(`[data-tax-method="${method}"]`);
      if (selectedMethod) selectedMethod.setAttribute("aria-pressed", "true");
      const selectedLabel = root.querySelector(".tax-assistant-selected");
      if (selectedLabel) selectedLabel.textContent = "Hai scelto " + method + ". Usa lo stesso metodo quando accedi sul sito dell’Agenzia.";
    }
    const incomeRoot = document.getElementById("taxIncomeMapCard");
    const annualityRoot = document.getElementById("taxAnnualityCard");\n    activeProfileId = getActiveTaxProfileId();\n    renderProfileSelector(annualityRoot);
    root.addEventListener("click", event => {
      const reviewToggle = event.target.closest("[data-tax-toggle-review]");
      if (reviewToggle) { const summary = root.querySelector("[data-tax-review-summary]"); summary.hidden = !summary.hidden; reviewToggle.textContent = summary.hidden ? (portalAvailableForYear(activeGuideYear) ? "Mostra le sezioni da rivedere" : "Mostra le risposte salvate") : "Nascondi i dettagli"; return; }
      const verifyButton = event.target.closest("[data-tax-verify-step]");
      if (verifyButton) {
        const index = Number(verifyButton.dataset.taxVerifyStep);
        if (Number.isInteger(index) && answers[index]) {
          if (verified[index] === true) delete verified[index]; else verified[index] = true;
          persistState();
          renderCompleted(root);
        }
        return;
      }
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
        delete verified[stepIndex];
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
    try {
      const legacyMap = await loadIncomeMap();
      const cases = await listTaxCases(activeProfileId);
      const currentCase = await getCurrentTaxCase(activeProfileId);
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
        restoreState(activeTaxCase.taxYear);
        root.hidden = false;
        if (method) {
          root.querySelector(`[data-tax-method="${method}"]`)?.setAttribute("aria-pressed", "true");
          root.querySelector(".tax-assistant-selected").textContent = "Hai scelto " + method + ". Usa lo stesso metodo quando accedi sul sito dell’Agenzia.";
        }
        if (completed) renderCompleted(root); else renderStep(root);
        renderActiveCase(annualityRoot, incomeRoot, cases);
      } else {
        renderAnnualityCases(annualityRoot, cases);
      }
    } catch (error) { annualityRoot.querySelector("[data-tax-case-status]").textContent = error.message; }
    renderIncomeMap(incomeRoot);
    annualityRoot.querySelector("[data-tax-profile-select]").addEventListener("change", event => {\n      setActiveTaxProfile(event.target.value);\n      window.location.reload();\n    });\n    annualityRoot.querySelector("[data-tax-profile-create]").addEventListener("click", () => {\n      const input = annualityRoot.querySelector("[data-tax-profile-name]");\n      const status = annualityRoot.querySelector("[data-tax-profile-status]");\n      try { createTaxProfile(input.value); status.textContent = "Profilo creato. Apertura del suo archivio…"; window.location.reload(); }\n      catch (error) { status.textContent = error.message; input.focus(); }\n    });\n    annualityRoot.querySelector("[data-tax-profile-select]").addEventListener("change", event => {
      setActiveTaxProfile(event.target.value);
      window.location.reload();
    });
    annualityRoot.querySelector("[data-tax-profile-create]").addEventListener("click", () => {
      const input = annualityRoot.querySelector("[data-tax-profile-name]");
      const status = annualityRoot.querySelector("[data-tax-profile-status]");
      try { createTaxProfile(input.value); status.textContent = "Profilo creato. Apertura del suo archivio…"; window.location.reload(); }
      catch (error) { status.textContent = error.message; input.focus(); }
    });
    annualityRoot.querySelector("[data-tax-change-year]").addEventListener("click", () => { annualityRoot.classList.remove("is-active"); for (const selector of ["[data-tax-year-intro]", "[data-tax-year-picker]", "[data-tax-open-case]", ".tax-annuality-note"]) annualityRoot.querySelectorAll(selector).forEach(element => { element.hidden = false; }); annualityRoot.querySelector("[data-tax-change-year]").hidden = true; annualityRoot.querySelector("[data-tax-show-docs]").hidden = true; annualityRoot.querySelector("[data-tax-case-status]").textContent = "Scegli un’altra annualità e apri il relativo fascicolo. I dati restano separati."; const documentRoot = document.getElementById("taxDocumentVault"); if (documentRoot) { documentRoot.classList.remove("tax-advanced-open"); documentRoot.hidden = true; } const docsButton = annualityRoot.querySelector("[data-tax-show-docs]"); if (docsButton) docsButton.textContent = "Ho un documento da aggiungere (facoltativo)"; });
    annualityRoot.querySelector("#taxIncomeYear").addEventListener("change", () => {
      if (activeTaxCase && Number(annualityRoot.querySelector("#taxIncomeYear").value) !== activeTaxCase.taxYear) {
        root.hidden = true;
        incomeRoot.hidden = true;
        const documentRoot = document.getElementById("taxDocumentVault");
        if (documentRoot) documentRoot.hidden = true;
        annualityRoot.querySelector("[data-tax-case-status]").textContent = "Hai scelto un’altra annualità. Premi «Inizia con questo anno» per aprire il fascicolo corrispondente. I dati dell’altro anno restano separati.";
      }
    });
    annualityRoot.addEventListener("click", async event => {
      const docsButton = event.target.closest("[data-tax-show-docs]");
      if (docsButton) {
        const documentRoot = document.getElementById("taxDocumentVault");
        if (documentRoot) documentRoot.classList.toggle("tax-advanced-open");
        docsButton.textContent = documentRoot?.classList.contains("tax-advanced-open") ? "Nascondi documenti facoltativi" : "Ho un documento da aggiungere (facoltativo)";
        return;
      }
      if (!event.target.closest("[data-tax-open-case]")) return;
      const button = annualityRoot.querySelector("[data-tax-open-case]");
      const status = annualityRoot.querySelector("[data-tax-case-status]");
      button.disabled = true;
      try {
        const year = Number(annualityRoot.querySelector("#taxIncomeYear").value);
        activeTaxCase = await openTaxCase(year, activeProfileId);
        incomeMap = await loadIncomeMap(activeTaxCase.id);
        restoreState(year);
        root.hidden = false;
        root.querySelectorAll("[data-tax-method]").forEach(el => el.setAttribute("aria-pressed", String(el.dataset.taxMethod === method)));
        root.querySelector(".tax-assistant-selected").textContent = method ? "Hai scelto " + method + ". Usa lo stesso metodo quando accedi sul sito dell’Agenzia." : "Puoi scegliere il metodo ora oppure direttamente sul portale.";
        if (completed) renderCompleted(root); else renderStep(root);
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
    if (completed) renderCompleted(root);
    else renderStep(root);
    mounting = false;
    // La guida deve essere immediatamente interattiva: il vault documentale è facoltativo e non deve bloccare il primo controllo.
    mountTaxDocumentVault({ after: incomeRoot, getCase: () => activeTaxCase, getIncomeMap: () => incomeMap }).catch(error => {
      const status = incomeRoot.querySelector("[data-tax-income-status]");
      if (status) status.textContent = "Archivio documenti non disponibile in questo momento: " + error.message;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  const observer = new MutationObserver(() => mount());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("pageshow", mount);
})();