// Token di validità per le operazioni asincrone legate alla sessione Firebase.
export function createAuthSessionGuard() {
  let generation = 0;
  let currentUid = null;

  function begin(uid) {
    const normalizedUid = uid || null;
    currentUid = normalizedUid;
    const token = ++generation;
    return () => token === generation && currentUid === normalizedUid;
  }

  return { begin };
}
