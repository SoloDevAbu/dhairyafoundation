"use client"

import * as React from "react"
import { IconFileSpreadsheet, IconFileTypePdf } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"

import { downloadCsv } from "@/lib/download-csv"

type Rows = (string | number)[][]

type ExportActionsProps = {
  /** File name without extension. */
  fileName: string
  /** First row is the header. A function loads them when needed. */
  rows: Rows | (() => Promise<Rows | { error: string }>)
}

/** Excel (CSV) download + PDF via the browser's print-to-PDF. */
export function ExportActions({ fileName, rows }: ExportActionsProps) {
  const [pending, startTransition] = React.useTransition()

  const exportCsv = () =>
    startTransition(async () => {
      const loaded = typeof rows === "function" ? await rows() : rows
      if ("error" in loaded) toast.error(loaded.error)
      else downloadCsv(fileName, loaded)
    })

  return (
    <div className="flex gap-2 print:hidden">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={exportCsv}
      >
        <IconFileSpreadsheet data-icon="inline-start" aria-hidden />
        {pending ? "Preparing…" : "Export Excel"}
      </Button>
      <Button type="button" onClick={() => window.print()}>
        <IconFileTypePdf data-icon="inline-start" aria-hidden />
        Export PDF
      </Button>
    </div>
  )
}
