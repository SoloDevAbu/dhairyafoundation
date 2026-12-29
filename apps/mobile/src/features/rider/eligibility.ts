import { router } from "expo-router"

import { type AlertButton, showAlert } from "@/lib/app-alert"

type Block = {
  text: string
  /** `application` = the driver fixes it in the application. */
  fix?: "application" | "hours" | "dues"
}

/** What each server reason for "no requests" means, and where to fix it. */
export const BLOCK_TEXT: Record<string, Block> = {
  DRIVER_NOT_APPROVED: { text: "The NGO has not approved your account yet." },
  KYC_DOCUMENTS_INCOMPLETE: {
    text: "Some documents are missing or still being checked.",
    fix: "application",
  },
  PORTRAIT_NOT_APPROVED: {
    text: "Your profile photo is missing or still being checked.",
    fix: "application",
  },
  AMBULANCE_NOT_APPROVED: {
    text: "Your ambulance is not added or still being checked.",
    fix: "application",
  },
  AMBULANCE_PHOTO_NOT_APPROVED: {
    text: "Your ambulance photo is missing or still being checked.",
    fix: "application",
  },
  FACILITIES_NOT_VERIFIED: {
    text: "The NGO is still checking your ambulance facilities.",
  },
  SERVICE_CITY_NOT_APPROVED: {
    text: "Your service city is not chosen or not approved yet.",
    fix: "application",
  },
  RATE_NOT_SET: { text: "Set your rate per km on the Today tab." },
  WORKING_HOURS_NOT_CONFIGURED: {
    text: "Add working hours in Calendar so users can book you.",
    fix: "hours",
  },
  COMMISSION_DUES_LIMIT_REACHED: {
    text: "Pay your NGO commission dues to get new requests.",
    fix: "dues",
  },
  REQUESTS_DISABLED: {
    text: "Requests are off. Turn them on in the header to get new requests.",
  },
}

/** Says why requests can't be turned on, with a button to each fix. */
export function showRequestsBlocked(codes: string[], fallback: string) {
  const blocks = codes
    .filter((c) => c !== "REQUESTS_DISABLED")
    .flatMap((c) => BLOCK_TEXT[c] ?? [])
  const has = (fix: Block["fix"]) => blocks.some((b) => b.fix === fix)
  const actions: AlertButton[] = [
    ...(has("hours")
      ? [{ text: "Set Hours", onPress: () => router.navigate("/calendar") }]
      : []),
    ...(has("dues")
      ? [
          {
            text: "Pay Commission",
            onPress: () => router.push("/pay-commission"),
          },
        ]
      : []),
    ...(has("application")
      ? [
          {
            text: "My Application",
            onPress: () => router.push("/rider-verification"),
          },
        ]
      : []),
  ]
  showAlert(
    "Requests are still off",
    blocks.length > 1
      ? blocks.map((b) => `• ${b.text}`).join("\n")
      : (blocks[0]?.text ?? fallback),
    actions.length > 0
      ? [{ text: "Not Now", style: "cancel" }, ...actions]
      : undefined,
    "error"
  )
}
