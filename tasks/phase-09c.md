# Phase 09c Tasks · Medical Aid Applications

> **Spec:** [specs/phase-09c-medical-aid.md](../specs/phase-09c-medical-aid.md) · **ADR:** [015](../docs/decisions/015-medical-aid-applications.md)
> **Status:** Superseded by phase B03 (2026-12-29). Do not continue these tasks.

## Progress

- [x] **9c.1** Migration: enum, the two tables, reference sequence, indexes, RLS, private bucket and storage policy (local)
- [x] **9c.2** RPC `create_medical_aid_application` (service role only, atomic)
- [x] **9c.3** Admin RPCs: status, checklist, document review, decision, payment (+ audit log)
- [x] **9c.4** Shared schema `publicMedicalAidApplicationSchema` and its Edge copy
- [x] **9c.5** Edge Function `public-aid-application` (multipart, Turnstile, rate limits, file checks, cleanup on failure)
- [x] **9c.6** Local checks: migration applies; RPC permission and transition checks; form → admin flow end to end
- [ ] **9c.7** Abu review: naming, statuses, limits, checklist keys
- [ ] **9c.8** Integration tests `supabase/tests/integration/medical_aid.test.ts` and `pnpm backend:verify`
- [ ] **9c.9** Push the migration and deploy the function to hosted staging (only after 9c.7)

## Open questions for Abu and the NGO

1. Is a 5 MB limit per file and 5 files per document type enough?
2. Should applicants get an SMS with their reference?
3. Should `rejected` cases be allowed to reopen?
4. Who sits on the committee? (The names are hard-coded in the UI today.)
