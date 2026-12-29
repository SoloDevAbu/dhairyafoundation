import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui", "@workspace/shared"],
  // Server action logs print their arguments, which include login passwords.
  logging: { serverFunctions: false },
  images: {
    // Hero slider photos (Unsplash License).
    remotePatterns: [new URL("https://images.unsplash.com/**")],
  },
}

export default nextConfig
