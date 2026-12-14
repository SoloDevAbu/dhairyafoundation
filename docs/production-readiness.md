# Dhairya Foundation — Production Readiness, Monitoring & Operations Runbook

> **Document Status:** Approved Production Baseline (Phase 10)  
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
- [ ] **SMS Gateway:** Production SMS credentials configured in both Supabase Auth (Phone OTP) and Edge Function secrets (`SMS_PROVIDER`, Twilio or MSG91 keys) for emergency blood request broadcasts.
- [ ] **Service Settings & 80G Metadata:** Run `admin_update_service_settings` to confirm production `city_name`, `emergency_phone`, `per_km_rate_paise`, `commission_rate_bps`, `max_unpaid_cash_rides`, `ngo_80g_registration_number`, and `ngo_pan`.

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
| `booking.no_rider_available` | Edge Function logs (`create-booking` / `process_expired_booking_offers`) | **High** | Alert NGO duty dispatcher to initiate Manual Dispatch SOP (§5.1). |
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
WHERE status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress', 'no_rider_available')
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

-- 5. Riders currently online with stale GPS or blocked by commission dues
SELECT
  count(*) FILTER (WHERE is_online = true) AS online_riders,
  count(*) FILTER (WHERE is_dues_blocked = true) AS dues_blocked_riders,
  COALESCE(sum(commission_due_paise), 0) AS total_commission_due_paise
FROM public.riders;
```

---

## 3. Database Backups, Supabase PITR & Restore Drill Runbook

### 3.1 Backup Policy

- **Daily Automated Backups:** Enabled by default on Supabase Pro+ hosted projects (retained per plan).
- **Point-in-Time Recovery (PITR):** Enable PITR on the production Supabase project so PostgreSQL WAL archives allow recovery to any second within the retention window (critical for financial ledger, donation 80G receipts, and booking audit integrity).
- **Storage Buckets (`rider-documents`, `avatars`):** Private buckets are not automatically included in logical SQL dumps — maintain periodic object sync/backup if required by compliance.

### 3.2 Quarterly Restore Drill SOP

Perform once per quarter against a **separate staging/scratch Supabase project** (never overwrite production):

1. **Trigger PITR / Backup Restore:** In Supabase Dashboard (`Database -> Backups`), restore the latest production snapshot or PITR timestamp to a dedicated drill project.
2. **Verify Schema & Security Post-Restore:**
   - Run `SELECT public.backend_security_audit_snapshot();` -> confirm `all_rls_enabled = true`.
   - Verify row counts and integrity invariants on `bookings`, `ride_payments`, `rider_commission_settlements`, `rider_commission_ledger`, `donations`, and `audit_logs`.
   - Verify `donation_receipt_seq` current value exceeds the max sequence suffix in `donations.receipt_number`.
3. **Verify `pg_cron` & Edge Connectivity:** Confirm scheduled jobs exist (see §4) and run `GET /functions/v1/health` against the drill environment.
4. **Record Drill Outcome:** Log restore duration (RTO), data point timestamp (RPO), and any anomalies in the NGO ops log; destroy temporary drill credentials afterward.

---

## 4. `pg_cron` Scheduled Jobs Verification & Manual Fallback

Two background jobs are registered defensively via `pg_cron`:

1. **`dhairya-expire-booking-offers`** (Phase 6, every 30s / 1m fallback): Calls `SELECT public.process_expired_booking_offers();` to expire overdue pending ride offers and escalate to the next wave or `no_rider_available`.
2. **`dhairya-cleanup-expired-state`** (Phase 10, daily `0 3 * * *` UTC): Calls `SELECT public.cleanup_expired_backend_state();` to purge expired `idempotency_keys` (`expires_at < now()`) and old `rate_limits` buckets (`window_start < now() - interval '24 hours'`).

### 4.1 Verification SQL

```sql
-- Check registered pg_cron jobs
SELECT jobid, jobname, schedule, command, active
FROM cron.job
WHERE jobname IN (
  'dhairya-expire-booking-offers',
  'dhairya-cleanup-expired-state'
)
ORDER BY jobname;

-- Check recent execution history and failures
SELECT j.jobname, d.status, d.return_message, d.start_time, d.end_time
FROM cron.job_run_details d
JOIN cron.job j ON j.jobid = d.jobid
WHERE j.jobname IN (
  'dhairya-expire-booking-offers',
  'dhairya-cleanup-expired-state'
)
ORDER BY d.start_time DESC
LIMIT 20;
```

### 4.2 Manual Recovery Execution

If `pg_cron` was temporarily paused or a manual cleanup/escalation pass is needed (`service_role` only):

```sql
SELECT public.process_expired_booking_offers();
SELECT public.cleanup_expired_backend_state();
```

---

## 5. NGO Emergency & Operational Fallback SOPs

Automated dispatch is always backed by human operations:

### 5.1 Manual Ambulance Dispatch (`no_rider_available` or Urgent Escalation)

1. Identify the booking via `admin_list_bookings(p_status => 'no_rider_available')` or admin alert.
2. Locate available/nearby approved riders via `admin_list_riders(p_approval_status => 'approved')` and confirm phone contact with the driver.
3. Call Edge Function `POST /functions/v1/admin-assign-rider` with `{ booking_id, rider_id, reason }` (which executes `admin_assign_or_reassign_rider`, writes `booking_events` + `audit_logs`, and sends FCM push notifications).
4. If no fleet rider can reach the patient in time, coordinate directly via the NGO emergency helpline (`service_settings.emergency_phone`).

### 5.2 Emergency Helpline Verification

Verify the helpline returned to citizens on `public_service_settings` and `create-booking` responses:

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
