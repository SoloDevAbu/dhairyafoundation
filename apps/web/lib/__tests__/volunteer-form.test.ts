import { describe, expect, it } from "vitest"

import {
  parseVolunteerForm,
  type VolunteerFormValues,
} from "../volunteer-content"

const VALID: VolunteerFormValues = {
  full_name: " Sneha Patil ",
  email: "Sneha@Example.com",
  phone: "098201 44120",
  date_of_birth: "2001-03-14",
  city: "Yavatmal",
  occupation: " ",
  interests: ["blood_camps"],
  availability: "weekends",
  motivation: "I want to help at blood camps near my college.",
  consent: true,
}

const errorsOf = (patch: Partial<VolunteerFormValues>) => {
  const result = parseVolunteerForm({ ...VALID, ...patch })
  return result.ok ? {} : result.errors
}

describe("volunteer form", () => {
  it("sends the shape the backend stores", () => {
    expect(parseVolunteerForm(VALID)).toEqual({
      ok: true,
      data: {
        ...VALID,
        full_name: "Sneha Patil",
        email: "sneha@example.com",
        phone: "+919820144120",
        occupation: null,
      },
    })
  })

  it("explains every missing field in plain words", () => {
    const errors = errorsOf({
      full_name: "",
      email: "a@b",
      phone: "12345",
      date_of_birth: "",
      city: "",
      interests: [],
      availability: "",
      motivation: "short",
      consent: false,
    })
    expect(Object.keys(errors)).toHaveLength(9)
    expect(errors.date_of_birth).toBe("Enter your date of birth.")
    expect(errors.motivation).toContain("at least 20 characters")
  })

  it("accepts adults only and refuses a mistyped year", () => {
    const year = new Date().getFullYear()
    expect(errorsOf({ date_of_birth: `${year - 17}-01-01` })).toEqual({
      date_of_birth: "Volunteers must be at least 18 years old.",
    })
    expect(errorsOf({ date_of_birth: "0201-03-14" })).toEqual({
      date_of_birth: "Enter a valid date.",
    })
  })
})
