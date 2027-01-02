/* Turni GPG/sicurezza — cache PWA. La lettura dei documenti avviene localmente con PDF.js e OCR italiano. */
const CACHE_PREFIX = "turnigpg-tg-v";
const VERSION = CACHE_PREFIX + "3.857-turni-image-copy-1";
const ASSETS = ["./","index.html","firebase-config.js","favicon.ico","manifest.webmanifest","manifest-gpg.webmanifest","manifest-sicurezza.webmanifest","manifest-portierato.webmanifest","manifest-gpg.webmanifest?v=3.857","manifest-sicurezza.webmanifest?v=3.857","manifest-portierato.webmanifest?v=3.857","install-gpg.html","install-sicurezza.html","install-portierato.html","install-gpg.html?v=3.857","install-sicurezza.html?v=3.857","install-portierato.html?v=3.857","icon-gpg.svg","icon-sicurezza.svg","icon-portierato.svg","icon-gpg.svg?v=3.857","icon-sicurezza.svg?v=3.857","icon-portierato.svg?v=3.857","icon-gpg-192.png?v=3.857","icon-gpg-512.png?v=3.857","icon-sicurezza-192.png?v=3.857","icon-sicurezza-512.png?v=3.857","icon-portierato-192.png?v=3.857","icon-portierato-512.png?v=3.857","updates.json","data/professional-news.json","document-learning-archive.js","src/core/payroll/consultant-training-manual.mjs","src/core/payroll/consultant-knowledge-retrieval.mjs","src/ui/legacy-migration-page.js?v=2","src/ui/tax-assistant-page.js?v=4","src/core/tax/income-map.mjs","src/core/tax/income-map-storage.mjs","src/core/tax/tax-case.mjs","src/core/tax/tax-case-storage.mjs","src/core/tax/tax-profile-storage.mjs","src/core/tax/tax-document.mjs","src/core/tax/tax-document-storage.mjs","src/ui/tax-document-vault.js","src/core/tax/tax-document-reader.mjs","src/core/tax/tax-document-review-storage.mjs","src/ui/shift-calendar-export.js","src/ui/document-calendar-export.js?v=3.857","src/ui/dsm-canonical-account-bridge.js","src/ui/dsm-canonical-account-bootstrap.js","src/ui/dsm-membership-invite-page.js","src/ui/dsm-core-workspace.js","src/ui/shift-page.js","src/ui/history-page.js","src/ui/history-viewer.js","src/ui/history-csv-export.js","src/core/account/account-context.js","src/core/account/account-guard.js","src/core/account/account-lifecycle-coordinator.js","src/core/account/account-lifecycle-cross-tab.js","src/core/database/create-dsm-session.js","src/core/database/database-errors.js","src/core/database/database-schema.js","src/core/database/database-transactions.js","src/core/database/database.js","src/core/database/index.js","src/core/legacy/legacy-read-adapter.js","src/core/repositories/absence-repository.js","src/core/repositories/base-repository.js","src/core/repositories/history-repository.js","src/core/repositories/migration-job-repository.js","src/core/repositories/profile-repository.js","src/core/repositories/quarantine-repository.js","src/core/repositories/settings-repository.js","src/core/repositories/shift-repository.js","src/core/services/absence-service.js","src/core/services/history-service.js","src/core/services/legacy-shift-import-service.js","src/core/services/profile-service.js","src/core/services/service-validation.js","src/core/services/shift-service.js","./src/core/services/payroll-meal-voucher-unit.mjs?v=3.857","src/core/payroll/shift-attendance-reconciliation.mjs?v=3.857","src/core/payroll/labour-consultant-engine.mjs?v=3.857","src/core/payroll/progressive-base-accrual.mjs?v=3.857","src/core/payroll/hv17-6-1-1-overtime.mjs?v=3.857","src/core/payroll/hv17-gpg-fixed-allowances.mjs?v=3.857","src/core/payroll/hv17-gpg-paid-pauses.mjs","src/core/payroll/hv17-monthly-supplements.mjs","src/core/payroll/hv17-gpg-service-classification.mjs?v=3.857","src/core/payroll/rule-catalog.mjs?v=3.857","src/core/payroll/payroll-document-archive.mjs?v=3.857","src/core/payroll/payroll-document-requests.mjs","src/core/payroll/payroll-ledger-adapter.mjs","src/core/payroll/payroll-line-classifier.mjs?v=3.857","src/core/payroll/payroll-absence-evidence.mjs?v=3.857","src/core/payroll/hv17-monthly-fixed-entitlement.mjs?v=3.857","src/core/payroll/payroll-ledger.mjs","src/core/payroll/shift-premium-engine.mjs","src/core/payroll/shift-premium-engine.mjs?v=3.857","src/storage/skill-document-store.mjs","firebase-client.js","firebase-auth-operations.js","firebase-auth-session-guard.js","src/core/payroll/consultant-shift-source-merge.mjs?v=3.857","src/core/payroll/consultant-payroll-month-supplement.mjs?v=3.857","src/adapters/firebase/firebase-auth-adapter.js","favicon-32.png","icon-192.png","icon-512.png","icon.svg","local-document-reader.js?v=3.857","shift-document-reader.js?v=3.857-turni-image-copy-1","firebase-ui-v3-13.js?v=2.3.12","src/core/payroll/salary-reference.mjs?v=3.857","src/core/payroll/hv17-gpg-premium-allocation.mjs?v=3.857","src/core/payroll/expected-vs-paid.mjs?v=3.857","src/core/payroll/hv17-salary-tables.mjs?v=3.857","src/core/payroll/hv17-gpg-economic-rules.mjs?v=3.857","src/core/payroll/gpg-rest-cycle.mjs?v=3.857","src/core/payroll/gpg-six-plus-one-plus-one-cycle.mjs?v=3.857","src/core/payroll/hv17-worked-weekly-rest.mjs?v=3.857","src/core/payroll/payroll-tax-summary.mjs?v=3.857","src/core/payroll/inps-contribution-calculation.mjs?v=3.857","src/core/payroll/tax-rules-2026.mjs?v=3.857","src/core/payroll/payroll-quantity-evidence.mjs?v=3.857","src/core/payroll/payroll-rest-quantity-evidence.mjs?v=3.857","src/core/payroll/payroll-shift-evidence.mjs?v=3.857","./src/core/payroll/payroll-document-archive.mjs?v=3.857","./src/core/payroll/payroll-document-requests.mjs?v=3.857","./src/core/payroll/payroll-ledger-adapter.mjs?v=1","./src/core/payroll/shift-premium-engine.mjs?v=1","./src/core/payroll/hv17-6-1-1-overtime.mjs?v=1","./src/core/payroll/labour-consultant-engine.mjs?v=3.857","./src/core/payroll/consultant-payroll-month-supplement.mjs?v=3.857","./src/core/payroll/consultant-shift-source-merge.mjs?v=3.857","./src/core/payroll/payroll-ledger-adapter.mjs?v=3.857","./src/core/payroll/payroll-line-classifier.mjs?v=3.857","./src/core/payroll/payroll-absence-evidence.mjs?v=3.857","./src/core/payroll/shift-attendance-reconciliation.mjs?v=3.857","src/core/payroll/salary-reference.mjs","src/core/payroll/hv17-gpg-premium-allocation.mjs","src/core/payroll/hv17-6-1-1-overtime.mjs","src/core/payroll/shift-attendance-reconciliation.mjs","src/core/payroll/rule-catalog.mjs","src/core/payroll/expected-vs-paid.mjs","src/core/payroll/hv17-salary-tables.mjs","src/core/payroll/hv17-gpg-economic-rules.mjs","src/core/payroll/hv17-gpg-fixed-allowances.mjs","src/core/payroll/hv17-gpg-service-classification.mjs","src/core/payroll/gpg-rest-cycle.mjs","src/core/payroll/gpg-six-plus-one-plus-one-cycle.mjs","src/core/payroll/hv17-worked-weekly-rest.mjs","src/core/payroll/payroll-tax-summary.mjs","src/core/payroll/inps-contribution-calculation.mjs","src/core/payroll/tax-rules-2026.mjs","src/core/payroll/payroll-quantity-evidence.mjs","src/core/payroll/payroll-rest-quantity-evidence.mjs","src/core/payroll/payroll-shift-evidence.mjs","src/core/payroll/payroll-line-classifier.mjs","src/core/payroll/payroll-absence-evidence.mjs","src/core/payroll/hv17-monthly-fixed-entitlement.mjs","src/core/privacy/ocr-layout.mjs"];
const INSTALL_FETCH_ATTEMPTS = 3;

