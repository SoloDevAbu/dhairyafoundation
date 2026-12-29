# B04–06 and B10 · Community programmes

Use separate volunteer, CSR and camps tables. Active admins read private records through RLS and mutate them through audited RPCs. Public volunteer and CSR submissions cross the service boundary only after Turnstile, IP and phone throttling and schema validation. SQL rechecks invariants. Never include contact or payment details in audit snapshots.

- B04. One pending or approved record per mobile or normalized email. Rejected applicants may file a new application. Keep the original decision immutable. Reserve certificate metadata, defer issuance until a signer and sender exist.
- B05. CSR is an offline bank transfer. Require a unique normalized bank reference and an actual receipt amount in paise. No Razorpay order.
- B06. Display only. Replace the featured item transactionally. A draft cannot be featured. Defer registration and donor communication.
