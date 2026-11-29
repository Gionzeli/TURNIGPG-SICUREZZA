# Mailbox Secret Manager orphan-version review contract

## Status

Implementation and review contract. The journal, Firestore request mapping,
lifecycle-coordinator integration and CAS review recording are implemented on
this feature branch. This does not enable mailbox ingestion, wire the Secret
Manager CAS backend into a production entrypoint, or authorize deletion of any
Secret Manager version. Production composition remains disabled/unwired.

## Why this is needed

Secret Manager version creation and the Firestore pointer transaction are two
independent remote operations. A timeout can occur after either provider has
committed its operation but before the caller receives the response. In
particular, a successful version creation followed by an ambiguous response
must not be treated as proof that no version exists. Likewise, a Firestore
transaction error is not proof that the pointer update did not commit.

The CAS backend currently preserves a possibly-created version when the create
response is malformed or lost, and preserves a version after a non-conflict
pointer transaction error. That is the safe choice, but those cases need a
durable, reviewable record.

## Required operation identity

A trusted Firestore journal must create a cryptographically random operation
ID and persist it atomically before the first OAuth refresh or Secret Manager
write. A stable request key derived from the account, connection, provider,
secret reference and currently persisted token version maps retries to that
same random ID. The operation ID itself must not be derived from those fields. The Firestore
adapter stores only SHA-256 fingerprints of the secret reference and version
in the request mapping; it does not persist the raw secret reference.
A successful pointer version change produces a new request key and operation.

- Accept only a bounded opaque identifier (for example, 128-bit random bytes
  encoded as lowercase hexadecimal).
- Do not derive the operation ID from account ID, connection ID, timestamp,
  payload, token, or provider response.
- Generate and persist the random ID transactionally in the trusted journal,
  before any provider side effect; never mint it in the CAS backend after a
  provider call.
- A retry resolves the same ID through the durable request-key mapping; if
  that mapping or its operation record is missing or malformed, fail closed.

A deterministic ticket document ID can be derived as a SHA-256 digest of a
versioned, unambiguous tuple containing account ID, connection ID, and
operation ID. The raw operation ID need not be exposed in client DTOs.

## Durable ticket record

Use a distinct per-operation collection, scoped beneath the account, rather
than the existing connection-keyed manual-review document:

`accounts/{accountId}/mailboxVaultOperationReviews/{ticketId}`

Persist only operational metadata:

- accountId, connectionId, ticketId and SHA-256 operationId fingerprint (review-ticket schema version 2; no raw operationId);
- a fixed reason code from an allowlist;
- status (`open`, `claimed`, `reviewed`, `resolved`);
- timestamps, bounded attempt count and retry metadata;
- an optional Secret Manager version number only when its format and
  parent-secret scope have been validated;
- a boolean indicating whether provider version identity is unknown.

Never persist access/refresh tokens, serialized payloads, raw Secret Manager
resource names, OAuth responses, or exception messages. Do not return secret
references or raw operation IDs in general-purpose DTOs.

Suggested reason codes:

- `create_response_ambiguous`: provider call rejected/timed out and the
  provider may nevertheless have created a version;
- `created_version_unaddressable`: provider returned a malformed or
  out-of-scope resource name;
- `pointer_commit_ambiguous`: Firestore returned a non-conflict error after
  the version was created;
- `conflict_cleanup_failed`: the pointer/lease conflict was definitive, but
  deletion of the known-unreferenced version failed.

The ticket write is mandatory for these outcomes. If durable recording fails,
return a distinct fail-closed error that preserves the original ambiguity;
never fall back to speculative deletion.

## Idempotency and concurrency

Create the ticket transactionally with `create`. On an existing document,
validate every immutable identity field and reason. An exact match is an
idempotent retry; any mismatch is a failed-precondition error, not an overwrite.

Ticket creation must not imply that the Secret Manager operation is idempotent.
A repeated provider call can create more than one version if the provider
committed the first call but its response was lost. Keep the ticket's
`versionIdentityUnknown` true unless a specific version is positively
identified. Do not claim that one ticket necessarily corresponds to one
provider version.

A future reviewer/notification worker must claim tickets transactionally with
a bounded lease, stable delivery ID, attempt counter and expiry. Delivery is
at-least-once; downstream notification must deduplicate on the stable delivery
ID. Expired claims may be reclaimed. A worker must never resolve a ticket
merely because notification was delivered.

