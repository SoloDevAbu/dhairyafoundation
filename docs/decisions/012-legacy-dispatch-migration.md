# ADR-012 · Forward-only migration from dispatch

**Status** — V2 design decision for implementation in Phases 11–22.

## Context

Phase 01–10 contracts and existing historical rows must remain interpretable during rollout.

## Decision

Add V2 structures beside legacy data. Gate intake independently from servicing existing bookings. Drain old offers and active journeys, reconcile totals, then enable V2. Keep one writable creation path at a time.

## Consequences

Rollback pauses new work while preserving committed trips, webhooks and financial events. Retire obsolete routes after reconciliation. See [roadmap](../migration-roadmap.md).
