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

import { useAuth } from "@/features/auth/auth-context"
import { useLoad } from "@/lib/use-load"
import type { ApiResult } from "@/services/api"
import { avatarUrl, updateMyProfile, uploadAvatar } from "@/services/profile"

export type ThemeMode = "light" | "dark" | "system"
export type Language = "en" | "mr" | "hi"

/** Details the database has no place for yet: kept on this phone only. */
type LocalDetails = {
  bloodGroup?: BloodGroup
  city: string
  /** Optional 10-digit Indian mobile. */
  emergencyContact: string
}

export type Profile = LocalDetails & {
  fullName: string
  /** 10-digit Indian mobile, no +91. Empty when the account has none. */
  phone: string
  email: string
  bloodAlerts: boolean
  photoUri?: string
}

export type PickedPhoto = { uri: string; mimeType: string }

export type Settings = {
  themeMode: ThemeMode
  rideUpdates: boolean
  language: Language
}

const NO_DETAILS: LocalDetails = { city: "", emergencyContact: "" }

const DEFAULT_SETTINGS: Settings = {
  themeMode: "system",
  rideUpdates: true,
  language: "en",
}

const SETTINGS_KEY = "dhairya:settings:v1"
/** One entry per account, so people sharing a phone never see each other's. */
const detailsKey = (userId: string) => `dhairya:profile:v2:${userId}`

const SIGNED_OUT = {
  ok: false,
  code: "AUTH_REQUIRED",
  message: "Please sign in again to continue.",
} as const

type ProfileContextValue = {
  profile: Profile
  settings: Settings
  /** Name and photo go to the account; the other details stay on the phone. */
  saveProfile: (
    p: Profile,
    photo: PickedPhoto | null
  ) => Promise<ApiResult<unknown>>
  setBloodAlerts: (on: boolean) => Promise<ApiResult<unknown>>
  updateSettings: (patch: Partial<Settings>) => void
  clear: () => Promise<void>
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

/** The signed-in user's profile (Supabase) plus settings kept on the device. */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const { context, session, patchProfile } = useAuth()
  const account = context?.profile ?? null
  const userId = session?.user.id ?? null
  const [details, setDetails] = useState<LocalDetails>(NO_DETAILS)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY)
      .then((s) => {
        if (s) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(s) })
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    let active = true
    setDetails(NO_DETAILS)
    if (userId) {
      AsyncStorage.getItem(detailsKey(userId))
        .then((d) => {
          if (active && d) setDetails({ ...NO_DETAILS, ...JSON.parse(d) })
        })
        .catch(() => undefined)
    }
    return () => {
      active = false
    }
  }, [userId])

  const savedPhoto = account?.avatar_url ?? null
  const { data: photoUri } = useLoad(savedPhoto, () => avatarUrl(savedPhoto!))

  const profile = useMemo<Profile>(
    () => ({
      ...details,
      fullName: account?.full_name ?? "",
      phone: account?.phone?.replace("+91", "") ?? "",
      email: account?.email ?? "",
      bloodAlerts: account?.blood_alert_opt_in ?? false,
      photoUri: photoUri ?? undefined,
    }),
    [details, account, photoUri]
  )

  const saveProfile = useCallback(
    async (p: Profile, photo: PickedPhoto | null) => {
      if (!userId) return SIGNED_OUT
      let path: string | undefined
      if (photo) {
        const uploaded = await uploadAvatar(userId, photo)
        if (!uploaded.ok) return uploaded
        path = uploaded.data
      }
      const saved = await updateMyProfile(userId, {
        full_name: p.fullName,
        ...(path ? { avatar_url: path } : {}),
      })
      if (!saved.ok) return saved
      patchProfile(saved.data)

      const next: LocalDetails = {
        bloodGroup: p.bloodGroup,
        city: p.city,
        emergencyContact: p.emergencyContact,
      }
      setDetails(next)
      await AsyncStorage.setItem(
        detailsKey(userId),
        JSON.stringify(next)
      ).catch(() => undefined)
      return saved
    },
    [userId, patchProfile]
  )

  const setBloodAlerts = useCallback(
    async (on: boolean) => {
      if (!userId) return SIGNED_OUT
      const saved = await updateMyProfile(userId, { blood_alert_opt_in: on })
      if (saved.ok) patchProfile(saved.data)
      return saved
    },
    [userId, patchProfile]
  )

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
    await AsyncStorage.multiRemove([
      SETTINGS_KEY,
      ...(userId ? [detailsKey(userId)] : []),
    ])
    setDetails(NO_DETAILS)
    setSettings(DEFAULT_SETTINGS)
  }, [userId])

  const value = useMemo(
    () => ({
      profile,
      settings,
      saveProfile,
      setBloodAlerts,
      updateSettings,
      clear,
    }),
    [profile, settings, saveProfile, setBloodAlerts, updateSettings, clear]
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
