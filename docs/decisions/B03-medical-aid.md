# B03 and B09 · Medical aid access and payments

Families apply on the web with or without a session. Only active admins read case rows or private storage. Applicants use a limited Edge projection. RLS alone would expose all columns of an authorized row, including diagnosis, decision notes and financial data.

A locked per-year counter uses India time and pads short numbers to four digits. Database submission stores three independent confirmations with the common server acceptance time, converts whole rupees to paise and inserts document metadata atomically. Storage uploads precede submission. On confirmed failure the handler attempts cleanup. After ambiguous network failures an operator must compare logged object IDs with committed document paths before deleting orphans.

An active admin records a human committee decision and a single completed external transfer to the named hospital. This API never initiates a transfer. Rejection is terminal. Tracking excludes the approved amount pending NGO review. The NGO must confirm who may record committee decisions before production. No SMS provider is assumed.

When an admin rejects a document the API returns a unique one-hour replacement code. Relay it privately to the verified applicant using their recorded contact. A new rejection rotates the code. Redemption consumes it in the same transaction as inserting a new pending version. Retain superseded versions for review. Do not log replacement codes or clinical data.
