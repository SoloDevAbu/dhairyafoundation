# ADR-013 · Donation photo proof before a blood request is fulfilled

**Status** — Proposed (2026-12-17, Raj). Needs NGO and backend (Abu) sign-off before Phase 09b starts.

## Context

Today a blood request moves to `fulfilled` when an admin picks that status in `admin_update_blood_request` (Phase 09). Nothing records **who** donated, **when**, or shows that the donation really happened. Donor history (`blood_donors.last_donated_on`) is not updated either, so the 90-day cooldown depends on donors editing it themselves.

The NGO wants proof: a request is closed only after a **photo of the donor donating** (or of the donation slip) is uploaded and checked, from the website or the mobile app.

## Decision

1. Add a **donation record** per donation against a request (`blood_request_donations`): donor (linked account or name + phone), units, donated date, the photo, who uploaded it and a review state (`pending → verified / rejected`).
2. Store photos in a new **private** Storage bucket `blood-donation-proofs`. Admins see them through short-lived signed URLs only. Photos are never public.
3. **Uploading** is allowed for: the signed-in requester of that request, the signed-in donor who donated, and admins (on behalf of a guest or by phone/WhatsApp).
4. **Closing:** `fulfilled` is allowed only when at least one donation record for that request is `verified`. The RPC enforces this; the UI only reflects it. `cancelled` and `expired` stay possible without proof.
5. When an admin verifies a donation by a linked donor, the backend sets that donor's `last_donated_on`, so the 90-day cooldown works automatically.
6. Every verify, reject and close is audited (`audit_logs`), like other admin actions.

## Consequences

- Fewer fake or forgotten "fulfilled" requests; real donation history for donors and reports.
- One more step for families and admins; guest requesters depend on the admin to upload unless the guest option below is chosen.
- Photos are personal data: the uploader must confirm the donor agreed to the photo, and a retention period is needed.

## Open questions (decide before implementation)

1. Must verified units add up to `units_required`, or is **one** verified donation enough to close?
2. Can a **guest** requester upload with Request ID + phone + Turnstile (Edge Function), or only through an admin?
3. Photo retention — delete after N months, keeping the donation record?
4. Does the requester's upload also close the request automatically after admin verification, or does the admin always press "Mark fulfilled"?

See [Phase 09b spec](../specs/phase-09b-blood-donation-proof.md).
