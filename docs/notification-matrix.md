# Ambulance notification matrix

| Trigger | Audience | Delivery and recovery |
|---|---|---|
| Request enters collecting | Every eligible recipient once | Driver inbox plus FCM. Deep link to invitation. Missing device token does not remove a recipient. |
| Accept, reject, withdrawal or invalidation | Request owner | Realtime refresh of authorized cards and count. Rejections are never comparison cards. |
| Expiry or no drivers | Owner | In-app result with retry and NGO phone. |
| Confirmation | Owner and selected driver | Booking reference and start in app and push. Close sibling inbox entries without exposing the winner. |
| Reminder | Both booking parties | Proposed 24 hours and 1 hour before pickup. Skip already elapsed triggers. |
| Reschedule or cancellation | Both parties | Refresh calendar, suppress old version reminders, deliver new details or cancellation reason in app. |
| Departure, arrival and completion | Owner | Refresh status and permitted tracking. On completion show payment and review actions. |
| Fare change, dispute, suspension or missed pickup | Affected parties and responsible admin | Authorized action or escalation in app. No sensitive push content. |

## Reliability and privacy

Store a durable notification intent in the same transaction as the domain change. Use a unique event, recipient, channel, schedule version and reminder offset combination with normalized defaults. Deliver from Edge Functions after commit. Deduplicate per device, retire invalid tokens and keep independent per-device outcomes. Log opaque IDs and failure categories only. Push contains an opaque reference and generic message. Reauthorize every deep link.

Use bounded batches and retry transient failures with backoff. Before retry, check current recipient eligibility, deadline, cancellation and schedule version. Stop obsolete deliveries. Alert operations when retries are exhausted. A failed push never reverses a committed response or reservation. Refresh from the authoritative inbox, comparison or calendar on resume and reconnect. Preserve separate emergency blood push and SMS rules.

See [operational checks](production-readiness.md).
