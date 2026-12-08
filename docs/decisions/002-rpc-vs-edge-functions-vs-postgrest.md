# ADR-002: Clear Layer Split Between PostgREST, PostgreSQL RPCs, and Edge Functions

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Dhairya Foundation Engineering

## Context

Supabase offers three ways to expose backend functionality: direct PostgREST table queries, PostgreSQL RPC functions, and Deno Edge Functions. Without an explicit placement rule, developers and AI agents inconsistently scatter logic across client queries, Edge Functions, and SQL—leading to race conditions, partial writes, and inconsistent error formats.

## Decision

Enforce a strict three-tier placement rule:

1. **PostgREST + RLS:** Only for straightforward authenticated reads and strictly scoped self-service profile edits with no cross-table invariants.
2. **PostgreSQL RPCs (`plpgsql`):** Mandatory for ALL multi-table mutations, state machine transitions, concurrency-sensitive writes (booking creation, offer acceptance, reassignment, fare approval), spatial matching queries, and audited admin mutations.
3. **Supabase Edge Functions (Deno TS):** Mandatory for external HTTP integrations (Razorpay API & webhooks, FCM push dispatch, Turnstile verification), unauthenticated public form submissions, and orchestrating an RPC followed by non-blocking external notifications.

## Rationale

- Edge Functions do not hold a multi-request SQL transaction across `supabase-js` PostgREST calls; placing transactional logic in RPCs guarantees ACID atomicity.
- Keeping external I/O (HTTP webhooks, FCM) out of PostgreSQL prevents long-held database connections and lock contention.

## Consequences

- Every critical business invariant is testable directly against PostgreSQL.
- Edge Functions stay thin: validate input with Zod -> authenticate/authorize -> invoke atomic RPC -> dispatch async side effects (e.g., FCM) -> return standard JSON envelope.
