import AsyncStorage from "@react-native-async-storage/async-storage"
import type { RiderDocumentType } from "@workspace/shared/constants"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

import { REQUIRED_DOCUMENTS } from "@/features/rider/documents"

/**
 * Driver document upload + admin review, mock until Supabase is wired.
 * Real flow (Phase 4 backend): files go to the private `rider-documents` bucket at
 * `{user id}/{document type}/…`, `register_rider_document` saves each one, and an admin
 * calls `admin_verify_rider_document` / `admin_review_rider_application` from the web panel.
 */

export type DocFile = {
  uri: string
  name: string
  mimeType: string
  sizeBytes?: number
  storagePath: string
}

/**
 * missing: nothing uploaded · ready: picked on the phone, not yet submitted ·
 * pending: waiting for admin · verified / rejected: admin decision.
 */
export type DocStatus = "missing" | "ready" | "pending" | "verified" | "rejected"

export type RiderDoc = {
  file?: DocFile
  status: DocStatus
  reason?: string
}

/** Whole application: same values as `rider_approval_status`, plus not yet submitted. */
export type Approval = "not_submitted" | "pending" | "approved" | "rejected"

export type VerificationState = {
  applicationId: string
  approval: Approval
  docs: Record<RiderDocumentType, RiderDoc>
  submittedAt?: number
  reviewedAt?: number
  /** Admin's reason when the whole application is rejected. */
  rejectReason?: string
}

const KEY = "dhairya:rider-verification:v1"
/** Mock signed-in user id, used for storage paths. */
export const MOCK_RIDER_USER_ID = "8f1c2a7e-4d0b-4c55-9a1e-2b6f0d3c9e41"

const docsWith = (status: DocStatus): Record<RiderDocumentType, RiderDoc> =>
  Object.fromEntries(
    REQUIRED_DOCUMENTS.map((d) => [d.type, { status }])
  ) as Record<RiderDocumentType, RiderDoc>

const newApplicationId = () =>
  `RA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`

/** The existing mock driver (Suresh) is already approved, so sign-in keeps landing on Duty. */
const APPROVED: VerificationState = {
  applicationId: "RA-2026-1042",
  approval: "approved",
  docs: docsWith("verified"),
  submittedAt: Date.UTC(2026, 10, 2, 5, 30),
  reviewedAt: Date.UTC(2026, 10, 3, 6, 15),
}

const fresh = (): VerificationState => ({
  applicationId: newApplicationId(),
  approval: "not_submitted",
  docs: docsWith("missing"),
})

type Value = {
  state: VerificationState
  loaded: boolean
  /** Documents still to upload (missing or rejected). */
  todo: RiderDocumentType[]
  /** Every document has a file that is not rejected. */
  complete: boolean
  /** Submitted, but the admin rejected some documents. */
  actionNeeded: boolean
  startApplication: () => void
  setFile: (type: RiderDocumentType, file: DocFile) => void
  removeFile: (type: RiderDocumentType) => void
  submit: () => void
  /** Dev-only stand-ins for the admin's web panel. */
  mock: {
    approveAll: () => void
    rejectDocument: (type: RiderDocumentType, reason: string) => void
    rejectApplication: (reason: string) => void
  }
}

const Ctx = createContext<Value | null>(null)

export function RiderVerificationProvider({
  children,
}: {
  children: ReactNode
}) {
  const [state, setState] = useState<VerificationState>(APPROVED)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((s) => {
        if (s) setState(JSON.parse(s) as VerificationState)
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true))
  }, [])

  /** Update and save on the device. */
  const update = useCallback(
    (fn: (prev: VerificationState) => VerificationState) => {
      setState((prev) => {
        const next = fn(prev)
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined)
        return next
      })
    },
    []
  )

  const startApplication = useCallback(() => update(() => fresh()), [update])

  const setFile = useCallback(
    (type: RiderDocumentType, file: DocFile) =>
      update((s) => ({
        ...s,
        docs: { ...s.docs, [type]: { file, status: "ready" } },
      })),
    [update]
  )

  const removeFile = useCallback(
    (type: RiderDocumentType) =>
      update((s) => ({
        ...s,
        docs: { ...s.docs, [type]: { status: "missing" } },
      })),
    [update]
  )

  const submit = useCallback(
    () =>
      update((s) => ({
        ...s,
        approval: "pending",
        submittedAt: Date.now(),
        rejectReason: undefined,
        docs: Object.fromEntries(
          Object.entries(s.docs).map(([k, d]) => [
            k,
            d.status === "ready" ? { file: d.file, status: "pending" } : d,
          ])
        ) as VerificationState["docs"],
      })),
    [update]
  )

  const mock = useMemo(
    () => ({
      approveAll: () =>
        update((s) => ({
          ...s,
          approval: "approved",
          reviewedAt: Date.now(),
          docs: Object.fromEntries(
            Object.entries(s.docs).map(([k, d]) => [
              k,
              { file: d.file, status: "verified" },
            ])
          ) as VerificationState["docs"],
        })),
      rejectDocument: (type: RiderDocumentType, reason: string) =>
        update((s) => ({
          ...s,
          approval: "pending",
          reviewedAt: Date.now(),
          docs: {
            ...s.docs,
            [type]: { file: s.docs[type].file, status: "rejected", reason },
          },
        })),
      rejectApplication: (reason: string) =>
        update((s) => ({
          ...s,
          approval: "rejected",
          reviewedAt: Date.now(),
          rejectReason: reason,
        })),
    }),
    [update]
  )

  const value = useMemo<Value>(() => {
    const docs = Object.entries(state.docs) as [RiderDocumentType, RiderDoc][]
    const todo = docs
      .filter(([, d]) => d.status === "missing" || d.status === "rejected")
      .map(([t]) => t)
    return {
      state,
      loaded,
      todo,
      complete: todo.length === 0,
      actionNeeded:
        state.approval === "pending" &&
        docs.some(([, d]) => d.status === "rejected" || d.status === "ready"),
      startApplication,
      setFile,
      removeFile,
      submit,
      mock,
    }
  }, [state, loaded, startApplication, setFile, removeFile, submit, mock])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useRiderVerification() {
  const ctx = useContext(Ctx)
  if (!ctx)
    throw new Error(
      "useRiderVerification must be used inside <RiderVerificationProvider>"
    )
  return ctx
}
