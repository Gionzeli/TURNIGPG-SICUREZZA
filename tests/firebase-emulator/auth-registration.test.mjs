import { after, test } from "node:test";\nimport { createAuthOperations } from "../../firebase-auth-operations.js";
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

const projectId = "demo-dsm-rules";
const app = initializeApp({ apiKey: "demo-api-key", authDomain: "localhost", projectId }, "auth-registration-emulator-tests");
const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const createdUsers = [];

const uniqueEmail = label =>
  `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.invalid`;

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

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    createdUsers.push({ uid: credential.user.uid, email, password });

    // Simulate the verification-email step failing after Firebase has already
    // created the account. This is the partial-registration failure boundary.
    const sendVerification = async () => {
      throw Object.assign(new Error("synthetic verification transport failure"), {
        code: "auth/network-request-failed"
      });
    };
    await assert.rejects(sendVerification(), error => error.code === "auth/network-request-failed");

    await signOut(auth);
    await assert.rejects(
      createUserWithEmailAndPassword(auth, email, password),
      error => error.code === "auth/email-already-in-use"
    );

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
  await assert.rejects(
    createUserWithEmailAndPassword(auth, email, password),
    error => error.code === "auth/email-already-in-use"
  );
});

test("AUTH-REG-03 an unverified account can request a new verification email and finish signed out", async () => {
  const email = uniqueEmail("resend");
  const password = "Synthetic-test-password-123!";
  const created = await createUserWithEmailAndPassword(auth, email, password);
  createdUsers.push({ uid: created.user.uid, email, password });
  await signOut(auth);

  const retry = await signInWithEmailAndPassword(auth, email, password);
  await retry.user.reload();
  assert.equal(retry.user.emailVerified, false);
  await sendEmailVerification(retry.user);
  await signOut(auth);

  assert.equal(auth.currentUser, null);
  const secondRetry = await signInWithEmailAndPassword(auth, email, password);
  await secondRetry.user.reload();
  assert.equal(secondRetry.user.emailVerified, false);
  await signOut(auth);
});

test("AUTH-REG-04 app auth operations register, resend and reject unverified login", async () => {
  const email = uniqueEmail("app-flow");
  const password = "Synthetic-test-password-123!";
  const operations = createAuthOperations({
    auth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
    signOut, sendEmailVerification
  });
  const user = await operations.register(email, password);
  createdUsers.push({ uid: user.uid, email, password });
  assert.equal(auth.currentUser, null);

  await assert.rejects(
    operations.login(email, password),
    error => error.code === "auth/email-not-verified"
  );
  assert.equal(auth.currentUser, null);

  const result = await operations.resendVerification(email, password);
  assert.deepEqual(result, { alreadyVerified: false });
  assert.equal(auth.currentUser, null);

  await assert.rejects(
    createUserWithEmailAndPassword(auth, email, password),
    error => error.code === "auth/email-already-in-use"
  );
});
