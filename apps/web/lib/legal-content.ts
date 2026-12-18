import { CONTACT_EMAIL } from "@/lib/contact-content"
import { SITE } from "@/lib/site-content"

/**
 * Privacy Policy and Terms of Use content.
 *
 * Drafted from the platform's real data flows (docs/architecture.md) and common
 * practice on Indian NGO sites, against the IT Act 2000, the SPDI Rules 2011,
 * the Digital Personal Data Protection Act 2023, the Income Tax Act (80G) and
 * the FCRA 2010.
 * TODO(legal): have a lawyer review both documents before launch, and fill in
 * the registration details and Grievance Officer name marked below.
 */

export type LegalSubsection = {
  title: string
  paragraphs?: string[]
  items?: string[]
}

export type LegalSection = {
  /** URL fragment, e.g. "information-we-collect". */
  id: string
  title: string
  paragraphs?: string[]
  items?: string[]
  subsections?: LegalSubsection[]
}

export type LegalDocument = {
  title: string
  /** ISO date, used for <time> and structured data. */
  lastUpdated: string
  intro: string[]
  summary: { title: string; points: string[] }
  sections: LegalSection[]
}

export const LEGAL_LAST_UPDATED = "2026-12-10"

const ORG = SITE.legalName

/** TODO(legal): replace with the registered office and Grievance Officer's name. */
export const GRIEVANCE_OFFICER = {
  title: "Grievance Officer",
  name: `Grievance Officer, ${ORG}`,
  email: CONTACT_EMAIL,
  phone: SITE.helpline,
  address: "Civil Lines, Near VNMC Hospital, Yavatmal 445001, Maharashtra",
  hours: "Mon – Sat, 9 AM – 7 PM",
}

