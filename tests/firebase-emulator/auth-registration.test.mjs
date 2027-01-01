import { after, test } from "node:test";
import { createAuthOperations } from "../../firebase-auth-operations.js";
import { createAuthSessionGuard } from "../../firebase-auth-session-guard.js";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  connectAuthEmulator,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
  inMemoryPersistence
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
    // Use the real Auth Emulator for account creation/sign-out, while injecting
    // only a synthetic verification transport failure at the provider boundary.
    const operations = createAuthOperations({
      auth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
      sendEmailVerification: async () => {
        throw Object.assign(new Error("synthetic verification transport failure"), {
          code: "auth/network-request-failed"
        });
      }
    });
    await assert.rejects(
      operations.register(email, password),
      error => error.code === "auth/verification-step-failed"
    );
    const account = await signInWithEmailAndPassword(auth, email, password);
    createdUsers.push({ uid: account.user.uid, email, password });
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


test("AUTH-REG-05 registration reports verification delivery failure and closes the created session", async () => {
  const user = { emailVerified: false };
  const authMock = { currentUser: user };
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async auth => { auth.currentUser = null; },
    sendEmailVerification: async () => { throw Object.assign(new Error("mail transport failed"), { code: "auth/network-request-failed" }); }
  });
  await assert.rejects(operations.register("person@example.invalid", "synthetic-password"), error => error.code === "auth/verification-step-failed");
  assert.equal(authMock.currentUser, null);
});

test("AUTH-REG-06 registration distinguishes sign-out failure after verification was sent", async () => {
  const user = { emailVerified: false };
  const authMock = { currentUser: user };
  let verificationSent = false;
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async () => { throw new Error("sign-out unavailable"); },
    sendEmailVerification: async () => { verificationSent = true; }
  });
  await assert.rejects(operations.register("person@example.invalid", "synthetic-password"), error => error.code === "auth/signout-after-verification-failed");
  assert.equal(verificationSent, true);
});

test("AUTH-REG-07 resend skips sending when the address is already verified", async () => {
  const user = { emailVerified: true, reload: async () => {} };
  const authMock = { currentUser: user };
  let sent = false;
  let signedOut = false;
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async auth => { signedOut = true; auth.currentUser = null; },
    sendEmailVerification: async () => { sent = true; }
  });
  const result = await operations.resendVerification("person@example.invalid", "synthetic-password");
  assert.deepEqual(result, { alreadyVerified: true });
  assert.equal(sent, false);
  assert.equal(signedOut, true);
  assert.equal(authMock.currentUser, null);
});

test("AUTH-REG-08 resend propagates invalid credentials without sending verification", async () => {
  let sent = false;
  const operations = createAuthOperations({
    auth: {},
    createUserWithEmailAndPassword: async () => ({}),
    signInWithEmailAndPassword: async () => { throw Object.assign(new Error("invalid credentials"), { code: "auth/invalid-credential" }); },
    signOut: async () => {},
    sendEmailVerification: async () => { sent = true; }
  });
  await assert.rejects(operations.resendVerification("person@example.invalid", "wrong-password"), error => error.code === "auth/invalid-credential");
  assert.equal(sent, false);
});


test("AUTH-REG-09 verification resend uses an isolated Auth session without changing the primary session", async () => {
  const email = uniqueEmail("isolated-resend");
  const password = "Synthetic-test-password-123!";
  const created = await createUserWithEmailAndPassword(auth, email, password);
  createdUsers.push({ uid: created.user.uid, email, password });
  await signOut(auth);

  const secondaryApp = initializeApp(
    { apiKey: "demo-api-key", authDomain: "localhost", projectId },
    "auth-resend-isolated-" + Math.random().toString(16).slice(2)
  );
  const secondaryAuth = getAuth(secondaryApp);
  connectAuthEmulator(secondaryAuth, "http://127.0.0.1:9099", { disableWarnings: true });
  await setPersistence(secondaryAuth, inMemoryPersistence);

  try {
    const operations = createAuthOperations({
      auth: secondaryAuth, createUserWithEmailAndPassword,
      signInWithEmailAndPassword, signOut, sendEmailVerification
    });
    const result = await operations.resendVerification(email, password);
    assert.deepEqual(result, { alreadyVerified: false });
    assert.equal(auth.currentUser, null, "primary app session must remain untouched");
    assert.equal(secondaryAuth.currentUser, null, "temporary verification session must be closed");
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp);
  }
});

