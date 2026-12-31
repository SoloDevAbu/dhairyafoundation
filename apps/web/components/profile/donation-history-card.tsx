import Link from "next/link"
import { IconCurrencyRupee, IconHeart } from "@tabler/icons-react"

import type { DonationStatus } from "@workspace/shared"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/empty"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from "@workspace/ui/components/item"
import { cn } from "@workspace/ui/lib/utils"

import { formatDay, formatPaise } from "@/lib/admin/rider-meta"
import { receiptHref } from "@/lib/donation-receipt"
import type { MyDonation } from "@/lib/profile/donations"

const STATUS: Record<DonationStatus, { label: string; className: string }> = {
  created: { label: "Not completed", className: "text-muted-foreground" },
  authorized: { label: "Processing", className: "text-warning" },
  captured: { label: "Received", className: "text-success" },
  failed: { label: "Failed", className: "text-primary" },
  refunded: { label: "Refunded", className: "text-muted-foreground" },
}

/** The signed-in user's own money donations with receipt links. */
export function DonationHistoryCard({
  donations,
}: {
  donations: MyDonation[] | null
}) {
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">My Donations</h2>
        </CardTitle>
        <CardDescription>
          Money you gave on this website while signed in.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {donations === null ? (
          <p role="alert" className="text-sm text-muted-foreground">
            We could not load your donations. Please refresh the page.
          </p>
        ) : donations.length === 0 ? (
          <Empty className="rounded-xl border border-dashed bg-secondary/40">
            <EmptyHeader>
              <EmptyMedia
                variant="icon"
                className="size-12 rounded-full bg-primary-container text-primary"
              >
                <IconHeart className="size-6" />
              </EmptyMedia>
              <EmptyTitle>No donations yet</EmptyTitle>
              <EmptyDescription>
                Your donations and receipts will appear here.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild size="lg" className="h-11">
                <Link href="/donate">Donate</Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ItemGroup>
            {donations.map((d, index) => (
              <div key={d.id}>
                {index > 0 ? <ItemSeparator /> : null}
                <Item className="px-0">
                  <ItemMedia
                    variant="icon"
                    className="size-11 rounded-xl bg-primary-container text-primary"
                  >
                    <IconCurrencyRupee className="size-5" aria-hidden />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle className="text-base font-semibold">
                      {formatPaise(d.amountPaise)}
                    </ItemTitle>
                    <ItemDescription>
                      <time dateTime={d.createdAt}>
                        {formatDay(d.createdAt)}
                      </time>
                      {d.receiptNumber ? ` · ${d.receiptNumber}` : ""}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Badge
                      variant="secondary"
                      className={cn(
                        "rounded-full px-2.5 font-semibold",
                        STATUS[d.status].className
                      )}
                    >
                      {STATUS[d.status].label}
                    </Badge>
                    {d.status === "captured" ? (
                      <Button asChild variant="outline" size="sm">
                        <Link href={receiptHref(d.id, d.orderId)}>Receipt</Link>
                      </Button>
                    ) : null}
                  </ItemActions>
                </Item>
              </div>
            ))}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}
