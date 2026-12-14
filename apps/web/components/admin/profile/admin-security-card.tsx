"use client"

import * as React from "react"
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

import { createClient } from "@/lib/supabase/client"

export function AdminSecurityCard({
  lastSignIn,
}: {
  /** Already formatted, or null when unknown. */
  lastSignIn: string | null
}) {
  const [pending, startTransition] = React.useTransition()

  function signOutOthers() {
    startTransition(async () => {
      const { error } = await createClient().auth.signOut({ scope: "others" })
      if (error) {
        toast.error("Other devices were not signed out", {
          description: "Please try again.",
        })
        return
      }
      toast.success("Other devices are signed out")
    })
  }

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
            <ItemDescription>{lastSignIn ?? "Not available"}</ItemDescription>
          </ItemContent>
        </Item>
        <div className="grid grid-cols-1 gap-2 @xs/security:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={() =>
              toast.info("Password changes are handled by a Super Admin.", {
                description: "Ask them to send you a reset link.",
              })
            }
          >
            <IconKey aria-hidden />
            Change Password
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={pending}
            onClick={signOutOthers}
          >
            <IconLogout aria-hidden />
            Sign Out Others
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
