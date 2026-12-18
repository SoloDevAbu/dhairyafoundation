// Content for the public /ambulance page, explaining Ambulance V2 booking
// (docs/product-requirements.md). Example drivers are fictional.

export const AMBULANCE_LAST_REVIEWED = "2026-12-18"

export const BOOKING_STEPS = [
  {
    title: "Enter pickup and drop",
    description:
      "Open the app and set where the patient is and which hospital to go to. We show the shortest road route and its distance.",
  },
  {
    title: "Send one request",
    description:
      "Your request goes to every verified ambulance driver in your pickup city at the same time. Nobody is assigned automatically.",
  },
  {
    title: "Compare drivers",
    description:
      "Drivers who can help accept with their own price per km. Compare the ambulance type, facilities, rating and total fare side by side.",
  },
  {
    title: "Pick a free time",
    description:
      "Choose the driver you trust, then a free time slot from their calendar, up to 30 days ahead. Your booking is confirmed instantly.",
  },
  {
    title: "Track and pay after",
    description:
      "Follow the ambulance live on the map once the driver leaves. Pay in cash or online only after the trip is complete.",
  },
] as const

export const EXAMPLE_ROUTE = { from: "Yavatmal", to: "Nagpur", km: 152 }

export const EXAMPLE_QUOTES = [
  { driver: "Driver A", category: "Basic", facilities: "Stretcher", rate: 15, rating: "4.6 ★" },
  { driver: "Driver B", category: "Medium", facilities: "Stretcher, Oxygen", rate: 20, rating: "4.8 ★" },
  { driver: "Driver C", category: "Advanced", facilities: "Oxygen, Monitor, Paramedic", rate: 30, rating: "New" },
] as const

export const AMBULANCE_CATEGORIES = [
  {
    name: "Basic",
    description: "Patient transport for stable patients: hospital visits, discharge, dialysis and check-ups.",
  },
  {
    name: "Medium",
    description: "For patients who may need oxygen or closer monitoring on the way.",
  },
  {
    name: "Advanced",
    description: "Critical-care transfers between hospitals with equipment and a trained attendant.",
  },
] as const

export const AMBULANCE_FAQS = [
  {
    question: "Is this an emergency ambulance service?",
    answer:
      "No. Dhairya Foundation ambulance booking is for planned and scheduled journeys such as hospital transfers, discharge and treatment visits. In a medical emergency, call 108 or 112 immediately.",
  },
  {
    question: "How is the fare calculated?",
    answer:
      "Fare = road distance in km × the driver's own rate per km. There is no base fare and no hidden charge. The rate is fixed when the driver accepts and does not change after you confirm.",
  },
  {
    question: "Who chooses the driver?",
    answer:
      "You do. All verified drivers in your pickup city receive your request. Several can accept; you compare them and pick one. Our team never assigns a driver on your behalf.",
  },
  {
    question: "When do I pay?",
    answer:
      "After the trip is complete. You can pay the driver in cash or pay online in the app. Nothing is charged when you book.",
  },
  {
    question: "Can I change the time or cancel?",
    answer:
      "Yes. You can move the booking to another free time of the same driver, or cancel it before the driver starts the trip. There is no cancellation fee.",
  },
  {
    question: "Are the drivers verified?",
    answer:
      "Every driver and ambulance is checked by our team: licence, registration, insurance and permits. Facilities such as oxygen or a monitor are shown only after we verify them on that ambulance.",
  },
  {
    question: "Which cities are covered?",
    answer:
      "We currently serve Yavatmal, Pune, Nagpur and Amravati in Maharashtra. The app tells you right away if your pickup is outside these cities.",
  },
] as const
