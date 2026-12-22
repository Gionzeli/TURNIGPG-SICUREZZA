/**
 * Ricerca documentale deterministica per il Consulente HV17.
 * Prima cerca nell'archivio locale; se la risposta non è sufficiente,
 * prepara ricerche web mirate su fonti ufficiali. Nessun agente AI/API key.
 */
import { DOCUMENT_LEARNING_ARCHIVE } from "../../../document-learning-archive.js";

function normalize(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function tokens(value) {
  return normalize(value).split(/[^a-z0-9]+/).filter(token => token.length > 2);
}
export function searchHv17Archive({ query = "", section = null, level = null, date = null, article = null } = {}) {
  const archive = DOCUMENT_LEARNING_ARCHIVE;
  const rules = archive.knowledgeBase?.rules || [];
  const sourceRegister = archive.sourceRegister || archive.knowledgeBase?.sourceRegister || [];
  const repository = archive.repositoryArchive || {};
  const documents = [
    ...(Array.isArray(repository.primaryDocuments) ? repository.primaryDocuments : []),
    ...(Array.isArray(repository.supportingSources) ? repository.supportingSources : []),
    ...(Array.isArray(repository.supportingDocuments) ? repository.supportingDocuments : [])
  ];
  const queryTokens = new Set(tokens([query, article].filter(Boolean).join(" ")));
  const scoreOf = value => tokens(value).reduce((sum, token) => sum + (queryTokens.has(token) ? 1 : 0), 0);
  const ruleResults = rules.map(rule => {
    const score = scoreOf([rule.id, rule.topic, rule.article, rule.scope, rule.condition, rule.rule, rule.guardrail, rule.status].filter(Boolean).join(" "));
    const dateOk = (!date || (!rule.effectiveFrom || date >= rule.effectiveFrom) && (!rule.effectiveTo || date <= rule.effectiveTo));
    const sectionText = normalize([rule.scope, rule.topic].filter(Boolean).join(" "));
    const sectionOk = !section || !/(gpg|fiduciari|portierato|sicurezza)/.test(sectionText) ||
      (section === "gpg" ? /gpg|tecnico-operativo|vigilanza privata/.test(sectionText) :
       section === "security" ? /fiduciari|sicurezza/.test(sectionText) : /portierato|fiduciari/.test(sectionText));
    const levelOk = !level || !rule.levels || rule.levels.includes(String(level));
    return { rule, score, applicable: dateOk && sectionOk && levelOk };
  }).filter(item => item.applicable && (queryTokens.size === 0 || item.score > 0))
    .sort((a,b) => b.score - a.score);
  const sourceResults = sourceRegister.map(source => ({
    kind: "source", id: source.id, title: source.type || source.publisher || source.id,
    publisher: source.publisher || null, url: source.url || null, use: source.use || null,
    score: scoreOf([source.id, source.publisher, source.type, source.use].filter(Boolean).join(" "))
  })).filter(item => queryTokens.size === 0 || item.score > 0).sort((a,b) => b.score-a.score);
  const documentResults = documents.map(document => ({
    kind: "document", id: document.id, title: document.title || document.id,
    date: document.date || null, path: document.path || null, url: document.url || null,
    status: document.status || null,
    score: scoreOf([document.id, document.title, document.date, document.path].filter(Boolean).join(" "))
  })).filter(item => queryTokens.size === 0 || item.score > 0).sort((a,b) => b.score-a.score);
  const results = [
    ...ruleResults.map(({rule,score}) => ({
      kind: "rule", id: rule.id, article: rule.article || null, topic: rule.topic || null,
      condition: rule.condition || null, formula: rule.formula || null,
      amount: rule.amount || rule.amounts || null, status: rule.status || null,
      source: rule.source || null, sources: rule.sources || [], score
    })),
    ...sourceResults,
    ...documentResults
  ].sort((a,b) => b.score-a.score);
  return {
    archiveId: archive.id,
    archiveVersion: archive.version,
    searched: true,
    query, section, level, date,
    searchedCollections: ["knowledgeBase.rules", "sourceRegister", "repositoryArchive.primaryDocuments", "repositoryArchive.supportingSources", "repositoryArchive.supportingDocuments", "manifest", "catalog"],
    archiveLocations: {
      manifestUrl: repository.manifestUrl || null,
      catalogUrl: repository.catalogUrl || null,
      primaryFolderUrl: repository.primaryFolderUrl || null,
      supportingFolderUrl: repository.supportingFolderUrl || null
    },
    results,
    ruleResults: ruleResults.map(({rule,score}) => ({ id: rule.id, article: rule.article || null, topic: rule.topic || null, status: rule.status || null, source: rule.source || null, score })),
    status: results.length ? "archive_matches_found" : "archive_no_match",
    externalResearchRequired: ruleResults.length === 0 || ruleResults.some(item => /discord|da confermare|incompleto/i.test(item.rule.status || ""))
  };
}
export function buildHv17InternetResearchLinks({ query = "", article = "", section = "", date = "" } = {}) {
  const terms = [query, article, "CCNL HV17", section, date].filter(Boolean).join(" ");
  const encoded = encodeURIComponent(terms);
  const officialQuery = encodeURIComponent([terms, "site:cnel.it OR site:normattiva.it OR site:gazzettaufficiale.it"].join(" "));
  return [
    { id: "official_sources", label: "Fonti istituzionali", url: "https://www.google.com/search?q=" + officialQuery },
    { id: "cnel", label: "Archivio contratti CNEL", url: "https://www.google.com/search?q=" + encodeURIComponent(terms + " site:cnel.it") },
    { id: "normattiva", label: "Normattiva", url: "https://www.google.com/search?q=" + encodeURIComponent(terms + " site:normattiva.it") },
    { id: "gazzetta", label: "Gazzetta Ufficiale", url: "https://www.google.com/search?q=" + encodeURIComponent(terms + " site:gazzettaufficiale.it") },
    { id: "sector_sources", label: "Fonti sindacali e di settore", url: "https://www.google.com/search?q=" + encodeURIComponent(terms + " Filcams Fisascat vigilanza privata") },
    { id: "bing", label: "Ricerca web alternativa", url: "https://www.bing.com/search?q=" + encoded }
  ];
}
export function createHv17ArchiveSourceRecord({ id, title, publisher, url, documentDate, effectiveFrom, effectiveTo = null, section = null, article = null, summary, status = "pending_review", sha256 = null } = {}) {
  if (![id,title,publisher,url,documentDate,summary].every(value => typeof value === "string" && value.trim())) {
    throw new TypeError("id, title, publisher, url, documentDate e summary sono obbligatori");
  }
  if (!/^https:\/\//.test(url)) throw new TypeError("La fonte deve usare HTTPS");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate) || (effectiveFrom && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) || (effectiveTo && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveTo))) {
    throw new TypeError("Date della fonte non valide");
  }
  return Object.freeze({ id, title, publisher, url, documentDate, effectiveFrom: effectiveFrom || documentDate, effectiveTo, section, article, summary, status, sha256, verifiedAt: null, importedAt: new Date().toISOString().slice(0,10) });
}
