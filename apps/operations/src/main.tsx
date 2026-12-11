import React, { FormEvent, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient, Session } from "@supabase/supabase-js";
import "./style.css";
import AuthConfirm from "./AuthConfirm";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

type DriverRow = {
  id: string; user_id: string; approval_status: string; availability: string; created_at: string;
  profiles: { full_name: string | null; phone: string | null } | null;
};
type VehicleRow = {
  id: string; driver_profile_id: string; category: string; make: string | null; model: string | null;
  registration_number: string; approval_status: string; created_at: string;
  driver_profiles: { user_id: string; profiles: { full_name: string | null; phone: string | null } | null } | null;
};
type DocumentRow = { id: string; driver_profile_id: string; entity_type: string; entity_id: string; document_type: string; storage_path: string; mime_type: string; review_status: string; created_at: string; signedUrl: string };
type AuditRow = {
  id: string; actor_user_id: string; action: string; entity_type: string; entity_id: string;
  previous_data: Record<string, unknown>; new_data: Record<string, unknown>; reason: string | null; created_at: string;
};
type SimpleRow = Record<string, string | number | boolean | null>;
type DashboardData = {
  drivers: DriverRow[]; vehicles: VehicleRow[]; documents: DocumentRow[]; rides: SimpleRow[]; incidents: SimpleRow[];
  zones: SimpleRow[]; audit: AuditRow[];
  counts: { drivers: number; vehicles: number; rides: number; incidents: number; zones: number };
};

