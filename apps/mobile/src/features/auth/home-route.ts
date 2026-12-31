import type { SessionContext } from "@workspace/shared/schemas"

import type { Role } from "@/features/auth/role-picker"

export type HomeRoute = "/home" | "/duty" | "/rider-verification" | "/rider-documents"

/**
 * Where a signed-in account lands. "User" always opens the booking side, also
 * for a driver's account. "Driver" depends on the server's rider record:
 * approved opens Duty, any other shows the verification status, and none
 * starts the application. Without a choice, a rider record means driver.
 */
export function homeRouteFor(
  context: SessionContext | null,
  chosenRole?: Role | null
): HomeRoute {
  if (chosenRole === "user") return "/home"
  const rider = context?.rider
  if (rider) {
    return rider.approval_status === "approved" ? "/duty" : "/rider-verification"
  }
  return chosenRole === "rider" ? "/rider-documents" : "/home"
}
