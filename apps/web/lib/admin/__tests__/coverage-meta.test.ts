import { geoJsonBoundarySchema } from "@workspace/shared"
import { describe, expect, it } from "vitest"

import { circleBoundary, extractBoundary, toCode } from "../coverage-meta"

describe("circleBoundary", () => {
  it("makes a closed polygon the backend schema accepts", () => {
    const shape = circleBoundary(20.3888, 78.1204, 20)
    expect(geoJsonBoundarySchema.safeParse(shape).success).toBe(true)
  })

  it("is about the requested radius north and east of the centre", () => {
    const shape = circleBoundary(20, 78, 11.132)
    const ring = shape.coordinates[0] as [number, number][]
    expect(Math.max(...ring.map((p) => p[1])) - 20).toBeCloseTo(0.1, 3)
    expect(Math.max(...ring.map((p) => p[0])) - 78).toBeCloseTo(
      0.1 / Math.cos((20 * Math.PI) / 180),
      3
    )
  })
})

describe("extractBoundary", () => {
  const polygon = circleBoundary(20, 78, 5)

  it("unwraps a Feature and a one-feature collection", () => {
    const feature = { type: "Feature", properties: {}, geometry: polygon }
    const collection = { type: "FeatureCollection", features: [feature] }
    expect(extractBoundary(JSON.stringify(polygon))).toEqual(polygon)
    expect(extractBoundary(JSON.stringify(feature))).toEqual(polygon)
    expect(extractBoundary(JSON.stringify(collection))).toEqual(polygon)
  })

  it("rejects other shapes and broken JSON", () => {
    expect(extractBoundary('{"type":"Point","coordinates":[1,2]}')).toBeNull()
    expect(extractBoundary("null")).toBeNull()
    expect(extractBoundary("not json")).toBeNull()
  })
})

describe("toCode", () => {
  it("makes city and facility codes", () => {
    expect(toCode(" New Delhi ", "-")).toBe("new-delhi")
    expect(toCode("Oxygen (10 L)", "_")).toBe("oxygen_10_l")
  })
})
