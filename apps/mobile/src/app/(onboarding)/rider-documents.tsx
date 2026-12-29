import { otpRequestSchema } from "@workspace/shared/schemas"
import { Redirect, router } from "expo-router"
import { BellOff, Clock, Lock, ShieldCheck, TriangleAlert } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { ConfirmSheet, ScreenContainer, ScreenHeader } from "@/components/common"
import {
  Button,
  Card,
  Checkbox,
  ChipGroup,
  Input,
  Select,
} from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { CATEGORY_HINTS, CATEGORY_LABELS } from "@/features/booking/catalog"
import { ratePerKm } from "@/features/booking/fare"
import type { AmbulanceCategory } from "@/features/booking/types"
import { useApplication } from "@/features/rider/application-context"
import { DocumentCard } from "@/features/rider/document-card"
import {
  AMBULANCE_PHOTO,
  PORTRAIT,
  REQUIRED_DOCUMENTS,
} from "@/features/rider/documents"
import { pickDocument, type UploadSource } from "@/features/rider/pick-document"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import type { ApiResult } from "@/services/api"
import {
  type DriverApplication,
  type KycType,
  type PickedFile,
  saveAmbulance,
  submitApplication,
  uploadAmbulancePhoto,
  uploadDocument,
  uploadPortrait,
} from "@/services/driver-application"

const CATEGORIES: AmbulanceCategory[] = ["basic", "medium", "advanced"]

type Slot = KycType | "portrait" | "ambulance_photo"

const validPhone = (p: string) =>
  otpRequestSchema.shape.phone.safeParse(p).success
const tenDigits = (e164: string | null | undefined) =>
  (e164 ?? "").replace(/^\+91/, "")

/**
 * Driver application: your details, ambulance, photos and documents, then one
 * submission to the NGO. Opened for a new driver, or from Verification Status
 * to fix what was rejected.
 */
