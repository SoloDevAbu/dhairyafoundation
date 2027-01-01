/**
 * Foundation details for the About screen. Same facts as the website
 * (apps/web/lib/site-content.ts). Change both together.
 */
export const FOUNDATION = {
  legalName: "Dhairya Social Welfare Foundation",
  appName: "Dhairya Helpline",
  city: "Yavatmal, Maharashtra",
  mission:
    "A non-profit helping families in medical need: verified ambulance booking, voluntary blood donors and medical aid.",
  address: 
    "Cotton Market Chowk, Near Ganpati Temple, Yavatmal 445001, Maharashtra",
  addressMapUrl:
    "https://www.google.com/maps/search/?api=1&query=Dhairya%20Social%20Welfare%20Foundation%2C%20Cotton%20Market%20Chowk%2C%20Near%20Ganpati%20Temple%2C%20Yavatmal%20445001%2C%20Maharashtra",
  email: "dhairyasocialwelfarefoundation@gmail.com",
  website: "https://dhairyafoundation.org",
  websiteLabel: "dhairyafoundation.org",
  privacyUrl: "https://dhairyafoundation.org/privacy-policy",
  termsUrl: "https://dhairyafoundation.org/terms-of-use",
  hours: "Helpline 24/7 · Office Mon – Sat, 9 AM – 7 PM",
} as const

export const FOUNDATION_WORK = [
  {
    key: "ambulance",
    title: "Ambulance booking",
    body: "Compare verified drivers, pick a time, pay after the trip.",
  },
  {
    key: "blood",
    title: "Blood requests & donors",
    body: "Reach nearby voluntary donors when a patient needs blood.",
  },
  {
    key: "aid",
    title: "Medical aid",
    body: "Help with treatment costs for families who cannot afford them.",
  },
  {
    key: "camps",
    title: "Blood donation camps",
    body: "Camps at colleges, offices and communities.",
  },
] as const

export const FOUNDATION_SOCIAL = [
  {
    label: "Instagram",
    href: "https://www.instagram.com/dhirya_social_w.foundation",
  },
  {
    label: "YouTube",
    href: "https://www.youtube.com/@dhairyasocialwelfarefounda6596",
  },
  { label: "Facebook", href: "https://www.facebook.com/share/1M4iSE5E6Z/" },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/company/dhairya-social-welfare-foundation/",
  },
  {
    label: "WhatsApp community",
    href: "https://chat.whatsapp.com/KW3eHju2bHXBlTGD6FpaoV",
  },
] as const
