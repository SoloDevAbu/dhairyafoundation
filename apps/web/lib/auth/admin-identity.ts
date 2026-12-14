/** The signed-in admin, as shown in the console chrome and profile page. */
export type AdminIdentity = {
  id: string
  name: string
  email: string
  /** 10-digit Indian mobile, or "" when there is none. */
  phone: string
  /** Signed URL or https URL, or null for initials. */
  avatarUrl: string | null
  /** YYYY-MM-DD */
  memberSince: string
  /** Label next to the name. Every admin has the same role in the backend. */
  roleLabel: string
}
