import Link from "next/link"
import { IconCalendarEvent, IconDroplet } from "@tabler/icons-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardAction,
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

import {
  bloodGroupLabel,
  type DonorAccount,
  formatDate,
} from "@/lib/profile-content"

export function DonationHistoryCard({ donor }: { donor: DonorAccount }) {
  const { donations } = donor
  const units = donations.reduce((sum, donation) => sum + donation.units, 0)
  const group = bloodGroupLabel(donor.bloodGroup)

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">My Donation History</h2>
        </CardTitle>
        <CardDescription>
          Verified by the camp or hospital blood bank after each donation.
        </CardDescription>
        {donations.length > 0 ? (
          <CardAction>
            <Badge variant="secondary" className="h-7 rounded-full px-3">
              {units} {units === 1 ? "unit" : "units"}
            </Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {donations.length === 0 ? (
          <Empty className="rounded-xl border border-dashed bg-secondary/40">
            <EmptyHeader>
              <EmptyMedia
                variant="icon"
                className="size-12 rounded-full bg-primary-container text-primary"
              >
                <IconDroplet className="size-6" />
              </EmptyMedia>
              <EmptyTitle>No donations yet</EmptyTitle>
              <EmptyDescription>
                Your verified donations will appear here after each camp or
                hospital visit.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild size="lg" className="h-11">
                <Link href="/camps">
                  <IconCalendarEvent aria-hidden />
                  Find a Camp Near You
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ItemGroup>
            {donations.map((donation, index) => (
              <div key={donation.id}>
                {index > 0 ? <ItemSeparator /> : null}
                <Item className="px-0">
                  <ItemMedia
                    variant="icon"
                    className="size-11 rounded-xl bg-primary-container text-primary"
                  >
                    <IconDroplet className="size-5" aria-hidden />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle className="text-base font-semibold">
                      {donation.place}
                    </ItemTitle>
                    <ItemDescription>
                      <time dateTime={donation.date}>
                        {formatDate(donation.date)}
                      </time>{" "}
                      · {donation.units}{" "}
                      {donation.units === 1 ? "Unit" : "Units"} ({group})
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    {donation.status === "verified" ? (
                      <Badge className="rounded-full bg-success/10 px-2.5 font-semibold text-success">
                        Verified
                      </Badge>
                    ) : (
                      <Badge className="rounded-full bg-warning/10 px-2.5 font-semibold text-warning">
                        Pending
                      </Badge>
                    )}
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
