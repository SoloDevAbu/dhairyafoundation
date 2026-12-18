import type { SessionContext } from "@workspace/shared/schemas"

import type { Role } from "@/features/auth/role-picker"

export type HomeRoute = "/home" | "/duty" | "/rider-verification" | "/rider-documents"

/**
 * Where a signed-in account lands. The server decides who is a driver: an
 * approved rider record opens Duty, any other rider record shows the
 * verification status. A new account that chose "Driver" starts the
 * application; everyone else is a user.
 */
export function homeRouteFor(
  context: SessionContext | null,
  chosenRole: Role = "user"
): HomeRoute {
  const rider = context?.rider
  if (rider) {
    return rider.approval_status === "approved" ? "/duty" : "/rider-verification"
  }
  return chosenRole === "rider" ? "/rider-documents" : "/home"
}
