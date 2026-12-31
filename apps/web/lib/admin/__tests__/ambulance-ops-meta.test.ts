import { describe, expect, it } from "vitest"

import {
  canCancelBooking,
  canRecordNoShow,
  eventLabel,
  isLate,
  noShowNotes,
} from "../ambulance-ops-meta"

const START = "2026-12-28T10:00:00+05:30"
const before = Date.parse(START) - 60_000
const after = Date.parse(START) + 60_000

describe("booking interventions", () => {
  it("cancels V2 bookings only before transport", () => {
    const can = (status: Parameters<typeof canCancelBooking>[0]["status"]) =>
      canCancelBooking({ status, legacy: false })
    expect(can("confirmed")).toBe(true)
    expect(can("arrived_at_pickup")).toBe(true)
    expect(can("in_progress")).toBe(false)
    expect(canCancelBooking({ status: "confirmed", legacy: true })).toBe(false)
  })

  it("records a no-show only after arrival and the pickup time", () => {
    const b = {
      status: "arrived_at_pickup" as const,
      legacy: false,
      scheduledStart: START,
    }
    expect(canRecordNoShow(b, before)).toBe(false)
    expect(canRecordNoShow(b, after)).toBe(true)
    expect(canRecordNoShow({ ...b, status: "confirmed" }, after)).toBe(false)
  })

  it("marks a confirmed booking late once its time has passed", () => {
    expect(isLate({ status: "confirmed", scheduledStart: START }, before)).toBe(
      false
    )
    expect(isLate({ status: "confirmed", scheduledStart: START }, after)).toBe(
      true
    )
    expect(isLate({ status: "completed", scheduledStart: START }, after)).toBe(
      false
    )
  })
})

describe("labels", () => {
  it("names known, status and unknown events", () => {
    expect(eventLabel("response_accepted")).toBe("Driver accepted")
    expect(eventLabel("status_changed", "in_progress")).toBe("In transport")
    expect(eventLabel("new_thing_done")).toBe("New thing done")
  })

  it("reads no-show notes only from an object", () => {
    expect(noShowNotes({ notes: "Waited 20 min" })).toBe("Waited 20 min")
    expect(noShowNotes(["x"])).toBeNull()
    expect(noShowNotes(null)).toBeNull()
  })
})
