export function requireConfiguredLocalApiAccess() {
  // Until end-user authentication and per-document authorization exist,
  // never expose the shared-token proxy from a production deployment.
  const localExplicitlyEnabled =
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS === "true";
  if (!localExplicitlyEnabled) {
    return Response.json(
      { error: "Proxy documenti disabilitato: manca autenticazione utente e autorizzazione per singolo documento. Abilitazione ammessa solo in sviluppo locale." },
      { status: 503 }
    );
  }
  return null;
}
