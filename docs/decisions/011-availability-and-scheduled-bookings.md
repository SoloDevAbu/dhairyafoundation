# ADR-011 · Availability and scheduled confirmation

**Status** — V2 design decision for implementation in Phases 11–22.

## Context

The exact pickup time is chosen after comparing responses. A single active-row restriction would prevent legitimate future work.

## Decision

Build feasible slots from recurring hours, exceptions, journey duration and turnaround. Recheck at commit and enforce overlap constraints independently for driver and vehicle. Confirm without a second driver response.

## Consequences

A view of a slot creates no hold. Losing a race leaves the request open while valid. Rescheduling replaces a block transactionally. See [scheduling](../driver-availability-and-scheduling.md).
