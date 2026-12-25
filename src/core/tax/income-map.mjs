/* Modello puro della mappa delle entrate. Nessun accesso a rete o storage. */
export const INCOME_CATEGORIES = Object.freeze([
  { id: "employment", label: "Lavoro dipendente o assimilato", examples: "Datori di lavoro, contratti, collaborazioni assimilate" },
  { id: "pension", label: "Pensione o prestazioni", examples: "Pensioni, indennità e prestazioni" },
  { id: "self_employment", label: "Lavoro autonomo, professione o impresa", examples: "Attività professionali, impresa, partita IVA" },
  { id: "occasional", label: "Collaborazioni e altri compensi", examples: "Prestazioni occasionali, provvigioni, compensi" },
  { id: "property", label: "Immobili, terreni e locazioni", examples: "Fabbricati, terreni, affitti" },
  { id: "financial", label: "Interessi, dividendi e investimenti", examples: "Banche, broker, partecipazioni, investimenti" },
  { id: "foreign", label: "Redditi o attività all'estero", examples: "Lavoro, immobili, conti o investimenti esteri" },
  { id: "other", label: "Altri redditi o situazioni da chiarire", examples: "Entrate non classificate o di cui non conosci la categoria" }
]);
export const CATEGORY_RELEVANCE = Object.freeze(["unreviewed", "yes", "no", "unsure", "later"]);
const categoryIds = new Set(INCOME_CATEGORIES.map(item => item.id));
const cleanText = (value, max) => String(value ?? "").trim().slice(0, max);
export function createIncomeMap() {
  return {
    schemaVersion: 1,
    categories: Object.fromEntries(INCOME_CATEGORIES.map(({ id }) => [id, { relevance: "unreviewed", sources: [] }]))
  };
}
export function normalizeIncomeMap(value) {
  const clean = createIncomeMap();
  if (!value || typeof value !== "object" || !value.categories || typeof value.categories !== "object") return clean;
  for (const id of categoryIds) {
    const incoming = value.categories[id];
    if (!incoming || typeof incoming !== "object") continue;
    clean.categories[id].relevance = CATEGORY_RELEVANCE.includes(incoming.relevance) ? incoming.relevance : "unreviewed";
    if (Array.isArray(incoming.sources)) {
      clean.categories[id].sources = incoming.sources
        .filter(item => item && typeof item === "object" && typeof item.id === "string" && item.id.length <= 100)
        .map(item => ({
          id: item.id,
          label: cleanText(item.label, 100),
          payerOrInstitution: cleanText(item.payerOrInstitution, 120),
          notes: cleanText(item.notes, 300),
          status: "declared"
        }))
        .filter(item => item.label);
    }
  }
  return clean;
}
export function setCategoryRelevance(map, categoryId, relevance) {
  if (!categoryIds.has(categoryId)) throw new TypeError("Categoria reddituale non riconosciuta.");
  if (!CATEGORY_RELEVANCE.includes(relevance)) throw new TypeError("Stato della categoria non valido.");
  const next = normalizeIncomeMap(map);
  if (next.categories[categoryId].sources.length && relevance !== "yes") throw new TypeError("Rimuovi prima le fonti inserite per cambiare questa categoria.");
  next.categories[categoryId].relevance = relevance;
  return next;
}
export function addIncomeSource(map, categoryId, input, idFactory = defaultId) {
  if (!categoryIds.has(categoryId)) throw new TypeError("Categoria reddituale non riconosciuta.");
  const label = cleanText(input?.label, 100);
  if (!label) throw new TypeError("Inserisci un nome per questa fonte.");
  const next = normalizeIncomeMap(map);
  const source = {
    id: String(idFactory()),
    label,
    payerOrInstitution: cleanText(input?.payerOrInstitution, 120),
    notes: cleanText(input?.notes, 300),
    status: "declared"
  };
  if (next.categories[categoryId].sources.some(item => item.id === source.id)) throw new TypeError("Identificativo della fonte già presente.");
  next.categories[categoryId].sources.push(source);
  next.categories[categoryId].relevance = "yes";
  return next;
}
export function removeIncomeSource(map, categoryId, sourceId) {
  if (!categoryIds.has(categoryId)) throw new TypeError("Categoria reddituale non riconosciuta.");
  const next = normalizeIncomeMap(map);
  next.categories[categoryId].sources = next.categories[categoryId].sources.filter(item => item.id !== sourceId);
  if (next.categories[categoryId].sources.length === 0 && next.categories[categoryId].relevance === "yes") {
    next.categories[categoryId].relevance = "unreviewed";
  }
  return next;
}
function defaultId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "source-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
