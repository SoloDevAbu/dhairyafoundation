import {
  DONOR_MAX_AGE,
  DONOR_MIN_AGE,
  DONOR_MIN_GAP_DAYS,
  DONOR_MIN_WEIGHT_KG,
} from "@workspace/shared/constants"

/**
 * Blood donor eligibility content for /donor-eligibility.
 *
 * Sources (checked December 2026):
 * - Drugs and Cosmetics Rules 1945, Schedule F Part XII-B "Criteria for blood
 *   donation", as amended by G.S.R. 166(E), 11 March 2020.
 * - NBTC "Guidelines for Blood Donor Selection & Blood Donor Referral", 2017.
 * - NBTC decision of 5 May 2021 on COVID-19 vaccination (14-day deferral).
 * Where the 2017 NBTC guidelines are stricter than the older Schedule F table,
 * the stricter value is shown. The page always says the blood centre's medical
 * officer makes the final decision. Review these values when NBTC revises them.
 */

export const ELIGIBILITY_LAST_REVIEWED = "2026-12-10"

export type BasicCriterion = {
  label: string
  value: string
  note: string
}

export const BASIC_CRITERIA: BasicCriterion[] = [
  {
    label: "Age",
    value: `${DONOR_MIN_AGE}–${DONOR_MAX_AGE} years`,
    note: "First-time donors should be 60 or younger. Apheresis donors: 18–60 years.",
  },
  {
    label: "Weight",
    value: `${DONOR_MIN_WEIGHT_KG} kg or more`,
    note: "45–55 kg donors give 350 ml; above 55 kg, 450 ml. Apheresis needs 50 kg.",
  },
  {
    label: "Haemoglobin",
    value: "12.5 g/dL or more",
    note: "Checked with a finger-prick test at the camp. Thalassaemia trait is fine if Hb is normal.",
  },
  {
    label: "Gap since last donation",
    value: `${DONOR_MIN_GAP_DAYS.male} days (men) · ${DONOR_MIN_GAP_DAYS.female} days (women)`,
    note: "Counted from your last whole-blood donation.",
  },
]

export const HEALTH_CHECKS: BasicCriterion[] = [
  {
    label: "Blood pressure",
    value: "Up to 140/90 mmHg",
    note: "Well-controlled BP on tablets is usually accepted if the dose hasn't changed recently.",
  },
  {
    label: "Pulse",
    value: "60–100 per minute",
    note: "Should be regular.",
  },
  {
    label: "Temperature",
    value: "No fever",
    note: "Normal body temperature on the day of donation.",
  },
  {
    label: "General health",
    value: "Feeling well",
    note: "No cold, cough, sore throat or infection on the day, and no skin problem at the needle site.",
  },
]

export type Deferral = {
  condition: string
  wait: string
  detail?: string
}

export type DeferralGroup = {
  id: string
  title: string
  items: Deferral[]
}

/** Temporary deferrals: you can donate again after the wait. */
export const TEMPORARY_DEFERRALS: DeferralGroup[] = [
  {
    id: "illness",
    title: "Illness & infection",
    items: [
      {
        condition: "Fever, cold, flu or sore throat",
        wait: "Until fully recovered",
        detail: "Wait at least 2 weeks after symptoms end.",
      },
      {
        condition: "Antibiotics",
        wait: "2 weeks",
        detail: "After the last dose.",
      },
      {
        condition: "Malaria (treated)",
        wait: "3 months",
        detail: "After full recovery.",
      },
      {
        condition: "Typhoid",
        wait: "12 months",
        detail: "After recovery.",
      },
      {
        condition: "Jaundice or hepatitis A / E",
        wait: "12 months",
        detail: "After recovery.",
      },
      {
        condition: "Hepatitis patient in the family or close contact",
        wait: "12 months",
      },
      {
        condition: "Tuberculosis",
        wait: "2 years",
        detail: "After completing treatment.",
      },
    ],
  },
  {
    id: "procedures",
    title: "Procedures & treatment",
    items: [
      { condition: "Major surgery", wait: "12 months" },
      { condition: "Minor surgery", wait: "6 months" },
      {
        condition: "Dental surgery or extraction",
        wait: "6 months",
        detail: "Cleaning or a filling: wait until the gum has healed.",
      },
      {
        condition: "Received blood transfusion",
        wait: "12 months",
      },
      {
        condition: "Tattoo, body piercing or acupuncture",
        wait: "12 months",
      },
    ],
  },
  {
    id: "vaccines",
    title: "Vaccines & injections",
    items: [
      {
        condition: "COVID-19 vaccine",
        wait: "14 days",
        detail: "After each dose.",
      },
      {
        condition: "Live vaccines",
        wait: "28 days",
        detail: "Oral polio, measles, mumps, rubella, yellow fever.",
      },
      {
        condition: "Inactivated vaccines",
        wait: "15 days",
        detail: "Cholera, typhoid, diphtheria, tetanus, plague.",
      },
      {
        condition: "Rabies vaccine after an animal bite",
        wait: "12 months",
      },
      {
        condition: "Immunoglobulin injection",
        wait: "12 months",
        detail: "For example hepatitis B immunoglobulin.",
      },
    ],
  },
  {
    id: "women",
    title: "Women's health",
    items: [
      { condition: "Menstruation", wait: "Until your period ends" },
      {
        condition: "Pregnancy and childbirth",
        wait: "12 months",
        detail: "After delivery.",
      },
      {
        condition: "Miscarriage or abortion",
        wait: "6 months",
      },
      {
        condition: "Breastfeeding",
        wait: "Until you stop",
        detail: "For the whole breastfeeding period.",
      },
    ],
  },
  {
    id: "lifestyle",
    title: "Lifestyle",
    items: [
      {
        condition: "Alcohol",
        wait: "48 hours",
        detail: "Do not donate under the influence of alcohol.",
      },
      {
        condition: "Night shift or no sleep",
        wait: "Until rested",
        detail: "Have a full night's sleep before you donate.",
      },
    ],
  },
]

