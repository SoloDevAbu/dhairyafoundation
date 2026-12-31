/**
 * Session cookies travel only over HTTPS in production. They cannot be
 * HTTP-only: the browser client reads them for live updates and uploads.
 */
export const COOKIE_OPTIONS = {
  secure: process.env.NODE_ENV === "production",
}
