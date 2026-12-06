import UploadForm from "./upload-form";

export default function Home() {
  return (
    <main style={{ maxWidth: 960, margin: "40px auto", padding: 24 }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ color: "#596579", fontWeight: 700, letterSpacing: 1 }}>GESTIONE DOCUMENTI</p>
        <h1 style={{ fontSize: 34, margin: "8px 0" }}>Turni GPG</h1>
        <p style={{ color: "#596579", lineHeight: 1.6 }}>
          Acquisizione controllata di buste paga e turni. Ogni dato estratto resta da verificare prima di qualsiasi confronto o calcolo.
        </p>
      </header>
      <UploadForm />
      <footer style={{ marginTop: 22, color: "#697586", fontSize: 13, lineHeight: 1.5 }}>
        Ambiente di sviluppo: non usare dati personali reali finché non saranno completati autenticazione utenti, autorizzazioni e verifiche di sicurezza.
      </footer>
    </main>
  );
}