/** Permanent deferrals: these donors should not give blood. */
export const PERMANENT_DEFERRALS: string[] = [
  "HIV infection or AIDS, or a positive HIV test",
  "Hepatitis B or hepatitis C infection",
  "Syphilis or gonorrhoea, even if treated",
  "Cancer (now or in the past)",
  "Heart disease, including heart attack or angina",
  "Diabetes treated with insulin",
  "Chronic kidney disease or liver disease (cirrhosis)",
  "Bleeding disorders such as haemophilia",
  "Epilepsy, schizophrenia or leprosy",
  "Severe asthma on regular treatment",
  "Polycythaemia vera and other blood cancers",
  "Endocrine disorders such as uncontrolled thyroid disease",
  "Unexplained weight loss",
  "Injecting drugs or multiple sexual partners",
]

/** Conditions people often worry about, that usually do not stop donation. */
export const USUALLY_OK: { condition: string; note: string }[] = [
  {
    condition: "Diabetes on tablets",
    note: "Accepted if well controlled and you have no complications.",
  },
  {
    condition: "High BP on tablets",
    note: "Accepted if your BP is within limits on the day.",
  },
  {
    condition: "Thalassaemia trait",
    note: "Accepted if your haemoglobin meets the limit.",
  },
  {
    condition: "Vitamins & contraceptive pills",
    note: "No need to stop them before donating.",
  },
]

export type Step = { title: string; points: string[] }

export const DONATION_STEPS: Step[] = [
  {
    title: "Before you donate",
    points: [
      "Sleep well the night before.",
      "Eat a light meal within 3–4 hours of donating. Never donate on an empty stomach.",
      "Drink 2–3 extra glasses of water or juice.",
      "Avoid alcohol for 48 hours and smoking for 2 hours.",
      "Bring a photo ID and a list of any medicines you take.",
    ],
  },
  {
    title: "At the camp",
    points: [
      "Fill in a short health questionnaire. Answer honestly: it protects you and the patient.",
      "A doctor checks your weight, pulse, BP, temperature and haemoglobin.",
      "Donation itself takes 8–10 minutes, with a fresh sterile needle used only for you.",
      "The whole visit takes about 30–45 minutes.",
    ],
  },
  {
    title: "After you donate",
    points: [
      "Rest for 10–15 minutes and have the snacks and drink offered.",
      "Keep the bandage on for 4–6 hours. If it bleeds, press and raise your arm.",
      "Drink plenty of fluids for the next 24 hours.",
      "Avoid heavy exercise, lifting and long drives for the rest of the day.",
      "If you feel dizzy, lie down with your feet raised and call us.",
    ],
  },
]

export const ELIGIBILITY_FAQS = [
  {
    question: "How often can I donate blood?",
    answer: `Men can donate whole blood once every ${DONOR_MIN_GAP_DAYS.male} days (3 months) and women once every ${DONOR_MIN_GAP_DAYS.female} days (4 months). Your body replaces the plasma within a day and the red cells within a few weeks.`,
  },
  {
    question: "Can I donate if I have diabetes or high blood pressure?",
    answer:
      "Yes, if it is well controlled with tablets and you feel well. People with diabetes who need insulin cannot donate. The doctor at the camp will check your BP before donation.",
  },
  {
    question: "I got a tattoo recently. When can I donate?",
    answer:
      "Wait 12 months after a tattoo, body piercing or acupuncture. This protects patients from infections that may not show up in tests straight away.",
  },
  {
    question: "Can women donate during their period?",
    answer:
      "Please wait until your period is over. Pregnant women, new mothers (for 12 months after delivery) and breastfeeding mothers should not donate.",
  },
  {
    question: "Does donating blood hurt or make me weak?",
    answer:
      "You feel a quick pinch from the needle. Most people return to normal activity the same day. Rest, fluids and a good meal help you recover quickly.",
  },
  {
    question: "Is my blood tested?",
    answer:
      "Yes. Every unit is tested for HIV, hepatitis B, hepatitis C, syphilis and malaria, and for your blood group. If a test needs follow-up, the blood centre will contact you confidentially.",
  },
  {
    question: "Who makes the final decision?",
    answer:
      "The medical officer at the blood centre or camp. This page is a guide. If you are unsure about a condition or a medicine, call our helpline and we will check for you before you travel.",
  },
]

export const ELIGIBILITY_SOURCES = [
  "Drugs and Cosmetics Rules, 1945: Schedule F, Part XII-B, as amended by G.S.R. 166(E), 2020",
  "National Blood Transfusion Council (NBTC): Guidelines for Blood Donor Selection & Referral, 2017",
  "NBTC: COVID-19 vaccination and blood donation, May 2021",
]
