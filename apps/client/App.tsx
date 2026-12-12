import React, { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Alert, Animated, Linking, Share, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as Location from "expo-location";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import type { Session } from "@supabase/supabase-js";
import { dispatch, supabase } from "./src/lib/supabase";

type SavedAddress = { id: string; label: string; address: string; latitude: number; longitude: number; favorite?: boolean };
type Ride = { id: string; status: string; vehicle_category: string; created_at: string; pickup_lat?: number; pickup_lng?: number; destination_lat?: number; destination_lng?: number; fare_estimate_gmd?: number | string | null; currency?: string; completed_at?: string | null; cancelled_at?: string | null };
type RideEvent = { id: string; event_type: string; created_at: string };
type RideConfirmation = { driverName: string | null; driverPhone: string | null; vehicleCategory: string; vehicleMake: string | null; vehicleModel: string | null; registrationNumber: string | null };
type RideTracking = { latitude: number; longitude: number; recordedAt: string; distanceMeters: number | null };
type Language = "en" | "fr";
type AccountRole = "admin" | "passenger" | "driver";

const ENGLISH: Record<string, string> = {
  "Connectez-vous pour commander un trajet.": "Sign in to request a ride.",
  "Votre trajet commence ici": "Your ride starts here",
  "Ouvrir le trajet dans Google Maps": "Open route in Google Maps",
  "Appeler le chauffeur": "Call the driver",
  "Coordonnées du trajet indisponibles.": "Ride coordinates are unavailable.",
  "Numéro du chauffeur indisponible.": "Driver phone number is unavailable.",
  "Impossible d’ouvrir l’application demandée.": "Could not open the requested app.",
  "Détails du trajet": "Ride details",
  "Actions rapides": "Quick actions",
  "Modifier": "Edit",
  "Mettre à jour cette adresse": "Update this address",
  "Annuler la modification": "Cancel editing",
  "Adresse modifiée": "Address updated",
  "Adresse favorite": "Favorite address",
  "Retirer des favoris": "Remove from favorites",
  "Ajouter aux favoris": "Add to favorites",
  "Favoris en premier": "Favorites first",
  "Enregistrez et retrouvez vos lieux favoris.": "Save and quickly find your favorite places.",
  "Informations personnelles": "Personal information",
  "Modifier": "Edit",
  "Modifier mes informations": "Edit my information",
  "Téléphone": "Phone",
  "Adresse": "Address",
  "Date de naissance (AAAA-MM-JJ)": "Date of birth (YYYY-MM-DD)",
  "Enregistrer mon profil": "Save my profile",
  "Enregistré sur votre compte YOUGO.": "Saved to your YOUGO account.",
  "Chargement du profil…": "Loading profile…",
  "Profil mis à jour.": "Profile updated.",
  "Vérifiez le format de la date (AAAA-MM-JJ).": "Check the date format (YYYY-MM-DD).",
  "Saisissez un nom complet.": "Enter your full name.",
  "Aucune modification à enregistrer.": "No changes to save.",
  "Seules vos informations personnelles autorisées peuvent être modifiées ici.": "Only your permitted personal information can be changed here.",
  "Profil": "Profile",
  "Préférences de notifications": "Notification preferences",
  "Mises à jour de mes courses": "Ride updates",
  "Offres et réductions": "Offers and discounts",
  "Ces choix sont enregistrés sur cet appareil. Les notifications push ne sont pas encore activées dans YOUGO.": "These choices are saved on this device. Push notifications are not yet enabled in YOUGO.",
  "Préférences de confidentialité": "Privacy preferences",
  "Vos données de compte et de trajet sont utilisées pour fournir le service. Consultez la rubrique Informations pour le détail.": "Your account and ride data are used to provide the service. See Information for details.",
  "Aucun partage public automatique de votre trajet n’est activé. Vous choisissez vous-même quand partager un trajet.": "No automatic public sharing of your ride is enabled. You choose when to share a ride.",
  "Préférences du compte": "Account preferences",
  "Véhicule préféré": "Preferred vehicle",
  "Utiliser ce véhicule par défaut lors d’une nouvelle demande.": "Use this vehicle by default for a new request.",
  "Enregistré sur cet appareil": "Saved on this device",
  "Les paramètres sensibles du compte, du mot de passe et de sécurité ne peuvent pas être modifiés ici.": "Sensitive account, password and security settings cannot be changed here.",
  "Impossible d’enregistrer cette préférence.": "Could not save this preference.",
  "Paramètres": "Settings", "Langue de l’application": "App language",
  "Choisissez la langue de YOUGO Client.": "Choose the language for YOUGO Client.",
  "Compte": "Account", "Non connecté": "Not signed in", "À propos": "About",
  "Retour à l’accueil": "Back to home", "Se déconnecter": "Sign out",
  "Créer mon compte YOUGO": "Create your YOUGO account", "Me connecter": "Sign in",
  "Nom complet": "Full name",
  "Numéro gambien facultatif pour le moment. Il ne sera pas vérifié par SMS.": "Gambian phone number is optional for now. It will not be verified by SMS.",
  "Adresse e-mail": "Email address", "Mot de passe (8 caractères minimum)": "Password (at least 8 characters)",
  "Créer mon compte": "Create account", "J'ai déjà un compte : me connecter": "I already have an account: sign in",
  "Créer un nouveau compte": "Create a new account", "Connecté : ": "Signed in: ",
  "Commander une course": "Request a ride", "Type de véhicule": "Vehicle type", "Voiture": "Car",
  "Prise en charge": "Pickup", "Destination": "Destination", "Où allez-vous ?": "Where are you going?",
  "Votre position est en cours de localisation…": "Finding your current location…", "Position actuelle introuvable.": "Current location could not be found.",
  "Position actuelle": "Current location", "Rechercher cette destination": "Search this destination",
  "Destination sélectionnée : ": "Selected destination: ", "Choisissez une destination avant de commander.": "Choose a destination before requesting a ride.",
  "Aucun résultat pour cette adresse. Essayez un nom de quartier ou de lieu plus précis.": "No result for this address. Try a more specific neighborhood or place name.",
  "Ouvrir dans Google Maps": "Open in Google Maps", "Carte": "Map", "Saisissez un quartier, une rue ou un établissement.": "Enter a neighborhood, street, or place.",
  "La recherche de destination a échoué.": "Destination search failed.",
  "Trouver un chauffeur": "Find a driver", "Suivi de ma course": "Track my ride",
  "Recherche d’un chauffeur": "Finding a driver", "YOUGO recherche un chauffeur près de vous.": "YOUGO is looking for a driver near you.",
  "Votre demande est envoyée au chauffeur disponible le plus proche.": "Your request is sent to the nearest eligible driver.",
  "En attente de la réponse du chauffeur…": "Waiting for the driver to respond…",
  "Recherche en cours": "Searching", "Demande envoyée": "Request sent",
  "Chauffeur confirmé": "Driver confirmed", "Votre chauffeur a accepté la course.": "Your driver has accepted the ride.",
  "Chauffeur": "Driver", "Véhicule": "Vehicle", "Immatriculation": "Registration",
  "Appeler le chauffeur": "Call driver", "Coordonnées du chauffeur indisponibles": "Driver contact details unavailable",
  "Véhicule : ": "Vehicle: ", "Référence : ": "Reference: ",
  "Dernières mises à jour": "Latest updates",
  "Le chauffeur est en route": "Your driver is on the way",
  "Votre chauffeur se dirige vers le point de prise en charge.": "Your driver is heading to your pickup point.",
  "Position GPS du chauffeur en attente…": "Waiting for the driver GPS location…",
  "en ligne droite du point de prise en charge": "in a straight line from pickup",
  "Position actualisée": "Location updated",
  "La distance est une estimation directe, pas un itinéraire routier ni une heure d’arrivée.": "Distance is a straight-line estimate, not a road route or arrival time.",
  "En attente des nouvelles informations du chauffeur.": "Waiting for new information from the driver.",
  "Le statut est actualisé automatiquement. La position du chauffeur n'est pas encore affichée dans cette version.": "The driver’s GPS position is shown when available; the in-app map is not enabled yet.",
  "Mes dernières courses": "My recent rides", "Aucune course pour le moment.": "No rides yet.",
  "Rechercher une course (référence, statut, véhicule)": "Search rides (reference, status, vehicle)",
  "Date de début (AAAA-MM-JJ)": "Start date (YYYY-MM-DD)",
  "Date de fin (AAAA-MM-JJ)": "End date (YYYY-MM-DD)",
  "Tous les statuts": "All statuses",
  "Terminées": "Completed",
  "Annulées": "Cancelled",
  "En cours": "In progress",
  "Résultats": "Results",
  "Aucune course ne correspond à ces filtres.": "No rides match these filters.",
  "Effacer les filtres": "Clear filters",
  "Actualiser l’historique": "Refresh history",
  "Historique de mes courses": "My ride history", "Chargement de votre historique…": "Loading your ride history…",
  "Aucune course enregistrée.": "No rides recorded.", "Voir les détails": "View details", "Masquer les détails": "Hide details",
  "Point de prise en charge": "Pickup location", "Destination": "Destination", "Tarif estimé": "Estimated fare",
  "Date de la course": "Ride date", "Adresse non disponible": "Address unavailable", "Actualiser": "Refresh",
  "Reçu de course": "Ride receipt", "Informations du chauffeur": "Driver information", "Chauffeur non renseigné": "Driver not recorded",
  "Véhicule": "Vehicle", "Immatriculation": "Registration", "Événements de la course": "Ride events", "Aucun événement enregistré.": "No events recorded.",
  "Heure de fin": "Completion time", "Cette course n’a pas de tarif enregistré.": "No fare is recorded for this ride.",
  "Statut": "Status", "Référence : ": "Reference: ", "Immatriculation": "Registration number",
  "Estimation uniquement — ce reçu ne constitue pas une preuve de paiement.": "Estimate only — this receipt is not proof of payment.",
  "Télécharger / partager le PDF": "Download / share PDF", "Préparation du reçu PDF…": "Preparing PDF receipt…",
  "Enregistrer une adresse": "Save an address", "Nom (ex. Domicile)": "Name (e.g. Home)", "Adresse complète": "Full address",
  "Ajouter cette adresse": "Add this address", "Mes adresses enregistrées": "My saved addresses", "Aucune adresse enregistrée.": "No saved addresses.",
  "Utiliser pour la destination": "Use as destination", "Supprimer": "Delete", "Adresse enregistrée": "Address saved",
  "Impossible d’enregistrer cette adresse.": "Could not save this address.", "Adresse introuvable. Vérifiez le texte saisi.": "Address not found. Check the address you entered.",
  "Enregistrez votre domicile, votre travail ou vos lieux fréquents.": "Save your home, work, or frequent places.",
  "Vous pouvez enregistrer jusqu’à 10 adresses.": "You can save up to 10 addresses.",
  "Signaler un problème": "Report a problem", "Sélectionnez la course concernée": "Select the ride concerned",
  "Choisir un motif": "Choose an issue", "Problème avec le chauffeur": "Problem with the driver",
  "Problème de sécurité": "Safety concern", "Problème de tarif ou paiement": "Fare or payment issue",
  "Objet perdu": "Lost item", "Problème avec l’application": "App issue", "Autre": "Other",
  "Décrivez le problème": "Describe the problem", "Décrivez ce qui s’est passé pour aider notre équipe.": "Describe what happened so our team can help.",
  "Envoyer le signalement": "Send report", "Contacter l’assistance": "Contact support",
  "Facultatif": "Optional",
  "Mes signalements": "My reports",
  "Signalement envoyé à l’équipe YOUGO.": "Report sent to the YOUGO team.",
  "Votre signalement sera enregistré dans YOUGO. Vous pourrez suivre son statut et lire les réponses de l’équipe ici.": "Your report will be saved in YOUGO. You can track its status and read the team's replies here.",
  "Aucun signalement envoyé pour le moment.": "No reports sent yet.",
  "Ouvert": "Open", "En cours d’examen": "Under review", "Résolu": "Resolved", "Fermé": "Closed",
  "Conversation avec l’équipe YOUGO": "Conversation with the YOUGO team", "Vous": "You",
  "Votre réponse…": "Your reply…", "Répondre": "Reply", "Envoi…": "Sending…",
  "Impossible de charger les signalements.": "Could not load reports.",
  "Impossible de charger la conversation.": "Could not load the conversation.",
  "Impossible d’envoyer votre réponse.": "Could not send your reply.",
  "Connectez-vous pour envoyer un signalement.": "Sign in to send a report.",
  "Impossible d’enregistrer le signalement.": "Could not save the report.",
  "Le signalement n’a pas pu être envoyé.": "The report could not be sent.",
  "Aucune course disponible.": "No rides available.", "Veuillez sélectionner une course.": "Please select a ride.",
  "Veuillez décrire le problème.": "Please describe the issue.", "Préparation du message…": "Preparing message…",
  "Un message va être préparé. Choisissez WhatsApp, e-mail ou une autre application pour l’envoyer.": "A message will be prepared. Choose WhatsApp, email, or another app to send it.",
  "Assistance YOUGO": "YOUGO Support", "Course concernée": "Ride concerned", "Motif": "Issue", "Description": "Description",
  "Bonjour l’équipe YOUGO, j’ai besoin d’aide concernant mon compte ou une course.": "Hello YOUGO team, I need help with my account or a ride.",
  "Le partage n’est pas disponible sur cet appareil.": "Sharing is not available on this device.",
  "Protection du compte": "Account protection",
  "Changer mon mot de passe": "Change my password",
  "Mot de passe actuel": "Current password",
  "Nouveau mot de passe": "New password",
  "Confirmer le nouveau mot de passe": "Confirm new password",
  "Mettre à jour le mot de passe": "Update password",
  "Mot de passe mis à jour.": "Password updated.",
  "Les mots de passe ne correspondent pas.": "Passwords do not match.",
  "Le nouveau mot de passe doit contenir au moins 8 caractères.": "The new password must contain at least 8 characters.",
  "Saisissez votre mot de passe actuel.": "Enter your current password.",
  "Impossible de modifier le mot de passe.": "Could not update password.",
  "Renvoyer l’e-mail de confirmation": "Resend confirmation email",
  "E-mail de confirmation envoyé. Vérifiez votre boîte de réception.": "Confirmation email sent. Check your inbox.",
  "Impossible d’envoyer l’e-mail de confirmation.": "Could not send the confirmation email.",
  "Mot de passe oublié ?": "Forgot your password?",
  "Envoyer un lien de réinitialisation": "Send password reset link",
  "Lien de réinitialisation envoyé. Consultez votre e-mail.": "Password reset link sent. Check your email.",
  "Impossible d’envoyer le lien de réinitialisation.": "Could not send the reset link.",
  "La réinitialisation nécessite une adresse e-mail valide sur votre compte.": "Password reset requires a valid email address on your account.",
  "Utilisez un mot de passe différent de vos autres comptes.": "Use a password different from your other accounts.",
  "Pour modifier votre mot de passe, confirmez d’abord l’ancien.": "To change your password, confirm your current one first.",
  "Vérification de l’adresse e-mail": "Email verification",
  "Utilisez un mot de passe unique et ne le partagez jamais. YOUGO ne vous demandera jamais votre mot de passe par message.": "Use a unique password and never share it. YOUGO will never ask for your password by message.",
  "Adresse e-mail confirmée": "Email address confirmed",
  "Adresse e-mail non confirmée": "Email address not confirmed",
  "Gardez votre téléphone verrouillé et déconnectez-vous si vous utilisez un appareil partagé.": "Keep your phone locked and sign out if you use a shared device.",
  "Partager mon trajet": "Share my ride",
  "Choisissez une course pour partager ses informations avec un proche.": "Choose a ride to share its details with someone you trust.",
  "Aucune course à partager pour le moment.": "No ride is available to share right now.",
  "Partager les détails du trajet": "Share ride details",
  "Le message contient la référence, le statut et les coordonnées enregistrées du trajet. Il ne s’agit pas d’un suivi GPS en direct.": "The message includes the ride reference, status and saved trip coordinates. It is not live GPS tracking.",
  "Course": "Ride",
  "Date": "Date",
  "Point de départ (coordonnées)": "Pickup (coordinates)",
  "Destination (coordonnées)": "Destination (coordinates)",
  "Partage YOUGO": "YOUGO ride sharing",
  "Impossible de partager le trajet.": "Could not share the ride.",
  "Aide rapide": "Quick help",
  "En cas de problème pendant une course, ouvrez l’assistance pour préparer un signalement.": "If you have a problem during a ride, open support to prepare a report.",
  "Ouvrir l’assistance": "Open support",
  "En cas de danger immédiat, contactez les services d’urgence locaux. YOUGO ne remplace pas les services d’urgence.": "If you are in immediate danger, contact local emergency services. YOUGO is not a replacement for emergency services.",
  "Informations de sécurité": "Safety information",
  "Le partage de fichiers n’est pas disponible sur cet appareil.": "File sharing is not available on this device.",
  "Impossible de créer le reçu PDF. Réessayez.": "Could not create the PDF receipt. Please try again.",
  "Tuk Tuk": "Tuk Tuk", "Le paiement électronique n’est pas activé. Confirmez les modalités de paiement avec le chauffeur.": "Electronic payments are not enabled. Confirm payment arrangements with the driver.",
  "Demande enregistrée, mais aucun chauffeur admissible n’est disponible pour le moment.": "Request saved, but no eligible driver is available right now.",
  "Demande envoyée. Recherche d’un chauffeur en cours.": "Request sent. Searching for a driver.",
  "Adresse e-mail invalide": "Invalid email address", "Saisissez une adresse e-mail valide.": "Enter a valid email address.",
  "Mot de passe trop court": "Password too short", "Utilisez au moins 8 caractères.": "Use at least 8 characters.",
  "Saisissez votre nom complet.": "Enter your full name.", "Compte YOUGO créé. Bienvenue !": "YOUGO account created. Welcome!",
  "Compte créé. Consultez votre e-mail pour confirmer l'adresse, puis connectez-vous.": "Account created. Check your email to confirm your address, then sign in.",
  "Connexion réussie. Bienvenue sur YOUGO !": "Signed in successfully. Welcome to YOUGO!",
  "Création du compte impossible": "Could not create account", "Connexion impossible": "Could not sign in",
  "Vérifiez vos informations et réessayez.": "Check your details and try again.",
  "Course déjà en cours": "Ride already in progress",
  "Attendez la fin ou la clôture de votre course actuelle avant d’en commander une autre.": "Please wait until your current ride is completed or closed before requesting another.",
  "Destination invalide": "Invalid destination", "Saisissez une latitude et une longitude valides.": "Enter valid latitude and longitude coordinates.",
  "Autorisez la localisation pour définir votre point de départ.": "Allow location access to set your pickup point.",
  "Demande impossible": "Request failed", "Une erreur est survenue.": "Something went wrong.",
  "La langue ne peut pas être enregistrée sur cet appareil.": "The language could not be saved on this device.",
  "Espace administrateur": "Administrator area", "Profil ADMIN": "ADMIN PROFILE",
  "Utiliser YOUGO comme client": "Use YOUGO as a customer", "Mode client": "Customer mode", "Retour à l’espace administrateur": "Back to administrator area",
  "Mode client prêt. Vous pouvez commander une course.": "Customer mode is ready. You can request a ride.",
  "Tu es connecté avec un compte administrateur YOUGO.": "You are signed in with a YOUGO administrator account.",
  "Rôle du compte": "Account role", "ADMINISTRATEUR": "ADMINISTRATOR",
  "Ouvrir YOUGO Operations": "Open YOUGO Operations",
  "Le profil de ce compte n’a pas pu être vérifié. Réessaie ou contacte l’administrateur.": "This account profile could not be verified. Try again or contact the administrator.",
  "Compte connecté sans profil Client ou Admin autorisé dans cette application.": "Signed-in account has no Client or Admin profile enabled in this app.",
  "À propos de YOUGO": "About YOUGO",
  "YOUGO Client vous permet de demander une course en voiture ou en Tuk Tuk, de suivre son évolution et de consulter vos courses précédentes.": "YOUGO Client lets you request a car or Tuk Tuk ride, follow its progress and review previous rides.",
  "Compte entreprise": "Business account",
  "Présentez votre entreprise pour demander un compte professionnel YOUGO.": "Introduce your business to request a YOUGO business account.",
  "Informations sur l’entreprise": "Business information",
  "Nom de l’entreprise": "Business name",
  "Secteur d’activité": "Business activity",
  "Nom du responsable": "Contact person",
  "E-mail professionnel (facultatif)": "Business email (optional)",
  "Téléphone de contact": "Contact phone",
  "Ville / zone d’activité": "City / operating area",
  "Nombre de véhicules (facultatif)": "Number of vehicles (optional)",
  "Besoins de l’entreprise (facultatif)": "Business needs (optional)",
  "Décrivez vos besoins : déplacements du personnel, courses régulières, transport de clients…": "Describe your needs: staff travel, regular rides, customer transport…",
  "Veuillez renseigner le nom de l’entreprise, le responsable, le téléphone et la ville.": "Please enter the business name, contact person, phone and city.",
  "Préparer la demande professionnelle": "Prepare business request",
  "Préparation de la demande…": "Preparing request…",
  "Demande préparée": "Request prepared",
  "Votre demande est prête à être partagée. Choisissez vous-même un destinataire et envoyez-la. Elle n’est pas encore transmise ni enregistrée par YOUGO.": "Your request is ready to share. Choose a recipient and send it yourself. It has not yet been sent to or registered by YOUGO.",
  "Une demande ne crée pas automatiquement un compte entreprise. L’ouverture, les conditions commerciales et toute facturation nécessitent une validation et un accord séparés de YOUGO.": "A request does not automatically create a business account. Account opening, commercial terms and any billing require separate YOUGO review and agreement.",
  "Impossible de préparer la demande.": "Could not prepare the request.",
  "Améliorer les cartes": "Improve maps",
  "Aidez-nous à améliorer les lieux et les adresses affichés dans YOUGO.": "Help us improve the places and addresses shown in YOUGO.",
  "Type de signalement": "Report type",
  "Adresse incorrecte": "Incorrect address",
  "Lieu manquant": "Missing place",
  "Erreur de localisation": "Location error",
  "Nom du lieu ou de l’établissement": "Place or business name",
  "Adresse ou quartier concerné": "Affected address or area",
  "Décrivez le problème (facultatif)": "Describe the issue (optional)",
  "Saisissez au moins une adresse, un quartier ou un nom de lieu.": "Enter at least an address, neighborhood or place name.",
  "Préparer le signalement": "Prepare report",
  "Signalement préparé": "Report prepared",
  "Le message est prêt à être partagé. Choisissez vous-même un destinataire et envoyez-le. Il n’est pas transmis automatiquement à YOUGO.": "The message is ready to share. Choose a recipient and send it yourself. It is not automatically sent to YOUGO.",
  "Les signalements servent à améliorer les cartes. Ils ne modifient pas immédiatement une adresse et ne garantissent pas sa correction.": "Reports help improve maps. They do not immediately change an address or guarantee a correction.",
  "Impossible de préparer le signalement.": "Could not prepare the report.",
  "Réductions": "Discounts",
  "Candidature conducteur": "Driver application",
  "Rejoindre les conducteurs YOUGO": "Join YOUGO drivers",
  "Présentez votre profil et les informations de votre véhicule pour manifester votre intérêt à rejoindre le réseau YOUGO.": "Share your profile and vehicle details to express interest in joining the YOUGO network.",
  "Conditions indicatives à vérifier": "Indicative requirements to be verified",
  "Être majeur et autorisé à exercer une activité de transport dans votre zone.": "Be an adult and legally allowed to provide transport services in your area.",
  "Disposer d’un permis de conduire valide et adapté au véhicule utilisé.": "Have a valid driving licence suitable for the vehicle used.",
  "Présenter une pièce d’identité et les documents du véhicule en cours de validité.": "Provide valid identity and vehicle documents.",
  "Utiliser un véhicule en bon état et conforme aux exigences applicables.": "Use a vehicle in good condition that meets applicable requirements.",
  "Posséder un téléphone compatible et pouvoir suivre les consignes de sécurité YOUGO.": "Have a compatible phone and be able to follow YOUGO safety instructions.",
  "Cette liste est indicative. Les critères officiels et les documents exigés seront confirmés par YOUGO avant toute inscription.": "This list is indicative. YOUGO will confirm official criteria and required documents before registration.",
  "Formulaire de candidature": "Application form",
  "Permis de conduire": "Driving licence",
  "En cours / à confirmer": "Pending / to be confirmed",
  "Téléphone": "Phone",
  "Ville": "City",
  "Informations sur le véhicule": "Vehicle information",
  "Marque, modèle et immatriculation (facultatif)": "Make, model and registration (optional)",
  "Avez-vous un permis de conduire valide ?": "Do you have a valid driving licence?",
  "Oui": "Yes",
  "Non": "No",
  "En cours / à confirmer": "Pending / to be confirmed",
  "Expérience de conduite": "Driving experience",
  "Décrivez brièvement votre expérience de conduite (facultatif)": "Briefly describe your driving experience (optional)",
  "Non renseigné": "Not provided",
  "Non renseignée": "Not provided",
  "Candidature pour devenir conducteur": "Application to become a driver",
  "Candidature conducteur YOUGO": "YOUGO driver application",
  "Veuillez remplir votre nom, votre téléphone et votre ville.": "Please enter your name, phone number and city.",
  "Préparer ma candidature": "Prepare my application",
  "Préparation de la candidature…": "Preparing application…",
  "Candidature préparée": "Application prepared",
  "Votre candidature a été préparée. Vous devez choisir vous-même un destinataire et l’envoyer. Elle n’est pas encore enregistrée dans YOUGO.": "Your application has been prepared. You must choose a recipient and send it yourself. It has not been registered with YOUGO.",
  "Impossible de préparer la candidature sur cet appareil.": "Could not prepare the application on this device.",
  "Le bouton prépare un message à partager. Choisissez vous-même le destinataire et envoyez-le : aucune candidature n’est transmise automatiquement à YOUGO.": "The button prepares a message to share. Choose the recipient and send it yourself: no application is automatically sent to YOUGO.",
  "L’envoi d’une candidature ne vaut pas inscription ni approbation. Chaque dossier devra être vérifié par l’équipe YOUGO avant toute activation de compte conducteur.": "Sending an application does not mean registration or approval. Each application must be reviewed by the YOUGO team before any driver account is activated.",
  "Modes de paiement": "Payment methods",
  "Paiement en espèces": "Cash payment",
  "Disponible": "Available",
  "Le paiement en espèces est le mode actuellement prévu pour régler votre course.": "Cash is the payment method currently planned for your ride.",
  "Confirmez le montant et les modalités directement avec votre chauffeur avant le départ.": "Confirm the amount and payment arrangements directly with your driver before departure.",
  "Paiements électroniques": "Electronic payments",
  "Non activés": "Not enabled",
  "Carte bancaire": "Bank card",
  "Portefeuille mobile": "Mobile wallet",
  "Les paiements par carte bancaire et portefeuille mobile ne sont pas encore disponibles dans YOUGO.": "Bank card and mobile wallet payments are not yet available in YOUGO.",
  "Aucun paiement n’est débité ou enregistré dans l’application pour le moment.": "No payment is charged or recorded in the app at this time.",
  "Le choix du mode de paiement dans l’application sera disponible après la configuration du service de paiement.": "Selecting a payment method in the app will be available after the payment service is configured.",
  "Fonction non activée": "Feature not enabled",
  "Actualiser mes signalements": "Refresh my reports",
  "Actualiser la conversation": "Refresh conversation",
  "La position GPS du chauffeur est affichée lorsqu’elle est disponible ; la carte intégrée n’est pas encore activée.": "The driver’s GPS position is shown when available; the in-app map is not enabled yet.",
  "Les codes promotionnels pourront être vérifiés ici lorsque YOUGO aura configuré les offres et leurs conditions.": "Promo codes can be checked here once YOUGO has configured offers and their terms.",
  "Codes promotionnels": "Promo codes",
  "Saisissez un code promotionnel": "Enter a promo code",
  "Vérifier le code": "Check code",
  "Offres disponibles": "Available offers",
  "Aucune offre active pour le moment.": "There are no active offers right now.",
  "Aucun code promotionnel n’est actuellement configuré.": "No promo code is currently configured.",
  "Les réductions seront appliquées uniquement après validation des règles commerciales par YOUGO.": "Discounts will only be applied after YOUGO has configured and validated the commercial rules.",
  "La vérification et le calcul de toute remise doivent être effectués par le service YOUGO. Cette fonction n’est pas encore activée.": "Promo validation and discount calculation must be performed by the YOUGO service. This feature is not enabled yet.",
  "Une réduction ne sera jamais déduite du tarif sans confirmation officielle.": "A discount will never be deducted from the fare without official confirmation.",
  "Version de l’application": "App version",
  "Conditions d’utilisation": "Terms of use",
  "Politique de confidentialité": "Privacy policy",
  "Résumé des conditions": "Terms summary",
  "YOUGO met en relation les clients et les chauffeurs disponibles.": "YOUGO connects customers with available drivers.",
  "Les informations de prise en charge et de destination doivent être exactes.": "Pickup and destination details must be accurate.",
  "Le chauffeur, la disponibilité du service et le tarif doivent être confirmés avant le départ.": "The driver, service availability and fare must be confirmed before the trip.",
  "Les paiements électroniques ne sont pas activés dans cette version. Confirmez le paiement directement avec le chauffeur.": "Electronic payments are not enabled in this version. Confirm payment directly with the driver.",
  "Utilisez le service avec respect et ne communiquez jamais votre mot de passe.": "Use the service respectfully and never share your password.",
  "Résumé de la confidentialité": "Privacy summary",
  "YOUGO Client utilise les informations nécessaires à la création du compte et à la gestion des courses.": "YOUGO Client uses information needed to create your account and manage rides.",
  "Ces informations peuvent inclure votre nom, votre adresse e-mail, votre numéro de téléphone facultatif, votre position, les lieux de départ et d’arrivée et l’historique des courses.": "This information may include your name, email address, optional phone number, location, pickup and destination and ride history.",
  "Les données du compte et des courses sont traitées par les services YOUGO nécessaires au fonctionnement de l’application.": "Account and ride data is processed by YOUGO services needed to operate the app.",
  "Les adresses favorites sont enregistrées localement sur cet appareil.": "Saved addresses are stored locally on this device.",
  "Lorsque vous partagez un trajet ou contactez l’assistance, vous choisissez vous-même l’application destinataire et les informations envoyées.": "When you share a ride or contact support, you choose the receiving app and the information sent.",
  "Ne partagez pas votre mot de passe. N’accordez l’accès à votre position que lorsque cela est nécessaire pour votre course.": "Do not share your password. Allow location access only when needed for your ride.",
  "Document d’information provisoire": "Provisional information document",
  "Ces textes sont un résumé informatif dans l’application, pas encore les conditions juridiques complètes. Les coordonnées officielles de YOUGO, les règles détaillées de conservation des données et les modalités d’exercice des droits doivent être validées avant publication définitive.": "These in-app texts are an informational summary, not yet the complete legal terms. YOUGO’s official contact details, detailed data-retention rules and how to exercise privacy rights must be confirmed before final publication.",
};
function t(language: Language, french: string) { return language === "fr" ? french : (ENGLISH[french] ?? french); }
function escapeHtml(value: unknown) { return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\'/g, "&#39;"); }

const ACTIVE_RIDE_STATUSES = ["requested", "searching", "offered", "assigned", "driver_arriving", "arrived", "in_progress", "incident_review"];

function rideStatusLabel(status: string, language: Language) {
  const fr: Record<string, string> = {
    requested: "DEMANDE ENREGISTRÉE", searching: "RECHERCHE D'UN CHAUFFEUR",
    offered: "PROPOSITION ENVOYÉE À UN CHAUFFEUR", assigned: "CHAUFFEUR ATTRIBUÉ",
    driver_arriving: "CHAUFFEUR EN APPROCHE", arrived: "CHAUFFEUR ARRIVÉ", in_progress: "TRAJET EN COURS",
    completed: "TRAJET TERMINÉ", cancelled_by_passenger: "ANNULÉ PAR LE CLIENT",
    cancelled_by_driver: "ANNULÉ PAR LE CHAUFFEUR", no_driver_found: "AUCUN CHAUFFEUR DISPONIBLE",
    expired: "DEMANDE EXPIRÉE", incident_review: "VÉRIFICATION EN COURS"
  };
  const en: Record<string, string> = {
    requested: "REQUEST RECEIVED", searching: "FINDING A DRIVER", offered: "OFFER SENT TO A DRIVER",
    assigned: "DRIVER ASSIGNED", driver_arriving: "DRIVER ON THE WAY", arrived: "DRIVER ARRIVED",
    in_progress: "RIDE IN PROGRESS", completed: "RIDE COMPLETED", cancelled_by_passenger: "CANCELLED BY RIDER",
    cancelled_by_driver: "CANCELLED BY DRIVER", no_driver_found: "NO DRIVER AVAILABLE",
    expired: "REQUEST EXPIRED", incident_review: "UNDER REVIEW"
  };
  return (language === "fr" ? fr[status] : en[status]) ?? status.replace(/_/g, " ").toUpperCase();
}

function eventLabel(event: string, language: Language) {
  const fr: Record<string, string> = {
    ride_requested: "Demande de course créée", driver_offer_sent: "Un chauffeur a reçu la demande",
    driver_assigned: "Un chauffeur a accepté la course", driver_offer_declined: "Un chauffeur n'a pas accepté",
    driver_offer_expired: "La proposition a expiré", no_driver_found: "Aucun chauffeur admissible trouvé"
  };
  const en: Record<string, string> = {
    ride_requested: "Ride request created", driver_offer_sent: "A driver received the request",
    driver_assigned: "A driver accepted the ride", driver_offer_declined: "A driver declined the request",
    driver_offer_expired: "The offer expired", no_driver_found: "No eligible driver found"
  };
  return (language === "fr" ? fr[event] : en[event]) ?? event.replace(/_/g, " ");
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [accountRole, setAccountRole] = useState<AccountRole | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [introCompleted, setIntroCompleted] = useState(false);
  const logoScale = useRef(new Animated.Value(1)).current;
  const [language, setLanguage] = useState<Language>("en");
  const [notifyRideUpdates, setNotifyRideUpdates] = useState(true);
  const [notifyOffers, setNotifyOffers] = useState(false);
  const [preferredVehicle, setPreferredVehicle] = useState<"car" | "tuk_tuk">("car");
  const [showSettings, setShowSettings] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [menuSection, setMenuSection] = useState<string | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [savedAddressLabel, setSavedAddressLabel] = useState("");
  const [savedAddressQuery, setSavedAddressQuery] = useState("");
  const [editingSavedAddressId, setEditingSavedAddressId] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [supportRideId, setSupportRideId] = useState("");
  const [supportIssueType, setSupportIssueType] = useState("Problème avec le chauffeur");
  const [supportDescription, setSupportDescription] = useState("");
  const [supportTickets, setSupportTickets] = useState<Array<{id:string;ride_id:string|null;category:string;description:string;status:string;created_at:string}>>([]);
  const [supportSelectedTicketId, setSupportSelectedTicketId] = useState("");
  const [supportMessages, setSupportMessages] = useState<Array<{id:string;author_role:string;message:string;created_at:string}>>([]);
  const [supportReply, setSupportReply] = useState("");
  const [supportReplyBusy, setSupportReplyBusy] = useState(false);
  const [supportHistoryLoading, setSupportHistoryLoading] = useState(false);
  const [mapIssueType, setMapIssueType] = useState<"Adresse incorrecte" | "Lieu manquant" | "Erreur de localisation">("Adresse incorrecte");
  const [mapPlaceName, setMapPlaceName] = useState("");
  const [mapAddress, setMapAddress] = useState("");
  const [mapIssueDescription, setMapIssueDescription] = useState("");
  const [mapReportBusy, setMapReportBusy] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [businessActivity, setBusinessActivity] = useState("");
  const [businessContactName, setBusinessContactName] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessCity, setBusinessCity] = useState("");
  const [businessFleetSize, setBusinessFleetSize] = useState("");
  const [businessNeeds, setBusinessNeeds] = useState("");
  const [businessRequestBusy, setBusinessRequestBusy] = useState(false);
  const [supportSending, setSupportSending] = useState(false);
  const [securityShareBusy, setSecurityShareBusy] = useState(false);
  const [securityCurrentPassword, setSecurityCurrentPassword] = useState("");
  const [securityNewPassword, setSecurityNewPassword] = useState("");
  const [securityConfirmPassword, setSecurityConfirmPassword] = useState("");
  const [securityPasswordBusy, setSecurityPasswordBusy] = useState(false);
  const [securityEmailBusy, setSecurityEmailBusy] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState<"terms" | "privacy" | null>(null);
  const [promoCode, setPromoCode] = useState("");
  const [driverApplicantName, setDriverApplicantName] = useState("");
  const [driverApplicantPhone, setDriverApplicantPhone] = useState("");
  const [driverApplicantCity, setDriverApplicantCity] = useState("");
  const [driverVehicleType, setDriverVehicleType] = useState<"car" | "tuk_tuk">("car");
  const [driverVehicleDetails, setDriverVehicleDetails] = useState("");
  const [driverLicenseStatus, setDriverLicenseStatus] = useState<"yes" | "no" | "pending">("pending");
  const [driverExperience, setDriverExperience] = useState("");
  const [driverApplicationBusy, setDriverApplicationBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+220");
  const [authMode, setAuthMode] = useState<"signup" | "login">("signup");
  const [destLat, setDestLat] = useState("");
  const [destLng, setDestLng] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [selectedDestination, setSelectedDestination] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupCoords, setPickupCoords] = useState<{latitude:number;longitude:number} | null>(null);
  const [searchingDestination, setSearchingDestination] = useState(false);
  const [category, setCategory] = useState<"car" | "tuk_tuk">("car");
  const [rides, setRides] = useState<Ride[]>([]);
  const [rideEvents, setRideEvents] = useState<RideEvent[]>([]);
  const [rideConfirmation, setRideConfirmation] = useState<RideConfirmation | null>(null);
  const [rideTracking, setRideTracking] = useState<RideTracking | null>(null);
  const [historyRides, setHistoryRides] = useState<Ride[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileAddress, setProfileAddress] = useState("");
  const [profileDateOfBirth, setProfileDateOfBirth] = useState("");
  const [profileOriginal, setProfileOriginal] = useState({ full_name: "", phone: "", address: "", date_of_birth: "" });
  const [receiptBusyRideId, setReceiptBusyRideId] = useState<string | null>(null);
  const [expandedHistoryRideId, setExpandedHistoryRideId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState("");
  const [historyStartDate, setHistoryStartDate] = useState("");
  const [historyEndDate, setHistoryEndDate] = useState("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState<"all" | "completed" | "cancelled" | "active">("all");
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [historyAddresses, setHistoryAddresses] = useState<Record<string, { pickup: string; destination: string }>>({});
  const [historyReceiptData, setHistoryReceiptData] = useState<Record<string, { events: RideEvent[]; driver: { driverName: string | null; driverPhone: string | null; vehicleCategory: string; vehicleMake: string | null; vehicleModel: string | null; registrationNumber: string | null } | null }>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const searchPulse = useRef(new Animated.Value(0.94)).current;
  const activeRide = rides.find(ride => ACTIVE_RIDE_STATUSES.includes(ride.status));
  const filteredHistoryRides = historyRides.filter(ride => {
    const query = historySearch.trim().toLowerCase();
    const matchesSearch = !query || [ride.id, ride.status, ride.vehicle_category, rideStatusLabel(ride.status, language)]
      .some(value => String(value ?? "").toLowerCase().includes(query));
    const rideDate = ride.created_at.slice(0, 10);
    const matchesStart = !historyStartDate || rideDate >= historyStartDate;
    const matchesEnd = !historyEndDate || rideDate <= historyEndDate;
    const matchesStatus = historyStatusFilter === "all" ||
      (historyStatusFilter === "completed" && ride.status === "completed") ||
      (historyStatusFilter === "cancelled" && ride.status.startsWith("cancelled")) ||
      (historyStatusFilter === "active" && ["requested", "searching", "offered", "assigned", "driver_arriving", "arrived", "in_progress"].includes(ride.status));
    return matchesSearch && matchesStart && matchesEnd && matchesStatus;
  });

  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(logoScale, { toValue: 1.07, duration: 900, useNativeDriver: true }),
      Animated.timing(logoScale, { toValue: 1, duration: 900, useNativeDriver: true })
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [logoScale]);

  useEffect(() => {
    let active = true;
    Promise.all([AsyncStorage.getItem("yougo.client.notifyRideUpdates"), AsyncStorage.getItem("yougo.client.notifyOffers"), AsyncStorage.getItem("yougo.client.preferredVehicle")])
      .then(([rideUpdates, offers, vehicle]) => {
        if (!active) return;
        if (rideUpdates !== null) setNotifyRideUpdates(rideUpdates === "true");
        if (offers !== null) setNotifyOffers(offers === "true");
        if (vehicle === "car" || vehicle === "tuk_tuk") { setPreferredVehicle(vehicle); setCategory(vehicle); }
      }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function saveLocalPreference(key: string, value: string): Promise<boolean> {
    try {
      await AsyncStorage.setItem(key, value);
      return true;
    } catch {
      Alert.alert(t(language, "Paramètres"), t(language, "Impossible d’enregistrer cette préférence."));
      return false;
    }
  }
  async function changePreferredVehicle(vehicle: "car" | "tuk_tuk") {
    if (await saveLocalPreference("yougo.client.preferredVehicle", vehicle)) {
      setPreferredVehicle(vehicle);
      setCategory(vehicle);
    }
  }
  async function changeRideNotifications(enabled: boolean) {
    if (await saveLocalPreference("yougo.client.notifyRideUpdates", String(enabled))) setNotifyRideUpdates(enabled);
  }
  async function changeOfferNotifications(enabled: boolean) {
    if (await saveLocalPreference("yougo.client.notifyOffers", String(enabled))) setNotifyOffers(enabled);
  }
  useEffect(() => {
    AsyncStorage.getItem("yougo.client.language").then(saved => {
      if (saved === "en" || saved === "fr") setLanguage(saved);
      else {
        const deviceLocale = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
        setLanguage(deviceLocale.startsWith("fr") ? "fr" : "en");
      }
    }).catch(() => setLanguage("en"));
  }, []);

  async function changeLanguage(next: Language) {
    setLanguage(next);
    try { await AsyncStorage.setItem("yougo.client.language", next); }
    catch { Alert.alert(t(next, "Paramètres"), t(next, "La langue ne peut pas être enregistrée sur cet appareil.")); }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); })
      .catch(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setAccountRole(null); setRides([]); setRideEvents([]); return; }
    let active = true;
    setAccountRole(null);
    setRoleLoading(true);
    supabase.from("profiles").select("account_role").eq("id", session.user.id).single()
      .then(({ data, error }) => {
        if (!active) return;
        const role = data?.account_role;
        setAccountRole(!error && (role === "admin" || role === "passenger" || role === "driver") ? role : null);
      })
      .catch(() => { if (active) setAccountRole(null); })
      .finally(() => { if (active) setRoleLoading(false); });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (menuSection !== "Mon profil" || !session || !(accountRole === "passenger" || accountRole === "admin")) return;
    let active = true;
    setProfileLoading(true);
    supabase.from("profiles").select("full_name,phone,address,date_of_birth").eq("id", session.user.id).single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { Alert.alert(t(language, "Profil"), error.message); return; }
        const values = { full_name: data.full_name ?? "", phone: data.phone ?? "", address: data.address ?? "", date_of_birth: data.date_of_birth ?? "" };
        setProfileOriginal(values);
        setProfileName(values.full_name);
        setProfilePhone(values.phone);
        setProfileAddress(values.address);
        setProfileDateOfBirth(values.date_of_birth);
      }).finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [menuSection, session, accountRole, language]);

  async function saveProfile() {
    if (!session || profileSaving) return;
    const full_name = profileName.trim();
    const phone = profilePhone.trim();
    const address = profileAddress.trim();
    const date_of_birth = profileDateOfBirth.trim();
    if (!full_name) { Alert.alert(t(language, "Profil"), t(language, "Saisissez un nom complet.")); return; }
    if (date_of_birth && !/^\d{4}-\d{2}-\d{2}$/.test(date_of_birth)) {
      Alert.alert(t(language, "Profil"), t(language, "Vérifiez le format de la date (AAAA-MM-JJ).")); return;
    }
    if (date_of_birth) {
      const parsed = new Date(date_of_birth + "T00:00:00Z");
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date_of_birth || parsed > new Date()) {
        Alert.alert(t(language, "Profil"), t(language, "Vérifiez le format de la date (AAAA-MM-JJ).")); return;
      }
    }
    const next = { full_name, phone, address, date_of_birth };
    if (Object.keys(next).every(key => next[key as keyof typeof next] === profileOriginal[key as keyof typeof profileOriginal])) {
      Alert.alert(t(language, "Profil"), t(language, "Aucune modification à enregistrer.")); return;
    }
    setProfileSaving(true);
    try {
      const { data, error } = await supabase.from("profiles").update(next)
        .eq("id", session.user.id).select("full_name,phone,address,date_of_birth").single();
      if (error) throw error;
      const saved = { full_name: data.full_name ?? "", phone: data.phone ?? "", address: data.address ?? "", date_of_birth: data.date_of_birth ?? "" };
      setProfileOriginal(saved);
      setProfileName(saved.full_name);
      setProfilePhone(saved.phone);
      setProfileAddress(saved.address);
      setProfileDateOfBirth(saved.date_of_birth);
      Alert.alert(t(language, "Profil"), t(language, "Profil mis à jour."));
    } catch (error) {
      Alert.alert(t(language, "Profil"), error instanceof Error ? error.message : t(language, "Impossible d’enregistrer cette préférence."));
    } finally { setProfileSaving(false); }
  }

  useEffect(() => {
    if (menuSection !== "Historique" || !session || !(accountRole === "passenger" || accountRole === "admin")) return;
    let active = true;
    setHistoryLoading(true);
    supabase.from("rides")
      .select("id,status,vehicle_category,created_at,pickup_lat,pickup_lng,destination_lat,destination_lng,fare_estimate_gmd,currency,completed_at,cancelled_at")
      .eq("passenger_user_id", session.user.id)
      .order("created_at", { ascending: false }).limit(50)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setHistoryRides([]);
          Alert.alert(t(language, "Historique de mes courses"), error.message);
        } else setHistoryRides((data ?? []) as Ride[]);
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [menuSection, session, accountRole, language, historyRefreshKey]);

  useEffect(() => {
    if (menuSection !== "Assistance" || !session || !(accountRole === "passenger" || accountRole === "admin")) return;
    let active = true;
    setHistoryLoading(true);
    supabase.from("rides")
      .select("id,status,vehicle_category,created_at,pickup_lat,pickup_lng,destination_lat,destination_lng,fare_estimate_gmd,currency,completed_at,cancelled_at")
      .eq("passenger_user_id", session.user.id)
      .order("created_at", { ascending: false }).limit(20)
      .then(({ data, error }) => {
        if (!active) return;
        if (!error) setHistoryRides((data ?? []) as Ride[]);
        else Alert.alert(t(language, "Assistance"), error.message);
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [menuSection, session, accountRole, language]);

  useEffect(() => {
    if (menuSection !== "Sécurité" || !session || !(accountRole === "passenger" || accountRole === "admin")) return;
    let active = true;
    setHistoryLoading(true);
    supabase.from("rides")
      .select("id,status,vehicle_category,created_at,pickup_lat,pickup_lng,destination_lat,destination_lng")
      .eq("passenger_user_id", session.user.id)
      .order("created_at", { ascending: false }).limit(20)
      .then(({ data, error }) => {
        if (!active) return;
        if (!error) setHistoryRides((data ?? []) as Ride[]);
        else Alert.alert(t(language, "Sécurité"), error.message);
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [menuSection, session, accountRole, language]);

  async function shareDriverApplication() {
    if (driverApplicationBusy) return;
    if (!driverApplicantName.trim() || !driverApplicantPhone.trim() || !driverApplicantCity.trim()) {
      Alert.alert(t(language, "Candidature conducteur"), t(language, "Veuillez remplir votre nom, votre téléphone et votre ville."));
      return;
    }
    setDriverApplicationBusy(true);
    try {
      const message = [
        "YOUGO — " + t(language, "Candidature pour devenir conducteur"),
        t(language, "Nom complet") + ": " + driverApplicantName.trim(),
        t(language, "Téléphone") + ": " + driverApplicantPhone.trim(),
        t(language, "Ville") + ": " + driverApplicantCity.trim(),
        t(language, "Type de véhicule") + ": " + (driverVehicleType === "car" ? t(language, "Voiture") : t(language, "Tuk Tuk")),
        t(language, "Informations sur le véhicule") + ": " + (driverVehicleDetails.trim() || t(language, "Non renseigné")),
        t(language, "Permis de conduire") + ": " + t(language, driverLicenseStatus === "yes" ? "Oui" : driverLicenseStatus === "no" ? "Non" : "En cours / à confirmer"),
        t(language, "Expérience de conduite") + ": " + (driverExperience.trim() || t(language, "Non renseignée"))
      ].join("\n");
      const result = await Share.share({ title: t(language, "Candidature conducteur YOUGO"), message });
      if (result.action === Share.sharedAction) {
        Alert.alert(t(language, "Candidature préparée"), t(language, "Votre candidature a été préparée. Vous devez choisir vous-même un destinataire et l’envoyer. Elle n’est pas encore enregistrée dans YOUGO."));
      }
    } catch (error) {
      Alert.alert(t(language, "Candidature conducteur"), error instanceof Error ? error.message : t(language, "Impossible de préparer la candidature sur cet appareil."));
    } finally {
      setDriverApplicationBusy(false);
    }
  }

  async function loadSupportTickets() {
    if (!session) return;
    setSupportHistoryLoading(true);
    try {
      const { data, error } = await supabase.from("incident_reports").select("id,ride_id,category,description,status,created_at")
        .eq("reporter_user_id", session.user.id).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      const rows = (data ?? []) as Array<{id:string;ride_id:string|null;category:string;description:string;status:string;created_at:string}>;
      setSupportTickets(rows);
      if (supportSelectedTicketId && !rows.some(item => item.id === supportSelectedTicketId)) setSupportSelectedTicketId("");
    } catch (error) {
      Alert.alert(t(language, "Assistance YOUGO"), error instanceof Error ? error.message : t(language, "Impossible de charger les signalements."));
    } finally { setSupportHistoryLoading(false); }
  }

  async function loadSupportMessages(ticketId: string, preserveDraft = false) {
    setSupportSelectedTicketId(ticketId); if (!preserveDraft) setSupportReply("");
    try {
      const { data, error } = await supabase.from("support_messages").select("id,author_role,message,created_at")
        .eq("incident_report_id", ticketId).order("created_at", { ascending: true });
      if (error) throw error;
      setSupportMessages((data ?? []) as Array<{id:string;author_role:string;message:string;created_at:string}>);
    } catch (error) {
      Alert.alert(t(language, "Assistance YOUGO"), error instanceof Error ? error.message : t(language, "Impossible de charger la conversation."));
    }
  }

  async function sendSupportReply() {
    if (!session || !supportSelectedTicketId || !supportReply.trim() || supportReplyBusy) return;
    setSupportReplyBusy(true);
    try {
      const { error } = await supabase.from("support_messages").insert({
        incident_report_id: supportSelectedTicketId, author_user_id: session.user.id,
        author_role: "customer", message: supportReply.trim()
      });
      if (error) throw error;
      setSupportReply(""); await loadSupportMessages(supportSelectedTicketId);
    } catch (error) {
      Alert.alert(t(language, "Assistance YOUGO"), error instanceof Error ? error.message : t(language, "Impossible d’envoyer votre réponse."));
    } finally { setSupportReplyBusy(false); }
  }

  async function shareSupportMessage(report: boolean) {
    if (supportSending) return;
    if (report && !supportDescription.trim()) {
      Alert.alert(t(language, "Assistance"), t(language, "Veuillez décrire le problème.")); return;
    }
    setSupportSending(true);
    try {
      if (report) {
        if (!session) throw new Error(t(language, "Connectez-vous pour envoyer un signalement."));
        const { data: ticket, error } = await supabase.from("incident_reports").insert({
          ride_id: supportRideId || null, reporter_user_id: session.user.id,
          category: supportIssueType, description: supportDescription.trim()
        }).select("id").single();
        if (error) throw error;
        if (!ticket?.id) throw new Error(t(language, "Impossible d’enregistrer le signalement."));
        const { error: messageError } = await supabase.from("support_messages").insert({
          incident_report_id: ticket.id, author_user_id: session.user.id,
          author_role: "customer", message: supportDescription.trim()
        });
        if (messageError) throw messageError;
        setSupportDescription(""); setSupportRideId("");
        await loadSupportTickets(); await loadSupportMessages(ticket.id);
        Alert.alert(t(language, "Assistance YOUGO"), t(language, "Signalement envoyé à l’équipe YOUGO."));
      } else {
        const message = t(language, "Bonjour l’équipe YOUGO, j’ai besoin d’aide concernant mon compte ou une course.");
        await Share.share({ title: t(language, "Assistance YOUGO"), message });
      }
    } catch (error) {
      Alert.alert(t(language, "Assistance YOUGO"), error instanceof Error ? error.message : t(language, "Le signalement n’a pas pu être envoyé."));
    } finally { setSupportSending(false); }
  }

  async function updateAccountPassword() {
    if (!session?.user.email || securityPasswordBusy) return;
    if (!securityCurrentPassword) {
      Alert.alert(t(language, "Protection du compte"), t(language, "Saisissez votre mot de passe actuel."));
      return;
    }
    if (securityNewPassword.length < 8) {
      Alert.alert(t(language, "Mot de passe trop court"), t(language, "Le nouveau mot de passe doit contenir au moins 8 caractères."));
      return;
    }
    if (securityNewPassword !== securityConfirmPassword) {
      Alert.alert(t(language, "Protection du compte"), t(language, "Les mots de passe ne correspondent pas."));
      return;
    }
    setSecurityPasswordBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: securityNewPassword,
        current_password: securityCurrentPassword
      });
      if (error) throw error;
      setSecurityCurrentPassword(""); setSecurityNewPassword(""); setSecurityConfirmPassword("");
      Alert.alert(t(language, "Protection du compte"), t(language, "Mot de passe mis à jour."));
    } catch (error) {
      Alert.alert(t(language, "Protection du compte"), error instanceof Error ? error.message : t(language, "Impossible de modifier le mot de passe."));
    } finally { setSecurityPasswordBusy(false); }
  }

  async function resendAccountConfirmation() {
    const accountEmail = session?.user.email;
    if (!accountEmail || securityEmailBusy || session.user.email_confirmed_at) return;
    setSecurityEmailBusy(true);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: accountEmail });
      if (error) throw error;
      Alert.alert(t(language, "Vérification de l’adresse e-mail"), t(language, "E-mail de confirmation envoyé. Vérifiez votre boîte de réception."));
    } catch (error) {
      Alert.alert(t(language, "Vérification de l’adresse e-mail"), error instanceof Error ? error.message : t(language, "Impossible d’envoyer l’e-mail de confirmation."));
    } finally { setSecurityEmailBusy(false); }
  }

  async function requestPasswordReset() {
    const accountEmail = session?.user.email;
    if (!accountEmail || securityEmailBusy) return;
    setSecurityEmailBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(accountEmail);
      if (error) throw error;
      Alert.alert(t(language, "Protection du compte"), t(language, "Lien de réinitialisation envoyé. Consultez votre e-mail."));
    } catch (error) {
      Alert.alert(t(language, "Protection du compte"), error instanceof Error ? error.message : t(language, "Impossible d’envoyer le lien de réinitialisation."));
    } finally { setSecurityEmailBusy(false); }
  }

  async function shareSecurityRide(ride: Ride) {
    if (securityShareBusy) return;
    setSecurityShareBusy(true);
    try {
      const coords = (lat?: number, lng?: number) =>
        Number.isFinite(lat) && Number.isFinite(lng) ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : t(language, "Adresse non disponible");
      const message = [
        "YOUGO — " + t(language, "Partage YOUGO"),
        t(language, "Course") + ": " + ride.id,
        t(language, "Statut") + ": " + rideStatusLabel(ride.status, language),
        t(language, "Date") + ": " + new Date(ride.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB"),
        t(language, "Point de départ (coordonnées)") + ": " + coords(ride.pickup_lat, ride.pickup_lng),
        t(language, "Destination (coordonnées)") + ": " + coords(ride.destination_lat, ride.destination_lng),
        t(language, "Le message contient la référence, le statut et les coordonnées enregistrées du trajet. Il ne s’agit pas d’un suivi GPS en direct.")
      ].join("\n");
      await Share.share({ title: t(language, "Partage YOUGO"), message });
    } catch (error) {
      Alert.alert(t(language, "Partage YOUGO"), error instanceof Error ? error.message : t(language, "Impossible de partager le trajet."));
    } finally {
      setSecurityShareBusy(false);
    }
  }

  useEffect(() => {
    if (menuSection !== "Assistance" || !session || !(accountRole === "passenger" || accountRole === "admin")) return;
    void loadSupportTickets();
  }, [menuSection, session, accountRole]);

  useEffect(() => {
    if (menuSection !== "Adresses" || !session || !(accountRole === "passenger" || accountRole === "admin")) return;
    let active = true;
    AsyncStorage.getItem(`yougo.client.addresses.${session.user.id}`)
      .then(raw => {
        if (!active) return;
        const parsed = raw ? JSON.parse(raw) : [];
        setSavedAddresses(Array.isArray(parsed) ? parsed.filter(item =>
          item && typeof item.id === "string" && typeof item.label === "string" &&
          typeof item.address === "string" && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
        ) : []);
      })
      .catch(() => { if (active) setSavedAddresses([]); });
    return () => { active = false; };
  }, [menuSection, session, accountRole]);

  async function persistSavedAddresses(next: SavedAddress[]) {
    if (!session) return;
    await AsyncStorage.setItem(`yougo.client.addresses.${session.user.id}`, JSON.stringify(next));
    setSavedAddresses(next);
  }

  async function addSavedAddress() {
    const label = savedAddressLabel.trim();
    const address = savedAddressQuery.trim();
    if (!label || !address || savingAddress || !session) return;
    setSavingAddress(true);
    try {
      const results = await Location.geocodeAsync(address);
      if (!results.length) throw new Error(t(language, "Adresse introuvable. Vérifiez le texte saisi."));
      if (savedAddresses.length >= 10) throw new Error(t(language, "Vous pouvez enregistrer jusqu’à 10 adresses."));
      const point = results[0];
      const next = [...savedAddresses, {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        label, address, latitude: point.latitude, longitude: point.longitude
      }];
      await persistSavedAddresses(next);
      setSavedAddressLabel("");
      setSavedAddressQuery("");
      Alert.alert(t(language, "Adresse enregistrée"), label);
    } catch (error) {
      Alert.alert(t(language, "Adresses"), error instanceof Error ? error.message : t(language, "Impossible d’enregistrer cette adresse."));
    } finally { setSavingAddress(false); }
  }

  function startEditingSavedAddress(item: SavedAddress) {
    setEditingSavedAddressId(item.id);
    setSavedAddressLabel(item.label);
    setSavedAddressQuery(item.address);
  }

  function cancelEditingSavedAddress() {
    setEditingSavedAddressId(null);
    setSavedAddressLabel("");
    setSavedAddressQuery("");
  }

  async function updateSavedAddress() {
    const label = savedAddressLabel.trim();
    const address = savedAddressQuery.trim();
    if (!editingSavedAddressId || !label || !address || savingAddress) return;
    setSavingAddress(true);
    try {
      const results = await Location.geocodeAsync(address);
      if (!results.length) throw new Error(t(language, "Adresse introuvable. Vérifiez le texte saisi."));
      const point = results[0];
      const next = savedAddresses.map(item => item.id === editingSavedAddressId
        ? { ...item, label, address, latitude: point.latitude, longitude: point.longitude }
        : item);
      await persistSavedAddresses(next);
      cancelEditingSavedAddress();
      Alert.alert(t(language, "Adresse modifiée"), label);
    } catch (error) {
      Alert.alert(t(language, "Adresses"), error instanceof Error ? error.message : t(language, "Impossible d’enregistrer cette adresse."));
    } finally { setSavingAddress(false); }
  }

  async function toggleSavedAddressFavorite(item: SavedAddress) {
    try {
      await persistSavedAddresses(savedAddresses.map(address => address.id === item.id
        ? { ...address, favorite: !address.favorite }
        : address));
    } catch {
      Alert.alert(t(language, "Adresses"), t(language, "Impossible d’enregistrer cette adresse."));
    }
  }

  async function deleteSavedAddress(id: string) {
    try { await persistSavedAddresses(savedAddresses.filter(item => item.id !== id)); }
    catch { Alert.alert(t(language, "Adresses"), t(language, "Impossible d’enregistrer cette adresse.")); }
  }

  function useSavedAddress(item: SavedAddress) {
    setDestQuery(item.address);
    setSelectedDestination(item.address);
    setDestLat(String(item.latitude));
    setDestLng(String(item.longitude));
    setMenuSection(null);
    setShowMenu(false);
  }

  async function toggleHistoryRide(ride: Ride) {
    if (expandedHistoryRideId === ride.id) { setExpandedHistoryRideId(null); return; }
    setExpandedHistoryRideId(ride.id);
    if (historyAddresses[ride.id] && historyReceiptData[ride.id]) return;
    try {
      const [eventResult, driverResult] = await Promise.all([
        supabase.from("ride_events").select("id,event_type,created_at").eq("ride_id", ride.id).order("created_at", { ascending: true }).limit(30),
        dispatch("get_ride_confirmation", { rideId: ride.id }).catch(() => null)
      ]);
      const confirmation = driverResult?.confirmation ?? null;
      setHistoryReceiptData(current => ({
        ...current,
        [ride.id]: {
          events: (eventResult.data ?? []) as RideEvent[],
          driver: confirmation ? {
            driverName: confirmation.driverName ?? null,
            driverPhone: confirmation.driverPhone ?? null,
            vehicleCategory: confirmation.vehicleCategory ?? ride.vehicle_category,
            vehicleMake: confirmation.vehicleMake ?? null,
            vehicleModel: confirmation.vehicleModel ?? null,
            registrationNumber: confirmation.registrationNumber ?? null
          } : null
        }
      }));
      const [pickup, destination] = await Promise.all([
        Location.reverseGeocodeAsync({ latitude: Number(ride.pickup_lat), longitude: Number(ride.pickup_lng) }),
        Location.reverseGeocodeAsync({ latitude: Number(ride.destination_lat), longitude: Number(ride.destination_lng) })
      ]);
      const formatPlace = (place: Location.LocationGeocodedAddress | undefined) =>
        place ? [place.name, place.street, place.district, place.city, place.region].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ") : "";
      setHistoryAddresses(current => ({
        ...current,
        [ride.id]: {
          pickup: formatPlace(pickup[0]) || t(language, "Adresse non disponible"),
          destination: formatPlace(destination[0]) || t(language, "Adresse non disponible")
        }
      }));
    } catch {
      setHistoryAddresses(current => ({ ...current, [ride.id]: { pickup: t(language, "Adresse non disponible"), destination: t(language, "Adresse non disponible") } }));
    }
  }

  async function openRideRoute(ride: Ride) {
    const rawValues = [ride.pickup_lat, ride.pickup_lng, ride.destination_lat, ride.destination_lng];
    const values = rawValues.map(Number);
    if (!rawValues.every(value => value !== null && value !== undefined && value !== "") || !values.every(Number.isFinite)) {
      Alert.alert(t(language, "Trajet"), t(language, "Coordonnées du trajet indisponibles."));
      return;
    }
    const [pickupLat, pickupLng, destinationLat, destinationLng] = values;
    const url = "https://www.google.com/maps/dir/?api=1&origin=" + pickupLat + "," + pickupLng +
      "&destination=" + destinationLat + "," + destinationLng + "&travelmode=driving";
    try { await Linking.openURL(url); }
    catch { Alert.alert(t(language, "Trajet"), t(language, "Impossible d’ouvrir l’application demandée.")); }
  }

  async function callRideDriver(ride: Ride) {
    const phone = historyReceiptData[ride.id]?.driver?.driverPhone;
    if (!phone) {
      Alert.alert(t(language, "Informations du chauffeur"), t(language, "Numéro du chauffeur indisponible."));
      return;
    }
    try { await Linking.openURL("tel:" + phone.replace(/[^0-9+]/g, "")); }
    catch { Alert.alert(t(language, "Informations du chauffeur"), t(language, "Impossible d’ouvrir l’application demandée.")); }
  }

  async function shareRideReceiptPdf(ride: Ride) {
    if (receiptBusyRideId) return;
    setReceiptBusyRideId(ride.id);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(t(language, "Reçu de course"), t(language, "Le partage de fichiers n’est pas disponible sur cet appareil."));
        return;
      }
      let addresses = historyAddresses[ride.id];
      if (!addresses) {
        const [pickup, destination] = await Promise.all([
          Location.reverseGeocodeAsync({ latitude: Number(ride.pickup_lat), longitude: Number(ride.pickup_lng) }),
          Location.reverseGeocodeAsync({ latitude: Number(ride.destination_lat), longitude: Number(ride.destination_lng) })
        ]);
        const formatPlace = (place: Location.LocationGeocodedAddress | undefined) =>
          place ? [place.name, place.street, place.district, place.city, place.region].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ") : "";
        addresses = {
          pickup: formatPlace(pickup[0]) || t(language, "Adresse non disponible"),
          destination: formatPlace(destination[0]) || t(language, "Adresse non disponible")
        };
        setHistoryAddresses(current => ({ ...current, [ride.id]: addresses! }));
      }
      const receiptData = historyReceiptData[ride.id];
      const driver = receiptData?.driver;
      const events = receiptData?.events ?? [];
      const locale = language === "fr" ? "fr-FR" : "en-GB";
      const fareText = ride.fare_estimate_gmd == null ? "—" : `${Number(ride.fare_estimate_gmd).toLocaleString(locale)} ${ride.currency ?? "GMD"}`;
      const vehicleText = [driver?.vehicleMake, driver?.vehicleModel].filter(Boolean).join(" ") ||
        (ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : t(language, "Voiture"));
      const eventRows = events.map(event =>
        `<tr><td>${escapeHtml(eventLabel(event.event_type, language))}</td><td>${escapeHtml(new Date(event.created_at).toLocaleString(locale))}</td></tr>`
      ).join("");
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
        body{font-family:Arial,sans-serif;color:#172033;padding:28px;font-size:12px}
        .brand{font-size:25px;font-weight:800;letter-spacing:2px;color:#b87512}
        .muted{color:#667085}.panel{background:#f7f8fa;padding:14px;border-radius:10px;margin:12px 0}
        h1{font-size:20px;margin:8px 0 18px}h2{font-size:14px;margin:18px 0 10px}
        .row{margin:9px 0}.label{font-size:10px;text-transform:uppercase;color:#667085;margin-bottom:3px}
        .value{font-size:13px;font-weight:600}table{width:100%;border-collapse:collapse;margin-top:8px}
        td{padding:7px 4px;border-bottom:1px solid #eaecf0;font-size:10px;vertical-align:top}
        .fare{font-size:22px;font-weight:800;color:#9a5b08}.foot{margin-top:24px;font-size:10px;color:#667085}
        </style></head><body>
        <div class="brand">YOUGO</div><div class="muted">Goo Fast Gambia</div>
        <h1>${escapeHtml(t(language, "Reçu de course"))}</h1>
        <div class="panel">
          <div class="row"><div class="label">${escapeHtml(t(language, "Référence : "))}</div><div class="value">${escapeHtml(ride.id)}</div></div>
          <div class="row"><div class="label">${escapeHtml(t(language, "Date de la course"))}</div><div class="value">${escapeHtml(new Date(ride.created_at).toLocaleString(locale))}</div></div>
          <div class="row"><div class="label">${escapeHtml(t(language, "Heure de fin"))}</div><div class="value">${escapeHtml(ride.completed_at ? new Date(ride.completed_at).toLocaleString(locale) : "—")}</div></div>
          <div class="row"><div class="label">${escapeHtml(t(language, "Statut"))}</div><div class="value">${escapeHtml(rideStatusLabel(ride.status, language))}</div></div>
        </div>
        <h2>${escapeHtml(t(language, "Trajet"))}</h2>
        <div class="row"><div class="label">${escapeHtml(t(language, "Point de prise en charge"))}</div><div class="value">${escapeHtml(addresses.pickup)}</div></div>
        <div class="row"><div class="label">${escapeHtml(t(language, "Destination"))}</div><div class="value">${escapeHtml(addresses.destination)}</div></div>
        <h2>${escapeHtml(t(language, "Informations du chauffeur"))}</h2>
        <div class="row"><div class="value">${escapeHtml(driver?.driverName ?? t(language, "Chauffeur non renseigné"))}</div></div>
        ${driver?.driverPhone ? `<div class="row">${escapeHtml(driver.driverPhone)}</div>` : ""}
        <div class="row">${escapeHtml(vehicleText)}</div>
        ${driver?.registrationNumber ? `<div class="row">${escapeHtml(t(language, "Immatriculation"))}: ${escapeHtml(driver.registrationNumber)}</div>` : ""}
        <div class="panel"><div class="label">${escapeHtml(t(language, "Tarif estimé"))}</div><div class="fare">${escapeHtml(fareText)}</div></div>
        <div class="muted">${escapeHtml(t(language, "Estimation uniquement — ce reçu ne constitue pas une preuve de paiement."))}</div>
        <h2>${escapeHtml(t(language, "Événements de la course"))}</h2>
        <table>${eventRows || `<tr><td>${escapeHtml(t(language, "Aucun événement enregistré."))}</td></tr>`}</table>
        <div class="foot">YOUGO · Goo Fast Gambia</div></body></html>`;
      const file = await Print.printToFileAsync({ html, width: 612, height: 792 });
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        dialogTitle: `${t(language, "Reçu de course")} YOUGO ${ride.id.slice(0, 8)}`,
        UTI: "com.adobe.pdf"
      });
    } catch (error) {
      Alert.alert(t(language, "Reçu de course"), error instanceof Error ? error.message : t(language, "Impossible de créer le reçu PDF. Réessayez."));
    } finally {
      setReceiptBusyRideId(null);
    }
  }

  useEffect(() => {
    if (!session || !(accountRole === "passenger" || accountRole === "admin")) { setRides([]); setRideEvents([]); return; }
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
        if (currentRide && ["assigned", "driver_arriving", "arrived", "in_progress", "completed"].includes(currentRide.status)) {
          try {
            const detail = await dispatch("get_ride_confirmation", { rideId: currentRide.id });
            if (active) setRideConfirmation(detail.confirmation ?? null);
          } catch { if (active) setRideConfirmation(null); }
        } else if (active) { setRideConfirmation(null); setRideTracking(null); }
        if (currentRide && ["assigned", "driver_arriving"].includes(currentRide.status)) {
          try {
            const tracking = await dispatch("get_ride_tracking", { rideId: currentRide.id });
            if (active) setRideTracking(tracking.location ?? null);
          } catch { if (active) setRideTracking(null); }
        } else if (active) setRideTracking(null);
        if (currentRide) {
          const { data: events } = await supabase.from("ride_events")
            .select("id,event_type,created_at").eq("ride_id", currentRide.id)
            .order("created_at", { ascending: false }).limit(8);
          if (active && events) setRideEvents(events as RideEvent[]);
        } else if (active) setRideEvents([]);
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 6000);
    return () => { active = false; clearInterval(timer); };
  }, [session, accountRole]);

  useEffect(() => {
    if (!activeRide || !["searching", "offered"].includes(activeRide.status)) {
      searchPulse.stopAnimation();
      searchPulse.setValue(0.94);
      return;
    }
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(searchPulse, { toValue: 1.06, duration: 850, useNativeDriver: true }),
      Animated.timing(searchPulse, { toValue: 0.94, duration: 850, useNativeDriver: true })
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [activeRide?.status, searchPulse]);

  async function submitAuth() {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert(t(language, "Adresse e-mail invalide"), t(language, "Saisissez une adresse e-mail valide."));
      return;
    }
    if (password.length < 8) {
      Alert.alert(t(language, "Mot de passe trop court"), t(language, "Utilisez au moins 8 caractères."));
      return;
    }
    setBusy(true);
    try {
      if (authMode === "signup") {
        if (!fullName.trim()) throw new Error(t(language, "Saisissez votre nom complet."));
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail, password,
          options: { data: { full_name: fullName.trim(), phone: phone.trim() || null, phone_verified: false } }
        });
        if (error) throw error;
        if (data.session) setMessage(t(language, "Compte YOUGO créé. Bienvenue !"));
        else {
          setMessage(t(language, "Compte créé. Consultez votre e-mail pour confirmer l'adresse, puis connectez-vous."));
          setAuthMode("login");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        setMessage(t(language, "Connexion réussie. Bienvenue sur YOUGO !"));
      }
    } catch (e) {
      Alert.alert(authMode === "signup" ? t(language, "Création du compte impossible") : t(language, "Connexion impossible"),
        e instanceof Error ? e.message : t(language, "Vérifiez vos informations et réessayez."));
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!session || !(accountRole === "passenger" || accountRole === "admin")) return;
    let active = true;
    (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted") return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!active) return;
        setPickupCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        const places = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        if (!active) return;
        const place = places[0];
        setPickupAddress(place ? [place.name, place.street, place.city || place.subregion].filter(Boolean).join(", ") : t(language, "Position actuelle"));
      } catch { if (active) setPickupAddress(t(language, "Position actuelle introuvable.")); }
    })();
    return () => { active = false; };
  }, [session, accountRole]);

  async function searchDestination() {
    const query = destQuery.trim();
    if (!query) { Alert.alert(t(language, "Destination invalide"), t(language, "Saisissez un quartier, une rue ou un établissement.")); return; }
    setSearchingDestination(true);
    try {
      const results = await Location.geocodeAsync(query);
      if (!results.length) throw new Error(t(language, "Aucun résultat pour cette adresse. Essayez un nom de quartier ou de lieu plus précis."));
      const match = results[0];
      setDestLat(String(match.latitude));
      setDestLng(String(match.longitude));
      setSelectedDestination(query);
    } catch (e) {
      Alert.alert(t(language, "Destination invalide"), e instanceof Error ? e.message : t(language, "La recherche de destination a échoué."));
    } finally { setSearchingDestination(false); }
  }

  async function openGoogleMaps() {
    if (!destLat || !destLng) { Alert.alert(t(language, "Destination invalide"), t(language, "Choisissez une destination avant de commander.")); return; }
    const url = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(destLat + "," + destLng);
    try { await Linking.openURL(url); } catch { Alert.alert("Google Maps", t(language, "La carte ne peut pas être ouverte sur cet appareil.")); }
  }

  async function requestRide() {
    if (rides.some(ride => ACTIVE_RIDE_STATUSES.includes(ride.status))) {
      Alert.alert(t(language, "Course déjà en cours"), t(language, "Attendez la fin ou la clôture de votre course actuelle avant d’en commander une autre."));
      return;
    }
    const lat = Number(destLat), lng = Number(destLng);
    if (!selectedDestination || !destLat.trim() || !destLng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      Alert.alert(t(language, "Destination invalide"), t(language, "Choisissez une destination avant de commander."));
      return;
    }
    setBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error(t(language, "Autorisez la localisation pour définir votre point de départ."));
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setPickupCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      const result = await dispatch("request_ride", {
        vehicleCategory: category,
        pickup: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
        destination: { latitude: lat, longitude: lng }
      });
      setMessage(result.dispatch?.reason
        ? t(language, "Demande enregistrée, mais aucun chauffeur admissible n’est disponible pour le moment.")
        : t(language, "Demande envoyée. Recherche d’un chauffeur en cours."));
    } catch (e) {
      Alert.alert(t(language, "Demande impossible"), e instanceof Error ? e.message : t(language, "Une erreur est survenue."));
    } finally { setBusy(false); }
  }

  if (!ready) return <SafeAreaView style={styles.screen}><ActivityIndicator size="large" color="#F5A623" /></SafeAreaView>;

  if (!introCompleted) {
    return (
      <SafeAreaView style={styles.introScreen}>
        <StatusBar barStyle="dark-content" />
        <Text style={styles.introTagline}>Goo Fast Gambia</Text>
        <View style={styles.introCenter}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ouvrir YOUGO Client" onPress={() => setIntroCompleted(true)} activeOpacity={0.85}>
            <Animated.View style={[styles.introLogo, { transform: [{ scale: logoScale }] }]}>
              <Text style={styles.introLogoText}>YOUGO</Text>
            </Animated.View>
          </TouchableOpacity>
          <Text style={styles.introHint}>Touchez le logo pour commencer</Text>
        </View>
        <Text style={styles.introFooter}>Votre trajet commence ici</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>YOUGO</Text>
        <Text style={styles.tagline}>Goo Fast Gambia</Text>
        <Text style={styles.heading}>{t(language, "Votre trajet commence ici")}</Text>
        {session && !roleLoading && (accountRole === "passenger" || accountRole === "admin") ? (
          <TouchableOpacity style={styles.settingsLink} accessibilityRole="button" accessibilityLabel={t(language, "Ouvrir le menu")} onPress={() => { setShowMenu(true); setShowSettings(false); setMenuSection(null); }}>
            <Text style={styles.settingsLinkText}>☰ {t(language, "Menu")}</Text>
          </TouchableOpacity>
        ) : null}

        {session && (accountRole === "passenger" || accountRole === "admin") && showMenu ? (
          <View style={styles.panel}>
            <View style={styles.menuHeader}>
              <Text style={styles.section}>{menuSection ? t(language, menuSection) : t(language, "Menu client")}</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.menuCloseButton} onPress={() => menuSection ? setMenuSection(null) : setShowMenu(false)}><Text style={styles.menuCloseText}>{menuSection ? "‹  " + t(language, "Retour au menu") : t(language, "Fermer") + "  ×"}</Text></TouchableOpacity>
            </View>
            {menuSection ? (
              <View>
                {menuSection === "Informations" ? (
                  <View>
                    <Text style={styles.label}>{t(language, "À propos de YOUGO")}</Text>
                    <View style={styles.historyDetails}>
                      <Text style={styles.receiptTitle}>YOUGO</Text>
                      <Text style={styles.hint}>Goo Fast Gambia</Text>
                      <Text style={styles.hint}>{t(language, "YOUGO Client vous permet de demander une course en voiture ou en Tuk Tuk, de suivre son évolution et de consulter vos courses précédentes.")}</Text>
                      <Text style={styles.label}>{t(language, "Version de l’application")}</Text>
                      <Text style={styles.rideStatus}>1.0.0</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Conditions d’utilisation")}</Text>
                    <TouchableOpacity accessibilityRole="button" style={styles.historyRide} onPress={() => setInfoExpanded(infoExpanded === "terms" ? null : "terms")}>
                      <Text style={styles.rideStatus}>{t(language, "Résumé des conditions")} {infoExpanded === "terms" ? "−" : "+"}</Text>
                      {infoExpanded === "terms" ? (
                        <View>
                          {[
                            "YOUGO met en relation les clients et les chauffeurs disponibles.",
                            "Les informations de prise en charge et de destination doivent être exactes.",
                            "Le chauffeur, la disponibilité du service et le tarif doivent être confirmés avant le départ.",
                            "Les paiements électroniques ne sont pas activés dans cette version. Confirmez le paiement directement avec le chauffeur.",
                            "Utilisez le service avec respect et ne communiquez jamais votre mot de passe."
                          ].map(line => <Text key={line} style={styles.hint}>• {t(language, line)}</Text>)}
                        </View>
                      ) : null}
                    </TouchableOpacity>
                    <Text style={styles.label}>{t(language, "Politique de confidentialité")}</Text>
                    <TouchableOpacity accessibilityRole="button" style={styles.historyRide} onPress={() => setInfoExpanded(infoExpanded === "privacy" ? null : "privacy")}>
                      <Text style={styles.rideStatus}>{t(language, "Résumé de la confidentialité")} {infoExpanded === "privacy" ? "−" : "+"}</Text>
                      {infoExpanded === "privacy" ? (
                        <View>
                          {[
                            "YOUGO Client utilise les informations nécessaires à la création du compte et à la gestion des courses.",
                            "Ces informations peuvent inclure votre nom, votre adresse e-mail, votre numéro de téléphone facultatif, votre position, les lieux de départ et d’arrivée et l’historique des courses.",
                            "Les données du compte et des courses sont traitées par les services YOUGO nécessaires au fonctionnement de l’application.",
                            "Les adresses favorites sont enregistrées localement sur cet appareil.",
                            "Lorsque vous partagez un trajet ou contactez l’assistance, vous choisissez vous-même l’application destinataire et les informations envoyées.",
                            "Ne partagez pas votre mot de passe. N’accordez l’accès à votre position que lorsque cela est nécessaire pour votre course."
                          ].map(line => <Text key={line} style={styles.hint}>• {t(language, line)}</Text>)}
                        </View>
                      ) : null}
                    </TouchableOpacity>
                    <Text style={[styles.hint, { marginTop: 12 }]}>{t(language, "Document d’information provisoire")}</Text>
                    <Text style={styles.hint}>{t(language, "Ces textes sont un résumé informatif dans l’application, pas encore les conditions juridiques complètes. Les coordonnées officielles de YOUGO, les règles détaillées de conservation des données et les modalités d’exercice des droits doivent être validées avant publication définitive.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Réductions" ? (
                  <View>
                    <View style={styles.promoStatus}>
                      <Text style={styles.promoStatusTitle}>{t(language, "Fonction non activée")}</Text>
                      <Text style={styles.hint}>{t(language, "Les codes promotionnels pourront être vérifiés ici lorsque YOUGO aura configuré les offres et leurs conditions.")}</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Codes promotionnels")}</Text>
                    <View style={styles.historyDetails}>
                      <Text style={styles.hint}>{t(language, "Saisissez un code promotionnel")}</Text>
                      <TextInput
                        style={styles.input}
                        value={promoCode}
                        onChangeText={setPromoCode}
                        placeholder={t(language, "Saisissez un code promotionnel")}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        maxLength={32}
                        editable={true}
                        accessibilityLabel={t(language, "Saisissez un code promotionnel")}
                      />
                      <Action label={t(language, "Vérifier le code")} onPress={() => {}} disabled />
                      <Text style={styles.hint}>{t(language, "Aucun code promotionnel n’est actuellement configuré.")}</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Offres disponibles")}</Text>
                    <View style={styles.historyDetails}>
                      <Text style={styles.hint}>{t(language, "Aucune offre active pour le moment.")}</Text>
                    </View>
                    <Text style={styles.hint}>{t(language, "La vérification et le calcul de toute remise doivent être effectués par le service YOUGO. Cette fonction n’est pas encore activée.")}</Text>
                    <Text style={styles.hint}>{t(language, "Une réduction ne sera jamais déduite du tarif sans confirmation officielle.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Améliorer les cartes" ? (
                  <View>
                    <Text style={styles.label}>{t(language, "Aidez-nous à améliorer les lieux et les adresses affichés dans YOUGO.")}</Text>
                    <Text style={styles.label}>{t(language, "Type de signalement")}</Text>
                    {(["Adresse incorrecte", "Lieu manquant", "Erreur de localisation"] as const).map(issue => (
                      <Action key={issue} label={(mapIssueType === issue ? "✓ " : "") + t(language, issue)} onPress={() => setMapIssueType(issue)} secondary={mapIssueType !== issue} />
                    ))}
                    <Text style={styles.label}>{t(language, "Nom du lieu ou de l’établissement")}</Text>
                    <TextInput style={styles.input} value={mapPlaceName} onChangeText={setMapPlaceName} placeholder={t(language, "Nom du lieu ou de l’établissement")} editable={!mapReportBusy} />
                    <Text style={styles.label}>{t(language, "Adresse ou quartier concerné")}</Text>
                    <TextInput style={styles.input} value={mapAddress} onChangeText={setMapAddress} placeholder={t(language, "Adresse ou quartier concerné")} editable={!mapReportBusy} />
                    <Text style={styles.label}>{t(language, "Décrivez le problème (facultatif)")}</Text>
                    <TextInput style={[styles.input, { minHeight: 84, textAlignVertical: "top" }]} value={mapIssueDescription} onChangeText={setMapIssueDescription} multiline numberOfLines={4} editable={!mapReportBusy} />
                    <Action label={mapReportBusy ? "…" : t(language, "Préparer le signalement")} disabled={mapReportBusy} onPress={async () => {
                      if (!mapPlaceName.trim() && !mapAddress.trim()) {
                        Alert.alert(t(language, "Améliorer les cartes"), t(language, "Saisissez au moins une adresse, un quartier ou un nom de lieu."));
                        return;
                      }
                      setMapReportBusy(true);
                      try {
                        const message = [
                          "YOUGO — " + t(language, "Améliorer les cartes"),
                          t(language, "Type de signalement") + ": " + t(language, mapIssueType),
                          t(language, "Nom du lieu ou de l’établissement") + ": " + (mapPlaceName.trim() || "—"),
                          t(language, "Adresse ou quartier concerné") + ": " + (mapAddress.trim() || "—"),
                          t(language, "Description") + ": " + (mapIssueDescription.trim() || "—"),
                          t(language, "Les signalements servent à améliorer les cartes. Ils ne modifient pas immédiatement une adresse et ne garantissent pas sa correction.")
                        ].join("\n");
                        await Share.share({ message });
                        Alert.alert(t(language, "Signalement préparé"), t(language, "Le message est prêt à être partagé. Choisissez vous-même un destinataire et envoyez-le. Il n’est pas transmis automatiquement à YOUGO."));
                      } catch {
                        Alert.alert(t(language, "Améliorer les cartes"), t(language, "Impossible de préparer le signalement."));
                      } finally {
                        setMapReportBusy(false);
                      }
                    }} />
                    <Text style={styles.hint}>{t(language, "Les signalements servent à améliorer les cartes. Ils ne modifient pas immédiatement une adresse et ne garantissent pas sa correction.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Devenir conducteur" ? (
                  <View>
                    <Text style={styles.label}>{t(language, "Rejoindre les conducteurs YOUGO")}</Text>
                    <Text style={styles.hint}>{t(language, "Présentez votre profil et les informations de votre véhicule pour manifester votre intérêt à rejoindre le réseau YOUGO.")}</Text>
                    <View style={styles.historyDetails}>
                      <Text style={styles.rideStatus}>{t(language, "Conditions indicatives à vérifier")}</Text>
                      {[
                        "Être majeur et autorisé à exercer une activité de transport dans votre zone.",
                        "Disposer d’un permis de conduire valide et adapté au véhicule utilisé.",
                        "Présenter une pièce d’identité et les documents du véhicule en cours de validité.",
                        "Utiliser un véhicule en bon état et conforme aux exigences applicables.",
                        "Posséder un téléphone compatible et pouvoir suivre les consignes de sécurité YOUGO."
                      ].map(line => <Text key={line} style={styles.hint}>• {t(language, line)}</Text>)}
                      <Text style={styles.hint}>{t(language, "Cette liste est indicative. Les critères officiels et les documents exigés seront confirmés par YOUGO avant toute inscription.")}</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Formulaire de candidature")}</Text>
                    <TextInput style={styles.input} placeholder={t(language, "Nom complet")} value={driverApplicantName} onChangeText={setDriverApplicantName} editable={!driverApplicationBusy} autoCapitalize="words" />
                    <TextInput style={styles.input} placeholder={t(language, "Téléphone")} value={driverApplicantPhone} onChangeText={setDriverApplicantPhone} editable={!driverApplicationBusy} keyboardType="phone-pad" />
                    <TextInput style={styles.input} placeholder={t(language, "Ville")} value={driverApplicantCity} onChangeText={setDriverApplicantCity} editable={!driverApplicationBusy} />
                    <Text style={styles.label}>{t(language, "Type de véhicule")}</Text>
                    <View style={styles.row}>
                      <Action label={driverVehicleType === "car" ? "✓ " + t(language, "Voiture") : t(language, "Voiture")} onPress={() => setDriverVehicleType("car")} secondary={driverVehicleType !== "car"} disabled={driverApplicationBusy} />
                      <Action label={driverVehicleType === "tuk_tuk" ? "✓ Tuk Tuk" : "Tuk Tuk"} onPress={() => setDriverVehicleType("tuk_tuk")} secondary={driverVehicleType !== "tuk_tuk"} disabled={driverApplicationBusy} />
                    </View>
                    <TextInput style={styles.input} placeholder={t(language, "Marque, modèle et immatriculation (facultatif)")} value={driverVehicleDetails} onChangeText={setDriverVehicleDetails} editable={!driverApplicationBusy} />
                    <Text style={styles.label}>{t(language, "Avez-vous un permis de conduire valide ?")}</Text>
                    {([
                      ["yes", "Oui"],
                      ["no", "Non"],
                      ["pending", "En cours / à confirmer"]
                    ] as const).map(([value, label]) => (
                      <TouchableOpacity key={value} onPress={() => setDriverLicenseStatus(value)} style={[styles.historyRide, { paddingVertical: 10 }, driverLicenseStatus === value && { borderColor: "#F5A623", borderWidth: 2 }]}>
                        <Text style={styles.rideStatus}>{driverLicenseStatus === value ? "✓ " : ""}{t(language, label)}</Text>
                      </TouchableOpacity>
                    ))}
                    <TextInput style={[styles.input, { minHeight: 84, textAlignVertical: "top" }]} multiline maxLength={800} placeholder={t(language, "Décrivez brièvement votre expérience de conduite (facultatif)")} value={driverExperience} onChangeText={setDriverExperience} editable={!driverApplicationBusy} />
                    <Action label={driverApplicationBusy ? t(language, "Préparation de la candidature…") : t(language, "Préparer ma candidature")} onPress={shareDriverApplication} disabled={driverApplicationBusy || !driverApplicantName.trim() || !driverApplicantPhone.trim() || !driverApplicantCity.trim()} />
                    <Text style={styles.hint}>{t(language, "Le bouton prépare un message à partager. Choisissez vous-même le destinataire et envoyez-le : aucune candidature n’est transmise automatiquement à YOUGO.")}</Text>
                    <Text style={styles.hint}>{t(language, "L’envoi d’une candidature ne vaut pas inscription ni approbation. Chaque dossier devra être vérifié par l’équipe YOUGO avant toute activation de compte conducteur.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Modes de paiement" ? (
                  <View>
                    <Text style={styles.label}>{t(language, "Paiement en espèces")}</Text>
                    <View style={styles.historyDetails}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={styles.rideStatus}>💵 {t(language, "Paiement en espèces")}</Text>
                        <Text style={{ color: "#027A48", fontWeight: "800", fontSize: 12 }}>✓ {t(language, "Disponible")}</Text>
                      </View>
                      <Text style={styles.hint}>{t(language, "Le paiement en espèces est le mode actuellement prévu pour régler votre course.")}</Text>
                      <Text style={styles.hint}>{t(language, "Confirmez le montant et les modalités directement avec votre chauffeur avant le départ.")}</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Paiements électroniques")}</Text>
                    <View style={styles.historyDetails}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={styles.rideStatus}>💳 {t(language, "Paiements électroniques")}</Text>
                        <Text style={{ color: "#B54708", fontWeight: "800", fontSize: 12 }}>{t(language, "Non activés")}</Text>
                      </View>
                      <View style={styles.historyRide}>
                        <Text style={styles.rideStatus}>{t(language, "Carte bancaire")}</Text>
                        <Text style={styles.hint}>{t(language, "Non activés")}</Text>
                      </View>
                      <View style={styles.historyRide}>
                        <Text style={styles.rideStatus}>{t(language, "Portefeuille mobile")}</Text>
                        <Text style={styles.hint}>{t(language, "Non activés")}</Text>
                      </View>
                      <Text style={styles.hint}>{t(language, "Les paiements par carte bancaire et portefeuille mobile ne sont pas encore disponibles dans YOUGO.")}</Text>
                    </View>
                    <Text style={styles.hint}>{t(language, "Aucun paiement n’est débité ou enregistré dans l’application pour le moment.")}</Text>
                    <Text style={styles.hint}>{t(language, "Le choix du mode de paiement dans l’application sera disponible après la configuration du service de paiement.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Compte entreprise" ? (
                  <View>
                    <Text style={styles.label}>{t(language, "Présentez votre entreprise pour demander un compte professionnel YOUGO.")}</Text>
                    <Text style={styles.label}>{t(language, "Informations sur l’entreprise")}</Text>
                    <TextInput style={styles.input} value={businessName} onChangeText={setBusinessName} placeholder={t(language, "Nom de l’entreprise")} editable={!businessRequestBusy} />
                    <TextInput style={styles.input} value={businessActivity} onChangeText={setBusinessActivity} placeholder={t(language, "Secteur d’activité")} editable={!businessRequestBusy} />
                    <TextInput style={styles.input} value={businessContactName} onChangeText={setBusinessContactName} placeholder={t(language, "Nom du responsable")} editable={!businessRequestBusy} />
                    <TextInput style={styles.input} value={businessEmail} onChangeText={setBusinessEmail} placeholder={t(language, "E-mail professionnel (facultatif)")} keyboardType="email-address" autoCapitalize="none" editable={!businessRequestBusy} />
                    <TextInput style={styles.input} value={businessPhone} onChangeText={setBusinessPhone} placeholder={t(language, "Téléphone de contact")} keyboardType="phone-pad" editable={!businessRequestBusy} />
                    <TextInput style={styles.input} value={businessCity} onChangeText={setBusinessCity} placeholder={t(language, "Ville / zone d’activité")} editable={!businessRequestBusy} />
                    <TextInput style={styles.input} value={businessFleetSize} onChangeText={setBusinessFleetSize} placeholder={t(language, "Nombre de véhicules (facultatif)")} keyboardType="number-pad" editable={!businessRequestBusy} />
                    <TextInput style={[styles.input, { minHeight: 84, textAlignVertical: "top" }]} value={businessNeeds} onChangeText={setBusinessNeeds} placeholder={t(language, "Décrivez vos besoins : déplacements du personnel, courses régulières, transport de clients…")} multiline numberOfLines={4} editable={!businessRequestBusy} />
                    <Action label={businessRequestBusy ? "…" : t(language, "Préparer la demande professionnelle")} disabled={businessRequestBusy} onPress={async () => {
                      if (!businessName.trim() || !businessContactName.trim() || !businessPhone.trim() || !businessCity.trim()) {
                        Alert.alert(t(language, "Compte entreprise"), t(language, "Veuillez renseigner le nom de l’entreprise, le responsable, le téléphone et la ville."));
                        return;
                      }
                      setBusinessRequestBusy(true);
                      try {
                        const message = [
                          "YOUGO — " + t(language, "Demande de compte entreprise"),
                          t(language, "Nom de l’entreprise") + ": " + businessName.trim(),
                          t(language, "Secteur d’activité") + ": " + (businessActivity.trim() || "—"),
                          t(language, "Nom du responsable") + ": " + businessContactName.trim(),
                          t(language, "E-mail professionnel (facultatif)") + ": " + (businessEmail.trim() || "—"),
                          t(language, "Téléphone de contact") + ": " + businessPhone.trim(),
                          t(language, "Ville / zone d’activité") + ": " + businessCity.trim(),
                          t(language, "Nombre de véhicules (facultatif)") + ": " + (businessFleetSize.trim() || "—"),
                          t(language, "Besoins de l’entreprise (facultatif)") + ": " + (businessNeeds.trim() || "—"),
                          t(language, "Une demande ne crée pas automatiquement un compte entreprise. L’ouverture, les conditions commerciales et toute facturation nécessitent une validation et un accord séparés de YOUGO.")
                        ].join("\n");
                        await Share.share({ message });
                        Alert.alert(t(language, "Demande préparée"), t(language, "Votre demande est prête à être partagée. Choisissez vous-même un destinataire et envoyez-la. Elle n’est pas encore transmise ni enregistrée par YOUGO."));
                      } catch {
                        Alert.alert(t(language, "Compte entreprise"), t(language, "Impossible de préparer la demande."));
                      } finally {
                        setBusinessRequestBusy(false);
                      }
                    }} />
                    <Text style={styles.hint}>{t(language, "Une demande ne crée pas automatiquement un compte entreprise. L’ouverture, les conditions commerciales et toute facturation nécessitent une validation et un accord séparés de YOUGO.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Sécurité" ? (
                  <View>
                    <Text style={styles.label}>{t(language, "Informations de sécurité")}</Text>
                    <View style={styles.historyDetails}>
                      <Text style={styles.rideStatus}>🔒 {t(language, "Protection du compte")}</Text>
                      <Text style={styles.hint}>{t(language, "Utilisez un mot de passe unique et ne le partagez jamais. YOUGO ne vous demandera jamais votre mot de passe par message.")}</Text>
                      <Text style={styles.label}>{t(language, "Adresse e-mail")}</Text>
                      <Text style={styles.hint}>{session?.user.email || t(language, "Non connecté")}</Text>
                      <Text style={styles.hint}>{session?.user.email_confirmed_at ? "✓ " + t(language, "Adresse e-mail confirmée") : "• " + t(language, "Adresse e-mail non confirmée")}</Text>
                      {!session?.user.email_confirmed_at ? <Action label={securityEmailBusy ? "…" : t(language, "Renvoyer l’e-mail de confirmation")} onPress={resendAccountConfirmation} disabled={securityEmailBusy} secondary /> : null}
                      <Text style={styles.hint}>{t(language, "Gardez votre téléphone verrouillé et déconnectez-vous si vous utilisez un appareil partagé.")}</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Changer mon mot de passe")}</Text>
                    <Text style={styles.hint}>{t(language, "Pour modifier votre mot de passe, confirmez d’abord l’ancien.")}</Text>
                    <TextInput style={styles.input} value={securityCurrentPassword} onChangeText={setSecurityCurrentPassword} placeholder={t(language, "Mot de passe actuel")} secureTextEntry autoCapitalize="none" editable={!securityPasswordBusy} />
                    <TextInput style={styles.input} value={securityNewPassword} onChangeText={setSecurityNewPassword} placeholder={t(language, "Nouveau mot de passe")} secureTextEntry autoCapitalize="none" editable={!securityPasswordBusy} />
                    <TextInput style={styles.input} value={securityConfirmPassword} onChangeText={setSecurityConfirmPassword} placeholder={t(language, "Confirmer le nouveau mot de passe")} secureTextEntry autoCapitalize="none" editable={!securityPasswordBusy} />
                    <Action label={securityPasswordBusy ? "…" : t(language, "Mettre à jour le mot de passe")} onPress={updateAccountPassword} disabled={securityPasswordBusy || !securityCurrentPassword || !securityNewPassword || !securityConfirmPassword} />
                    <Action label={securityEmailBusy ? "…" : t(language, "Mot de passe oublié ?")} onPress={requestPasswordReset} disabled={securityEmailBusy || !session?.user.email} secondary />
                      <Text style={styles.hint}>{t(language, "Gardez votre téléphone verrouillé et déconnectez-vous si vous utilisez un appareil partagé.")}</Text>
                    </View>
                    <Text style={styles.label}>{t(language, "Partager mon trajet")}</Text>
                    <Text style={styles.hint}>{t(language, "Choisissez une course pour partager ses informations avec un proche.")}</Text>
                    {historyLoading ? <ActivityIndicator style={{ marginVertical: 12 }} color="#F5A623" /> : null}
                    {!historyLoading && historyRides.length === 0 ? <Text style={styles.hint}>{t(language, "Aucune course à partager pour le moment.")}</Text> : null}
                    {historyRides.slice(0, 5).map(ride => (
                      <View key={ride.id} style={styles.historyRide}>
                        <Text style={styles.rideStatus}>{rideStatusLabel(ride.status, language)}</Text>
                        <Text style={styles.hint}>{new Date(ride.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")} · {ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : t(language, "Voiture")}</Text>
                        <Text style={styles.hint}>{t(language, "Référence : ")}{ride.id.slice(0, 8)}</Text>
                        <Action label={securityShareBusy ? "…" : t(language, "Partager les détails du trajet")} onPress={() => shareSecurityRide(ride)} disabled={securityShareBusy} secondary />
                      </View>
                    ))}
                    <Text style={styles.hint}>{t(language, "Le message contient la référence, le statut et les coordonnées enregistrées du trajet. Il ne s’agit pas d’un suivi GPS en direct.")}</Text>
                    <View style={styles.receiptDivider} />
                    <Text style={styles.label}>{t(language, "Aide rapide")}</Text>
                    <Text style={styles.hint}>{t(language, "En cas de problème pendant une course, ouvrez l’assistance pour préparer un signalement.")}</Text>
                    <Action label={t(language, "Ouvrir l’assistance")} onPress={() => { setSupportRideId(activeRide?.id || historyRides[0]?.id || ""); setMenuSection("Assistance"); }} />
                    <Text style={styles.hint}>{t(language, "En cas de danger immédiat, contactez les services d’urgence locaux. YOUGO ne remplace pas les services d’urgence.")}</Text>
                  </View>
                ) : null}
                {menuSection === "Assistance" ? (
                  <View>
                    <Text style={styles.hint}>{t(language, "Décrivez ce qui s’est passé pour aider notre équipe.")}</Text>
                    <Text style={styles.label}>{t(language, "Sélectionnez la course concernée")} ({t(language, "Facultatif")})</Text>
                    {historyLoading ? <ActivityIndicator style={{ marginVertical: 12 }} color="#F5A623" /> : null}
                    {historyRides.slice(0, 8).map(ride => (
                      <TouchableOpacity key={ride.id} onPress={() => setSupportRideId(supportRideId === ride.id ? "" : ride.id)} style={[styles.historyRide, supportRideId === ride.id && { borderColor: "#F5A623", borderWidth: 2 }]}>
                        <Text style={styles.rideStatus}>{rideStatusLabel(ride.status, language)}</Text>
                        <Text style={styles.hint}>{new Date(ride.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")} · {ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : t(language, "Voiture")}</Text>
                        <Text style={styles.hint}>{t(language, "Référence : ")}{ride.id.slice(0, 8)}</Text>
                      </TouchableOpacity>
                    ))}
                    <Text style={styles.label}>{t(language, "Choisir un motif")}</Text>
                    {["Problème avec le chauffeur", "Problème de sécurité", "Problème de tarif ou paiement", "Objet perdu", "Problème avec l’application", "Autre"].map(issue => (
                      <TouchableOpacity key={issue} onPress={() => setSupportIssueType(issue)} style={[styles.historyRide, { paddingVertical: 10 }, supportIssueType === issue && { borderColor: "#F5A623", borderWidth: 2 }]}>
                        <Text style={styles.rideStatus}>{t(language, issue)}</Text>
                      </TouchableOpacity>
                    ))}
                    <Text style={styles.label}>{t(language, "Décrivez le problème")}</Text>
                    <TextInput style={[styles.input, { minHeight: 100, textAlignVertical: "top" }]} multiline maxLength={1200} placeholder={t(language, "Décrivez ce qui s’est passé pour aider notre équipe.")} value={supportDescription} onChangeText={setSupportDescription} editable={!supportSending} />
                    <Action label={supportSending ? t(language, "Envoi…") : t(language, "Envoyer le signalement")} onPress={() => shareSupportMessage(true)} disabled={supportSending || !supportDescription.trim()} />
                    <Text style={styles.hint}>{t(language, "Votre signalement sera enregistré dans YOUGO. Vous pourrez suivre son statut et lire les réponses de l’équipe ici.")}</Text>
                    <View style={{ height: 18 }} />
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={styles.label}>{t(language, "Mes signalements")}</Text>
                      <View style={{ minWidth: 150 }}>
                        <Action label={t(language, "Actualiser mes signalements")} onPress={loadSupportTickets} disabled={supportHistoryLoading} secondary />
                      </View>
                    </View>
                    {supportHistoryLoading ? <ActivityIndicator color="#F5A623" /> : null}
                    {supportTickets.length === 0 && !supportHistoryLoading ? <Text style={styles.hint}>{t(language, "Aucun signalement envoyé pour le moment.")}</Text> : null}
                    {supportTickets.map(ticket => (
                      <TouchableOpacity key={ticket.id} onPress={() => void loadSupportMessages(ticket.id)} style={[styles.historyRide, supportSelectedTicketId === ticket.id && { borderColor: "#F5A623", borderWidth: 2 }]}>
                        <Text style={styles.rideStatus}>{t(language, ticket.category)} · {ticket.status === "open" ? t(language, "Ouvert") : ticket.status === "investigating" ? t(language, "En cours d’examen") : ticket.status === "resolved" ? t(language, "Résolu") : t(language, "Fermé")}</Text>
                        <Text style={styles.hint}>{new Date(ticket.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")} · {ticket.description.slice(0, 110)}</Text>
                        <Text style={styles.hint}>{t(language, "Référence : ")}{ticket.id.slice(0, 8)}</Text>
                      </TouchableOpacity>
                    ))}
                    {supportSelectedTicketId ? (
                      <View style={styles.historyRide}>
                        <Text style={styles.label}>{t(language, "Conversation avec l’équipe YOUGO")}</Text>
                        <Action label={t(language, "Actualiser la conversation")} onPress={() => loadSupportMessages(supportSelectedTicketId, true)} secondary />
                        {supportMessages.map(item => (
                          <View key={item.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#33333322" }}>
                            <Text style={styles.rideStatus}>{item.author_role === "staff" ? "YOUGO" : t(language, "Vous")} · {new Date(item.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text>
                            <Text style={styles.hint}>{item.message}</Text>
                          </View>
                        ))}
                        <TextInput style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]} multiline maxLength={5000} placeholder={t(language, "Votre réponse…")} value={supportReply} onChangeText={setSupportReply} editable={!supportReplyBusy} />
                        <Action label={supportReplyBusy ? t(language, "Envoi…") : t(language, "Répondre")} onPress={sendSupportReply} disabled={supportReplyBusy || !supportReply.trim()} />
                      </View>
                    ) : null}
                    <View style={{ height: 10 }} />
                    <Action label={t(language, "Contacter l’assistance")} onPress={() => shareSupportMessage(false)} disabled={supportSending} secondary />
                  </View>
                ) : null}
                {menuSection === "Adresses" ? (
                  <View>
                    <Text style={styles.hint}>{t(language, "Enregistrez votre domicile, votre travail ou vos lieux fréquents.")}</Text>
                    <Text style={styles.label}>{t(language, editingSavedAddressId ? "Modifier" : "Enregistrer une adresse")}</Text>
                    <TextInput style={styles.input} placeholder={t(language, "Nom (ex. Domicile)")} value={savedAddressLabel} onChangeText={setSavedAddressLabel} editable={!savingAddress} maxLength={40} />
                    <TextInput style={styles.input} placeholder={t(language, "Adresse complète")} value={savedAddressQuery} onChangeText={setSavedAddressQuery} editable={!savingAddress} multiline />
                    {editingSavedAddressId ? (
                      <View>
                        <Action label={savingAddress ? "…" : t(language, "Mettre à jour cette adresse")} onPress={updateSavedAddress} disabled={savingAddress || !savedAddressLabel.trim() || !savedAddressQuery.trim()} />
                        <Action label={t(language, "Annuler la modification")} onPress={cancelEditingSavedAddress} secondary disabled={savingAddress} />
                      </View>
                    ) : (
                      <Action label={savingAddress ? "…" : t(language, "Ajouter cette adresse")} onPress={addSavedAddress} disabled={savingAddress || !savedAddressLabel.trim() || !savedAddressQuery.trim() || savedAddresses.length >= 10} />
                    )}
                    <Text style={styles.label}>{t(language, "Mes adresses enregistrées")} ({savedAddresses.length}/10)</Text>
                    {savedAddresses.length === 0 ? <Text style={styles.hint}>{t(language, "Aucune adresse enregistrée.")}</Text> : null}
                    {savedAddresses.slice().sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite))).map(item => (
                      <View key={item.id} style={styles.historyRide}>
                        <Text style={styles.rideStatus}>{item.favorite ? "★ " : ""}{item.label}</Text>
                        <Text style={styles.hint}>{item.favorite ? t(language, "Adresse favorite") : ""}</Text>
                        <Text style={styles.hint}>{item.address}</Text>
                        <View style={styles.row}>
                          <Action label={t(language, "Utiliser pour la destination")} onPress={() => useSavedAddress(item)} />
                          <Action label={t(language, item.favorite ? "Retirer des favoris" : "Ajouter aux favoris")} onPress={() => toggleSavedAddressFavorite(item)} secondary />
                          <Action label={t(language, "Modifier")} onPress={() => startEditingSavedAddress(item)} secondary />
                          <Action label={t(language, "Supprimer")} onPress={() => deleteSavedAddress(item.id)} secondary />
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
                {menuSection === "Mon profil" ? (
                  <View>
                    <Text style={styles.hint}>{t(language, "Seules vos informations personnelles autorisées peuvent être modifiées ici.")}</Text>
                    {profileLoading ? <ActivityIndicator style={{ marginVertical: 18 }} color="#F5A623" /> : null}
                    <Text style={styles.label}>{t(language, "Nom complet")}</Text>
                    <TextInput style={styles.input} value={profileName} onChangeText={setProfileName} placeholder={t(language, "Nom complet")} autoCapitalize="words" editable={!profileLoading && !profileSaving} />
                    <Text style={styles.label}>{t(language, "Téléphone")}</Text>
                    <TextInput style={styles.input} value={profilePhone} onChangeText={setProfilePhone} placeholder="+220XXXXXXXX" keyboardType="phone-pad" editable={!profileLoading && !profileSaving} />
                    <Text style={styles.label}>{t(language, "Adresse")}</Text>
                    <TextInput style={styles.input} value={profileAddress} onChangeText={setProfileAddress} placeholder={t(language, "Adresse")} editable={!profileLoading && !profileSaving} />
                    <Text style={styles.label}>{t(language, "Date de naissance (AAAA-MM-JJ)")}</Text>
                    <TextInput style={styles.input} value={profileDateOfBirth} onChangeText={setProfileDateOfBirth} placeholder="YYYY-MM-DD" editable={!profileLoading && !profileSaving} />
                    <Text style={styles.hint}>{t(language, "Enregistré sur votre compte YOUGO.")}</Text>
                    <Action label={profileSaving ? t(language, "Enregistrement…") : t(language, "Enregistrer mon profil")} onPress={saveProfile} disabled={profileLoading || profileSaving} />
                  </View>
                ) : null}
                {menuSection === "Historique" ? (
                  <View>
                    <Text style={styles.hint}>{t(language, "Historique de mes courses")}</Text>
                    <TextInput style={styles.input} value={historySearch} onChangeText={setHistorySearch} placeholder={t(language, "Rechercher une course (référence, statut, véhicule)")} autoCapitalize="none" />
                    <TextInput style={styles.input} value={historyStartDate} onChangeText={setHistoryStartDate} placeholder={t(language, "Date de début (AAAA-MM-JJ)")} />
                    <TextInput style={styles.input} value={historyEndDate} onChangeText={setHistoryEndDate} placeholder={t(language, "Date de fin (AAAA-MM-JJ)")} />
                    <Text style={styles.label}>{t(language, "Statut")}</Text>
                    {([
                      ["all", "Tous les statuts"], ["completed", "Terminées"], ["cancelled", "Annulées"], ["active", "En cours"]
                    ] as const).map(([value, label]) => (
                      <Action key={value} label={(historyStatusFilter === value ? "✓ " : "") + t(language, label)} onPress={() => setHistoryStatusFilter(value)} secondary={historyStatusFilter !== value} />
                    ))}
                    <View style={styles.row}>
                      <Action label={t(language, "Effacer les filtres")} onPress={() => { setHistorySearch(""); setHistoryStartDate(""); setHistoryEndDate(""); setHistoryStatusFilter("all"); }} secondary />
                      <Action label={t(language, "Actualiser l’historique")} onPress={() => setHistoryRefreshKey(value => value + 1)} disabled={historyLoading} />
                    </View>
                    <Text style={styles.hint}>{t(language, "Résultats")}: {filteredHistoryRides.length} / {historyRides.length}</Text>
                    {historyLoading ? <ActivityIndicator style={{ marginVertical: 18 }} color="#F5A623" /> : null}
                    {!historyLoading && historyRides.length === 0 ? <Text style={styles.hint}>{t(language, "Aucune course enregistrée.")}</Text> : null}
                    {!historyLoading && historyRides.length > 0 && filteredHistoryRides.length === 0 ? <Text style={styles.hint}>{t(language, "Aucune course ne correspond à ces filtres.")}</Text> : null}
                    {filteredHistoryRides.map(ride => (
                      <View key={ride.id} style={styles.historyRide}>
                        <View style={styles.historyRideTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rideStatus}>{rideStatusLabel(ride.status, language)}</Text>
                            <Text style={styles.hint}>{ride.vehicle_category === "tuk_tuk" ? t(language, "Tuk Tuk") : t(language, "Voiture")} · {new Date(ride.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text>
                            <Text style={styles.hint}>{t(language, "Référence : ")}{ride.id.slice(0, 8)}</Text>
                          </View>
                          {ride.fare_estimate_gmd != null ? <Text style={styles.historyFare}>{Number(ride.fare_estimate_gmd).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")} GMD</Text> : null}
                        </View>
                        <Action label={expandedHistoryRideId === ride.id ? t(language, "Masquer les détails") : t(language, "Voir les détails")} onPress={() => toggleHistoryRide(ride)} secondary />
                        {expandedHistoryRideId === ride.id ? (
                          <View style={styles.historyDetails}>
                            <View style={styles.receiptDivider} />
                            <Text style={styles.receiptTitle}>{t(language, "Détails du trajet")}</Text>
                            <Text style={styles.label}>{t(language, "Actions rapides")}</Text>
                            <Action label={t(language, "Ouvrir le trajet dans Google Maps")} onPress={() => openRideRoute(ride)} secondary />
                            {historyReceiptData[ride.id]?.driver?.driverPhone ? (
                              <Action label={t(language, "Appeler le chauffeur")} onPress={() => callRideDriver(ride)} secondary />
                            ) : null}
                            <Text style={styles.receiptTitle}>{t(language, "Reçu de course")}</Text>
                            <Text style={styles.label}>{t(language, "Référence : ")}{ride.id}</Text>
                            <Text style={styles.hint}>{t(language, "Date de la course")}: {new Date(ride.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text>
                            {ride.completed_at ? <Text style={styles.hint}>{t(language, "Heure de fin")}: {new Date(ride.completed_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text> : null}
                            <Text style={styles.hint}>{t(language, "Statut")}: {rideStatusLabel(ride.status, language)}</Text>
                            <Text style={styles.label}>{t(language, "Point de prise en charge")}</Text>
                            <Text style={styles.hint}>{historyAddresses[ride.id]?.pickup ?? t(language, "Chargement de votre historique…")}</Text>
                            <Text style={styles.label}>{t(language, "Destination")}</Text>
                            <Text style={styles.hint}>{historyAddresses[ride.id]?.destination ?? t(language, "Chargement de votre historique…")}</Text>
                            <Text style={styles.label}>{t(language, "Informations du chauffeur")}</Text>
                            <Text style={styles.hint}>{historyReceiptData[ride.id]?.driver?.driverName ?? t(language, "Chauffeur non renseigné")}</Text>
                            {historyReceiptData[ride.id]?.driver?.driverPhone ? <Text style={styles.hint}>{historyReceiptData[ride.id].driver?.driverPhone}</Text> : null}
                            {historyReceiptData[ride.id]?.driver ? <Text style={styles.hint}>{[historyReceiptData[ride.id].driver?.vehicleMake, historyReceiptData[ride.id].driver?.vehicleModel].filter(Boolean).join(" ") || t(language, ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture")}</Text> : null}
                            {historyReceiptData[ride.id]?.driver?.registrationNumber ? <Text style={styles.hint}>{t(language, "Immatriculation")}: {historyReceiptData[ride.id].driver?.registrationNumber}</Text> : null}
                            {historyReceiptData[ride.id]?.driver ? <Text style={styles.hint}>{[historyReceiptData[ride.id].driver?.vehicleMake, historyReceiptData[ride.id].driver?.vehicleModel].filter(Boolean).join(" ") || t(language, ride.vehicle_category === "tuk_tuk" ? "Tuk Tuk" : "Voiture")}</Text> : null}
                            {historyReceiptData[ride.id]?.driver?.registrationNumber ? <Text style={styles.hint}>{t(language, "Immatriculation")}: {historyReceiptData[ride.id].driver?.registrationNumber}</Text> : null}
                            <View style={styles.receiptDivider} />
                            <Text style={styles.label}>{t(language, "Tarif estimé")}</Text>
                            {ride.fare_estimate_gmd == null ? <Text style={styles.hint}>{t(language, "Cette course n’a pas de tarif enregistré.")}</Text> : <Text style={styles.historyFare}>{Number(ride.fare_estimate_gmd).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")} {ride.currency ?? "GMD"}</Text>}
                            <Text style={styles.hint}>{t(language, "Estimation uniquement — ce reçu ne constitue pas une preuve de paiement.")}</Text>
                            <Action label={receiptBusyRideId === ride.id || !historyAddresses[ride.id] || !historyReceiptData[ride.id] ? t(language, "Préparation du reçu PDF…") : t(language, "Télécharger / partager le PDF")} onPress={() => shareRideReceiptPdf(ride)} disabled={receiptBusyRideId !== null || !historyAddresses[ride.id] || !historyReceiptData[ride.id]} />
                            <View style={styles.receiptDivider} />
                            <Text style={styles.label}>{t(language, "Événements de la course")}</Text>
                            {(historyReceiptData[ride.id]?.events ?? []).map(event => <Text key={event.id} style={styles.hint}>• {eventLabel(event.event_type, language)} · {new Date(event.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text>)}
                            {historyReceiptData[ride.id] && historyReceiptData[ride.id].events.length === 0 ? <Text style={styles.hint}>{t(language, "Aucun événement enregistré.")}</Text> : null}
                          </View>
                        ) : null}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View>
                    <Text style={styles.hint}>{menuSection === "Mon profil"
                      ? t(language, "Consultez les informations de votre compte. La modification du profil sera intégrée dans cet espace client.")
                      : menuSection === "Paramètres"
                        ? t(language, "Gérez la langue et les préférences de l’application.")
                        : t(language, "Cette rubrique est prévue dans YOUGO Client et sera activée lorsque son service sera prêt.")}</Text>
                    {menuSection === "Paramètres" ? <Action label={t(language, "Ouvrir les paramètres")} onPress={() => { setShowMenu(false); setShowSettings(true); }} /> : null}
                  </View>
                )}
              </View>
            ) : (
              <View>
                {[
                  ["Mon profil", "Profil et informations personnelles"],
                  ["Historique", "Courses précédentes et reçus"],
                  ["Assistance", "Aide et contact YOUGO"],
                  ["Adresses", "Domicile, travail et adresses favorites"],
                  ["Paramètres", "Langue et préférences"],
                  ["Réductions", "Codes promotionnels"],
                  ["Modes de paiement", "Espèces et moyens électroniques"],
                  ["Devenir conducteur", "Rejoindre le réseau de conducteurs"],
                  ["Améliorer les cartes", "Signaler un lieu ou une erreur"],
                  ["Compte entreprise", "Services pour les entreprises"],
                  ["Sécurité", "Protection du compte"],
                  ["Informations", "À propos de YOUGO et conditions"]
                ].map(([label, description]) => (
                  <TouchableOpacity key={label} style={styles.menuItem} onPress={() => {
                    if (label === "Paramètres") { setShowMenu(false); setShowSettings(true); }
                    else setMenuSection(label);
                  }}>
                    <View style={styles.menuItemText}>
                      <Text style={styles.menuItemTitle}>{t(language, label)}</Text>
                      <Text style={styles.hint}>{t(language, description)}</Text>
                    </View>
                    <Text style={styles.menuChevron}>›</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        ) : showSettings ? (
          <View style={styles.panel}>
            <Text style={styles.section}>{t(language, "Paramètres")}</Text>
            <View style={styles.settingsGroup}>
              <Text style={styles.settingsGroupTitle}>{t(language, "Langue de l’application")}</Text>
              <Text style={styles.hint}>{t(language, "Choisissez la langue de YOUGO Client.")}</Text>
              <View style={styles.settingsChoices}>
                <View style={styles.settingsChoice}><Action label={language === "en" ? "✓ English" : "English"} onPress={() => changeLanguage("en")} secondary={language !== "en"} /></View>
                <View style={styles.settingsChoice}><Action label={language === "fr" ? "✓ Français" : "Français"} onPress={() => changeLanguage("fr")} secondary={language !== "fr"} /></View>
              </View>
            </View>
            <View style={styles.settingsGroup}>
              <Text style={styles.settingsGroupTitle}>{t(language, "Préférences de notifications")}</Text>
              <Text style={styles.hint}>{t(language, "Ces choix sont enregistrés sur cet appareil. Les notifications push ne sont pas encore activées dans YOUGO.")}</Text>
              <Action label={(notifyRideUpdates ? "✓ " : "") + t(language, "Mises à jour de mes courses")} onPress={() => changeRideNotifications(!notifyRideUpdates)} secondary={!notifyRideUpdates} />
              <Action label={(notifyOffers ? "✓ " : "") + t(language, "Offres et réductions")} onPress={() => changeOfferNotifications(!notifyOffers)} secondary={!notifyOffers} />
            </View>
            <View style={styles.settingsGroup}>
              <Text style={styles.settingsGroupTitle}>{t(language, "Préférences de confidentialité")}</Text>
              <Text style={styles.hint}>{t(language, "Vos données de compte et de trajet sont utilisées pour fournir le service. Consultez la rubrique Informations pour le détail.")}</Text>
              <Text style={styles.hint}>{t(language, "Aucun partage public automatique de votre trajet n’est activé. Vous choisissez vous-même quand partager un trajet.")}</Text>
              <Action label={t(language, "Informations")} onPress={() => { setShowSettings(false); setMenuSection("Informations"); setShowMenu(true); }} secondary />
            </View>
            <View style={styles.settingsGroup}>
              <Text style={styles.settingsGroupTitle}>{t(language, "Préférences du compte")}</Text>
              <Text style={styles.hint}>{t(language, "Véhicule préféré")} · {t(language, "Utiliser ce véhicule par défaut lors d’une nouvelle demande.")}</Text>
              <View style={styles.settingsChoices}>
                <View style={styles.settingsChoice}><Action label={(preferredVehicle === "car" ? "✓ " : "") + t(language, "Voiture")} onPress={() => changePreferredVehicle("car")} secondary={preferredVehicle !== "car"} /></View>
                <View style={styles.settingsChoice}><Action label={(preferredVehicle === "tuk_tuk" ? "✓ " : "") + t(language, "Tuk Tuk")} onPress={() => changePreferredVehicle("tuk_tuk")} secondary={preferredVehicle !== "tuk_tuk"} /></View>
              </View>
              <Text style={styles.hint}>{t(language, "Enregistré sur cet appareil")}</Text>
              <Text style={styles.hint}>{t(language, "Les paramètres sensibles du compte, du mot de passe et de sécurité ne peuvent pas être modifiés ici.")}</Text>
            </View>
            <View style={styles.settingsGroup}>
              <Text style={styles.settingsGroupTitle}>{t(language, "Compte")}</Text>
              <Text style={styles.hint}>{session?.user.email || t(language, "Non connecté")}</Text>
              <Text style={styles.settingsGroupTitle}>{t(language, "À propos")}</Text>
              <Text style={styles.hint}>YOUGO Client · Goo Fast Gambia · 1.0.0</Text>
              {session ? <Action label={t(language, "Se déconnecter")} onPress={() => supabase.auth.signOut()} secondary /> : null}
            </View>
            <Action label={t(language, "Retour à l’accueil")} onPress={() => setShowSettings(false)} />
          </View>
        ) : !session ? (
          <View style={styles.panel}>
            <Text style={styles.section}>{authMode === "signup" ? t(language, "Créer mon compte YOUGO") : t(language, "Me connecter")}</Text>
            {authMode === "signup" ? <>
              <TextInput style={styles.input} placeholder={t(language, "Nom complet")} value={fullName} onChangeText={setFullName} autoCapitalize="words" editable={!busy} />
              <Text style={styles.hint}>{t(language, "Numéro gambien facultatif pour le moment. Il ne sera pas vérifié par SMS.")}</Text>
              <TextInput style={styles.input} placeholder="+220XXXXXXXX" value={phone} onChangeText={setPhone} keyboardType="phone-pad" editable={!busy} />
            </> : null}
            <TextInput style={styles.input} placeholder={t(language, "Adresse e-mail")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy} />
            <TextInput style={styles.input} placeholder={t(language, "Mot de passe (8 caractères minimum)")} value={password} onChangeText={setPassword} secureTextEntry editable={!busy} />
            <Action label={authMode === "signup" ? t(language, "Créer mon compte") : t(language, "Me connecter")} onPress={submitAuth} disabled={busy} />
            <Action label={authMode === "signup" ? t(language, "J'ai déjà un compte : me connecter") : t(language, "Créer un nouveau compte")} onPress={() => setAuthMode(authMode === "signup" ? "login" : "signup")} disabled={busy} secondary />
            <Text style={styles.status}>{t(language, message)}</Text>
          </View>
        ) : roleLoading ? (
          <View style={styles.panel}><ActivityIndicator color="#F5A623" /><Text style={styles.hint}>Vérification du profil...</Text></View>
        ) : accountRole === "passenger" || accountRole === "admin" ? (
          <>
          <Text style={styles.signed}>{t(language, "Connecté : ")}{session.user.email || t(language, "Compte")}</Text>
          <View style={styles.panel}>
            <Text style={styles.section}>{t(language, "Commander une course")}</Text>
            <Text style={styles.label}>{t(language, "Type de véhicule")}</Text>
            <View style={styles.row}>
              <Action label={t(language, "Voiture")} onPress={() => setCategory("car")} secondary={category !== "car"} />
              <Action label={t(language, "Tuk Tuk")} onPress={() => setCategory("tuk_tuk")} secondary={category !== "tuk_tuk"} />
            </View>
            <Text style={styles.label}>{t(language, "Prise en charge")}</Text>
            <View style={styles.locationBox}>
              <Text style={styles.locationTitle}>{pickupAddress || t(language, "Votre position est en cours de localisation…")}</Text>
              <Text style={styles.hint}>{pickupCoords ? pickupCoords.latitude.toFixed(5) + ", " + pickupCoords.longitude.toFixed(5) : t(language, "Votre position est en cours de localisation…")}</Text>
            </View>
            <Text style={styles.label}>{t(language, "Destination")}</Text>
            <TextInput style={styles.input} placeholder={t(language, "Saisissez un quartier, une rue ou un établissement.")} value={destQuery} onChangeText={value => { setDestQuery(value); setSelectedDestination(""); setDestLat(""); setDestLng(""); }} editable={!searchingDestination && !busy} returnKeyType="search" onSubmitEditing={searchDestination} />
            <View style={styles.row}>
              <Action label={searchingDestination ? "…" : t(language, "Rechercher cette destination")} onPress={searchDestination} disabled={busy || searchingDestination} />
              <Action label={t(language, "Carte")} onPress={openGoogleMaps} disabled={!selectedDestination || busy} secondary />
            </View>
            {selectedDestination ? <Text style={styles.status}>{t(language, "Destination sélectionnée : ")}{selectedDestination}</Text> : null}
            <Action label={t(language, "Trouver un chauffeur")} onPress={requestRide} disabled={busy} />
            {message ? <Text style={styles.status}>{t(language, message)}</Text> : null}
          </View>
          {activeRide && ["assigned", "driver_arriving", "arrived", "in_progress"].includes(activeRide.status) && rideConfirmation ? (
            <View style={styles.confirmationPanel}>
              <View style={styles.confirmationTop}>
                <View style={styles.confirmationCheck}><Text style={styles.confirmationCheckText}>✓</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.confirmationTitle}>{t(language, "Chauffeur confirmé")}</Text>
                  <Text style={styles.confirmationDescription}>{t(language, "Votre chauffeur a accepté la course.")}</Text>
                </View>
              </View>
              <View style={styles.confirmationDivider} />
              <Text style={styles.confirmationLabel}>{t(language, "Chauffeur")}</Text>
              <Text style={styles.confirmationValue}>{rideConfirmation.driverName || "YOUGO Driver"}</Text>
              {rideConfirmation.driverPhone ? <Action label={t(language, "Appeler le chauffeur")} onPress={() => Linking.openURL("tel:" + rideConfirmation.driverPhone).catch(() => Alert.alert("YOUGO", t(language, "Coordonnées du chauffeur indisponibles")))} secondary /> : null}
              <Text style={styles.confirmationLabel}>{t(language, "Véhicule")}</Text>
              <Text style={styles.confirmationValue}>{[rideConfirmation.vehicleMake, rideConfirmation.vehicleModel, rideConfirmation.vehicleCategory === "tuk_tuk" ? t(language, "Tuk Tuk") : t(language, "Voiture")].filter(Boolean).join(" · ")}</Text>
              {rideConfirmation.registrationNumber ? <Text style={styles.confirmationPlate}>{t(language, "Immatriculation")}: {rideConfirmation.registrationNumber}</Text> : null}
            </View>
          ) : null}
          {activeRide && ["assigned", "driver_arriving"].includes(activeRide.status) ? (
            <View style={styles.confirmationPanel}>
              <Text style={styles.confirmationTitle}>{t(language, "Le chauffeur est en route")}</Text>
              <Text style={styles.confirmationDescription}>{t(language, "Votre chauffeur se dirige vers le point de prise en charge.")}</Text>
              {rideTracking?.distanceMeters != null ? <Text style={styles.confirmationValue}>{(rideTracking.distanceMeters / 1000).toFixed(1)} km {t(language, "en ligne droite du point de prise en charge")}</Text> : <Text style={styles.hint}>{t(language, "Position GPS du chauffeur en attente…")}</Text>}
              {rideTracking ? <Text style={styles.hint}>{t(language, "Position actualisée")}: {new Date(rideTracking.recordedAt).toLocaleTimeString(language === "fr" ? "fr-FR" : "en-GB")}</Text> : null}
              <Text style={styles.hint}>{t(language, "La distance est une estimation directe, pas un itinéraire routier ni une heure d’arrivée.")}</Text>
            </View>
          ) : null}
          {activeRide && ["searching", "offered"].includes(activeRide.status) ? (
            <View style={styles.searchPanel}>
              <Animated.View style={[styles.searchOrb, { transform: [{ scale: searchPulse }] }]}>
                <Text style={styles.searchCar}>{activeRide.vehicle_category === "tuk_tuk" ? "🛺" : "🚗"}</Text>
              </Animated.View>
              <Text style={styles.searchTitle}>{t(language, activeRide.status === "offered" ? "Demande envoyée" : "Recherche d’un chauffeur")}</Text>
              <Text style={styles.searchDescription}>{t(language, activeRide.status === "offered" ? "En attente de la réponse du chauffeur…" : "YOUGO recherche un chauffeur près de vous.")}</Text>
              <View style={styles.searchTrack}>
                <ActivityIndicator color="#F5A623" size="small" />
                <Text style={styles.searchTrackText}>{t(language, activeRide.status === "offered" ? "Votre demande est envoyée au chauffeur disponible le plus proche." : "Recherche en cours")}</Text>
              </View>
              <Text style={styles.searchReference}>{t(language, "Référence : ")}{activeRide.id.slice(0, 8)}</Text>
            </View>
          ) : null}
          {rides.some(ride => ACTIVE_RIDE_STATUSES.includes(ride.status)) ? (
            <View style={styles.panel}>
              <Text style={styles.section}>{t(language, "Suivi de ma course")}</Text>
              {rides.filter(ride => ACTIVE_RIDE_STATUSES.includes(ride.status)).slice(0, 1).map(ride => (
                <View key={ride.id}>
                  <Text style={styles.rideStatus}>{rideStatusLabel(ride.status, language)}</Text>
                  <Text style={styles.hint}>{t(language, "Véhicule : ")}{ride.vehicle_category === "tuk_tuk" ? t(language, "Tuk Tuk") : t(language, "Voiture")}</Text>
                  <Text style={styles.hint}>{t(language, "Référence : ")}{ride.id.slice(0, 8)}</Text>
                  <Text style={styles.label}>{t(language, "Dernières mises à jour")}</Text>
                  {rideEvents.length === 0 ? <Text style={styles.hint}>{t(language, "En attente des nouvelles informations du chauffeur.")}</Text> :
                    rideEvents.map(event => (
                      <View key={event.id} style={styles.event}>
                        <Text style={styles.eventTitle}>{eventLabel(event.event_type, language)}</Text>
                        <Text style={styles.hint}>{new Date(event.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text>
                      </View>
                    ))}
                  <Text style={styles.hint}>{t(language, "La position GPS du chauffeur est affichée lorsqu’elle est disponible ; la carte intégrée n’est pas encore activée.")}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.panel}>
            <Text style={styles.section}>{t(language, "Mes dernières courses")}</Text>
            {rides.length === 0 ? <Text style={styles.hint}>{t(language, "Aucune course pour le moment.")}</Text> : rides.map(ride =>
              <View key={ride.id} style={styles.ride}>
                <Text style={styles.rideStatus}>{rideStatusLabel(ride.status, language)}</Text>
                <Text style={styles.hint}>{ride.vehicle_category === "tuk_tuk" ? t(language, "Tuk Tuk") : t(language, "Voiture")} · {new Date(ride.created_at).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</Text>
                <Text style={styles.hint}>{t(language, "Référence : ")}{ride.id.slice(0, 8)}</Text>
              </View>
            )}
          </View>
          </>
        ) : (
          <View style={styles.panel}>
            <Text style={styles.section}>{t(language, "Profil non reconnu")}</Text>
            <Text style={styles.hint}>{t(language, "Le profil de ce compte n’a pas pu être vérifié. Réessaie ou contacte l’administrateur.")}</Text>
            <Action label={t(language, "Se déconnecter")} onPress={() => supabase.auth.signOut()} secondary />
          </View>
        )}
        {busy ? <ActivityIndicator style={{ margin: 16 }} color="#F5A623" /> : null}
        <Text style={styles.footer}>{t(language, "Le paiement électronique n’est pas activé. Confirmez les modalités de paiement avec le chauffeur.")}</Text>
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
  introScreen: { flex: 1, backgroundColor: "#F7F8FA", alignItems: "center", justifyContent: "space-between", paddingVertical: 54, paddingHorizontal: 24 },
  introTagline: { color: "#667085", fontSize: 17, fontWeight: "600", letterSpacing: 1 },
  introCenter: { alignItems: "center", justifyContent: "center" },
  introLogo: { width: 220, height: 220, borderRadius: 110, backgroundColor: "#F5A623", alignItems: "center", justifyContent: "center", shadowColor: "#101828", shadowOpacity: 0.16, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  introLogoText: { color: "#101828", fontSize: 42, fontWeight: "900", letterSpacing: 3 },
  introHint: { color: "#667085", fontSize: 15, fontWeight: "600", marginTop: 28 },
  introFooter: { color: "#101828", fontSize: 20, fontWeight: "800" },
  screen: { flex: 1, backgroundColor: "#F7F8FA" }, content: { padding: 24, paddingBottom: 48 },
  settingsLink: { alignSelf: "flex-end", marginBottom: 14, paddingVertical: 8, paddingHorizontal: 12 },
  settingsGroup: { backgroundColor: "#FCFCFD", borderWidth: 1, borderColor: "#EAECF0", borderRadius: 14, padding: 14, marginBottom: 12 },
  promoStatus: { backgroundColor: "#FFF7E8", borderWidth: 1, borderColor: "#F5A623", borderRadius: 14, padding: 14, marginBottom: 16 },
  promoStatusTitle: { color: "#8A5100", fontSize: 15, fontWeight: "800", marginBottom: 5 },
  settingsGroupTitle: { color: "#101828", fontSize: 15, fontWeight: "800", marginBottom: 6 },
  settingsChoices: { flexDirection: "row", gap: 8 },
  settingsChoice: { flex: 1 },
  menuHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "#F2F4F7" },
  menuCloseButton: { flexGrow: 0, flexShrink: 0, backgroundColor: "#FFF7E8", borderWidth: 1, borderColor: "#F5A623", borderRadius: 20, paddingVertical: 9, paddingHorizontal: 14, marginLeft: 10 },
  menuCloseText: { color: "#8A5100", fontSize: 13, fontWeight: "800" },
  menuItem: { flexDirection: "row", alignItems: "center", minHeight: 70, paddingVertical: 14, borderTopWidth: 1, borderTopColor: "#EAECF0" },
  menuItemText: { flex: 1, paddingRight: 12 },
  menuItemTitle: { color: "#101828", fontSize: 16, fontWeight: "700", letterSpacing: 0.1 },
  menuChevron: { color: "#667085", fontSize: 28, paddingHorizontal: 8 },
  settingsLinkText: { color: "#8A5100", fontWeight: "800" },
  brand: { color: "#101828", fontSize: 36, fontWeight: "900", letterSpacing: 2 }, tagline: { color: "#667085", fontSize: 15 },
  heading: { color: "#101828", fontSize: 25, fontWeight: "800", marginTop: 30, marginBottom: 20 },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: "#EAECF0", shadowColor: "#101828", shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  searchPanel: { backgroundColor: "#FFFFFF", borderRadius: 22, padding: 22, marginBottom: 16, alignItems: "center", borderWidth: 1, borderColor: "#F5A623", shadowColor: "#101828", shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  confirmationPanel: { backgroundColor: "#FFFFFF", borderRadius: 22, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: "#12B76A", shadowColor: "#101828", shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  confirmationTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  confirmationCheck: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#ECFDF3", alignItems: "center", justifyContent: "center" },
  confirmationCheckText: { color: "#039855", fontSize: 26, fontWeight: "900" },
  confirmationTitle: { color: "#101828", fontSize: 19, fontWeight: "900" },
  confirmationDescription: { color: "#667085", fontSize: 13, marginTop: 3 },
  confirmationDivider: { height: 1, backgroundColor: "#EAECF0", marginVertical: 16 },
  confirmationLabel: { color: "#667085", fontSize: 12, fontWeight: "700", marginTop: 9 },
  confirmationValue: { color: "#101828", fontSize: 16, fontWeight: "800", marginTop: 3 },
  confirmationPlate: { color: "#344054", fontSize: 13, fontWeight: "700", marginTop: 6 },
  searchOrb: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#FFF4DD", borderWidth: 1, borderColor: "#F5A623", alignItems: "center", justifyContent: "center", marginBottom: 16 },
  searchCar: { fontSize: 43 },
  searchTitle: { color: "#101828", fontSize: 20, fontWeight: "900", textAlign: "center" },
  searchDescription: { color: "#667085", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  searchTrack: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#F8FAFC", borderRadius: 12, padding: 12, marginTop: 18, width: "100%" },
  searchTrackText: { color: "#344054", fontSize: 12, lineHeight: 18, flex: 1 },
  searchReference: { color: "#98A2B3", fontSize: 11, marginTop: 14 },
  section: { fontSize: 18, fontWeight: "800", color: "#101828", marginBottom: 14 },
  input: { borderWidth: 1, borderColor: "#D0D5DD", borderRadius: 10, padding: 13, marginBottom: 10, color: "#101828", backgroundColor: "#FFFFFF" },
  locationBox: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#EAECF0", borderRadius: 12, padding: 13, marginBottom: 12 },
  locationTitle: { color: "#101828", fontSize: 15, fontWeight: "700" },
  label: { fontWeight: "700", color: "#344054", marginBottom: 8, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, marginBottom: 8 },
  button: { backgroundColor: "#F5A623", borderRadius: 11, padding: 14, alignItems: "center", marginTop: 8, flex: 1 },
  secondary: { backgroundColor: "#FFF7E8", borderWidth: 1, borderColor: "#F5A623" },
  buttonText: { color: "#1D2939", fontWeight: "800" }, secondaryText: { color: "#8A5100" }, disabled: { opacity: 0.5 },
  hint: { color: "#667085", fontSize: 13, lineHeight: 19, marginTop: 4 }, status: { color: "#175CD3", marginTop: 12, lineHeight: 21 },
  signed: { color: "#475467", marginBottom: 14 }, ride: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "#EAECF0" },
  rideStatus: { color: "#101828", fontWeight: "800" }, event: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#EAECF0" },
  historyRide: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: "#EAECF0" }, historyRideTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  historyFare: { color: "#8A5100", fontWeight: "900", fontSize: 14 }, historyDetails: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: "#F8FAFC" },
  receiptTitle: { color: "#101828", fontSize: 16, fontWeight: "900", marginTop: 6, marginBottom: 8 }, receiptDivider: { height: 1, backgroundColor: "#D0D5DD", marginVertical: 12 },
  eventTitle: { color: "#344054", fontWeight: "700" }, footer: { color: "#98A2B3", fontSize: 12, lineHeight: 18, marginTop: 16 }
});