## Resolution and deletion safety

A human review resolution must record reviewer identity from trusted server
authentication, a bounded resolution code, timestamp and audit event. It must
not accept an email address or client-supplied identity as proof of reviewer
authority.

No worker may delete a version solely because it is listed in a review ticket.
Before any future deletion, trusted server code must prove that the exact
version is not referenced by the active pointer and that the connection is in
a terminal state under a transactionally checked revocation/lease fence.
Unknown version identity is not eligible for automated deletion.

## Human-review workflow authorization contract

The current canonical membership permission set has no mailbox-vault review
permission, and no review callable is implemented. Do not infer review authority
from a verified email, a client-supplied UID, a manager's site scope, or the
ability to read an account. The canonical membership policy now grants the explicit
`dsm:review:mailbox-vault:account` permission only to active account-scoped
admins. Managers and members do not receive it. This is a policy capability,
not yet an implemented review endpoint: a future callable must still re-read
the canonical account and membership transactionally and require this exact
permission before every claim or resolution.

The future callable boundary must:

1. Verify the Firebase ID token with revocation checking and derive the reviewer
   UID only from the verified token.
2. Accept a strict allowlist of fields (account ID, ticket ID, action, and a
   bounded resolution code); reject client-supplied reviewer identity, claim
   owner, timestamps, status, operation ID, secret reference, and provider data.
3. In the same Firestore transaction as each claim or resolution, re-read and
   validate the canonical account and the reviewer's canonical membership,
   including active status, effective dates, schema/version, account scope and
   the explicit review permission. Firestore Admin SDK bypasses rules, so these
   checks belong in trusted server code.
4. Claim an open ticket with a cryptographically random one-time claim secret.
   Persist only its SHA-256 fingerprint, reviewer UID, expiry, and monotonically
   increasing claim generation. Return the raw claim secret only once. A
   reclaim after expiry increments the generation; stale generations cannot
   resolve the ticket.
5. Resolve only when the caller presents the current claim secret and the
   transaction verifies its fingerprint, reviewer UID, generation, and
   unexpired lease. Use a fixed resolution-code allowlist; never accept free-form
   notes or provider resource names.
6. Create an immutable audit document in the same transaction as the state
   change. Record verified reviewer UID, action, bounded reason code, ticket ID,
   claim generation, and server timestamp. Never store tokens, raw claim
   secrets, raw operation IDs, raw Secret Manager references, or exception text.
7. Keep notification delivery separate from resolution. A delivered alert is
   not a claim and must never transition a ticket to a resolved state.

An isolated, non-callable service scaffold now implements the claim/resolve
state machine in `functions/src/membership/mailbox-vault-review-service.js`.
It re-reads the canonical account and membership in the same transaction as
each state change, requires the explicit permission, returns a random claim
secret once while persisting only its SHA-256 fingerprint, applies a bounded
lease and monotonically increasing fencing generation, rejects stale/expired
claims, and writes append-only audit events in the same transaction. Resolution
codes are allowlisted and do not trigger provider-side deletion.

The service accepts a reviewer UID only as a trusted server-internal argument;
there is deliberately no callable or production composition that supplies it.
Its Firestore reference factories must be account-scoped and server-owned.
Synthetic unit tests cover role denial, claim secrecy, lease expiry/reclaim,
stale generations, resolution, malformed claim state, inactive/malformed
canonical accounts, revoked reviewer membership, and audit-transaction failure.
The backend unit/Firestore Emulator integration suite and IndexedDB browser suite
passed on commit `a54982df3d681d29b22bddeade2317ad776f3f6c`.

Until that permission model and transaction protocol are implemented and
reviewed, tickets remain durable records only: no user or worker may claim,
resolve, or delete an uncertain provider version.

## Required tests before implementation is considered complete

1. Operation ID validation happens before any Secret Manager call.
2. Same operation ID and identical immutable ticket data is idempotent.
3. Same operation ID with different account, connection, reason, or fingerprint
   fails closed without overwriting the first ticket.
4. Lost create response records `create_response_ambiguous` with unknown
   version identity and never calls destroy.
