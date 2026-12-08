"use client"

import { IconFileSpreadsheet, IconFileTypePdf } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

type ExportActionsProps = {
  /** File name without extension. */
  fileName: string
  /** First row is the header. */
  rows: (string | number)[][]
}

function toCsv(rows: (string | number)[][]) {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const s = String(cell)
          return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
        })
        .join(",")
    )
    .join("\r\n")
}

/** Excel (CSV) download + PDF via the browser's print-to-PDF. */
export function ExportActions({ fileName, rows }: ExportActionsProps) {
  const downloadCsv = () => {
    // BOM so Excel reads ₹ and other UTF-8 characters correctly.
    const blob = new Blob(["﻿", toCsv(rows)], {
      type: "text/csv;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${fileName}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex gap-2 print:hidden">
      <Button type="button" variant="outline" onClick={downloadCsv}>
        <IconFileSpreadsheet data-icon="inline-start" aria-hidden />
        Export Excel
      </Button>
      <Button type="button" onClick={() => window.print()}>
        <IconFileTypePdf data-icon="inline-start" aria-hidden />
        Export PDF
      </Button>
    </div>
  )
}
