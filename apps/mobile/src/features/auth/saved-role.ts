import AsyncStorage from "@react-native-async-storage/async-storage"

import type { Role } from "@/features/auth/role-picker"

const KEY = "auth.signed-in-as"

/**
 * Remembers whether this phone signed in as User or Driver, so reopening the
 * app returns to the same side. Only picks the first screen: the server still
 * decides who is a driver. Every sign-in overwrites it.
 */
export async function saveRole(role: Role): Promise<void> {
  // Losing it only means the default first screen next time.
  await AsyncStorage.setItem(KEY, role).catch(() => undefined)
}

/** Null when never saved, e.g. signed in before this was added. */
export async function loadRole(): Promise<Role | null> {
  const value = await AsyncStorage.getItem(KEY).catch(() => null)
  return value === "user" || value === "rider" ? value : null
}
