import { describe, expect, it } from "vitest"

import { contentSecurityPolicy, securityHeaders } from "../security-headers"

const supabaseUrl = "https://abc.supabase.co/"

const directive = (name: string, isDev = false) =>
  contentSecurityPolicy({ supabaseUrl, isDev })
    .split("; ")
    .find((d) => d.startsWith(`${name} `))

describe("contentSecurityPolicy", () => {
  it("lets the browser reach only our services", () => {
    expect(directive("connect-src")).toBe(
      "connect-src 'self' https://abc.supabase.co wss://abc.supabase.co https://*.razorpay.com"
    )
    expect(directive("frame-src")).toBe(
      "frame-src https://*.razorpay.com https://challenges.cloudflare.com"
    )
  })

  it("does not let other sites frame ours", () => {
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'none'")
  })

  it("allows eval only in development", () => {
    expect(directive("script-src")).not.toContain("unsafe-eval")
    expect(directive("script-src", true)).toContain("'unsafe-eval'")
  })
})

it("sends HTTPS-only outside development", () => {
  const keys = (isDev: boolean) =>
    securityHeaders({ supabaseUrl, isDev }).map((h) => h.key)
  expect(keys(false)).toContain("Strict-Transport-Security")
  expect(keys(true)).not.toContain("Strict-Transport-Security")
})
