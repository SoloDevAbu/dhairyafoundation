# Phase 11 legacy inventory

Migration head `20261223144627` (`20261223144627_phase11_intake_mode_and_gates.sql`). No web or mobile callers found for the dispatch endpoints. The integration suites exercise the Edge and direct RPC paths. Names below also identify `Database.public.Functions` entries in `packages/shared/src/types/database.types.ts` (alongside `Database.public.Enums.intake_mode`, `service_settings.intake_mode`, and `public_service_settings.intake_mode`).

| Owner and caller | Dependency and disposition |
| --- | --- |
| Passenger via `create-booking` | `createBookingSchema` → `assertEdgeLegacyCreateEnabled` → `create_booking_and_dispatch_wave` (guarded by `assert_legacy_intake_enabled`) → service-only `dispatch_next_booking_wave`. Gate creation (`409 INTAKE_PAUSED` / `CLIENT_UPGRADE_REQUIRED`), retain waves through drain, retire automatic dispatch after cutover. |
| Offered rider via `respond-booking-offer` | `respondBookingOfferSchema` → `assertEdgeLegacyOfferResponseEnabled` → `accept_booking_offer` / `reject_booking_offer` (guarded by `assert_legacy_offer_response_enabled`). Drain during `paused`, block in `v2`, then retire. Preserve `booking_offers` and `offer_status` for history. |
| Operations via `admin-assign-rider` | `adminAssignRiderSchema` → `admin_assign_or_reassign_rider`. Admin check inside RPC. Retain during drain for existing legacy trips; retire forced assignment for V2 after cutover. |
| Participants or admin via `cancel-booking` | `cancelBookingSchema` → `cancel_booking`. Extend with separate V2 branch and retain legacy cancellation across all intake modes. |
| Database scheduler | `dhairya-expire-booking-offers` every 30 seconds (minute fallback) → service-only `process_expired_booking_offers`. Retain until zero open offers. |
| Rider via `update-ride-status` and participants via history/tracking | Retain `transition_ride_status`, `get_my_ride_history` and `get_active_ride_tracking` across all intake modes. Extend visibility and transitions separately. Preserve `bookings`, `booking_events` and `booking_status`. |
| Database integrity | Retain `sync_booking_geographies`, `set_updated_at`, `enforce_booking_state_machine`, `record_booking_status_event` and `expire_pending_fare_change_on_ride_payment` triggers. Scope `idx_bookings_one_active_per_user` and `idx_bookings_one_active_per_rider` to legacy and live guards before scheduling. |
| Payments via Razorpay webhook & reconciliation | Retain `create-ride-payment-order`, `create-commission-settlement-order`, `reconcile-razorpay-order`, service-only `settle_ride_payment_capture` / `settle_ride_payment_failure`, `ride_payments`, `payment_status` and `rider_commission_ledger` across all intake modes. Preserve `idx_ride_payments_one_captured_per_booking`, `idx_fare_change_one_pending_per_booking`, `idx_rider_commission_settlements_one_open_order`, and `guard_commission_ledger_immutable`. |
| Compatibility & V2 shared contracts | `service_settings.intake_mode` (`'legacy' \| 'paused' \| 'v2'`, default `'legacy'`), `public_service_settings.intake_mode`, `admin_update_service_settings` (`intake_mode` audited), `assert_v2_intake_enabled`, and disjoint V2/legacy schemas + `ERROR_CODES` in `packages/shared/src/schemas/booking-v2.ts`, `constants/domain.ts`, `constants/error-codes.ts` mirrored in `supabase/functions/_shared/error-codes.ts`. |
| Security and Realtime | Keep authenticated and service RPC grants on creation, responses, admin assignment and cancellation with actor checks. No anonymous writes. Preserve participant/admin SELECT policies on `bookings`, `booking_events` and `booking_offers` (requester, recipient or admin). Recheck RLS before extending publication of `bookings`, `booking_offers`, `fare_change_requests` and `rider_locations`. |

## Reconciliation checkpoints

