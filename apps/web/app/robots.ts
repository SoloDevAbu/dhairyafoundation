import type { MetadataRoute } from "next"

import { SITE } from "@/lib/site-content"

/**
 * Only the admin portal is closed to crawlers. Other private pages (profile,
 * receipts, sign-in) carry `noindex`, which crawlers must be able to read.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/admin" },
    sitemap: `${SITE.url}/sitemap.xml`,
  }
}
