import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as Location from "expo-location";
import type { Session } from "@supabase/supabase-js";
import { dispatch, supabase } from "./src/lib/supabase";

type Ride = { id: string; status: string; vehicle_category: string; created_at: string };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [phone, setPhone] = useState("+220");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [destLat, setDestLat] = useState("");
  const [destLng, setDestLng] = useState("");
  const [category, setCategory] = useState<"car" | "tuk_tuk">("car");
  const [rides, setRides] = useState<Ride[]>([]);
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
      if (active && !error && data) setRides(data as Ride[]);
    };
    void load();
    const timer = setInterval(() => { void load(); }, 6000);
    return () => { active = false; clearInterval(timer); };
  }, [session]);

  function normalizedPhone() {
    const compact = phone.trim().replace(/[\s().-]/g, "");
    const digits = compact.replace(/\D/g, "");
    const value = compact.startsWith("+")
      ? compact
      : digits.length === 8
        ? "+220" + digits
        : "+" + digits;
    if (!/^\+[1-9]\d{7,14}$/.test(value)) {
      throw new Error("Saisissez un numéro valide au format international, par exemple +220XXXXXXXX.");
    }
    return value;
  }

  async function sendOtp() {
    setBusy(true);
    try {
      const number = normalizedPhone();
      const { error } = await supabase.auth.signInWithOtp({
        phone: number,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      setPhone(number);
      setOtp("");
      setOtpSent(true);
      setMessage("Code envoyé par SMS. Saisissez les 6 chiffres reçus.");
    } catch (e) {
      Alert.alert("Envoi du code impossible", e instanceof Error ? e.message : "Vérifiez le numéro et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    const number = normalizedPhone();
    const code = otp.trim();
    if (!/^\d{6}$/.test(code)) {
      Alert.alert("Code invalide", "Saisissez le code SMS à 6 chiffres.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: number,
        token: code,
        type: "sms",
      });
      if (error) throw error;
      setOtp("");
      setOtpSent(false);
      setMessage("Connexion réussie. Bienvenue sur YOUGO !");
    } catch (e) {
      Alert.alert("Vérification du code", e instanceof Error ? e.message : "Code incorrect ou expiré.");
    } finally {
      setBusy(false);
    }
  }

  async function requestRide() {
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
          <Text style={styles.section}>Connexion par téléphone</Text>
          {!otpSent ? <>
            <Text style={styles.hint}>Entrez votre numéro avec l'indicatif du pays. Pour la Gambie : +220.</Text>
            <TextInput
              style={styles.input}
              placeholder="+220XXXXXXXX"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
            />
            <Action label="Recevoir mon code SMS" onPress={sendOtp} disabled={busy} />
          </> : <>
            <Text style={styles.hint}>Un code à 6 chiffres a été demandé pour {phone}.</Text>
            <TextInput
              style={styles.input}
              placeholder="Code SMS à 6 chiffres"
              value={otp}
              onChangeText={value => setOtp(value.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              maxLength={6}
              editable={!busy}
            />
            <Action label="Vérifier le code et me connecter" onPress={verifyOtp} disabled={busy} />
            <Action label="Renvoyer le code" onPress={sendOtp} disabled={busy} secondary />
            <Action label="Modifier le numéro" onPress={() => { setOtpSent(false); setOtp(""); }} disabled={busy} secondary />
          </>}
          <Text style={styles.status}>{message}</Text>
        </View> : <>
          <Text style={styles.signed}>Connecté : {session.user.phone || "Compte YOUGO"}</Text>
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
          <View style={styles.panel}>
            <Text style={styles.section}>Mes dernières courses</Text>
            {rides.length === 0 ? <Text style={styles.hint}>Aucune course pour le moment.</Text> : rides.map(ride =>
              <View key={ride.id} style={styles.ride}>
                <Text style={styles.rideStatus}>{ride.status.replace(/_/g, " ").toUpperCase()}</Text>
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
  rideStatus: { color: "#101828", fontWeight: "800" }, footer: { color: "#98A2B3", fontSize: 12, lineHeight: 18, marginTop: 16 },
});
