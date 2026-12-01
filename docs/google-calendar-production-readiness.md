# Google Calendar — production readiness gate

Updated: 2026-12-01  
Scope: the draft implementation in PR #12. This document is a deployment gate, not a deployment instruction.

## Verified repository state

- The PWA's existing Firebase Web configuration is for project `turnigpg-sicurezza`; this only confirms the client-side Firebase project reference. It does not prove that the backend resources or permissions required by Calendar exist.
- There is no root-level `firebase.json` or `.firebaserc` in the repository.
- `functions/firebase.json` is explicitly an emulator configuration: Auth, Functions and Firestore emulator ports; Firestore rules point to `emulator-only.rules`.
- `functions/package.json` describes an isolated authorization backend scaffold for Firebase Emulator testing only.
- `functions/src/index.js` exports the existing authorization and employee callables, but does not import or export the Calendar OAuth runtime, Calendar OAuth callables, Calendar worker runtime, or a scheduled trigger.
- The root `firestore.rules` is the existing legacy application ruleset. It ends in a deny-all catch-all, so the new canonical collections are not client-readable/writable through Firestore; however, this file has not been reviewed as the production ruleset for the new backend schema. Admin SDK Functions bypass Firestore Security Rules and require their own authorization checks.
- The Functions package now declares the official `@google-cloud/secret-manager` SDK. A narrow Calendar-only adapter exposes only get/create/access/add/destroy operations, and the OAuth runtime uses it by default when no test client is injected. ADC is left to the Google Cloud SDK; no service-account key or credential is stored in the repository.
- The Calendar OAuth runtime now constructs the tested config-loader helper directly from deployment-owned client ID, fixed HTTPS redirect URI, and an exact numeric Secret Manager version resource. This removes caller-supplied arbitrary config-loader callbacks from the runtime boundary.
- The SDK adapter and pinned-version loader are now composed in the server-only OAuth runtime, but this is still not production deployment wiring: no real project IAM/API call has been exercised, no pinned secret version has been configured, and the OAuth runtime is not exported from `functions/src/index.js`.
- No production Cloud Scheduler trigger, trusted account enumerator, Calendar callable export, or Calendar worker export is configured.

## Required gates before any production enablement

1. **Project and deployment ownership**
   - Confirm the intended Firebase/GCP project and billing/region.
   - Create and review a root deployment configuration separately from the emulator-only configuration.
   - Confirm the deployment identity and least-privilege IAM; do not use a personal broad-owner credential for routine deployment.

2. **Functions runtime**
   - Configure and verify the Secret Manager client IAM/API access in a separate non-production project; supply deployment-owned client ID, exact redirect URI, and pinned secret-version resource to the runtime.
   - Wire Calendar OAuth callables only after the OAuth client configuration resolver, identity checks, canonical membership authorization, and error mapping have production tests.
   - Wire the scheduled outbox and revocation dispatchers only after bounded trusted account enumeration, concurrency limits, retry policy, observability, and operational disable/rollback controls are reviewed.
   - Do not expose a generic callable or endpoint that accepts tokens, Secret Manager resource names, or arbitrary account/member paths from the client.

3. **Firestore and Secret Manager**
   - Review production rules for all canonical account, membership, Calendar connection, OAuth transaction, outbox, lease, and operation-journal paths. Keep token material exclusively in Secret Manager.
   - Verify Secret Manager resource naming, versioning, rotation, tombstoning, IAM, and cleanup against a real non-production GCP project before production.
   - Ensure browser clients cannot read or write server-owned Calendar collections.

4. **OAuth configuration**
   - Configure the Google OAuth consent screen, exact authorized redirect URI, production client ID, and server-side client-secret resolver.
   - Verify the least-privilege Calendar scope and account identity checks with a real test Google account in a non-production project.
   - Never place the OAuth client secret in Git, PWA assets, Firestore, callable payloads, or browser storage.

5. **PWA and user lifecycle**
   - Keep `TURNI_DSM_CANONICAL_AUTH_ENABLED` disabled until the canonical account bridge, membership provisioning, existing login transition, and rollback behavior have been tested end-to-end.
   - Add user-facing Calendar connect/status/disconnect controls only after the callable endpoints are deployed and tested.
   - Wire every authoritative shift create/update/delete path to the outbox; current enqueue integration covers only the personal proposal approval path.
   - Verify disconnect/revocation cleanup and scheduled reconciliation before promising automatic synchronization.

6. **Release verification**
   - Run unit, browser, emulator, security, and end-to-end OAuth tests on the exact release commit.
   - Deploy first to a separate non-production Firebase/GCP project; verify OAuth, token refresh, event create/update/delete, duplicate suppression, reminders, revocation, retries, and recovery.
   - Require explicit release approval before production deployment or enabling the PWA feature flag.

## Current decision

**Not production-ready. Do not deploy, provision real accounts, create production secrets, publish OAuth endpoints, or enable the canonical-auth feature flag based only on PR #12.** The current emulator tests validate the isolated code paths; they do not establish production IAM, real OAuth consent, real Secret Manager behavior, or a complete PWA-to-Calendar synchronization path.

The existing PWA and its manual `.ics` calendar export are outside this draft and must remain unchanged.
