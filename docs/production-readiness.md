# Dhairya Foundation — Production Readiness, Monitoring & Operations Runbook

> **Status** — V2 release targets. Run V2 checks only after the matching migrations exist.
> **Architecture:** Supabase-Only Modular Monolith (`PostgreSQL + PostGIS + Auth + Realtime + Storage + Edge Functions + pg_cron`, plus Razorpay Orders, FCM HTTP v1, and SMS)  
> **Related Docs:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/environments.md`

---

## 1. Pre-Launch Security & Secret Cutover Checklist

Before switching `APP_ENV=production` on the hosted production Supabase project, verify every item below:

### 1.1 Environment & Mock-Flag Guardrails

- [ ] `APP_ENV=production` is set in Edge Function secrets (`supabase secrets list`).
- [ ] All local/staging bypass and mock flags are **unset** or explicitly `false`:
  - `TURNSTILE_BYPASS=false` (never `true` in production; enforced by `_shared/env.ts`)
  - `RAZORPAY_MOCK_MODE=false`
  - `RAZORPAY_DEMO_MODE=false`
  - `FCM_MOCK_MODE=false`
  - `SMS_MOCK_MODE=false`
- [ ] `ALLOWED_ORIGINS` contains **only** the production web origins (HTTPS only, no `localhost` or `127.0.0.1`).
- [ ] `AUTH_MUTATION_RATE_LIMIT_MAX=30` (or desired production ceiling per 600s window) is configured.

### 1.2 External Provider Cutover

- [ ] **Cloudflare Turnstile:** Production `TURNSTILE_SECRET_KEY` configured (never the `1x0000000000000000000000000000000AA` test key).
- [ ] **Razorpay Live Mode:**
  - `RAZORPAY_KEY_ID` starts with `rzp_live_`.
  - `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` match the Live Razorpay Dashboard.
  - Razorpay Webhook URL points to `https://<prod-project-ref>.supabase.co/functions/v1/razorpay-webhook` with events `payment.captured`, `payment.failed`, and `order.paid` enabled.
- [ ] **Firebase Cloud Messaging (FCM HTTP v1):** Production `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY` configured and verified with a test device token.
- [ ] **Auth Emails:** Custom SMTP configured in Supabase Auth (the built-in sender only reaches project team members). The "Reset password" email template shows the 6-digit code `{{ .Token }}`, and the email OTP length is 6.
- [ ] **Auth Sessions:** JWT expiry is 3600 seconds or less, and refresh token rotation (reuse detection) is on ([ADR-016](decisions/016-login-sessions.md)).
- [ ] **SMS Gateway:** Production SMS credentials configured in both Supabase Auth (Phone OTP) and Edge Function secrets (`SMS_PROVIDER`, Twilio or MSG91 keys) for emergency blood request broadcasts.
- [ ] **Service Settings & 80G Metadata:** Run `admin_update_service_settings` to confirm production active service cities, driver rate coverage, `emergency_phone`, `commission_rate_bps`, `max_unpaid_cash_rides`, `ngo_80g_registration_number`, and `ngo_pan`.

### 1.3 Database & Edge Function Verification

- [ ] Run `SELECT public.backend_security_audit_snapshot();` via `service_role` and verify:
  - `all_rls_enabled === true`
  - `tables_without_rls === []`
