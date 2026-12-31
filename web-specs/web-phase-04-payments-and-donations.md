# Web Phase 4 Specification — Donations, Payments & Rider Dues

> **Phase:** W04 of W11 (web track)  
> **Status:** Ready for Implementation  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** W03 complete; Backend Phase 5 (`specs/phase-05-payments-commissions-and-donations.md`); `docs/decisions/005`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-04.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

> **Scope note (W-ADR-004, 2026-12-17):** donations (form, Razorpay, 80G receipt, history) are **website only**. The mobile app's Donate tab is to be removed and link to `/donate`. Trip (ride) payments stay in the app as part of ambulance booking.

---

## 1. Objective

1. **Public donations on `/donate`** with preset or custom amounts and an optional **Section 80G** receipt, paid through **Razorpay Checkout** using an order created by the `create-donation-order` Edge Function.
2. **Receipt page** that waits for the verified webhook (the only source of truth) and then shows the receipt from `get_donation_receipt`.
3. **Donation history** on `/profile` for signed-in donors.
4. **Admin finance:** real Donations list, rider **commission dues and ledger** on the rider detail page, **record manual settlement**, and **reconcile** a stuck Razorpay order.

---

## 2. Hard Boundaries & Preservation Rules

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only).
- **Never trust the browser callback.** Razorpay's `handler` callback only moves the user to the receipt page; the page then waits for `status = 'captured'` from the backend (`docs/decisions/005`).
- No Razorpay npm package. Load `https://checkout.razorpay.com/v1/checkout.js` with `next/script`.
- No Razorpay secret anywhere in the web app. The public `razorpay_key_id` comes from the Edge Function response.

---

## 3. Scope

### 3.1 In Scope

| #   | Area                | Page / file                                                                                                            | Backend used                                                                        | Mock replaced                                   |
| :-- | :------------------ | :--------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- | :---------------------------------------------- |
| 1   | Donate form         | `app/(public)/donate/page.tsx`, `components/donate/donation-form.tsx`, `donate-sidebar.tsx`                            | `public_service_settings.donation_preset_amounts_paise`, EF `create-donation-order` | preset amounts in `lib/donate-content.ts`       |
| 2   | Checkout            | **(new)** `components/donate/razorpay-checkout.ts`                                                                     | Razorpay Checkout script                                                            | —                                               |
| 3   | Receipt             | **(new)** `app/(public)/donate/receipt/page.tsx`                                                                       | `get_donation_receipt(p_donation_id, p_razorpay_order_id)` (anon)                   | —                                               |
| 4   | Profile history     | `components/profile/donation-history-card.tsx`                                                                         | `donations` (own rows via RLS)                                                      | mock history in `lib/profile-content.ts`        |
| 5   | Admin donations     | `app/(admin)/admin/donations/page.tsx`, `components/admin/finance/*`                                                   | `donations` (admin `SELECT`)                                                        | `lib/admin-finance-content.ts` (donation parts) |
| 6   | Reconcile           | admin donations row action                                                                                             | EF `reconcile-razorpay-order`                                                       | —                                               |
| 7   | Rider dues & ledger | `app/(admin)/admin/riders/[id]/page.tsx` → new "Dues & Ledger" tab in `components/admin/riders/rider-profile-tabs.tsx` | `riders` dues columns, `rider_commission_ledger`, `rider_commission_settlements`    | rider mock tabs                                 |
| 8   | Manual settlement   | rider detail action                                                                                                    | `admin_record_rider_commission_settlement(p_rider_id, p_amount_paise, p_notes)`     | —                                               |

### 3.2 Explicit Out of Scope

- Online ride payments and rider settlement **payments** (users/riders pay in the mobile app) → mobile.
- Medical-aid finance (`lib/admin-medical-aid-finance-content.ts`, disbursements) → **W09**.
- Downloadable PDF 80G certificate (backend gives receipt data only) → later; W04 shows a printable HTML receipt.

---

## 4. Detailed Requirements

### 4.1 Donate Form

- Preset buttons from `public_service_settings.donation_preset_amounts_paise` (read on the server; fallback to the current static list if the read fails) + a custom amount.
- Validate with `createDonationOrderSchema` (`packages/shared/src/schemas/payment.ts`). The existing form uses `donationSchema` (`schemas/donation.ts`); switch the submit payload to `createDonationOrderSchema` and keep `donationSchema` only if it still adds UI-only fields.
- 80G toggle: when on, require legal name, PAN (`panSchema`, uppercase), postal address, and email or phone. When off, allow anonymous ("Anonymous Well-Wisher").
- Turnstile token + `Idempotency-Key` (one key per submit attempt; keep it on retry — W01 rule).
- Submit → `callEdgeFunction('create-donation-order', { body, turnstileToken, idempotencyKey, accessToken? })`. Send `accessToken` only if the donor is signed in (so the donation links to their account).
- Success → `{ donation_id, razorpay_order_id, razorpay_key_id, amount_paise, currency, requires_80g }` → open Checkout.

