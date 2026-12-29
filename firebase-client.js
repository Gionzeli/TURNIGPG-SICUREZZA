// Modulo Firebase per Turni GPG. Richiede firebase-config.js compilato.
import { createAuthOperations } from "./firebase-auth-operations.js";
const { firebaseConfig, ADMIN_EMAIL } = window.TURNI_FIREBASE_CONFIG || {};
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, sendEmailVerification, sendPasswordResetEmail, onAuthStateChanged,
  setPersistence, inMemoryPersistence,
  EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, collection, addDoc,
  query, orderBy, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const configured = firebaseConfig && firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("INSERISCI_")
  && firebaseConfig.projectId && !firebaseConfig.projectId.startsWith("INSERISCI_")
  && firebaseConfig.appId && !firebaseConfig.appId.startsWith("INSERISCI_");
if (!configured) throw new Error("Configurazione Firebase mancante: completa firebase-config.js.");

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const adminEmail = String(ADMIN_EMAIL || "").toLowerCase();

const authOperations = createAuthOperations({
  auth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, sendEmailVerification
});
export const { register, login } = authOperations;
export async function verifyPinResetPassword(password) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error("Sessione Firebase non attiva. Accedi nuovamente al tuo account.");
  const credential = EmailAuthProvider.credential(user.email, password);
  await reauthenticateWithCredential(user, credential);
  return true;
}
export const logout = () => signOut(auth);
export const resetPassword = email => sendPasswordResetEmail(auth, email.trim());
export const watchAuth = (callback, onError) => onAuthStateChanged(auth, callback, onError);

// Il reinvio usa un Auth isolato: il login temporaneo non deve attivare
// gli observer della sessione principale né interferire con l'utente corrente.
let verificationOperationsPromise;
async function getVerificationOperations() {
  if (!verificationOperationsPromise) {
    verificationOperationsPromise = (async () => {
      const verificationApp = initializeApp(firebaseConfig, "turni-verification-resend");
      const verificationAuth = getAuth(verificationApp);
      await setPersistence(verificationAuth, inMemoryPersistence);
      return createAuthOperations({
        auth: verificationAuth, createUserWithEmailAndPassword,
        signInWithEmailAndPassword, signOut, sendEmailVerification
      });
    })().catch(error => {
      verificationOperationsPromise = null;
      throw error;
    });
  }
  return verificationOperationsPromise;
}
export async function resendVerification(email, password) {
  const operations = await getVerificationOperations();
  return operations.resendVerification(email, password);
}

export async function getAccess(uid) {
  const snap = await getDoc(doc(db, "members", uid));
  return snap.exists() ? snap.data() : null;
}
export async function submitAccessRequest(user, name, role = "", note = "") {
  await setDoc(doc(db, "accessRequests", user.uid), {
    uid: user.uid, email: user.email,
    name: String(name || "").trim().slice(0, 60),
    role: String(role || "").trim().slice(0, 60),
    note: String(note || "").trim().slice(0, 300),
    status: "pending", createdAt: serverTimestamp()
  });
}
export function watchMyNotifications(uid, callback) {
  return onSnapshot(query(collection(db, "notifications", uid, "items"), orderBy("createdAt", "desc")),
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}
export async function markNotificationRead(uid, notificationId) {
  await updateDoc(doc(db, "notifications", uid, "items", notificationId), { read: true });
}
export function watchAdminRequests(callback) {
  return onSnapshot(query(collection(db, "accessRequests"), orderBy("createdAt", "asc")),
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
}
export async function approveMember(uid, member, message = "La tua richiesta è stata approvata.") {
  await setDoc(doc(db, "members", uid), {
    active: true, name: String(member.name || "").slice(0, 60),
    start: member.start || "", end: member.end || "",
    email: String(member.email || ""), updatedAt: serverTimestamp()
  });
  await updateDoc(doc(db, "accessRequests", uid), { status: "approved", reviewedAt: serverTimestamp() });
  await addDoc(collection(db, "notifications", uid, "items"), {
    title: "Accesso approvato", message, read: false, createdAt: serverTimestamp()
  });
}
export async function suspendMember(uid) {
  await updateDoc(doc(db, "members", uid), { active: false, updatedAt: serverTimestamp() });
  await addDoc(collection(db, "notifications", uid, "items"), {
    title: "Accesso sospeso", message: "L'amministratore ha sospeso temporaneamente il tuo accesso.",
    read: false, createdAt: serverTimestamp()
  });
}
