# Google Calendar sync — repository audit and implementation plan

Date: 2026-12-01
Base: main at d537b31f185d359a5b1cc33351248b2db8a9e454
Branch: feature/google-calendar-sync-v2

## Executive result

The repository already contains a substantial, tested server-side OAuth foundation for Google Gmail and Microsoft Graph mailbox connections. It is not correct to say that OAuth was never implemented.

The existing OAuth foundation is not yet a Google Calendar integration:
- Google consent is currently requested for Gmail read-only access, not Calendar events.
- The current mailbox OAuth composition is personal-mailbox-specific.
- Mailbox OAuth callable endpoints are explicitly disabled and are not exported from functions/src/index.js.
- The Functions package and README describe an isolated Firebase Emulator scaffold. They explicitly prohibit connecting it to a real Firebase project or deploying it.
- No production Calendar callback, Calendar event API adapter, shift-to-event mapping, sync queue, or Calendar sync UI is wired.
- Repository inspection cannot establish whether the Google Cloud OAuth consent screen/client configuration was separately completed in the Cloud Console. No credentials or secrets are present in the repository, as expected.

## Existing work to preserve and reuse

### OAuth protocol and security primitives

- mailbox-oauth-authorization-url-builder.js: fixed Google authorization endpoint, HTTPS redirect validation, state, PKCE S256, offline access and consent prompt. Current Google scope is Gmail read-only.
- mailbox-oauth-transaction-service.js: one-time, actor/account/provider-bound OAuth state and PKCE verifier transaction.
- mailbox-oauth-token-exchange.js: server-side authorization-code exchange against fixed provider endpoints.
- mailbox-oauth-grant-service.js: consumes transaction, loads canonical verified member email, exchanges code, verifies provider identity, returns token material.
- mailbox-oauth-refresh-service.js: server-side refresh-token exchange and rotation handling.
- mailbox-owner-identity-verifier.js: verifies Google/Microsoft mailbox identity against canonical member email.
- mailbox-credential-vault.js: vault adapter boundary; it is currently mailbox-namespaced and only accepts Gmail/Microsoft mailbox providers.
- google-secret-manager-token-cas-backend.js: Google Secret Manager version storage with Firestore compare-and-swap pointer and operation-journal protections.
- Mailbox connection lifecycle, lease, refresh, revocation and cleanup services, plus extensive synthetic/unit/emulator tests.

These modules are reusable design and security foundations, but must not be blindly wired into Calendar: provider scopes, connection ownership, token namespace, revocation lifecycle and API operations need explicit Calendar-specific boundaries.

### Existing turn/calendar export

The working local .ics export remains untouched:
- stable event UID and sequence handling;
- Europe/Rome timezone;
- 60/15-minute alarms;
- batch export of active/future shifts;
- local anti-duplicate state;
- manual import to Samsung/Google Calendar.

This remains the fallback until automatic sync is deployed and verified.

## Missing Calendar-specific pieces

