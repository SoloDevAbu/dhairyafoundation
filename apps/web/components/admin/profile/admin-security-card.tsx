"use client"

import { IconDeviceDesktop, IconKey, IconLogout } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@workspace/ui/components/item"

import { ADMIN_USER } from "@/lib/admin-dashboard-content"

const notConnected = {
  description: "Sign-in isn't connected yet, so this is a preview.",
}

export function AdminSecurityCard() {
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">Sign-in & Security</h2>
        </CardTitle>
        <CardDescription>Keep your admin account protected.</CardDescription>
      </CardHeader>
      <CardContent className="@container/security grid gap-3">
        <Item variant="muted" className="rounded-xl p-3.5">
          <ItemMedia variant="icon" className="size-10 rounded-lg">
            <IconDeviceDesktop className="size-5" aria-hidden />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="font-semibold">Last sign-in</ItemTitle>
            <ItemDescription>{ADMIN_USER.lastSignIn}</ItemDescription>
          </ItemContent>
        </Item>
        <div className="grid grid-cols-1 gap-2 @xs/security:grid-cols-2">
          {/* TODO(auth): call Supabase resetPasswordForEmail. */}
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={() =>
              toast.info(
                `A reset link will go to ${ADMIN_USER.email}`,
                notConnected
              )
            }
          >
            <IconKey aria-hidden />
            Change Password
          </Button>
          {/* TODO(auth): call Supabase signOut({ scope: "others" }). */}
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={() =>
              toast.info("Other devices will be signed out", notConnected)
            }
          >
            <IconLogout aria-hidden />
            Sign Out Others
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
