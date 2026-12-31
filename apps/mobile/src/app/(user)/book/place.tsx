import * as Location from "expo-location"
import { router, useLocalSearchParams } from "expo-router"
import { Building2, Hospital, LocateFixed, MapPin, Search } from "lucide-react-native"
import { useMemo, useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Input, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { PLACES } from "@/features/booking/catalog"
import type { Place } from "@/features/booking/types"
import { distanceKm, formatKm } from "@/features/maps/geo"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const ICONS = { hospital: Hospital, city: Building2, place: MapPin }

/**
 * Search a pickup or a drop (hospital / city). Common
 * places first; anything else is looked up with the phone's own address search.
 */
export default function PlaceSearchScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { mode } = useLocalSearchParams<{ mode?: "pickup" | "drop" }>()
  const isPickup = mode === "pickup"
  const { pickup, locate, setPickup, setDestination } = useBooking()
  const [query, setQuery] = useState("")
  const [searching, setSearching] = useState(false)
  const [notFound, setNotFound] = useState(false)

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

  const findAddress = async () => {
    const text = query.trim()
    if (text.length < 3 || searching) return
    setSearching(true)
    setNotFound(false)
    const [hit] = await Location.geocodeAsync(
      /maharashtra|india/i.test(text) ? text : `${text}, Maharashtra, India`
    ).catch(() => [])
    setSearching(false)
    if (!hit) {
      setNotFound(true)
      return
    }
    choose({
      id: `address-${text}`,
      name: text,
      detail: "Searched address",
      coords: { latitude: hit.latitude, longitude: hit.longitude },
      kind: "place",
    })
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
        onChangeText={(t) => {
          setQuery(t)
          setNotFound(false)
        }}
        onSubmitEditing={findAddress}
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

        {query.trim().length >= 3 ? (
          <PressableArea
            onPress={findAddress}
            disabled={searching}
            style={styles.row}
            accessibilityRole="button"
          >
            <View style={styles.icon}>
              {searching ? (
                <ActivityIndicator color={colors.primary} size="small" />
              ) : (
                <MapPin size={18} color={colors.primary} />
              )}
            </View>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>
                Find “{query.trim()}” on the map
              </Text>
              <Text style={styles.detail}>
                {notFound
                  ? "Not found. Add the area or city name and try again."
                  : "Any address, hospital or village"}
              </Text>
            </View>
          </PressableArea>
        ) : null}

        {results.length === 0 ? (
          <Text style={styles.empty}>
            Not in our list. Use the map search above.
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
