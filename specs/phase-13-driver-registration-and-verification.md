# Phase 13 · Driver registration and verification

**Planned.** Prerequisite — verify [Phase 12](../tasks/phase-12.md) first. [Task tracker](../tasks/phase-13.md) · [Requirements](../docs/product-requirements.md) D1, A1

Extend the authenticated rider application while preserving private evidence, historical decisions and role enforcement.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

Reuse application, private document and approval workflows. Renew review on material profile changes.

### 13.1 Separate private and display uploads

Extend private document registration for licence, Aadhaar, RC, permit and insurance. Implement separate versioned display portrait and vehicle uploads with ownership, MIME, size and moderation checks.

### 13.2 Review applications

Bind vehicle, photo IDs, service city, rate and facilities to the application. Implement submit_driver_application and admin_review_driver using existing approval and audit primitives.

### 13.3 Centralize driver eligibility

Implement profile and dues checks plus set_request_availability with safe default off. Expose actionable reasons. Leave city-time eligibility gated until Phase 14.

## Review decision table

| State | Driver action | Admin action | Request eligibility |
|---|---|---|---|
| Draft | Upload or correct own evidence | None | Off |
| Pending | View review progress | Verify or reject individual items | Off |
| Rejected | Correct rejected items and resubmit | Retain prior evidence references | Off |
| Approved | Maintain price and hours | Suspend or require renewed review | Subject to all eligibility checks |
| Suspended | View reason and contact NGO | Review before restoration | Off |

Draft describes the application before submission. Approval requires current evidence for identity, registration, facilities and display assets. Separate display images from private review objects even when both contain a portrait. On replacement, invalidate the prior display reference. Preserve a review record for each version. Keep invitations disabled until calendar support is present.

## Contract and failure handling

Follow the [driver registration and booking flow](../docs/driver-registration-and-booking-flow.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **13.1** Reject wrong-owner paths, unsupported content and missing required documents. Approved image URLs cannot access KYC objects.
- **13.2** Reject incomplete review, show specific reasons, allow corrected resubmission and preserve prior review events. Self-approval fails.
- **13.3** Pending, suspended, inactive, unverified and dues-blocked drivers cannot enable requests. Revocation disables new invitations without deleting history.

## Compatibility and recovery

Revoke display access on rejection. Prior private records remain restricted. See [migration order](../docs/migration-roadmap.md).