5. Malformed/out-of-scope create response records
   `created_version_unaddressable` and never calls destroy.
6. Ambiguous pointer transaction records `pointer_commit_ambiguous` and never
   calls destroy.
7. Definitive conflict plus failed cleanup records
   `conflict_cleanup_failed`.
8. Ticket persistence failure never triggers speculative cleanup.
9. DTOs and logs contain no token, raw provider resource name, or exception
   message.
10. Concurrent ticket creation and worker claims are transactionally safe.

## Rollout boundary

Implement and test the persistence contract against synthetic fixtures and the
Firebase Emulator only. Do not add real provider credentials, enable mailbox
ingestion, or wire the worker into `functions/src/index.js` as part of this
change. Production activation requires a separate security review and explicit
authorization.


## Current implementation status

The following implementation now exists on the authorized feature branch:

- `mailbox-vault-operation-journal.js` implements a Firestore transaction
  state machine and idempotent review tickets.
- `mailbox-vault-operation-journal-firestore-adapter.js` fixes all document
  paths under the account scope. Its `getOrCreateForTokenVersion` method
  transactionally creates a cryptographically random 128-bit operation ID
  and a durable request-key mapping before any OAuth refresh call. The
  request key is derived from the account, connection, provider, secret
  reference and persisted token version; only fingerprints are stored in the
  request document. Repeated calls return the original random operation ID.
- The lifecycle coordinator obtains that ID from the Firestore journal,
  claims the one allowed OAuth refresh attempt, and records ambiguous provider
  responses for manual review.
- The CAS backend resumes the same operation, claims the one allowed Secret
  Manager write, and records ambiguous create, pointer, cleanup, claim and
  journal-completion outcomes.
- The vault adapter forwards the operation ID without changing it.

The intended journal transitions are:

`started -> provider_refresh_started -> provider_write_started -> completed`

Any uncertain side effect transitions to `review_required`. The two provider
claims are one-shot. A retry cannot reissue an OAuth refresh or Secret Manager
write after an uncertain prior attempt.

### Remaining limitations

- The Firestore journal must be injected as the same instance into both the
  lifecycle coordinator and CAS backend. The CAS backend now rejects
  construction without a journal by default. A deliberate
  `allowUnjournaledOperations: true` escape hatch remains for isolated legacy
  fixtures and must never be enabled in production. The repository still has
  no production composition, so there is no production instance to verify.
- The mailbox lifecycle composition and scheduled ingestion worker remain
  disabled/unwired. No production OAuth composition has been added.
- Review tickets are persisted but there is no notification, claim, or human
  resolution workflow. No automatic deletion is permitted for uncertain
  versions.
- The current tests are committed but have not been executed by CI in this
  review. The branch has no reported status checks or workflow runs.
- The lifecycle coordinator now also rejects construction without a durable
  operation journal by default. Its
  `allowUnjournaledOperations: true` compatibility escape hatch is reserved
  for isolated legacy tests; production composition must not set it.
- Both unjournaled compatibility escape hatches are residual footguns: static
  repository review must ensure they appear only in synthetic legacy tests and
  never in production composition or exported callable/worker code.

### Verification boundary

All work is limited to synthetic fixtures and repository code. No provider
credentials were added, no Firebase production wiring was enabled, and no
worker or callable was exported from `functions/src/index.js`. Production
activation requires a separate security review and explicit authorization.


### Additional review reasons and durable request mapping

The current allowlist also includes:
- `refresh_response_ambiguous` for a lost or malformed OAuth refresh response;
- `provider_refresh_claim_ambiguous` and
  `provider_write_claim_ambiguous` for uncertain one-shot claim commits;
- `operation_interrupted` when a retry finds a prior provider claim already
  advanced and must not repeat the side effect.

The Firestore adapter's stable request mapping is stored at
`accounts/{accountId}/mailboxVaultOperationRequests/{requestKey}`, alongside
the operation record at
`accounts/{accountId}/mailboxVaultOperations/{operationId}`. The request
mapping stores account/connection/provider scope, SHA-256 fingerprints of the
secret reference and token version, and the randomly generated operation ID;
it does not store the raw secret reference or token version. A synthetic
response-loss test verifies that a retry recovers the same random ID after the
initial transaction committed but its response was lost.
