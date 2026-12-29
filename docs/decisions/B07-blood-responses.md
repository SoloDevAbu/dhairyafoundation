# B07 and B11 — Consent and blood responses

POST public-blood-request accepts guests with Turnstile and active signed-in users with a verified access token. Both paths retain IP and phone throttles. Signed-in users have an additional five-per-hour account limit. Invalid bearer sessions must be refreshed.

Authenticated RPCs all take p_request_id (UUID). Explain before confirmation that agreeing shares the donor's name with the request owner and administrators. Never expose contact details. A guest submission belongs to no account, so only an active administrator can retrieve its responses. A phone number does not establish ownership.

- respond_to_blood_request returns id, status and responded_at. Active, verified, available donors with the same blood group and at least 90 days since their last donation may respond to another person's open or in-progress request before its deadline. First acceptance inserts an in-app notification for a signed-in owner. Replays are idempotent.
- withdraw_blood_donor_response removes the caller from listings while retaining a withdrawal timestamp. An eligible donor can accept again.
- get_blood_request_responses returns response_id, donor_name and responded_at for current acceptances by active, available, verified donors. It never returns phone numbers or account identifiers.

Agreement is not proof of donation. It does not fulfill a request or modify donation history. Verify matching, ownership, privacy, replay and withdrawal in blood_and_notifications.test.ts.
