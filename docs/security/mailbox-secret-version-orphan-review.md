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