test("AUTH-REG-10 stale async session work cannot overwrite a newer account session", async () => {
  const guard = createAuthSessionGuard();
  let releaseOld;
  let releaseNew;
  const oldGate = new Promise(resolve => { releaseOld = resolve; });
  const newGate = new Promise(resolve => { releaseNew = resolve; });
  let oldApplied = false;
  let newApplied = false;

  const oldSessionIsCurrent = guard.begin("old-user");
  const oldWork = (async () => {
    await oldGate;
    if (oldSessionIsCurrent()) oldApplied = true;
  })();

  const newSessionIsCurrent = guard.begin("new-user");
  const newWork = (async () => {
    await newGate;
    if (newSessionIsCurrent()) newApplied = true;
  })();

  // The newer account finishes first; the older request finishes afterwards.
  releaseNew();
  await newWork;
  releaseOld();
  await oldWork;

  assert.equal(newApplied, true, "the current session may publish its result");
  assert.equal(oldApplied, false, "stale session work must not publish over the current account");
});


test("AUTH-REG-11 login closes the session when refreshing the accepted credential fails", async () => {
  const user = { emailVerified: true, reload: async () => { throw new Error("synthetic reload failure"); } };
  const authMock = { currentUser: user };
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async auth => { auth.currentUser = null; },
    sendEmailVerification: async () => {}
  });

  await assert.rejects(
    operations.login("person@example.invalid", "synthetic-password"),
    error => error.code === "auth/login-refresh-failed" && error.cause?.message === "synthetic reload failure"
  );
  assert.equal(authMock.currentUser, null, "failed post-login refresh must close the newly opened session");
});

test("AUTH-REG-12 login reports an uncertain session when refresh and cleanup both fail", async () => {
  const user = { emailVerified: true, reload: async () => { throw new Error("reload unavailable"); } };
  const authMock = { currentUser: user };
  const cleanupError = new Error("sign-out unavailable");
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async () => { throw cleanupError; },
    sendEmailVerification: async () => {}
  });

  await assert.rejects(
    operations.login("person@example.invalid", "synthetic-password"),
    error => error.code === "auth/login-session-cleanup-failed" &&
      error.cause?.message === "reload unavailable" && error.cleanupError === cleanupError
  );
  assert.equal(authMock.currentUser, user, "test confirms cleanup failure is not misreported as a closed session");
});

test("AUTH-REG-13 unverified login reports sign-out failure instead of hiding an active session", async () => {
  const user = { emailVerified: false, reload: async () => {} };
  const authMock = { currentUser: user };
  const cleanupError = new Error("sign-out unavailable");
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async () => { throw cleanupError; },
    sendEmailVerification: async () => {}
  });

  await assert.rejects(
    operations.login("person@example.invalid", "synthetic-password"),
    error => error.code === "auth/unverified-session-cleanup-failed" && error.cleanupError === cleanupError
  );
});

test("AUTH-REG-14 resend reports cleanup failure while preserving the original operation error", async () => {
  const operationError = new Error("verification reload failed");
  const cleanupError = new Error("temporary session sign-out failed");
  const user = { emailVerified: false, reload: async () => { throw operationError; } };
  const authMock = { currentUser: user };
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async () => { throw cleanupError; },
    sendEmailVerification: async () => {}
  });

  await assert.rejects(
    operations.resendVerification("person@example.invalid", "synthetic-password"),
    error => error.code === "auth/resend-session-cleanup-failed" &&
      error.cause === operationError && error.cleanupError === cleanupError
  );
});

test("AUTH-REG-15 registration reports both verification and cleanup failures", async () => {
  const verificationError = new Error("verification transport unavailable");
  const cleanupError = new Error("sign-out unavailable");
  const user = { emailVerified: false };
  const authMock = { currentUser: user };
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => ({ user }),
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async () => { throw cleanupError; },
    sendEmailVerification: async () => { throw verificationError; }
  });

  await assert.rejects(
    operations.register("person@example.invalid", "synthetic-password"),
    error => error.code === "auth/verification-and-signout-failed" &&
      error.cause === verificationError && error.cleanupError === cleanupError
  );
});

test("AUTH-REG-16 a pending account creation is not reported as completed early", async () => {
  let completeCreation;
  const creation = new Promise(resolve => { completeCreation = resolve; });
  const user = { emailVerified: false };
  const authMock = { currentUser: null };
  let settled = false;
  const operations = createAuthOperations({
    auth: authMock,
    createUserWithEmailAndPassword: async () => creation,
    signInWithEmailAndPassword: async () => ({ user }),
    signOut: async auth => { auth.currentUser = null; },
    sendEmailVerification: async () => {}
  });

  const pending = operations.register("person@example.invalid", "synthetic-password")
    .then(value => { settled = true; return value; });
  await Promise.resolve();
  assert.equal(settled, false, "an in-flight account creation must remain in flight");
  completeCreation({ user });
  await pending;
  assert.equal(settled, true);
});
