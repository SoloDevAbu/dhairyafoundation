import { router, useLocalSearchParams } from "expo-router"
import { Building2, Hospital, LocateFixed, MapPin, Search } from "lucide-react-native"
import { useMemo, useState } from "react"
import { Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Input, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { PLACES } from "@/features/booking/catalog"
import type { Place } from "@/features/booking/types"
import { distanceKm, formatKm } from "@/features/maps/geo"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const ICONS = { hospital: Hospital, city: Building2, place: MapPin }

/** Search a pickup or a drop (hospital / city). Mock list until places search is wired. */
export default function PlaceSearchScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { mode } = useLocalSearchParams<{ mode?: "pickup" | "drop" }>()
  const isPickup = mode === "pickup"
  const { pickup, locate, setPickup, setDestination } = useBooking()
  const [query, setQuery] = useState("")

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = PLACES.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.detail.toLowerCase().includes(q)
    )
    if (!pickup) return list.map((p) => ({ p, km: null as number | null }))
    return list
      .map((p) => ({ p, km: distanceKm(pickup.coords, p.coords) as number | null }))
      .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
  }, [query, pickup])

  const choose = (place: Place) => {
    if (isPickup) setPickup(place)
    else setDestination(place)
    router.back()
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title={isPickup ? "Pickup location" : "Where to?"}
          subtitle={isPickup ? "Where should the ambulance come?" : "Hospital, clinic or city"}
        />
      }
    >
      <Input
        placeholder={isPickup ? "Search pickup area" : "Search hospital or city"}
        value={query}
        onChangeText={setQuery}
        autoFocus
        returnKeyType="search"
        right={<Search size={18} color={colors.mutedForeground} />}
        accessibilityLabel="Search places"
      />

      <View style={styles.list}>
        {isPickup ? (
          <PressableArea
            onPress={() => {
              locate()
              router.back()
            }}
            style={styles.row}
            accessibilityRole="button"
          >
            <View style={[styles.icon, styles.iconGreen]}>
              <LocateFixed size={18} color={colors.successText} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.name}>Use my current location</Text>
              <Text style={styles.detail}>GPS pickup pin</Text>
            </View>
          </PressableArea>
        ) : null}

        {results.length === 0 ? (
          <Text style={styles.empty}>
            No match. Try a hospital name or your city.
          </Text>
        ) : (
          results.map(({ p, km }) => {
            const Icon = ICONS[p.kind]
            return (
              <PressableArea
                key={p.id}
                onPress={() => choose(p)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${p.detail}`}
              >
                <View style={styles.icon}>
                  <Icon size={18} color={colors.primary} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={styles.detail} numberOfLines={1}>
                    {p.detail}
                  </Text>
                </View>
                {km !== null ? <Text style={styles.km}>{formatKm(km)}</Text> : null}
              </PressableArea>
            )
          })
        )}
      </View>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  list: { gap: 2, marginTop: -8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  iconGreen: { backgroundColor: colors.successSoft },
  flex: { flex: 1 },
  name: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  detail: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
  km: { fontFamily: fonts.mono, fontSize: 12, color: colors.mutedForeground },
  empty: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
    paddingVertical: 24,
    textAlign: "center",
  },
}))
