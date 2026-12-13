# ADR-001: Supabase-Only Modular Monolith Backend (No Redis/Queues/Microservices)

- **Status:** Accepted (Updated per ADR-006)
- **Date:** 2026-12-03 (Revised 2026-12-12)
- **Deciders:** Dhairya Foundation Engineering

## Context

The platform serves a single-city NGO with an expected initial scale of 100–1,000 daily active users across a public website, admin dashboard, and dual-mode Expo mobile app. The system requires authentication, geospatial nearest-rider matching, realtime location updates, document storage, per-ride commission accounting, Razorpay payment webhooks (online ride payments, rider commission settlements, and public 80G donations), and push/SMS notifications.

## Decision

Use **Supabase** as the single unified backend platform (PostgreSQL + PostGIS + Auth + Realtime + Storage + Edge Functions + `pg_cron`), paired only with **Razorpay Orders/Payments**, **Firebase Cloud Messaging (FCM)**, and an SMS provider for OTP and emergency blood alerts.

Explicitly reject adding Redis, Kafka, BullMQ, RabbitMQ, Kubernetes, or a separate Node.js/Express/NestJS backend service.

## Rationale

- At 100–1,000 DAU (~0.1–2 requests/second peak), PostgreSQL with proper indexing and `FOR UPDATE` row locking easily handles atomic dispatch, geospatial queries, commission ledger updates, rate-limit counters, and idempotency records with sub-50ms latency.
- Single-platform consolidation removes network hops, eliminates dual-deployment drift, minimizes monthly NGO infrastructure cost, and keeps the codebase maintainable by a small team or autonomous AI agents.
- PostgreSQL constraints and Row Level Security provide defense-in-depth directly at the data layer.

## Consequences

- **Positive:** Simple local development (`supabase start`), single source of truth for schema/migrations, unified auth across web and mobile, minimal hosting overhead.
- **Trade-offs / Mitigations:**
  - Timed jobs (offer expirations, stale checks) rely on `pg_cron` and server-side `expires_at` checks rather than delayed message queues.
  - External API calls (Razorpay, FCM, SMS) run in Deno Edge Functions, which require careful handling of cold starts and non-blocking error logging.
- **Revisit Trigger:** Sustained concurrency exceeding ~50+ active dispatches/second or multi-city expansion requiring regional sharding.
