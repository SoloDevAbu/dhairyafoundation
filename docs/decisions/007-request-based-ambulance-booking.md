# ADR-007 · Separate requests from bookings

**Status** — V2 design decision for implementation in Phases 11–22.

## Context

The client wants the user to compare willing drivers before choosing a date. A first acceptance currently assigns a driver.

## Decision

Create an independent request and one invitation per eligible driver. A positive response freezes terms. Only the owner can confirm one response and time. Supersede the assignment and escalation portions of [ADR-003](003-atomic-dispatch-and-realtime-location.md).

## Consequences

Keep scoped location and atomic writes. No driver claims the journey merely by responding. No published departure inventory is required. See [state machines](../booking-state-machines.md).
