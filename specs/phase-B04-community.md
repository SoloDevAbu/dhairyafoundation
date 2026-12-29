# B04–06 and B10 · Community API

Public POSTs use Turnstile and accept JSON. Successful submissions return HTTP 201 with data containing id, reference and status. See community schemas for exact fields. Phone numbers normalize to Indian E.164.

- B04. public-volunteer-application accepts adults as of the current India date. Optional signed-in identity is server-derived. Read volunteer_applications as an admin via PostgREST with status filter, exact pending count and name/email/phone/reference search. Use admin_review_volunteer_application(p_id,p_status,p_notes?) for pending → approved or rejected, admin_update_volunteer_notes(p_id,p_notes) to edit notes.
- B05. public-csr-request accepts amount in whole rupees. Read csr_requests as admin. admin_update_csr_request(p_id,p_status,p_notes?) supports repeated status for notes, new → in_discussion, decline either active state. admin_record_csr_payment(p_id,p_received_amount_paise,p_received_on,p_bank_reference) finalizes in_discussion → received. Payment details are immutable.
- B06. Read camps ordered by featured descending and date/start_time ascending. Filter by India date/time for upcoming and past. Admins call admin_create_camp(p_data) or admin_update_camp(p_id,p_data) with complete camp JSON, admin_set_camp_publication(p_id,p_published), admin_set_featured_camp(p_id), admin_delete_camp(p_id).
- B10. Both public functions throttle five attempts per IP per 15 minutes and three per normalized phone per hour. Duplicates return 409 without indicating the matching field.

Camp reads must explicitly select id, kind, name, date, start_time, end_time, venue, city, partner, slots_total, description, featured, published, created_at and updated_at. The server retains created_by for accountability. Use HH:mm for time input and YYYY-MM-DD for date. Dates and times use Asia/Kolkata.
