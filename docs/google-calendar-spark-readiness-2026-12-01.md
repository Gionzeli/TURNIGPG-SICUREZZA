# Google Calendar sync readiness on Firebase Spark

Date: 2026-12-01
Scope: feature branch only. No Firebase Console, billing, production data, deployment, or OAuth authorization changes.

## Verified branch state
- PR #12 remains a draft.
- Existing PR checks on commit `a787b332f3e6dacd73a39d1d48c0df01ee2d0482` completed successfully: DSM Core browser tests, Google Calendar Firestore Emulator integration, and Google Calendar OAuth profile tests.
- A documentation-only follow-up commit `93914d703fb27de7a2630bc7e422ccc45f2dacc6` was added. No workflow runs were returned for that doc commit at the time of this check; do not claim new CI validation for it.
- Firestore rules mismatch remains unresolved because only a Console screenshot (not full source) was provided.
- Calendar worker runtime composition tests verify composition and mock-based worker behavior. They do not prove a real Google OAuth round-trip or production Cloud execution.

## Spark-friendly next development work
1. Keep all callable/worker runtime exports and deploy hooks disabled until server-side canonical membership and authorization are reviewed.
2. Avoid Cloud Functions deployment and billing activation. Check current Firebase plan constraints in official docs before deciding which backend execution path is available on Spark.
3. For the no-billing path, prioritize a client-visible, local-only Calendar export/ICS UX and keep automatic Google sync explicitly marked unavailable; do not imply background server sync works on Spark.
4. Continue isolated tests for idempotent shift event mapping, timezone/overnight shifts, retry and revocation behavior using synthetic data.
5. Before real OAuth: verify consent screen, client IDs, redirect URIs, scopes, account ownership, secret storage, token revocation, and a live round trip. Do not duplicate OAuth clients or request secrets in chat.

## Release blockers
- Exact published Firestore rules source is needed for full diff and emulator validation.
- Production authorization/account bridge and session handoff are not E2E verified.
- OAuth callable endpoints are not exported/deployed.
- Outbox enqueue coverage for all authoritative shift mutation paths is not verified.
- Worker scheduler and trusted account enumerator are not configured.
- Production Secret Manager IAM and live integration are not verified.
- User-facing connection/status/disconnect UI is not complete.
- Real Google OAuth authorization and Calendar API integration are not tested.
- Billing remains Spark; no billing account connected.

## Claims boundary
Successful unit/emulator/CI tests are not production readiness. No automatic Calendar sync is active, and no production Firebase resources were changed.
