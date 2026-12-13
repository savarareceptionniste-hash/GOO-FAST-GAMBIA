import { AppState, Platform } from "react-native";
import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { createClient, processLock } from "@supabase/supabase-js";

// Public client key only. Never place a service-role or secret key in a mobile app.
export const supabase = createClient(
  "https://gxsxzjgougzgstoldqgl.supabase.co",
  "sb_publishable_U0tvQqS2eu5ZSuPNG3e2w_YG50tqo5",
  {
    auth: {
      ...(Platform.OS !== "web" ? {
        storage: {
          async getItem(key: string) {
            const secureValue = await SecureStore.getItemAsync(key);
            if (secureValue !== null) return secureValue;
            // Migrate existing sessions once from AsyncStorage into encrypted device storage.
            const legacyValue = await AsyncStorage.getItem(key);
            if (legacyValue !== null) {
              await SecureStore.setItemAsync(key, legacyValue);
              await AsyncStorage.removeItem(key);
            }
            return legacyValue;
          },
          setItem: SecureStore.setItemAsync,
          async removeItem(key: string) {
            await SecureStore.deleteItemAsync(key);
            await AsyncStorage.removeItem(key);
          },
        }
      } : {}),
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
