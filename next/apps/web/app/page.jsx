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
      <details style={{ background: "white", border: "1px solid #dfe3e8", borderRadius: 12, padding: 14, marginBottom: 14 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>Come installare Turni GPG sul telefono</summary>
        <div style={{ color: "#475467", lineHeight: 1.55, fontSize: 14 }}>
          <p><strong>Android (Chrome):</strong> apri questa pagina, tocca il menu ⋮ e scegli “Installa app” oppure “Aggiungi a schermata Home”, se disponibile.</p>
          <p><strong>iPhone/iPad (Safari):</strong> apri la pagina in Safari, tocca Condividi e scegli “Aggiungi alla schermata Home”. La voce può variare in base alla versione di iOS/iPadOS.</p>
          <p>La prima apertura e il primo caricamento del motore OCR richiedono una connessione. Il PDF viene elaborato nel browser; non viene inviato a un server. La modalità offline completa, soprattutto OCR e aggiornamenti, deve ancora essere verificata sui dispositivi reali.</p>
        </div>
      </details>
      <LocalPdfDemo />
      <footer style={{ marginTop: 18, color: "#697586", fontSize: 13, lineHeight: 1.5 }}>
        La lettura automatica può commettere errori: controlla ogni valore prima di salvarlo o usarlo nei confronti. Esporta una copia di sicurezza dei dati importanti.
      </footer>
    </main>
  );
}
