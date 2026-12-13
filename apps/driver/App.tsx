import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, Vibration, View } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import * as Location from "expo-location";
import * as DocumentPicker from "expo-document-picker";
import type { Session } from "@supabase/supabase-js";
import { dispatch, supabase } from "./src/lib/supabase";

type Driver = { id: string; approval_status: string; availability: string; application_submitted_at?: string | null };
type Vehicle = { id: string; category: string; approval_status: string };
type DriverDocument = { id: string; document_type: string; entity_type: string; entity_id: string; review_status: string; created_at: string; reviewed_at: string | null };
type DriverRideHistory = { id: string; status: string; vehicle_category: string; fare_estimate_gmd: number | null; currency: string | null; requested_at: string; completed_at: string | null };
type DriverSupportTicket = { id: string; ride_id: string | null; category: string; description: string; status: string; created_at: string };
type DriverSupportMessage = { id: string; author_role: "driver" | "staff"; message: string; created_at: string };
type Offer = { id: string; ride_id: string; expires_at: string; ride: { vehicle_category: string; pickup_lat: number; pickup_lng: number; destination_lat: number; destination_lng: number; fare_estimate_gmd: number | null; currency: string; requested_at: string; dispatch_round: number } };
type DriverActiveRide = { id: string; status: string; vehicle_category: string; pickup_lat: number; pickup_lng: number; destination_lat: number; destination_lng: number };
type DriverRideContact = { fullName: string | null; phone: string | null };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [driver, setDriver] = useState<Driver | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [documents, setDocuments] = useState<DriverDocument[]>([]);
  const [rideHistory, setRideHistory] = useState<DriverRideHistory[]>([]);
  const [supportTickets, setSupportTickets] = useState<DriverSupportTicket[]>([]);
  const [selectedSupportId, setSelectedSupportId] = useState("");
  const [supportMessages, setSupportMessages] = useState<DriverSupportMessage[]>([]);
  const [supportCategory, setSupportCategory] = useState("Application");
  const [supportDescription, setSupportDescription] = useState("");
  const [supportReply, setSupportReply] = useState("");
  const [supportLoading, setSupportLoading] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [licenceNumber, setLicenceNumber] = useState("");
  const [serviceArea, setServiceArea] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [clock, setClock] = useState(Date.now());
  const [activeRide, setActiveRide] = useState<DriverActiveRide | null>(null);
  const [rideContact, setRideContact] = useState<DriverRideContact | null>(null);
  const [category, setCategory] = useState<"car" | "tuk_tuk">("car");
  const [registration, setRegistration] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<"home" | "courses" | "earnings" | "support" | "profile">("home");
  const [message, setMessage] = useState("Connectez-vous ou créez votre compte chauffeur.");
  const [connectionStatus, setConnectionStatus] = useState<"connected" | "reconnecting">("connected");
  const [registeredPushToken, setRegisteredPushToken] = useState("");
  const [newOfferNotice, setNewOfferNotice] = useState("");
  const knownOfferIds = useRef<Set<string>>(new Set());
  const hasLoadedOffers = useRef(false);
  const watch = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    if (!session || !activeRide?.id) {
      setRideContact(null);
      return;
    }
    let active = true;
    setRideContact(null);
    dispatch("get_driver_ride_contact", { rideId: activeRide.id })
      .then(result => { if (active) setRideContact(result.contact ?? null); })
      .catch(() => { if (active) setRideContact(null); });
    return () => { active = false; };
  }, [session?.user.id, activeRide?.id]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false })
    });
  }, []);

  useEffect(() => {
    if (!session || driver?.approval_status !== "approved") return;
    let active = true;
    (async () => {
      try {
        await Notifications.setNotificationChannelAsync("driver-offers", {
          name: "Nouvelles courses YOUGO", importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 300, 150, 300], sound: "default"
        });
        const current = await Notifications.getPermissionsAsync();
        const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
        if (!active) return;
        if (!permission.granted) {
          setMessage("Autorisez les notifications pour recevoir les alertes de courses.");
          return;
        }
        const projectId = (Constants as any).easConfig?.projectId
          ?? Constants.expoConfig?.extra?.eas?.projectId;
        if (!projectId) {
          setRegisteredPushToken("");
          setMessage("Notifications locales actives. Les notifications à distance attendent l'association du projet EAS YOUGO Driver.");
          return;
        }
        const token = await Notifications.getExpoPushTokenAsync({ projectId });
        if (!active) return;
        await dispatch("register_push_token", {
          expoPushToken: token.data,
          platform: Platform.OS === "ios" ? "ios" : "android",
          deviceName: Constants.deviceName ?? null
        });
        if (active) setRegisteredPushToken(token.data);
      } catch (e) {
        if (active) setMessage(e instanceof Error ? e.message : "Enregistrement des notifications à distance impossible.");
      }
    })();
    return () => { active = false; };
  }, [session?.user.id, driver?.approval_status]);

  useEffect(() => {
    const openOffersFromNotification = () => {
      setActiveTab("courses");
      setNewOfferNotice("");
    };
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(() => openOffersFromNotification());
    void Notifications.getLastNotificationResponseAsync().then(response => {
      if (response) {
        openOffersFromNotification();
        void Notifications.clearLastNotificationResponseAsync();
      }
    }).catch(() => undefined);
    return () => responseSubscription.remove();
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); }).catch(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { data.subscription.unsubscribe(); watch.current?.remove(); };
  }, []);

  async function refreshDriver() {
    const requestedUserId = session?.user.id;
    if (!requestedUserId) return;
    const isStillSignedIn = async () => {
      const { data } = await supabase.auth.getSession();
      return data.session?.user.id === requestedUserId;
    };
    try {
      const result = await dispatch("apply_driver");
      if (!(await isStillSignedIn())) return;
      setDriver(result.driver as Driver);
      const [driverProfileResult, userProfileResult, documentResult, historyResult] = await Promise.all([
        supabase.from("driver_profiles").select("licence_number,service_area").eq("id", result.driver.id).maybeSingle(),
        supabase.from("profiles").select("full_name,phone,address").eq("id", requestedUserId).maybeSingle(),
        supabase.from("driver_documents").select("id,document_type,entity_type,entity_id,review_status,created_at,reviewed_at").eq("driver_profile_id", result.driver.id).order("created_at", { ascending: false }),
        supabase.from("rides").select("id,status,vehicle_category,fare_estimate_gmd,currency,requested_at,completed_at").eq("assigned_driver_profile_id", result.driver.id).order("requested_at", { ascending: false }).limit(30)
      ]);
      if (driverProfileResult.error) throw driverProfileResult.error;
      if (userProfileResult.error) throw userProfileResult.error;
      if (documentResult.error) throw documentResult.error;
      if (historyResult.error) throw historyResult.error;
      if (!(await isStillSignedIn())) return;
      setRideHistory((historyResult.data ?? []) as DriverRideHistory[]);
      setFullName(userProfileResult.data?.full_name ?? String(session?.user.user_metadata?.full_name ?? ""));
      setPhone(userProfileResult.data?.phone ?? String(session?.user.user_metadata?.phone ?? ""));
      setAddress(userProfileResult.data?.address ?? "");
      setLicenceNumber(driverProfileResult.data?.licence_number ?? "");
      setServiceArea(driverProfileResult.data?.service_area ?? "");
      setDocuments((documentResult.data ?? []) as DriverDocument[]);
      setMessage(result.driver.approval_status === "approved" ? "Profil chauffeur approuvé." : "Candidature en attente de validation par Yougo.");
    } catch (e) {
      if (await isStillSignedIn()) setMessage(e instanceof Error ? e.message : "Profil chauffeur indisponible.");
    }
  }

  useEffect(() => {
    if (session) void refreshDriver();
    else {
      setDriver(null); setVehicles([]); setOffers([]); setDocuments([]); setRideHistory([]);
      setActiveRide(null); setSupportTickets([]); setSelectedSupportId(""); setSupportMessages([]);
      setFullName(""); setPhone(""); setAddress("");
      setLicenceNumber(""); setServiceArea(""); setActiveTab("home");
      setConnectionStatus("connected"); setNewOfferNotice(""); setRegisteredPushToken("");
      knownOfferIds.current.clear(); hasLoadedOffers.current = false;
    }
  }, [session]);

  useEffect(() => {
    if (!session || !driver || driver.approval_status !== "approved" || !["online", "on_trip"].includes(driver.availability)) {
      watch.current?.remove(); watch.current = null; return;
    }
    let active = true;
    const send = async (p: Location.LocationObject) => {
      if (!active) return;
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
    })().catch(async e => {
      if (!active) return;
      // Do not leave a driver marked online when the initial GPS session
      // could not be established; matching relies on a fresh location.
      await dispatch("set_availability", { online: false }).catch(() => undefined);
      if (!active) return;
      setDriver(current => current ? { ...current, availability: "offline" } : current);
      setMessage((e instanceof Error ? e.message : "GPS indisponible.") + " Vous avez été remis hors ligne pour protéger la qualité du Matching.");
    });
    return () => { active = false; watch.current?.remove(); watch.current = null; };
  }, [session, driver?.id, driver?.approval_status, driver?.availability]);

  useEffect(() => {
    if (!session || !driver) return;
    let active = true;
    let loading = false;
    let retryDelay = 4000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (loading || !active) return;
      if (timer) clearTimeout(timer);
      loading = true;
      try {
        const [v, offerResult, activeResult] = await Promise.all([
          supabase.from("vehicles").select("id,category,approval_status").eq("driver_profile_id", driver.id).order("created_at", { ascending: false }),
          driver.approval_status === "approved" && driver.availability === "online"
            ? dispatch("get_offers")
            : Promise.resolve({ offers: [] }),
          dispatch("get_driver_active_ride"),
        ]);
        if (v.error) throw v.error;
        if (!active) return;
        setConnectionStatus("connected");
        retryDelay = 4000;
        const pending = (offerResult.offers ?? []) as Offer[];
        const now = Date.now();
        for (const expired of pending.filter(item => new Date(item.expires_at).getTime() <= now)) {
          void dispatch("expire_offer", { offerId: expired.id }).catch(() => undefined);
        }
        const validOffers = pending.filter(item => new Date(item.expires_at).getTime() > now);
        const currentIds = new Set(validOffers.map(item => item.id));
        {
          const fresh = hasLoadedOffers.current
            ? validOffers.filter(item => !knownOfferIds.current.has(item.id))
            : validOffers;
          if (fresh.length) {
            const offer = fresh[0];
            const vehicleLabel = offer.ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture";
            setNewOfferNotice("Nouvelle course disponible · " + vehicleLabel + " · réponse sous 25 secondes.");
            Vibration.vibrate([0, 300, 150, 300]);
            void Notifications.scheduleNotificationAsync({
              content: {
                title: "Nouvelle course YOUGO",
                body: "Une demande " + vehicleLabel + " est disponible. Ouvrez YOUGO Driver pour répondre.",
                sound: "default",
                data: { offerId: offer.id },
                ...(Platform.OS === "android" ? { channelId: "driver-offers" } : {})
              },
              trigger: null
            }).catch(() => undefined);
          }
        }
        knownOfferIds.current = currentIds;
        hasLoadedOffers.current = true;
        setVehicles((v.data ?? []) as Vehicle[]);
        setOffers(validOffers);
        setActiveRide(activeResult.ride ?? null);
      } catch {
        if (active) {
          setConnectionStatus("reconnecting");
          setMessage("Connexion instable. YOUGO Driver réessaie automatiquement…");
          retryDelay = Math.min(Math.max(retryDelay * 1.7, 6000), 30000);
        }
      } finally {
        loading = false;
        if (active) timer = setTimeout(() => { void load(); }, retryDelay);
      }
    };
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") {
        retryDelay = 4000;
        void load();
      }
    });
    void load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [session, driver?.id, driver?.approval_status, driver?.availability]);

  async function updateRideStatus(status: "driver_arriving" | "arrived" | "in_progress" | "completed") {
    const ride = activeRide;
    if (!ride || busy) return;
    setBusy(true);
    try {
      await dispatch("update_ride_status", { rideId: ride.id, status });
      // Re-read the server state instead of assuming the local transition succeeded.
      const result = await dispatch("get_driver_active_ride");
      setActiveRide(result.ride ?? null);
      if (status === "completed") {
        // The server owns the final availability state; refresh it rather than
        // optimistically marking the driver offline on the device.
        await refreshDriver();
        await loadRideHistory();
      }
      setMessage(({ driver_arriving: "Vous êtes en route vers le client.", arrived: "Vous êtes arrivé au point de prise en charge.", in_progress: "La course a commencé.", completed: "La course est terminée." })[status]);
    } catch (e) {
      // A network error can happen after the server has committed the transition.
      // Reconcile before asking the driver to retry, to avoid duplicate actions.
      try {
        const result = await dispatch("get_driver_active_ride");
        setActiveRide(result.ride ?? null);
        if (!result.ride) {
          await refreshDriver();
          await loadRideHistory();
        }
      } catch {
        setMessage("Connexion interrompue. La course sera resynchronisée dès le retour du réseau.");
      }
      Alert.alert("Course", e instanceof Error ? e.message : "Mise à jour impossible. L'état de la course a été actualisé si le serveur était joignable.");
    } finally {
      setBusy(false);
    }
  }

  async function authenticate(signUp: boolean) {
    if (!email.trim() || password.length < 8) { Alert.alert("Informations manquantes", "Saisissez un email et un mot de passe d'au moins 8 caractères."); return; }
    setBusy(true);
    try {
      if (signUp && !fullName.trim()) throw new Error("Saisissez votre nom complet.");
      if (signUp && phone.trim().length < 7) throw new Error("Saisissez un numéro de téléphone valide.");
      const result = signUp
        ? await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: { data: { full_name: fullName.trim(), phone: phone.trim(), phone_verified: false } }
          })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (signUp && !result.data.session) setMessage("Compte créé. Confirmez votre email avant de vous connecter.");
    } catch (e) { Alert.alert("Authentification", e instanceof Error ? e.message : "Échec de connexion."); }
    finally { setBusy(false); }
  }

  async function signOutDriver() {
    if (registeredPushToken) {
      await dispatch("unregister_push_token", { expoPushToken: registeredPushToken }).catch(() => undefined);
    }
    setRegisteredPushToken("");
    await supabase.auth.signOut();
  }

  async function changeDriverPassword() {
    if (!session?.user.email) return;
    if (currentPassword.length < 8 || newPassword.length < 8) {
      Alert.alert("Mot de passe", "Saisissez le mot de passe actuel et un nouveau mot de passe d'au moins 8 caractères.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      Alert.alert("Confirmation", "Les deux nouveaux mots de passe ne correspondent pas.");
      return;
    }
    if (newPassword === currentPassword) {
      Alert.alert("Mot de passe", "Choisissez un nouveau mot de passe différent de l'actuel.");
      return;
    }
    setBusy(true);
    try {
      const reauth = await supabase.auth.signInWithPassword({ email: session.user.email, password: currentPassword });
      if (reauth.error) throw new Error("Le mot de passe actuel est incorrect.");
      const update = await supabase.auth.updateUser({ password: newPassword });
      if (update.error) throw update.error;
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      Alert.alert("Sécurité", "Votre mot de passe a été modifié.");
    } catch (e) {
      Alert.alert("Sécurité", e instanceof Error ? e.message : "Modification du mot de passe impossible.");
    } finally {
      setBusy(false);
    }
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

  async function loadDriverSupport() {
    if (!session) return;
    setSupportLoading(true);
    try {
      const { data, error } = await supabase.from("incident_reports")
        .select("id,ride_id,category,description,status,created_at")
        .eq("reporter_user_id", session.user.id)
        .order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      setSupportTickets((data ?? []) as DriverSupportTicket[]);
      if (selectedSupportId && !(data ?? []).some((item: any) => item.id === selectedSupportId)) {
        setSelectedSupportId("");
        setSupportMessages([]);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Impossible de charger l'assistance conducteur.");
    } finally { setSupportLoading(false); }
  }

  async function loadDriverSupportMessages(ticketId: string) {
    const { data, error } = await supabase.from("support_messages")
      .select("id,author_role,message,created_at")
      .eq("incident_report_id", ticketId).order("created_at", { ascending: true });
    if (error) throw error;
    setSupportMessages((data ?? []) as DriverSupportMessage[]);
  }

  async function createDriverSupportTicket() {
    if (!session || supportDescription.trim().length < 10) {
      Alert.alert("Assistance conducteur", "Décrivez le problème en au moins 10 caractères.");
      return;
    }
    setSupportLoading(true);
    try {
      const { data, error } = await supabase.from("incident_reports").insert({
        reporter_user_id: session.user.id,
        ride_id: activeRide?.id ?? null,
        category: supportCategory,
        description: supportDescription.trim(),
        status: "open"
      }).select("id").single();
      if (error) throw error;
      setSupportDescription("");
      setSelectedSupportId(data.id);
      await loadDriverSupport();
      await loadDriverSupportMessages(data.id);
      setMessage("Votre demande d'assistance a été envoyée à l'équipe YOUGO.");
    } catch (e) {
      Alert.alert("Assistance conducteur", e instanceof Error ? e.message : "Impossible d'envoyer le signalement.");
    } finally { setSupportLoading(false); }
  }

  async function sendDriverSupportReply() {
    if (!session || !selectedSupportId || !supportReply.trim()) return;
    setSupportLoading(true);
    try {
      const { error } = await supabase.from("support_messages").insert({
        incident_report_id: selectedSupportId,
        author_user_id: session.user.id,
        author_role: "driver",
        message: supportReply.trim()
      });
      if (error) throw error;
      setSupportReply("");
      await loadDriverSupportMessages(selectedSupportId);
      setMessage("Votre message a été envoyé à l'équipe YOUGO.");
    } catch (e) {
      Alert.alert("Assistance conducteur", e instanceof Error ? e.message : "Impossible d'envoyer votre message.");
    } finally { setSupportLoading(false); }
  }

  useEffect(() => {
    if (session && driver) void loadDriverSupport();
    else { setSupportTickets([]); setSupportMessages([]); setSelectedSupportId(""); }
  }, [session?.user.id, driver?.id]);

  useEffect(() => {
    if (selectedSupportId) {
      void loadDriverSupportMessages(selectedSupportId).catch(e =>
        setMessage(e instanceof Error ? e.message : "Conversation indisponible.")
      );
    } else setSupportMessages([]);
  }, [selectedSupportId]);

  async function loadRideHistory() {
    if (!driver) return;
    const { data, error } = await supabase.from("rides")
      .select("id,status,vehicle_category,fare_estimate_gmd,currency,requested_at,completed_at")
      .eq("assigned_driver_profile_id", driver.id)
      .order("requested_at", { ascending: false }).limit(30);
    if (error) {
      setMessage(error.message);
      return;
    }
    setRideHistory((data ?? []) as DriverRideHistory[]);
  }

  async function openNavigation(latitude: number, longitude: number) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      Alert.alert("Navigation", "Les coordonnées de destination ne sont pas valides.");
      return;
    }
    const destination = encodeURIComponent(latitude + "," + longitude);
    const url = "https://www.google.com/maps/dir/?api=1&origin=Current+Location&destination=" + destination + "&travelmode=driving&dir_action=navigate";
    try { await Linking.openURL(url); }
    catch { Alert.alert("Navigation", "Impossible d'ouvrir Google Maps ou un navigateur sur cet appareil."); }
  }

  async function contactPassenger(mode: "call" | "sms") {
    const number = rideContact?.phone?.replace(/[^+0-9]/g, "");
    if (!number) {
      Alert.alert("Contact passager", "Le numéro du passager n'est pas disponible dans son profil.");
      return;
    }
    try { await Linking.openURL((mode === "call" ? "tel:" : "sms:") + number); }
    catch { Alert.alert("Contact passager", "Impossible d'ouvrir l'application de téléphone ou de messages."); }
  }

  async function cancelActiveRide(reason: "passenger_unreachable" | "vehicle_issue" | "safety_concern" | "other") {
    const ride = activeRide;
    if (!ride || busy) return;
    setBusy(true);
    try {
      const result = await dispatch("cancel_driver_ride", { rideId: ride.id, reason });
      setActiveRide(null);
      setRideContact(null);
      try {
        await Promise.all([refreshDriver(), loadRideHistory()]);
      } catch {
        setMessage("Course annulée côté serveur. L'actualisation du profil et de l'historique sera nécessaire au prochain retour réseau.");
      }
      if (result.availabilityUpdated && result.eventRecorded) {
        setMessage("Course annulée et enregistrée. Votre compte est hors ligne ; vous pourrez reprendre le service lorsque vous serez prêt.");
        Alert.alert("Course annulée", "L'annulation a été enregistrée. Aucun frais ou pénalité automatique n'a été appliqué.");
      } else {
        setMessage("Course annulée. Une vérification de la disponibilité ou du journal de course reste nécessaire.");
        Alert.alert("Course annulée", "L'annulation est bien enregistrée. L'équipe YOUGO devra vérifier la synchronisation administrative.");
      }
    } catch (e) {
      try {
        const result = await dispatch("get_driver_active_ride");
        setActiveRide(result.ride ?? null);
      } catch { /* keep the last known ride visible while offline */ }
      Alert.alert("Annulation impossible", e instanceof Error ? e.message : "L'état de la course doit être vérifié avant toute nouvelle tentative.");
    } finally { setBusy(false); }
  }

  function openRideSafetySupport() {
    if (!activeRide) return;
    setSupportCategory("Sécurité");
    setSupportDescription("Signalement de sécurité concernant la course " + activeRide.id.slice(0, 8).toUpperCase() + ". Décrivez ici ce qui s'est passé.");
    setActiveTab("support");
    setMessage("Décrivez le problème de sécurité et envoyez le signalement à YOUGO.");
  }

  async function saveDriverDetails() {
    if (!driver || !session) return;
    if (fullName.trim().length < 2 || phone.trim().length < 7 || address.trim().length < 5 ||
        licenceNumber.trim().length < 3 || serviceArea.trim().length < 2) {
      Alert.alert("Dossier chauffeur", "Renseignez votre nom complet, téléphone, adresse, numéro de permis et zone de service.");
      return;
    }
    setBusy(true);
    try {
      const { error: profileError } = await supabase.from("profiles").update({
        full_name: fullName.trim(),
        phone: phone.trim(),
        address: address.trim()
      }).eq("id", session.user.id);
      if (profileError) throw profileError;
      const { error: driverError } = await supabase.from("driver_profiles").update({
        licence_number: licenceNumber.trim(),
        service_area: serviceArea.trim()
      }).eq("id", driver.id).eq("user_id", session.user.id);
      if (driverError) throw driverError;
      setMessage("Votre dossier personnel et chauffeur a été enregistré. Vous pouvez maintenant transmettre les documents requis.");
      Alert.alert("Dossier enregistré", "Vos informations ont été mises à jour. Le statut de validation reste réservé à l'équipe YOUGO.");
    } catch (e) {
      Alert.alert("Dossier chauffeur", e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally { setBusy(false); }
  }

  async function submitDriverApplication() {
    if (!driver || !session) return;
    setBusy(true);
    try {
      const result = await dispatch("submit_driver_application");
      if (result.application_submitted_at) {
        setDriver(current => current ? { ...current, application_submitted_at: result.application_submitted_at } : current);
      }
      setMessage("Votre candidature a été transmise à YOUGO Operations. L'équipe doit encore vérifier vos documents.");
      Alert.alert("Candidature envoyée", "Votre dossier est transmis. Vous recevrez l'approbation après vérification des documents et du véhicule.");
    } catch (e) {
      Alert.alert("Candidature chauffeur", e instanceof Error ? e.message : "Impossible de soumettre le dossier. Vérifiez les informations et les documents.");
    } finally { setBusy(false); }
  }

  async function refreshDriverDocuments() {
    if (!driver) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from("driver_documents")
        .select("id,document_type,entity_type,entity_id,review_status,created_at,reviewed_at")
        .eq("driver_profile_id", driver.id).order("created_at", { ascending: false });
      if (error) throw error;
      setDocuments((data ?? []) as DriverDocument[]);
      setMessage("Les statuts de vos documents ont été actualisés.");
    } catch (e) {
      Alert.alert("Documents chauffeur", e instanceof Error ? e.message : "Impossible d'actualiser les statuts.");
    } finally { setBusy(false); }
  }

  async function uploadDriverDocument(documentType: "driver_licence" | "national_id" | "vehicle_registration" | "vehicle_insurance", vehicleId?: string) {
    if (!driver || !session) return;
    const isVehicleDocument = documentType === "vehicle_registration" || documentType === "vehicle_insurance";
    const vehicle = vehicles.find(item => item.id === vehicleId) ?? (vehicleId ? undefined : vehicles.find(item => item.approval_status !== "rejected") ?? vehicles[0]);
    if (isVehicleDocument && !vehicle) {
      Alert.alert("Document véhicule", "Enregistrez d'abord votre véhicule.");
      return;
    }
    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/jpeg", "image/png"],
        copyToCacheDirectory: true,
        multiple: false
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (asset.size != null && asset.size > 10 * 1024 * 1024) {
        Alert.alert("Fichier trop volumineux", "La taille maximale autorisée est de 10 Mo.");
        return;
      }
      const fileName = asset.name.trim();
      const fileExtension = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
      const extensionToMime: Record<string, string> = {
        pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png"
      };
      const expectedMime = extensionToMime[fileExtension];
      if (!expectedMime) {
        Alert.alert("Format non accepté", "Le fichier doit porter une extension PDF, JPG, JPEG ou PNG.");
        return;
      }
      const mimeType = asset.mimeType || expectedMime;
      if (mimeType !== expectedMime) {
        Alert.alert("Format incohérent", "Le type réel annoncé par le sélecteur ne correspond pas à l'extension du fichier. Choisissez à nouveau le document original.");
        return;
      }
      const extension = fileExtension === "jpeg" ? "jpg" : fileExtension;
      const baseName = fileName.replace(/\\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(-70) || "document";
      uploadedPath = session.user.id + "/" + driver.id + "/" + Date.now() + "_" + baseName + "." + extension;
      const blob = await (await fetch(asset.uri)).blob();
      if (!blob.size || blob.size > 10 * 1024 * 1024) {
        Alert.alert("Fichier invalide", "Le fichier est vide ou dépasse la limite de 10 Mo.");
        return;
      }
      const { error: uploadError } = await supabase.storage.from("yougo-driver-documents").upload(uploadedPath, blob, { contentType: mimeType, upsert: false });
      if (uploadError) throw uploadError;
      const { error: insertError } = await supabase.from("driver_documents").insert({
        driver_profile_id: driver.id,
        entity_type: isVehicleDocument ? "vehicle" : "driver_profile",
        entity_id: isVehicleDocument ? vehicle!.id : driver.id,
        document_type: documentType,
        storage_path: uploadedPath,
        mime_type: mimeType
      });
      if (insertError) {
        await supabase.storage.from("yougo-driver-documents").remove([uploadedPath]);
        uploadedPath = null;
        throw insertError;
      }
      // From this point, both the private object and its database record exist.
      // A later refresh failure must not be reported as an upload failure.
      uploadedPath = null;
      const { data, error: readError } = await supabase.from("driver_documents")
        .select("id,document_type,entity_type,entity_id,review_status,created_at,reviewed_at")
        .eq("driver_profile_id", driver.id).order("created_at", { ascending: false });
      if (readError) {
        setMessage("Document transmis avec succès. L'actualisation de la liste a échoué ; réessayez de l'actualiser dans quelques instants.");
        Alert.alert("Document transmis", "Votre document est bien enregistré. La liste des statuts n'a pas pu être actualisée.");
        return;
      }
      setDocuments((data ?? []) as DriverDocument[]);
      setMessage("Document envoyé. Son statut est maintenant « en attente » jusqu'à la vérification de YOUGO.");
      Alert.alert("Document envoyé", "Le document a été transmis à l'équipe YOUGO pour vérification.");
    } catch (e) {
      if (uploadedPath) await supabase.storage.from("yougo-driver-documents").remove([uploadedPath]).catch(() => undefined);
      Alert.alert("Envoi du document", e instanceof Error ? e.message : "Impossible d'envoyer ce document.");
    } finally { setBusy(false); }
  }

  async function toggleAvailability() {
    if (!driver || driver.availability === "on_trip") return;
    const online = driver.availability !== "online";
    setBusy(true);
    try {
      if (online) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted") throw new Error("Autorisez la localisation pour passer en ligne.");
        if (!(await Location.hasServicesEnabledAsync())) throw new Error("Activez le GPS du téléphone avant de passer en ligne.");
      }
      const result = await dispatch("set_availability", { online });
      if (online) {
        try {
          const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          const accuracy = position.coords.accuracy;
          if (accuracy != null && accuracy > 100) throw new Error("La précision GPS est insuffisante. Attendez un meilleur signal.");
          await dispatch("update_location", {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: accuracy ?? null
          });
        } catch (gpsError) {
          await dispatch("set_availability", { online: false }).catch(() => undefined);
          throw new Error((gpsError instanceof Error ? gpsError.message : "Position GPS indisponible.") + " Vous avez été remis hors ligne.");
        }
      }
      setDriver({ ...driver, availability: result.availability });
      setMessage(online ? "Vous êtes en ligne. Votre position GPS est disponible pour le Matching YOUGO." : "Vous êtes hors ligne.");
    } catch (e) { Alert.alert("Disponibilité", e instanceof Error ? e.message : "Changement impossible."); }
    finally { setBusy(false); }
  }

  async function respond(offerId: string, accept: boolean) {
    if (!driver || driver.approval_status !== "approved" || driver.availability !== "online") {
      setOffers(items => items.filter(item => item.id !== offerId));
      setMessage("Passez en ligne avec un GPS actif pour répondre à une offre.");
      return;
    }
    const selectedOffer = offers.find(item => item.id === offerId);
    setNewOfferNotice("");
    if (!selectedOffer || new Date(selectedOffer.expires_at).getTime() <= Date.now()) {
      setOffers(items => items.filter(item => item.id !== offerId));
      setMessage("Cette offre a expiré. La liste des courses va être actualisée.");
      void dispatch("expire_offer", { offerId }).catch(() => undefined);
      return;
    }
    setBusy(true);
    try {
      const result = await dispatch(accept ? "accept_offer" : "decline_offer", { offerId });
      setOffers(items => items.filter(item => item.id !== offerId));
      if (accept) {
        // Confirm the assignment and availability from the server before updating
        // the driver's local screen.
        const [activeResult] = await Promise.all([
          dispatch("get_driver_active_ride"),
          refreshDriver()
        ]);
        if (!activeResult.ride || activeResult.ride.id !== String(result.rideId)) {
          setActiveRide(null);
          setMessage("Acceptation enregistrée, mais la course n'a pas encore été synchronisée. Actualisation en cours.");
        } else {
          setActiveRide(activeResult.ride as DriverActiveRide);
          setMessage("Course acceptée et confirmée. Référence : " + String(result.rideId));
        }
      } else {
        setMessage("Offre refusée. La recherche du prochain chauffeur reprend.");
      }
    } catch (e) {
      const detail = e instanceof Error ? e.message : "Réponse impossible.";
      const normalized = detail.toLowerCase();
      if (normalized.includes("expired") || normalized.includes("expire") || normalized.includes("taken") || normalized.includes("already") || normalized.includes("accepted") || normalized.includes("not found") || normalized.includes("unavailable")) {
        setOffers(items => items.filter(item => item.id !== offerId));
        setMessage(normalized.includes("expir") ? "Cette offre a expiré." : "Cette course vient d\u0027être acceptée par un autre chauffeur ou n\u0027est plus disponible.");
        void dispatch("get_offers").then(result => setOffers(((result.offers ?? []) as Offer[]).filter(item => new Date(item.expires_at).getTime() > Date.now()))).catch(() => undefined);
      } else {
        setConnectionStatus("reconnecting");
        Alert.alert("Offre", detail + "\nVérifiez votre connexion puis réessayez si l\u0027offre est toujours disponible.");
      }
    }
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
          <TextInput style={styles.input} placeholder="Nom complet (requis à l'inscription)" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
          <TextInput style={styles.input} placeholder="Téléphone avec indicatif pays" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <TextInput style={styles.input} placeholder="Adresse email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <TextInput style={styles.input} placeholder="Mot de passe (8 caractères minimum)" value={password} onChangeText={setPassword} secureTextEntry />
          <Action label="Se connecter" onPress={() => authenticate(false)} disabled={busy} />
          <Action label="Créer un compte" onPress={() => authenticate(true)} disabled={busy} secondary />
        </View> : <>
          <Text style={styles.signed}>Connecté : {session.user.email}</Text>
          <View style={[styles.connectionBanner, connectionStatus === "reconnecting" && styles.connectionWarning]}><Text style={styles.connectionText}>{connectionStatus === "connected" ? "● Connexion active · actualisation automatique" : "◌ Connexion interrompue · reconnexion en cours"}</Text></View>
          {newOfferNotice ? <TouchableOpacity onPress={() => { setActiveTab("courses"); setNewOfferNotice(""); }} style={styles.newOfferBanner}><Text style={styles.newOfferText}>🔔 {newOfferNotice} · Voir</Text></TouchableOpacity> : null}
                    {activeTab === "home" && <>
<View style={styles.homeHeader}><View style={{flex:1}}><Text style={styles.eyebrow}>YOUGO DRIVER · ESPACE PARTENAIRE</Text><Text style={styles.homeTitle}>Votre journée,{"\n"}en toute simplicité.</Text><Text style={styles.homeSubtitle}>Gérez vos courses et votre activité depuis un seul endroit.</Text></View><View style={styles.avatar}><Text style={styles.avatarText}>Y</Text></View></View>
          <View style={styles.statusCard}><View style={styles.statusTop}><View><Text style={styles.cardEyebrow}>VOTRE DISPONIBILITÉ</Text><Text style={styles.statusHeadline}>{driver?.availability === "online" ? "Vous êtes en ligne" : driver?.availability === "on_trip" ? "Course en cours" : "Vous êtes hors ligne"}</Text><Text style={styles.statusCaption}>{driver?.approval_status === "approved" ? "Compte chauffeur approuvé" : "Validation du compte requise"}</Text></View><View style={[styles.statusDot,driver?.availability === "online" && styles.statusDotOnline]}/></View>{driver?.approval_status === "approved" ? <Action label={driver.availability === "online" ? "Passer hors ligne" : "Passer en ligne"} onPress={toggleAvailability} disabled={busy || driver.availability === "on_trip"}/> : <Text style={styles.statusCaption}>Complétez votre dossier et attendez l'approbation YOUGO pour recevoir des courses.</Text>}</View>
          <View style={styles.metricGrid}><View style={styles.metricCard}><Text style={styles.metricLabel}>COURSES TERMINÉES</Text><Text style={styles.metricValue}>{rideHistory.filter(item=>item.status==="completed").length}</Text><Text style={styles.metricFoot}>Sur les 30 dernières chargées</Text></View><View style={styles.metricCard}><Text style={styles.metricLabel}>OFFRES ACTIVES</Text><Text style={styles.metricValue}>{offers.length}</Text><Text style={styles.metricFoot}>Propositions en attente</Text></View></View>
          <View style={styles.sectionIntro}><Text style={styles.sectionTitle}>Accès rapide</Text><Text style={styles.sectionDescription}>Les outils essentiels de votre activité.</Text></View>
          <View style={styles.quickGrid}><TouchableOpacity style={styles.quickCard} onPress={()=>setActiveTab("courses")}><Text style={styles.quickIcon}>↗</Text><Text style={styles.quickTitle}>Mes courses</Text><Text style={styles.quickDescription}>Offres et course active</Text></TouchableOpacity><TouchableOpacity style={styles.quickCard} onPress={()=>setActiveTab("earnings")}><Text style={styles.quickIcon}>GMD</Text><Text style={styles.quickTitle}>Mes revenus</Text><Text style={styles.quickDescription}>Bientôt disponible</Text></TouchableOpacity><TouchableOpacity style={styles.quickCard} onPress={()=>setActiveTab("support")}><Text style={styles.quickIcon}>?</Text><Text style={styles.quickTitle}>Assistance</Text><Text style={styles.quickDescription}>Contacter YOUGO</Text></TouchableOpacity><TouchableOpacity style={styles.quickCard} onPress={()=>setActiveTab("profile")}><Text style={styles.quickIcon}>◎</Text><Text style={styles.quickTitle}>Mon profil</Text><Text style={styles.quickDescription}>Compte et documents</Text></TouchableOpacity></View>
                    </>}
<View style={styles.tabBar}>{([{id:"home",label:"Accueil",symbol:"⌂"},{id:"courses",label:"Courses",symbol:"↗"},{id:"earnings",label:"Revenus",symbol:"GMD"},{id:"support",label:"Aide",symbol:"?"},{id:"profile",label:"Profil",symbol:"◎"}] as const).map(tab=><TouchableOpacity key={tab.id} onPress={()=>setActiveTab(tab.id)} style={[styles.tabItem,activeTab===tab.id&&styles.tabItemActive]}><Text style={[styles.tabSymbol,activeTab===tab.id&&styles.tabTextActive]}>{tab.symbol}</Text><Text style={[styles.tabLabel,activeTab===tab.id&&styles.tabTextActive]}>{tab.label}</Text></TouchableOpacity>)}</View>
                    {activeTab === "profile" && <>
<View style={styles.panel}>
            <Text style={styles.section}>Sécurité du compte</Text>
            <Text style={styles.hint}>Modifiez votre mot de passe après vérification de votre mot de passe actuel.</Text>
            <TextInput style={styles.input} placeholder="Mot de passe actuel" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoCapitalize="none" />
            <TextInput style={styles.input} placeholder="Nouveau mot de passe (8 caractères minimum)" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" />
            <TextInput style={styles.input} placeholder="Confirmer le nouveau mot de passe" value={confirmNewPassword} onChangeText={setConfirmNewPassword} secureTextEntry autoCapitalize="none" />
            <Action label="Modifier mon mot de passe" onPress={changeDriverPassword} disabled={busy || currentPassword.length < 8 || newPassword.length < 8 || !confirmNewPassword} />
            <Text style={styles.hint}>Ne partagez jamais votre mot de passe. YOUGO ne vous le demandera pas par téléphone ou message.</Text>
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
            <Text style={styles.section}>Mon profil conducteur</Text>
            <TextInput style={styles.input} placeholder="Nom complet" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
            <TextInput style={styles.input} placeholder="Téléphone avec indicatif pays" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <TextInput style={styles.input} placeholder="Adresse de résidence" value={address} onChangeText={setAddress} />
            <TextInput style={styles.input} placeholder="Numéro du permis de conduire" value={licenceNumber} onChangeText={setLicenceNumber} autoCapitalize="characters" />
            <TextInput style={styles.input} placeholder="Zone de service (ville / quartier)" value={serviceArea} onChangeText={setServiceArea} />
            <Action label="Enregistrer mon dossier" onPress={saveDriverDetails} disabled={busy} />
            <Text style={styles.hint}>La candidature doit être soumise et les documents vérifiés par YOUGO avant l'activation du compte.</Text>
            {driver?.application_submitted_at ? <Text style={styles.hint}>Candidature transmise le {new Date(driver.application_submitted_at).toLocaleString()} · en attente de vérification.</Text> : <Text style={styles.hint}>Candidature non encore transmise.</Text>}
            <Action label={driver?.application_submitted_at ? "Mettre à jour ma candidature" : "Soumettre ma candidature à YOUGO"} onPress={submitDriverApplication} disabled={busy || fullName.trim().length < 2 || phone.trim().length < 7 || address.trim().length < 5 || licenceNumber.trim().length < 3 || serviceArea.trim().length < 2} />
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
            {vehicles.map(v => <Text key={v.id} style={styles.hint}>{v.category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"} — validation : {v.approval_status}</Text>)}
          </View>
          <View style={styles.panel}>
            <View style={styles.row}><Text style={[styles.section,{flex:1}]}>Mes documents de vérification</Text><Action label="Actualiser" onPress={refreshDriverDocuments} disabled={busy} secondary /></View>
            <Text style={styles.hint}>Formats acceptés : PDF, JPG ou PNG. Taille maximale : 10 Mo par fichier.</Text>
            <Action label="Envoyer mon permis de conduire" onPress={() => uploadDriverDocument("driver_licence")} disabled={busy} />
            <Action label="Envoyer ma pièce d'identité" onPress={() => uploadDriverDocument("national_id")} disabled={busy} secondary />
            {vehicles.length === 0 ? <Text style={styles.hint}>Enregistrez un véhicule avant d'envoyer ses documents.</Text> : vehicles.map(vehicle => <View key={vehicle.id} style={styles.offer}>
              <Text style={styles.offerTitle}>{vehicle.category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"} — {vehicle.approval_status}</Text>
              <Action label="Envoyer la carte grise de ce véhicule" onPress={() => uploadDriverDocument("vehicle_registration", vehicle.id)} disabled={busy} secondary />
              <Action label="Envoyer son assurance" onPress={() => uploadDriverDocument("vehicle_insurance", vehicle.id)} disabled={busy} secondary />
            </View>)}
            {documents.length === 0 ? <Text style={styles.hint}>Aucun document transmis pour le moment.</Text> : documents.map(doc => <View key={doc.id} style={styles.offer}><Text style={styles.offerTitle}>{({driver_licence:"Permis de conduire",national_id:"Pièce d’identité",vehicle_registration:"Carte grise",vehicle_insurance:"Assurance véhicule"} as Record<string,string>)[doc.document_type] ?? doc.document_type}</Text><Text style={styles.hint}>{doc.entity_type === "vehicle" ? "Véhicule · " + doc.entity_id.slice(0,8).toUpperCase() : "Dossier personnel"} · {({pending:"En attente de vérification",approved:"Approuvé",rejected:"À corriger — transmettez une nouvelle version"} as Record<string,string>)[doc.review_status] ?? doc.review_status}</Text><Text style={styles.hint}>Transmis le {new Date(doc.created_at).toLocaleDateString()}</Text></View>)}
          </View>
                    </>}
          {activeTab === "courses" && <>
{activeRide ? <View style={styles.panel}>
            <Text style={styles.section}>Course en cours</Text>
            <View style={styles.tripStatusBanner}>
              <Text style={styles.tripStatusTitle}>{({assigned:"Course attribuée",driver_arriving:"En route vers le client",arrived:"Arrivé au point de prise en charge",in_progress:"Passager à bord · trajet en cours"} as Record<string,string>)[activeRide.status] ?? "Course active"}</Text>
              <Text style={styles.tripReference}>Référence · {activeRide.id.slice(0, 8).toUpperCase()}</Text>
            </View>
            <View style={styles.tripProgress}>
              {([{id:"assigned",label:"Acceptée"},{id:"driver_arriving",label:"En route"},{id:"arrived",label:"Arrivé"},{id:"in_progress",label:"En course"}] as const).map((step,index) => {
                const order = ["assigned","driver_arriving","arrived","in_progress"].indexOf(activeRide.status);
                const complete = index <= order;
                return <View key={step.id} style={styles.tripProgressStep}>
                  <View style={[styles.tripProgressDot,complete && styles.tripProgressDotActive]}/>
                  <Text style={[styles.tripProgressLabel,complete && styles.tripProgressLabelActive]}>{step.label}</Text>
                </View>;
              })}
            </View>
            <View style={styles.routeBlock}>
              <View style={styles.routeLine}><View style={styles.pickupDot}/><View style={{flex:1}}><Text style={styles.routeLabel}>PRISE EN CHARGE</Text><Text style={styles.routeValue}>{activeRide.pickup_lat.toFixed(5)}, {activeRide.pickup_lng.toFixed(5)}</Text></View></View>
              <View style={styles.routeConnector}/>
              <View style={styles.routeLine}><View style={styles.destinationDot}/><View style={{flex:1}}><Text style={styles.routeLabel}>DESTINATION</Text><Text style={styles.routeValue}>{activeRide.destination_lat.toFixed(5)}, {activeRide.destination_lng.toFixed(5)}</Text></View></View>
            </View>
            <View style={styles.offer}>
              <Text style={styles.offerTitle}>Contact du passager</Text>
              <Text style={styles.hint}>{rideContact?.fullName || "Nom non renseigné"}{rideContact?.phone ? " · " + rideContact.phone : " · Chargement du numéro ou numéro indisponible"}</Text>
              {rideContact?.phone ? <View style={styles.row}>
                <Action label="Appeler" onPress={() => void contactPassenger("call")} secondary />
                <Action label="SMS" onPress={() => void contactPassenger("sms")} secondary />
              </View> : null}
              <Text style={styles.hint}>Ces coordonnées ne sont accessibles que pendant cette course active.</Text>
            </View>
            {activeRide.status === "assigned" || activeRide.status === "driver_arriving" ? <Action label="Naviguer vers le client" onPress={() => openNavigation(activeRide.pickup_lat, activeRide.pickup_lng)} secondary /> : null}
            {activeRide.status === "arrived" || activeRide.status === "in_progress" ? <Action label="Naviguer vers la destination" onPress={() => openNavigation(activeRide.destination_lat, activeRide.destination_lng)} secondary /> : null}
            {activeRide.status === "assigned" ? <Action label="Je suis en route" onPress={() => updateRideStatus("driver_arriving")} disabled={busy} /> : null}
            {activeRide.status === "driver_arriving" ? <Action label="Je suis arrivé au point de prise en charge" onPress={() => updateRideStatus("arrived")} disabled={busy} /> : null}
            {activeRide.status === "arrived" ? <Action label="Démarrer la course" onPress={() => Alert.alert("Démarrer la course ?", "Confirmez que le passager est bien à bord.", [{text:"Annuler",style:"cancel"},{text:"Démarrer",onPress:() => void updateRideStatus("in_progress")}])} disabled={busy} /> : null}
            {activeRide.status === "in_progress" ? <Action label="Terminer la course" onPress={() => Alert.alert("Terminer la course ?", "Confirmez que le trajet est terminé et que le passager est arrivé à destination.", [{text:"Continuer",style:"cancel"},{text:"Terminer",style:"destructive",onPress:() => void updateRideStatus("completed")}])} disabled={busy} /> : null}
            {["assigned","driver_arriving","arrived"].includes(activeRide.status) ? <Action label="Annuler cette course" onPress={() => Alert.alert("Annuler cette course ?", "Choisissez le motif. L'annulation sera enregistrée et votre compte passera hors ligne.", [
              {text:"Garder la course",style:"cancel"},
              {text:"Passager injoignable",style:"destructive",onPress:() => void cancelActiveRide("passenger_unreachable")},
              {text:"Problème de véhicule",onPress:() => void cancelActiveRide("vehicle_issue")}
            ])} disabled={busy} secondary /> : null}
            <Action label="Signaler un problème de sécurité" onPress={openRideSafetySupport} disabled={busy} secondary />
            <Text style={styles.hint}>En cas de danger immédiat, mettez-vous en sécurité et contactez les services d'urgence locaux.</Text>
          </View> : null}
                    </>}
          {activeTab === "courses" && <>
<View style={styles.panel}>
            <Text style={styles.section}>Historique des courses</Text>
            <Action label="Actualiser l'historique" onPress={loadRideHistory} disabled={busy} secondary />
            {rideHistory.length === 0 ? <Text style={styles.hint}>Aucune course enregistrée pour ce compte.</Text> : rideHistory.map(ride => <View key={ride.id} style={styles.offer}>
              <Text style={styles.offerTitle}>{ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture"} — {({completed:"Terminée",cancelled_by_driver:"Annulée par vous",cancelled_by_passenger:"Annulée par le client",incident_review:"En vérification",in_progress:"En cours",arrived:"Arrivé",driver_arriving:"En route",assigned:"Attribuée"} as Record<string,string>)[ride.status] ?? ride.status}</Text>
              <Text style={styles.hint}>Réf. {ride.id.slice(0,8)} · {new Date(ride.completed_at ?? ride.requested_at).toLocaleString()}</Text>
              {ride.fare_estimate_gmd != null ? <Text style={styles.hint}>Tarif estimé : {Number(ride.fare_estimate_gmd).toFixed(0)} {ride.currency || "GMD"} (non confirmé comme revenu)</Text> : null}
            </View>)}
            <Text style={styles.hint}>Les revenus, commissions et paiements ne sont pas encore configurés. Les estimations de course ne sont pas des gains versés.</Text>
          </View>
                    </>}
          {activeTab === "support" && <>
<View style={styles.panel}>
            <Text style={styles.section}>Assistance conducteur</Text>
            <Text style={styles.hint}>Signalez un problème et échangez directement avec l'équipe YOUGO. Vos demandes restent privées à votre compte chauffeur.</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              {["Application", "Course", "Document", "Compte", "Sécurité", "Autre"].map(item =>
                <TouchableOpacity key={item} onPress={() => setSupportCategory(item)} style={[styles.button, styles.secondary, { flex: 0, minWidth: "30%" }, supportCategory === item && { borderWidth: 2 }]}>
                  <Text style={styles.secondaryText}>{item}</Text>
                </TouchableOpacity>
              )}
            </View>
            <TextInput style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]} multiline maxLength={5000}
              placeholder="Décrivez le problème (10 à 5 000 caractères)…"
              value={supportDescription} onChangeText={setSupportDescription} />
            <Action label={supportLoading ? "Envoi…" : "Envoyer un signalement"} onPress={createDriverSupportTicket} disabled={busy || supportLoading || supportDescription.trim().length < 10} />
            <View style={styles.offer}>
              <View style={styles.row}>
                <Text style={styles.offerTitle}>Mes demandes ({supportTickets.length})</Text>
                <Action label="Actualiser" onPress={loadDriverSupport} disabled={supportLoading} secondary />
              </View>
              {supportTickets.length === 0 ? <Text style={styles.hint}>Aucune demande d'assistance pour le moment.</Text> :
                supportTickets.map(ticket => <TouchableOpacity key={ticket.id} onPress={() => setSelectedSupportId(ticket.id)} style={[styles.offer, selectedSupportId === ticket.id && { backgroundColor: "#FFF7E8" }]}>
                  <Text style={styles.offerTitle}>{ticket.category} · {({open:"Ouvert",investigating:"En cours",resolved:"Résolu",closed:"Fermé"} as Record<string,string>)[ticket.status] ?? ticket.status}</Text>
                  <Text style={styles.hint}>{ticket.description.slice(0, 110)}</Text>
                  <Text style={styles.hint}>{new Date(ticket.created_at).toLocaleString()} · Réf. {ticket.id.slice(0, 8)}</Text>
                </TouchableOpacity>)}
            </View>
            {selectedSupportId ? <View style={styles.offer}>
              <Text style={styles.offerTitle}>Conversation avec YOUGO</Text>
              {supportMessages.length === 0 ? <Text style={styles.hint}>Aucune réponse pour le moment. L'équipe YOUGO vous répondra ici.</Text> :
                supportMessages.map(item => <View key={item.id} style={[styles.offer, { backgroundColor: item.author_role === "staff" ? "#F2F4F7" : "#FFF7E8", padding: 10, borderRadius: 10 }]}>
                  <Text style={styles.offerTitle}>{item.author_role === "staff" ? "Équipe YOUGO" : "Vous"}</Text>
                  <Text style={styles.hint}>{item.message}</Text>
                  <Text style={styles.hint}>{new Date(item.created_at).toLocaleString()}</Text>
                </View>)}
              <TextInput style={[styles.input, { minHeight: 75, textAlignVertical: "top" }]} multiline maxLength={5000}
                placeholder="Écrire un message à l'équipe YOUGO…" value={supportReply} onChangeText={setSupportReply} />
              <Action label="Envoyer le message" onPress={sendDriverSupportReply} disabled={supportLoading || !supportReply.trim()} />
            </View> : null}
          </View>
                    </>}
          {activeTab === "courses" && <>
<View style={styles.panel}>
            <View style={styles.offerHeader}>
              <View style={{flex:1}}>
                <Text style={styles.section}>Offres de course</Text>
                <Text style={styles.hint}>{offers.length} proposition{offers.length > 1 ? "s" : ""} en attente</Text>
              </View>
              <View style={styles.offerCount}><Text style={styles.offerCountText}>{offers.length}</Text></View>
            </View>
            {offers.length === 0 ? <Text style={styles.hint}>Aucune offre pour le moment. Gardez YOUGO Driver ouvert au premier plan lorsque vous êtes en ligne : les notifications en arrière-plan ne sont pas encore activées.</Text> :
              offers.map(offer => {
                const remaining = Math.max(0, Math.ceil((new Date(offer.expires_at).getTime() - clock) / 1000));
                const routeKm = straightLineKm(offer.ride.pickup_lat, offer.ride.pickup_lng, offer.ride.destination_lat, offer.ride.destination_lng);
                return <View key={offer.id} style={styles.offerCard}>
                  <View style={styles.offerHeader}>
                    <View style={{flex:1}}>
                      <Text style={styles.offerKicker}>NOUVELLE DEMANDE · {offer.ride.vehicle_category === "tuk_tuk" ? "TUK TUK" : "VOITURE"}</Text>
                      <Text style={styles.offerMainTitle}>Course à accepter</Text>
                    </View>
                    <View style={[styles.countdownPill, remaining <= 8 && styles.countdownUrgent]}>
                      <Text style={styles.countdownText}>{remaining}s</Text>
                    </View>
                  </View>
                  <View style={styles.routeBlock}>
                    <View style={styles.routeLine}>
                      <View style={styles.pickupDot}/>
                      <View style={{flex:1}}>
                        <Text style={styles.routeLabel}>PRISE EN CHARGE</Text>
                        <Text style={styles.routeValue}>{offer.ride.pickup_lat.toFixed(5)}, {offer.ride.pickup_lng.toFixed(5)}</Text>
                      </View>
                    </View>
                    <View style={styles.routeConnector}/>
                    <View style={styles.routeLine}>
                      <View style={styles.destinationDot}/>
                      <View style={{flex:1}}>
                        <Text style={styles.routeLabel}>DESTINATION</Text>
                        <Text style={styles.routeValue}>{offer.ride.destination_lat.toFixed(5)}, {offer.ride.destination_lng.toFixed(5)}</Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.offerFacts}>
                    <View style={styles.offerFact}><Text style={styles.factLabel}>DISTANCE DIRECTE</Text><Text style={styles.factValue}>{routeKm.toFixed(1)} km</Text></View>
                    <View style={styles.offerFact}><Text style={styles.factLabel}>TOUR DE RECHERCHE</Text><Text style={styles.factValue}>{offer.ride.dispatch_round}/3</Text></View>
                    <View style={styles.offerFact}><Text style={styles.factLabel}>DEMANDE</Text><Text style={styles.factValue}>{new Date(offer.ride.requested_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</Text></View>
                  </View>
                  {offer.ride.fare_estimate_gmd != null
                    ? <Text style={styles.fareEstimate}>Estimation affichée : {Number(offer.ride.fare_estimate_gmd).toFixed(0)} {offer.ride.currency || "GMD"} · non garantie</Text>
                    : <Text style={styles.hint}>Tarif non estimé pour cette demande.</Text>}
                  <Text style={styles.offerDisclaimer}>La distance est calculée à vol d'oiseau, pas selon le trajet routier.</Text>
                  <Action label="Voir le point de prise en charge" onPress={() => openNavigation(offer.ride.pickup_lat, offer.ride.pickup_lng)} secondary disabled={busy || remaining === 0}/>
                  <View style={styles.row}>
                    <Action label="Accepter" onPress={() => respond(offer.id, true)} disabled={busy || remaining === 0}/>
                    <Action label="Refuser" onPress={() => respond(offer.id, false)} disabled={busy || remaining === 0} secondary/>
                  </View>
                </View>;
              })}
          </View>
                    </>}
          {activeTab === "earnings" && <View style={styles.panel}><Text style={styles.section}>Mes revenus</Text><View style={styles.earningsPlaceholder}><Text style={styles.earningsIcon}>GMD</Text><Text style={styles.earningsTitle}>Votre portefeuille arrive bientôt</Text><Text style={styles.hint}>Les tarifs, commissions YOUGO et moyens de paiement doivent être configurés avant d'afficher des gains ou un solde réel.</Text></View><Text style={styles.hint}>Les estimations de course ne sont pas des revenus confirmés ni des paiements effectués.</Text></View>}
<Action label="Se déconnecter" onPress={() => signOutDriver()} secondary />
        </>}
        {busy ? <ActivityIndicator style={{ margin: 16 }} color="#F5A623" /> : null}
        <Text style={styles.footer}>GPS actif au premier plan uniquement. Les alertes distantes nécessitent un projet EAS Driver associé et une version native configurée.</Text>
        <Text style={styles.footer}>{message}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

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
  screen: { flex: 1, backgroundColor: "#F5F6F8" }, content: { padding: 20, paddingBottom: 48 },
  connectionBanner:{backgroundColor:"#EAF8EF",borderRadius:10,padding:10,marginBottom:10},connectionWarning:{backgroundColor:"#FFF1F0"},connectionText:{color:"#344054",fontSize:11,fontWeight:"800"},newOfferBanner:{backgroundColor:"#FFF3D9",borderColor:"#F5A623",borderWidth:1,borderRadius:12,padding:13,marginBottom:12},newOfferText:{color:"#8A5100",fontSize:12,fontWeight:"900"},
  homeHeader:{flexDirection:"row",alignItems:"flex-start",justifyContent:"space-between",marginTop:18,marginBottom:20},eyebrow:{color:"#8A5100",fontSize:10,fontWeight:"900",letterSpacing:1.5},homeTitle:{color:"#101828",fontSize:29,lineHeight:34,fontWeight:"900",marginTop:9},homeSubtitle:{color:"#667085",fontSize:13,lineHeight:19,marginTop:8,maxWidth:270},avatar:{width:46,height:46,borderRadius:16,backgroundColor:"#F5A623",alignItems:"center",justifyContent:"center"},avatarText:{color:"#17202D",fontWeight:"900",fontSize:22},statusCard:{backgroundColor:"#17202D",borderRadius:20,padding:18,marginBottom:14},statusTop:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:12},cardEyebrow:{color:"#F5C46D",fontSize:10,fontWeight:"900",letterSpacing:1.2},statusHeadline:{color:"#FFFFFF",fontSize:21,fontWeight:"900",marginTop:7},statusCaption:{color:"#D0D5DD",fontSize:12,lineHeight:18,marginTop:5},statusDot:{width:12,height:12,borderRadius:6,backgroundColor:"#98A2B3"},statusDotOnline:{backgroundColor:"#32D583"},metricGrid:{flexDirection:"row",gap:10,marginBottom:22},metricCard:{flex:1,backgroundColor:"#FFFFFF",borderRadius:16,padding:15,borderWidth:1,borderColor:"#EAECF0"},metricLabel:{color:"#667085",fontSize:9,fontWeight:"900",letterSpacing:1},metricValue:{color:"#101828",fontSize:27,fontWeight:"900",marginTop:7},metricFoot:{color:"#667085",fontSize:10,marginTop:3},sectionIntro:{marginBottom:12},sectionTitle:{color:"#101828",fontSize:19,fontWeight:"900"},sectionDescription:{color:"#667085",fontSize:12,marginTop:4},quickGrid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginBottom:20},quickCard:{width:"48%",flexGrow:1,minHeight:116,backgroundColor:"#FFFFFF",borderRadius:16,borderWidth:1,borderColor:"#EAECF0",padding:14},quickIcon:{color:"#9B6100",fontSize:17,fontWeight:"900",marginBottom:9},quickTitle:{color:"#101828",fontSize:14,fontWeight:"900"},quickDescription:{color:"#667085",fontSize:11,marginTop:4},tabBar:{flexDirection:"row",justifyContent:"space-between",backgroundColor:"#FFFFFF",borderRadius:16,borderWidth:1,borderColor:"#EAECF0",padding:5,marginBottom:18},tabItem:{flex:1,alignItems:"center",justifyContent:"center",paddingVertical:9,borderRadius:12},tabItemActive:{backgroundColor:"#FFF3D9"},tabSymbol:{color:"#667085",fontSize:14,fontWeight:"900"},tabLabel:{color:"#667085",fontSize:10,fontWeight:"700",marginTop:3},tabTextActive:{color:"#8A5100"},earningsPlaceholder:{backgroundColor:"#F8FAFC",borderRadius:14,borderWidth:1,borderColor:"#EAECF0",padding:18,alignItems:"center"},earningsIcon:{color:"#9B6100",fontWeight:"900",fontSize:20},earningsTitle:{color:"#101828",fontWeight:"900",fontSize:16,marginTop:10,textAlign:"center"},
  brand: { color: "#101828", fontSize: 36, fontWeight: "900", letterSpacing: 2 }, tagline: { color: "#667085", fontSize: 15 },
  heading: { color: "#101828", fontSize: 25, fontWeight: "800", marginTop: 30, marginBottom: 20 },
  tripStatusBanner:{backgroundColor:"#17202D",borderRadius:13,padding:14,marginBottom:14},tripStatusTitle:{color:"#FFFFFF",fontSize:16,fontWeight:"900"},tripReference:{color:"#D0D5DD",fontSize:10,marginTop:5,letterSpacing:0.7},tripProgress:{flexDirection:"row",justifyContent:"space-between",marginBottom:14,gap:4},tripProgressStep:{flex:1,alignItems:"center",gap:5},tripProgressDot:{width:10,height:10,borderRadius:5,backgroundColor:"#D0D5DD"},tripProgressDotActive:{backgroundColor:"#12B76A"},tripProgressLabel:{fontSize:9,color:"#98A2B3",fontWeight:"700"},tripProgressLabelActive:{color:"#067647"},  offerCard:{backgroundColor:"#FFFFFF",borderRadius:16,borderWidth:1,borderColor:"#EAECF0",padding:14,marginTop:12},offerHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},offerCount:{minWidth:32,height:32,borderRadius:16,backgroundColor:"#FFF3D9",alignItems:"center",justifyContent:"center"},offerCountText:{color:"#8A5100",fontWeight:"900"},offerKicker:{color:"#9B6100",fontSize:9,fontWeight:"900",letterSpacing:1},offerMainTitle:{color:"#101828",fontSize:17,fontWeight:"900",marginTop:4},countdownPill:{minWidth:52,alignItems:"center",backgroundColor:"#EAF8EF",borderRadius:20,paddingVertical:7,paddingHorizontal:10},countdownUrgent:{backgroundColor:"#FEE4E2"},countdownText:{color:"#067647",fontWeight:"900",fontSize:14},routeBlock:{backgroundColor:"#F8FAFC",borderRadius:12,padding:12,marginTop:14},routeLine:{flexDirection:"row",alignItems:"center",gap:10},pickupDot:{width:10,height:10,borderRadius:5,backgroundColor:"#12B76A"},destinationDot:{width:10,height:10,borderRadius:2,backgroundColor:"#F79009"},routeConnector:{height:18,width:2,backgroundColor:"#D0D5DD",marginLeft:4,marginVertical:2},routeLabel:{color:"#667085",fontSize:9,fontWeight:"900",letterSpacing:0.8},routeValue:{color:"#344054",fontSize:12,fontWeight:"700",marginTop:3},offerFacts:{flexDirection:"row",gap:6,marginTop:12},offerFact:{flex:1,backgroundColor:"#F8FAFC",borderRadius:9,padding:8},factLabel:{color:"#667085",fontSize:8,fontWeight:"800"},factValue:{color:"#101828",fontSize:12,fontWeight:"900",marginTop:4},fareEstimate:{color:"#067647",fontWeight:"800",fontSize:13,marginTop:12},offerDisclaimer:{color:"#98A2B3",fontSize:10,marginTop:7},  panel: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: "#EAECF0" },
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
