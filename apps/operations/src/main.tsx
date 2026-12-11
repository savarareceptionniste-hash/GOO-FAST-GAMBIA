import React from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

function App() {
  return (
    <main className="shell">
      <header><div className="brand">YOUGO</div><div className="tagline">Goo Fast Gambia</div></header>
      <section className="panel">
        <p className="eyebrow">OPERATIONS</p>
        <h1>Centre de supervision</h1>
        <p>Gestion des chauffeurs, véhicules, zones, courses et incidents.</p>
        <div className="notice">Interface initiale — authentification et données opérationnelles non connectées.</div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
