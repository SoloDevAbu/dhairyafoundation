import { beforeEach, describe, expect, it, vi } from "vitest"

import { callEdgeFunction } from "../edge-function"

const SUPABASE_URL = "https://example-ref.supabase.co"
const ANON_KEY = "anon-key"

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

describe("callEdgeFunction", () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL)
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ANON_KEY)
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
  })

  it("returns the success envelope", async () => {
    const envelope = {
      ok: true,
      data: { status: "healthy" },
      meta: { request_id: "r1", timestamp: "2026-12-14T00:00:00.000Z" },
    }
    fetchMock.mockResolvedValue(jsonResponse(envelope))

    await expect(
      callEdgeFunction("health", { method: "GET" })
    ).resolves.toEqual(envelope)
  })

  it("returns the API error envelope without throwing", async () => {
    const envelope = {
      ok: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests.",
        request_id: "r2",
      },
    }
    fetchMock.mockResolvedValue(jsonResponse(envelope, 429))

    await expect(callEdgeFunction("public-rider-application")).resolves.toEqual(
      envelope
    )
  })

  it("maps a network failure to EXTERNAL_PROVIDER_ERROR", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))

    const result = await callEdgeFunction("health", { method: "GET" })

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("EXTERNAL_PROVIDER_ERROR")
  })

  it("maps a non-JSON body to INTERNAL_ERROR", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Bad gateway</html>", { status: 502 })
    )

    const result = await callEdgeFunction("health", { method: "GET" })

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("INTERNAL_ERROR")
  })

  it("maps JSON that is not an envelope to INTERNAL_ERROR", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ hello: "world" }))

    const result = await callEdgeFunction("health", { method: "GET" })

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("INTERNAL_ERROR")
  })

  it("sends the standard headers and JSON body", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: true,
        data: {},
        meta: { request_id: "r", timestamp: "t" },
      })
    )

    await callEdgeFunction("create-donation-order", {
      body: { amount_paise: 50000 },
      accessToken: "user-jwt",
      idempotencyKey: "idem-1",
      turnstileToken: "ts-1",
    })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`${SUPABASE_URL}/functions/v1/create-donation-order`)
    expect(init?.method).toBe("POST")
    expect(init?.body).toBe(JSON.stringify({ amount_paise: 50000 }))
    expect(init?.headers).toEqual({
      apikey: ANON_KEY,
      Authorization: "Bearer user-jwt",
      "Content-Type": "application/json",
      "Idempotency-Key": "idem-1",
      "X-Turnstile-Token": "ts-1",
    })
  })

  it("uses the anon key as bearer when signed out and sends no body on GET", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: true,
        data: {},
        meta: { request_id: "r", timestamp: "t" },
      })
    )

    await callEdgeFunction("health", { method: "GET", body: { ignored: true } })

    const [, init] = fetchMock.mock.calls[0]!
    expect(init?.headers).toEqual({
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
    })
    expect(init?.body).toBeUndefined()
  })
})
