import { describe, expect, it } from "vitest"

import { aidFinancialSchema, aidPatientSchema } from "../schemas"

const patient = {
  patientName: "Asha Patil",
  patientAge: "42",
  patientGender: "Female",
  diagnosis: "Heart surgery",
  admissionStatus: "admitted",
}
const money = {
  monthlyIncome: "18000",
  familyMembers: "4",
  amountRequested: "100000",
}

const messages = (
  schema: typeof aidPatientSchema | typeof aidFinancialSchema,
  value: unknown
) => schema.safeParse(value).error?.issues.map((i) => i.message)

describe("medical aid form numbers", () => {
  it.each(["", "  ", undefined])("asks for an empty age (%j)", (patientAge) => {
    expect(messages(aidPatientSchema, { ...patient, patientAge })).toEqual([
      "Enter the patient's age. For a baby under 1 year, enter 0.",
    ])
  })

  it.each(["", "  ", undefined])(
    "asks for an empty income (%j)",
    (monthlyIncome) => {
      expect(messages(aidFinancialSchema, { ...money, monthlyIncome })).toEqual(
        [
          "Enter the family monthly income in rupees. If there is no income, enter 0.",
        ]
      )
    }
  )

  it("accepts a typed 0", () => {
    expect(
      aidPatientSchema.parse({ ...patient, patientAge: "0" }).patientAge
    ).toBe(0)
    expect(
      aidFinancialSchema.parse({ ...money, monthlyIncome: "0" }).monthlyIncome
    ).toBe(0)
  })

  it("reads typed numbers and refuses text", () => {
    expect(aidFinancialSchema.parse(money)).toMatchObject({
      monthlyIncome: 18000,
      familyMembers: 4,
      amountRequested: 100000,
    })
    expect(
      messages(aidPatientSchema, { ...patient, patientAge: "abc" })
    ).toHaveLength(1)
  })
})
