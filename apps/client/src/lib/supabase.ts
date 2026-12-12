import { AppState, Platform } from "react-native";
import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, processLock } from "@supabase/supabase-js";

// Public anon key only. Never place a service-role or secret key in a mobile app.
export const supabase = createClient(
  "https://gxsxzjgougzgstoldqgl.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd4c3h6amdvdWd6Z3N0b2xkcWdsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4OTg4MTYsImV4cCI6MjExMjQ3NDgxNn0.LGRi-Dvz7je4lsGlqWWT0rBn4hNEuGPFCWOUW87fgHE",
  {
    auth: {
      ...(Platform.OS !== "web" ? { storage: AsyncStorage } : {}),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
  }
);

if (Platform.OS !== "web") {
  AppState.addEventListener("change", state => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export async function dispatch(action: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke("yougo-dispatch", {
    body: { action, ...payload },
  });
  if (error) {
    const detail = data && typeof data === "object" && "error" in data
      ? String((data as { error: unknown }).error)
      : error.message;
    throw new Error(detail);
  }
  if ((data as any)?.error) throw new Error(String((data as any).error));
  return data as any;
}
