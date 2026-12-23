import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { ERROR_CODES, ERROR_HTTP_STATUS } from "../constants/error-codes"

function extractObjectLiteral(source: string, exportName: string): Record<string, unknown> {
  const regex = new RegExp(
    `export const ${exportName}(?::[^=]+)?\\s*=\\s*(\\{[\\s\\S]*?\\})(?:\\s*as const)?;`,
  )
  const match = regex.exec(source)
  if (!match?.[1]) {
    throw new Error(`Could not locate ${exportName} in Edge Function error-codes.ts`)
  }
  // Parse JS object literal safely by converting unquoted keys and trailing commas to JSON
  const jsonLike = match[1]
    .replace(/([A-Z0-9_]+)\s*:/g, '"$1":')
    .replace(/,\s*}/g, "}")
  return JSON.parse(jsonLike) as Record<string, unknown>
}

describe("ERROR_CODES parity between @workspace/shared and supabase/functions/_shared", () => {
  it("matches ERROR_CODES and ERROR_HTTP_STATUS identically", () => {
    const currentDir = dirname(fileURLToPath(import.meta.url))
    const edgeErrorCodesPath = resolve(
      currentDir,
      "../../../../supabase/functions/_shared/error-codes.ts",
    )
    const edgeSource = readFileSync(edgeErrorCodesPath, "utf8")

    const edgeErrorCodes = extractObjectLiteral(edgeSource, "ERROR_CODES")
    const edgeHttpStatus = extractObjectLiteral(edgeSource, "ERROR_HTTP_STATUS")

    expect(Object.keys(ERROR_CODES)).toHaveLength(38)
    expect(edgeErrorCodes).toEqual(ERROR_CODES)
    expect(edgeHttpStatus).toEqual(ERROR_HTTP_STATUS)
    expect(ERROR_HTTP_STATUS.INTAKE_PAUSED).toBe(409)
    expect(ERROR_HTTP_STATUS.CLIENT_UPGRADE_REQUIRED).toBe(409)
    expect(ERROR_HTTP_STATUS.REQUEST_EXPIRED).toBe(410)
  })
})