export const PRIVACY_POLICY: LegalDocument = {
  title: "Privacy Policy",
  lastUpdated: LEGAL_LAST_UPDATED,
  intro: [
    `${ORG} ("we", "us", "our") runs a voluntary blood donor network, an ambulance service and a medical emergency aid programme. To do this work we need some of your personal data, including health information. This policy explains what we collect, why, who we share it with and the choices you have.`,
    "It applies to this website, our mobile app, our helpline and our blood donation camps. By using them, you agree to the practices described here.",
  ],
  summary: {
    title: "The short version",
    points: [
      "We never sell your data or share it with advertisers.",
      "Health details are used only to check donor eligibility and coordinate care.",
      "Your phone number is shared with a patient's family only with your consent.",
      "Card and UPI details are handled by our payment partner, never stored by us.",
      "You can ask us to correct or delete your data at any time.",
    ],
  },
  sections: [
    {
      id: "information-we-collect",
      title: "Information we collect",
      paragraphs: [
        "We collect only what we need for the service you use. Some of it is sensitive personal data under Indian law, such as health and financial information, and we treat it with extra care.",
      ],
      subsections: [
        {
          title: "Blood donors",
          items: [
            "Name, date of birth, gender, phone number, email, city and area.",
            "Blood group, weight, date of last donation and answers to the health screening questions.",
            "Your availability and your preferred way of being contacted.",
          ],
        },
        {
          title: "Blood requests and medical aid applications",
          items: [
            "Patient name, age, blood group, units required and urgency.",
            "Hospital name, ward, treating doctor and attendant contact details.",
            "For medical aid: diagnosis, cost estimate, prescriptions, hospital bills, identity proof and income documents you upload.",
          ],
        },
        {
          title: "Monetary donations",
          items: [
            "Name, email, phone number and donation amount.",
            "For an 80G tax receipt: PAN, full name as on PAN and postal address.",
            "Payment status and transaction reference from our payment partner. We do not see or store your card, UPI or net-banking credentials.",
          ],
        },
        {
          title: "Ambulance service",
          items: [
            "Pickup and drop locations, and your live location while a booking is active.",
            "For ambulance riders: identity and KYC documents, driving licence, vehicle details and location while on duty.",
          ],
        },
        {
          title: "Information collected automatically",
          items: [
            "Device and browser type, IP address, pages visited and time of visit, used for security and to fix problems.",
            "A device token so our app can send you push notifications, if you allow them.",
          ],
        },
      ],
    },
    {
      id: "how-we-use",
      title: "How we use your information",
      items: [
        "To verify blood requests and match them with eligible donors nearby.",
        "To send emergency blood alerts by SMS, push notification or phone call.",
        "To assess medical aid applications and pay approved amounts directly to the hospital.",
        "To dispatch an ambulance and show you the assigned rider's location during your ride.",
        "To process donations and issue receipts and 80G certificates.",
        "To reply to your questions and send updates about camps you registered for.",
        "To prevent fraud, misuse and fake requests, and to meet our legal obligations.",
      ],
      paragraphs: [
        "We will not use your data for any other purpose without asking you first.",
      ],
    },
    {
      id: "sharing",
      title: "When we share information",
      paragraphs: [
        "We share personal data only when it is needed to help a patient, process a donation or comply with the law:",
      ],
      items: [
        "With a patient or their attendant: a matched donor's first name and phone number, only after the donor agrees to help.",
        "With licensed blood banks and hospitals: what they need to arrange a transfusion or accept an aid payment.",
        "With service providers who work on our behalf: hosting (Supabase), payments (Razorpay), SMS gateways, push notifications (Firebase Cloud Messaging) and bot protection (Cloudflare Turnstile). They may use the data only to provide their service to us.",
        "With the Income Tax Department: donor name, PAN, address and amount, as required when filing 80G statements (Form 10BD).",
        "With government or law-enforcement agencies, when the law requires it or to protect someone's life or safety.",
      ],
    },
    {
      id: "public-information",
      title: "What we never make public",
      paragraphs: [
        "We do not publish patient names, diagnoses, hospital bills or donor contact details. Case stories and photos appear on our website or social media only with the written consent of the patient or their family, and may be anonymised.",
      ],
    },
    {
      id: "cookies",
      title: "Cookies",
      paragraphs: [
        "We use essential cookies to keep you signed in and to protect forms from bots. We do not use advertising or cross-site tracking cookies. You can block cookies in your browser settings, but sign-in and some forms may then stop working.",
      ],
    },
    {
      id: "retention",
      title: "How long we keep data",
      items: [
        "Donor profiles: while your registration is active. You can deactivate it at any time.",
        "Blood requests and ambulance bookings: up to 3 years after closure, for audit and safety reviews.",
        "Medical aid case files: up to 8 years, as required for our audited accounts.",
        "Donation and 80G records: at least 8 years, as required by the Income Tax Act.",
        "Live ambulance location: only the latest position is kept, and access ends when the ride ends.",
      ],
      paragraphs: [
        "After these periods, data is deleted or anonymised so it can no longer identify you.",
      ],
    },
    {
      id: "security",
      title: "How we protect your data",
      paragraphs: [
        "Data is encrypted in transit (HTTPS) and at rest. Access is limited to staff and volunteers who need it for their role, every table is protected by row-level access rules, and uploaded documents are kept in private storage. Admin actions are logged.",
        "No system is completely secure. If a breach affects you, we will inform you and the Data Protection Board of India as the law requires.",
      ],
    },
    {
      id: "your-rights",
      title: "Your rights",
      paragraphs: [
        "Under the Digital Personal Data Protection Act, 2023 you can:",
      ],
      items: [
        "Ask what personal data we hold about you and how we use it.",
        "Correct or update inaccurate or incomplete data.",
        "Withdraw consent and ask us to delete your data, unless we must keep it by law (for example, 80G records).",
        "Opt out of camp and fundraising messages. Emergency alerts stop when you deactivate your donor profile.",
        "Nominate someone to exercise these rights if you die or become unable to.",
        "Raise a complaint with our Grievance Officer, and then with the Data Protection Board of India.",
      ],
    },
    {
      id: "children",
      title: "Children",
      paragraphs: [
        "You must be 18 or older to register as a blood donor or create an account. Requests and aid applications for a patient under 18 must be made by a parent or legal guardian, who consents on the child's behalf.",
      ],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      paragraphs: [
        "We may update this policy when our services or the law change. The date at the top shows the latest version. For significant changes we will notify registered users by email, SMS or an in-app message before they take effect.",
      ],
    },
  ],
}

