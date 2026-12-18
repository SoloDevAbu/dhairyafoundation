import type { RiderDocumentType } from "@workspace/shared/constants"
import { registerRiderDocumentSchema } from "@workspace/shared/schemas"
import * as DocumentPicker from "expo-document-picker"
import * as ImagePicker from "expo-image-picker"
import { Alert, Linking } from "react-native"

import {
  type DocFile,
  MOCK_RIDER_USER_ID,
} from "@/features/rider/verification-context"

export type UploadSource = "camera" | "gallery" | "pdf"

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
}
const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
}

const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? ""

async function askPermission(
  request: () => Promise<{ granted: boolean; canAskAgain: boolean }>,
  what: string
) {
  const perm = await request()
  if (perm.granted) return true
  Alert.alert(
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

type Picked = { uri: string; name: string; mimeType?: string; size?: number }

async function pick(
  type: RiderDocumentType,
  source: UploadSource
): Promise<Picked | undefined> {
  const photo = type === "profile_photo"
  if (source === "pdf") {
    const res = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
    })
    const a = res.canceled ? undefined : res.assets[0]
    return a && { uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size }
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 0.7,
    allowsEditing: photo,
    aspect: photo ? [1, 1] : undefined,
    cameraType: photo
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
      size: a.fileSize,
    }
  )
}

/**
 * Lets the driver pick a file and checks it with the same rules as `register_rider_document`
 * (JPG / PNG / WebP / PDF, max 5 MB). Returns nothing when cancelled.
 */
export async function pickDocument(
  type: RiderDocumentType,
  source: UploadSource
): Promise<{ file?: DocFile; error?: string }> {
  const picked = await pick(type, source)
  if (!picked) return {}

  const mimeType = picked.mimeType ?? EXT_MIME[extOf(picked.name)] ?? ""
  const ext = MIME_EXT[mimeType] ?? extOf(picked.name)
  const storagePath = `${MOCK_RIDER_USER_ID}/${type}/${Date.now()}.${ext}`
  const parsed = registerRiderDocumentSchema.safeParse({
    document_type: type,
    storage_path: storagePath,
    mime_type: mimeType,
    // Size can be unknown for some gallery images; the server checks it again on upload.
    file_size_bytes: picked.size ?? 1,
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      error:
        issue?.path[0] === "mime_type"
          ? "Use a JPG, PNG, WebP or PDF file."
          : (issue?.message ?? "This file can't be used."),
    }
  }
  return {
    file: {
      uri: picked.uri,
      name: picked.name,
      mimeType,
      sizeBytes: picked.size,
      storagePath,
    },
  }
}
