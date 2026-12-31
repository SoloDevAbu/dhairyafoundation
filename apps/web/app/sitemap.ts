import type { MetadataRoute } from "next"

import { LEGAL_LAST_UPDATED } from "@/lib/legal-content"
import { SITE } from "@/lib/site-content"

/** Public pages search engines may index. Pages with `noindex` stay out. */
const PATHS = [
  "",
  "/about",
  "/ambulance",
  "/become-donor",
  "/become-volunteer",
  "/camps",
  "/contact",
  "/csr",
  "/donate",
  "/donor-eligibility",
  "/medical-help",
  "/request-blood",
]

const LEGAL_PATHS = ["/privacy-policy", "/terms-of-use"]

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PATHS.map((path) => ({ url: `${SITE.url}${path}` })),
    // The only pages with a recorded change date.
    ...LEGAL_PATHS.map((path) => ({
      url: `${SITE.url}${path}`,
      lastModified: LEGAL_LAST_UPDATED,
    })),
  ]
}
