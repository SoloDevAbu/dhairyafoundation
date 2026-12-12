import { router } from "expo-router"
import { Ambulance, Phone, Share2, Star } from "lucide-react-native"
import { Alert, Linking, Share, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Avatar, Badge, Button, Card } from "@/components/ui"
import { AMBULANCE_TYPE_LABELS } from "@/features/ambulance/ambulance-types"
import { etaMinutes } from "@/features/ambulance/geo"
import { MOCK_DESTINATION } from "@/features/ambulance/mock-ambulances"
import { useTrip } from "@/features/ambulance/trip-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Ambulance Assigned: opens by itself when a driver accepts the booking.
 * Shows the trip-start OTP, driver + vehicle, and the route. Mock data.
 */
export default function AmbulanceAssignedScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { state, pickup } = useTrip()
  const track = () => router.navigate("/trip")

  if (state.status === "in_progress") {
    return (
      <ScreenContainer
        header={
          <ScreenHeader
            title="Ambulance Assigned"
            subtitle={`#${state.bookingId}`}
          />
        }
        footer={
          <Button
            label="Open Live Tracking"
            onPress={() => router.replace("/trip-tracking")}
          />
        }
      >
        <Card>
          <Text style={styles.title}>OTP verified, trip started</Text>
          <Text style={styles.muted}>
            The patient is on the way to {state.hospital.name}.
          </Text>
        </Card>
      </ScreenContainer>
    )
  }

  if (state.status !== "accepted" && state.status !== "arrived_at_pickup") {
    return (
      <ScreenContainer
        header={<ScreenHeader title="Ambulance Assigned" />}
        footer={
          <Button
            label="Book Ambulance"
            onPress={() => router.navigate("/home")}
          />
        }
      >
        <Card>
          <Text style={styles.title}>No active ambulance</Text>
          <Text style={styles.muted}>
            This trip has ended or was cancelled.
          </Text>
        </Card>
      </ScreenContainer>
    )
  }

  const { driver, otp, bookingId } = state
  const arrived = state.status === "arrived_at_pickup"
  const eta = etaMinutes(state.remainingKm)
  const typeLabel = AMBULANCE_TYPE_LABELS[driver.type]
  const role =
    driver.type === "advanced_life_support"
      ? "Verified Paramedic & Driver"
      : "Verified Driver"

  const share = async () => {
    const { latitude, longitude } = state.driverPosition
    try {
      await Share.share({
        message: `I'm in an ambulance trip with DHAIRYA HELPLINE (#${bookingId}). Vehicle ${driver.vehicleNumber}, driver ${driver.driverName}. Live location: https://maps.google.com/?q=${latitude},${longitude}`,
      })
    } catch {
      Alert.alert("Could not share", "Please try again.")
    }
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Ambulance Assigned"
          subtitle={`#${bookingId}`}
          right={
            <Badge
              tone="success"
              label={
                arrived ? "Arrived" : `${eta} min${eta === 1 ? "" : "s"} away`
              }
            />
          }
        />
      }
      footer={<Button label="Track Live Ambulance" onPress={track} />}
    >
      <View style={styles.banner}>
        <View style={styles.bannerIcon}>
          <Ambulance size={18} color={colors.primaryForeground} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.bannerTitle}>
            {arrived ? "Your ambulance has arrived" : "Driver is on the way"}
          </Text>
          <Text style={styles.bannerText}>
            {arrived
              ? "Meet the driver at your pickup point and tell them the OTP."
              : `${typeLabel} ambulance is coming to your pickup point.`}
          </Text>
        </View>
      </View>

      <Card style={styles.otpCard}>
        <View style={styles.flex}>
          <Text style={styles.label}>Trip Start OTP</Text>
          <Text style={styles.muted}>Share with driver on arrival</Text>
        </View>
        <View
          style={styles.otpRow}
          accessible
          accessibilityLabel={`Trip start OTP ${otp.split("").join(" ")}`}
        >
          {otp.split("").map((d, i) => (
            <View key={i} style={styles.otpCell}>
              <Text style={styles.otpDigit}>{d}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <View style={styles.row}>
          <Avatar name={driver.driverName} size={44} />
          <View style={styles.flex}>
            <View style={styles.row}>
              <Text style={styles.name}>{driver.driverName}</Text>
              <View style={styles.rating}>
                <Text style={styles.ratingText}>
                  {driver.rating.toFixed(1)}
                </Text>
                <Star size={11} color={colors.warning} fill={colors.warning} />
              </View>
            </View>
            <Text style={styles.muted}>
              {role} · {driver.trips}+ trips
            </Text>
          </View>
        </View>

        <View style={styles.details}>
          <View style={styles.flex}>
            <Text style={styles.detailLabel}>Vehicle Number</Text>
            <Text style={styles.plate}>{driver.vehicleNumber}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.detailLabel}>Ambulance Type</Text>
            <Text style={styles.detailValue}>{typeLabel}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <Button
            label="Call Driver"
            icon={<Phone size={18} color={colors.primaryForeground} />}
            onPress={() => Linking.openURL(`tel:${driver.driverPhone}`)}
            style={styles.flex}
          />
          <Button
            label="Share Live Trip"
            variant="secondary"
            icon={<Share2 size={18} color={colors.foreground} />}
            onPress={share}
            style={styles.flex}
          />
        </View>
      </Card>

      <Card style={styles.route}>
        <Text style={styles.label}>Trip Route</Text>
        <View style={styles.row}>
          <View style={[styles.dot, styles.dotFrom]} />
          <Text style={styles.routeText}>
            {pickup?.label ?? "Your pickup point"}
          </Text>
        </View>
        <View style={styles.row}>
          <View style={[styles.dot, styles.dotTo]} />
          <Text style={[styles.routeText, styles.bold]}>
            {MOCK_DESTINATION}
          </Text>
        </View>
      </Card>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  bold: { fontFamily: fonts.bodySemi, color: colors.foreground },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    backgroundColor: colors.successSoft,
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.successText,
  },
  bannerText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.successText,
  },
  otpCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  otpRow: { flexDirection: "row", gap: 6 },
  otpCell: {
    width: 40,
    height: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blush,
    alignItems: "center",
    justifyContent: "center",
  },
  otpDigit: { fontFamily: fonts.mono, fontSize: 20, color: colors.foreground },
  rating: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  ratingText: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.foreground,
  },
  details: {
    flexDirection: "row",
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blush,
  },
  detailLabel: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  plate: { fontFamily: fonts.mono, fontSize: 15, color: colors.foreground },
  detailValue: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.foreground,
  },
  route: { gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotFrom: { backgroundColor: colors.success },
  dotTo: { backgroundColor: colors.primary },
  routeText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
  },
}))
