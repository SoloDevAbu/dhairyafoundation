import { toCsv } from "./csv"

/** Saves rows as a CSV file that Excel opens. Browser only. */
export function downloadCsv(fileName: string, rows: (string | number)[][]) {
  // BOM so Excel reads ₹ and other UTF-8 characters correctly.
  const blob = new Blob(["\uFEFF", toCsv(rows)], {
    type: "text/csv;charset=utf-8",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${fileName}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
