# ADR-009 · Driver comparison and user choice

**Status** — V2 design decision for implementation in Phases 11–22.

## Context

Users need evidence to compare candidates while applicants must keep verification material private.

## Decision

Show the request owner a safe projection of accepted responses with approved photos, facilities, category, ratings and frozen prices. Selecting a card opens times. The confirmation transaction selects one winner and closes the rest.

## Consequences

Recheck authorization on every refresh and image signing. A stale selection returns the user to the [comparison flow](../user-booking-flow.md). No admin or background substitution.
