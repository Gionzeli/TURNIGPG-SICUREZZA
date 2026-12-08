import LocalPdfDemo from "./demo-locale/local-pdf-demo";

export default function Home() {
  return (
    <main style={{
      width: "100%",
      maxWidth: 960,
      boxSizing: "border-box",
      margin: "0 auto",
      padding: "max(16px, env(safe-area-inset-top)) 16px max(28px, env(safe-area-inset-bottom))"
    }}>
      <header style={{ marginBottom: 18 }}>
        <p style={{ color: "#596579", fontWeight: 700, letterSpacing: 1, fontSize: 12 }}>GESTIONE DOCUMENTI · MODALITÀ LOCALE</p>
        <h1 style={{ fontSize: "clamp(27px, 6vw, 36px)", margin: "8px 0" }}>Turni GPG</h1>
        <p style={{ color: "#596579", lineHeight: 1.55, marginBottom: 0 }}>
          Leggi turni e cedolini direttamente dal telefono. I PDF originali e i dati che confermi vengono conservati nel browser di questo dispositivo, non in un archivio cloud.
        </p>
      </header>
      <LocalPdfDemo />
      <footer style={{ marginTop: 18, color: "#697586", fontSize: 13, lineHeight: 1.5 }}>
        La lettura automatica può commettere errori: controlla ogni valore prima di salvarlo o usarlo nei confronti. Esporta una copia di sicurezza dei dati importanti.
      </footer>
    </main>
  );
}
