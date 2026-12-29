import { AVATAR_UPLOAD, BLOOD_GROUPS } from "@workspace/shared/constants"
import { donorPersonalSchema, otpRequestSchema } from "@workspace/shared/schemas"
import * as ImagePicker from "expo-image-picker"
import { router } from "expo-router"
import { Camera } from "lucide-react-native"
import { useState } from "react"
import { Linking, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import {
  Avatar,
  Button,
  Card,
  Input,
  PressableArea,
  Select,
} from "@/components/ui"
import {
  formatPhone,
  type PickedPhoto,
  type Profile,
  useProfile,
} from "@/features/profile/profile-context"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Errors = Partial<Record<keyof Profile, string>>

const first = (r: {
  success: boolean
  error?: { issues: { message: string }[] }
}) => (r.success ? undefined : r.error?.issues[0]?.message)

export default function EditProfileScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { profile, saveProfile } = useProfile()
  const [form, setForm] = useState<Profile>(profile)
  const [photo, setPhoto] = useState<PickedPhoto | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) {
      showAlert(
        "Photos permission needed",
        "Allow photo access to choose a profile picture.",
        perm.canAskAgain
          ? [{ text: "OK" }]
          : [
              { text: "Not now", style: "cancel" },
              { text: "Open Settings", onPress: () => Linking.openSettings() },
            ]
      )
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [AVATAR_UPLOAD.ASPECT_RATIO, AVATAR_UPLOAD.ASPECT_RATIO],
      quality: 0.5,
    })
    const asset = result.canceled ? undefined : result.assets[0]
    if (!asset) return
    if (asset.fileSize && asset.fileSize > AVATAR_UPLOAD.MAX_SOURCE_BYTES) {
      showAlert("Photo too large", "Please choose a photo under 15 MB.")
      return
    }
    setPhoto({ uri: asset.uri, mimeType: asset.mimeType ?? "image/jpeg" })
  }

  const save = async () => {
    const next: Errors = {
      fullName: first(
        donorPersonalSchema.shape.fullName.safeParse(form.fullName)
      ),
      city: form.city.trim().length === 1 ? "Please enter your city." : undefined,
      emergencyContact: form.emergencyContact
        ? first(otpRequestSchema.shape.phone.safeParse(form.emergencyContact))
        : undefined,
    }
    if (form.emergencyContact && form.emergencyContact === profile.phone) {
      next.emergencyContact = "Use someone else's number."
    }
    if (Object.values(next).some(Boolean)) {
      setErrors(next)
      return
    }
    setSaving(true)
    const result = await saveProfile(
      { ...form, fullName: form.fullName.trim(), city: form.city.trim() },
      photo
    )
    setSaving(false)
    if (!result.ok) {
      showAlert("Not saved", result.message)
      return
    }
    router.back()
  }

  return (
    <ScreenContainer header={<ScreenHeader title="Edit Profile" />}>
      <View style={styles.photo}>
        <PressableArea
          onPress={pickPhoto}
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
        >
          <Avatar name={form.fullName} uri={photo?.uri ?? profile.photoUri} size={96} />
          <View style={styles.camera}>
            <Camera size={14} color={colors.primaryForeground} />
          </View>
        </PressableArea>
        <PressableArea onPress={pickPhoto} hitSlop={8}>
          <Text style={styles.link}>Change Profile Photo</Text>
        </PressableArea>
      </View>

      <Card>
        <Input
          label="Full Name"
          value={form.fullName}
          onChangeText={(t) => set("fullName", t)}
          autoComplete="name"
          error={errors.fullName}
        />
        <Input
          label="Mobile Number"
          mono
          value={
            profile.phone ? `+91 ${formatPhone(profile.phone)}` : "Not added"
          }
          editable={false}
          style={styles.readonly}
        />
        <Text style={styles.hint}>
          To change your mobile number, please call the helpline.
        </Text>
      </Card>

      <Card>
        <Text style={styles.section}>Saved on this phone only</Text>
        <Select
          label="Blood Group"
          value={form.bloodGroup}
          options={BLOOD_GROUPS}
          onChange={(g) => set("bloodGroup", g)}
        />
        <Input
          label="City"
          value={form.city}
          onChangeText={(t) => set("city", t)}
          error={errors.city}
        />
        <Input
          label="Emergency Contact"
          prefix="+91"
          mono
          value={form.emergencyContact}
          onChangeText={(t) =>
            set("emergencyContact", t.replace(/\D/g, "").slice(0, 10))
          }
          placeholder="Family member's mobile"
          keyboardType="phone-pad"
          maxLength={10}
          error={errors.emergencyContact}
        />
      </Card>

      <Button label="Save Changes" onPress={save} loading={saving} />
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  section: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  photo: { alignItems: "center", gap: 10 },
  camera: {
    position: "absolute",
    right: 0,
    bottom: 2,
    width: 30,
    height: 30,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  link: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.primary },
  readonly: { color: colors.mutedForeground },
  hint: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: -8,
  },
}))
