import * as DocumentPicker from "expo-document-picker"
import * as ImagePicker from "expo-image-picker"
import { Linking } from "react-native"

import { showAlert } from "@/lib/app-alert"
import type { PickedFile } from "@/services/driver-application"

export type UploadSource = "camera" | "gallery" | "pdf"

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
}
const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? ""

async function askPermission(
  request: () => Promise<{ granted: boolean; canAskAgain: boolean }>,
  what: string
) {
  const perm = await request()
  if (perm.granted) return true
  showAlert(
    `${what} permission needed`,
    `Allow ${what.toLowerCase()} access to upload your documents.`,
    perm.canAskAgain
      ? [{ text: "OK" }]
      : [
          { text: "Not now", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ]
  )
  return false
}

type Picked = { uri: string; name: string; mimeType?: string }

async function pick(
  source: UploadSource,
  face: boolean
): Promise<Picked | undefined> {
  if (source === "pdf") {
    const res = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
    })
    const a = res.canceled ? undefined : res.assets[0]
    return a && { uri: a.uri, name: a.name, mimeType: a.mimeType }
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 0.7,
    allowsEditing: face,
    aspect: face ? [1, 1] : undefined,
    cameraType: face
      ? ImagePicker.CameraType.front
      : ImagePicker.CameraType.back,
  }
  if (source === "camera") {
    if (
      !(await askPermission(ImagePicker.requestCameraPermissionsAsync, "Camera"))
    )
      return
  } else if (
    !(await askPermission(
      ImagePicker.requestMediaLibraryPermissionsAsync,
      "Photos"
    ))
  )
    return
  const res =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options)
  const a = res.canceled ? undefined : res.assets[0]
  return (
    a && {
      uri: a.uri,
      name: a.fileName ?? a.uri.split("/").pop() ?? "photo.jpg",
      mimeType: a.mimeType,
    }
  )
}

/**
 * Lets the driver pick a file (JPG / PNG / WebP / PDF). Returns nothing when
 * cancelled. `face` opens the front camera and a square crop. The 5 MB limit
 * is checked on the real bytes when it is uploaded.
 */
export async function pickDocument(
  source: UploadSource,
  face = false
): Promise<{ file?: PickedFile; error?: string }> {
  const picked = await pick(source, face)
  if (!picked) return {}
  const mimeType = picked.mimeType ?? EXT_MIME[extOf(picked.name)] ?? ""
  if (!Object.values(EXT_MIME).includes(mimeType)) {
    return { error: "Use a JPG, PNG, WebP or PDF file." }
  }
  return { file: { uri: picked.uri, name: picked.name, mimeType } }
}