- [ ] Verify `GET https://<prod-project-ref>.supabase.co/functions/v1/health` returns `200 OK` with `"environment": "production"` and `"connected": true`.
- [ ] Confirm `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, Razorpay secrets, and FCM/SMS keys are **never** present in `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*` client env files.

---

## 2. Structured Logging & Operational Monitoring

All Edge Functions emit single-line JSON logs via `supabase/functions/_shared/logger.ts` with automatic sensitive-key redaction (`authorization`, `apikey`, `secret`, `password`, `token`, `private_key`, `signature`), `request_id`, `level`, `timestamp`, and `event`.

### 2.1 High-Priority Alert Triggers

| Signal / Event | Source | Severity | Recommended Action |
| :--- | :--- | :--- | :--- |
| `WEBHOOK_SIGNATURE_INVALID` | Edge Function logs (`razorpay-webhook`) | **Critical** | Verify `RAZORPAY_WEBHOOK_SECRET` rotation or investigate spoofed webhook probes. |
| `INTERNAL_ERROR` (HTTP `500`) | Edge Function logs | **Critical** | Inspect `request_id` trace in Supabase Edge Function Logs and PostgreSQL logs immediately. |
| Empty city coverage or expired requests | Request counts by city | High | Check service boundaries, calendars, dues and notification backlog. Show NGO fallback. |
| Duplicate assignment, cross-user access or ledger drift | Reservation, RLS and financial checks | Critical | Pause intake and invoke [recovery](migration-roadmap.md). |
| Overdue intents or missed pickup | Delivery and calendar monitors | High | Check job runs, tokens, schedule revision and driver contact. Escalate affected trips. |
| `fcm_status = 'failed'` | `public.notifications` | **Medium** | Check FCM service account credentials, token freshness in `device_tokens`, and Firebase quota. |
| `sms_status = 'failed'` | `public.notifications` | **High** | Check SMS provider balance/templates (Twilio/MSG91) — affects emergency blood alerts. |
| `RATE_LIMIT_EXCEEDED` bursts | Edge Function logs / `rate_limits` | **Medium** | Identify source IP or user bucket; verify Turnstile enforcement on public forms. |
| `webhook_events.status = 'failed'` | `public.webhook_events` | **High** | Reconcile affected orders via `reconcile-razorpay-order` after resolving root cause. |

### 2.2 Operational SQL Health Queries (Run as `service_role` / Postgres)

```sql
-- 1. Verify 100% RLS coverage across all public tables
SELECT public.backend_security_audit_snapshot();

-- 2. Active bookings & unresolved fare disputes
SELECT status, count(*)
FROM public.bookings
WHERE status IN ('requested', 'offering', 'accepted', 'confirmed', 'driver_en_route', 'arrived_at_pickup', 'in_progress', 'no_rider_available')
GROUP BY status;

SELECT count(*) AS unresolved_fare_disputes
FROM public.bookings
WHERE fare_dispute_status IN ('flagged', 'under_review');

-- 3. Failed webhook events in the last 24 hours
SELECT id, provider, event_id, event_type, error_message, created_at
FROM public.webhook_events
WHERE status = 'failed'
  AND created_at >= now() - interval '24 hours'
ORDER BY created_at DESC;

-- 4. Notification delivery failures (FCM / SMS) in the last 24 hours
SELECT type, fcm_status, sms_status, count(*)
FROM public.notifications
WHERE created_at >= now() - interval '24 hours'
  AND (fcm_status = 'failed' OR sms_status = 'failed')
GROUP BY type, fcm_status, sms_status;

-- 5. Drivers accepting requests and drivers blocked by dues
SELECT
  count(*) FILTER (WHERE requests_enabled = true) AS opted_in_drivers,
  count(*) FILTER (WHERE is_dues_blocked = true) AS dues_blocked_riders,
  COALESCE(sum(commission_due_paise), 0) AS total_commission_due_paise
