import Link from "next/link"
import {
  IconCalendarEvent,
  IconChevronRight,
  IconDroplet,
  IconPhone,
} from "@tabler/icons-react"

import {
  Card,
  CardContent,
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

import { SITE } from "@/lib/site-content"

const ACTIONS = [
  {
    href: "/camps",
    icon: IconCalendarEvent,
    title: "Upcoming camps",
    description: "Book a slot at a camp near you",
  },
  {
    href: "/request-blood",
    icon: IconDroplet,
    title: "Request blood",
    description: "For a patient who needs units now",
  },
  {
    href: `tel:${SITE.helpline.replaceAll("-", "")}`,
    icon: IconPhone,
    title: `Call ${SITE.helpline}`,
    description: "24/7 coordination desk",
  },
] as const

export function QuickActionsCard() {
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">Quick Actions</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-1">
          {ACTIONS.map(({ href, icon: Icon, title, description }) => {
            const isPhone = href.startsWith("tel:")
            return (
              <Item
                key={href}
                asChild
                className="group rounded-xl px-2.5 hover:bg-secondary"
              >
                {isPhone ? (
                  <a href={href}>
                    <ActionBody
                      icon={Icon}
                      title={title}
                      description={description}
                    />
                  </a>
                ) : (
                  <Link href={href}>
                    <ActionBody
                      icon={Icon}
                      title={title}
                      description={description}
                    />
                  </Link>
                )}
              </Item>
            )
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}

function ActionBody({
  icon: Icon,
  title,
  description,
}: {
  icon: (typeof ACTIONS)[number]["icon"]
  title: string
  description: string
}) {
  return (
    <>
      <ItemMedia
        variant="icon"
        className="size-10 rounded-lg bg-primary-container text-primary"
      >
        <Icon className="size-5" aria-hidden />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="font-semibold">{title}</ItemTitle>
        <ItemDescription className="text-xs">{description}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <IconChevronRight
          className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </ItemActions>
    </>
  )
}