type Tab = "drivers" | "vehicles" | "audit";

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
  const [tab, setTab] = useState<Tab>("drivers");
  const [actionId, setActionId] = useState("");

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
        setIsAdmin(false); setData(null); return;
      }
      setIsAdmin(true);
      const [drivers, vehicles, documents, rides, incidents, zones, driverCount, vehicleCount, rideCount, incidentCount, zoneCount, audit] = await Promise.all([
        supabase.from("driver_profiles").select("id,user_id,approval_status,availability,created_at,profiles!driver_profiles_user_id_fkey(full_name,phone)").order("created_at", { ascending: false }).limit(100),
        supabase.from("vehicles").select("id,driver_profile_id,category,make,model,registration_number,approval_status,created_at,driver_profiles!vehicles_driver_profile_id_fkey(user_id,profiles!driver_profiles_user_id_fkey(full_name,phone))").order("created_at", { ascending: false }).limit(100),
        supabase.from("driver_documents").select("id,driver_profile_id,entity_type,entity_id,document_type,storage_path,mime_type,review_status,created_at").order("created_at", { ascending: false }).limit(200),
        supabase.from("rides").select("id,status,vehicle_category,fare_estimate_gmd,currency,requested_at").order("requested_at", { ascending: false }).limit(10),
        supabase.from("incident_reports").select("id,category,status,created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("service_zones").select("id,name,is_active,created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("driver_profiles").select("id", { count: "exact", head: true }),
        supabase.from("vehicles").select("id", { count: "exact", head: true }),
        supabase.from("rides").select("id", { count: "exact", head: true }),
        supabase.from("incident_reports").select("id", { count: "exact", head: true }),
        supabase.from("service_zones").select("id", { count: "exact", head: true }),
        supabase.from("admin_audit_logs").select("id,actor_user_id,action,entity_type,entity_id,previous_data,new_data,reason,created_at").order("created_at", { ascending: false }).limit(50)
      ]);
      const firstError = [drivers, vehicles, documents, rides, incidents, zones, driverCount, vehicleCount, rideCount, incidentCount, zoneCount, audit].find((result) => result.error)?.error;
      if (firstError) throw firstError;
      const documentsWithLinks = await Promise.all((documents.data ?? []).map(async (doc) => {
        const { data: signed } = await supabase.storage.from("yougo-driver-documents").createSignedUrl(doc.storage_path, 3600);
        return { ...doc, signedUrl: signed?.signedUrl ?? "" };
      }));
      setData({
        drivers: (drivers.data ?? []) as unknown as DriverRow[],
        vehicles: (vehicles.data ?? []) as unknown as VehicleRow[],
        documents: documentsWithLinks as DocumentRow[],
        rides: (rides.data ?? []) as SimpleRow[], incidents: (incidents.data ?? []) as SimpleRow[],
        zones: (zones.data ?? []) as SimpleRow[], audit: (audit.data ?? []) as unknown as AuditRow[],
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

  useEffect(() => { if (session) void loadDashboard(); }, [session, loadDashboard]);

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

  async function changeApproval(entityType: "driver_profile" | "vehicle", entityId: string, status: "approved" | "rejected" | "suspended", label: string) {
    if (!supabase || !session) return;
    const action = status === "approved" ? "approuver" : status === "rejected" ? "rejeter" : "suspendre";
    if (!window.confirm(`Confirmer : ${action} ${label} ? Cette décision sera inscrite au journal d'audit.`)) return;
    const reason = window.prompt("Motif (facultatif) :") ?? "";
    setActionId(entityId); setError(""); setNotice("");
    try {
      const { error: rpcError } = await supabase.rpc("admin_set_approval", {
        p_entity_type: entityType, p_entity_id: entityId, p_new_status: status, p_reason: reason
      });
      if (rpcError) throw rpcError;
      setNotice(`${label} : statut « ${status} » enregistré dans le journal d'audit.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "La modification n'a pas pu être enregistrée.");
    } finally {
      setActionId("");
    }
  }

  async function changeDocumentReview(documentId: string, status: "approved" | "rejected") {
    if (!supabase || !session) return;
    const action = status === "approved" ? "approuver" : "rejeter";
    if (!window.confirm(`Confirmer : ${action} ce justificatif ? La décision sera inscrite au journal d'audit.`)) return;
    const reason = window.prompt("Motif (facultatif) :") ?? "";
    setActionId(documentId); setError(""); setNotice("");
    try {
      const { error: rpcError } = await supabase.rpc("admin_set_document_review", { p_document_id: documentId, p_new_status: status, p_reason: reason });
      if (rpcError) throw rpcError;
      setNotice(`Justificatif : statut « ${status} » enregistré.`);
      await loadDashboard();
    } catch (err) { setError(err instanceof Error ? err.message : "La décision n'a pas pu être enregistrée."); }
    finally { setActionId(""); }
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

  return <main className="shell">
    <div className="topbar"><Brand /><div className="account"><span>{session.user.email}</span><button className="secondary" onClick={signOut}>Déconnexion</button></div></div>
    <section className="intro"><div><p className="eyebrow">YOUGO OPERATIONS</p><h1>Centre de supervision</h1><p>Gestion sécurisée des chauffeurs et des véhicules.</p></div><button className="secondary" onClick={() => void loadDashboard()} disabled={loadingData}>{loadingData ? "Actualisation…" : "Actualiser"}</button></section>
    {error && <div className="error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
    {!data ? <section className="panel">Chargement des données Supabase…</section> : <>
      <section className="stats">
        <Stat label="Chauffeurs" value={data.counts.drivers} /><Stat label="Véhicules" value={data.counts.vehicles} />
        <Stat label="Courses" value={data.counts.rides} /><Stat label="Incidents" value={data.counts.incidents} /><Stat label="Zones" value={data.counts.zones} />
      </section>
      <nav className="tabs" aria-label="Gestion administrative">
        <button className={tab === "drivers" ? "tab active" : "tab"} onClick={() => setTab("drivers")}>Chauffeurs ({data.drivers.length})</button>
        <button className={tab === "vehicles" ? "tab active" : "tab"} onClick={() => setTab("vehicles")}>Véhicules ({data.vehicles.length})</button>
        <button className={tab === "audit" ? "tab active" : "tab"} onClick={() => setTab("audit")}>Journal d'audit ({data.audit.length})</button>
      </nav>
      {tab === "drivers" && <section className="panel data-panel"><div className="panel-heading"><div><h2>Gestion des chauffeurs</h2><p>Examinez chaque demande avant de prendre une décision.</p></div></div>
        {data.drivers.length === 0 ? <p>Aucune demande de chauffeur pour le moment.</p> : <div className="table-wrap"><table><thead><tr><th>Chauffeur</th><th>Téléphone</th><th>Statut</th><th>Disponibilité</th><th>Inscription</th><th>Actions</th></tr></thead><tbody>
          {data.drivers.map((driver) => <tr key={driver.id}><td>{driver.profiles?.full_name || driver.user_id.slice(0, 8)}</td><td>{driver.profiles?.phone || "—"}</td><td><Status value={driver.approval_status} /></td><td>{driver.availability}</td><td>{formatDate(driver.created_at)}</td><td><ApprovalActions entityId={driver.id} status={driver.approval_status} busy={actionId === driver.id} onChange={(s) => void changeApproval("driver_profile", driver.id, s, "ce chauffeur")} /></td></tr>)}
        </tbody></table></div>}
        <div className="panel-heading"><div><h2>Pièces justificatives des chauffeurs</h2><p>Les fichiers restent privés ; les liens de consultation sont temporaires.</p></div></div>
        {data.documents.length === 0 ? <p>Aucun justificatif reçu.</p> : <div className="table-wrap"><table><thead><tr><th>Document</th><th>Type</th><th>Chauffeur / véhicule</th><th>Statut</th><th>Fichier</th><th>Décision</th></tr></thead><tbody>
          {data.documents.map((doc) => <tr key={doc.id}><td>{doc.document_type.replaceAll("_", " ")}</td><td>{doc.entity_type === "driver_profile" ? "Chauffeur" : "Véhicule"}</td><td className="mono">{doc.entity_id.slice(0, 8)}…</td><td><Status value={doc.review_status} /></td><td>{doc.signedUrl ? <a href={doc.signedUrl} target="_blank" rel="noreferrer">Ouvrir le fichier</a> : "Indisponible"}</td><td><div className="actions">{doc.review_status !== "approved" && <button className="small" disabled={actionId === doc.id} onClick={() => void changeDocumentReview(doc.id, "approved")}>Valider</button>}{doc.review_status !== "rejected" && <button className="small danger" disabled={actionId === doc.id} onClick={() => void changeDocumentReview(doc.id, "rejected")}>Refuser</button>}</div></td></tr>)}
        </tbody></table></div>}
      </section>}
      {tab === "vehicles" && <section className="panel data-panel"><div className="panel-heading"><div><h2>Gestion des véhicules</h2><p>Vérifiez la catégorie et l'immatriculation avant approbation.</p></div></div>
        {data.vehicles.length === 0 ? <p>Aucun véhicule enregistré pour le moment.</p> : <div className="table-wrap"><table><thead><tr><th>Chauffeur</th><th>Catégorie</th><th>Marque / modèle</th><th>Immatriculation</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
          {data.vehicles.map((vehicle) => <tr key={vehicle.id}><td>{vehicle.driver_profiles?.profiles?.full_name || vehicle.driver_profiles?.user_id.slice(0, 8) || "—"}</td><td>{vehicle.category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</td><td>{[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "—"}</td><td>{vehicle.registration_number}</td><td><Status value={vehicle.approval_status} /></td><td><ApprovalActions entityId={vehicle.id} status={vehicle.approval_status} busy={actionId === vehicle.id} onChange={(s) => void changeApproval("vehicle", vehicle.id, s, "ce véhicule")} /></td></tr>)}
        </tbody></table></div>}
      </section>}
      {tab === "audit" && <section className="panel data-panel"><h2>Journal des décisions administratives</h2><p>Historique non modifiable des changements de statut.</p>
        {data.audit.length === 0 ? <p>Aucune décision enregistrée.</p> : <div className="table-wrap"><table><thead><tr><th>Date</th><th>Administrateur (UUID)</th><th>Objet</th><th>Identifiant</th><th>Ancien statut</th><th>Nouveau statut</th><th>Motif</th></tr></thead><tbody>
          {data.audit.map((entry) => <tr key={entry.id}><td>{formatDate(entry.created_at)}</td><td className="mono">{entry.actor_user_id.slice(0, 8)}…</td><td>{entry.entity_type === "driver_profile" ? "Chauffeur" : entry.entity_type === "vehicle" ? "Véhicule" : "Justificatif"}</td><td className="mono">{entry.entity_id.slice(0, 8)}…</td><td>{String(entry.previous_data.approval_status ?? "—")}</td><td><Status value={String(entry.new_data.approval_status ?? entry.new_data.review_status ?? "—")} /></td><td>{entry.reason || "—"}</td></tr>)}
        </tbody></table></div>}
      </section>}
      <section className="grid secondary-panels">
        <DataPanel title="Courses récentes" rows={data.rides} fields={["status", "vehicle_category", "fare_estimate_gmd", "currency", "requested_at"]} />
        <DataPanel title="Incidents récents" rows={data.incidents} fields={["category", "status", "created_at"]} />
        <DataPanel title="Zones de service" rows={data.zones} fields={["name", "is_active"]} />
      </section>
      <p className="footnote">Les changements de statut sont exécutés par une fonction SQL qui vérifie le rôle administrateur et écrit le journal dans la même transaction. Les clés secrètes ne sont pas exposées au navigateur.</p>
    </>}
  </main>;
}

function Brand() { return <header><div className="brand">YOUGO</div><div className="tagline">Goo Fast Gambia</div></header>; }
function Stat({ label, value }: { label: string; value: number }) { return <article className="stat"><span>{label}</span><strong>{value.toLocaleString("fr-FR")}</strong></article>; }
function Status({ value }: { value: string }) {
  const tone = value === "approved" ? "good" : value === "rejected" || value === "suspended" ? "bad" : "pending";
  const label = value === "approved" ? "Approuvé" : value === "rejected" ? "Rejeté" : value === "suspended" ? "Suspendu" : "En attente";
  return <span className={`status ${tone}`}>{label}</span>;
}
function ApprovalActions({ entityId, status, busy, onChange }: { entityId: string; status: string; busy: boolean; onChange: (status: "approved" | "rejected" | "suspended") => void }) {
  return <div className="actions">
    {status !== "approved" && <button className="small" disabled={busy} onClick={() => onChange("approved")}>Approuver</button>}
    {status !== "rejected" && <button className="small danger" disabled={busy} onClick={() => onChange("rejected")}>Rejeter</button>}
    {status !== "suspended" && status === "approved" && <button className="small secondary" disabled={busy} onClick={() => onChange("suspended")}>Suspendre</button>}
    {busy && <span className="muted">Enregistrement…</span>}
  </div>;
}
function formatDate(value: string) { return new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }); }
function DataPanel({ title, rows, fields }: { title: string; rows: SimpleRow[]; fields: string[] }) {
  return <section className="panel data-panel"><h2>{title}</h2>{rows.length === 0 ? <p>Aucun enregistrement.</p> : <div className="table-wrap"><table><thead><tr>{fields.map((field) => <th key={field}>{field.replaceAll("_", " ")}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}>{fields.map((field) => <td key={field}>{String(row[field] ?? "—")}</td>)}</tr>)}</tbody></table></div>}</section>;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {window.location.pathname === "/auth/confirm" ? <AuthConfirm /> : <App />}
  </React.StrictMode>
);
