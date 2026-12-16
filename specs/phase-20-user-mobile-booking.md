# Phase 20 · User mobile booking

**Planned.** Prerequisite — verify [Phase 19](../tasks/phase-19.md) first. [Task tracker](../tasks/phase-20.md) · [Requirements](../docs/product-requirements.md) U1–U5

Implement the signed-in patient and family experience in the existing Expo user group after backend acceptance.

Expo user group and its feature modules only. Record any missing API as a backend dependency.

## Behavior and interfaces

Consume shared contracts. Keep selection local until confirmation and show the emergency phone throughout.

### 20.1 Submit and resume

Connect OTP, location review and one-tap request submission through a feature service. Show waiting, empty, cancelled, expired, unsupported and offline states with explicit retry.

### 20.2 Compare and book

Render realtime cards, both images, facilities, ratings, rates and totals. Provide filters, response selection, available date then time, review, confirm and conflict recovery.

### 20.3 Manage the trip

Add upcoming and past journeys, change and cancellation, reminder links, tracking, approved fare changes, payment, feedback and complaint views.

## Screen and data flow

| Screen | Read and action | Recovery |
|---|---|---|
| Location review | Resolve pickup then submit the address pair with one retry key | Keep entered values on validation failure |
| Waiting and comparison | Restore current request, read accepted cards and subscribe to refreshes | On resume reload authoritative status and deadline |
| Driver details | Show verified vehicle, photos and quoted terms | Remove withdrawn selection and keep available alternatives |
| Date, time and review | Read slots for the selected response, then confirm with a stable key | Refresh conflicts without discarding the route |
| Upcoming and history | Read bookings by ownership and state | Invalidate calendar after changes and reauthorize notification links |
| Journey and payment | Subscribe during the active window and read verified payment status | Clear location at termination. Never treat client checkout success as capture |

Keep authentication and screen routing in the current Expo application. Put API adapters in services and screen state in user feature modules. Do not persist private route details or signed photo URLs in route parameters.

## Contract and failure handling

Follow the [user booking flow](../docs/user-booking-flow.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Use authenticated projections and handle expiry, stale data and retries without creating duplicate mutations. Never place private payloads in telemetry.

## Acceptance scenarios

- **20.1** Double-tap and restart without duplicate broadcasts. Recover a pending request and display NGO contact on an unsupported route.
- **20.2** Compare five responses. Keep selection stable after sorting. Revisit another driver when full. Recover a lost success and show one booking code without second approval.
- **20.3** Exercise cash and demo online journeys on both platforms. Verify screen reader labels, large text, reconnection and tracking removal after completion.

## Compatibility and recovery

Gate the new request entry point by intake mode. Retain access to existing bookings. See [migration order](../docs/migration-roadmap.md).
