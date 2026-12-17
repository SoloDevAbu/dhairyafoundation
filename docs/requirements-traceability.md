# Client requirements and acceptance evidence

Use the [requirements](product-requirements.md) and [phase index](migration-roadmap.md) together. All scenarios below are pending implementation. Record redacted evidence in the linked tracker, including test identity roles, result and build revision.

| ID | Owning tasks | Acceptance evidence |
|---|---|---|
| U1 | [12.1](../tasks/phase-12.md), [15.1](../tasks/phase-15.md), [20.1](../tasks/phase-20.md) | OTP, valid Pune → Mumbai route without a time, invalid pickup rejection, one request after repeat submission. |
| U2 | [14.2](../tasks/phase-14.md), [15.2–3](../tasks/phase-15.md) | Exactly ten eligible drivers invited once, including a driver without GPS. Exclude other cities, disabled, unavailable and unverified drivers. Expiry and fallback work without push. |
| U3 | [16.1–3](../tasks/phase-16.md), [20.2](../tasks/phase-20.md) | Five simultaneous accepts yield five cards with both photos, ratings, facilities, rates and comparable totals. No rejected or withdrawn cards. |
| U4 | [14.3](../tasks/phase-14.md), [17.1–2](../tasks/phase-17.md), [20.2](../tasks/phase-20.md) | Choose driver before date and time. No suitable time permits another choice. Race two users for a slot and one user on two devices. One confirmed booking and one selected-driver notification. |
| U5 | [17.3](../tasks/phase-17.md), [18.1–3](../tasks/phase-18.md), [20.3](../tasks/phase-20.md) | Rescheduling keeps the original on failure. Cancellation frees time. Authorized tracking ends on termination. Verify cash and online, review and complaint. |
| D1 | [12.2–3](../tasks/phase-12.md), [13.1–3](../tasks/phase-13.md), [21.1](../tasks/phase-21.md) | Verify all five document types, portrait and ambulance photo, city, category, facilities and positive rate. Pending and rejected drivers cannot participate. |
| D2 | [14.1–2](../tasks/phase-14.md), [16.1–2](../tasks/phase-16.md), [21.2](../tasks/phase-21.md) | Pause, resume, block leave, accept, reject, withdraw and edit rate. Accepted quotes stay frozen. |
| D3 | [17.2](../tasks/phase-17.md), [18.1–2](../tasks/phase-18.md), [21.2](../tasks/phase-21.md) | Selected driver alone sees assignment details. Complete a scheduled trip. Replay webhook and verify one commission entry. |
| A1 | [13.2](../tasks/phase-13.md), [19.1](../tasks/phase-19.md), [21.3](../tasks/phase-21.md) | Review, reject, correct, approve, suspend and restore. Check audit actor, service membership, users and vehicle visibility. |
| A2 | [19.1–3](../tasks/phase-19.md), [21.3](../tasks/phase-21.md) | Monitor responses, bookings, delivery failures and fare disputes. Resolve a complaint without impersonating the user. |
| Migration | [11.1–3](../tasks/phase-11.md), [22.1–3](../tasks/phase-22.md) | Compare historical statuses and ledger totals, deny unauthorized access, verify donation/80G/blood/enquiry regressions, rehearse stop and recovery. |

## Repeatable staging fixture

Use separate synthetic accounts for the requester, competing requester, admin and ten eligible Pune drivers. Include one driver with no device token and five acceptances at distinct prices. Add one control each for suspended, unverified, other-city, opted-out, dues-blocked and fully occupied drivers. Give two drivers identical free starts. Include an unrated driver and one with completed feedback. Use a controlled clock for deadline, reminders, adjacent intervals and overnight tests. Use synthetic documents only.

Capture separate results for database races, API access, both mobile roles and the admin UI. A missing push must leave the inbox and booking intact. Any leaked document, address or unauthorized location, duplicate winner, duplicate settlement or unexplained historical difference blocks release.
