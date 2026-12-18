import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui", "@workspace/shared"],
  images: {
    // Hero slider photos (Unsplash License).
    remotePatterns: [new URL("https://images.unsplash.com/**")],
  },
}

export default nextConfig
