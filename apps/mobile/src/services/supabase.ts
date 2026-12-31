import AsyncStorage from "@react-native-async-storage/async-storage"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@workspace/shared/types"
import * as SecureStore from "expo-secure-store"
import { AppState, Platform } from "react-native"

import { createSecureSessionStorage } from "@/services/secure-session-storage"

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error(
    "Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Copy apps/mobile/.env.example to apps/mobile/.env."
  )
}

/** Encrypted by the phone, and never copied to a backup or a new phone. */
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}

const sessionStorage = createSecureSessionStorage(
  {
    getItem: (key) => SecureStore.getItemAsync(key, SECURE_OPTIONS),
    setItem: (key, value) =>
      SecureStore.setItemAsync(key, value, SECURE_OPTIONS),
    removeItem: (key) => SecureStore.deleteItemAsync(key, SECURE_OPTIONS),
  },
  AsyncStorage
)

/**
 * The app's only Supabase client: the public anon key, with RLS doing the
 * protecting. Same project as the website, so one account works on both.
 * The session is kept encrypted on the device and refreshed while the app is open.
 */
export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    ...(Platform.OS !== "web" ? { storage: sessionStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

// Refresh tokens only while the app is in the foreground (registered once).
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh()
    else supabase.auth.stopAutoRefresh()
  })
}
