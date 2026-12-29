// Operazioni Firebase Auth condivise tra app e test emulator.
export function createAuthOperations({
  auth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, sendEmailVerification
}) {
  async function register(email, password) {
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    try {
      await sendEmailVerification(credential.user);
    } catch (error) {
      await signOut(auth).catch(() => {});
      throw Object.assign(new Error("Account creato, ma l'email di verifica non è stata inviata. Usa «Rinvia verifica» per completare la registrazione."), {
        code: "auth/verification-step-failed", cause: error
      });
    }
    try {
      await signOut(auth);
    } catch (error) {
      // La verifica è già stata inviata: non dichiarare erroneamente che l'invio è fallito.
      throw Object.assign(new Error("Email di verifica inviata, ma la sessione non si è chiusa correttamente. Chiudi la sessione e accedi dopo aver verificato l'indirizzo."), {
        code: "auth/signout-after-verification-failed", cause: error
      });
    }
    return credential.user;
  }

  async function resendVerification(email, password) {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    try {
      await credential.user.reload();
      if (credential.user.emailVerified) return { alreadyVerified: true };
      await sendEmailVerification(credential.user);
      return { alreadyVerified: false };
    } finally {
      await signOut(auth).catch(() => {});
    }
  }

  async function login(email, password) {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    await credential.user.reload();
    if (!credential.user.emailVerified) {
      await signOut(auth);
      throw Object.assign(new Error("Verifica prima il tuo indirizzo email: controlla la posta, oppure usa «Rinvia verifica»."), {
        code: "auth/email-not-verified"
      });
    }
    return credential.user;
  }

  return { register, resendVerification, login };
}
