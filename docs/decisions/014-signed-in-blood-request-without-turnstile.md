# ADR-014 · Signed-in blood requests skip Turnstile

**Status** — Accepted (2026-12-17, Raj). Backend owner (Abu) to be informed.

## Context

`public-blood-request` required a Cloudflare Turnstile token on every call. Turnstile is a browser widget: the website shows it, but the mobile app cannot produce a token without embedding a WebView. Request Blood must work in the app (W-ADR-004), and every app user is signed in.

## Decision

1. When the request carries a valid user JWT **and** that account is `active`, the Edge Function skips Turnstile.
2. Such callers get an extra per-account rate limit: **5 requests per hour** (`public-blood-request:user`), on top of the existing per-IP and per-phone limits.
3. Anonymous callers, and signed-in callers whose account is suspended or deactivated, still need a valid Turnstile token (`TURNSTILE_FAILED`, 403, otherwise).
4. The request is linked to the account (`blood_requests.user_id`) as before.

## Consequences

- The app submits blood requests through the same function, validation and donor-alert logic as the website; admins see one source of truth.
- Abuse from a signed-in account is bounded by the per-account limit and can be stopped by suspending the account (which restores the Turnstile requirement).
- Other public functions (`public-blood-donor-register`, `public-contact-enquiry`) are unchanged: they are website-only features.
- Integration tests cover: signed-in without token (201, linked `user_id`), anonymous without token (403) and suspended without token (403).
