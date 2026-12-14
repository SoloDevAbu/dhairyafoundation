import { describe, expect, it } from "vitest"
import { BLOOD_GROUPS } from "../constants/domain"
import {
  CONTACT_ENQUIRY_STATUSES,
  adminBroadcastBloodRequestSchema,
  adminSearchBloodDonorsSchema,
  adminUpdateBloodDonorSchema,
  adminUpdateBloodRequestSchema,
  adminUpdateContactEnquirySchema,
  deactivateDeviceTokenSchema,
  dispatchNotificationSchema,
  markNotificationsReadSchema,
  publicBloodDonorRegisterSchema,
  publicBloodRequestSchema,
  publicContactEnquirySchema,
  registerDeviceTokenSchema,
} from "../schemas/blood-notifications"

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111"
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222"

function futureIsoDateDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

describe("publicBloodDonorRegisterSchema", () => {
  it("normalizes Indian phone, email, and validates all blood groups & age bounds", () => {
    for (const bg of BLOOD_GROUPS) {
      const parsed = publicBloodDonorRegisterSchema.parse({
        full_name: "  Ananya Das  ",
        phone: "9876543210",
        email: "  Ananya@Example.COM ",
        blood_group: bg,
        age: 28,
        city_area: "  Tarapur, Silchar  ",
        last_donated_on: "2026-01-15",
        is_available: true,
        notes: "   ",
      })
      expect(parsed).toEqual({
        full_name: "Ananya Das",
        phone: "+919876543210",
        email: "ananya@example.com",
        blood_group: bg,
        age: 28,
        city_area: "Tarapur, Silchar",
        last_donated_on: "2026-01-15",
        is_available: true,
        notes: null,
      })
    }

    expect(
      publicBloodDonorRegisterSchema.parse({
        full_name: "Donor Min Max",
        phone: "+919876543210",
        blood_group: "O+",
        age: 18,
        city_area: "Silchar",
      }).age,
    ).toBe(18)

    expect(
      publicBloodDonorRegisterSchema.parse({
        full_name: "Donor Max Age",
        phone: "+919876543210",
        blood_group: "O+",
        age: 65,
        city_area: "Silchar",
      }).age,
    ).toBe(65)
  })

  it("rejects age < 18 or > 65, invalid/future last_donated_on, bad phone, and extra fields", () => {
    expect(
      publicBloodDonorRegisterSchema.safeParse({
        full_name: "Young Donor",
        phone: "9876543210",
        blood_group: "O+",
        age: 17,
        city_area: "Silchar",
      }).success,
    ).toBe(false)

    expect(
      publicBloodDonorRegisterSchema.safeParse({
        full_name: "Senior Donor",
        phone: "9876543210",
        blood_group: "O+",
        age: 66,
        city_area: "Silchar",
      }).success,
    ).toBe(false)

    expect(
      publicBloodDonorRegisterSchema.safeParse({
        full_name: "Invalid Calendar",
        phone: "9876543210",
        blood_group: "O+",
        age: 25,
        city_area: "Silchar",
        last_donated_on: "2026-02-31",
      }).success,
    ).toBe(false)

    expect(
      publicBloodDonorRegisterSchema.safeParse({
        full_name: "Future Date",
        phone: "9876543210",
        blood_group: "O+",
        age: 25,
        city_area: "Silchar",
        last_donated_on: futureIsoDateDaysFromNow(5),
      }).success,
    ).toBe(false)

    expect(
      publicBloodDonorRegisterSchema.safeParse({
        full_name: "Extra Field",
        phone: "9876543210",
        blood_group: "O+",
        age: 25,
        city_area: "Silchar",
        is_verified: true,
      }).success,
    ).toBe(false)
  })
})

