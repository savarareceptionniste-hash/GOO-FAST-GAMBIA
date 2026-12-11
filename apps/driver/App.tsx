import React from "react";
import { SafeAreaView, StatusBar, StyleSheet, Text, View } from "react-native";

export default function App() {
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.content}>
        <Text style={styles.brand}>YOUGO</Text>
        <Text style={styles.tagline}>Goo Fast Gambia</Text>
        <Text style={styles.heading}>Espace chauffeur</Text>
        <Text style={styles.note}>Courses, disponibilité et activité du chauffeur indépendant.</Text>
        <Text style={styles.status}>Connexion, validation chauffeur et offres réelles à implémenter.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { flex: 1, justifyContent: "center", padding: 28 },
  brand: { color: "#101828", fontSize: 36, fontWeight: "800", letterSpacing: 2 },
  tagline: { color: "#667085", fontSize: 15, marginTop: 4 },
  heading: { color: "#101828", fontSize: 25, fontWeight: "700", marginTop: 52 },
  note: { color: "#475467", fontSize: 16, marginTop: 12, lineHeight: 24 },
  status: { color: "#B54708", fontSize: 13, marginTop: 24 }
});
