"use client";

import { useEffect, useState } from "react";
import UploadForm from "./upload-form";
import DocumentArchive from "./document-archive";

const fieldStyle = {
  width: "100%", boxSizing: "border-box", padding: "11px 12px",
  border: "1px solid #cbd2dc", borderRadius: 8, font: "inherit"
};
const buttonStyle = {
  padding: "12px 16px", border: 0, borderRadius: 8,
  background: "#173b66", color: "white", fontWeight: 700, cursor: "pointer"
};

export default function Dashboard() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refreshSession() {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      setUser(response.ok ? data.user : null);
    } catch {
      setUser(null);
      setError("Servizio di autenticazione non raggiungibile.");
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => { refreshSession(); }, []);

  async function login(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Accesso non riuscito.");
      setUser(data.user);
      setPassword("");
    } catch (err) {
      setError(err.message || "Errore durante l'accesso.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Non è stato possibile chiudere la sessione.");
      setUser(null);
    } catch (err) {
      setError(err.message || "Errore durante la disconnessione.");
    } finally {
      setBusy(false);
    }
  }

  async function logoutAll() {
    if (!window.confirm("Vuoi chiudere tutte le sessioni attive su tutti i dispositivi?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout-all", { method: "POST" });
      if (!response.ok) throw new Error("Non è stato possibile revocare tutte le sessioni.");
      setUser(null);
    } catch (err) {
      setError(err.message || "Errore durante la revoca delle sessioni.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) return <p role="status">Verifica della sessione…</p>;

  if (!user) {
    return (
      <section style={{ maxWidth: 440, background: "white", border: "1px solid #dfe3e8", borderRadius: 14, padding: 22 }}>
        <h2 style={{ marginTop: 0 }}>Accedi</h2>
        <p style={{ color: "#596579", lineHeight: 1.5 }}>
          L'accesso è riservato agli account creati dall'amministratore. Non è prevista la registrazione pubblica.
        </p>
        <form onSubmit={login} style={{ display: "grid", gap: 14 }}>
          <label style={{ display: "grid", gap: 6 }}>
            Email
            <input type="email" autoComplete="username" required maxLength={254} value={email}
              onChange={event => setEmail(event.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>
            Password
            <input type="password" autoComplete="current-password" required maxLength={256} value={password}
              onChange={event => setPassword(event.target.value)} style={fieldStyle} />
          </label>
          <button type="submit" disabled={busy} style={{ ...buttonStyle, opacity: busy ? 0.6 : 1 }}>
            {busy ? "Accesso…" : "Entra"}
          </button>
        </form>
        {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      </section>
    );
  }

  return (
    <>
      <section style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18 }}>
        <p style={{ margin: 0, color: "#344054" }}>Accesso effettuato come <strong>{user.displayName || user.email}</strong></p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" onClick={logoutAll} disabled={busy} style={{ ...buttonStyle, background: "#8a3030" }}>
            Chiudi tutte le sessioni
          </button>
          <button type="button" onClick={logout} disabled={busy} style={{ ...buttonStyle, background: "#475467" }}>
            {busy ? "Attendi…" : "Esci"}
          </button>
        </div>
      </section>
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      <UploadForm />
      <DocumentArchive />
    </>
  );
}
