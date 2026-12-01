import {createGoogleCalendarShiftOutboxFirestoreAdapter} from "./google-calendar-shift-outbox-firestore-adapter.js";
import {createGoogleCalendarShiftOutboxWorker} from "./google-calendar-shift-outbox-worker.js";
import {createGoogleCalendarShiftWorkerFirestoreAdapters} from "./google-calendar-shift-worker-firestore-adapters.js";
import {createGoogleCalendarOutboxDispatcher} from "./google-calendar-outbox-dispatcher.js";
import {createGoogleCalendarTokenLifecycleCoordinator} from "./google-calendar-token-lifecycle-coordinator.js";
import {createMailboxOAuthRefreshService} from "./mailbox-oauth-refresh-service.js";
import {createGoogleCalendarApiClient} from "./google-calendar-api-client.js";
import {createGoogleCalendarConnectionFirestoreStore} from "./google-calendar-connection-firestore-store.js";
import {createGoogleCalendarRevocationReconciler,createGoogleCalendarRevocationDispatcher} from "./google-calendar-revocation-reconciler.js";

/**
 * Server-only Calendar background-worker composition. Reuses the exact same
 * credential infrastructure as OAuth provisioning. The OAuth client secret
 * resolver is injected and must read managed server configuration; it is
 * never accepted from Firestore or a callable payload.
 *
 * No scheduler, account enumerator or public endpoint is created here. A
 * separately reviewed scheduled trigger must enumerate only trusted active
 * accounts and call dispatcher.dispatchAccount with bounded batches.
 */
export function createGoogleCalendarWorkerRuntime({
 firestore,credentialInfrastructure,loadOAuthClientSecret,fetchImpl,
 now=()=>Date.now(),maxBatchSize=25,maxRevocationBatchSize=25
}){
 if(!firestore||typeof firestore.doc!=="function"||
  !credentialInfrastructure?.tokenLifecycleVault||
  !credentialInfrastructure?.leaseService||
  !credentialInfrastructure?.operationJournal||
  typeof loadOAuthClientSecret!=="function"||typeof fetchImpl!=="function")
  throw new TypeError("Google Calendar worker runtime dependencies are incomplete.");

 const outbox=createGoogleCalendarShiftOutboxFirestoreAdapter({firestore,now});
 const connectionStore=createGoogleCalendarConnectionFirestoreStore({firestore,now});
 const adapters=createGoogleCalendarShiftWorkerFirestoreAdapters({firestore});
 const refreshService=createMailboxOAuthRefreshService({fetchImpl});
 const tokenLifecycle=createGoogleCalendarTokenLifecycleCoordinator({
  vault:credentialInfrastructure.tokenLifecycleVault,
  refreshService,leaseService:credentialInfrastructure.leaseService,
  operationJournal:credentialInfrastructure.operationJournal,now
 });
 const calendarApi=createGoogleCalendarApiClient({fetchImpl});
 const worker=createGoogleCalendarShiftOutboxWorker({
  outbox,loadActiveConnection:adapters.loadActiveConnection,
  loadCurrentShiftState:adapters.loadCurrentShiftState,
  loadOAuthClientSecret,tokenLifecycle,calendarApi
 });
 const dispatcher=createGoogleCalendarOutboxDispatcher({outbox,worker,maxBatchSize});
 const revocationReconciler=createGoogleCalendarRevocationReconciler({
  connectionStore,leaseService:credentialInfrastructure.leaseService,backend:credentialInfrastructure.backend
 });
 const revocationDispatcher=createGoogleCalendarRevocationDispatcher({
  connectionStore,reconciler:revocationReconciler,maxBatchSize:maxRevocationBatchSize
 });
 return Object.freeze({outbox,adapters,refreshService,tokenLifecycle,calendarApi,worker,dispatcher,
  connectionStore,revocationReconciler,revocationDispatcher});
}
