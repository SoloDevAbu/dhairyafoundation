"use client"

import * as React from "react"
import {
  type TablerIcon,
  IconAmbulance,
  IconDroplet,
  IconHeartHandshake,
  IconMail,
} from "@tabler/icons-react"
import { toast } from "sonner"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@workspace/ui/components/item"
import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

type Preference = {
  id: string
  icon: TablerIcon
  label: string
  description: string
  defaultOn: boolean
}

const PREFERENCES: Preference[] = [
  {
    id: "pref-blood",
    icon: IconDroplet,
    label: "Urgent blood requests",
    description: "Alert me when a critical request is submitted",
    defaultOn: true,
  },
  {
    id: "pref-aid",
    icon: IconHeartHandshake,
    label: "Medical aid applications",
    description: "New applications waiting for review",
    defaultOn: true,
  },
  {
    id: "pref-riders",
    icon: IconAmbulance,
    label: "Rider approvals",
    description: "New rider documents to verify",
    defaultOn: false,
  },
  {
    id: "pref-digest",
    icon: IconMail,
    label: "Daily email summary",
    description: "Yesterday's requests, donations and camps",
    defaultOn: true,
  },
]

export function AdminPreferencesCard() {
  const [enabled, setEnabled] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(PREFERENCES.map((p) => [p.id, p.defaultOn]))
  )

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">Notifications</h2>
        </CardTitle>
        <CardDescription>
          Choose what the console alerts you about.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-3">
          {PREFERENCES.map(({ id, icon: Icon, label, description }) => {
            const checked = enabled[id] ?? false
            return (
              <Item
                key={id}
                variant="outline"
                asChild
                className={cn(
                  "cursor-pointer rounded-xl p-3.5 transition-colors",
                  checked ? "border-primary/25 bg-secondary" : "bg-card"
                )}
              >
                <label htmlFor={id}>
                  <ItemMedia
                    variant="icon"
                    className={cn(
                      "size-10 rounded-lg",
                      checked
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle className="font-semibold">{label}</ItemTitle>
                    <ItemDescription>{description}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Switch
                      id={id}
                      checked={checked}
                      onCheckedChange={(next) => {
                        setEnabled((prev) => ({ ...prev, [id]: next }))
                        // TODO(notifications): store admin alert preferences.
                        toast.info(`${label} turned ${next ? "on" : "off"}`, {
                          description: "Preview only, this is not saved yet.",
                        })
                      }}
                    />
                  </ItemActions>
                </label>
              </Item>
            )
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}
