import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as Location from "expo-location";
import type { Session } from "@supabase/supabase-js";
import { dispatch, supabase } from "./src/lib/supabase";

type Ride = { id: string; status: string; vehicle_category: string; created_at: string };
type RideEvent = { id: string; event_type: string; created_at: string };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+220");
  const [authMode, setAuthMode] = useState<"signup" | "login">("signup");
  const [destLat, setDestLat] = useState("");
  const [destLng, setDestLng] = useState("");
  const [category, setCategory] = useState<"car" | "tuk_tuk">("car");
  const [rides, setRides] = useState<Ride[]>([]);
  const [rideEvents, setRideEvents] = useState<RideEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Connectez-vous pour commander un trajet.");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); })
      .catch(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setRides([]); return; }
    let active = true;
    const load = async () => {
      const { data, error } = await supabase.from("rides")
        .select("id,status,vehicle_category,created_at")
        .eq("passenger_user_id", session.user.id)
        .order("created_at", { ascending: false }).limit(8);
      if (active && !error && data) {
        const nextRides = data as Ride[];
        setRides(nextRides);
        const currentRide = nextRides.find(ride => ACTIVE_RIDE_STATUSES.includes(ride.status));
        if (currentRide) {
          const { data: events } = await supabase.from("ride_events")
            .select("id,event_type,created_at")
            .eq("ride_id", currentRide.id)
            .order("created_at", { ascending: false }).limit(8);
          if (active && events) setRideEvents(events as RideEvent[]);
        } else if (active) setRideEvents([]);
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 6000);
    return () => { active = false; clearInterval(timer); };
  }, [session]);

  async function submitAuth() {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      Alert.alert("Adresse e-mail invalide", "Saisissez une adresse e-mail valide.");
      return;
    }
    if (password.length < 8) {
      Alert.alert("Mot de passe trop court", "Utilisez au moins 8 caractères.");
      return;
    }
    setBusy(true);
    try {
      if (authMode === "signup") {
        if (!fullName.trim()) throw new Error("Saisissez votre nom complet.");
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: fullName.trim(), phone: phone.trim() || null, phone_verified: false } },
        });
        if (error) throw error;
        if (data.session) setMessage("Compte YOUGO créé. Bienvenue !");
        else {
          setMessage("Compte créé. Consultez votre e-mail pour confirmer l'adresse, puis connectez-vous.");
          setAuthMode("login");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        setMessage("Connexion réussie. Bienvenue sur YOUGO !");
      }
    } catch (e) {
      Alert.alert(authMode === "signup" ? "Création du compte impossible" : "Connexion impossible",
        e instanceof Error ? e.message : "Vérifiez vos informations et réessayez.");
    } finally { setBusy(false); }
  }

  async function requestRide() {
    if (rides.some(ride => ACTIVE_RIDE_STATUSES.includes(ride.status))) {
      Alert.alert("Course déjà en cours", "Attendez la fin ou la clôture de votre course actuelle avant d'en commander une autre.");
      return;
    }
    const lat = Number(destLat), lng = Number(destLng);
    if (!destLat.trim() || !destLng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      Alert.alert("Destination invalide", "Saisissez une latitude et une longitude valides.");
      return;
    }
    setBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error("Autorisez la localisation pour définir votre point de départ.");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const result = await dispatch("request_ride", {
        vehicleCategory: category,
        pickup: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
        destination: { latitude: lat, longitude: lng },
      });
      setMessage(result.dispatch?.reason
        ? "Demande enregistrée, mais aucun chauffeur admissible n'est disponible pour le moment."
        : "Demande envoyée. Recherche d'un chauffeur en cours.");
    } catch (e) { Alert.alert("Demande impossible", e instanceof Error ? e.message : "Une erreur est survenue."); }
    finally { setBusy(false); }
  }

  if (!ready) return <SafeAreaView style={styles.screen}><ActivityIndicator size="large" color="#F5A623" /></SafeAreaView>;
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>YOUGO</Text><Text style={styles.tagline}>Goo Fast Gambia</Text>
        <Text style={styles.heading}>Votre trajet commence ici</Text>
        {!session ? <View style={styles.panel}>
          <Text style={styles.section}>{authMode === "signup" ? "Créer mon compte YOUGO" : "Me connecter"}</Text>
          {authMode === "signup" ? <>
            <TextInput style={styles.input} placeholder="Nom complet" value={fullName} onChangeText={setFullName} autoCapitalize="words" editable={!busy} />
            <Text style={styles.hint}>Numéro gambien facultatif pour le moment. Il ne sera pas vérifié par SMS.</Text>
            <TextInput style={styles.input} placeholder="+220XXXXXXXX" value={phone} onChangeText={setPhone} keyboardType="phone-pad" editable={!busy} />
          </> : null}
          <TextInput style={styles.input} placeholder="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy} />
          <TextInput style={styles.input} placeholder="Mot de passe (8 caractères minimum)" value={password} onChangeText={setPassword} secureTextEntry editable={!busy} />
          <Action label={authMode === "signup" ? "Créer mon compte" : "Se connecter"} onPress={submitAuth} disabled={busy} />
          <Action label={authMode === "signup" ? "J'ai déjà un compte : me connecter" : "Créer un nouveau compte"} onPress={() => setAuthMode(authMode === "signup" ? "login" : "signup")} disabled={busy} secondary />
          <Text style={styles.status}>{message}</Text>
        </View> : <>
          <Text style={styles.signed}>Connecté : {session.user.email || "Compte YOUGO"}</Text>
          <View style={styles.panel}>
            <Text style={styles.section}>Commander une course</Text>
            <Text style={styles.label}>Type de véhicule</Text>
            <View style={styles.row}>
              <Action label="Voiture" onPress={() => setCategory("car")} secondary={category !== "car"} />
              <Action label="Tuk Tuk" onPress={() => setCategory("tuk_tuk")} secondary={category !== "tuk_tuk"} />
            </View>
            <Text style={styles.label}>Destination — coordonnées GPS</Text>
            <TextInput style={styles.input} placeholder="Latitude (ex. 13.4549)" value={destLat} onChangeText={setDestLat} keyboardType="decimal-pad" />
            <TextInput style={styles.input} placeholder="Longitude (ex. -16.5790)" value={destLng} onChangeText={setDestLng} keyboardType="decimal-pad" />
            <Text style={styles.hint}>Votre position actuelle définit automatiquement le départ.</Text>
            <Action label="Trouver un chauffeur" onPress={requestRide} disabled={busy} />
            <Text style={styles.status}>{message}</Text>
          </View>
          {rides.some(ride => ACTIVE_RIDE_STATUSES.includes(ride.status)) ? (
            <View style={styles.panel}>
              <Text style={styles.section}>Suivi de ma course</Text>
              {rides.filter(ride => ACTIVE_RIDE_STATUSES.includes(ride.status)).slice(0, 1).map(ride => (
                <View key={ride.id}>
                  <Text style={styles.rideStatus}>{rideStatusLabel(ride.status)}</Text>
                  <Text style={styles.hint}>Véhicule : {ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"}</Text>
                  <Text style={styles.hint}>Référence : {ride.id.slice(0, 8)}</Text>
                  <Text style={styles.label}>Dernières mises à jour</Text>
                  {rideEvents.length === 0 ? <Text style={styles.hint}>En attente des nouvelles informations du chauffeur.</Text> :
                    rideEvents.map(event => (
                      <View key={event.id} style={styles.event}>
                        <Text style={styles.eventTitle}>{eventLabel(event.event_type)}</Text>
                        <Text style={styles.hint}>{new Date(event.created_at).toLocaleString()}</Text>
                      </View>
                    ))}
                  <Text style={styles.hint}>Le statut est actualisé automatiquement. La position du chauffeur n'est pas encore affichée dans cette version.</Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.panel}>
            <Text style={styles.section}>Mes dernières courses</Text>
            {rides.length === 0 ? <Text style={styles.hint}>Aucune course pour le moment.</Text> : rides.map(ride =>
              <View key={ride.id} style={styles.ride}>
                <Text style={styles.rideStatus}>{rideStatusLabel(ride.status)}</Text>
                <Text style={styles.hint}>{ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"} · {new Date(ride.created_at).toLocaleString()}</Text>
                <Text style={styles.hint}>Référence : {ride.id.slice(0, 8)}</Text>
              </View>
            )}
          </View>
          <Action label="Se déconnecter" onPress={() => supabase.auth.signOut()} secondary />
        </>}
        {busy ? <ActivityIndicator style={{ margin: 16 }} color="#F5A623" /> : null}
        <Text style={styles.footer}>Le paiement électronique n'est pas activé. Confirmez les modalités de paiement avec le chauffeur.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const ACTIVE_RIDE_STATUSES = ["requested", "searching", "offered", "assigned", "driver_arriving", "arrived", "in_progress", "incident_review"];

function rideStatusLabel(status: string) {
  const labels: Record<string, string> = {
    requested: "DEMANDE ENREGISTRÉE", searching: "RECHERCHE D'UN CHAUFFEUR",
    offered: "PROPOSITION ENVOYÉE À UN CHAUFFEUR", assigned: "CHAUFFEUR ATTRIBUÉ",
    driver_arriving: "CHAUFFEUR EN APPROCHE", arrived: "CHAUFFEUR ARRIVÉ",
    in_progress: "TRAJET EN COURS", completed: "TRAJET TERMINÉ",
    cancelled_by_passenger: "ANNULÉ PAR LE CLIENT", cancelled_by_driver: "ANNULÉ PAR LE CHAUFFEUR",
    no_driver_found: "AUCUN CHAUFFEUR DISPONIBLE", expired: "DEMANDE EXPIRÉE",
    incident_review: "VÉRIFICATION EN COURS",
  };
  return labels[status] ?? status.replace(/_/g, " ").toUpperCase();
}
function eventLabel(event: string) {
  const labels: Record<string, string> = {
    ride_requested: "Demande de course créée", driver_offer_sent: "Un chauffeur a reçu la demande",
    driver_assigned: "Un chauffeur a accepté la course", driver_offer_declined: "Un chauffeur n'a pas accepté",
    driver_offer_expired: "La proposition a expiré", no_driver_found: "Aucun chauffeur admissible trouvé",
  };
  return labels[event] ?? event.replace(/_/g, " ");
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
  label: { fontWeight: "700", color: "#344054", marginBottom: 8, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, marginBottom: 8 },
  button: { backgroundColor: "#F5A623", borderRadius: 11, padding: 14, alignItems: "center", marginTop: 8, flex: 1 },
  secondary: { backgroundColor: "#FFF7E8", borderWidth: 1, borderColor: "#F5A623" },
  buttonText: { color: "#1D2939", fontWeight: "800" }, secondaryText: { color: "#8A5100" }, disabled: { opacity: 0.5 },
  hint: { color: "#667085", fontSize: 13, lineHeight: 19, marginTop: 4 }, status: { color: "#175CD3", marginTop: 12, lineHeight: 21 },
  signed: { color: "#475467", marginBottom: 14 }, ride: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "#EAECF0" },
  rideStatus: { color: "#101828", fontWeight: "800" }, event: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#EAECF0" }, eventTitle: { color: "#344054", fontWeight: "700" }, footer: { color: "#98A2B3", fontSize: 12, lineHeight: 18, marginTop: 16 },
});
