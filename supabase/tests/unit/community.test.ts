import { assert, assertEquals } from "jsr:@std/assert@1";
import * as edge from "../../functions/_shared/community-schema.ts";
import * as shared from "../../../packages/shared/src/schemas/community.ts";

const contact = { email: "Applicant@Example.org", phone: "98765 43210" };
const volunteer = {
  ...contact,
  full_name: "Ada Example",
  city: "Delhi",
  date_of_birth: "1992-02-29",
  interests: ["blood_camps"],
  availability: "both",
  motivation: "I would like to help in the community.",
  consent: true,
};
const csr = {
  ...contact,
  company_name: "Test",
  contact_person: "Ada",
  amount: 500,
};
Deno.test("Volunteer schemas normalize contacts and reject invalid applications", () => {
  for (
    const schema of [
      edge.volunteerApplicationSchema,
      shared.volunteerApplicationSchema,
    ]
  ) {
    const { phone, email } = schema.parse(volunteer);
    assertEquals(phone, "+919876543210");
    assertEquals(email, "applicant@example.org");
    for (
      const change of [
        { consent: false },
        { date_of_birth: "2099-01-01" },
        { interests: [] },
        { status: "approved" },
        { phone: "+15551234567" },
        { motivation: "short" },
      ]
    ) {
      assert(!schema.safeParse({ ...volunteer, ...change }).success);
    }
  }
});
Deno.test("CSR schemas require safe whole rupees and reject receipt overrides", () => {
  for (const schema of [edge.csrRequestSchema, shared.csrRequestSchema]) {
    assertEquals(schema.parse(csr).amount, 500);
    for (const amount of [0, -5, 0.5, Number.MAX_SAFE_INTEGER]) {
      assert(!schema.safeParse({ ...csr, amount }).success);
    }
    assert(!schema.safeParse({ ...csr, bank_reference: "ABC" }).success);
  }
});
Deno.test("Camp schema validates times and prevents featured drafts", () => {
  const camp = {
    kind: "camp",
    name: "Delhi Camp",
    date: "2030-01-01",
    start_time: "10:00",
    end_time: "11:30",
    venue: "Hospital",
    city: "Delhi",
    partner: "Hospital",
    slots_total: 50,
  };
  assert(shared.campSchema.safeParse(camp).success);
  for (
    const change of [{ end_time: "10:00" }, { slots_total: 5001 }, {
      featured: true,
    }]
  ) assert(!shared.campSchema.safeParse({ ...camp, ...change }).success);
});
