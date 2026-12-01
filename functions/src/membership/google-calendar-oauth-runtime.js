import {createGoogleCalendarCredentialInfrastructure} from "./google-calendar-credential-infrastructure.js";
import {createGoogleCalendarCanonicalActorAuthorizer} from "./google-calendar-canonical-actor-authorizer.js";
import {createGoogleCalendarOAuthTransactionFirestoreStore} from "./google-calendar-oauth-transaction-firestore-store.js";
import {createGoogleCalendarConnectionFirestoreStore} from "./google-calendar-connection-firestore-store.js";
import {createGoogleCalendarOAuthConnectionComposition} from "./google-calendar-oauth-connection-composition.js";
import {createMailboxOAuthTokenExchange} from "./mailbox-oauth-token-exchange.js";
import {createGoogleCalendarOAuthConfigLoader} from "./google-calendar-oauth-config-loader.js";
import {createGoogleCalendarSecretManagerClient} from "./google-calendar-secret-manager-client.js";

/**
 * Server-only production composition root for Google Calendar OAuth.
 *
 * Firebase Admin Firestore, Secret Manager client, verified membership/email
 * resolvers and secret-backed OAuth configuration are injected by the runtime.
 * Constructing this factory creates no cloud resources and exports no HTTPS
 * endpoint. The caller must deliberately expose handlers only after deployment
 * configuration, IAM, emulator and security checks have passed.
 */
export function createGoogleCalendarOAuthRuntime({
 firestore,secretManager: suppliedSecretManager,projectId,verifyToken,
 oauthClientId,oauthRedirectUri,oauthClientSecretVersionName,
 loadVerifiedMemberEmail,fetchImpl,
 now=()=>Date.now(),createLeaseOwnerId,createCredentialId,
 createConnectionId,createOperationId
}){
 if(typeof verifyToken!=="function"||
  typeof oauthClientId!=="string"||typeof oauthRedirectUri!=="string"||
  typeof oauthClientSecretVersionName!=="string"||
  typeof loadVerifiedMemberEmail!=="function"||typeof fetchImpl!=="function")
  throw new TypeError("Google Calendar OAuth runtime identity and configuration dependencies are required.");

 const secretManager=suppliedSecretManager ?? createGoogleCalendarSecretManagerClient();
 const actorAuthorizer=createGoogleCalendarCanonicalActorAuthorizer({firestore,now});
 const oauthConfigLoader=createGoogleCalendarOAuthConfigLoader({
  secretManager,clientId:oauthClientId,redirectUri:oauthRedirectUri,
  clientSecretVersionName:oauthClientSecretVersionName
 });
 const infrastructure=createGoogleCalendarCredentialInfrastructure({
  firestore,secretManager,projectId,now,
  ...(createLeaseOwnerId?{createLeaseOwnerId}:{}),
  ...(createCredentialId?{createCredentialId}:{})
 });
 const transactionStore=createGoogleCalendarOAuthTransactionFirestoreStore({firestore,now});
 const connectionStore=createGoogleCalendarConnectionFirestoreStore({firestore,now});
 const tokenExchange=createMailboxOAuthTokenExchange({fetchImpl});
 const composition=createGoogleCalendarOAuthConnectionComposition({
  verifyToken,authorizeActor:actorAuthorizer.authorizeActor,transactionStore,connectionStore,
  leaseService:infrastructure.leaseService,
  initialCredentialVault:infrastructure.initialCredentialVault,
  backend:infrastructure.backend,
  ensureSecretForConnection:infrastructure.ensureSecretForConnection,
  tokenExchange,loadProviderOAuthConfig:oauthConfigLoader.loadProviderOAuthConfig,
  loadVerifiedMemberEmail,fetchImpl,now,
  ...(createConnectionId?{createConnectionId}:{}),
  ...(createOperationId?{createOperationId}:{})
 });
 return Object.freeze({
  handlers:composition.handlers,
  infrastructure,
  transactionStore,
  connectionStore,
  composition
 });
}
