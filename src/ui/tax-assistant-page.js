/* Assistente fiscale essenziale: guida al portale ufficiale, senza autenticazione interna. */
(() => {
  const ROOT_ID = "taxAssistantCard";
  const PORTAL_URL = "https://www.agenziaentrate.gov.it/portale/area-riservata";
  const GUIDE = [
    ["Redditi", "Controlla che siano presenti tutte le Certificazioni Uniche e gli altri redditi dell'anno. Se hai avuto più datori di lavoro o altre entrate, verifica ogni fonte."],
    ["Familiari", "Controlla i dati dei familiari a carico e le eventuali variazioni avvenute durante l'anno."],
    ["Spese", "Verifica le spese sanitarie, scolastiche, assicurative, interessi del mutuo e le altre spese proposte. Non dare per scontato che ogni spesa sia detraibile."],
    ["Altri dati e pagamenti", "Controlla immobili, locazioni, redditi esteri, crediti, ritenute e versamenti F24, se pertinenti alla tua situazione."],
    ["Controllo finale", "Leggi il riepilogo delle modifiche e degli avvisi. Conferma e invia soltanto dal portale ufficiale, dopo aver verificato ogni dato."]
  ];

  function cardMarkup() {
    return `
      <section id="${ROOT_ID}" class="card tax-assistant-card" aria-labelledby="taxAssistantTitle">
        <div class="tax-assistant-head">
          <div><span class="tax-assistant-kicker">NUOVO · GUIDA FISCALE</span>
            <h2 id="taxAssistantTitle">Assistente dichiarazione dei redditi</h2>
            <p class="hint">Ti accompagna nella dichiarazione precompilata dell'Agenzia delle Entrate. Non devi ricompilare tutto qui.</p>
          </div>
          <span class="tax-assistant-mark" aria-hidden="true">€</span>
        </div>
        <div class="tax-assistant-access">
          <h3>1. Come accedi ai servizi pubblici?</h3>
          <p class="hint">Scegli il metodo che possiedi. L'accesso e l'inserimento dei codici avverranno esclusivamente sul sito ufficiale.</p>
          <div class="tax-assistant-methods" role="group" aria-label="Metodo di accesso">
            <button type="button" data-tax-method="SPID" aria-pressed="false">SPID</button>
            <button type="button" data-tax-method="CIE" aria-pressed="false">CIE</button>
            <button type="button" data-tax-method="CNS" aria-pressed="false">CNS</button>
          </div>
          <p class="tax-assistant-selected" aria-live="polite">Seleziona SPID, CIE o CNS per proseguire.</p>
          <a class="tax-assistant-open" href="${PORTAL_URL}" target="_blank" rel="noopener noreferrer">Apri l'area riservata dell'Agenzia delle Entrate ↗</a>
          <p class="tax-assistant-security">Non inserire mai SPID, PIN, password o codici OTP in TURNIGPG-SICUREZZA. L'app non accede al tuo Cassetto fiscale.</p>
        </div>
        <div class="tax-assistant-guide">
          <h3>2. Ti guido nei controlli</h3>
          <p class="hint">Apri una voce alla volta mentre consulti la precompilata sul portale.</p>
          <div class="tax-assistant-steps">
            ${GUIDE.map(([title, body], i) => `
              <details class="tax-assistant-step">
                <summary><span class="tax-assistant-number">${i + 1}</span><span>${title}</span></summary>
                <div class="tax-assistant-step-body"><p>${body}</p>
                  <label><input type="checkbox" data-tax-check="${i}"> Ho controllato questa sezione</label>
                </div>
              </details>`).join("")}
          </div>
        </div>
        <p class="tax-assistant-foot">L'assistente ti aiuta a capire cosa verificare. Eventuali correzioni, conferma e invio si effettuano direttamente sul portale dell'Agenzia delle Entrate.</p>
      </section>`;
  }

  function mount() {
    const page = document.getElementById("pg_consulente");
    if (!page || document.getElementById(ROOT_ID)) return;
    const workspace = document.getElementById("consultantWorkspace");
    if (!workspace || !workspace.parentNode) return;
    workspace.insertAdjacentHTML("afterend", cardMarkup());
    const root = document.getElementById(ROOT_ID);
    root.addEventListener("click", event => {
      const button = event.target.closest("[data-tax-method]");
      if (!button) return;
      root.querySelectorAll("[data-tax-method]").forEach(el => el.setAttribute("aria-pressed", String(el === button)));
      const method = button.dataset.taxMethod;
      root.querySelector(".tax-assistant-selected").textContent = "Hai scelto " + method + ". Ora apri l'area riservata e seleziona lo stesso metodo nella pagina ufficiale.";
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  const observer = new MutationObserver(() => mount());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("pageshow", mount);
})();