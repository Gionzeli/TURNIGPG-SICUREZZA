# Mailbox Secret Manager orphan-version review contract

## Status

Design contract only. This document does not enable mailbox ingestion, wire the
Secret Manager CAS backend into a production entrypoint, or authorize deletion
of any Secret Manager version. Mailbox ingestion remains disabled/unwired.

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

The caller must create a cryptographically random operation ID before the
first Secret Manager write and persist it with its own operation/retry state.
The same ID must be reused for every retry of that logical operation. A new
logical token rotation must receive a new ID.

- Accept only a bounded opaque identifier (for example, 128-bit random bytes
  encoded as lowercase hexadecimal).
- Do not derive identity from account ID, connection ID, timestamp, payload,
  token, or provider response.
- Do not generate the ID inside the CAS backend after a provider call.
- A retry without the original operation ID must fail closed; it must not
  silently create a new logical operation.

A deterministic ticket document ID can be derived as a SHA-256 digest of a
versioned, unambiguous tuple containing account ID, connection ID, and
operation ID. The raw operation ID need not be exposed in client DTOs.

## Durable ticket record

Use a distinct per-operation collection, scoped beneath the account, rather
than the existing connection-keyed manual-review document:

`accounts/{accountId}/mailboxVaultOperationReviews/{ticketId}`

Persist only operational metadata:

- accountId, connectionId, ticketId and operationId fingerprint;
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


## Current implementation gap (verified during review)

The current `google-secret-manager-token-cas-backend.js` accepts
`secretRef`, payload, expected pointer version and lease proof, but has no
`operationId` or durable-review callback. It preserves versions after an
ambiguous create response, malformed create response, or ambiguous Firestore
transaction, but those branches currently return generic errors without a
durable per-operation record.

The current `mailbox-token-lifecycle-coordinator.js` also has no persisted
operation journal. Its `inFlight` map only coalesces concurrent calls within
one process; it is not durable and cannot recover an operation identity after
a process restart. Generating a fresh UUID on each invocation would therefore
not meet the retry identity contract above.

The vault adapter currently forwards the lease proof and CAS fields only. The
mailbox ingestion composition is deliberately disabled by default and is not
a suitable place to invent an operation identity. Do not wire Secret Manager
CAS or mailbox ingestion into a production entrypoint to work around this
gap.

### Safe implementation sequence

1. Add a Firestore-backed operation journal with a transactionally created
   operation record before any provider write. The record owns a cryptographically
   random operation ID and a state machine that allows retries to resume the
   same logical operation.
2. Make the journal's operation ID mandatory in the coordinator, vault adapter,
   and CAS backend contracts. Missing IDs must fail before Secret Manager is
   called. Do not silently mint a replacement ID inside the backend.
3. Add a ticket writer that accepts only the journal identity and allowlisted
   reason codes. Its deterministic ticket key must be scoped to the account
   and connection and derived from the stable operation identity.
4. On ambiguous provider creation, malformed provider response, ambiguous
   pointer commit, or failed definitive-conflict cleanup, persist the ticket
   before returning the generic failure to the caller.
5. Add emulator integration tests for restart/retry recovery, duplicate
   concurrent ticket writes, ticket persistence failure, and pointer/lease
   race outcomes.
6. Only after these tests pass, consider a separately reviewed notification
   and human-resolution workflow. Keep automatic deletion disabled.

A process-local lock, a timestamp, the expected pointer version, or the
connection ID alone is not an acceptable substitute for the durable journal.


## Journal primitive added (not yet wired to token rotation)

A standalone Firestore journal primitive now exists at
`functions/src/membership/mailbox-vault-operation-journal.js`, with focused
unit coverage in `functions/test/mailbox-vault-operation-journal.test.js`.

- `begin` requires a caller-supplied opaque operation ID and transactionally
  creates or resumes the exact account/connection/operation tuple.
- The adapter intentionally does not generate an ID. The caller must use a
  cryptographically secure generator and persist/reuse the ID across retries.
- `recordReview` requires an existing journal entry, accepts only the four
  documented reason codes, and transactionally creates an idempotent
  operation-scoped review ticket while moving the operation to
  `review_required`.
- The ticket key is a SHA-256 digest of a versioned, length-prefixed identity
  tuple. Ticket contents contain only scope, opaque operation ID, reason,
  schema version, status and timestamp.

