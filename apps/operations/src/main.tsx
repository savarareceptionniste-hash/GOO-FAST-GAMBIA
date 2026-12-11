import React, { FormEvent, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient, Session } from "@supabase/supabase-js";
import "./style.css";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

type Row = Record<string, string | number | boolean | null>;
type DashboardData = {
  drivers: Row[];
  vehicles: Row[];
  rides: Row[];
  incidents: Row[];
  zones: Row[];
  counts: { drivers: number; vehicles: number; rides: number; incidents: number; zones: number };
};

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [data, setData] = useState<DashboardData | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    if (!supabase) { setChecking(false); return; }
    supabase.auth.getSession().then(({ data: result }) => {
      setSession(result.session);
      setChecking(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) { setData(null); setIsAdmin(null); }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!supabase || !session) return;
    setLoadingData(true);
    setError("");
    try {
      const { data: profile, error: profileError } = await supabase.from("profiles").select("account_role").eq("id", session.user.id).maybeSingle();
      if (profileError) throw profileError;
      if (profile?.account_role !== "admin") {
        setIsAdmin(false);
        setData(null);
        return;
      }
      setIsAdmin(true);
      const [drivers, vehicles, rides, incidents, zones, driverCount, vehicleCount, rideCount, incidentCount, zoneCount] = await Promise.all([
        supabase.from("driver_profiles").select("id, approval_status, availability, created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("vehicles").select("id, category, make, model, approval_status, created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("rides").select("id, status, vehicle_category, fare_estimate_gmd, currency, requested_at").order("requested_at", { ascending: false }).limit(10),
        supabase.from("incident_reports").select("id, category, status, created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("service_zones").select("id, name, is_active, created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("driver_profiles").select("id", { count: "exact", head: true }),
        supabase.from("vehicles").select("id", { count: "exact", head: true }),
        supabase.from("rides").select("id", { count: "exact", head: true }),
        supabase.from("incident_reports").select("id", { count: "exact", head: true }),
        supabase.from("service_zones").select("id", { count: "exact", head: true })
      ]);
      const firstError = [drivers, vehicles, rides, incidents, zones, driverCount, vehicleCount, rideCount, incidentCount, zoneCount].find((result) => result.error)?.error;
      if (firstError) throw firstError;
      setData({
        drivers: (drivers.data ?? []) as Row[],
        vehicles: (vehicles.data ?? []) as Row[],
        rides: (rides.data ?? []) as Row[],
        incidents: (incidents.data ?? []) as Row[],
        zones: (zones.data ?? []) as Row[],
        counts: {
          drivers: driverCount.count ?? 0, vehicles: vehicleCount.count ?? 0,
          rides: rideCount.count ?? 0, incidents: incidentCount.count ?? 0,
          zones: zoneCount.count ?? 0
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les données.");
    } finally {
      setLoadingData(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) void loadDashboard();
  }, [session, loadDashboard]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(""); setNotice("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (authError) setError(authError.message);
    else setPassword("");
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null); setData(null); setIsAdmin(null); setNotice("Vous êtes déconnecté.");
  }

  if (!supabase) return <main className="shell"><Brand /><section className="panel"><h1>Configuration requise</h1><p>Les variables VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY doivent être définies dans Vercel.</p></section></main>;
  if (checking) return <main className="shell"><Brand /><section className="panel">Vérification de la session…</section></main>;
  if (!session) return <main className="shell"><Brand /><section className="panel auth-panel"><p className="eyebrow">ESPACE SÉCURISÉ</p><h1>Connexion administrateur</h1><p>Connectez-vous avec votre compte YOUGO autorisé.</p>
    <form onSubmit={signIn}><label>Adresse e-mail<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    <label>Mot de passe<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    {error && <div className="error">{error}</div>}{notice && <div className="notice">{notice}</div>}
    <button disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button></form>
  </section></main>;

  if (isAdmin === false) return <main className="shell"><Brand /><section className="panel"><h1>Accès refusé</h1><p>Ce compte n’a pas le rôle administrateur YOUGO.</p><button onClick={signOut}>Se déconnecter</button></section></main>;

  return <main className="shell"><div className="topbar"><Brand /><div className="account"><span>{session.user.email}</span><button className="secondary" onClick={signOut}>Déconnexion</button></div></div>
    <section className="intro"><div><p className="eyebrow">YOUGO OPERATIONS</p><h1>Centre de supervision</h1><p>Vue en lecture seule des données opérationnelles en direct.</p></div><button className="secondary" onClick={() => void loadDashboard()} disabled={loadingData}>{loadingData ? "Actualisation…" : "Actualiser"}</button></section>
    {error && <div className="error">{error}</div>}
    {!data ? <section className="panel">Chargement des données Supabase…</section> : <>
      <section className="stats">
        <Stat label="Chauffeurs" value={data.counts.drivers} />
        <Stat label="Véhicules" value={data.counts.vehicles} />
        <Stat label="Courses" value={data.counts.rides} />
        <Stat label="Incidents" value={data.counts.incidents} />
        <Stat label="Zones" value={data.counts.zones} />
      </section>
      <section className="grid">
        <DataPanel title="Chauffeurs récents" rows={data.drivers} fields={["approval_status", "availability", "created_at"]} />
        <DataPanel title="Véhicules récents" rows={data.vehicles} fields={["category", "make", "model", "approval_status"]} />
        <DataPanel title="Courses récentes" rows={data.rides} fields={["status", "vehicle_category", "fare_estimate_gmd", "currency", "requested_at"]} />
        <DataPanel title="Incidents récents" rows={data.incidents} fields={["category", "status", "created_at"]} />
        <DataPanel title="Zones de service" rows={data.zones} fields={["name", "is_active"]} />
      </section>
      <p className="footnote">Les données affichées respectent les règles RLS de Supabase. Les actions de modification et d’approbation ne sont pas encore activées.</p>
    </>}
  </main>;
}

function Brand() { return <header><div className="brand">YOUGO</div><div className="tagline">Goo Fast Gambia</div></header>; }
function Stat({ label, value }: { label: string; value: number }) { return <article className="stat"><span>{label}</span><strong>{value.toLocaleString("fr-FR")}</strong></article>; }
function DataPanel({ title, rows, fields }: { title: string; rows: Row[]; fields: string[] }) {
  return <section className="panel data-panel"><h2>{title}</h2>{rows.length === 0 ? <p>Aucun enregistrement.</p> : <div className="table-wrap"><table><thead><tr>{fields.map((field) => <th key={field}>{field.replaceAll("_", " ")}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}>{fields.map((field) => <td key={field}>{String(row[field] ?? "—")}</td>)}</tr>)}</tbody></table></div>}</section>;
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
