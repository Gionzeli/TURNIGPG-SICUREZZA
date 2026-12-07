import LocalPdfDemo from "./local-pdf-demo";

export const metadata = {
  title: "Prova locale PDF — Turni GPG",
  description: "Lettura di PDF direttamente nel browser, senza caricamento del documento."
};

export default function LocalDemoPage() {
  return (
    <main style={{ maxWidth: 960, margin: "32px auto", padding: 24 }}>
      <p><a href="/">← Torna a Turni GPG</a></p>
      <header style={{ marginBottom: 22 }}>
        <p style={{ color: "#596579", fontWeight: 700, letterSpacing: 1 }}>MODALITÀ LOCALE</p>
        <h1 style={{ fontSize: 32, margin: "8px 0" }}>Lettura PDF privata</h1>
        <p style={{ color: "#596579", lineHeight: 1.6 }}>
          Prima verifica tecnica della lettura nel browser, separata dall'archivio e dal backend.
        </p>
      </header>
      <LocalPdfDemo />
      <footer style={{ marginTop: 18, color: "#697586", fontSize: 13, lineHeight: 1.5 }}>
        Demo limitata: il testo estratto serve a verificare la leggibilità del PDF. Non è ancora una lettura
        automatica certificata di cedolini o turni e non deve essere usata per calcoli retributivi.
      </footer>
    </main>
  );
}
