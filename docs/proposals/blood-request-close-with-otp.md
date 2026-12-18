# Proposal · Close a blood request with OTP

**Status:** Draft (2026-12-17, Raj). To confirm with Abu.

## Steps, start to end

1. The requester submits a blood request on the website or in the app.
2. The backend creates a 4-digit OTP for that request and stores only its hash.
3. The requester sees the OTP on the success screen and also gets it by SMS.
4. Matching donors get the alert, and one donor goes to the hospital.
5. After the donation, the requester gives the OTP to the donor.
6. The donor signs in on the website or in the app and opens "I donated".
7. The donor enters the Request ID, the OTP and the units donated.
8. The backend checks the OTP. After 5 wrong tries, the request is locked.
9. If the OTP is correct, the donation is saved as verified and the donor's last donation date is updated.
10. The requester gets a message: "Donor confirmed the donation".
11. When the verified units reach the units needed, the request becomes `fulfilled`.
12. If the donor has no account or no OTP, an admin checks with the hospital and closes the request from the admin panel with a note.
