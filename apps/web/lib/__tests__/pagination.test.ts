import { describe, expect, it } from "vitest"

import { pageRange } from "../pagination"

describe("pageRange", () => {
  it("lists every page when they fit", () => {
    expect(pageRange(1, 1)).toEqual([1])
    expect(pageRange(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it("shows a gap after the start pages", () => {
    expect(pageRange(1, 10)).toEqual([1, 2, 3, 4, 5, "ellipsis", 10])
    expect(pageRange(4, 10)).toEqual([1, 2, 3, 4, 5, "ellipsis", 10])
  })

  it("shows gaps on both sides in the middle", () => {
    expect(pageRange(5, 10)).toEqual([1, "ellipsis", 4, 5, 6, "ellipsis", 10])
  })

  it("shows a gap before the end pages", () => {
    expect(pageRange(10, 10)).toEqual([1, "ellipsis", 6, 7, 8, 9, 10])
    expect(pageRange(7, 10)).toEqual([1, "ellipsis", 6, 7, 8, 9, 10])
  })

  it("clamps out-of-range pages", () => {
    expect(pageRange(0, 3)).toEqual([1, 2, 3])
    expect(pageRange(99, 3)).toEqual([1, 2, 3])
    expect(pageRange(1, 0)).toEqual([1])
  })
})
