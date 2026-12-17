"use client";

/** Dernier filet : si l'application plante avant même ses écrans d'erreur, on affiche la cause réelle au lieu du message vide de Next. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#0b0b0f", color: "#fff", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
        <div style={{ maxWidth: 360 }}>
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ opacity: 0.7, fontSize: 14, margin: "0 0 12px", wordBreak: "break-word" }}>{String(error?.message ?? "").slice(0, 300)}</p>
          {error?.digest && <p style={{ opacity: 0.5, fontSize: 12, fontFamily: "monospace" }}>ref: {error.digest}</p>}
          <button onClick={() => window.location.reload()} style={{ marginTop: 12, borderRadius: 999, border: 0, padding: "10px 22px", fontWeight: 700, background: "#fff", color: "#000" }}>Reload</button>
        </div>
      </body>
    </html>
  );
}
