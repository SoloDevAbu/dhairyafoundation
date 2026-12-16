# ADR-010 · Driver-defined pricing

**Status** — V2 design decision for implementation in Phases 11–22.

## Context

The client requires a rate set by each driver and a comparable estimated total.

## Decision

Compute distance once per request. Freeze the accepted rate in paise/km and calculate one estimate per response. Copy that quote and current commission on confirmation. Keep explicit fare-change approval.

## Consequences

Rate changes cannot invalidate existing quotes. Retain audited settlement and disputes from [ADR-006](006-commission-pricing-and-online-ride-payments.md). See [fare policy](../pricing-and-fare-policy.md).
