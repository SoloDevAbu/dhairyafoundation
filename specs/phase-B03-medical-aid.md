# B03 and B09 · Medical aid API

All three public functions use POST, an X-Turnstile-Token header and IP and phone limits per 15 minutes (20 per IP, 5 per phone or 10 for tracking). Use a current session bearer on submission to link a signed-in applicant. Guest submissions omit it.

- **public-aid-application** accepts multipart with a JSON string field named payload matching MedicalAidApplicationInput. Send whole rupees, 10-digit Indian mobile numbers with optional +91 and boolean hospital_accepts_transfer, information_true and verification_consent. Send one cost_estimate, one to five medical_reports and one to five id_income_proof files. Repeat the same key per file. Each accepts up to 5 MiB PDF, PNG, JPEG or WebP with matching signature. A successful response includes reference, status and created_at.
- **public-track-aid-application** accepts JSON containing reference and phone. Return only reference, status, created_at, updated_at and paid_on. A mismatched pair returns NOT_FOUND. Display new as Received, under_verification as Checking documents, committee_review as With the committee, approved and partially_approved as Approved, rejected as Not approved, paid as Paid to hospital and closed as Closed.
- **public-resubmit-aid-documents** accepts multipart payload with reference, phone and replacement_token plus one document. The code selects the rejected document and kind. The new document status is pending.

Admin reads use medical_aid_applications, medical_aid_documents and private bucket medical-aid-documents. Use admin_review_medical_aid(p_id, p_action, p_data) with the case UUID. Each action records an audit event.

1. Use verify with optional urgency normal or urgent.
2. Use verify_file or reject_file with document_id. Capture replacement_token once for a rejection.
3. Once all current files are verified, use checklist with hospital, identity and income set to true, then committee_review. Reviewing a document clears previous checks.
4. Record approved, partially_approved or rejected with optional notes. Include amount_paise for approvals only. Full approval requires the requested amount, partial requires a smaller positive amount.
5. Record record_hospital_payment with amount_paise equal to the approved amount, unique bank_reference and paid_on in YYYY-MM-DD. Only paid cases can close via close.

Deployment checks include unit and integration medical_aid.test.ts. Separately test multipart upload, replacement and tracking with valid Turnstile credentials and verify no applicant can access another case or browse the bucket.