This is a persistence primitive only. The coordinator, vault adapter and
Secret Manager CAS backend have not yet been changed to require or propagate
the operation ID, and the backend does not yet invoke `recordReview` on
ambiguous outcomes. No production composition or trigger is wired to it.


## Account-scoped Firestore path adapter

Added `mailbox-vault-operation-journal-firestore-adapter.js` and focused
unit coverage. The adapter owns the document paths and maps journal records to:

- `accounts/{accountId}/mailboxVaultOperations/{operationId}`
- `accounts/{accountId}/mailboxVaultOperationReviews/{ticketId}`

Callers cannot provide arbitrary Firestore references or collection names.
Account, connection and operation identifiers are validated before document
mapping; review IDs must be fixed-length SHA-256 hex digests.

At the time this section was first written, the adapter was not connected
to the token lifecycle coordinator or CAS backend. That integration has since
been added as an opt-in backend dependency and is described below. The caller
must still persist the operation ID before refresh; production composition,
client access, and triggers remain out of scope.


## CAS backend journal integration (partial)

The Secret Manager CAS backend now accepts an optional operation journal.
When configured, it requires a caller-supplied opaque `operationId`, creates
or resumes its journal entry, and atomically claims the one allowed provider
write before calling Secret Manager. The journal state moves:

`started -> provider_write_started -> completed`

Ambiguous provider creation, an unaddressable create response, ambiguous
Firestore pointer commit, and failed cleanup after a definitive conflict are
recorded using the allowlisted review reasons. If ticket persistence fails,
the backend returns a generic durable-review failure and does not attempt
speculative deletion.

The lifecycle coordinator derives a stable operation ID as a domain-separated
SHA-256 digest of the account, connection, provider, secret reference, and
persisted token version. The version is read from the durable vault pointer,
so a process restart or retry against the same pointer derives the same ID;
a successful pointer change naturally yields a different ID. The digest is
not an authorization credential and contains no raw token material.

When the same journal instance is injected into both coordinator and CAS
backend, the journal state moves through a one-shot provider refresh claim
before the OAuth provider is called, followed by a one-shot Secret Manager
write claim. Ambiguous refresh responses and ambiguous claims become review
tickets; retries cannot silently repeat a potentially rotating refresh-token
request or create a second secret version. The vault adapter forwards the
same derived ID to the CAS backend.

Important remaining limits:
- The journal integration is opt-in at CAS backend construction; a production
  composition must explicitly inject the Firestore journal adapter.
- The mailbox lifecycle composition and worker remain disabled/unwired.
- The coordinator and CAS backend must receive the same Firestore-backed
  journal instance in production. Injecting it only into the backend protects
  the Secret Manager write but does not journal the earlier OAuth refresh call.
- The operation ID is derived from the durable token version; this assumes
  the vault adapter returns the exact version currently referenced by the
  Firestore pointer and never synthesizes or normalizes it.
- Review ticket persistence is not yet connected to a notification or human
  resolution workflow. Automatic version deletion remains disabled except
  for the existing definitive pointer/lease conflict cleanup path.


### Subsequent fail-closed refinements

The coordinator now binds in-process refresh coalescing to the supplied
operation ID. The CAS backend also quarantines an uncertain journal claim
before any Secret Manager write. The journal accepts a
`provider_write_claim_ambiguous` review reason even if the claim transaction
did not visibly advance the operation state; this is deliberately conservative.

A journal completion failure after the pointer transaction (or after successful
cleanup of a definitive conflict) is now recorded as
`journal_completion_failed`. It must not be misclassified as a provider or
pointer failure, and it must not trigger speculative version deletion.

These paths have focused tests added, but have not yet been executed by CI.
The operation journal remains optional at backend construction and is not
injected by a production composition. No claim is made that the refresh
entrypoint has durable operation-ID creation/persistence.


### OAuth refresh request journaling

The lifecycle coordinator can now accept the same operation journal as the
CAS backend. Before calling the OAuth provider it begins the operation and
atomically claims the one allowed refresh attempt. If the claim is uncertain,
or the provider call returns an ambiguous failure or malformed token response,
the operation is quarantined with an allowlisted review reason. The CAS backend
then resumes that same operation from `provider_refresh_started` and claims
the separate Secret Manager write.

This closes the earlier gap where a provider could rotate a refresh token but
the process could fail before persisting the returned token material. The
protection is effective only when the production composition injects one
shared Firestore journal into both components. The composition remains
disabled/unwired, so this is not a production enablement claim.
