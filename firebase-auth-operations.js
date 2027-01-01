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
      try {
        await signOut(auth);
      } catch (cleanupError) {
        throw Object.assign(new Error("L'account è stato creato, ma l'email di verifica non è stata inviata e la sessione temporanea non si è chiusa. Non ripetere la registrazione: usa il recupero dell'account o contatta l'amministratore."), {
          code: "auth/verification-and-signout-failed",
          cause: error,
          cleanupError
        });
      }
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
    let result;
    let operationError;
    try {
      await credential.user.reload();
      if (credential.user.emailVerified) result = { alreadyVerified: true };
      else {
        await sendEmailVerification(credential.user);
        result = { alreadyVerified: false };
      }
    } catch (error) {
      operationError = error;
    }

    try {
      await signOut(auth);
    } catch (cleanupError) {
      throw Object.assign(new Error("Il controllo dell'email è terminato, ma la sessione temporanea non si è chiusa. Non ripetere subito l'operazione: riapri la schermata di accesso e verifica lo stato dell'account."), {
        code: "auth/resend-session-cleanup-failed",
        cause: operationError,
        cleanupError
      });
    }
    if (operationError) throw operationError;
    return result;
  }

  async function login(email, password) {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    try {
      await credential.user.reload();
    } catch (error) {
      try {
        await signOut(auth);
      } catch (cleanupError) {
        throw Object.assign(new Error("Le credenziali sono state accettate, ma il controllo dell'account è fallito e la sessione non si è chiusa. Non ripetere subito l'accesso: riapri l'app e verifica lo stato della sessione."), {
          code: "auth/login-session-cleanup-failed",
          cause: error,
          cleanupError
        });
      }
      throw Object.assign(new Error("Accesso non completato: non è stato possibile aggiornare i dati dell'account. La sessione è stata chiusa; controlla la connessione e riprova."), {
        code: "auth/login-refresh-failed", cause: error
      });
    }
    if (!credential.user.emailVerified) {
      try {
        await signOut(auth);
      } catch (cleanupError) {
        throw Object.assign(new Error("L'indirizzo email non risulta verificato e la sessione non si è chiusa. Riapri l'app prima di riprovare."), {
          code: "auth/unverified-session-cleanup-failed",
          cleanupError
        });
      }
      throw Object.assign(new Error("Verifica prima il tuo indirizzo email: controlla la posta, oppure usa «Rinvia verifica»."), {
        code: "auth/email-not-verified"
      });
    }
    return credential.user;
  }

  return { register, resendVerification, login };
}
