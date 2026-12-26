/* Profili fiscali locali: separano i fascicoli sul dispositivo, senza account o sincronizzazione. */
const KEY = "turnigpg.taxProfiles.v1";
const ACTIVE_KEY = "turnigpg.taxProfiles.active";
const DEFAULT_ID = "personal-default";
const read = () => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "null");
    return Array.isArray(value) ? value.filter(item => item && typeof item.id === "string" && typeof item.name === "string") : [];
  } catch (_) { return []; }
};
const write = profiles => localStorage.setItem(KEY, JSON.stringify(profiles));
const makeId = () => globalThis.crypto?.randomUUID?.() || "profile-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
export function listTaxProfiles() {
  let profiles = read();
  if (!profiles.length) {
    profiles = [{ id: DEFAULT_ID, name: "Profilo personale", createdAt: new Date().toISOString() }];
    write(profiles);
  }
  return profiles;
}
export function getActiveTaxProfileId() {
  const profiles = listTaxProfiles();
  let active = localStorage.getItem(ACTIVE_KEY);
  if (!profiles.some(item => item.id === active)) {
    active = DEFAULT_ID;
    localStorage.setItem(ACTIVE_KEY, active);
  }
  return active;
}
export function setActiveTaxProfile(profileId) {
  if (!listTaxProfiles().some(item => item.id === profileId)) throw new TypeError("Profilo fiscale non trovato.");
  localStorage.setItem(ACTIVE_KEY, profileId);
  return profileId;
}
export function createTaxProfile(name) {
  const clean = String(name || "").trim().replace(/\\s+/g, " ").slice(0, 60);
  if (clean.length < 2) throw new TypeError("Inserisci un nome di almeno due caratteri.");
  const profiles = listTaxProfiles();
  if (profiles.some(item => item.name.toLocaleLowerCase("it") === clean.toLocaleLowerCase("it"))) throw new TypeError("Esiste già un profilo con questo nome.");
  const profile = { id: makeId(), name: clean, createdAt: new Date().toISOString() };
  profiles.push(profile);
  write(profiles);
  setActiveTaxProfile(profile.id);
  return profile;
}