1. A distinct Google Calendar OAuth authorization profile using the minimum required Calendar scope (prefer https://www.googleapis.com/auth/calendar.events), without silently broadening Gmail permissions.
2. Calendar connection records and secure token storage/retrieval/revocation. Reuse Secret Manager/CAS primitives only through a Calendar-specific namespace and authorization boundary.
3. Production-eligible HTTPS OAuth start and callback endpoints with Firebase ID-token verification, canonical actor authorization, one-time state/PKCE, CSRF protections, and strict redirect allow-list.
4. Calendar identity verification and account ownership binding.
5. Google Calendar API adapter for create/update/delete/get, pagination where needed, bounded retries, rate-limit handling and token refresh.
6. Stable local shift ID to Google event ID mapping, idempotent upsert, event fingerprint/revision handling and safe deletion semantics.
7. Durable sync queue/outbox with retry, lease/fencing, offline recovery and observable terminal errors.
8. User-facing connect/disconnect/status controls and explicit consent/reconnect/error states. Do not expose a connect button before the backend is actually ready.
9. Production Firebase deployment configuration, secret provisioning, security review, privacy/retention policy and a non-production end-to-end OAuth test.
10. Integration tests proving repeated sync does not create duplicates, edits update the same event, deletion follows an explicit policy, expired/revoked tokens fail safely, and existing .ics export is unchanged.

## Deployment and configuration finding

The current functions/README.md, functions/package.json and functions/firebase.json describe an emulator-only backend scaffold. functions/src/index.js exports existing membership/authorization callables, but reports mailboxCallableEndpointsEnabled: false; it does not export mailbox OAuth or Calendar endpoints. The repository has no production deploy workflow/configuration for this backend.

Therefore:
- do not deploy the current Functions scaffold;
- do not add OAuth client secrets to GitHub or browser code;
- do not change Firestore rules to expose private data;
- do not change the existing shift storage or calendar export behavior;
- do not claim that OAuth consent is active in Google Cloud until it is verified in the owner's Cloud Console.

## Implementation sequence

A. Extract/reuse only the audited OAuth primitives behind a Calendar-specific provider policy and vault namespace; add unit tests.
B. Implement Calendar connection persistence and authenticated HTTPS start/callback endpoints, with emulator tests.
C. Implement the Calendar API adapter, idempotent event mapping and durable sync worker/outbox; add tests for create/update/delete/retry/token rotation.
D. Add UI only after backend and OAuth callback are configured and tested.
E. Perform owner-assisted Google Cloud configuration verification and a non-production OAuth round trip. Then deploy only after explicit approval and successful CI/security checks.

## Implementation progress on feature/google-calendar-sync-v2

Implemented in this draft branch:
- Dedicated Google Calendar OAuth scope profile requesting calendar.events plus openid/email only; Gmail scopes are unchanged.
- Calendar provider support in the existing fixed-endpoint OAuth authorization builder, one-time PKCE transaction coordinator, Google authorization-code exchange, token refresh, and Google identity verification.
- Server-only Google Calendar API client with fixed API origin, bounded response parsing, validated Europe/Rome event intervals, stable SHA-256-derived event IDs, idempotent upsert (GET then insert/patch, with concurrent-insert conflict recovery), idempotent delete, and popup reminder validation.
- Mapper from the existing PWA shift fields (id, date, start_time, end_time, post, optional address) to Google Calendar events, including overnight shifts and 60/15-minute popup reminders. Source shift objects are not modified.
- Focused synthetic unit tests for scope isolation, PKCE replay prevention, token exchange/refresh, identity verification, event ID stability, upsert, deletion, and error mapping.
- Focused GitHub Actions workflow for the Calendar OAuth/API unit tests. The focused Calendar OAuth/API/shift-mapper unit workflow passed on branch head a9d1ad2b0e8ed686c010350ccff95cd106635dbd (run 46684815804).

Still not implemented or wired:
- Calendar-specific credential vault namespace and Secret Manager lifecycle; the existing mailbox vault deliberately remains Gmail/Microsoft-only.
- Calendar-specific grant/composition and production HTTPS OAuth start/callback endpoints.
- Durable shift-to-event mapping, outbox/worker, offline retry, deletion policy and user-facing connect/status UI.
- Production Firebase deployment configuration, secret provisioning, Google Cloud consent/client verification and end-to-end live OAuth test.

No application code was deployed. No Google Cloud settings, OAuth credentials, production Firebase resources, existing user data, main branch or live PWA were changed.


## Progress update — Calendar vault boundary

- Added `google-calendar-credential-vault.js`, a Calendar-only adapter boundary with the separate `google-calendar/{accountId}/{connectionId}/{opaqueId}` reference namespace.
- The adapter accepts only `google_calendar_api`, validates account/connection scope, stores access/refresh tokens only through an injected secure backend, and confines revocation to the matching Calendar reference. Repeated deletion of an already absent secret is tolerated.
- Added synthetic tests for namespace isolation, provider/input rejection, account/connection-bound revocation and idempotent absence handling.
- Corrected the focused workflow path filters and test command so OAuth, API client, shift mapper and Calendar vault tests all run.
- GitHub Actions run 46685834276 passed on branch head `6f505dc05ecc7061f619d98e3d64677455b82e8b`: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46685834276
- Important boundary: this is not yet a production Secret Manager implementation. The existing Secret Manager CAS backend and mailbox vault remain mailbox-only. Calendar still needs its own Secret Manager/CAS pointer, lease and operation journal, and a tested lifecycle composition before any real tokens can be stored.


## Progress update — Calendar-only CAS storage and leases

- Added `google-calendar-secret-manager-cas-backend.js`, a Calendar-only variant of the existing Secret Manager immutable-version + Firestore pointer CAS backend. It accepts only `google-calendar/{accountId}/{connectionId}/{opaqueId}` references; mailbox references are rejected.
- Added a dedicated Firestore operation journal and adapter. Operations, request-key records and review tickets use separate `googleCalendarVaultOperations`, `googleCalendarVaultOperationRequests` and `googleCalendarVaultOperationReviews` subcollections, and the journal accepts only `google_calendar_api`.
- Added a Calendar-specific Firestore fencing lease service using `accounts/{accountId}/googleCalendarTokenLeases/{connectionId}`; it does not read or write mailbox lease documents.
- Added a Calendar token lifecycle vault adapter that validates the provider and routes refresh writes through version CAS with the live Calendar lease proof.
- Added synthetic unit tests for CAS behavior, lease fencing and lifecycle adapter boundaries. The focused workflow now includes these tests.
- Important: this is backend code and dependency-injected adapters, not production wiring. The Secret Manager resources, trusted Firestore pointer/resource mappers, initial credential bootstrap, revoke/destroy lifecycle, OAuth grant composition and production endpoint wiring still need implementation and integration testing. No real tokens or cloud resources have been used.

- GitHub Actions focused suite passed on commit `31c9fda033bec2dd53d715fdd46a9eaf2b025ea8`: run 46686921295 (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46686921295). The test step completed successfully, including Calendar CAS, lease and lifecycle adapter tests.


## Progress update — Calendar token refresh lifecycle

- Added `google-calendar-token-lifecycle-coordinator.js`, restricted to provider `google_calendar_api`.
- The coordinator loads the current Calendar credential, avoids refresh while it remains valid, obtains a Calendar-only fencing lease, re-reads under the lease, journals the refresh operation, calls the existing provider refresh service, renews the lease and persists rotated tokens using the Calendar CAS vault adapter.
- Ambiguous provider refresh responses are recorded for manual review; tokens are not logged or written to Firestore.
- Added synthetic tests for the no-refresh path, successful refresh and CAS write proof, provider isolation and ambiguous refresh handling.
- The focused workflow includes the new coordinator test in its test command and push/PR path filters.
- This remains an injected lifecycle component: initial OAuth credential bootstrap, durable connection metadata, disable/revoke/destroy lifecycle and production HTTPS endpoints are not yet wired. No production credentials or cloud resources were used.


## Progress update — initial Calendar credential bootstrap

- Added `createSecret` to the Calendar-only Secret Manager CAS backend. It creates an immutable Secret Manager version, then creates the Firestore version pointer only if absent and only while the matching Calendar lease proof is live, unexpired and not revocation-pending.
- The initial pointer write is journaled with the same durable operation journal. A definitive existing-pointer/lease conflict triggers cleanup of the newly created version; ambiguous Firestore outcomes retain the version and create a review record rather than risk deleting a possibly referenced credential.
- Added `google-calendar-initial-credential-vault.js` as a narrow OAuth bootstrap boundary. It validates the provider, token material, scopes, account/connection IDs and lease proof, generates an opaque Calendar-only reference, and delegates to the journaled backend. Token material is never written to Firestore.
- Added synthetic tests for successful first-pointer creation, existing-pointer conflict cleanup, ambiguous Firestore outcome retention and the bootstrap vault validation boundary.
- The focused workflow test command and push/PR path filters now include the bootstrap vault tests.
- CI for the latest branch head has not yet been observed; these tests are added but are not claimed as passing until GitHub Actions reports success.
- Still outstanding: trusted production Secret Manager resource provisioning/mappers, durable connection record and OAuth grant composition, revocation gate + pointer tombstone + safe version destruction/reconciliation, HTTPS endpoints, UI, production configuration and live OAuth integration/security review. No production cloud resources, credentials, main branch or deployed PWA were changed.


## Progress update — Calendar revocation and cleanup foundations

- Extended the Calendar-only Firestore lease service with a durable revocation gate. disable sets revocationPending transactionally; new acquisitions and renewals are rejected after the gate is set. assertRevocationPending reports whether an existing lease is still live.
- Added revokeSecret to the Calendar CAS backend. It requires the durable Calendar revocation gate and refuses to tombstone while a lease owner is still live. The Firestore pointer is tombstoned before the exact referenced Secret Manager version is destroyed; mailbox namespaces and secret resources are not touched.
- The tombstone retains the exact revokedVersion so a later retry can resume cleanup after a Secret Manager outage. Ambiguous Firestore transaction outcomes never trigger speculative version destruction. A failed provider destroy creates a journal review ticket.
- Added synthetic tests for lease disable/renew rejection, tombstone-before-destroy, active-lease refusal, ambiguous transaction retention and retry after provider cleanup failure.
- Corrected the focused workflow so both push and pull-request path filters are populated and its test command runs the Google Calendar test files. The first run exposed an over-escaped bootstrap regex; that defect was fixed. GitHub Actions run 46688972321 passed on code commit e5011f96725faa0a060d50474c16a3b6858c9897, including the revocation and cleanup retry tests: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46688972321.
- Remaining before this can be considered a complete revocation lifecycle: connection metadata transition/authorization orchestration, production Secret Manager resource provisioning and trusted mappers, operation-request ID assignment for revocation, a reconciliation worker for open review tickets and partially completed cleanup, and integration tests against Firestore/Secret Manager emulators. OAuth endpoints, durable shift outbox/worker, UI, production configuration and live OAuth round-trip also remain outstanding.
- This remains a draft branch only. No main, live PWA, existing .ics export, production Firebase/Google Cloud resource, real credential or user data was changed.


## Progress update — owner-authorized Calendar disconnect orchestration

- Added a Calendar-only revocation coordinator that validates the actor/account/connection/credential-reference scope, calls an injected owner-authorization check, closes the token refresh lease gate, marks connection metadata non-active through an injected compare-and-set adapter, and only then asks the CAS backend to tombstone/destroy the credential.
- If a refresh lease is still live, the coordinator leaves the credential intact and returns revocation_pending so cleanup can be retried after the lease ends.
- Added synthetic tests for authorization ordering, active-lease deferral and cross-connection reference rejection.
- GitHub Actions focused Calendar suite passed on commit d9bca43be6ca44ae94517b8a0b58bae7ffad72f2: run 46689234101 (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46689234101). The earlier bootstrap regex defect is fixed.
- Production connection metadata adapter, actor authorization integration, durable retry/reconciliation worker and emulator-backed integration tests remain unwired. This is still a dependency-injected backend foundation, not a production disconnect flow.


## Progress update — durable shift sync outbox and worker core

- Added an account-scoped Firestore outbox adapter for Calendar shift changes. Jobs are keyed deterministically by account, connection, shift, revision and action, so enqueue is idempotent and a completed revision is not re-created.
- Added fenced worker leases, stale-lease recovery, completion checks and bounded exponential retry with a dead-letter state after 12 attempts. Outbox paths are fixed to accounts/{accountId}/googleCalendarSyncOutbox/{jobId}; shift payloads remain server-side.
- Added a worker core that loads an active connection from a trusted server adapter, obtains a fresh Calendar access token through the token lifecycle coordinator, maps upserts (including overnight shifts and Europe/Rome reminders), and applies deterministic event upsert/delete operations. Provider failures remain retryable; a repeated upsert/delete is safe after an ambiguous worker outcome.
- Added synthetic tests for idempotent enqueue, completed-job replay, fenced claims, retry/dead-letter behavior, overnight event mapping, deterministic deletion, provider failures and inactive connections.
- GitHub Actions passed on the latest branch head 861bf1e312ce0baf2a300099e4906ae0706c131b: run 46689936356 (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46689936356).
- This is still a backend core, not yet connected to shift mutation callables or a scheduled/triggered Cloud Function. The trusted connection resolver, worker trigger/scheduler, durable mapping metadata, user-facing connection UI, OAuth endpoints and production resources remain to be integrated and emulator-tested.


## Progress update — atomic enqueue from approved shift changes

- Connected the Google Calendar outbox enqueue to the existing employee shift proposal approval transaction. Approved working shifts create idempotent Calendar upsert jobs; approved deletes and transitions to non-working shift types create delete jobs.
- Queue entries are committed atomically with the approved shift mutation, so a successful approval cannot be persisted without its corresponding Calendar work item when a Calendar connection is active. If the account has no active Calendar connection, approval proceeds normally and no outbox job is created.
- Added a bounded server-side resolver for active connection metadata and authoritative current shift revision/status. The worker now suppresses superseded jobs before calling Google Calendar, preventing an old queued revision from restoring an obsolete event after a newer edit/deletion.
- Removed OAuth client secret from connection metadata expectations: the worker now requires an injected server-side OAuth client-secret resolver. Firestore connection reads explicitly return only client ID, calendar ID and the Calendar-only credential reference.
- Added tests for atomic enqueue behavior, working-shift upsert vs leave/delete cleanup, connection validation and caps, worker secret separation, current-revision suppression, and trusted Firestore resolvers.
- GitHub Actions passed on the latest branch head 4963ddfa02ecc183b4c352362ac2551d17337167: run 46691077877 (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46691077877).
- Still not active end-to-end: no production Google Calendar connection documents are created yet because OAuth start/callback and grant composition remain unwired; no scheduled/triggered Cloud Function invokes the worker; the worker's token lifecycle/API/secret resolvers still need production composition and Secret Manager configuration. Existing direct shift mutations remain disabled and the active personal approval flow is the path now wired.


## Progress update — Calendar OAuth grant isolation

- Added `google-calendar-oauth-grant-service.js`, a Calendar-only authorization-code grant flow. It consumes the account/actor/provider-bound PKCE transaction, loads the canonical member email server-side, exchanges the code only against the fixed Google token endpoint, verifies the Google userinfo identity, and requires the explicit `calendar.events`, `openid` and `email` scopes.
- Background synchronization is refused unless Google returns a refresh token; the service returns only a verified Calendar grant and token material for immediate server-side vaulting. It does not write mailbox records or return credentials to a client.
- Added synthetic tests for valid grants, provider/payload isolation, identity mismatch, missing Calendar scope and missing refresh token.
- Updated the focused Actions path filters so changes to this service and its tests are included in the Calendar suite.
- A first CI run confirmed the new grant tests pass, but exposed a defect in the outbox test's Firestore query mock: it incorrectly shared mutable filters between two immutable Firestore queries. The test fixture was corrected to create independent query chains. Verification is pending on the latest branch commit.
- This remains a tested-in-progress backend component, not a live OAuth connection: HTTPS endpoints, Calendar connection metadata persistence, production secret resource mapping and worker scheduling are still not wired.


### Verification follow-up
- The corrected Calendar OAuth/API/outbox suite passed: run 46692479173 on code commit `0e67299fb98f50d4f8b6dee837783ee64572ad55`.
- The earlier failure was isolated to the test fake sharing mutable query filters; the revised fake now models Firestore's immutable query builders. The production outbox query implementation was not changed for this test fix.
- PR head later advanced to `2cde9ac9b7d591c1734dbb7fd74697c51a05a31e` with documentation-only changes; tested application code remains the same as the passing commit above.


## Progress update — durable Calendar OAuth transactions

- Added `google-calendar-oauth-transaction-firestore-store.js`, a server-only Firestore adapter for Calendar OAuth transactions. It stores the state-hash keyed PKCE verifier in a fixed collection and atomically deletes the record on consumption, preventing callback replay. Expired and malformed records are consumed but never returned.
- Added synthetic tests for one-time consumption, fixed Calendar-only provider scope, malformed writes and expired transactions.
- Updated the focused Actions path filters and verified the expanded Calendar OAuth/API/outbox suite passes on PR head `2c6c0e5f28acfa7b7632a0a674b5b2aba92d1b55`: run 46692839574.
- This is a persistence primitive only. It is not yet exposed through an HTTPS callback and no Calendar connection is created until the owner-authorized connection lifecycle and production secret mappings are composed.


## Progress update — OAuth initiation service

- Added `google-calendar-oauth-start-service.js`. It loads only server-owned provider configuration, creates an account/actor/provider-bound PKCE transaction, and builds the authorization URL through the fixed Google Calendar provider profile. It rejects non-Google authorization endpoints and returns no client secret or token material.
- Added three synthetic tests covering valid Calendar consent URL, malformed actor/configuration and endpoint substitution.
- Focused Calendar OAuth/vault suite passed on commit `19f9fde1f193e3876244901384ab87564262612c`: 86 tests, 0 failures. Run: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46693711929.
- Calendar OAuth profile workflow also passed on the same commit: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46693727324.
- The service is not yet exposed as a callable endpoint and the PWA does not yet initiate a real OAuth round-trip. No production OAuth settings or Google accounts were changed.



## Progress update — bounded outbox dispatcher core

- Added `google-calendar-outbox-dispatcher.js`, a bounded dispatcher core intended for later scheduled Cloud Function composition. It validates account selectors, limits each account batch, validates unique SHA-256 job IDs returned by the due-job scanner, and processes jobs sequentially to bound concurrency and memory.
- Added five focused tests for sequential processing, result accounting, batch limits, malformed/duplicate job IDs, selector validation and worker failure propagation.
- Updated the Calendar OAuth workflow path filters so dispatcher source and tests trigger the focused suite.
- GitHub Actions run 46695148113 passed: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46695148113. The document vault regression run 46695148159 also passed: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46695148159.
- This dispatcher is deliberately not exported as a scheduled function yet. Production still requires authenticated account enumeration, trusted secret/configuration resolution, complete OAuth callable composition, Secret Manager resource provisioning, emulator integration tests, and an explicitly reviewed scheduler/trigger. No production Firebase resources, secrets, Google OAuth settings, main branch or deployed PWA were changed.



## Progress update — authenticated OAuth callable boundary

- Added `google-calendar-oauth-callable-handlers.js` as a server-side callable boundary for OAuth initiation and callback completion. Both operations require a Firebase ID token with revocation checking and verified email, then require an active canonical membership matching both the requested account and authenticated UID.
- The initiation handler accepts only `accountId`; the callback accepts only `accountId`, OAuth `state` and authorization `code`. Caller-supplied provider, redirect, scope, connection IDs and token fields are rejected.
- Callback delegates to the Calendar-only grant service and passes verified token material only to an injected server-side persistence adapter. The callable response contains connection status/ID and verified calendar address only; access and refresh tokens are never returned.
- Added six synthetic tests for verified identity, account/membership mismatch, malformed input, callback token non-disclosure, incomplete persistence and rejected unverified grants. Updated the focused workflow path filters to run these tests.
- Important limitation: this is an isolated, dependency-injected handler module. It is not exported from `functions/src/index.js`, no callable endpoint is deployed, and the production persistence composition (connection provisioning + lease + Secret Manager bootstrap + activation/compensation) is not yet implemented. This avoids exposing a partially wired OAuth callback that could strand credentials or claim a connection is active prematurely.
- No production Firebase resources, secrets, Google OAuth settings, main branch or deployed PWA were changed.


## Progress update — Calendar OAuth connection persistence composition

- Added `google-calendar-oauth-connection-composition.js` to compose the Calendar-only OAuth start/grant services, authenticated callable boundary, provisioning metadata store, Calendar fencing lease and initial credential vault.
- A verified grant now follows the intended server-side order: create a non-active provisioning record; acquire a Calendar-only lease; create the initial Secret Manager version/pointer through the journaled vault; attach only the opaque reference/version to Firestore; activate only after both persistence steps succeed.
- Added failure handling for partial persistence. If a vault reference is known, the composition closes the lease gate, releases the owned lease, records `cleanup_required`, tombstones/destroys only that exact Calendar secret reference, and marks the record revoked after confirmed cleanup. Cleanup failures remain non-active and marked for reconciliation.
- Added a recovery check for an ambiguous activation response: it confirms the exact account/connection owner and vault reference before returning success, avoiding speculative credential destruction after a committed activation.
- Extended the Calendar connection Firestore state machine with terminal `failed`, `cleanup_required` and `revoked` provisioning states. These states are excluded from active connection lookup.
- Added synthetic tests for successful composition order, token non-disclosure, partial attach compensation, cleanup failure retention, invalid grant rejection and ambiguous activation recovery; extended connection-store tests for cleanup state transitions.
- The focused workflow path filters now include the composition source/tests and the expanded connection-store tests. CI for the latest branch commit is pending; no passing result is claimed until GitHub Actions completes.
- Important deployment boundary: the composition is not imported/exported by `functions/src/index.js`, and no callable endpoint or worker trigger is enabled. Trusted Secret Manager resource provisioning/mappers, emulator-backed Firestore/Secret Manager integration tests, reconciliation worker, server secret configuration, UI, Cloud Console verification and a live OAuth round-trip remain outstanding.
- No production credentials, cloud resources, main branch, live PWA, existing .ics export or user data were changed.


### Verification follow-up — OAuth connection composition

- Corrected the composition test's expected event sequence after the first run exposed only an assertion mismatch (the implementation correctly reached the terminal `revoked` state).
- Tightened compensation so metadata is marked `revoked` only when the vault backend explicitly confirms `status: "revoked"`; a pending/failed cleanup remains `cleanup_required`.
- Hardened ambiguous activation handling: after an activation attempt, the composition checks the exact active owner and secret reference. If that read fails, it does not disable the lease or revoke credentials speculatively; an unexpected active record is never revoked.
- Added tests for confirmed vs pending cleanup and unreadable activation outcomes.
- Latest focused Calendar workflow passed on commit `c46512271364204fd586d5d662b431e4dcf106e1`: **109 tests, 109 passed, 0 failed**. Run: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46712965690.
- Document vault / IndexedDB browser regression workflow also passed: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46712965152.
- These results validate synthetic/unit behavior only. The composition remains isolated and is not exported from `functions/src/index.js`; no production endpoint, Secret Manager resource, scheduler, OAuth client secret, or real Google OAuth round-trip is configured.


## Progress update — trusted Calendar Secret Manager resource mapping

- Added `google-calendar-secret-resource-mappers.js`. It deterministically maps each account/connection pair to a separate Secret Manager resource name using a SHA-256-derived identifier, and maps each opaque credential reference to a fixed Firestore pointer document under that connection.
- Added explicit idempotent Secret Manager resource provisioning with automatic replication and fixed application/provider labels. It confirms existing resources, handles concurrent create races by re-reading, and fails closed on malformed or unconfirmed resource identities.
- Wired the OAuth connection composition to ensure the empty Secret Manager resource exists before acquiring the credential lease and creating the first secret version. No token material is sent to the resource-provisioning method.
- Added tests for deterministic isolation, pointer path mapping, resource creation/reuse, concurrent create races and malformed identifiers.
- Focused Calendar Actions passed on code commit `8b5dc1a6fe625cdd2ea22d7a67b557c51d03bb17`: **114 tests, 114 passed, 0 failed**. Run: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46713544663.
- Document vault / IndexedDB browser regression passed on the same branch update: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46713544531.
- Remaining deployment prerequisites include actual project-specific Secret Manager IAM/resource verification, Firestore and Secret Manager emulator integration tests, the production adapter assembly and server-side OAuth client-secret resolver. No Google Cloud resource was created by these tests; resource provisioning exists only as an injected, uninvoked code path.


## Progress update — assembled Calendar credential infrastructure

- Added `google-calendar-credential-infrastructure.js` to assemble the Calendar-specific Firestore fencing lease, operation journal, trusted Secret Manager resource/pointer mappers, CAS backend, initial credential vault and token-lifecycle vault adapter from injected Admin clients.
- The factory validates all required client methods before exposing adapters. It does not create cloud resources at construction time; the authorized OAuth persistence path must explicitly call `ensureSecretForConnection`.
- Added an end-to-end synthetic integration test that provisions an isolated secret resource, acquires a Calendar lease, writes the first immutable credential version/pointer through the journaled CAS backend, and reads the credential back through the lifecycle vault adapter. The test verifies Firestore pointer metadata contains no access/refresh tokens.
- Focused Calendar Actions passed on code commit `721cb028a62ad650384acfd807893bc843a16050`: **116 tests, 116 passed, 0 failed**. Run: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46713929616.
- Document vault / IndexedDB browser regression passed on the same commit: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46713929880.
- This test uses injected in-memory Firestore and Secret Manager contract fakes, not live cloud services or official production emulators. Firestore Emulator verification, Secret Manager IAM checks, production OAuth config, endpoint export, scheduled worker, reconciliation and live OAuth round-trip remain outstanding.


## Progress update — Firestore Emulator integration

- Added a Firestore Emulator integration test for the assembled Calendar credential infrastructure. It exercises real Firestore transactions for the Calendar fencing lease, operation journal, initial credential pointer and subsequent lease acquisition/fencing.
- The test uses an in-memory Secret Manager client contract fake; no real Secret Manager service or credentials are used. It verifies the pointer document contains only provider/version metadata and reads the synthetic access/refresh tokens back through the vault adapter.
- Added a dedicated GitHub Actions workflow that starts only the Firestore Emulator and runs this integration test. The OAuth unit suite now skips the emulator-only test when no emulator host is configured; its Firebase Admin imports are deferred so the ordinary unit runner does not require installed Firebase packages.
- Firestore Emulator integration passed: **1 test, 1 passed, 0 failed, 0 skipped**. Run: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46714676159.
- Calendar unit suite passed: **116 passed, 0 failed, 1 skipped** (the emulator-only test is skipped outside the emulator workflow). Run: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46714739187.
- Document vault / IndexedDB browser regression passed: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46714739201.
- Still outstanding: a real Google Cloud Secret Manager IAM/resource check, end-to-end live OAuth, production endpoint/worker wiring, review-ticket reconciliation, user-facing UI and security review. No production cloud resources or credentials were used.


## Emulator verification and CI isolation follow-up

- Added a Firestore Emulator integration test for the assembled Calendar credential infrastructure. It exercises a real Firestore Emulator transaction path for the Calendar fencing lease, operation journal, immutable-version pointer metadata and pointer isolation; Secret Manager remains a deterministic fake because no cloud project credentials/resources are configured in CI.
- Added a dedicated `google-calendar-firestore-emulator.yml` workflow. It installs the backend dependencies and runs only the Firestore integration test under `firebase emulators:exec --only firestore`.
- The first CI attempt exposed a test-discovery issue: the unit workflow glob also selected the emulator test, but its minimal runner did not install `firebase-admin`. The test itself passed in the dedicated emulator workflow. Corrected unit discovery to explicitly exclude the emulator integration file.
- Latest commit `d6fcb7eb2c11b901950ca88b5fb21355ca837b80` checks all passed:
  - Calendar OAuth unit suite: **116/116 passed**, 0 failed — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46715076265
  - Firestore Emulator integration: **1/1 passed**, 0 failed — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46715075794
  - Document vault and real IndexedDB browser tests: success — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46715061488
  - DSM/IndexedDB browser regression: success — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46715075895
- This is not a full Secret Manager Emulator or live Secret Manager integration test. Production IAM, Secret Manager API behavior, OAuth client secret configuration, endpoint composition/export, worker scheduling and live Google OAuth consent/round-trip are still not enabled or verified.


## Progress update — OAuth and worker runtime composition

- Added `google-calendar-oauth-runtime.js`: composes Calendar-specific one-time Firestore OAuth transactions, connection metadata state machine, authenticated callable handlers, fixed Google token exchange, and the Calendar-only Secret Manager credential infrastructure. The factory has no cloud/network side effects at construction and is not exported from the Functions entry point.
- Added `google-calendar-worker-runtime.js`: composes the durable outbox, trusted connection/current-shift Firestore adapters, token refresh coordinator, Calendar API client and bounded dispatcher. It reuses the same credential infrastructure as OAuth and requires an injected server-managed OAuth client-secret resolver. No scheduler/account enumerator is created or exported.
- Added runtime tests verifying both graphs are assembled without invoking Firestore transactions, Secret Manager, secret resolution or network calls.
- Latest focused Calendar workflow on code commit `3b1eee0165fe590b51d8071911f5f36fa98d711b`: **120/120 unit tests passed**, 0 failed — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46716159828.
- Firestore Emulator integration passed **1/1**, 0 failed — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46716159952.
- DSM Core / IndexedDB browser regression passed — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46716159707.
- GPG Document Vault tests passed — https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46716148950.
- Production gates remain: secret-backed OAuth client configuration and Secret Manager IAM/API verification; actual Google consent/callback round-trip; account enumeration and scheduled worker trigger; reconciliation of revocation/review tickets; UI; full production security review. No production resource, endpoint, scheduler or OAuth credential has been created/deployed.


## Progress update — revocation reconciliation

- Added bounded Firestore queries for Calendar connection records in `cleanup_required` and `revoking` states. Candidate reads validate account, connection, provider, owner and exact opaque Secret Manager reference; completion uses an owner/reference-bound transaction.
- Added an idempotent revocation reconciler. It re-closes the Calendar token-lease gate, waits if a lease remains active, asks the CAS vault backend to tombstone and destroy only the referenced credential version, and marks metadata revoked only after the backend confirms. Errors/pending cleanup remain retryable and never report success prematurely.
- Added an account-scoped bounded dispatcher core. It does not enumerate accounts, schedule itself or expose an endpoint; production must supply a separately reviewed trusted account enumerator and scheduled trigger.
- Wired the reconciler and dispatcher into the injected Calendar worker runtime, without exporting or deploying a trigger.
- Tests: latest focused Calendar workflow **128/128 passed**, 0 failed (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46717869288); Firestore Emulator **1/1 passed** (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46717869413); DSM Core / IndexedDB browser regression passed (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46717869333); GPG Document Vault tests passed (https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/46717853027).
- Earlier intermediate CI failures were traced to test fixture syntax and a missing fake lease dependency; corrected on the branch. The final focused run above is green.
- Still not production-ready: the reconciliation dispatcher has no scheduled trigger or trusted account enumeration; real Secret Manager IAM/API and destroy semantics are not tested (emulator still uses a fake Secret Manager); no live Google OAuth consent round-trip; no production OAuth secret resolver, UI, endpoint exports, deploy or full security review. No production resources or credentials have been created.


## Integration gate discovered in the existing PWA (must be resolved before enabling callables)

Inspection of the actual app composition shows that the current PWA is not yet using the canonical backend identity model required by the Calendar OAuth callables:

- `src/ui/dsm-core-workspace.js` starts the Core workspace with a browser-local random account ID and IndexedDB session. The comments explicitly state this is local-only and does not activate remote services.
- The legacy Firebase UI authenticates users and reads `members/{uid}`; it does not supply an active canonical `accounts/{accountId}/members/{uid}` principal.
- The Calendar OAuth callable boundary correctly requires an active canonical membership and a server-verified bearer token. A local account ID or legacy member document is not sufficient and must never be treated as authorization.
- `functions/firebase.json` is an emulator configuration, while `functions/package.json` describes the backend as an isolated emulator-testing scaffold. There is no root Firebase deployment configuration in this branch.
- The public web Firebase config identifies project `turnigpg-sicurezza`, but it is not an OAuth client configuration and contains no Google OAuth client secret. No client secret has been committed or requested.

Therefore, adding a visible Connect button or exporting these callables now would fail authorization or risk bypassing the canonical membership boundary. The correct shortest path is to deploy/activate the canonical Functions membership backend in the real Firebase project, connect the PWA's signed-in user to a canonical account principal, then expose Calendar OAuth callables and scheduled workers. Existing Google OAuth consent/client settings should be reused if they are already configured in Google Cloud; verify them there rather than creating duplicate clients. The OAuth client secret must be referenced from Secret Manager, never committed or pasted into chat.

No app runtime files or live Firebase configuration were changed during this inspection. This is an integration dependency, not a Calendar unit-test failure.


## Follow-up verification — existing canonical PWA bridge (2026-12-01)

A second source-level inspection refines the integration gate above:

- The canonical Firebase account bridge is already implemented on `main` in `src/ui/dsm-canonical-account-bridge.js` and bootstrapped by `src/ui/dsm-canonical-account-bootstrap.js`. It authenticates through Firebase, discovers canonical accounts through trusted callables, and resolves a server-authorized principal. This is not a missing feature that needs to be rebuilt.
- The Core workspace explicitly avoids creating its local-only session when `window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true` (see `src/ui/dsm-core-workspace.js`, around lines 208 and 297). The canonical bridge therefore exists but must be deliberately enabled and verified as the active session path before Calendar callables can rely on it.
- The existing canonical backend callables are exported from `functions/src/index.js`, including `listMyCanonicalAccounts` and `resolveAuthorization`. However, the Functions entry point still labels its health mode `isolated-scaffold`; `functions/firebase.json` is emulator-only, and no root production Firebase deployment configuration is present.
- The canonical account bootstrap documentation explicitly forbids real-project bootstrap/migration without separate authorization. The emulator fixture uses a synthetic owner only. Do not create a real account/member or enable the feature flag as a shortcut.

**Updated shortest path:** first verify the existing canonical bridge's required DOM roots, auth initialization, session handoff and deployed callable compatibility; then prepare a reviewed production Functions/Firebase deployment configuration (without deploying); then wire Calendar OAuth UI into the already-existing canonical session. The remaining production OAuth/Secret Manager and scheduled-worker gates listed above still apply. This correction avoids duplicating the canonical identity bridge or rebuilding functionality that is already present.


## Follow-up verification — canonical bridge is not mounted in the live page (2026-12-01)

A further check of the actual production entry HTML found a more concrete blocker than previously recorded:

- `src/ui/dsm-canonical-account-bootstrap.js` exists and correctly wires the bridge to Firebase callable functions, but `index.html` on `main` does not load this module.
- The live `index.html` contains neither `#dsm-canonical-account-root` nor the expected canonical invite root. The bootstrap module would currently throw because its required root is absent.
- The live page loads `firebase-ui-v3-13.js` and `src/ui/legacy-migration-page.js`, but neither imports the canonical account bootstrap. The legacy Firebase UI authenticates against root-level `members/{uid}` and `accessRequests/{uid}`; this is not canonical membership authorization.
- The Core workspace's `TURNI_DSM_CANONICAL_AUTH_ENABLED` switch only suppresses its local session and displays a waiting message. Since the canonical bootstrap is not mounted, setting this flag by itself would strand the Core workspace without a session.
- Existing root `firestore.rules` are legacy rules, not a reviewed production ruleset for the canonical account schema. The Functions package description and Firebase config remain explicitly emulator-scaffold-only.

**Required PWA integration work before any flag change:** add and test the canonical account DOM roots, load the bootstrap module in the correct lifecycle, implement an explicit safe handoff from authenticated Firebase identity to canonical session, and preserve the existing legacy/local experience until the canonical flow has passed end-to-end tests. Do not flip the flag alone. No production files or live settings were changed by this inspection.


## Correction — canonical bridge mount path rechecked (2026-12-01)

The preceding note overstated the missing-mount blocker. Re-reading the complete page lifecycle shows:

- `index.html` includes `<div id="dsm-migration-root"></div>` and loads `src/ui/legacy-migration-page.js` as a module.
- `legacy-migration-page.js` calls `mountLegacyMigrationPage(root)` at module evaluation when that root exists. That function creates both `#dsm-canonical-account-root` and `#dsm-membership-invite-root`.
- When `window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true`, the migration page dynamically imports `dsm-canonical-account-bootstrap.js`; otherwise it deliberately renders an explanatory disabled state and makes no Firebase canonical bridge calls.

Therefore the bridge is already mounted by the existing DSM migration-page lifecycle; no new DOM root or index script insertion is required. The actual blocker remains deliberate feature-flag activation plus production Firebase callable/rules/deployment readiness and a tested account/session handoff. Do not flip the flag alone. This correction supersedes the prior statement that the DOM root/bootstrap loader is absent. No live behavior or production settings changed.


## Owner Console review — Firestore rules discrepancy (2026-12-01)

The project owner inspected the Firestore Console Rules tab and shared a screenshot. The visible published rules are version 2 and include a final deny-all catch-all. The screenshot's `/privateData/{uid}` match grants owner read/create/update/delete access. The checked-in `firestore.rules` on `main` and this feature branch instead explicitly denies all operations on `/privateData/{uid}`. The two rulesets therefore differ in effective permissions and should not be treated as synchronized.

Calendar OAuth and sync persistence are intended to be server-only and use trusted Firebase Admin SDK adapters; no broad client access to canonical `accounts/{accountId}/members/{uid}`, Calendar token pointers, outbox, lease or journal paths is needed for this feature. The catch-all deny is retained as a boundary. This review does not recommend publishing new rules or changing `privateData` permissions.

Next safe resolution: compare the full Console rules text against the repository file (not only the screenshot), decide whether the `privateData` permission is an intentional legacy exception, then test the exact candidate rules in the Firestore Emulator and obtain explicit owner approval before any Console publication. Billing remains Spark; no production deployment or Calendar OAuth activation is authorized by this review.
