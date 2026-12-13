/**
 * Fake sign-in for trying the account pages before Supabase Auth exists.
 *
 * Development only: in a production build NODE_ENV is "production", so
 * DEMO_ACCOUNT is null and these test credentials are dropped from the
 * bundle. TODO(auth): delete this file once real sign-in works.
 */
export const DEMO_ACCOUNT =
  process.env.NODE_ENV === "production"
    ? null
    : {
        email: "test@dhairya.test",
        password: "test1234",
        /** Where a successful demo sign-in lands. */
        redirectTo: "/profile",
      }

export function isDemoLogin(email: string, password: string) {
  return (
    DEMO_ACCOUNT !== null &&
    email.trim().toLowerCase() === DEMO_ACCOUNT.email &&
    password === DEMO_ACCOUNT.password
  )
}
