import {
  CircleCheck,
  Hospital,
  Navigation,
  Phone,
} from "lucide-react-native"
import { Linking, Text, View } from "react-native"

import { Badge, Button, Card } from "@/components/ui"
import {
  type DonorAlert,
  type DonorAnswer,
  sentAgo,
} from "@/features/blood/donor-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** One alert with the donor's answer. `saving` = the answer being sent. */
export function DonorAlertView({
  alert,
  saving,
  onAnswer,
}: {
  alert: DonorAlert
  saving: DonorAnswer | null
  onAnswer: (answer: DonorAnswer) => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const d = alert.details

  return (
    <>
      <Card>
        <View style={styles.between}>
          <Badge label={`${alert.bloodGroup} needed`} />
          <Text style={styles.muted}>{sentAgo(alert.sentAt)}</Text>
        </View>
        {d ? (
          <>
            <View style={styles.gap4}>
              <Text style={styles.title} accessibilityRole="header">
                {d.patientName} needs {alert.bloodGroup} blood
              </Text>
              <Text style={styles.muted}>
                {d.units} unit{d.units === 1 ? "" : "s"}
              </Text>
            </View>
            <View style={styles.hospital}>
              <Hospital size={16} color={colors.primary} />
              <Text style={styles.hospitalName}>{d.hospital}</Text>
            </View>
          </>
        ) : (
          <Text style={styles.body}>{alert.text}</Text>
        )}

        {alert.answer === null && (
          <View style={styles.gap8}>
            <Text style={styles.muted}>
              If you say yes, the person who asked and our team will see your
              name. We do not give your phone number to the person who asked.
            </Text>
            <Button
              label="Yes, I Can Donate"
              variant="success"
              loading={saving === "yes"}
              disabled={saving !== null}
              onPress={() => onAnswer("yes")}
            />
            <Button
              label="Not Available Right Now"
              variant="secondary"
              loading={saving === "no"}
              disabled={saving !== null}
              onPress={() => onAnswer("no")}
            />
          </View>
        )}
      </Card>

      {alert.answer === "yes" && (
        <Card>
          <View style={styles.row}>
            <CircleCheck size={22} color={colors.success} />
            <Text style={styles.title}>Thank you!</Text>
          </View>
          <Text style={styles.muted}>
            Your answer is saved. Call first to check that blood is still
            needed, then carry a photo ID to the hospital.
          </Text>
          <View style={styles.gap8}>
            {d && (
              <>
                <Button
                  label="Call Contact"
                  icon={<Phone size={18} color={colors.primaryForeground} />}
                  onPress={() => Linking.openURL(`tel:${d.phone}`)}
                />
                <Button
                  label="Get Directions"
                  variant="outline"
                  icon={<Navigation size={18} color={colors.primary} />}
                  onPress={() =>
                    Linking.openURL(
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.hospital)}`
                    )
                  }
                />
              </>
            )}
            <Button
              label="I can't make it"
              variant="ghost"
              loading={saving === "no"}
              disabled={saving !== null}
              onPress={() => onAnswer("no")}
            />
          </View>
        </Card>
      )}

      {alert.answer === "no" && (
        <Card>
          <Text style={styles.title}>Thanks for letting us know</Text>
          <Text style={styles.muted}>
            You will still get alerts when someone needs your blood group.
          </Text>
          <Button
            label="I can donate now"
            variant="secondary"
            loading={saving === "yes"}
            disabled={saving !== null}
            onPress={() => onAnswer("yes")}
          />
        </Card>
      )}
    </>
  )
}

const useStyles = makeStyles((colors) => ({
  gap4: { gap: 4 },
  gap8: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 20,
    color: colors.foreground,
    flexShrink: 1,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  hospital: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
  },
  hospitalName: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
    flexShrink: 1,
  },
}))
