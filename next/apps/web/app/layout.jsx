export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#f5f6f8"
};

export const metadata = {
  title: "Turni GPG",
  description: "Gestione verificabile di turni e buste paga"
};

export default function RootLayout({ children }) {
  return (
    <html lang="it">
      <body style={{ margin: 0, fontFamily: "Arial, sans-serif", background: "#f5f6f8", color: "#17202a", WebkitTextSizeAdjust: "100%" }}>
        {children}
      </body>
    </html>
  );
}
