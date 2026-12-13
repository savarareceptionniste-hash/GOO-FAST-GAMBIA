import React, { FormEvent, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient, Session } from "@supabase/supabase-js";
import "./style.css";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

type DriverRow = {
  id: string; user_id: string; approval_status: string; availability: string; created_at: string;
  profiles: { full_name: string | null; phone: string | null } | null;
};
type DriverDocumentRow = { id: string; entity_type: string; entity_id: string; document_type: string; mime_type: string | null; review_status: string; reviewed_at: string | null; created_at: string };
type DriverDetailVehicle = { id: string; category: string; make: string | null; model: string | null; registration_number: string; approval_status: string };
type DriverDetail = {
  driver: { id: string; user_id: string; approval_status: string; availability: string; licence_number: string | null; service_area: string | null; application_submitted_at: string | null; created_at: string };
  profile: { full_name: string | null; phone: string | null; address: string | null; date_of_birth: string | null } | null;
  vehicles: DriverDetailVehicle[];
  documents: DriverDocumentRow[];
  location: DriverLocationRow | null;
};
type ClientRow = { id: string; full_name: string | null; phone: string | null; created_at: string; account_status: "active" | "suspended"; banned_until: string | null };
type ClientRideRow = { id: string; status: string; vehicle_category: string; fare_estimate_gmd: number | null; currency: string | null; requested_at: string };
type ClientTicketRow = { id: string; category: string; status: string; created_at: string; description: string };
type ClientDetail = {
  profile: { id: string; full_name: string | null; phone: string | null; address: string | null; date_of_birth: string | null; created_at: string } | null;
  rides: ClientRideRow[];
  tickets: ClientTicketRow[];
};
type VehicleRow = {
  id: string; driver_profile_id: string; category: string; make: string | null; model: string | null;
  registration_number: string; approval_status: string; created_at: string;
  driver_profiles: { user_id: string; profiles: { full_name: string | null; phone: string | null } | null } | null;
};
type AuditRow = {
  id: string; actor_user_id: string; action: string; entity_type: string; entity_id: string;
  previous_data: Record<string, unknown>; new_data: Record<string, unknown>; reason: string | null; created_at: string;
};
type SimpleRow = Record<string, string | number | boolean | null>;
type RideRow = SimpleRow & {
  id: string; passenger_user_id: string; assigned_driver_profile_id: string | null; assigned_vehicle_id: string | null;
  status: string; vehicle_category: string; fare_estimate_gmd: number | null; currency: string | null;
  requested_at: string; pickup_lat: number | null; pickup_lng: number | null; destination_lat: number | null; destination_lng: number | null;
  dispatch_round: number;
};
type RideOfferRow = { id: string; ride_id: string; driver_profile_id: string; status: string; offered_at: string; expires_at: string; responded_at: string | null };
type MatchingLocationRow = { driver_profile_id: string; latitude: number; longitude: number; accuracy_meters: number | null; recorded_at: string };
type RideEventRow = { id: string; event_type: string; event_data: Record<string, unknown> | null; created_at: string };
type DriverLocationRow = { latitude: number; longitude: number; accuracy_meters: number | null; recorded_at: string };
type DashboardData = {
  clients: ClientRow[]; drivers: DriverRow[]; vehicles: VehicleRow[]; rides: RideRow[]; incidents: SimpleRow[];
  zones: SimpleRow[]; audit: AuditRow[]; offers: RideOfferRow[]; locations: MatchingLocationRow[];
  counts: { clients: number; drivers: number; vehicles: number; rides: number; incidents: number; zones: number };
};

