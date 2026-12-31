# Web Phase 7 Tasks — Blood Donation & Public Enquiries

> **Specification Reference:** `web-specs/web-phase-07-blood-and-enquiries.md`  
> **Status:** Code complete — live checks pending (2026-12-15)  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Before Starting

Backend Phase 9 is done. Payloads, responses and decisions are in the W07 spec §3–§4. W07 is taken before W04–W06 at the owner's request; it does not depend on them.

---

## Progress Tracker

- [x] **Task W7.1:** Confirm backend Phase 9 is deployed; update the W07 spec with exact payloads and resolve its Backend Gaps
- [ ] **Task W7.2:** Public `/request-blood` form via `public-blood-request` (Turnstile, rate limit, broadcast result) — code done; live submit check pending
- [ ] **Task W7.3:** Public `/become-donor` via `public-blood-donor-register` (sign-up donor steps stay hidden — spec §4.5) — code done; live submit check pending
- [ ] **Task W7.4:** Public `/contact` via `public-contact-enquiry` — code done; live submit check pending
- [ ] **Task W7.5:** Profile donor status card on real `blood_donors` data — code done; browser check pending
- [ ] **Task W7.6:** Admin Blood Requests list/detail + `admin_update_blood_request` — code done; admin browser check pending
- [ ] **Task W7.7:** Admin emergency broadcast / re-broadcast via `admin-broadcast-blood-request` with delivery counts — code done; admin browser check pending
- [ ] **Task W7.8:** Admin Donors, Donor Applications (verification queue), Donor Matching and Enquiries on real data — code done; admin browser check pending
- [x] **Task W7.8b:** "Donors who said yes" card on the admin blood request page from `get_blood_request_responses` (B07: name and time only, no phone). Donors reply in the app: Blood tab, `respond_to_blood_request` (2026-12-31)
- [ ] **Task W7.9:** Full verification, mock cleanup, boundary audit & Completion Report — typecheck/lint/test (60)/build pass, mocks removed; live checks + report pending

---

## Done So Far (2026-12-15)

**Public website**

- `/request-blood`: real submit to `public-blood-request` with Turnstile; shows the reference number and how many donors were alerted; helpline shown on every error. Rebuilt with shadcn Field sections, blood-group `ToggleGroup`, urgency choice cards, `+91` `InputGroup`, `Spinner`. Centred single column; "Needed by" field and Voice Support card removed (spec §4.1, §4.9).
- `/become-donor`: last step registers through `public-blood-donor-register` (links to the account when signed in; same phone updates instead of duplicating); "Not sure" blood group is blocked.
- `/contact`: real submit to `public-contact-enquiry` (email or phone required); replaces the old `mailto:`.
- Friendly validation messages instead of technical ones ("E.164", "expected one of …").
- Guests may request blood without signing in (spec §4.8).

**Profile**

- Donor card on real `blood_donors` data: blood group, working "Available to donate" switch, 90-day eligibility; "Become a donor" prompt when not registered.

**Admin**

- Blood Requests list (status tabs, blood group filter, search, pagination) and detail page: status changes (final states locked), admin notes, send / resend emergency alert with counts, matching donors with call buttons.
- Donors List (verify, pause/resume, record donation), Donor Applications (verify / not suitable), Donor Matching (group, area, verified only), new Enquiries page (responded / close).
- Live sidebar badges: Donor Applications, Blood Requests, Enquiries. Dashboard "Urgent Blood Requests" on real data.
- Old mock files and components removed.

**Checks run**

- `pnpm --filter web typecheck`, `lint`, `test` (11 files, 60 tests) and `build` pass; `@workspace/ui` typecheck and lint pass.
- Browser (localhost, signed out): `/request-blood`, `/contact`, `/become-donor` render; client validation, blood-group and urgency selection checked.
- Boundary audit: no changes in `supabase/`, `apps/mobile/`, `packages/shared/`, backend `docs/`, `specs/`, `tasks/`.

**Still to do before ticking W7.2–W7.9**

- Real submissions on staging (use urgency "Planned" to avoid real SMS/push). If Turnstile fails, the staging secret and the local site key do not match — ask Abu.
- Signed-in profile check, and every admin page with an admin login.
- Completion Report below.

---

## Completion Report

_To be written after the live checks._

---

## Standard Verification (every task)

`pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check of the touched pages on staging.
