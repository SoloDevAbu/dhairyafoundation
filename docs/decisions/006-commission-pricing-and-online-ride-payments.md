# ADR-006 · Commission, pricing and online ride payments

**Status** — Retrospective baseline, partially superseded.

## Context

Phase 03b followed a subscription-based schema. The original ADR-006 is absent from the repository. This record reconstructs behavior from the [alignment spec](../../specs/phase-03b-commission-pricing-alignment.md), the 20261212152019 alignment migration and Phase 05 accounting. It asserts no original approval date.

## Decision

Per-ride commission is stored in basis points. Cash completion accrues dues, the unpaid limit blocks new business, and verified online capture posts the online commission. The original price used a global per-km setting.

## Consequences

Keep ledgers, settlements and webhook idempotency. [ADR-010](010-driver-pricing-and-fare-estimation.md) supersedes global pricing for V2. Historical amounts remain unchanged.