type Tab = "overview" | "matching" | "clients" | "drivers" | "vehicles" | "support" | "audit" | "rides" | "zones";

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
  const [tab, setTab] = useState<Tab>("overview");
  const [actionId, setActionId] = useState("");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [clientDetail, setClientDetail] = useState<ClientDetail | null>(null);
  const [clientDetailLoading, setClientDetailLoading] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [driverDetail, setDriverDetail] = useState<DriverDetail | null>(null);
  const [driverDetailLoading, setDriverDetailLoading] = useState(false);
  const [documentActionId, setDocumentActionId] = useState("");
  const [clientAccountActionId, setClientAccountActionId] = useState("");
  const [zoneStatusActionId, setZoneStatusActionId] = useState("");
  const [rideSearch, setRideSearch] = useState("");
  const [selectedRideId, setSelectedRideId] = useState("");
  const [rideEvents, setRideEvents] = useState<RideEventRow[]>([]);
  const [rideLocation, setRideLocation] = useState<DriverLocationRow | null>(null);
  const [rideDetailLoading, setRideDetailLoading] = useState(false);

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
      const [clients, clientStatuses, drivers, vehicles, rides, incidents, zones, clientCount, driverCount, vehicleCount, rideCount, incidentCount, zoneCount, audit, offers, locations] = await Promise.all([
        supabase.from("profiles").select("id,full_name,phone,created_at").eq("account_role", "passenger").order("created_at", { ascending: false }).limit(200),
        supabase.rpc("admin_list_client_account_status"),
        supabase.from("driver_profiles").select("id,user_id,approval_status,availability,created_at,profiles!driver_profiles_user_id_fkey(full_name,phone)").order("created_at", { ascending: false }).limit(100),
        supabase.from("vehicles").select("id,driver_profile_id,category,make,model,registration_number,approval_status,created_at,driver_profiles!vehicles_driver_profile_id_fkey(user_id,profiles!driver_profiles_user_id_fkey(full_name,phone))").order("created_at", { ascending: false }).limit(100),
        supabase.from("rides").select("id,passenger_user_id,assigned_driver_profile_id,assigned_vehicle_id,status,vehicle_category,fare_estimate_gmd,currency,requested_at,pickup_lat,pickup_lng,destination_lat,destination_lng,dispatch_round").order("requested_at", { ascending: false }).limit(100),
        supabase.from("incident_reports").select("id,category,status,created_at").order("created_at", { ascending: false }).limit(8),
        supabase.from("service_zones").select("id,name,is_active,created_at").order("created_at", { ascending: false }).limit(100),
        supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_role", "passenger"),
        supabase.from("driver_profiles").select("id", { count: "exact", head: true }),
        supabase.from("vehicles").select("id", { count: "exact", head: true }),
        supabase.from("rides").select("id", { count: "exact", head: true }),
        supabase.from("incident_reports").select("id", { count: "exact", head: true }),
        supabase.from("service_zones").select("id", { count: "exact", head: true }),
        supabase.from("admin_audit_logs").select("id,actor_user_id,action,entity_type,entity_id,previous_data,new_data,reason,created_at").order("created_at", { ascending: false }).limit(50),
        supabase.from("ride_offers").select("id,ride_id,driver_profile_id,status,offered_at,expires_at,responded_at").order("offered_at", { ascending: false }).limit(200),
        supabase.from("driver_locations").select("driver_profile_id,latitude,longitude,accuracy_meters,recorded_at").order("recorded_at", { ascending: false }).limit(100)
      ]);
      const firstError = [clients, clientStatuses, drivers, vehicles, rides, incidents, zones, clientCount, driverCount, vehicleCount, rideCount, incidentCount, zoneCount, audit, offers, locations].find((result) => result.error)?.error;
      if (firstError) throw firstError;
      setData({
        clients: ((clients.data ?? []) as Omit<ClientRow, "account_status" | "banned_until">[]).map(client => {
          const status = (clientStatuses.data ?? []).find((item: { user_id: string; account_status: string; banned_until: string | null }) => item.user_id === client.id);
          return { ...client, account_status: status?.account_status === "suspended" ? "suspended" as const : "active" as const, banned_until: status?.banned_until ?? null };
        }),
        drivers: (drivers.data ?? []) as unknown as DriverRow[],
        vehicles: (vehicles.data ?? []) as unknown as VehicleRow[],
        rides: (rides.data ?? []) as RideRow[], incidents: (incidents.data ?? []) as SimpleRow[],
        zones: (zones.data ?? []) as SimpleRow[], audit: (audit.data ?? []) as unknown as AuditRow[],
        offers: (offers.data ?? []) as RideOfferRow[], locations: (locations.data ?? []) as MatchingLocationRow[],
        counts: {
          clients: clientCount.count ?? 0, drivers: driverCount.count ?? 0, vehicles: vehicleCount.count ?? 0,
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

  useEffect(() => {
    if (!supabase || !session || !selectedDriverId) {
      setDriverDetail(null);
      setDriverDetailLoading(false);
      return;
    }
    let active = true;
    setDriverDetailLoading(true);
    const loadDriverDetail = async () => {
      const { data: driver, error: driverError } = await supabase.from("driver_profiles")
        .select("id,user_id,approval_status,availability,licence_number,service_area,application_submitted_at,created_at")
        .eq("id", selectedDriverId).maybeSingle();
      if (driverError) throw driverError;
      if (!driver) throw new Error("Dossier conducteur introuvable.");
      const [profile, vehicles, documents, location] = await Promise.all([
        supabase.from("profiles").select("full_name,phone,address,date_of_birth").eq("id", driver.user_id).maybeSingle(),
        supabase.from("vehicles").select("id,category,make,model,registration_number,approval_status").eq("driver_profile_id", selectedDriverId).order("created_at", { ascending: false }),
        supabase.from("driver_documents").select("id,entity_type,entity_id,document_type,mime_type,review_status,reviewed_at,created_at").eq("driver_profile_id", selectedDriverId).order("created_at", { ascending: false }),
        supabase.from("driver_locations").select("latitude,longitude,accuracy_meters,recorded_at").eq("driver_profile_id", selectedDriverId).order("recorded_at", { ascending: false }).limit(1).maybeSingle()
      ]);
      const firstError = profile.error || vehicles.error || documents.error || location.error;
      if (firstError) throw firstError;
      if (!active) return;
      setDriverDetail({
        driver: driver as DriverDetail["driver"],
        profile: profile.data as DriverDetail["profile"],
        vehicles: (vehicles.data ?? []) as DriverDetailVehicle[],
        documents: (documents.data ?? []) as DriverDocumentRow[],
        location: location.data as DriverLocationRow | null
      });
    };
    loadDriverDetail().catch(err => {
      if (active) setError(err instanceof Error ? err.message : "Impossible de charger le dossier conducteur.");
    }).finally(() => {
      if (active) setDriverDetailLoading(false);
    });
    return () => { active = false; };
  }, [session, selectedDriverId]);

  async function reviewDriverDocument(documentId: string, nextStatus: "approved" | "rejected", label: string) {
    if (!supabase || !driverDetail || documentActionId) return;
    const action = nextStatus === "approved" ? "approuver" : "rejeter";
    if (!window.confirm(`Confirmer : ${action} le document « ${label} » ? Cette décision sera inscrite au journal d'audit.`)) return;
    const reason = window.prompt("Motif (facultatif) :") ?? "";
    setDocumentActionId(documentId); setError(""); setNotice("");
    try {
      const { error } = await supabase.rpc("admin_set_document_review", {
        p_document_id: documentId, p_new_status: nextStatus, p_reason: reason
      });
      if (error) throw error;
      const { data: documents, error: readError } = await supabase.from("driver_documents")
        .select("id,entity_type,entity_id,document_type,mime_type,review_status,reviewed_at,created_at")
        .eq("driver_profile_id", driverDetail.driver.id).order("created_at", { ascending: false });
      if (readError) throw readError;
      setDriverDetail(current => current ? { ...current, documents: (documents ?? []) as DriverDocumentRow[] } : current);
      setNotice(`Document « ${label} » : statut « ${nextStatus} » enregistré dans le journal d'audit.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "La décision sur le document n'a pas pu être enregistrée.");
    } finally {
      setDocumentActionId("");
    }
  }
  const selectedRide = data?.rides.find(ride => ride.id === selectedRideId) ?? null;
  useEffect(() => {
    if (!supabase || !session || !selectedRideId || !selectedRide) {
      setRideEvents([]);
      setRideLocation(null);
      setRideDetailLoading(false);
      return;
    }
    let active = true;
    setRideDetailLoading(true);
    const loadRideDetails = async () => {
      const [events, location] = await Promise.all([
        supabase.from("ride_events").select("id,event_type,event_data,created_at").eq("ride_id", selectedRideId).order("created_at", { ascending: true }).limit(50),
        selectedRide.assigned_driver_profile_id
          ? supabase.from("driver_locations").select("latitude,longitude,accuracy_meters,recorded_at").eq("driver_profile_id", selectedRide.assigned_driver_profile_id).order("recorded_at", { ascending: false }).limit(1).maybeSingle()
          : Promise.resolve({ data: null, error: null })
      ]);
      if (events.error) throw events.error;
      if (location.error) throw location.error;
      if (!active) return;
      setRideEvents((events.data ?? []) as RideEventRow[]);
      setRideLocation(location.data as DriverLocationRow | null);
    };
    loadRideDetails().catch(err => {
      if (active) setError(err instanceof Error ? err.message : "Impossible de charger les détails de la course.");
    }).finally(() => {
      if (active) setRideDetailLoading(false);
    });
    return () => { active = false; };
  }, [session, selectedRideId, selectedRide?.assigned_driver_profile_id]);


  useEffect(() => {
    if (!supabase || !session || !selectedClientId) {
      setClientDetail(null);
      setClientDetailLoading(false);
      return;
    }
    let active = true;
    setClientDetailLoading(true);
    Promise.all([
      supabase.from("profiles").select("id,full_name,phone,address,date_of_birth,created_at").eq("id", selectedClientId).maybeSingle(),
      supabase.from("rides").select("id,status,vehicle_category,fare_estimate_gmd,currency,requested_at").eq("passenger_user_id", selectedClientId).order("requested_at", { ascending: false }).limit(20),
      supabase.from("incident_reports").select("id,category,status,created_at,description").eq("reporter_user_id", selectedClientId).order("created_at", { ascending: false }).limit(20)
    ]).then(([profile, rides, tickets]) => {
      if (!active) return;
      const firstError = profile.error || rides.error || tickets.error;
      if (firstError) throw firstError;
      setClientDetail({
        profile: profile.data as ClientDetail["profile"],
        rides: (rides.data ?? []) as ClientRideRow[],
        tickets: (tickets.data ?? []) as ClientTicketRow[]
      });
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : "Impossible de charger le dossier client.");
    }).finally(() => {
      if (active) setClientDetailLoading(false);
    });
    return () => { active = false; };
  }, [session, selectedClientId]);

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

  async function changeClientAccountStatus(userId: string, action: "suspend" | "reactivate", label: string) {
    if (!supabase || clientAccountActionId) return;
    const verb = action === "suspend" ? "suspendre" : "réactiver";
    if (!window.confirm(`Confirmer : ${verb} le compte client « ${label} » ? La connexion sera bloquée ou rétablie. Les jetons d’accès déjà émis peuvent rester valides jusqu’à leur expiration.`)) return;
    const reason = window.prompt("Motif administratif (facultatif) :") ?? "";
    setClientAccountActionId(userId); setError(""); setNotice("");
    try {
      const { data: result, error: invokeError } = await supabase.functions.invoke("yougo-admin-account", {
        body: { user_id: userId, action, reason }
      });
      if (invokeError) throw invokeError;
      if (!result?.success) throw new Error(result?.error || "La modification du compte a échoué.");
      setNotice(result.changed === false ? "Le compte avait déjà ce statut." : `Compte client ${action === "suspend" ? "suspendu" : "réactivé"}.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de modifier ce compte client.");
    } finally {
      setClientAccountActionId("");
    }
  }

  async function changeZoneStatus(zoneId: string, nextActive: boolean, label: string) {
    if (!supabase || zoneStatusActionId) return;
    const verb = nextActive ? "activer" : "désactiver";
    if (!window.confirm(`Confirmer : ${verb} la zone « ${label} » ?`)) return;
    const reason = window.prompt("Motif administratif (facultatif) :") ?? "";
    setZoneStatusActionId(zoneId); setError(""); setNotice("");
    try {
      const { error: rpcError } = await supabase.rpc("admin_set_service_zone_status", {
        p_zone_id: zoneId, p_is_active: nextActive, p_reason: reason
      });
      if (rpcError) throw rpcError;
      setNotice(`Zone « ${label} » ${nextActive ? "activée" : "désactivée"} et décision enregistrée dans le journal d'audit.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de modifier cette zone.");
    } finally {
      setZoneStatusActionId("");
    }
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
        <Stat label="Clients" value={data.counts.clients} /><Stat label="Chauffeurs" value={data.counts.drivers} /><Stat label="Véhicules" value={data.counts.vehicles} />
        <Stat label="Courses" value={data.counts.rides} /><Stat label="Incidents" value={data.counts.incidents} /><Stat label="Zones" value={data.counts.zones} />
      </section>
      <nav className="tabs" aria-label="Gestion administrative">
        <button className={tab === "overview" ? "tab active" : "tab"} onClick={() => setTab("overview")}>Vue générale</button>
        <button className={tab === "clients" ? "tab active" : "tab"} onClick={() => setTab("clients")}>Clients ({data.clients.length})</button>
        <button className={tab === "rides" ? "tab active" : "tab"} onClick={() => setTab("rides")}>Courses ({data.counts.rides})</button>
        <button className={tab === "matching" ? "tab active" : "tab"} onClick={() => setTab("matching")}>Matching & Dispatch</button>
        <button className={tab === "drivers" ? "tab active" : "tab"} onClick={() => setTab("drivers")}>Chauffeurs ({data.drivers.length})</button>
        <button className={tab === "vehicles" ? "tab active" : "tab"} onClick={() => setTab("vehicles")}>Véhicules ({data.vehicles.length})</button>
        <button className={tab === "support" ? "tab active" : "tab"} onClick={() => setTab("support")}>Assistance ({data.counts.incidents})</button>
        <button className={tab === "audit" ? "tab active" : "tab"} onClick={() => setTab("audit")}>Journal d'audit ({data.audit.length})</button>
        <button className={tab === "zones" ? "tab active" : "tab"} onClick={() => setTab("zones")}>Zones ({data.counts.zones})</button>
      </nav>
      {tab === "overview" && <OperationsOverview data={data} onNavigate={setTab} />}
      {tab === "matching" && <MatchingDispatch data={data} onRefresh={() => void loadDashboard()} loading={loadingData} />}
      {tab === "clients" && <section className="panel data-panel"><div className="panel-heading"><div><h2>Comptes clients</h2><p>Consultez les informations autorisées, les courses et les signalements de chaque client.</p></div></div>
        {data.clients.length === 0 ? <p>Aucun compte client pour le moment.</p> : <div className="table-wrap"><table><thead><tr><th>Nom complet</th><th>Téléphone</th><th>Inscription</th><th>État du compte</th><th>Identifiant du compte</th><th>Dossier</th><th>Action</th></tr></thead><tbody>
          {data.clients.map((client) => <tr key={client.id}><td>{client.full_name || "—"}</td><td>{client.phone || "—"}</td><td>{formatDate(client.created_at)}</td><td><Status value={client.account_status} /></td><td className="mono">{client.id}</td><td><button className="small secondary" onClick={() => setSelectedClientId(selectedClientId === client.id ? "" : client.id)}>{selectedClientId === client.id ? "Fermer" : "Voir le dossier"}</button></td><td><button className={client.account_status === "suspended" ? "small" : "small danger"} disabled={!!clientAccountActionId} onClick={() => void changeClientAccountStatus(client.id, client.account_status === "suspended" ? "reactivate" : "suspend", client.full_name || client.id.slice(0, 8))}>{clientAccountActionId === client.id ? "Enregistrement…" : client.account_status === "suspended" ? "Réactiver" : "Suspendre"}</button></td></tr>)}
        </tbody></table></div>}
        {selectedClientId && <section className="client-detail">
          <div className="panel-heading"><div><h2>Dossier client</h2><p className="mono">{selectedClientId}</p></div><button className="secondary" onClick={() => setSelectedClientId("")}>Fermer le dossier</button></div>
          {clientDetailLoading ? <p>Chargement du dossier…</p> : !clientDetail?.profile ? <p>Les informations du profil ne sont pas disponibles.</p> : <>
            <div className="client-facts">
              <div><span>Nom complet</span><strong>{clientDetail.profile.full_name || "—"}</strong></div>
              <div><span>Téléphone</span><strong>{clientDetail.profile.phone || "—"}</strong></div>
              <div><span>Adresse</span><strong>{clientDetail.profile.address || "—"}</strong></div>
              <div><span>Date de naissance</span><strong>{clientDetail.profile.date_of_birth || "—"}</strong></div>
              <div><span>Inscription</span><strong>{formatDate(clientDetail.profile.created_at)}</strong></div>
            </div>
            <div className="client-detail-grid">
              <div><h3>Courses récentes ({clientDetail.rides.length})</h3>
                {clientDetail.rides.length === 0 ? <p>Aucune course enregistrée.</p> : <div className="table-wrap"><table><thead><tr><th>Date</th><th>Statut</th><th>Véhicule</th><th>Tarif estimé</th></tr></thead><tbody>
                  {clientDetail.rides.map(ride => <tr key={ride.id}><td>{formatDate(ride.requested_at)}</td><td>{ride.status}</td><td>{ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</td><td>{ride.fare_estimate_gmd == null ? "—" : `${Number(ride.fare_estimate_gmd).toFixed(0)} ${ride.currency || "GMD"}`}</td></tr>)}
                </tbody></table></div>}
              </div>
              <div><h3>Signalements ({clientDetail.tickets.length})</h3>
                {clientDetail.tickets.length === 0 ? <p>Aucun signalement.</p> : clientDetail.tickets.map(ticket => <article className="client-ticket" key={ticket.id}>
                  <strong>{ticket.category} · {ticket.status}</strong><small>{formatDate(ticket.created_at)}</small><p>{ticket.description}</p>
                </article>)}
              </div>
            </div>
          </>}
        </section>}
      </section>}
      {tab === "rides" && <section className="panel data-panel">
        <div className="panel-heading"><div><h2>Gestion des courses</h2><p>Consultez les 100 dernières courses, leur chronologie et la dernière position GPS connue du chauffeur.</p></div></div>
        <label className="ride-search">Rechercher une course<input value={rideSearch} onChange={event => setRideSearch(event.target.value)} placeholder="Référence, statut, client…" /></label>
        {(() => {
          const filtered = data.rides.filter(ride => [ride.id, ride.status, ride.vehicle_category, ride.passenger_user_id].some(value => value.toLowerCase().includes(rideSearch.trim().toLowerCase())));
          return filtered.length === 0 ? <p>Aucune course ne correspond à la recherche.</p> : <div className="table-wrap"><table><thead><tr><th>Référence</th><th>Date</th><th>Client</th><th>Statut</th><th>Véhicule</th><th>Tarif estimé</th><th>Détails</th></tr></thead><tbody>
            {filtered.map(ride => <tr key={ride.id}><td className="mono">{ride.id.slice(0, 8)}</td><td>{formatDate(ride.requested_at)}</td><td className="mono">{ride.passenger_user_id.slice(0, 8)}</td><td>{ride.status}</td><td>{ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</td><td>{ride.fare_estimate_gmd == null ? "—" : `${Number(ride.fare_estimate_gmd).toFixed(0)} ${ride.currency || "GMD"}`}</td><td><button className="small secondary" onClick={() => setSelectedRideId(selectedRideId === ride.id ? "" : ride.id)}>{selectedRideId === ride.id ? "Fermer" : "Voir"}</button></td></tr>)}
          </tbody></table></div>;
        })()}
        {selectedRide && <section className="ride-detail">
          <div className="panel-heading"><div><h3>Course {selectedRide.id.slice(0, 8)}</h3><p>{selectedRide.status} · {formatDate(selectedRide.requested_at)}</p></div><button className="secondary" onClick={() => setSelectedRideId("")}>Fermer</button></div>
          <div className="client-facts">
            <div><span>Identifiant client</span><strong className="mono">{selectedRide.passenger_user_id}</strong></div>
            <div><span>Chauffeur affecté</span><strong className="mono">{selectedRide.assigned_driver_profile_id || "Non affecté"}</strong></div>
            <div><span>Véhicule affecté</span><strong className="mono">{selectedRide.assigned_vehicle_id || "Non affecté"}</strong></div>
            <div><span>Prise en charge (GPS)</span><strong>{selectedRide.pickup_lat == null || selectedRide.pickup_lng == null ? "—" : `${selectedRide.pickup_lat.toFixed(5)}, ${selectedRide.pickup_lng.toFixed(5)}`}</strong></div>
            <div><span>Destination (GPS)</span><strong>{selectedRide.destination_lat == null || selectedRide.destination_lng == null ? "—" : `${selectedRide.destination_lat.toFixed(5)}, ${selectedRide.destination_lng.toFixed(5)}`}</strong></div>
            <div><span>Tarif estimé</span><strong>{selectedRide.fare_estimate_gmd == null ? "Non renseigné" : `${Number(selectedRide.fare_estimate_gmd).toFixed(0)} ${selectedRide.currency || "GMD"}`}</strong></div>
          </div>
          <h3>Dernière position GPS du chauffeur</h3>
          {rideDetailLoading ? <p>Chargement…</p> : !rideLocation ? <p>Aucune position GPS disponible pour cette course.</p> : <p className="ride-location">{rideLocation.latitude.toFixed(5)}, {rideLocation.longitude.toFixed(5)} · actualisée {formatDate(rideLocation.recorded_at)}{rideLocation.accuracy_meters == null ? "" : ` · précision ${Math.round(rideLocation.accuracy_meters)} m`}</p>}
          <h3>Chronologie de la course</h3>
          {rideDetailLoading ? <p>Chargement…</p> : rideEvents.length === 0 ? <p>Aucun événement enregistré.</p> : <div className="ride-events">{rideEvents.map(event => <article key={event.id}><strong>{event.event_type}</strong><small>{formatDate(event.created_at)}</small>{event.event_data && Object.keys(event.event_data).length > 0 ? <pre>{JSON.stringify(event.event_data, null, 2)}</pre> : null}</article>)}</div>}
        </section>}
      </section>}
      {tab === "drivers" && <section className="panel data-panel"><div className="panel-heading"><div><h2>Gestion des chauffeurs</h2><p>Examinez chaque demande, consultez le dossier et vérifiez les documents.</p></div></div>
        {data.drivers.length === 0 ? <p>Aucune demande de chauffeur pour le moment.</p> : <div className="table-wrap"><table><thead><tr><th>Chauffeur</th><th>Téléphone</th><th>Statut</th><th>Disponibilité</th><th>Inscription</th><th>Dossier</th><th>Actions</th></tr></thead><tbody>
          {data.drivers.map((driver) => <tr key={driver.id}><td>{driver.profiles?.full_name || driver.user_id.slice(0, 8)}</td><td>{driver.profiles?.phone || "—"}</td><td><Status value={driver.approval_status} /></td><td>{driver.availability}</td><td>{formatDate(driver.created_at)}</td><td><button className="small secondary" onClick={() => setSelectedDriverId(selectedDriverId === driver.id ? "" : driver.id)}>{selectedDriverId === driver.id ? "Fermer" : "Voir le dossier"}</button></td><td><ApprovalActions entityId={driver.id} status={driver.approval_status} busy={actionId === driver.id} onChange={(s) => void changeApproval("driver_profile", driver.id, s, "ce chauffeur")} /></td></tr>)}
        </tbody></table></div>}
        {selectedDriverId && <section className="client-detail">
          <div className="panel-heading"><div><h2>Dossier conducteur</h2><p className="mono">{selectedDriverId}</p></div><button className="secondary" onClick={() => setSelectedDriverId("")}>Fermer le dossier</button></div>
          {driverDetailLoading ? <p>Chargement du dossier…</p> : !driverDetail ? <p>Le dossier conducteur n’est pas disponible.</p> : <>
            <div className="client-facts">
              <div><span>Nom complet</span><strong>{driverDetail.profile?.full_name || "—"}</strong></div>
              <div><span>Téléphone</span><strong>{driverDetail.profile?.phone || "—"}</strong></div>
              <div><span>Adresse</span><strong>{driverDetail.profile?.address || "—"}</strong></div>
              <div><span>Permis (numéro)</span><strong>{driverDetail.driver.licence_number || "Non renseigné"}</strong></div>
              <div><span>Zone de service</span><strong>{driverDetail.driver.service_area || "Non renseignée"}</strong></div>
              <div><span>Candidature reçue</span><strong>{driverDetail.driver.application_submitted_at ? formatDate(driverDetail.driver.application_submitted_at) : formatDate(driverDetail.driver.created_at)}</strong></div>
              <div><span>Disponibilité</span><strong>{driverDetail.driver.availability}</strong></div>
              <div><span>Dernière position GPS</span><strong>{driverDetail.location ? `${driverDetail.location.latitude.toFixed(5)}, ${driverDetail.location.longitude.toFixed(5)}` : "Non disponible"}</strong></div>
            </div>
            <h3>Véhicules du conducteur</h3>
            {driverDetail.vehicles.length === 0 ? <p>Aucun véhicule enregistré.</p> : <div className="table-wrap"><table><thead><tr><th>Catégorie</th><th>Marque / modèle</th><th>Immatriculation</th><th>Statut</th></tr></thead><tbody>
              {driverDetail.vehicles.map(vehicle => <tr key={vehicle.id}><td>{vehicle.category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</td><td>{[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "—"}</td><td>{vehicle.registration_number}</td><td><Status value={vehicle.approval_status} /></td></tr>)}
            </tbody></table></div>}
            <h3>Documents à vérifier ({driverDetail.documents.length})</h3>
            {driverDetail.documents.length === 0 ? <p>Aucun document transmis.</p> : <div className="table-wrap"><table><thead><tr><th>Type</th><th>Format</th><th>Soumis le</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
              {driverDetail.documents.map(document => <tr key={document.id}><td>{document.document_type} · {document.entity_type}</td><td>{document.mime_type || "—"}</td><td>{formatDate(document.created_at)}</td><td><Status value={document.review_status} /></td><td><div className="actions">
                {document.review_status !== "approved" && <button className="small" disabled={!!documentActionId} onClick={() => void reviewDriverDocument(document.id, "approved", document.document_type)}>Approuver</button>}
                {document.review_status !== "rejected" && <button className="small danger" disabled={!!documentActionId} onClick={() => void reviewDriverDocument(document.id, "rejected", document.document_type)}>Rejeter</button>}
                {documentActionId === document.id && <span className="muted">Enregistrement…</span>}
              </div></td></tr>)}
            </tbody></table></div>}
            <p className="footnote">Les fichiers eux-mêmes ne sont pas ouverts dans cette vue ; seul leur état administratif et leurs métadonnées sont affichés.</p>
          </>}
        </section>}
      </section>}
      {tab === "vehicles" && <section className="panel data-panel"><div className="panel-heading"><div><h2>Gestion des véhicules</h2><p>Vérifiez la catégorie et l'immatriculation avant approbation.</p></div></div>
        {data.vehicles.length === 0 ? <p>Aucun véhicule enregistré pour le moment.</p> : <div className="table-wrap"><table><thead><tr><th>Chauffeur</th><th>Catégorie</th><th>Marque / modèle</th><th>Immatriculation</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
          {data.vehicles.map((vehicle) => <tr key={vehicle.id}><td>{vehicle.driver_profiles?.profiles?.full_name || vehicle.driver_profiles?.user_id.slice(0, 8) || "—"}</td><td>{vehicle.category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</td><td>{[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "—"}</td><td>{vehicle.registration_number}</td><td><Status value={vehicle.approval_status} /></td><td><ApprovalActions entityId={vehicle.id} status={vehicle.approval_status} busy={actionId === vehicle.id} onChange={(s) => void changeApproval("vehicle", vehicle.id, s, "ce véhicule")} /></td></tr>)}
        </tbody></table></div>}
      </section>}
      {tab === "support" && <SupportInbox client={supabase} session={session} onNotice={setNotice} onError={setError} />}
      {tab === "audit" && <section className="panel data-panel"><h2>Journal des décisions administratives</h2><p>Historique non modifiable des changements de statut.</p>
        {data.audit.length === 0 ? <p>Aucune décision enregistrée.</p> : <div className="table-wrap"><table><thead><tr><th>Date</th><th>Administrateur (UUID)</th><th>Objet</th><th>Identifiant</th><th>Ancien statut</th><th>Nouveau statut</th><th>Motif</th></tr></thead><tbody>
          {data.audit.map((entry) => <tr key={entry.id}><td>{formatDate(entry.created_at)}</td><td className="mono">{entry.actor_user_id.slice(0, 8)}…</td><td>{entry.entity_type === "driver_profile" ? "Chauffeur" : entry.entity_type === "vehicle" ? "Véhicule" : entry.entity_type === "driver_document" ? "Document conducteur" : entry.entity_type === "client_account" ? "Compte client" : entry.entity_type === "service_zone" ? "Zone de service" : entry.entity_type}</td><td className="mono">{entry.entity_id.slice(0, 8)}…</td><td>{String(entry.previous_data.approval_status ?? entry.previous_data.review_status ?? entry.previous_data.account_status ?? (entry.previous_data.is_active === true ? "active" : entry.previous_data.is_active === false ? "inactive" : "—"))}</td><td><Status value={String(entry.new_data.approval_status ?? entry.new_data.review_status ?? entry.new_data.account_status ?? (entry.new_data.is_active === true ? "active" : entry.new_data.is_active === false ? "inactive" : "—"))} /></td><td>{entry.reason || "—"}</td></tr>)}
        </tbody></table></div>}
      </section>}
      {tab === "zones" && <section className="panel data-panel"><div className="panel-heading"><div><h2>Zones de service YOUGO</h2><p>Consultation des zones configurées et de leur état d’activation.</p></div></div>
        {data.zones.length === 0 ? <p>Aucune zone configurée.</p> : <div className="table-wrap"><table><thead><tr><th>Nom de la zone</th><th>État</th><th>Créée le</th><th>Identifiant</th><th>Action</th></tr></thead><tbody>
          {data.zones.map(zone => <tr key={String(zone.id)}><td>{String(zone.name || "—")}</td><td><span className={zone.is_active ? "status good" : "status bad"}>{zone.is_active ? "Active" : "Inactive"}</span></td><td>{formatDate(String(zone.created_at))}</td><td className="mono">{String(zone.id)}</td><td><button className={zone.is_active ? "small danger" : "small"} disabled={!!zoneStatusActionId} onClick={() => void changeZoneStatus(String(zone.id), !Boolean(zone.is_active), String(zone.name || zone.id))}>{zoneStatusActionId === String(zone.id) ? "Enregistrement…" : zone.is_active ? "Désactiver" : "Activer"}</button></td></tr>)}
        </tbody></table></div>}
        <p className="footnote">Toute activation ou désactivation exige une confirmation, un motif facultatif et crée une entrée dans le journal d’audit.</p>
      </section>}
      <section className="grid secondary-panels">
        <DataPanel title="Incidents récents" rows={data.incidents} fields={["category", "status", "created_at"]} />

      </section>
      <p className="footnote">Les changements de statut sont exécutés par une fonction SQL qui vérifie le rôle administrateur et écrit le journal dans la même transaction. Les clés secrètes ne sont pas exposées au navigateur.</p>
    </>}
  </main>;
}


function OperationsOverview({ data, onNavigate }: { data: DashboardData; onNavigate: (tab: Tab) => void }) {
  const onlineDrivers = data.drivers.filter(driver => driver.approval_status === "approved" && driver.availability === "online").length;
  const pendingDrivers = data.drivers.filter(driver => driver.approval_status === "pending").length;
  const pendingVehicles = data.vehicles.filter(vehicle => vehicle.approval_status === "pending").length;
  const activeRides = data.rides.filter(ride => !["completed", "cancelled", "rejected"].includes(ride.status)).length;
  const openIncidents = data.incidents.filter(row => ["open", "investigating"].includes(String(row.status))).length;
  const recentRides = data.rides.slice(0, 5);
  return <section className="operations-home">
    <div className="welcome-panel">
      <div><p className="eyebrow">PILOTAGE CENTRAL · CLIENT + DRIVER</p><h2>Bienvenue dans YOUGO Operations</h2><p>Supervisez les demandes, les chauffeurs, les véhicules et l’assistance depuis un seul espace.</p></div>
      <div className="system-pill"><span className="system-dot" /> Connexion aux données Supabase</div>
    </div>
    <div className="overview-kpis">
      <button className="overview-kpi" onClick={() => onNavigate("rides")}><span>Courses à suivre</span><strong>{activeRides}</strong><small>Sur les 100 dernières courses chargées</small></button>
      <button className="overview-kpi" onClick={() => onNavigate("drivers")}><span>Chauffeurs approuvés en ligne</span><strong>{onlineDrivers}</strong><small>Sur les chauffeurs affichés</small></button>
      <button className="overview-kpi" onClick={() => onNavigate("drivers")}><span>Dossiers chauffeurs en attente</span><strong>{pendingDrivers}</strong><small>À examiner</small></button>
      <button className="overview-kpi" onClick={() => onNavigate("vehicles")}><span>Véhicules en attente</span><strong>{pendingVehicles}</strong><small>À examiner</small></button>
    </div>
    <div className="overview-grid">
      <section className="panel overview-map">
        <div className="panel-heading"><div><h2>Carte opérationnelle</h2><p>Suivi géographique de la flotte et des prises en charge.</p></div><span className="status pending">À connecter</span></div>
        <div className="map-placeholder"><div className="map-rings"><span>GPS</span></div><strong>Carte en temps réel non activée</strong><p>Aucune position fictive n’est affichée. La carte sera branchée aux positions GPS réelles après configuration du service cartographique.</p></div>
      </section>
      <section className="panel overview-queue">
        <div className="panel-heading"><div><h2>Dernières courses</h2><p>Activité réellement enregistrée.</p></div><button className="secondary small" onClick={() => onNavigate("rides")}>Tout voir</button></div>
        {recentRides.length === 0 ? <p>Aucune course enregistrée pour le moment.</p> : <div className="overview-list">{recentRides.map(ride => <article key={ride.id}><div><strong>{ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</strong><small>{formatDate(ride.requested_at)}</small></div><Status value={ride.status} /></article>)}</div>}
      </section>
      <section className="panel overview-shortcuts">
        <div className="panel-heading"><div><h2>Accès rapide</h2><p>Les espaces de gestion du centre opérationnel.</p></div></div>
        <div className="shortcut-grid">
          <button onClick={() => onNavigate("matching")}><strong>Matching & Dispatch</strong><small>Demandes, offres et disponibilité GPS</small></button>
          <button onClick={() => onNavigate("clients")}><strong>Clients</strong><small>Comptes et historique</small></button>
          <button onClick={() => onNavigate("drivers")}><strong>Chauffeurs</strong><small>Profils et approbations</small></button>
          <button onClick={() => onNavigate("vehicles")}><strong>Véhicules</strong><small>Contrôle des véhicules</small></button>
          <button onClick={() => onNavigate("support")}><strong>Assistance</strong><small>{openIncidents} signalement(s) ouvert(s) parmi les récents</small></button>
          <button onClick={() => onNavigate("zones")}><strong>Zones de service</strong><small>Activation des zones</small></button>
          <button onClick={() => onNavigate("audit")}><strong>Journal d’audit</strong><small>Traçabilité administrative</small></button>
        </div>
      </section>
      <section className="panel overview-roadmap">
        <div className="panel-heading"><div><h2>Modules à intégrer progressivement</h2><p>Les fonctions non configurées restent clairement identifiées.</p></div></div>
        <ul><li><span className="roadmap-live">En place</span> Gestion Client, Driver, véhicules, courses, zones et assistance.</li><li><span className="roadmap-next">Prochaine étape</span> Matching GPS, rayon de recherche et verrouillage de la première acceptation.</li><li><span className="roadmap-next">À préparer</span> Carte live, notifications temps réel et supervision des courses.</li><li><span className="roadmap-later">Plus tard</span> Tarification, paiements et commissions après validation des règles commerciales.</li></ul>
      </section>
    </div>
    <p className="footnote">Les indicateurs sont calculés à partir des enregistrements chargés. Ils ne représentent pas encore un flux temps réel ni un inventaire complet de toute la flotte.</p>
  </section>;
}


function MatchingDispatch({ data, onRefresh, loading }: { data: DashboardData; onRefresh: () => void; loading: boolean }) {
  const now = Date.now();
  const activeRides = data.rides.filter(ride => ["searching", "offered"].includes(ride.status));
  const openOffers = data.offers.filter(offer => offer.status === "pending" && new Date(offer.expires_at).getTime() > now);
  const freshGps = data.locations.filter(location => {
    const age = (now - new Date(location.recorded_at).getTime()) / 1000;
    const driver = data.drivers.find(item => item.id === location.driver_profile_id);
    return age >= 0 && age <= 120 && location.accuracy_meters != null && location.accuracy_meters <= 100
      && driver?.approval_status === "approved" && driver.availability === "online";
  });
  const driverName = (id: string) => {
    const driver = data.drivers.find(item => item.id === id);
    return driver?.profiles?.full_name || id.slice(0, 8);
  };
  const radiusForRound = (round: number) => round === 1 ? "2 km" : round === 2 ? "4 km" : round === 3 ? "6 km" : "Non démarré";
  return <section className="matching-page">
    <div className="panel data-panel">
      <div className="panel-heading"><div><h2>Matching & Dispatch</h2><p>Supervision des demandes Client et des offres envoyées aux chauffeurs.</p></div><button className="secondary" onClick={onRefresh} disabled={loading}>{loading ? "Actualisation…" : "Actualiser"}</button></div>
      <div className="overview-kpis">
        <article className="overview-kpi"><span>Clients en recherche</span><strong>{activeRides.length}</strong><small>Sur les 100 dernières courses chargées</small></article>
        <article className="overview-kpi"><span>Offres en attente</span><strong>{openOffers.length}</strong><small>Chronomètres non expirés</small></article>
        <article className="overview-kpi"><span>Chauffeurs en ligne avec GPS récent</span><strong>{freshGps.length}</strong><small>Position ≤ 120 s, précision ≤ 100 m</small></article>
        <article className="overview-kpi"><span>Offres consultées</span><strong>{data.offers.length}</strong><small>200 dernières propositions chargées au maximum</small></article>
      </div>
    </div>
    <div className="panel data-panel">
      <div className="panel-heading"><div><h2>Demandes actives</h2><p>Chaque demande est envoyée aux chauffeurs admissibles par vagues successives.</p></div></div>
      {activeRides.length === 0 ? <p>Aucune demande en cours de recherche.</p> : <div className="table-wrap"><table><thead><tr><th>Course</th><th>Type</th><th>Statut</th><th>Tour / rayon</th><th>Offres ouvertes</th><th>Point client</th><th>Demande</th></tr></thead><tbody>
        {activeRides.map(ride => {
          const offers = data.offers.filter(offer => offer.ride_id === ride.id);
          const pending = offers.filter(offer => offer.status === "pending" && new Date(offer.expires_at).getTime() > now);
          return <tr key={ride.id}><td className="mono">{ride.id.slice(0, 8)}</td><td>{ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</td><td><Status value={ride.status} /></td><td>{ride.dispatch_round}/3 · {radiusForRound(ride.dispatch_round)}</td><td>{pending.length}</td><td>{ride.pickup_lat == null || ride.pickup_lng == null ? "—" : ride.pickup_lat.toFixed(4) + ", " + ride.pickup_lng.toFixed(4)}</td><td>{formatDate(ride.requested_at)}</td></tr>;
        })}
      </tbody></table></div>}
    </div>
    <div className="panel data-panel">
      <div className="panel-heading"><div><h2>Offres envoyées aux chauffeurs</h2><p>Le premier chauffeur qui accepte est confirmé par le serveur ; les autres offres sont annulées.</p></div></div>
      {data.offers.length === 0 ? <p>Aucune offre enregistrée pour le moment.</p> : <div className="table-wrap"><table><thead><tr><th>Course</th><th>Chauffeur</th><th>Statut</th><th>Envoyée à</th><th>Expiration</th><th>Chrono</th></tr></thead><tbody>
        {data.offers.slice(0, 80).map(offer => {
          const seconds = Math.max(0, Math.ceil((new Date(offer.expires_at).getTime() - now) / 1000));
          return <tr key={offer.id}><td className="mono">{offer.ride_id.slice(0, 8)}</td><td>{driverName(offer.driver_profile_id)}</td><td><Status value={offer.status} /></td><td>{formatDate(offer.offered_at)}</td><td>{formatDate(offer.expires_at)}</td><td>{offer.status === "pending" && seconds > 0 ? seconds + " s" : offer.status === "accepted" ? "Acceptée" : "Terminée"}</td></tr>;
        })}
      </tbody></table></div>}
    </div>
    <div className="panel data-panel">
      <div className="panel-heading"><div><h2>Chauffeurs et positions GPS</h2><p>Dernières positions connues, sans inventer de coordonnées.</p></div></div>
      {data.locations.length === 0 ? <p>Aucune position GPS reçue.</p> : <div className="table-wrap"><table><thead><tr><th>Chauffeur</th><th>Disponibilité</th><th>Latitude</th><th>Longitude</th><th>Précision</th><th>Actualisée</th></tr></thead><tbody>
        {data.locations.slice(0, 80).map(location => {
          const driver = data.drivers.find(item => item.id === location.driver_profile_id);
          const age = (now - new Date(location.recorded_at).getTime()) / 1000;
          const current = age >= 0 && age <= 120 && location.accuracy_meters != null && location.accuracy_meters <= 100;
          return <tr key={location.driver_profile_id}><td>{driverName(location.driver_profile_id)}</td><td>{driver?.availability || "—"} · {driver?.approval_status || "—"}</td><td>{location.latitude.toFixed(5)}</td><td>{location.longitude.toFixed(5)}</td><td>{location.accuracy_meters == null ? "—" : Math.round(location.accuracy_meters) + " m"}</td><td><Status value={current ? "active" : "inactive"} /> {formatDate(location.recorded_at)}</td></tr>;
        })}
      </tbody></table></div>}
    </div>
    <p className="footnote">Le matching utilise actuellement les rayons GPS de 2, 4 et 6 km, la catégorie du véhicule, l'approbation, la disponibilité, une position de moins de 120 secondes et une précision maximale de 100 m. Les chauffeurs reçoivent les offres via l'actualisation de l'application (4 secondes) ; les notifications push ne sont pas encore configurées. Les zones polygonales ne sont pas configurées, donc le rayon autour du point de prise en charge sert de périmètre de recherche.</p>
  </section>;
}

function Brand() { return <header><div className="brand">YOUGO</div><div className="tagline">Goo Fast Gambia</div></header>; }
function Stat({ label, value }: { label: string; value: number }) { return <article className="stat"><span>{label}</span><strong>{value.toLocaleString("fr-FR")}</strong></article>; }
function Status({ value }: { value: string }) {
  const tone = value === "approved" || value === "active" ? "good" : value === "rejected" || value === "suspended" || value === "inactive" ? "bad" : "pending";
  const label = value === "approved" ? "Approuvé" : value === "active" ? "Actif" : value === "inactive" ? "Inactif" : value === "rejected" ? "Rejeté" : value === "suspended" ? "Suspendu" : "En attente";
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


type SupportTicket = { id: string; ride_id: string | null; reporter_user_id: string; category: string; description: string; status: string; created_at: string; profiles?: { account_role: string } | { account_role: string }[] | null; };
type SupportMessage = { id: string; incident_report_id: string; author_user_id: string; author_role: "customer" | "driver" | "staff"; message: string; created_at: string; };
function supportReporterRole(ticket: SupportTicket): string | undefined {
  return Array.isArray(ticket.profiles)
    ? ticket.profiles[0]?.account_role
    : ticket.profiles?.account_role;
}

function SupportInbox({ client, session, onNotice, onError }: {
  client: NonNullable<typeof supabase>; session: Session; onNotice: (value: string) => void; onError: (value: string) => void;
}) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState("open");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [ticketSearch, setTicketSearch] = useState("");
  const [ticketStatusFilter, setTicketStatusFilter] = useState("all");
  const loadTickets = useCallback(async () => {
    setLoading(true); onError("");
    try {
      const { data, error } = await client.from("incident_reports").select("id,ride_id,reporter_user_id,category,description,status,created_at,profiles:profiles!incident_reports_reporter_user_id_fkey(account_role)").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const rows = (data ?? []) as SupportTicket[];
      setTickets(rows);
      if (selectedId && !rows.some(row => row.id === selectedId)) setSelectedId("");
    } catch (err) { onError(err instanceof Error ? err.message : "Impossible de charger les signalements."); }
    finally { setLoading(false); }
  }, [client, onError, selectedId]);
  useEffect(() => { void loadTickets(); }, [loadTickets]);
  const selected = tickets.find(ticket => ticket.id === selectedId) ?? null;
  const filteredTickets = tickets.filter(ticket =>
    (ticketStatusFilter === "all" || ticket.status === ticketStatusFilter) &&
    [ticket.id, ticket.reporter_user_id, ticket.category, ticket.description, ticket.status]
      .some(value => value.toLowerCase().includes(ticketSearch.trim().toLowerCase()))
  );
  useEffect(() => {
    if (!selectedId) { setMessages([]); return; }
    let active = true;
    client.from("support_messages").select("id,incident_report_id,author_user_id,author_role,message,created_at").eq("incident_report_id", selectedId).order("created_at", { ascending: true })
      .then(({ data, error }) => { if (!active) return; if (error) onError(error.message); else setMessages((data ?? []) as SupportMessage[]); });
    return () => { active = false; };
  }, [client, selectedId, onError]);
  useEffect(() => { if (selected) setStatus(selected.status); }, [selected?.id, selected?.status]);
  async function sendReply() {
    if (!selected || !reply.trim() || sending) return;
    setSending(true); onError("");
    try {
      const { error } = await client.from("support_messages").insert({ incident_report_id: selected.id, author_user_id: session.user.id, author_role: "staff", message: reply.trim() });
      if (error) throw error;
      setReply("");
      const { data, error: readError } = await client.from("support_messages").select("id,incident_report_id,author_user_id,author_role,message,created_at").eq("incident_report_id", selected.id).order("created_at", { ascending: true });
      if (readError) throw readError;
      setMessages((data ?? []) as SupportMessage[]); onNotice("Réponse envoyée à l’utilisateur.");
    } catch (err) { onError(err instanceof Error ? err.message : "La réponse n'a pas pu être envoyée."); }
    finally { setSending(false); }
  }
  async function saveStatus() {
    if (!selected || status === selected.status) return;
    setSending(true); onError("");
    try {
      const { error } = await client.from("incident_reports").update({ status }).eq("id", selected.id);
      if (error) throw error;
      onNotice("Statut du signalement mis à jour."); await loadTickets();
    } catch (err) { onError(err instanceof Error ? err.message : "Le statut n'a pas pu être modifié."); }
    finally { setSending(false); }
  }
  return <section className="panel data-panel">
    <div className="panel-heading"><div><h2>Boîte de réception — Assistance YOUGO</h2><p>Consultez les signalements des clients et des chauffeurs, répondez et suivez leur statut.</p></div>
      <button className="secondary" onClick={() => void loadTickets()} disabled={loading}>{loading ? "Actualisation…" : "Actualiser"}</button></div>
    <div className="support-layout"><div>
      <div className="support-filters">
        <input aria-label="Rechercher un signalement" value={ticketSearch} onChange={event => setTicketSearch(event.target.value)} placeholder="Rechercher un client, motif ou référence…" />
        <select aria-label="Filtrer par statut" value={ticketStatusFilter} onChange={event => setTicketStatusFilter(event.target.value)}>
          <option value="all">Tous les statuts</option><option value="open">Ouverts</option><option value="investigating">En cours d’examen</option><option value="resolved">Résolus</option><option value="closed">Fermés</option>
        </select>
        <small>{filteredTickets.length} / {tickets.length} signalements</small>
      </div>
      <div className="support-list">
        {tickets.length === 0 && !loading ? <p>Aucun signalement reçu.</p> : filteredTickets.length === 0 ? <p>Aucun signalement ne correspond au filtre.</p> : filteredTickets.map(ticket =>
          <button key={ticket.id} className={selectedId === ticket.id ? "support-ticket selected" : "support-ticket"} onClick={() => setSelectedId(ticket.id)}>
            <strong>{ticket.category}</strong><span>{ticket.description.slice(0, 100)}</span><small>{formatDate(ticket.created_at)} · {ticket.status}</small>
            <small className="mono">{ticket.id.slice(0, 8)} · {supportReporterRole(ticket) === "driver" ? "Chauffeur" : "Client"} {ticket.reporter_user_id.slice(0, 8)}</small>
          </button>)}
      </div>
    </div><div className="support-detail">
      {!selected ? <p>Sélectionnez un signalement pour afficher la conversation.</p> : <>
        <h3>{selected.category}</h3><p>{selected.description}</p>
        <p className="muted">{supportReporterRole(selected) === "driver" ? "Chauffeur" : "Client"} : <span className="mono">{selected.reporter_user_id}</span></p>
        <p className="muted">Course : <span className="mono">{selected.ride_id ?? "Demande générale"}</span></p>
        <div className="support-status"><label>Statut<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="open">Ouvert</option><option value="investigating">En cours d’examen</option><option value="resolved">Résolu</option><option value="closed">Fermé</option>
        </select></label><button onClick={() => void saveStatus()} disabled={sending || status === selected.status}>Enregistrer le statut</button></div>
        <h3>Conversation</h3><div className="support-messages">
          {messages.length === 0 ? <p>Aucun message supplémentaire.</p> : messages.map(message =>
            <article key={message.id} className={message.author_role === "staff" ? "support-message staff" : "support-message"}>
              <strong>{message.author_role === "staff" ? "Équipe YOUGO" : message.author_role === "driver" ? "Chauffeur" : "Client"}</strong><p>{message.message}</p><small>{formatDate(message.created_at)}</small>
            </article>)}
        </div>
        <label>Répondre à l’utilisateur<textarea rows={4} maxLength={5000} value={reply} onChange={event => setReply(event.target.value)} placeholder="Écrivez votre réponse…" /></label>
        <button onClick={() => void sendReply()} disabled={sending || !reply.trim()}>{sending ? "Envoi…" : "Envoyer la réponse"}</button>
      </>}
    </div></div>
  </section>;
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);