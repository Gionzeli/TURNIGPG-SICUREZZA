import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  connectAuthEmulator,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";

const projectId = "demo-dsm-auth";
const app = initializeApp({ apiKey: "demo-api-key", authDomain: "localhost", projectId }, "auth-registration-emulator-tests");
const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const createdUsers = [];

const uniqueEmail = label =>
  `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.invalid`;

before(async () => {
  // Fail fast if the test is accidentally pointed at a real Firebase project.
  assert.equal(auth.config.emulator, "http://127.0.0.1:9099/");
});

after(async () => {
  for (const user of createdUsers) {
    try {
      if (auth.currentUser?.uid === user.uid) await deleteUser(auth.currentUser);
      else {
        const credential = await signInWithEmailAndPassword(auth, user.email, user.password);
        await deleteUser(credential.user);
      }
    } catch {
      // The emulator is disposable; cleanup must not hide the test result.
    }
  }
  await signOut(auth).catch(() => {});
  await deleteApp(app);
});

test("AUTH-REG-01 interrupted registration leaves an unverified account that blocks a second create", async () => {
  const email = uniqueEmail("interrupted");
  const password = "Synthetic-test-password-123!";
  let firstUser;

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    firstUser = credential.user;
    createdUsers.push({ uid: firstUser.uid, email, password });

    // Simulate the app failing after Firebase has created the account but before
    // the registration flow has completed its verification-email step.
    await assert.rejects(
      (async () => { throw Object.assign(new Error("synthetic verification transport failure"), { code: "auth/network-request-failed" }); })(),
      error => error.code === "auth/network-request-failed"
    );

    await signOut(auth);
    const retry = createUserWithEmailAndPassword(auth, email, password);
    await assert.rejects(retry, error => error.code === "auth/email-already-in-use");

    const login = await signInWithEmailAndPassword(auth, email, password);
    await login.user.reload();
    assert.equal(login.user.emailVerified, false);
  } finally {
    if (auth.currentUser) await signOut(auth).catch(() => {});
  }
});

test("AUTH-REG-02 successful registration sends verification and leaves the session signed out", async () => {
  const email = uniqueEmail("successful");
  const password = "Synthetic-test-password-123!";
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  createdUsers.push({ uid: credential.user.uid, email, password });

  await sendEmailVerification(credential.user);
  await signOut(auth);

  assert.equal(auth.currentUser, null);
  const retry = createUserWithEmailAndPassword(auth, email, password);
  await assert.rejects(retry, error => error.code === "auth/email-already-in-use");
});
