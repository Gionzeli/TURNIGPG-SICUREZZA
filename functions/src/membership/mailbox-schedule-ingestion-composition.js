import { createMailboxProviderAdapters } from "./mailbox-provider-adapters.js";
import { createMailboxProviderTokenResolver } from "./mailbox-provider-token-resolver.js";
import { createMailboxScheduleIngestionWorker } from "./mailbox-schedule-ingestion-worker.js";
import { createMailboxScheduleIngestionFirestoreAdapters } from "./mailbox-schedule-ingestion-firestore-adapters.js";

/**
 * Composition root for scheduled mailbox ingestion.
 * Intentionally not exported as a Firebase trigger. Enablement is explicit and
 * the caller must supply a server token resolver (or explicit provider adapters)
 * and trusted ingestion dependencies. OAuth credentials remain outside this composition.
 */
export function createMailboxScheduleIngestionComposition({
  enabled = false,
  db, leaseService, connectionRefForConnection, leaseRefForConnection,
  providerAdapters, getAccessToken, tokenLifecycle, loadProviderOAuthConfig, fetchImpl, ingestMessage, now = () => Date.now(), pollIntervalMs
}) {
  if (enabled !== true) {
    return Object.freeze({
      enabled: false,
      async run() { const error = new Error("Mailbox scheduled ingestion is disabled."); error.code = "failed-precondition"; throw error; },
      async initializePollingState() { const error = new Error("Mailbox scheduled ingestion is disabled."); error.code = "failed-precondition"; throw error; }
    });
  }
  if ((!providerAdapters && typeof getAccessToken !== "function" &&
       !(tokenLifecycle && typeof loadProviderOAuthConfig === "function")) ||
      typeof ingestMessage !== "function") {
    throw new TypeError("Enabled mailbox ingestion requires provider adapters or a server token lifecycle, plus an ingestion handler.");
  }
  const adapters = createMailboxScheduleIngestionFirestoreAdapters({
    db, leaseService, connectionRefForConnection, leaseRefForConnection, now, pollIntervalMs
  });
  const tokenResolver = getAccessToken ?? (tokenLifecycle && typeof loadProviderOAuthConfig === "function"
    ? createMailboxProviderTokenResolver({
      loadConnection: adapters.loadConnection, tokenLifecycle, loadProviderOAuthConfig
    }) : null);
  const providers = providerAdapters ?? (tokenResolver
    ? createMailboxProviderAdapters({ getAccessToken: tokenResolver, fetchImpl }) : null);
  if (!providers || typeof providers !== "object" || typeof ingestMessage !== "function") {
    throw new TypeError("Enabled mailbox ingestion requires concrete provider adapters or a server token lifecycle, plus an ingestion handler.");
  }
  const worker = createMailboxScheduleIngestionWorker({
    ...adapters,
    providerAdapters: providers, ingestMessage, now
  });
  return Object.freeze({
    enabled: true,
    run: worker.run,
    initializePollingState: adapters.initializePollingState
  });
}
