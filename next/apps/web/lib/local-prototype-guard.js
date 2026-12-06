export function requireConfiguredLocalApiAccess() {
  const localExplicitlyEnabled =
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS === "true";
  const apiToken = process.env.API_TOKEN;
  const configuredServerProxy = Boolean(process.env.API_BASE_URL && apiToken && apiToken.length >= 32);
  if (!localExplicitlyEnabled && !configuredServerProxy) {
    return Response.json(
      { error: "Accesso disabilitato: configura API_BASE_URL e un API_TOKEN robusto sul server, oppure abilita esplicitamente solo il prototipo locale." },
      { status: 503 }
    );
  }
  return null;
}
