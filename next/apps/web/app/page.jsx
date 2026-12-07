import Dashboard from "./dashboard";

export default function Home() {
  return (
    <main style={{ maxWidth: 960, margin: "40px auto", padding: 24 }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ color: "#596579", fontWeight: 700, letterSpacing: 1 }}>GESTIONE DOCUMENTI</p>
        <h1 style={{ fontSize: 34, margin: "8px 0" }}>Turni GPG</h1>
        <p style={{ color: "#596579", lineHeight: 1.6 }}>
          Acquisizione controllata di buste paga e turni. Ogni dato estratto resta da verificare prima di qualsiasi confronto o calcolo.
        </p>
        <p style={{ marginTop: 14 }}>
          <a href="/demo-locale" style={{ color: "#174a7e", fontWeight: 700 }}>
            Apri la prova locale PDF (il documento resta nel browser)
          </a>
        </p>
      </header>
      <Dashboard />
      <footer style={{ marginTop: 22, color: "#697586", fontSize: 13, lineHeight: 1.5 }}>
        I documenti sono accessibili solo all'account proprietario. I dati estratti restano da verificare prima di qualsiasi calcolo.
      </footer>
    </main>
  );
}
