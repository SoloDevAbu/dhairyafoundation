/** Text a spreadsheet would run as a formula ("=…", "@…", "+1+2"). */
const FORMULA = /^[=@\t\r]|^[+-](?!\d+(\.\d+)?$)/

function cell(value: string | number): string {
  if (typeof value === "number") return String(value)
  const text = FORMULA.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Rows as CSV. Names typed by the public can never run as formulas. */
export const toCsv = (rows: (string | number)[][]) =>
  rows.map((row) => row.map(cell).join(",")).join("\r\n")
