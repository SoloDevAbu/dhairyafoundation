"use client"

import * as React from "react"
import {
  IconExternalLink,
  IconFileTypePdf,
  IconPlus,
  IconUpload,
  IconWorldWww,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { Switch } from "@workspace/ui/components/switch"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  type AnnualReport,
  formatCsrDate,
  formatInrShort,
  fyLabel,
  fyRange,
} from "@/lib/csr-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

const MAX_MB = 25

const nextFy = (fy: string) => {
  const start = Number(fy.slice(0, 4)) + 1
  return `${start}-${String(start + 1).slice(2)}`
}

/** Hidden PDF input behind a button. */
function UploadButton({
  label,
  onPick,
}: {
  label: string
  onPick: (file: File) => void
}) {
  const ref = React.useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="application/pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (!file) return
          if (file.type !== "application/pdf")
            return void toast.error("Only PDF files can be uploaded.")
          if (file.size > MAX_MB * 1024 * 1024)
            return void toast.error(`The PDF must be under ${MAX_MB} MB.`)
          onPick(file)
        }}
      />
      <Button size="sm" variant="outline" onClick={() => ref.current?.click()}>
        <IconUpload aria-hidden /> {label}
      </Button>
    </>
  )
}

/**
 * One CSR impact report PDF per financial year: upload, replace and publish.
 * Mock: uploads stay in this tab as object URLs.
 * TODO(data): private Storage upload + public signed URL / published flag RPC.
 */
export function AnnualReportsWorkspace({
  initial,
}: {
  initial: AnnualReport[]
}) {
  const [reports, setReports] = React.useState(initial)
  const urls = React.useRef<string[]>([])

  React.useEffect(() => {
    const created = urls.current
    return () => created.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const patch = (fy: string, p: Partial<AnnualReport>) =>
    setReports((list) =>
      list.map((r) => (r.financialYear === fy ? { ...r, ...p } : r))
    )

  const upload = (fy: string, file: File) => {
    const url = URL.createObjectURL(file)
    urls.current.push(url)
    patch(fy, {
      fileUrl: url,
      fileName: file.name,
      fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
      uploadedAt: new Date().toISOString().slice(0, 10),
    })
    toast.success(`${file.name} uploaded for ${fyLabel(fy)}`)
  }

  const live = reports.filter((r) => r.published && r.fileUrl)
  const newest =
    reports
      .map((r) => r.financialYear)
      .sort()
      .at(-1) ?? "2025-26"

  return (
    <div className="grid gap-4">
      <Alert>
        <IconWorldWww aria-hidden />
        <AlertDescription>
          {live.length > 0
            ? `Live on /csr: ${live.map((r) => fyLabel(r.financialYear)).join(", ")}. Visitors can download each year's PDF.`
            : "No report is live on the website."}
        </AlertDescription>
      </Alert>

      <div className="flex justify-end">
        <Button
          variant="outline"
          onClick={() => {
            const fy = nextFy(newest)
            setReports((list) => [
              {
                financialYear: fy,
                eventsCovered: 0,
                amountUtilisedInr: 0,
                published: false,
              },
              ...list,
            ])
            toast.success(`${fyLabel(fy)} added`)
          }}
        >
          <IconPlus aria-hidden /> Add {fyLabel(nextFy(newest))}
        </Button>
      </div>

      <AdminTableCard minWidth="56rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Financial year</TableHead>
            <TableHead className={ADMIN_TH}>PDF</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Events</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Utilised</TableHead>
            <TableHead className={ADMIN_TH}>Website</TableHead>
            <TableHead className={ADMIN_TH}>Published</TableHead>
            <TableHead className={ADMIN_TH}>
              <span className="sr-only">Upload</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reports.map((r) => (
            <TableRow key={r.financialYear}>
              <TableCell>
                <p className="font-medium">{fyLabel(r.financialYear)}</p>
                <p className="text-xs text-muted-foreground">
                  {fyRange(r.financialYear)}
                </p>
              </TableCell>
              <TableCell className="max-w-72">
                {r.fileUrl ? (
                  <a
                    href={r.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-sm hover:text-primary"
                  >
                    <IconFileTypePdf
                      className="size-5 shrink-0 text-primary"
                      aria-hidden
                    />
                    <span className="min-w-0 truncate">{r.fileName}</span>
                    <IconExternalLink
                      className="size-3.5 shrink-0"
                      aria-hidden
                    />
                  </a>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    Not uploaded
                  </span>
                )}
                {r.uploadedAt ? (
                  <p className="text-xs text-muted-foreground">
                    {r.fileSizeKb} KB · uploaded {formatCsrDate(r.uploadedAt)}
                  </p>
                ) : null}
              </TableCell>
              <TableCell className="text-right font-mono">
                {r.eventsCovered}
              </TableCell>
              <TableCell className="text-right font-mono">
                {formatInrShort(r.amountUtilisedInr)}
              </TableCell>
              <TableCell>
                {r.published && r.fileUrl ? (
                  <TonePill tone="success">Live</TonePill>
                ) : (
                  <TonePill tone="neutral">Hidden</TonePill>
                )}
              </TableCell>
              <TableCell>
                <Switch
                  checked={r.published}
                  disabled={!r.fileUrl}
                  onCheckedChange={(published) => {
                    patch(r.financialYear, { published })
                    toast.success(
                      published
                        ? `${fyLabel(r.financialYear)} report is live on /csr`
                        : `${fyLabel(r.financialYear)} report removed from the website`
                    )
                  }}
                  aria-label={`Publish ${fyLabel(r.financialYear)} report`}
                />
              </TableCell>
              <TableCell>
                <UploadButton
                  label={r.fileUrl ? "Replace PDF" : "Upload PDF"}
                  onPick={(file) => upload(r.financialYear, file)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </AdminTableCard>
      <p className="text-xs text-muted-foreground">
        Upload the audited report after the year closes on 31 March. Replacing a
        published PDF updates the website download immediately. PDF only, up to{" "}
        {MAX_MB} MB.
      </p>
    </div>
  )
}
