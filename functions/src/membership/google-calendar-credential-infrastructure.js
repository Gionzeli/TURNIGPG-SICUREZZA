import {createGoogleCalendarSecretManagerTokenCasBackend} from "./google-calendar-secret-manager-cas-backend.js";
import {createGoogleCalendarTokenFirestoreLeaseService} from "./google-calendar-token-firestore-lease-service.js";
import {createGoogleCalendarVaultOperationJournalFirestoreAdapter} from "./google-calendar-vault-operation-journal-firestore-adapter.js";
import {createGoogleCalendarSecretResourceMappers} from "./google-calendar-secret-resource-mappers.js";
import {createGoogleCalendarInitialCredentialVault} from "./google-calendar-initial-credential-vault.js";
import {createGoogleCalendarTokenLifecycleVaultAdapter} from "./google-calendar-token-lifecycle-vault-adapter.js";

/**
 * Assembles the Calendar-only Firestore/Secret Manager credential boundary.
 * All clients are injected so tests can use emulators/fakes and production
 * wiring can supply Admin Firestore plus the Secret Manager v1 client.
 * This factory creates no cloud resources until ensureSecretForConnection is
 * explicitly invoked by the authorized OAuth persistence flow.
 */
export function createGoogleCalendarCredentialInfrastructure({
 firestore,secretManager,projectId,now=()=>Date.now(),
 createLeaseOwnerId,createCredentialId
}){
 if(!firestore||typeof firestore.doc!=="function"||typeof firestore.runTransaction!=="function"||
  !secretManager||typeof secretManager.getSecret!=="function"||
  typeof secretManager.createSecret!=="function"||
  typeof secretManager.accessSecretVersion!=="function"||
  typeof secretManager.addSecretVersion!=="function"||
  typeof secretManager.destroySecretVersion!=="function")
  throw new TypeError("Google Calendar credential infrastructure clients are incomplete.");

 const leaseService=createGoogleCalendarTokenFirestoreLeaseService({
  firestore,now,...(createLeaseOwnerId?{createOwnerId:createLeaseOwnerId}:{})
 });
 const operationJournal=createGoogleCalendarVaultOperationJournalFirestoreAdapter({firestore,now});
 const resourceMappers=createGoogleCalendarSecretResourceMappers({projectId,firestore,secretManager});
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({
  secretManager,firestore,
  secretNameForRef:resourceMappers.secretNameForRef,
  pointerRefForRef:resourceMappers.pointerRefForRef,
  leaseRefForConnection:leaseService.leaseRefForConnection,
  operationJournal,now
 });
 const initialCredentialVault=createGoogleCalendarInitialCredentialVault({
  backend,...(createCredentialId?{createId:createCredentialId}:{})
 });
 const tokenLifecycleVault=createGoogleCalendarTokenLifecycleVaultAdapter({backend});

 return Object.freeze({
  leaseService,operationJournal,resourceMappers,backend,
  initialCredentialVault,tokenLifecycleVault,
  ensureSecretForConnection:resourceMappers.ensureSecretForConnection
 });
}
