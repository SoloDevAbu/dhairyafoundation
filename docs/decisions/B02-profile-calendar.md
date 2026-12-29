# B02 — Self-service profiles and calendar corrections

Keep optional city and E.164 emergency contact on the private profile. Existing PATCH accepts partial updates. The authenticated update_my_profile(p_city, p_emergency_contact_phone, p_ride_updates_enabled) RPC replaces all three fields together. Null clears optional strings. The session profile includes all three fields. Vehicle number and type in the rider summary may be null during registration.

Ride updates default on. Turning them off suppresses V2 ride pushes at token selection without removing device registrations, calendar entries or blood alerts. Clients should refresh after a change.

Use unblock_driver_availability(p_exception_id, p_revision) with the latest calendar revision. It removes only the caller's exception and returns rider_id, exception_id and the incremented schedule_revision. Refresh on STALE_REVISION. Confirmed bookings are independent. Verify the B02 scenario in auth_profiles.test.ts for cross-driver denial, stale requests and replay.