export default function RiderDocumentsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { data, error, reload } = useApplication()

  if (!data) {
    return (
      <ScreenContainer header={<ScreenHeader title="Driver Application" />}>
        {error ? (
          <>
            <Text style={styles.body}>{error.message}</Text>
            <Button label="Try Again" onPress={reload} />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    )
  }
  // Nothing can change while the NGO is checking it.
  if (data.application?.status === "pending")
    return <Redirect href="/rider-verification" />
  return <ApplicationForm data={data} />
}

function ApplicationForm({ data }: { data: DriverApplication }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { userId, reload } = useApplication()
  const { context, refresh } = useAuth()
  const profile = context?.profile
  const saved = data.ambulance
  const savedId = saved?.id

  const [phone, setPhone] = useState(
    tenDigits(profile?.phone ?? data.application?.phone)
  )
  const [emergency, setEmergency] = useState(
    tenDigits(data.application?.emergencyPhone)
  )
  const [licence, setLicence] = useState(data.licenceNumber)
  const [cityId, setCityId] = useState(data.application?.cityId ?? undefined)
  const [rate, setRate] = useState(
    data.ratePaisePerKm ? String(data.ratePaisePerKm / 100) : ""
  )

  const [number, setNumber] = useState(saved?.registrationNumber ?? "")
  const [model, setModel] = useState(saved?.model ?? "")
  const [category, setCategory] = useState(saved?.category)
  const [facilityIds, setFacilityIds] = useState(saved?.facilityIds ?? [])
  const [savingVehicle, setSavingVehicle] = useState(false)

  const [busy, setBusy] = useState<Slot>()
  const [errors, setErrors] = useState<Partial<Record<Slot, string>>>({})
  const [previews, setPreviews] = useState<Partial<Record<Slot, PickedFile>>>(
    {}
  )
  const [submitting, setSubmitting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const approved = context?.rider?.approval_status === "approved"
  const rejected = data.application?.status === "rejected"

  const vehicleChanged =
    !saved ||
    saved.registrationNumber !== number.trim().toUpperCase() ||
    saved.model !== model.trim() ||
    saved.category !== category ||
    [...saved.facilityIds].sort().join() !== [...facilityIds].sort().join()
  const vehicleReady =
    /^[A-Z0-9 -]{4,20}$/i.test(number.trim()) &&
    model.trim().length >= 2 &&
    category !== undefined
  const vehicleSaved = !vehicleChanged && saved?.status !== "rejected"

  const rateOk = /^\d+(\.\d{1,2})?$/.test(rate.trim()) && Number(rate) > 0
  const usable = (status: string) =>
    status === "pending" || status === "verified"

  const missing = [
    !validPhone(phone) && "Mobile Number",
    emergency !== "" && !validPhone(emergency) && "Emergency Contact",
    licence.trim().length < 5 && "Licence Number",
    !cityId && "Service City",
    !rateOk && "Rate per km",
    !vehicleSaved && "Ambulance Details",
    !usable(data.portrait.status) && PORTRAIT.title,
    !usable(data.ambulancePhoto.status) && AMBULANCE_PHOTO.title,
    ...REQUIRED_DOCUMENTS.map(
      (d) => !usable(data.documents[d.type].status) && d.title
    ),
  ].filter((m): m is string => m !== false)

  const upload = async (
    slot: Slot,
    source: UploadSource,
    send: (file: PickedFile) => Promise<ApiResult<unknown>>
  ) => {
    setBusy(slot)
    let problem: string | undefined
    try {
      const { file, error } = await pickDocument(source, slot === "portrait")
      problem = error
      if (file) {
        const result = await send(file)
        if (result.ok) {
          setPreviews((p) => ({ ...p, [slot]: file }))
          await reload()
        } else {
          problem = result.message
        }
      }
    } catch {
      problem = "Couldn't open the file. Please try again."
    }
    setErrors((e) => ({ ...e, [slot]: problem }))
    setBusy(undefined)
  }

  const saveVehicle = async () => {
    if (!category) return
    setSavingVehicle(true)
    const result = await saveAmbulance(
      { registrationNumber: number, model, category, facilityIds },
      saved?.id
    )
    await reload()
    setSavingVehicle(false)
    if (!result.ok) showAlert("Ambulance not saved", result.message)
  }

  const send = async () => {
    if (!cityId) return
    setSubmitError(null)
    setSubmitting(true)
    const result = await submitApplication(
      {
        fullName: profile?.full_name ?? "",
        phone,
        email: profile?.email ?? null,
        emergencyPhone: emergency,
        licenceNumber: licence,
        cityId,
        ratePaisePerKm: Math.round(Number(rate) * 100),
      },
      data
    )
    await Promise.all([reload(), refresh()])
    setSubmitting(false)
    if (!result.ok) {
      setSubmitError(result.message)
      return
    }
    setConfirming(false)
    router.replace("/rider-verification")
  }

  const onSubmit = () => {
    setSubmitError(null)
    setConfirming(true)
  }

  const onBack = () => {
    if (router.canGoBack()) return router.back()
    showAlert(
      "Finish later?",
      "Your uploads and ambulance are saved. Other details must be typed again.",
      [
        { text: "Stay", style: "cancel" },
        { text: "Book an Ambulance", onPress: () => router.replace("/home") },
      ]
    )
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Driver Application"
          subtitle={
            missing.length === 0
              ? "Everything is ready to send"
              : `${missing.length} thing${missing.length === 1 ? "" : "s"} left`
          }
          onBack={onBack}
        />
      }
      footer={
        <View style={styles.footer}>
          {missing.length > 0 && (
            <Text style={styles.footerNote} numberOfLines={2}>
              Still needed: {missing.join(", ")}
            </Text>
          )}
          <Button
            label={rejected ? "Resubmit for Verification" : "Submit for Verification"}
            onPress={onSubmit}
            disabled={missing.length > 0 || busy !== undefined || savingVehicle}
          />
        </View>
      }
    >
      <ConfirmSheet
        visible={confirming}
        icon={ShieldCheck}
        title="Send for verification?"
        message="Check these details once before you send them to the NGO."
        details={[
          { label: "Mobile Number", value: `+91 ${phone}` },
          {
            label: "Service City",
            value: data.cities.find((c) => c.id === cityId)?.label ?? "—",
          },
          { label: "Your Rate", value: ratePerKm(Number(rate) * 100) },
          { label: "Vehicle Number", value: number.trim().toUpperCase() },
        ]}
        notes={[
          { icon: Clock, text: "Checking usually takes 24–48 hours." },
          {
            icon: Lock,
            text: "You can't change your details while they are being checked.",
          },
          ...(approved
            ? [
                {
                  icon: BellOff,
                  text: "New requests stay off until the NGO finishes checking.",
                },
              ]
            : []),
        ]}
        confirmLabel={submitError ? "Try Again" : "Submit"}
        onConfirm={send}
        onCancel={() => setConfirming(false)}
        loading={submitting}
        error={submitError}
      />

      <Card style={styles.intro}>
        <View style={styles.introRow}>
          <ShieldCheck size={24} color={colors.primary} />
          <Text style={styles.introTitle}>Required to drive with Dhairya</Text>
        </View>
        <Text style={styles.body}>
          The NGO checks every detail before you can receive ambulance requests.
        </Text>
        <Text style={styles.meta}>
          Files: JPG, PNG, WebP or PDF · max 5 MB each · clear and readable
        </Text>
      </Card>

      {approved ? (
        <View style={styles.alert} accessibilityRole="alert">
          <TriangleAlert size={20} color={colors.destructive} />
          <Text style={styles.alertText}>
            If you change your ambulance, photos or documents, new requests stop
            until the NGO checks them again.
          </Text>
        </View>
      ) : null}
      {rejected ? (
        <View style={styles.alert} accessibilityRole="alert">
          <TriangleAlert size={20} color={colors.destructive} />
          <Text style={styles.alertText}>
            {data.application?.reason ??
              "Some details were rejected. Fix them and submit again."}
          </Text>
        </View>
      ) : null}

      <Card>
        <Text style={styles.sectionTitle}>Your Details</Text>
        <Input
          label="Mobile Number"
          required
          prefix="+91"
          mono
          value={phone}
          onChangeText={(t) => setPhone(t.replace(/\D/g, "").slice(0, 10))}
          keyboardType="number-pad"
          error={
            phone.length === 10 && !validPhone(phone)
              ? "Enter a valid mobile number."
              : undefined
          }
        />
        <Input
          label="Emergency Contact (optional)"
          prefix="+91"
          mono
          value={emergency}
          onChangeText={(t) => setEmergency(t.replace(/\D/g, "").slice(0, 10))}
          keyboardType="number-pad"
        />
        <Input
          label="Driving Licence Number"
          required
          mono
          value={licence}
          onChangeText={setLicence}
          autoCapitalize="characters"
          maxLength={30}
        />
        {data.cities.length > 0 ? (
          <Select
            label="Service City"
            placeholder="Choose your city"
            options={data.cities.map((c) => c.id)}
            labels={Object.fromEntries(data.cities.map((c) => [c.id, c.label]))}
            value={cityId}
            onChange={setCityId}
          />
        ) : (
          <Text style={styles.error}>
            No service city is open yet. Please call the helpline.
          </Text>
        )}
        <Input
          label="Your Rate (₹ per km)"
          required
          mono
          value={rate}
          onChangeText={setRate}
          keyboardType="decimal-pad"
          placeholder="e.g. 20"
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Your Ambulance</Text>
        {saved?.status === "rejected" ? (
          <Text style={styles.error}>
            Rejected: {saved.reason ?? "please check the details."} Correct it
            and save again.
          </Text>
        ) : null}
        <Input
          label="Vehicle Number"
          required
          mono
          value={number}
          onChangeText={setNumber}
          autoCapitalize="characters"
          placeholder="MH 29 AB 1234"
          maxLength={20}
        />
        <Input
          label="Vehicle Model"
          required
          value={model}
          onChangeText={setModel}
          placeholder="e.g. Force Traveller"
          maxLength={120}
        />
        <Text style={styles.fieldLabel}>Type</Text>
        <ChipGroup
          options={CATEGORIES}
          labels={CATEGORY_LABELS}
          columns={3}
          value={category}
          onChange={setCategory}
          accessibilityLabel="Ambulance type"
        />
        {category ? (
          <Text style={styles.meta}>{CATEGORY_HINTS[category]}</Text>
        ) : null}
        {data.facilities.length > 0 ? (
          <>
            <Text style={styles.fieldLabel}>Facilities in the vehicle</Text>
            {data.facilities.map((f) => (
              <Checkbox
                key={f.id}
                label={f.label}
                checked={facilityIds.includes(f.id)}
                onChange={(on) =>
                  setFacilityIds((ids) =>
                    on ? [...ids, f.id] : ids.filter((x) => x !== f.id)
                  )
                }
              />
            ))}
          </>
        ) : null}
        <Button
          label={vehicleSaved ? "Ambulance Saved" : "Save Ambulance"}
          variant="secondary"
          loading={savingVehicle}
          disabled={vehicleSaved || !vehicleReady}
          onPress={saveVehicle}
        />
      </Card>

      <View style={styles.list}>
        <Text style={styles.sectionTitle}>Photos users see</Text>
        <DocumentCard
          doc={PORTRAIT}
          value={data.portrait}
          preview={previews.portrait}
          busy={busy === "portrait"}
          error={errors.portrait}
          onPick={(source) => upload("portrait", source, uploadPortrait)}
        />
        <DocumentCard
          doc={AMBULANCE_PHOTO}
          value={data.ambulancePhoto}
          preview={previews.ambulance_photo}
          busy={busy === "ambulance_photo"}
          disabledText={saved ? undefined : "Save your ambulance first."}
          error={errors.ambulance_photo}
          onPick={(source) =>
            upload("ambulance_photo", source, (file) =>
              uploadAmbulancePhoto(savedId!, file)
            )
          }
        />
      </View>

      <View style={styles.list}>
        <Text style={styles.sectionTitle}>Documents</Text>
        {REQUIRED_DOCUMENTS.map((doc) => (
          <DocumentCard
            key={doc.type}
            doc={doc}
            value={data.documents[doc.type]}
            preview={previews[doc.type]}
            busy={busy === doc.type}
            error={errors[doc.type]}
            onPick={(source) =>
              upload(doc.type, source, (file) =>
                uploadDocument(userId!, doc.type, file)
              )
            }
          />
        ))}
      </View>

      <View style={styles.privacy}>
        <Lock size={16} color={colors.mutedForeground} />
        <Text style={styles.meta}>
          Documents are private: only Dhairya Foundation admins can open them.
        </Text>
      </View>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  intro: { backgroundColor: colors.blush, gap: 12 },
  introRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  introTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
    flex: 1,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
    flex: 1,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  alert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.destructive,
    backgroundColor: colors.card,
  },
  alertText: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
  list: { gap: 12 },
  sectionTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  fieldLabel: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
  },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
  privacy: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  footer: { gap: 8 },
  footerNote: {
    fontFamily: fonts.body,
    fontSize: 13,
    textAlign: "center",
    color: colors.mutedForeground,
  },
}))
