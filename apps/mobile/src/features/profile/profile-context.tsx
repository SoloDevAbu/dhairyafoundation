import AsyncStorage from "@react-native-async-storage/async-storage"
import type { BloodGroup } from "@workspace/shared/constants"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

export type ThemeMode = "light" | "dark" | "system"
export type Language = "en" | "mr" | "hi"

export type Profile = {
  fullName: string
  /** 10-digit Indian mobile, no +91. */
  phone: string
  bloodGroup?: BloodGroup
  city: string
  /** Optional 10-digit Indian mobile. */
  emergencyContact: string
  photoUri?: string
}

export type Settings = {
  themeMode: ThemeMode
  bloodAlerts: boolean
  rideUpdates: boolean
  language: Language
}

/** Mock signed-in user until auth is wired to Supabase. */
const DEFAULT_PROFILE: Profile = {
  fullName: "Raj Sharma",
  phone: "9876543210",
  bloodGroup: "O+",
  city: "Yavatmal, Maharashtra",
  emergencyContact: "",
}

const DEFAULT_SETTINGS: Settings = {
  themeMode: "system",
  bloodAlerts: true,
  rideUpdates: true,
  language: "en",
}

const PROFILE_KEY = "dhairya:profile:v1"
const SETTINGS_KEY = "dhairya:settings:v1"

type ProfileContextValue = {
  profile: Profile
  settings: Settings
  saveProfile: (p: Profile) => Promise<void>
  updateSettings: (patch: Partial<Settings>) => void
  clear: () => Promise<void>
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

/** Profile + app settings, saved on the device (mock phase: no backend). */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)

  useEffect(() => {
    AsyncStorage.multiGet([PROFILE_KEY, SETTINGS_KEY])
      .then(([[, p], [, s]]) => {
        if (p) setProfile({ ...DEFAULT_PROFILE, ...JSON.parse(p) })
        if (s) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(s) })
      })
      .catch(() => undefined)
  }, [])

  const saveProfile = useCallback(async (p: Profile) => {
    setProfile(p)
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(p))
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(
        () => undefined
      )
      return next
    })
  }, [])

  const clear = useCallback(async () => {
    await AsyncStorage.multiRemove([PROFILE_KEY, SETTINGS_KEY])
    setProfile(DEFAULT_PROFILE)
    setSettings(DEFAULT_SETTINGS)
  }, [])

  const value = useMemo(
    () => ({ profile, settings, saveProfile, updateSettings, clear }),
    [profile, settings, saveProfile, updateSettings, clear]
  )

  return (
    <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
  )
}

export function useProfile() {
  const ctx = useContext(ProfileContext)
  if (!ctx) throw new Error("useProfile must be used inside <ProfileProvider>")
  return ctx
}

/** "98765 43210" */
export const formatPhone = (p: string) =>
  p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p
