# W-ADR-002: Rider Applications Come From the Mobile App Only

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Raj (web)
- **Changes:** `web-specs/web-phase-03-rider-management.md` §1, §3.1 rows 1–2, §4.1, §4.2, §8; `web-tasks/web-phase-03.md` Task W3.1

## Context

The W03 spec planned a public `/become-rider` page on the website, calling the `public-rider-application` Edge Function. Applying to drive also needs the rider to sign in and upload six KYC documents, which only the mobile app can do (the storage path is `{auth.uid()}/…`). A website form would create applications with no linked account, which the admin must then link by hand before approval.

## Decision

1. The website does **not** get a `/become-rider` page or nav link. Riders apply in the mobile app (`rider-apply`), which links the application to their account and lets them upload documents.
2. The admin portal shows **all** rider data: every application (pending, approved, rejected, from any source), every rider, their documents, and eligibility.
3. No account-linking UI is built. If an application without a linked account (`source = 'public_web'`, `user_id IS NULL`) ever appears, the admin can reject it or read it, but Approve stays disabled with a note that the person must apply from the app.
4. The backend `public-rider-application` Edge Function is untouched (backend scope); the web just does not call it.

## Consequences

- **Positive:** one way to apply; every application the admin reviews already has an account and can have documents; less web code and no SEO page to maintain.
- **Negative:** people without a smartphone cannot apply online; the NGO takes such requests by phone.
- **Follow-up:** if a website form is wanted later, add it with the account-linking flow from the original W03 §4.2.
- **Ambulance V2 (2026-12-17):** still valid. Backend Phase 21.1 builds driver onboarding (five documents, portrait, ambulance photo, city, facilities, rate, working hours) in the Expo app only. Admin review of that evidence is web phase W11 (W-ADR-003).
