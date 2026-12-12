import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as Location from "expo-location";
import * as DocumentPicker from "expo-document-picker";
import { AppMetrics, AppMetricsRoot } from "expo-observe";
import type { Session } from "@supabase/supabase-js";
import { dispatch, supabase } from "./src/lib/supabase";

type Driver = { id: string; approval_status: string; availability: string; licence_number?: string | null; service_area?: string | null; application_submitted_at?: string | null };
type DriverDocument = { id: string; document_type: string; review_status: string; entity_type: string; entity_id: string };
type Vehicle = { id: string; category: string; approval_status: string };
type Offer = { id: string; ride_id: string; expires_at: string; ride: { vehicle_category: string; pickup_lat: number; pickup_lng: number; destination_lat: number; destination_lng: number; fare_estimate_gmd: number | null; currency: string; requested_at: string } };

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [driver, setDriver] = useState<Driver | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [documents, setDocuments] = useState<DriverDocument[]>([]);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [licenceNumber, setLicenceNumber] = useState("");
  const [serviceArea, setServiceArea] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [category, setCategory] = useState<"car" | "tuk_tuk">("car");
  const [registration, setRegistration] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Connectez-vous ou créez votre compte chauffeur.");
  const watch = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); }).catch(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { data.subscription.unsubscribe(); watch.current?.remove(); };
  }, []);

  async function refreshDriver() {
    try {
      const result = await dispatch("apply_driver");
      setDriver(result.driver as Driver);
      const { data: profile } = await supabase.from("profiles").select("full_name,phone,address,date_of_birth").eq("id", session?.user.id ?? "").maybeSingle();
      setFullName(profile?.full_name ?? "");
      setPhone(profile?.phone ?? "");
      setAddress(profile?.address ?? "");
      setDateOfBirth(profile?.date_of_birth ?? "");
      setLicenceNumber(result.driver.licence_number ?? "");
      setServiceArea(result.driver.service_area ?? "");
      setMessage(result.driver.approval_status === "approved" ? "Profil chauffeur approuvé." : "Complétez votre dossier et transmettez les justificatifs requis.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Profil chauffeur indisponible."); }
  }

  useEffect(() => {
    if (ready) AppMetrics.markInteractive();
  }, [ready]);

  useEffect(() => {
    if (session) void refreshDriver();
    else { setDriver(null); setVehicles([]); setOffers([]); }
  }, [session]);

  useEffect(() => {
    if (!session || !driver || driver.approval_status !== "approved" || driver.availability !== "online") {
      watch.current?.remove(); watch.current = null; return;
    }
    let active = true;
    const send = async (p: Location.LocationObject) => {
      try {
        await dispatch("update_location", { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracyMeters: p.coords.accuracy ?? null });
      } catch (e) { if (active) setMessage(e instanceof Error ? e.message : "Mise à jour GPS impossible."); }
    };
    (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!active) return;
      if (permission.status !== "granted") {
        setMessage("Autorisez la localisation pour recevoir des courses.");
        await dispatch("set_availability", { online: false }).catch(() => undefined);
        setDriver(current => current ? { ...current, availability: "offline" } : current);
        return;
      }
      await send(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      watch.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 15000, distanceInterval: 40 }, send);
    })().catch(e => { if (active) setMessage(e instanceof Error ? e.message : "GPS indisponible."); });
    return () => { active = false; watch.current?.remove(); watch.current = null; };
  }, [session, driver?.id, driver?.approval_status, driver?.availability]);

  useEffect(() => {
    if (!session || !driver) return;
    let active = true;
    const load = async () => {
      const [v, offerResult, documentResult] = await Promise.all([
        supabase.from("vehicles").select("id,category,approval_status").eq("driver_profile_id", driver.id).order("created_at", { ascending: false }),
        dispatch("get_offers"),
        supabase.from("driver_documents").select("id,document_type,review_status,entity_type,entity_id").eq("driver_profile_id", driver.id).order("created_at", { ascending: false }),
      ]);
      if (active) {
        const pending = (offerResult.offers ?? []) as Offer[];
        const now = Date.now();
        for (const expired of pending.filter(item => new Date(item.expires_at).getTime() <= now)) {
          void dispatch("expire_offer", { offerId: expired.id }).catch(() => undefined);
        }
        setVehicles((v.data ?? []) as Vehicle[]);
        setDocuments((documentResult.data ?? []) as DriverDocument[]);
        setOffers(pending.filter(item => new Date(item.expires_at).getTime() > now));
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 4000);
    return () => { active = false; clearInterval(timer); };
  }, [session, driver?.id]);

  async function authenticate(signUp: boolean) {
    if (!email.trim() || password.length < 6) { Alert.alert("Informations manquantes", "Saisissez un email et un mot de passe d'au moins 6 caractères."); return; }
    setBusy(true);
    try {
      const result = signUp ? await supabase.auth.signUp({ email: email.trim(), password }) : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (signUp && !result.data.session) setMessage("Compte créé. Confirmez votre email avant de vous connecter.");
    } catch (e) { Alert.alert("Authentification", e instanceof Error ? e.message : "Échec de connexion."); }
    finally { setBusy(false); }
  }

  async function registerVehicle() {
    if (registration.trim().length < 3) { Alert.alert("Immatriculation", "Saisissez au moins 3 caractères."); return; }
    setBusy(true);
    try {
      const result = await dispatch("register_vehicle", { category, registrationNumber: registration, make: make || null, model: model || null });
      if (result.vehicle) setVehicles(items => [result.vehicle as Vehicle, ...items]);
      setRegistration(""); setMessage("Véhicule enregistré. Il doit être approuvé par Yougo avant les courses.");
      await refreshDriver();
    } catch (e) { Alert.alert("Véhicule", e instanceof Error ? e.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }

  async function submitApplication() {
    if (!fullName.trim() || !phone.trim() || !address.trim() || !dateOfBirth.trim() || !licenceNumber.trim() || !serviceArea.trim()) {
      Alert.alert("Dossier incomplet", "Renseignez tous les champs personnels, votre date de naissance et votre permis.");
      return;
    }
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(dateOfBirth) || Number.isNaN(Date.parse(dateOfBirth)) || new Date(dateOfBirth).toISOString().slice(0, 10) !== dateOfBirth) {
      Alert.alert("Date de naissance", "Utilisez le format AAAA-MM-JJ, par exemple 1995-04-23.");
      return;
    }
    setBusy(true);
    try {
      const result = await dispatch("submit_driver_application", { fullName, phone, address, dateOfBirth, licenceNumber, serviceArea });
      setDriver(result.driver as Driver);
      setMessage("Informations transmises. Ajoutez les justificatifs requis.");
      Alert.alert("Dossier enregistré", "Vos informations personnelles ont été enregistrées.");
    } catch (e) { Alert.alert("Candidature", e instanceof Error ? e.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }

  async function uploadDocument(documentType: string, entityType: "driver_profile" | "vehicle", entityId: string) {
    if (!session) return;
    setBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ["image/jpeg", "image/png", "application/pdf"], copyToCacheDirectory: true, multiple: false });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (asset.size && asset.size > 10 * 1024 * 1024) throw new Error("Le fichier dépasse la limite de 10 Mo.");
      const mime = asset.mimeType || (asset.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : asset.name.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
      if (!["image/jpeg", "image/png", "application/pdf"].includes(mime)) throw new Error("Format accepté : JPG, PNG ou PDF.");
      const ext = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg";
      const path = entityType === "driver_profile"
        ? session.user.id + "/driver_profile/" + entityId + "/" + documentType + "-" + Date.now() + "." + ext
        : session.user.id + "/vehicle/" + entityId + "/" + documentType + "-" + Date.now() + "." + ext;
      const bytes = new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
      const { error: uploadError } = await supabase.storage.from("yougo-driver-documents").upload(path, bytes, { contentType: mime, upsert: false });
      if (uploadError) throw uploadError;
      try {
        await dispatch("register_document", { documentType, entityType, entityId, storagePath: path, mimeType: mime });
      } catch (e) {
        await supabase.storage.from("yougo-driver-documents").remove([path]);
        throw e;
      }
      const { data } = await supabase.from("driver_documents").select("id,document_type,review_status,entity_type,entity_id").eq("driver_profile_id", driver?.id ?? "").order("created_at", { ascending: false });
      setDocuments((data ?? []) as DriverDocument[]);
      setMessage("Justificatif envoyé de manière privée. Il sera vérifié par l'équipe YOUGO.");
    } catch (e) { Alert.alert("Justificatif", e instanceof Error ? e.message : "Envoi impossible."); }
    finally { setBusy(false); }
  }

  async function toggleAvailability() {
    if (!driver) return;
    const online = driver.availability !== "online";
    setBusy(true);
    try {
      const result = await dispatch("set_availability", { online });
      setDriver({ ...driver, availability: result.availability });
      setMessage(online ? "Vous êtes en ligne. Le GPS est actualisé lorsque l'application reste ouverte." : "Vous êtes hors ligne.");
    } catch (e) { Alert.alert("Disponibilité", e instanceof Error ? e.message : "Changement impossible."); }
    finally { setBusy(false); }
  }

  async function respond(offerId: string, accept: boolean) {
    setBusy(true);
    try {
      const result = await dispatch(accept ? "accept_offer" : "decline_offer", { offerId });
      setOffers(items => items.filter(item => item.id !== offerId));
      if (accept) {
        setDriver(current => current ? { ...current, availability: "on_trip" } : current);
        setMessage("Course acceptée. Référence : " + String(result.rideId));
      } else setMessage("Offre refusée. La recherche du prochain chauffeur reprend.");
    } catch (e) { Alert.alert("Offre", e instanceof Error ? e.message : "Réponse impossible."); }
    finally { setBusy(false); }
  }

  if (!ready) return <SafeAreaView style={styles.screen}><ActivityIndicator size="large" color="#F5A623" /></SafeAreaView>;
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>YOUGO</Text><Text style={styles.tagline}>Goo Fast Gambia</Text>
        <Text style={styles.heading}>Espace chauffeur</Text>
        {!session ? <View style={styles.panel}>
          <Text style={styles.section}>Connexion chauffeur</Text>
          <TextInput style={styles.input} placeholder="Adresse email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <TextInput style={styles.input} placeholder="Mot de passe (6 caractères minimum)" value={password} onChangeText={setPassword} secureTextEntry />
          <Action label="Se connecter" onPress={() => authenticate(false)} disabled={busy} />
          <Action label="Créer un compte" onPress={() => authenticate(true)} disabled={busy} secondary />
        </View> : <>
          <Text style={styles.signed}>Connecté : {session.user.email}</Text>
          <View style={styles.panel}>
            <Text style={styles.section}>Informations personnelles</Text>
            <TextInput style={styles.input} placeholder="Nom complet" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
            <TextInput style={styles.input} placeholder="Téléphone (indicatif pays inclus)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <TextInput style={styles.input} placeholder="Adresse / quartier" value={address} onChangeText={setAddress} />
            <TextInput style={styles.input} placeholder="Date de naissance (AAAA-MM-JJ)" value={dateOfBirth} onChangeText={setDateOfBirth} keyboardType="numbers-and-punctuation" />
            <TextInput style={styles.input} placeholder="Numéro du permis de conduire" value={licenceNumber} onChangeText={setLicenceNumber} autoCapitalize="characters" />
            <TextInput style={styles.input} placeholder="Zone de service (ex. Banjul, Serekunda)" value={serviceArea} onChangeText={setServiceArea} />
            <Action label="Enregistrer mes informations" onPress={submitApplication} disabled={busy} />
          </View>
          <View style={styles.panel}>
            <Text style={styles.section}>Justificatifs du chauffeur</Text>
            <Text style={styles.hint}>Formats acceptés : JPG, PNG ou PDF · 10 Mo maximum par fichier.</Text>
            {driver && <View style={styles.row}>
              <Action label="Permis de conduire" onPress={() => uploadDocument("driver_licence", "driver_profile", driver.id)} disabled={busy} secondary />
              <Action label="Carte d'identité" onPress={() => uploadDocument("national_id", "driver_profile", driver.id)} disabled={busy} secondary />
            </View>}
            {documents.filter(d => d.entity_type === "driver_profile").map(d => <Text key={d.id} style={styles.hint}>{d.document_type === "driver_licence" ? "Permis" : "Identité"} — {d.review_status}</Text>)}
          </View>
          <View style={styles.panel}>
            <Text style={styles.section}>Compte chauffeur</Text>
            <Text style={styles.status}>Validation : {driver?.approval_status ?? "chargement"}</Text>
            <Text style={styles.status}>Disponibilité : {driver?.availability ?? "hors ligne"}</Text>
            {driver?.approval_status !== "approved"
              ? <Text style={styles.hint}>Votre profil et vos véhicules doivent être approuvés par l'équipe Yougo avant les courses.</Text>
              : <Action label={driver.availability === "online" ? "Passer hors ligne" : "Passer en ligne"} onPress={toggleAvailability} disabled={busy || driver.availability === "on_trip"} />}
          </View>
          <View style={styles.panel}>
            <Text style={styles.section}>Enregistrer un véhicule</Text>
            <View style={styles.row}>
              <Action label="Voiture" onPress={() => setCategory("car")} secondary={category !== "car"} />
              <Action label="Tuk Tuk" onPress={() => setCategory("tuk_tuk")} secondary={category !== "tuk_tuk"} />
            </View>
            <TextInput style={styles.input} placeholder="Immatriculation (obligatoire)" value={registration} onChangeText={setRegistration} autoCapitalize="characters" />
            <TextInput style={styles.input} placeholder="Marque (facultatif)" value={make} onChangeText={setMake} />
            <TextInput style={styles.input} placeholder="Modèle (facultatif)" value={model} onChangeText={setModel} />
            <Action label="Enregistrer le véhicule" onPress={registerVehicle} disabled={busy} />
            {vehicles.map(v => <View key={v.id} style={styles.offer}>
              <Text style={styles.hint}>{v.category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"} — validation : {v.approval_status}</Text>
              <View style={styles.row}>
                <Action label="Carte grise" onPress={() => uploadDocument("vehicle_registration", "vehicle", v.id)} disabled={busy} secondary />
                <Action label="Assurance" onPress={() => uploadDocument("vehicle_insurance", "vehicle", v.id)} disabled={busy} secondary />
              </View>
              {documents.filter(d => d.entity_type === "vehicle" && d.entity_id === v.id).map(d => <Text key={d.id} style={styles.hint}>{d.document_type === "vehicle_registration" ? "Carte grise" : "Assurance"} — {d.review_status}</Text>)}
            </View>)}
          </View>
          <View style={styles.panel}>
            <Text style={styles.section}>Offres de course ({offers.length})</Text>
            {offers.length === 0 ? <Text style={styles.hint}>Aucune offre active. Laissez l'application ouverte pour vérifier les demandes.</Text> :
              offers.map(offer => <View key={offer.id} style={styles.offer}>
                <Text style={styles.offerTitle}>Nouvelle offre — {offer.ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</Text>
                <Text style={styles.hint}>Départ : {offer.ride.pickup_lat.toFixed(5)}, {offer.ride.pickup_lng.toFixed(5)}</Text>
                <Text style={styles.hint}>Destination : {offer.ride.destination_lat.toFixed(5)}, {offer.ride.destination_lng.toFixed(5)}</Text>
                <Text style={styles.hint}>Distance directe estimée : {straightLineKm(offer.ride.pickup_lat, offer.ride.pickup_lng, offer.ride.destination_lat, offer.ride.destination_lng).toFixed(1)} km (hors détour routier)</Text>
                {offer.ride.fare_estimate_gmd != null ? <Text style={styles.hint}>Estimation : {Number(offer.ride.fare_estimate_gmd).toFixed(0)} {offer.ride.currency || "GMD"}</Text> : <Text style={styles.hint}>Tarif non estimé — à confirmer avec le passager.</Text>}
                <Text style={styles.hint}>Expire à {new Date(offer.expires_at).toLocaleTimeString()}</Text>
                <View style={styles.row}>
                  <Action label="Accepter" onPress={() => respond(offer.id, true)} disabled={busy} />
                  <Action label="Refuser" onPress={() => respond(offer.id, false)} disabled={busy} secondary />
                </View>
              </View>)}
          </View>
          <Action label="Se déconnecter" onPress={() => supabase.auth.signOut()} secondary />
        </>}
        {busy ? <ActivityIndicator style={{ margin: 16 }} color="#F5A623" /> : null}
        <Text style={styles.footer}>GPS actif au premier plan uniquement. Notifications push et suivi en arrière-plan non configurés.</Text>
        <Text style={styles.footer}>{message}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default AppMetricsRoot.wrap(App);

function straightLineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function Action({ label, onPress, disabled, secondary }: { label: string; onPress: () => void | Promise<unknown>; disabled?: boolean; secondary?: boolean }) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </TouchableOpacity>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F8FA" }, content: { padding: 24, paddingBottom: 48 },
  brand: { color: "#101828", fontSize: 36, fontWeight: "900", letterSpacing: 2 }, tagline: { color: "#667085", fontSize: 15 },
  heading: { color: "#101828", fontSize: 25, fontWeight: "800", marginTop: 30, marginBottom: 20 },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: "#EAECF0" },
  section: { fontSize: 18, fontWeight: "800", color: "#101828", marginBottom: 14 },
  input: { borderWidth: 1, borderColor: "#D0D5DD", borderRadius: 10, padding: 13, marginBottom: 10, color: "#101828", backgroundColor: "#FFFFFF" },
  row: { flexDirection: "row", gap: 8, marginBottom: 8 },
  button: { backgroundColor: "#F5A623", borderRadius: 11, padding: 14, alignItems: "center", marginTop: 8, flex: 1 },
  secondary: { backgroundColor: "#FFF7E8", borderWidth: 1, borderColor: "#F5A623" },
  buttonText: { color: "#1D2939", fontWeight: "800" }, secondaryText: { color: "#8A5100" }, disabled: { opacity: 0.5 },
  hint: { color: "#667085", fontSize: 13, lineHeight: 19, marginTop: 6 }, status: { color: "#175CD3", marginBottom: 8 },
  signed: { color: "#475467", marginBottom: 14 }, offer: { borderTopWidth: 1, borderTopColor: "#EAECF0", paddingVertical: 12 },
  offerTitle: { color: "#101828", fontWeight: "800" }, footer: { color: "#98A2B3", fontSize: 12, lineHeight: 18, marginTop: 12 },
});
