# Firebase Console Firestore rules reconciliation checklist

Status: preparation only; no live rules changed.

## Verified observations
- Owner-provided Console screenshot shows Rules tab, rules_version 2, owner access for `/privateData/{uid}`, and a final deny-all catch-all.
- The repository `firestore.rules` on `main` and `feature/google-calendar-sync-v2` denies client access to `/privateData/{uid}`.
- Existing emulator coverage includes FR-13 for denying privateData access (including the synthetic admin client).
- Calendar backend paths are intended to use Firebase Admin SDK on the server; no broad client rule is required for Calendar tokens, outbox, lease, journal, or canonical account membership.

## Do not do yet
- Do not click Publish in Firebase Console.
- Do not change `privateData` permissions based on the screenshot alone.
- Do not enable billing (remain Spark), deploy Functions, or activate Calendar OAuth.

## Exact reconciliation steps
1. In Firebase Console, copy the complete current rules text into a local secure note or send a screenshot of the whole editor in overlapping sections. Do not include any credentials or tokens.
2. Compare the full live rules against `firestore.rules` on the feature branch, focusing first on `privateData`, then all other match blocks.
3. Identify the intentional live-only permissions and assess whether any existing client functionality depends on them.
4. Create a candidate rules file only in the feature branch. Preserve existing behavior unless a specific reviewed change is approved.
5. Run Firestore Emulator rules tests against that exact candidate and review test coverage for both allow and deny paths.
6. Ask the owner for explicit approval of the exact diff before any console publication.
7. If approved, publish manually in Console, then verify the published rules version and app functionality. No publication is performed by this checklist.

## Evidence limitation
The screenshot does not expose the entire live rules source as copyable text. It confirms the visible permission discrepancy, but it is not sufficient for a full line-by-line comparison.
