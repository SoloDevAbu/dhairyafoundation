# ADR-005: Public Monetary Donations (with Optional 80G Certificate) & Emergency Blood SMS + Push Alerts

- **Status:** Accepted (Updated per ADR-006)
- **Date:** 2026-12-04 (Revised 2026-12-12)
- **Deciders:** Dhairya Foundation Engineering

## Context

Two additional operational requirements were added after Phase 1 completion:

1. **Public Monetary Donations:** Visitors on the public website must be able to donate either preset amounts (e.g., ₹500, ₹1,000, ₹2,500, ₹5,000) or any custom amount, choosing whether they want an Indian Income Tax **Section 80G** tax-exemption receipt/certificate.
2. **Emergency Blood Broadcasts:** When an urgent/emergency blood request (such as blood needed within 24 hours) is submitted, registered Dhairya Foundation app users / matching blood donors must receive both an **FCM push notification** and an **emergency SMS text message**.

## Decision

1. **Donations via Razorpay Orders + Webhook Fulfillment:**
   - Reuse the existing **Razorpay Orders** integration (shared with online ride payments and rider commission settlements—no second payment gateway).
   - Public donation checkout initiates via a rate-limited, Turnstile-protected Edge Function (`create-donation-order`) that creates a Razorpay Order (`order_...`) and inserts a `donations` row with `status = 'created'`.
   - Frontend payment callbacks are **never trusted**. Donation status transitions to `'captured'` exclusively inside the HMAC-verified `razorpay-webhook` handler (`payment.captured` / `order.paid`), which atomically assigns a monotonic receipt number from PostgreSQL sequence `donation_receipt_seq`.
   - **Section 80G Compliance:** When `requires_80g = true`, the backend enforces mandatory donor legal name, valid Indian PAN (`^[A-Z]{5}[0-9]{4}[A-Z]{1}$`), postal address, and email/phone contact (required for Indian Form 10BE / 80G receipt compliance). When `requires_80g = false`, donors may contribute with minimal or anonymous details without PAN/address.
2. **Dual-Channel Emergency Blood Alerts (FCM + SMS):**
   - Reuse the SMS provider already configured for Supabase Phone+OTP (via a clean Edge Function adapter `supabase/functions/_shared/sms.ts`, mocked/no-op in `APP_ENV=local` tests).
   - When a blood request is urgent/critical or needed within 24 hours, the backend resolves eligible registered users (matching blood group, available status, opt-in flag, and 90-day donation cooldown check) and dispatches both FCM push notifications and SMS alerts.
   - To prevent SMS-bombing abuse from unauthenticated public forms, public blood requests enforce Turnstile verification, strict IP/phone rate limits, and a `service_settings.auto_broadcast_blood_requests` toggle allowing admins to switch to admin-moderated broadcast if needed.

## Consequences

- **Positive:** Zero new infrastructure; unified Razorpay webhook and notification tracking; full Indian 80G auditability.
- **Trade-offs:** SMS incurs per-message carrier cost, mitigated by targeting eligible matching blood-group accounts first, deduplicating broadcasts per request (`broadcast_sent_at`), and enforcing rate limits.
