# ADR-008 · Pickup-city discovery

**Status** — V2 design decision for implementation in Phases 11–22.

## Context

The destination can be outside the pickup service area. A driver available tomorrow may be offline today.

## Decision

Resolve the pickup against one active boundary. Snapshot every verified, opted-in driver serving that city with a feasible future start, approved vehicle and cleared dues gate. Enqueue all invitations in one transaction.

## Consequences

Batch external sends without delaying eligibility by waves. Count recipients separately from successful pushes. Monitor city-level fan-out and empty coverage. See [notifications](../notification-matrix.md).