async function fetchAssetWithRetry(asset) {
  let lastError;
  for (let attempt = 1; attempt <= INSTALL_FETCH_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(asset, { cache: "reload" });
      if (response.ok) return response;
      const error = new Error("Asset non disponibile (" + response.status + "): " + asset);
      // Gli errori 4xx definitivi non migliorano con un nuovo tentativo.
      if (response.status < 500 && response.status !== 408 && response.status !== 429) {
        error.retryable = false;
        throw error;
      }
      lastError = error;
    } catch (error) {
      lastError = error;
      if (error && error.retryable === false) throw error;
      // Gli errori di rete sono transitori per definizione: ritenta.
    }
    if (attempt < INSTALL_FETCH_ATTEMPTS) {
      await new Promise(resolve => setTimeout(resolve, 250 * attempt));
    }
  }
  throw lastError || new Error("Download non riuscito: " + asset);
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    try {
      await cache.addAll(["./","index.html","updates.json"]);
      const results = await Promise.allSettled(
        ASSETS.filter(asset => !["./","index.html","updates.json"].includes(asset)).map(async asset => {
          const response = await fetchAssetWithRetry(asset);
          await cache.put(asset, response);
        })
      );
      const failed = results.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
      // La nuova versione può attendere l'attivazione solo dopo il precache completo.
      await self.skipWaiting();
    } catch (error) {
      // Elimina esclusivamente la cache della versione in installazione.
      // La cache della versione attiva resta intatta.
      await caches.delete(VERSION);
      throw error;
    }
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => (key.startsWith(CACHE_PREFIX) && key !== VERSION) || key === "turnigpg-qwen-model-v1")
      .map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const save = response => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(VERSION).then(cache => cache.put(request, copy));
    }
    return response;
  };
  // Le pagine installer devono essere servite direttamente da GitHub Pages:
  // non consentire al fallback offline della PWA di sostituirle con index.html.
  const isRoleInstaller = ["/install-gpg.html", "/install-sicurezza.html", "/install-portierato.html"].some(path => url.pathname.endsWith(path));
  if (request.mode === "navigate" && isRoleInstaller) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request, { cache: "no-store" }).then(save)
      .catch(() => caches.open(VERSION).then(cache => cache.match(request)
        .then(hit => hit || cache.match(new URL("index.html", self.registration.scope).href)))));
    return;
  }
  if (url.pathname.endsWith("/professional-news.json")) {
    event.respondWith(fetch(request, { cache: "no-store" }).then(save)
      .catch(() => caches.open(VERSION).then(cache => cache.match(request))));
    return;
  }
  if (url.pathname.endsWith("/updates.json")) {
    event.respondWith(fetch(request, { cache: "no-store" }).then(save)
      .catch(() => caches.open(VERSION).then(cache => cache.match(request))));
    return;
  }
  event.respondWith(caches.open(VERSION).then(cache => cache.match(request)
    .then(hit => hit || fetch(request).then(save))));
});