FROM public.riders;
```

---

## 3. Database Backups, Supabase PITR & Restore Drill Runbook

### 3.1 Backup Policy

- **Daily Automated Backups:** Enabled by default on Supabase Pro+ hosted projects (retained per plan).
- **Point-in-Time Recovery (PITR):** Enable PITR on the production Supabase project so PostgreSQL WAL archives allow recovery to any second within the retention window (critical for financial ledger, donation 80G receipts, and booking audit integrity).
- **Storage Buckets (`rider-documents`, `avatars`, private display images):** Private buckets are not automatically included in logical SQL dumps — maintain periodic object sync/backup if required by compliance.

### 3.2 Quarterly Restore Drill SOP

Perform once per quarter against a **separate staging/scratch Supabase project** (never overwrite production):

1. **Trigger PITR / Backup Restore:** In Supabase Dashboard (`Database -> Backups`), restore the latest production snapshot or PITR timestamp to a dedicated drill project.
2. **Verify Schema & Security Post-Restore:**
   - Run `SELECT public.backend_security_audit_snapshot();` -> confirm `all_rls_enabled = true`.
   - Verify row counts and integrity invariants on `ambulance_requests`, `driver_responses`, `booking_schedule_blocks`, `bookings`, `ride_payments`, `rider_commission_settlements`, `rider_commission_ledger`, `donations`, and `audit_logs`.
   - Verify `donation_receipt_seq` current value exceeds the max sequence suffix in `donations.receipt_number`.
3. **Verify `pg_cron` & Edge Connectivity:** Confirm scheduled jobs exist (see §4) and run `GET /functions/v1/health` against the drill environment.
4. **Record Drill Outcome:** Log restore duration (RTO), data point timestamp (RPO), and any anomalies in the NGO ops log; destroy temporary drill credentials afterward.

---

## 4. `pg_cron` Scheduled Jobs Verification & Manual Fallback

Verify the V2 jobs below and inspect the latest run and failure details for each. During drain only, retain `dhairya-expire-booking-offers` until legacy commitments close. Do not replay the legacy escalation job for a V2 request.

| Job | Cadence | Recovery |
|---|---|---|
| `dhairya-expire-ambulance-requests` | Every minute | Run the internal idempotent expiry batch. Check overdue collecting requests and terminal response states. |
| `dhairya-deliver-booking-notifications` | Every minute | Check Edge authorization, due intents, invalid devices and schedule revisions. Retry only current undelivered intents. |
| `dhairya-cleanup-expired-state` | Daily at 03:00 UTC | Check idempotency retention and rate-limit buckets. Preserve ledger and audit records. |

```sql
SELECT j.jobname, j.active, j.schedule, r.start_time, r.status
FROM cron.job j
LEFT JOIN LATERAL (
  SELECT start_time, status FROM cron.job_run_details
  WHERE jobid = j.jobid ORDER BY start_time DESC LIMIT 1
) r ON true
WHERE j.jobname LIKE 'dhairya-%';
```

## 5. NGO operational fallback

### 5.1 Missing responses and schedule incidents

1. Compare the recipient count, delivered devices, accepted responses and deadline. Investigate zero coverage separately from FCM failure. Never create a second request automatically.
2. For failed sends verify the durable inbox before retry. For an unavailable driver, show remaining choices and fresh times. A reservation conflict must leave no partial winner or orphan block.
3. For a missed pickup, contact the assigned driver and user. Record the resolution. Obtain user agreement before changing a time. A replacement driver requires a fresh user choice. Escalate urgent needs through the NGO phone.
4. On duplicate assignment, disclosure or unexplained finance variance, pause intake immediately. Follow the [rollback procedure](migration-roadmap.md), preserve committed journeys and audit IDs, and verify correction before reopening.

### 5.2 Emergency Helpline Verification

Verify the helpline returned to citizens on `public_service_settings` and `create_ambulance_request` responses:

```sql
SELECT city_name, emergency_phone, updated_at
FROM public.public_service_settings;
```

Update anytime via `admin_update_service_settings({ "emergency_phone": "+91..." })` (automatically audited in `audit_logs`).

### 5.3 Offline Cash Commission Settlement Recording

When a dues-blocked rider pays pending cash-ride commission directly at the NGO office (instead of Razorpay online settlement):

1. Verify pending `commission_due_paise` and `unpaid_cash_rides_count` via `admin_list_riders`.
2. Invoke `public.admin_record_rider_commission_settlement(p_rider_id, p_amount_paise, p_notes)` with a receipt/cashbook reference in `p_notes`.
3. Confirm the RPC inserts a `captured` `admin_manual` row in `rider_commission_settlements`, appends a `settlement_payment` entry in `rider_commission_ledger`, clears `is_dues_blocked = false` when full dues are cleared, and records an immutable `audit_logs` entry.

### 5.4 Delayed Payment Webhook Reconciliation

If a user or rider reports a completed Razorpay payment whose status is still `created`/`authorized`:

1. Call `POST /functions/v1/reconcile-razorpay-order` (with `{ entity_type, razorpay_order_id }`) as owner or admin.
2. The Edge Function fetches authoritative order/payment state from Razorpay Orders API and runs the exact atomic capture RPC (`settle_ride_payment_capture`, `settle_commission_payment_capture`, or `settle_donation_capture`).
