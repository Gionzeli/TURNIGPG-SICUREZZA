export function requireLocalPrototypeAccess() {
  const explicitlyEnabled = process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS === "true";
  if (process.env.NODE_ENV === "production" || !explicitlyEnabled) {
    return Response.json(
      { error: "Accesso disabilitato: il prototipo senza login è consentito solo in locale con abilitazione esplicita." },
      { status: 503 }
    );
  }
  return null;
}
