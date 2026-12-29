const RUPEES = /^\d{1,9}(\.\d{1,2})?$/

/**
 * Rupees typed by a person ("500", "1,250.50") as whole paise, which is what
 * the backend stores. Null when it is not a positive amount.
 */
export function rupeesToPaise(text: string): number | null {
  const clean = text.replace(/[,\s₹]/g, "")
  if (!RUPEES.test(clean)) return null
  const [rupees, paise = ""] = clean.split(".")
  const total = Number(rupees) * 100 + Number(paise.padEnd(2, "0"))
  return total > 0 ? total : null
}
