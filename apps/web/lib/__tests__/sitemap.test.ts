import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { expect, it } from "vitest"

import sitemap from "@/app/sitemap"
import { SITE } from "@/lib/site-content"

it("lists every public page that is not marked noindex", () => {
  const root = path.resolve(import.meta.dirname, "../../app/(public)")
  const indexable = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .filter(
      (file) => !/index:\s*false/.test(readFileSync(path.join(root, file), "utf8"))
    )
    .map((file) => {
      const route = path.dirname(file).replaceAll(path.sep, "/")
      return route === "." ? SITE.url : `${SITE.url}/${route}`
    })

  expect(
    sitemap()
      .map((entry) => entry.url)
      .sort()
  ).toEqual(indexable.sort())
})
