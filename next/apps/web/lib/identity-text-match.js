function normalizeIdentity(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("it-IT")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function checkIdentityTextPresence(expected, pages) {
  const normalizedExpected = normalizeIdentity(expected);
  if (!normalizedExpected || normalizedExpected.length < 4) return "not-checkable";
  const normalizedDocument = normalizeIdentity(
    (pages ?? []).map(page => page.extracted_text ?? "").join(" ")
  );
  return normalizedDocument.includes(normalizedExpected) ? "found" : "not-found";
}
