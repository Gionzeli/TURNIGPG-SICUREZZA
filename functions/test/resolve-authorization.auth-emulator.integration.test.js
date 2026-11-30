import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { initializeApp as initializeClientApp, deleteApp as deleteClientApp } from "firebase/app";
import { connectAuthEmulator, getAuth as getClientAuth, onAuthStateChanged as observeAuthState, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { createFirebaseAuthAdapter } from "../../src/adapters/firebase/firebase-auth-adapter.js";

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const functionsEmulator = process.env.DSM_FUNCTIONS_EMULATOR_HOST;
const enabled = Boolean(authEmulator && firestoreEmulator && functionsEmulator);

test("Auth + Functions + Firestore Emulators: callable enforces identity, selector, membership and token revocation", {
  skip: !enabled,
  timeout: 30000
}, async () => {
  const projectId = process.env.GCLOUD_PROJECT || "demo-dsm-membership";
  const app = initializeApp({ projectId }, `auth-callable-${randomUUID()}`);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const uidSuffix = randomUUID().replaceAll("-", "").slice(0, 20);
  const accountId = `auth-test-${uidSuffix}`;
  const secondAccountId = `auth-test-second-${uidSuffix}`;
  const members = db.collection(`accounts/${accountId}/members`);
  const secondMembers = db.collection(`accounts/${secondAccountId}/members`);
  const accountRef = db.doc(`accounts/${accountId}`);
  const secondAccountRef = db.doc(`accounts/${secondAccountId}`);
  let uid;
  let idToken;
  let clientApp;
  let clientAuth;
  let authAdapter;
  const email = `dsm-emulator-${uidSuffix}@example.invalid`;
  const password = `Synthetic-${randomUUID()}-9a!`;

  async function callAuthorization({ token = idToken, selector = accountId, includeAuthorization = true, extraData = {} } = {}) {
    const headers = { "content-type": "application/json" };
    if (includeAuthorization) headers.authorization = `Bearer ${token}`;
    return fetch(
      `http://${functionsEmulator}/${projectId}/us-central1/resolveAuthorization`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ data: { accountId: selector, ...extraData } })
      }
    );
  }

  async function errorStatus(response) {
    const body = await response.json();
    return { status: body.error?.status, body, httpStatus: response.status };
  }

  try {
    const signUp = await fetch(
      `http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          returnSecureToken: true
        })
      }
    );
    const created = await signUp.json();
    assert.equal(signUp.ok, true, `Auth Emulator sign-up failed: ${created.error?.message || signUp.status}`);
    uid = created.localId;
    idToken = created.idToken;
    assert.equal(typeof uid, "string");
    assert.equal(typeof idToken, "string");

    const missingBearer = await callAuthorization({ includeAuthorization: false });
    assert.equal((await errorStatus(missingBearer)).status, "UNAUTHENTICATED");

    const malformedToken = await callAuthorization({ token: "not-a-firebase-id-token" });
    assert.equal((await errorStatus(malformedToken)).status, "UNAUTHENTICATED");

    await Promise.all([
      accountRef.set({ accountId, status: "active", schemaVersion: 1, version: 1 }),
      secondAccountRef.set({ accountId: secondAccountId, status: "active", schemaVersion: 1, version: 1 })
    ]);
    await members.doc(uid).set({
      uid,
      accountId,
      status: "active",
      validFrom: new Date(0),
      validUntil: null,
      role: "member",
      scopeType: "department",
      scopeIds: ["synthetic-department"],
      permissions: ["dsm:manage:account"]
    });

    // A valid token and active membership are still insufficient until
    // the email_verified claim is true in the server-verified ID token.
    const unverifiedEmail = await callAuthorization();
    assert.equal(
      (await errorStatus(unverifiedEmail)).status,
      "UNAUTHENTICATED",
      "An unverified email must not obtain a callable principal."
    );

    await auth.updateUser(uid, { emailVerified: true });
    const signIn = await fetch(
      `http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true })
      }
    );
    const signedIn = await signIn.json();
    assert.equal(signIn.ok, true, `Auth Emulator sign-in failed: ${signedIn.error?.message || signIn.status}`);
    idToken = signedIn.idToken;
    assert.equal(typeof idToken, "string");

    // The second account is also seeded before the adapter resolves the selection.
    await secondMembers.doc(uid).set({
      uid, accountId: secondAccountId, status: "active",
      validFrom: new Date(0), validUntil: null,
      role: "member", scopeType: "department", scopeIds: ["synthetic-department-second"]
    });

    // Exercise the real Firebase client Auth observer and the production adapter
    // against the Auth + Functions + Firestore Emulators (synthetic account only).
    clientApp = initializeClientApp({
      apiKey: "fake-api-key",
      authDomain: "demo-dsm-membership.firebaseapp.com",
      projectId
    }, `client-auth-${randomUUID()}`);
    clientAuth = getClientAuth(clientApp);
    connectAuthEmulator(clientAuth, `http://${authEmulator}`, { disableWarnings: true });
    await signInWithEmailAndPassword(clientAuth, email, password);
    let selectedAccountId = accountId;
    let selectionRevision = 1;
    authAdapter = createFirebaseAuthAdapter({
      auth: clientAuth,
      onAuthStateChanged: observeAuthState,
      getAccountSelectionSnapshot: async () => ({
        accountId: selectedAccountId,
        revision: selectionRevision
      }),
      resolveAuthorization: async ({ accountId: selected, idToken: token }) => {
        const response = await callAuthorization({ token, selector: selected });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error?.message || "Emulator authorization failed.");
        return body.result;
      }
    });
    const adapterEvents = [];
    authAdapter.subscribe(event => adapterEvents.push(event));
    const adapterPrincipal = await authAdapter.getPrincipal();
    assert.equal(adapterPrincipal.uid, uid);
    assert.equal(adapterPrincipal.accountId, accountId);
    assert.equal(adapterPrincipal.authorizationSource, "server");
    assert.equal(adapterPrincipal.identityProvider, "firebase");

    // The adapter must re-resolve membership when the selected account changes.
    selectedAccountId = secondAccountId;
    selectionRevision += 1;
    const secondAdapterPrincipal = await authAdapter.getPrincipal();
    assert.equal(secondAdapterPrincipal.accountId, secondAccountId);

    await signOut(clientAuth);
    const signOutDeadline = Date.now() + 5000;
    while (adapterEvents.at(-1)?.authenticated !== false && Date.now() < signOutDeadline) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(adapterEvents.at(-1)?.authenticated, false, "Firebase Auth observer did not publish logout.");
    const anonymousPrincipal = await authAdapter.getPrincipal();
    assert.equal(anonymousPrincipal, null);
    authAdapter.dispose();
    authAdapter = null;

    // Exercise selector and membership validation with a verified identity.
    const malformedSelector = await callAuthorization({ selector: "../other-account" });
    assert.equal((await errorStatus(malformedSelector)).status, "INVALID_ARGUMENT");

    const unsupportedField = await callAuthorization({ extraData: { actorUid: uid } });
    assert.equal((await errorStatus(unsupportedField)).status, "INVALID_ARGUMENT");

    const missingMembership = await callAuthorization({ selector: `${accountId}-missing` });
    assert.equal((await errorStatus(missingMembership)).status, "PERMISSION_DENIED");

    await secondAccountRef.update({ status: "archived" });
    const archivedAccount = await callAuthorization({ selector: secondAccountId });
    assert.equal((await errorStatus(archivedAccount)).status, "PERMISSION_DENIED");
    await secondAccountRef.update({ status: "active" });
    const secondAccountAccepted = await callAuthorization({ selector: secondAccountId });
    const secondAccountBody = await secondAccountAccepted.json();
    assert.equal(secondAccountAccepted.ok, true, JSON.stringify(secondAccountBody));
    assert.equal(secondAccountBody.result?.principal?.accountId, secondAccountId);
    assert.equal(secondAccountBody.result?.principal?.uid, uid);

    const accepted = await callAuthorization();
    const acceptedBody = await accepted.json();
    assert.equal(accepted.ok, true, JSON.stringify(acceptedBody));
    assert.equal(acceptedBody.result?.principal?.uid, uid);
    assert.equal(acceptedBody.result?.principal?.accountId, accountId);
    assert.equal(acceptedBody.result?.principal?.role, "member");
    assert.deepEqual(acceptedBody.result?.principal?.permissions, [
    "dsm:read:own-scope",
    "dsm:employee:shift:read:self",
    "dsm:employee:shift:propose:self",
    "dsm:employee:shift:decide:self",
    "dsm:employee:employment-profile:read:self"
  ]);

    await auth.updateUser(uid, { disabled: true });
    const disabledUser = await callAuthorization();
    assert.equal(
      (await errorStatus(disabledUser)).status,
      "UNAUTHENTICATED",
      "A disabled Auth user must not retain callable access."
    );
    await auth.updateUser(uid, { disabled: false });

    await members.doc(uid).update({ status: "revoked" });
    const inactiveMembership = await callAuthorization();
    assert.equal(
      (await errorStatus(inactiveMembership)).status,
      "PERMISSION_DENIED",
      "A disabled membership must not retain callable access."
    );
    await members.doc(uid).update({ status: "active" });

    // Ensure the ID token's auth_time predates the revocation timestamp by at least one second.
    await new Promise(resolve => setTimeout(resolve, 1100));
    await auth.revokeRefreshTokens(uid);

    const rejected = await callAuthorization();
    const rejectedBody = await rejected.json();
    assert.equal(
      rejectedBody.error?.status,
      "UNAUTHENTICATED",
      `Expected revoked ID token to be rejected; got HTTP ${rejected.status}: ${JSON.stringify(rejectedBody)}`
    );
  } finally {
    if (uid) {
      await members.doc(uid).delete().catch(() => {});
      await secondMembers.doc(uid).delete().catch(() => {});
      await accountRef.delete().catch(() => {});
      await secondAccountRef.delete().catch(() => {});
      await auth.deleteUser(uid).catch(() => {});
    }
    authAdapter?.dispose();
    if (clientApp) await deleteClientApp(clientApp);
    await deleteApp(app);
  }
});