### 4.2 Razorpay Checkout

- `openRazorpayCheckout({ key: razorpay_key_id, order_id, amount, currency, name: 'Dhairya Foundation', prefill })`.
- `handler` → `router.push('/donate/receipt?d=<donation_id>&o=<razorpay_order_id>')`.
- `modal.ondismiss` → keep the form, show "Payment not completed" with a retry button (same order is reused while valid).
- **Staging demo mode:** the backend returns a demo key (`rzp_test_demo`) until real test keys exist (AGENTS.md rule 10). When the key id is the demo key, do **not** open Checkout; show a "Demo mode — payment window disabled" notice and link to the receipt page so the waiting state can still be tested.

### 4.3 Receipt Page (`/donate/receipt`)

- Reads `d` and `o` from the query string; calls `get_donation_receipt` (anon RPC).
- `NOT_FOUND` means "not captured yet": poll every 3 s for up to 60 s with a "Confirming your payment…" state, then show "Still processing. You will get an SMS/email receipt" (and an option for the donor to contact the NGO).
- Captured: show receipt number (`DF-80G-…` / `DF-DON-…`), amount, date, masked PAN, NGO 80G registration number, print button (`window.print()` with print styles). `robots: noindex`.

### 4.4 Profile Donation History

- Signed-in user: own `donations` rows (RLS), newest first, with status and receipt link for captured ones.

### 4.5 Admin Donations

- Table: date, donor name, amount, 80G yes/no, status, receipt number, Razorpay order id. Filters: status, 80G, date range. Server-side pagination; CSV export with `components/admin/export-actions.tsx`.
- PAN shown masked in the table; full PAN only in a detail drawer (admin only).
- "Reconcile" on `created`/`authorized` rows older than 10 minutes → `callEdgeFunction('reconcile-razorpay-order', { body: { razorpay_order_id }, accessToken })` (`reconcileRazorpayOrderSchema`).

### 4.6 Rider Dues, Ledger & Manual Settlement

- Dues card: `commission_due_paise`, `unpaid_cash_rides_count` / `max_unpaid_cash_rides`, `is_dues_blocked`, `online_earnings_payable_paise`, `last_commission_settled_at`.
- Ledger table: `rider_commission_ledger` rows (entry type, deltas, running balances, linked booking/settlement), newest first.
- Settlements table: `rider_commission_settlements` (method, amount, status, admin, notes).
- "Record cash settlement" dialog → `requireAdmin()` → `rpc('admin_record_rider_commission_settlement', { p_rider_id, p_amount_paise, p_notes })` (`adminRecordCommissionSettlementSchema`), amount entered in rupees and converted to paise; confirm dialog shows the amount and that it will unblock the rider when dues reach zero.

---

## 5. Reuse

| Need       | Use                                                                                                                                                       |
| :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation | `createDonationOrderSchema`, `reconcileRazorpayOrderSchema`, `adminRecordCommissionSettlementSchema`, `getDonationReceiptSchema`, `donationReceiptSchema` |
| Helpers    | W01 `callEdgeFunction`, `createIdempotencyKey`, `TurnstileWidget`, `parseRpcError`; W02 `requireAdmin()`                                                  |
| UI         | `components/donate/*`, `components/admin/finance/*`, `export-actions.tsx`, `format.ts`                                                                    |

---

## 6. Security

- Money is always integer paise in requests; convert from rupees in one helper and unit-test it.
- Never send or log full PAN in URLs or analytics. Receipt URLs contain only ids.
- Admin dues actions always go through `requireAdmin()` + RPC (the RPC writes `audit_logs`).

---

## 7. Error & Edge Cases

| Case                     | Expected behaviour                                                  |
| :----------------------- | :------------------------------------------------------------------ |
| Double click on Donate   | Same `Idempotency-Key` → one order                                  |
| Same key, changed amount | `IDEMPOTENCY_CONFLICT` → new key generated on the next change       |
| Checkout closed by user  | Form stays; retry possible                                          |
| Webhook late             | Receipt page polling, then "still processing" message               |
| 80G on but PAN invalid   | Field error before any network call                                 |
| Settlement amount > dues | Show the backend validation message; do not pre-block on the client |

---

## 8. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. On staging, a donation order is created (row with `status = 'created'`) both anonymously and signed in; with 80G on, missing fields are blocked.
3. With a captured test donation (webhook or Abu's test script), the receipt page shows the receipt; before capture it shows the waiting state.
4. Admin sees real donations, can filter and export, and can reconcile a pending order.
5. Admin can see a rider's dues/ledger and record a cash settlement that clears the block.
6. Unit tests: rupees↔paise conversion, 80G form rules, receipt polling state machine.

---

## 9. Backend Gaps (raise with Abu)

- Real Razorpay **test** keys are needed on staging to test the full Checkout flow (currently demo mode).
- No backend endpoint returns a donation by id for a signed-in donor other than RLS reads; fine for now.
- 80G PDF certificate generation is not in any backend phase.
