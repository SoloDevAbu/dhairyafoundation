# ADR-003: Single-Row PostGIS Location, Atomic `FOR UPDATE` Dispatch, and `pg_cron` Escalation

- **Status:** Partially superseded for V2 by [ADR-007](007-request-based-ambulance-booking.md), [ADR-008](008-multi-city-driver-discovery.md) and [ADR-011](011-availability-and-scheduled-bookings.md). The original text below applies to legacy dispatch. Retain atomic writes, current-location storage and scoped reads. V2 tracking begins at driver departure.
- **Date:** 2026-12-03
- **Deciders:** Dhairya Foundation Engineering

## Context

Ambulance dispatch must match nearby eligible riders accurately, guarantee that two riders can never simultaneously accept the same booking, expire unanswered offers reliably, and stream live rider coordinates only to the passenger of an active ride—all without introducing Redis or external worker queues.

## Decision

1. **Single-Row Rider Location:** Store exactly one row per rider in `rider_locations` (`rider_id` PK) with a PostGIS `geography(Point, 4326)` column and `GIST` index, updated via `UPSERT`. Enforce freshness (`updated_at >= now() - configured_interval`, default 45–60s) on every eligibility query.
2. **Atomic Acceptance:** Implement rider acceptance as a PostgreSQL RPC acquiring deterministic `SELECT ... FOR UPDATE` locks on booking, offer, and rider rows, plus a database partial unique index ensuring a rider can have at most one active booking at any instant.
3. **Offer Expiration & Wave Escalation:** Store explicit `expires_at` timestamps on every `booking_offers` row. Enforce `expires_at > now()` on acceptance, and run a `pg_cron` job (every 15–30 seconds) to expire timed-out offers and trigger next-wave matching or admin fallback alerts.
4. **Scoped Live Location Sharing:** Restrict coordinate visibility strictly to (a) the rider themselves, (b) the passenger of an active booking (`accepted`, `arrived_at_pickup`, `in_progress`) assigned to that rider, and (c) authorized admins. Deliver live updates via Supabase Realtime with strict authorization (RLS-protected Realtime channel/projection) that terminates automatically when the ride ends or cancels.

## Rationale

- Upserting one row per rider prevents unbounded GPS table bloat (at 100 riders pinging every 10s, append-only would generate ~864,000 rows/day unnecessarily).
- Database-level `FOR UPDATE` + partial unique index provides mathematically airtight protection against double-assignment even under concurrent mobile retries.
- Explicit `expires_at` checks ensure correctness even if `pg_cron` experiences a brief jitter.

## Consequences

- Historical GPS breadcrumb trails are not stored in v1 (acceptable non-goal for initial NGO scope; pickup/drop timestamps and coordinates are still recorded on the booking).
- `pg_cron` extension must be enabled in Supabase migrations/config (with a callable SQL function `process_expired_booking_offers()` so tests can invoke expiration deterministically without waiting on wall-clock cron ticks).