export const TERMS_OF_USE: LegalDocument = {
  title: "Terms of Use",
  lastUpdated: LEGAL_LAST_UPDATED,
  intro: [
    // TODO(legal): add the registration type and number (trust / society / Section 8 company).
    `These terms govern your use of the website, mobile app and services of ${ORG}, a not-for-profit organisation registered in India.`,
    "By using our services you agree to these terms and to our Privacy Policy. If you do not agree, please do not use them.",
  ],
  summary: {
    title: "The short version",
    points: [
      "In a life-threatening emergency, call 108 or go to the nearest hospital first.",
      "We coordinate voluntary donors; we are not a blood bank or hospital.",
      "Blood is never bought or sold through us. Donation is always voluntary.",
      "Give honest information: fake requests put real patients at risk.",
      "Donations are generally non-refundable once an 80G receipt is issued.",
    ],
  },
  sections: [
    {
      id: "our-role",
      title: "Our role",
      paragraphs: [
        "We connect patients with voluntary blood donors and licensed blood banks, run donation camps, operate an ambulance network and give financial aid for medical emergencies.",
        "We are not a hospital, blood bank or medical practitioner, and nothing on this site is medical advice. Blood is collected, tested and issued only by licensed blood banks under the Drugs and Cosmetics Act, 1940 and NBTC guidelines. Treatment decisions rest with the treating doctor.",
      ],
    },
    {
      id: "no-guarantee",
      title: "No guarantee of availability",
      paragraphs: [
        "We work hard to respond quickly, but we cannot guarantee that a donor, blood unit, ambulance or aid payment will be available in time for any request. Response times shown on this site are targets, not promises. Always keep the hospital informed and use every other option available to you.",
      ],
    },
    {
      id: "eligibility",
      title: "Who can use our services",
      items: [
        "You must be 18 or older and able to enter a binding contract under Indian law.",
        "A parent or legal guardian must act for a patient under 18.",
        "If you act for an organisation, you confirm you are authorised to do so.",
      ],
    },
    {
      id: "accounts",
      title: "Your account",
      paragraphs: [
        "Keep your login and one-time passwords (OTPs) private. You are responsible for activity on your account. Tell us immediately if you think someone else has accessed it. We may suspend accounts that give false information or misuse the service.",
      ],
    },
    {
      id: "blood-donors",
      title: "Blood donors",
      items: [
        "Blood donation is voluntary and unpaid. Never accept or ask for money, gifts or favours for donating.",
        "Answer health screening questions honestly. The blood bank's medical officer makes the final decision on whether you can donate.",
        "You may decline any request at any time, without giving a reason.",
        "Keep your availability up to date so we do not alert you when you cannot donate.",
      ],
    },
    {
      id: "blood-requests",
      title: "Blood requests and medical aid",
      items: [
        "Requests must be for a real patient admitted to or scheduled at a hospital, supported by a doctor's requisition.",
        "Never offer donors money. Report anyone who demands payment for blood.",
        "Medical aid is granted at our discretion after verification and is paid only to the hospital. Submitting an application does not guarantee approval.",
        "Forged documents or false requests will be reported to the police.",
      ],
    },
    {
      id: "ambulance",
      title: "Ambulance service",
      paragraphs: [
        "Ambulances are operated by independent riders approved by us. Riders must hold valid licences, insurance and vehicle documents, and follow traffic law. Fares shown in the app are confirmed before the ride. Ambulance riders also agree to a separate rider agreement and subscription terms.",
      ],
    },
    {
      id: "donations",
      title: "Donations, receipts and refunds",
      items: [
        "Donations are processed in Indian Rupees by our payment partner, Razorpay.",
        "To receive an 80G receipt you must give your correct name, PAN and address. We are not responsible for a lost tax benefit if these details are wrong.",
        "Donations are used for our charitable objectives. A donation to a specific cause may be used for our general work if that need has already been met.",
        "We can accept foreign contributions only through an FCRA-registered account. Please contact us before donating from outside India.",
        `If an amount was charged in error, email ${CONTACT_EMAIL} within 7 days with the transaction details. We will reply within 7 working days. Refunds cannot be made once an 80G receipt has been issued and reported to the Income Tax Department.`,
      ],
    },
    {
      id: "acceptable-use",
      title: "Acceptable use",
      paragraphs: ["You agree not to:"],
      items: [
        "Submit fake, duplicate or prank blood requests, bookings or alerts.",
        "Use donor contact details for anything other than the request you were matched on.",
        "Collect data from the site with bots or scrapers, or try to break its security.",
        "Upload content that is unlawful, misleading or infringes someone else's rights.",
        "Impersonate our staff, volunteers or another person.",
      ],
    },
    {
      id: "intellectual-property",
      title: "Our content",
      paragraphs: [
        `The ${ORG} name, logo, text and design of this site belong to us. You may share our pages and campaign posters to promote blood donation, but not alter them or use them commercially without written permission.`,
      ],
    },
    {
      id: "third-party",
      title: "Third-party links and services",
      paragraphs: [
        "Our site links to maps, payment pages and social media run by others. We are not responsible for their content or privacy practices.",
      ],
    },
    {
      id: "liability",
      title: "Limitation of liability",
      paragraphs: [
        'Our services are provided free and on an "as is" basis. To the extent the law allows, we are not liable for any loss arising from the unavailability of a donor, blood unit, ambulance or aid; from the acts of donors, blood banks, hospitals or riders; or from information you or others provide. Nothing in these terms limits liability that cannot be limited under Indian law.',
        "You agree to indemnify us against claims arising from your breach of these terms or misuse of our services.",
      ],
    },
    {
      id: "termination",
      title: "Suspension and termination",
      paragraphs: [
        "We may suspend or close an account, or refuse a request, if these terms are breached or to protect patients, donors or riders. You can close your account at any time from your profile or by contacting us.",
      ],
    },
    {
      id: "changes",
      title: "Changes to these terms",
      paragraphs: [
        "We may update these terms. The date at the top shows the latest version. Continuing to use our services after a change means you accept the updated terms.",
      ],
    },
    {
      id: "governing-law",
      title: "Governing law and disputes",
      paragraphs: [
        "These terms are governed by the laws of India. We will first try to resolve any dispute through our Grievance Officer. If it cannot be resolved, the courts at Yavatmal, Maharashtra will have exclusive jurisdiction.",
      ],
    },
  ],
}
