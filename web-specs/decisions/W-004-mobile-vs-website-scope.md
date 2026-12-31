# W-ADR-004: What Lives in the Mobile App vs the Website

- **Status:** Accepted
- **Date:** 2026-12-17
- **Deciders:** Raj (web + mobile UI)
- **Changes:** `web-specs/README.md`, W02, W04, W07 specs (scope notes)

## Context

The mobile branch (`Feature/Raj-Android-UI`, merged 2026-12-17) has user screens for blood, donor alerts and a Donate tab next to the ambulance flow. The website already has donation, donor, volunteer, medical help, camps and contact pages. The scope of each surface needed a single rule.

## Decision

**Mobile app — for users, only two things:**

1. **Book an ambulance** — the full journey: request, compare drivers, choose a time, upcoming trips, tracking, trip payment, fare-change approval, fare confirmation, rating and trip complaints (backend Phase 20).
2. **Request blood.**

Plus sign-in (phone OTP) and the minimal profile these two need. **Drivers** (riders) also use the mobile app for onboarding, documents, inbox, calendar, trips and dues (W-ADR-002, backend Phase 21.1–21.2).

**Website — everything else:**

- Public: home, about, donate (Razorpay + 80G receipt), become a blood donor, donor eligibility, request blood (also here, guests allowed), become a volunteer, medical help, camps, contact, legal pages.
- Signed-in user profile: account details, donor status, donation history and receipts.
- Admin portal: all NGO operations (users, drivers, approvals, blood, donors, enquiries, finance, ambulance operations, settings, audit).

## Consequences

- Web phases need **no new pages** for this rule: donations (W04), donor registration and blood (W07), volunteers, medical aid and camps (W09) are already website features. Trip payment, fare confirmation, feedback and trip complaints stay in the app because they are part of the ambulance booking journey (W04 §3.2, W06 §3.2 unchanged).
- The website profile does not show ambulance bookings; they live in the app.
- **Mobile follow-up (not web track):** the merged mobile UI has a **Donate** tab (`(user)/(tabs)/donate.tsx`) and a **donor alert** screen (`(user)/donor-alert/[id].tsx`, `features/blood/mock-donor-alerts.ts`). Under this rule they leave the app; the app can link out to the website's `/donate` and `/become-donor` instead.
- **Open question for Abu:** emergency blood alerts to donors currently go by FCM push and SMS (backend Phase 9). If donors do not use the app, push cannot reach them; confirm SMS (and possibly email) is the donor channel.

## Update 2026-12-31 (Raj)

The Donate tab was removed, but answering an emergency blood alert stays in the app: matching donors see it at the top of the Blood tab and can say yes or no (backend B07). Donor registration and money donations stay on the website.
