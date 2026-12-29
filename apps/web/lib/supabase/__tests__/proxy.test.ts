import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ADMIN_SEEN_COOKIE } from "@/lib/auth/admin-session"

const auth = { getClaims: vi.fn(), signOut: vi.fn() }
const rpc = vi.fn()
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth, rpc }),
}))
vi.mock("@/lib/env", () => ({
  getPublicEnv: () => ({ supabaseUrl: "http://x.test", supabaseAnonKey: "k" }),
}))

const { updateSession } = await import("../proxy")

const HOUR = 60 * 60 * 1000
const signedIn = (ago: number) =>
  auth.getClaims.mockResolvedValue({
    data: { claims: { amr: [{ timestamp: (Date.now() - ago) / 1000 }] } },
  })
const open = (path: string, seenAgo?: number) =>
  updateSession(
    new NextRequest(`http://localhost${path}`, {
      headers:
        seenAgo === undefined
          ? {}
          : { cookie: `${ADMIN_SEEN_COOKIE}=${Date.now() - seenAgo}` },
    })
  )

describe("updateSession on admin pages", () => {
  beforeEach(() => {
    auth.getClaims.mockReset()
    auth.signOut.mockReset().mockResolvedValue({ error: null })
    rpc.mockReset().mockResolvedValue({ data: { role: "admin" } })
  })

  it("sends a visitor with no session to sign-in", async () => {
    auth.getClaims.mockResolvedValue({ data: null })
    const res = await open("/admin")
    expect(res.headers.get("location")).toBe("http://localhost/admin/login")
  })

  it("lets a session in use through and records the visit", async () => {
    signedIn(2 * HOUR)
    const res = await open("/admin", 60_000)
    expect(res.headers.get("location")).toBeNull()
    expect(res.cookies.get(ADMIN_SEEN_COOKIE)).toMatchObject({
      httpOnly: true,
      path: "/admin",
    })
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it.each([
    ["idle", 2 * HOUR, HOUR],
    ["too old", 9 * HOUR, 1000],
  ])("signs out an %s admin on this device only", async (_, age, seen) => {
    signedIn(age)
    const res = await open("/admin/users", seen)
    expect(res.headers.get("location")).toBe(
      "http://localhost/admin/login?error=expired"
    )
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" })
  })

  it("does not sign out a donor who opens /admin", async () => {
    signedIn(100 * HOUR)
    rpc.mockResolvedValue({ data: { role: "user" } })
    const res = await open("/admin")
    expect(res.headers.get("location")).toBeNull()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it("never applies the limits to public pages", async () => {
    signedIn(100 * HOUR)
    const res = await open("/profile")
    expect(res.headers.get("location")).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })
})
