import type { NextConfig } from "next"

import { readPublicEnv } from "./lib/env"
import { securityHeaders } from "./lib/security-headers"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui", "@workspace/shared"],
  poweredByHeader: false,
  // Server action logs print their arguments, which include login passwords.
  logging: { serverFunctions: false },
  images: {
    // Hero slider photos (Unsplash License).
    remotePatterns: [new URL("https://images.unsplash.com/**")],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          supabaseUrl: readPublicEnv().supabaseUrl,
          isDev: process.env.NODE_ENV === "development",
        }),
      },
    ]
  },
}

export default nextConfig
