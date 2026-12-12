import { createClient } from "@supabase/supabase-js";
import "./style.css";

const root = document.querySelector("#root");
const show = (state, title, message, help = "") => {
  root.innerHTML = `<main class="page"><section class="card" aria-live="polite"><div class="brand">YOUGO</div><p class="tagline">Goo Fast Gambia</p><div class="symbol ${state}">${state === "working" ? "…" : state === "success" ? "✓" : "!"}</div><h1>${title}</h1><p>${message}</p>${help ? `<p class="help">${help}</p>` : ""}</section></main>`;
};
const cleanUrl = () => window.history.replaceState({}, document.title, "/");
async function confirmEmail() {
  show("working", "Confirmation en cours", "Vérification sécurisée de votre adresse e-mail…");
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Le service de confirmation YOUGO n'est pas encore configuré.");
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const providerError = query.get("error_description") || query.get("error") || hash.get("error_description") || hash.get("error");
  if (providerError) throw new Error(providerError.replaceAll("+", " "));
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const tokenHash = query.get("token_hash"), type = query.get("type"), code = query.get("code");
  const accessToken = hash.get("access_token"), refreshToken = hash.get("refresh_token");
  let error = null;
  if (tokenHash && type) ({ error } = await client.auth.verifyOtp({ token_hash: tokenHash, type }));
  else if (code) ({ error } = await client.auth.exchangeCodeForSession(code));
  else if (accessToken && refreshToken) ({ error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }));
  else throw new Error("Le lien ne contient pas de preuve de confirmation. Demandez un nouveau lien.");
  if (error) throw error;
  cleanUrl();
  show("success", "Adresse confirmée", "Votre adresse e-mail est confirmée. Revenez dans l'application YOUGO Driver et connectez-vous avec votre compte.");
}
confirmEmail().catch((error) => {
  cleanUrl();
  show("error", "Confirmation impossible", error instanceof Error ? error.message : "La confirmation n'a pas abouti.", "N'utilisez pas un ancien lien déjà ouvert. Si le problème persiste, demandez une nouvelle invitation à l'équipe YOUGO.");
});