Verified against hosted Supabase dev (`noopwaopgqhfbreuooli`, `APP_ENV=staging`, `RAZORPAY_DEMO_MODE=true`) via `pnpm backend:verify` (2026-12-23):

- **`supabase/tests/integration/migration_foundation.test.ts` (11.1 & 11.2):** Reconciled one synthetic 4-booking fixture (`offering: 1`, `in_progress: 1`, `completed: 2`) with an open `pending` offer, an active `in_progress` ride, a completed 10,000-paise cash ride (`cash_ride_commission` delta `200` paise at `200` bps, `unpaid_cash_rides_delta: 1`), and a captured 20,000-paise online payment (`online_ride_commission` delta `0`, `rider_net_earnings_delta_paise: 19600`, `commission_amount_paise: 400`). Exercised `legacy`, `paused`, and `v2` gates across Edge and direct RPC paths while verifying active ride completion, cancellation, and payment webhooks succeed in `paused` and `v2`.
- **`supabase/tests/integration/live_location_and_ride_lifecycle.test.ts`:** Reconciled cash ride lifecycle across 1 `pending` offer, `in_progress` ride, and `completed` cash ride (`entries: 1, deltaPaise: 200, unpaidDelta: 1` against pre-settlement baseline).
- **`supabase/tests/integration/payments_and_donations.test.ts`:** Reconciled 20,000-paise captured online payment splitting into `400` paise commission and `19,600` paise rider net.

Formal production backup and PITR restore drill evidence remains scheduled for Phase 22 cutover per [migration roadmap](migration-roadmap.md).

## Phase 19 Pre-Cutover Retirement Inventory & Release Readiness

Backend Phases 11–19 complete all V2 schema, scheduling, discovery, response, confirmation, journey, payment, admin operations, and reliability telemetry contracts while keeping `service_settings.intake_mode = 'legacy'` until Phase 20–22 client rollout:

- **Legacy dispatch surfaces staged for retirement after Phase 22 cutover & zero-open-offer drain:**
  - `create-booking` Edge Function, `create_booking_and_dispatch_wave` RPC, and `dispatch_next_booking_wave` RPC (superseded by `create_ambulance_request`).
  - `respond-booking-offer` Edge Function, `accept_booking_offer` RPC, and `reject_booking_offer` RPC (superseded by `accept_request`, `reject_request`, and `withdraw_response`).
  - `process_expired_booking_offers` RPC and `dhairya-expire-booking-offers` `pg_cron` job (superseded by `expire_ambulance_requests` and `dhairya-expire-ambulance-requests`).
  - `admin-assign-rider` Edge Function and `admin_assign_or_reassign_rider` RPC (superseded by V2 staff escalation without unilateral driver selection).
  - Global-rate `estimate_ambulance_fare` RPC for V2 routes (superseded by per-driver frozen quotes on `driver_responses` and `get_request_responses`).
- **Preserved operational & non-ambulance surfaces across cutover and retirement:**
  - `bookings`, `booking_events`, `booking_offers` historical read/status decoding (`decodeBookingRecord`) and `cancel_booking` legacy branch.
  - `ride_payments`, `rider_commission_settlements`, `rider_commission_ledger`, `fare_change_requests`, `ride_feedback`, `complaints`, and `audit_logs`.
  - Public monetary `donations` & 80G receipt issuance (`create-donation-order`, `razorpay-webhook`, `reconcile-razorpay-order`, `get_donation_receipt`), `blood_donors` (`public-blood-donor-register`), `blood_requests` (`public-blood-request`, `admin-broadcast-blood-request`, `admin_update_blood_request`), and `contact_enquiries` (`public-contact-enquiry`).
- **Phase 19 Admin & Reliability Controls Added:**
  - `admin_manage_service_city`, `admin_manage_facility`, `admin_list_requests`, `admin_record_no_show`, `admin_get_v2_funnel_metrics`, extended `admin_list_bookings`, `admin_list_riders`, `admin_set_rider_status`, `admin_update_account_status`, `admin_update_complaint`, and `admin_get_dashboard_stats` (`v2` summary).
