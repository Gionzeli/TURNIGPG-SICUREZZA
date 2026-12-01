# Calendar outbox wiring audit

Date: 2026-12-01
Branch: `feature/google-calendar-sync-v2`

## Scope and evidence

This is a source-level audit of the approved personal shift proposal path, not a live Firebase test.

- `functions/src/index.js` constructs the employee-shift callable handlers with `createGoogleCalendarShiftChangeEnqueuer({ db: getFirestore() })` as `enqueueCalendarChanges`.
- `functions/src/membership/employee-shift-callable-handlers.js`: `approveOwnProposal` prepares create/update/delete operations, then invokes `enqueueCalendarChanges({ tx, accountId, prepared, timestamp })` before persisting shift writes, all inside the same Firestore transaction.
- The same handler explicitly rejects direct `create`, `update`, and `delete` mutations with `failed-precondition`; proposal approval is currently the authoritative mutation route in this callable scaffold.
- `functions/src/membership/google-calendar-shift-change-enqueuer.js` queries up to six active connection documents (cap is five), validates connection metadata, derives revision/action, and creates deterministic outbox documents. It skips already-existing idempotency records, and writes new pending jobs transactionally.
- `functions/test/google-calendar-shift-change-enqueuer.test.js` covers upsert/delete mapping, no-connection behavior, malformed connection rejection, and fan-out cap.

## Finding

**Coverage is present for the approval path in source.** Create/update/delete proposals that are approved pass through the enqueuer. Working-shift changes become `upsert`; deletion and non-working shift types become `delete`. No active Calendar connections yields zero outbox writes and does not change the shift approval behavior.

This does **not** establish complete coverage of every future or external shift mutation path. Direct mutation callables are disabled; any new authoritative writer or bulk import must explicitly include transactional outbox enqueueing.

## Remaining safety gates

- This code path is isolated scaffold; no real Calendar connection has been established.
- The callables are not enabled for production deployment.
- No worker scheduler/trusted account enumeration is verified.
- Existing local ICS export remains the safe user-facing calendar method.

## Recommended next step

Add a focused test at the approval-handler transaction level asserting that enqueue is called with the prepared changes and that the approval transaction rejects if enqueue fails. Existing enqueuer unit tests exercise its behavior, but the handler integration boundary should also be protected.
