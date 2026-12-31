# ADR 016: Login Sessions

- **Status:** Accepted
- **Date:** 2026-12-29
- **Sources:** Supabase "User sessions", "Signing out" and "Advanced SSR" guides; OWASP Session Management Cheat Sheet; NIST SP 800-63B-4.

## Context

Signing out on one device signed the person out everywhere, because `global` is the default scope in `supabase-js`. Admin sessions never ended. The mobile app kept its session unencrypted. `web-phase-02` also asked for HTTP-only session cookies, which Supabase's browser client cannot work with.

## Decision

1. **Donors, patients and drivers stay signed in** until they sign out. This is Supabase's default and fits an emergency app.
2. **Sign Out ends this device only** (`local`). **Sign Out All Devices** (`global`) is a separate choice for a lost phone. A password reset still signs out the other devices, and signing in to a suspended account signs out all of them.
3. **Admin portal limits:** 30 minutes without use, and 8 hours after sign-in.
   - The proxy and `requireAdmin()` enforce both. The sign-in time comes from the verified token; the last visit is in the HTTP-only cookie `dhairya-admin-seen`.
   - `AdminIdleWatch` applies the idle limit in the browser too, with a warning 2 minutes before, because pages that reload themselves would keep an empty desk signed in.
   - The "Keep me signed in" box on the admin sign-in page did nothing and is removed.
4. **Web cookies** are `Secure` in production and `SameSite=Lax`. They are not HTTP-only: the browser client needs them for live updates and uploads. Supabase says HTTP-only is not necessary here. The protection against stolen tokens is to avoid XSS.
5. **The mobile session is encrypted** with `expo-secure-store`, split into parts because one item holds about 2 KB. Sessions saved by older versions are moved over at the first start.

## Consequences

- After signing out, an access token already issued stays valid until it expires (up to 1 hour).
- The admin limits live in the website. An admin's token used directly against Supabase is not limited by them. Supabase's own time-box and inactivity settings would do that, but they need the Pro plan and apply to every user.
- On an iPhone, the encrypted store can survive removing and reinstalling the app, so the person may still be signed in.
- Not done: two-step sign-in (MFA) for admins.
