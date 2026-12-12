import React, { useEffect, useState } from "react";
import { createClient, type EmailOtpType } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

type Result = { state: "working" | "success" | "error"; message: string };

export default function AuthConfirm() {
  const [result, setResult] = useState<Result>({
    state: "working",
    message: "Vérification sécurisée de votre adresse e-mail…",
  });

  useEffect(() => {
    let active = true;

    async function confirmEmail() {
      if (!supabaseUrl || !supabaseKey) {
        throw new Error("Le service de confirmation YOUGO n'est pas encore configuré.");
      }

      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const providerError =
        query.get("error_description") ||
        query.get("error") ||
        hash.get("error_description") ||
        hash.get("error");

      if (providerError) {
        throw new Error(providerError.replaceAll("+", " "));
      }

      // This isolated client deliberately does not persist a driver session in
      // the Operations dashboard browser.
      const authClient = createClient(supabaseUrl, supabaseKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      });

      const tokenHash = query.get("token_hash");
      const type = query.get("type");
      const code = query.get("code");
      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");

      let authError: Error | null = null;

      if (tokenHash && type) {
        const { error } = await authClient.auth.verifyOtp({
          token_hash: tokenHash,
          type: type as EmailOtpType,
        });
        authError = error;
      } else if (code) {
        const { error } = await authClient.auth.exchangeCodeForSession(code);
        authError = error;
      } else if (accessToken && refreshToken) {
        const { error } = await authClient.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        authError = error;
      } else {
        throw new Error(
          "Le lien ne contient pas de preuve de confirmation. Demandez un nouveau lien d'invitation."
        );
      }

      if (authError) throw authError;

      // Remove one-time credentials from the address bar after verification.
      window.history.replaceState({}, document.title, "/auth/confirm");

      if (active) {
        setResult({
          state: "success",
          message:
            "Votre adresse e-mail est confirmée. Revenez dans l'application YOUGO Driver et connectez-vous avec votre compte.",
        });
      }
    }

    void confirmEmail().catch((error: unknown) => {
      window.history.replaceState({}, document.title, "/auth/confirm");
      if (active) {
        setResult({
          state: "error",
          message:
            error instanceof Error
              ? error.message
              : "La confirmation n'a pas abouti. Demandez un nouveau lien d'invitation.",
        });
      }
    });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="confirmation-page">
      <section className="confirmation-card" aria-live="polite">
        <div className="confirmation-brand">YOUGO</div>
        <p className="confirmation-tagline">Goo Fast Gambia</p>
        <div className={`confirmation-icon ${result.state}`}>
          {result.state === "working" ? "…" : result.state === "success" ? "✓" : "!"}
        </div>
        <h1>
          {result.state === "working"
            ? "Confirmation en cours"
            : result.state === "success"
              ? "Adresse confirmée"
              : "Confirmation impossible"}
        </h1>
        <p>{result.message}</p>
        {result.state === "error" && (
          <p className="confirmation-help">
            N'utilisez pas un ancien lien déjà ouvert. Si le problème persiste,
            contactez l'équipe YOUGO pour obtenir une nouvelle invitation.
          </p>
        )}
      </section>
    </main>
  );
}
