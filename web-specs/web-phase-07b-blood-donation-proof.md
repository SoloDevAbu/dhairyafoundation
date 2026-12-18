# Web Phase 7b Specification — Blood Donation Photo Proof (Website, Admin and App)

> **Phase:** W07b of W11 (web track) — follows W07  
> **Status:** **Blocked — waiting for backend Phase 09b** (`specs/phase-09b-blood-donation-proof.md`, `docs/decisions/013-blood-donation-proof.md`)  
> **Owner:** Raj (web + mobile UI) · Backend counterpart: Abu  
> **Depends On:** W07 live checks; backend Phase 09b deployed on staging; W-ADR-001, W-ADR-004  
> **Task Checklist:** `web-tasks/web-phase-07b.md`  
> **Execution Scope:** `apps/web/**` and `apps/mobile/**` (blood screens only). No `supabase/**`.

---

## 1. Objective

A blood request is closed only after a **photo of the donation** is uploaded and verified, from the **website** or the **mobile app** (Request Blood is on both, W-ADR-004).

1. Requester (and the donor who helped) can upload a donation photo for a request.
2. Admin reviews the photo, verifies or rejects it, and only then can mark the request **Fulfilled**.
3. Everyone sees the proof status on the request.

---

## 2. Screens

### 2.1 Website — public / signed-in

| # | Page / file | What it does | Backend |
|:--|:--|:--|:--|
| 1 | Profile → **My blood requests** (new card in `/profile`) | Lists the user's own requests with status and proof status | `blood_requests` (own rows) + `list_blood_request_donations` |
| 2 | **Upload donation photo** dialog (from the card) | Donor name, phone (optional), units, donated date, photo (camera/file), "donor agreed to this photo" checkbox | Upload to `blood-donation-proofs/{request_id}/…`, then `submit_blood_donation_proof` |
| 3 | After a guest request (success screen of `/request-blood`) | Tells the guest how to send proof: sign in with the same email/phone, or the guest upload link if ADR-013 Q2 = yes | Optional Edge `public-blood-donation-proof` |
| 4 | Profile → donor card | "I donated for a request" upload for a signed-in donor (needs the Request ID) | `submit_blood_donation_proof` |

### 2.2 Website — admin

| # | Page / file | What it does | Backend |
|:--|:--|:--|:--|
| 5 | `admin/blood-requests/[id]` → new **Donation proof** panel | Photo thumbnails (signed URLs), donor, units, date, uploader; **Verify** / **Reject (reason)** | `list_blood_request_donations`, `admin_review_blood_donation` |
| 6 | Same page → **Add donation** (admin upload) | For guest or phone cases | `admin_submit_blood_donation_proof` |
| 7 | Same page → **Mark fulfilled** | Disabled with a hint until one donation is verified; maps `DONATION_PROOF_REQUIRED` | `admin_update_blood_request` |
| 8 | Blood Requests list | New "Proof" column / filter: none, pending, verified | counts |

### 2.3 Mobile app (user)

| # | Screen | What it does |
|:--|:--|:--|
| 9 | `(user)/blood-request/[id]` | Shows proof status; **Upload donation photo** button (camera or gallery via `expo-image-picker`), same fields as 2.1 #2 |
| 10 | `(user)/(tabs)/blood` | Own requests list shows "Proof needed / Under review / Verified" |

The app's Blood tab is still on mock data: connecting it to `public-blood-request` and own-request reads is a prerequisite task (W7b.1).

---

## 3. Rules

- Photo: JPEG / PNG / WebP, max 5 MB (shared upload limits); compress on device before upload in the app.
- The consent checkbox is required; photos are private (admin only, signed URLs), never shown publicly or on the website pages.
- Admins never see "Mark fulfilled" enabled without a verified donation; the backend enforces it anyway.
- Rejected proof shows the reason to the uploader, who can upload again.
- Cancel / expire remain available without proof.
- Use shadcn/ui components on the web (Dialog, Field, Input, Button, Badge); Tabler icons on web, lucide on mobile.

---

## 4. Acceptance Criteria

1. Website: signed-in requester uploads a photo → admin verifies → request can be fulfilled; unrelated user cannot upload.
2. App: same flow from `blood-request/[id]` on an Android device against staging.
3. Admin cannot mark fulfilled before verification; error text is clear if raced.
4. Photo URLs expire; no photo appears on public pages.
5. `pnpm --filter web typecheck lint test build` and `pnpm --filter mobile typecheck lint` pass.

---

## 5. Backend Gaps

All of Phase 09b. Plus: a read for "my blood requests" if `blood_requests` RLS does not already let the owner read own rows (check before W7b.2).
