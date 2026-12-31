# Phase 09b tasks · Blood donation photo proof

**Pending — proposed.** Read [the specification](../specs/phase-09b-blood-donation-proof.md), [ADR-013](../docs/decisions/013-blood-donation-proof.md), [agent rules](../AGENTS.md), [database](../docs/database-design.md) and [contracts](../docs/api-contracts.md). Answer the ADR-013 open questions first.

## Verification after each task

Run `pnpm backend:verify` (hosted staging) and `pnpm --filter @workspace/shared typecheck`. Never run `supabase db reset` on the hosted database.

- [ ] **9b.0 Decisions** — NGO + Abu answer ADR-013 open questions; set ADR status to Accepted.
- [ ] **9b.1 Schema and storage** — enum, `blood_request_donations`, indexes, RLS, private bucket `blood-donation-proofs` with storage policies.
- [ ] **9b.2 RPCs** — `submit_blood_donation_proof`, `admin_submit_blood_donation_proof`, `admin_review_blood_donation`, `list_blood_request_donations`; donor `last_donated_on` update on verify; audit logs.
- [ ] **9b.3 Close rule** — change `admin_update_blood_request` to require a verified donation for `fulfilled` (`DONATION_PROOF_REQUIRED`).
- [ ] **9b.4 Guest path (only if ADR-013 Q2 = yes)** — Edge Function `public-blood-donation-proof` with Turnstile + rate limit.
- [ ] **9b.5 Shared contracts** — Zod schemas, enum, upload limits, error code; regenerate `database.types.ts`.
- [ ] **9b.6 Tests and docs** — integration tests for every acceptance scenario; update database design, API contracts and architecture docs.

## Exit

All boxes ticked and `pnpm backend:verify` green, then start web/app work in [W07b](../web-tasks/web-phase-07b.md).
