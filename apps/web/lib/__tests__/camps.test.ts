import { describe, expect, it } from "vitest"

import { campFormSchema, campSchema } from "@workspace/shared/schemas"

import {
  campDateLabel,
  campDescription,
  campEventJsonLd,
  toCamp,
  toCampInput,
  upcomingCamps,
  type CampRecord,
} from "../camps"

const record = (over: Partial<CampRecord> = {}): CampRecord => ({
  id: "1",
  kind: "camp",
  name: "Campus Drive",
  date: "2026-12-30",
  start_time: "10:00:00",
  end_time: "16:00:00",
  venue: "Main Hall",
  city: "Yavatmal",
  partner: "Civil Blood Bank",
  slots_total: 120,
  description: null,
  featured: false,
  published: true,
  ...over,
})

describe("camps", () => {
  it("turns a saved row into form values the backend accepts again", () => {
    const camp = toCamp(record())
    const form = campFormSchema.parse(camp)
    expect(form).toMatchObject({ startTime: "10:00", description: "" })
    expect(campSchema.parse(toCampInput(form))).toMatchObject({
      start_time: "10:00",
      slots_total: 120,
      description: null,
    })
  })

  it("labels dates in India time", () => {
    expect(campDateLabel(toCamp(record()))).toBe(
      "Wed, 30 Dec · 10:00 AM – 04:00 PM"
    )
  })

  it("keeps today's camp until it ends, soonest first", () => {
    const camps = [
      record({ id: "later", date: "2027-01-02" }),
      record({ id: "today" }),
      record({ id: "past", date: "2026-12-29" }),
    ].map(toCamp)
    const ids = (now: string) =>
      upcomingCamps(camps, new Date(now)).map((c) => c.id)
    expect(ids("2026-12-30T15:59:00+05:30")).toEqual(["today", "later"])
    expect(ids("2026-12-30T16:00:00+05:30")).toEqual(["later"])
  })

  it("writes a sentence when there is no description", () => {
    expect(campDescription(toCamp(record()))).toBe(
      "Blood donation camp with Civil Blood Bank in Yavatmal."
    )
    expect(campEventJsonLd(toCamp(record()))).toMatchObject({
      startDate: "2026-12-30T10:00:00+05:30",
      endDate: "2026-12-30T16:00:00+05:30",
    })
  })
})