describe("publicBloodRequestSchema", () => {
  it("applies defaults and normalizes requester_phone and needed_by", () => {
    const parsed = publicBloodRequestSchema.parse({
      requester_name: "  Rohan Roy  ",
      requester_phone: "09876543210",
      patient_name: "  Suman Roy  ",
      blood_group: "O-",
      hospital_name: "Silchar Medical College",
      hospital_address: "Ghungoor, Silchar, Assam",
      needed_by: "2026-12-20T10:30:00+05:30",
    })

    expect(parsed).toEqual({
      requester_name: "Rohan Roy",
      requester_phone: "+919876543210",
      patient_name: "Suman Roy",
      blood_group: "O-",
      units_required: 1,
      urgency: "normal",
      hospital_name: "Silchar Medical College",
      hospital_address: "Ghungoor, Silchar, Assam",
      needed_by: "2026-12-20T05:00:00.000Z",
    })
  })

  it("rejects out-of-range units_required, invalid urgency, and malformed needed_by", () => {
    expect(
      publicBloodRequestSchema.safeParse({
        requester_name: "Rohan",
        requester_phone: "9876543210",
        patient_name: "Suman",
        blood_group: "A+",
        units_required: 0,
        hospital_name: "SMCH",
        hospital_address: "Silchar Assam",
      }).success,
    ).toBe(false)

    expect(
      publicBloodRequestSchema.safeParse({
        requester_name: "Rohan",
        requester_phone: "9876543210",
        patient_name: "Suman",
        blood_group: "A+",
        units_required: 21,
        hospital_name: "SMCH",
        hospital_address: "Silchar Assam",
      }).success,
    ).toBe(false)

    expect(
      publicBloodRequestSchema.safeParse({
        requester_name: "Rohan",
        requester_phone: "9876543210",
        patient_name: "Suman",
        blood_group: "A+",
        urgency: "immediate",
        hospital_name: "SMCH",
        hospital_address: "Silchar Assam",
      }).success,
    ).toBe(false)

    expect(
      publicBloodRequestSchema.safeParse({
        requester_name: "Rohan",
        requester_phone: "9876543210",
        patient_name: "Suman",
        blood_group: "A+",
        hospital_name: "SMCH",
        hospital_address: "Silchar Assam",
        needed_by: "not-a-timestamp",
      }).success,
    ).toBe(false)

    expect(
      publicBloodRequestSchema.safeParse({
        requester_name: "Rohan",
        requester_phone: "9876543210",
        patient_name: "Suman",
        blood_group: "A+",
        hospital_name: "SMCH https://phish.example.com",
        hospital_address: "Silchar Assam",
      }).success,
    ).toBe(false)

    expect(
      publicBloodRequestSchema.safeParse({
        requester_name: "Rohan",
        requester_phone: "9876543210",
        patient_name: "Suman\nFake Line",
        blood_group: "A+",
        hospital_name: "SMCH",
        hospital_address: "Silchar Assam",
      }).success,
    ).toBe(false)
  })
})

describe("adminBroadcastBloodRequestSchema", () => {
  it("requires reason when force_rebroadcast is true", () => {
    expect(
      adminBroadcastBloodRequestSchema.parse({
        request_id: VALID_UUID_1,
      }),
    ).toEqual({
      request_id: VALID_UUID_1,
      force_rebroadcast: false,
      include_general_app_users: true,
    })

    expect(
      adminBroadcastBloodRequestSchema.safeParse({
        request_id: VALID_UUID_1,
        force_rebroadcast: true,
      }).success,
    ).toBe(false)

    expect(
      adminBroadcastBloodRequestSchema.safeParse({
        request_id: VALID_UUID_1,
        force_rebroadcast: true,
        reason: "ab",
      }).success,
    ).toBe(false)

    expect(
      adminBroadcastBloodRequestSchema.parse({
        request_id: VALID_UUID_1,
        force_rebroadcast: true,
        include_general_app_users: false,
        reason: "  Escalating urgent requirement  ",
      }),
    ).toEqual({
      request_id: VALID_UUID_1,
      force_rebroadcast: true,
      include_general_app_users: false,
      reason: "Escalating urgent requirement",
    })
  })
})

describe("admin blood donor/request/enquiry schemas", () => {
  it("validates adminSearchBloodDonorsSchema pagination and filters", () => {
    expect(adminSearchBloodDonorsSchema.parse({})).toEqual({
      only_eligible_cooldown: false,
      page: 1,
      page_size: 20,
    })

    expect(
      adminSearchBloodDonorsSchema.parse({
        blood_group: "B+",
        city_area: "  Silchar ",
        only_available: true,
        only_eligible_cooldown: true,
        only_verified: false,
        page: "2",
        page_size: "50",
      }),
    ).toEqual({
      blood_group: "B+",
      city_area: "Silchar",
      only_available: true,
      only_eligible_cooldown: true,
      only_verified: false,
      page: 2,
      page_size: 50,
    })

    expect(
      adminSearchBloodDonorsSchema.safeParse({ page: 0 }).success,
    ).toBe(false)
    expect(
      adminSearchBloodDonorsSchema.safeParse({ page_size: 101 }).success,
    ).toBe(false)
  })

  it("validates adminUpdateBloodDonorSchema requires at least one field and rejects future date", () => {
    expect(
      adminUpdateBloodDonorSchema.safeParse({ donor_id: VALID_UUID_1 }).success,
    ).toBe(false)

    expect(
      adminUpdateBloodDonorSchema.safeParse({
        donor_id: VALID_UUID_1,
        last_donated_on: futureIsoDateDaysFromNow(2),
      }).success,
    ).toBe(false)

    expect(
      adminUpdateBloodDonorSchema.parse({
        donor_id: VALID_UUID_1,
        is_verified: true,
        is_available: false,
        notes: "  Verified ID at blood camp  ",
      }),
    ).toEqual({
      donor_id: VALID_UUID_1,
      is_verified: true,
      is_available: false,
      notes: "Verified ID at blood camp",
    })
  })

  it("validates adminUpdateBloodRequestSchema and adminUpdateContactEnquirySchema", () => {
    expect(CONTACT_ENQUIRY_STATUSES).toEqual(["open", "responded", "closed"])

    expect(
      adminUpdateBloodRequestSchema.parse({
        request_id: VALID_UUID_1,
        status: "fulfilled",
        admin_notes: "  2 units arranged at SMCH  ",
      }),
    ).toEqual({
      request_id: VALID_UUID_1,
      status: "fulfilled",
      admin_notes: "2 units arranged at SMCH",
    })

    expect(
      adminUpdateContactEnquirySchema.parse({
        enquiry_id: VALID_UUID_1,
        status: "responded",
      }),
    ).toEqual({
      enquiry_id: VALID_UUID_1,
      status: "responded",
    })

    expect(
      adminUpdateContactEnquirySchema.safeParse({
        enquiry_id: VALID_UUID_1,
        status: "dismissed",
      }).success,
    ).toBe(false)
  })
})

