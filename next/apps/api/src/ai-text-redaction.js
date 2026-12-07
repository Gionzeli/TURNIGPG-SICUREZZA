export function redactAiText(source, identifiers = []) {
  let output = String(source ?? "");
  for (const identifier of identifiers) {
    const needle = String(identifier ?? "").trim();
    if (!needle) continue;
    let lower = output.toLocaleLowerCase("it");
    const target = needle.toLocaleLowerCase("it");
    let index = lower.indexOf(target);
    while (index >= 0) {
      output = output.slice(0, index) + "[IDENTIFICATIVO OSCURATO]" + output.slice(index + needle.length);
      lower = output.toLocaleLowerCase("it");
      index = lower.indexOf(target, index + "[IDENTIFICATIVO OSCURATO]".length);
    }
  }

  // Redact common Italian personal and payment identifiers while retaining
  // dates, amounts, shift times and payroll labels needed for extraction.
  output = output.replace(/\b[A-Z]{6}\d{2}[A-EHLMPR-T][0-9]{2}[A-Z][0-9]{2}[A-Z][0-9]{3}[A-Z]\b/gi, "[CODICE FISCALE OSCURATO]");
  output = output.replace(/\bIT\d{2}[A-Z](?:\s?[0-9A-Z]){20,27}\b/gi, "[IBAN OSCURATO]");
  output = output.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL OSCURATA]");
  output = output.replace(/(?<!\d)(?:\+39[ .-]?)?(?:\d[ .-]?){8,12}(?!\d)/g, "[NUMERO TELEFONICO OSCURATO]");
  return output;
}