describe("publicContactEnquirySchema", () => {
  it("requires at least one contact method (phone or email)", () => {
    expect(
      publicContactEnquirySchema.safeParse({
        full_name: "Citizen Name",
        subject: "Ambulance Partnership",
        message: "We want to volunteer for the foundation.",
      }).success,
    ).toBe(false)

    expect(
      publicContactEnquirySchema.safeParse({
        full_name: "Citizen Name",
        phone: "",
        email: "",
        subject: "Ambulance Partnership",
        message: "We want to volunteer for the foundation.",
      }).success,
    ).toBe(false)

    expect(
      publicContactEnquirySchema.parse({
        full_name: "Citizen Name",
        phone: "9876543210",
        subject: "Volunteer",
        message: "We want to volunteer for the foundation.",
      }),
    ).toEqual({
      full_name: "Citizen Name",
      phone: "+919876543210",
      email: null,
      subject: "Volunteer",
      message: "We want to volunteer for the foundation.",
    })

    expect(
      publicContactEnquirySchema.parse({
        full_name: "Citizen Name",
        email: "Citizen@Example.com",
        subject: "Donation Query",
        message: "Question regarding Section 80G certificate.",
      }),
    ).toEqual({
      full_name: "Citizen Name",
      phone: null,
      email: "citizen@example.com",
      subject: "Donation Query",
      message: "Question regarding Section 80G certificate.",
    })
  })
})

describe("device token & notification schemas", () => {
  it("validates registerDeviceTokenSchema, deactivateDeviceTokenSchema, markNotificationsReadSchema, and dispatchNotificationSchema", () => {
    expect(
      registerDeviceTokenSchema.parse({
        fcm_token: "  fcm_token_valid_1234567890  ",
        platform: "android",
        device_id: "  pixel-8-pro  ",
      }),
    ).toEqual({
      fcm_token: "fcm_token_valid_1234567890",
      platform: "android",
      device_id: "pixel-8-pro",
    })

    expect(
      registerDeviceTokenSchema.safeParse({
        fcm_token: "short",
        platform: "android",
      }).success,
    ).toBe(false)

    expect(
      deactivateDeviceTokenSchema.parse({
        fcm_token: "  fcm_token_valid_1234567890 ",
      }),
    ).toEqual({
      fcm_token: "fcm_token_valid_1234567890",
    })

    expect(
      markNotificationsReadSchema.parse({ notification_ids: null }),
    ).toEqual({ notification_ids: null })

    expect(
      markNotificationsReadSchema.parse({
        notification_ids: [VALID_UUID_1, VALID_UUID_2],
      }),
    ).toEqual({
      notification_ids: [VALID_UUID_1, VALID_UUID_2],
    })

    expect(
      markNotificationsReadSchema.safeParse({ notification_ids: [] }).success,
    ).toBe(false)

    expect(
      dispatchNotificationSchema.parse({
        user_id: VALID_UUID_1,
        type: "blood_request_emergency",
        title: "Emergency Blood Needed",
        body: "O+ needed at SMCH",
        data: { blood_group: "O+" },
      }),
    ).toEqual({
      user_id: VALID_UUID_1,
      type: "blood_request_emergency",
      title: "Emergency Blood Needed",
      body: "O+ needed at SMCH",
      data: { blood_group: "O+" },
      send_sms: false,
    })
  })
})
