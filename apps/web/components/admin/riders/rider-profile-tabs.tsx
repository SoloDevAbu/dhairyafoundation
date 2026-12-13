import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"
import { cn } from "@workspace/ui/lib/utils"

import { DOCUMENT_STATUS_META, type Rider } from "@/lib/admin-riders-content"

import { formatDate, formatTime, formatValue } from "../format"
import { TonePill } from "../tone-pill"

const TRIGGER =
  "h-8 flex-none rounded-lg bg-secondary/70 px-3 text-xs font-semibold text-foreground hover:bg-secondary data-[state=active]:bg-primary! data-[state=active]:text-primary-foreground! after:hidden"

const TABS = [
  { value: "personal", label: "Personal Info" },
  { value: "vehicle", label: "Vehicle Details" },
  { value: "documents", label: "Documents" },
  { value: "payment", label: "Payment" },
  { value: "trips", label: "Trip History" },
  { value: "earnings", label: "Earnings" },
  { value: "ratings", label: "Ratings & Complaints" },
  { value: "activity", label: "Activity Log" },
] as const

/** Tinted label/value tile. */
function Tile({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid content-start gap-1.5 rounded-lg bg-secondary/70 p-3.5">
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">{children}</dd>
    </div>
  )
}

function TileGrid({ children }: { children: React.ReactNode }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
  )
}

/** Rows inside a tinted list (documents, trips, complaints, activity). */
function ListRows({ children }: { children: React.ReactNode }) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg bg-secondary/40 ring-1 ring-border">
      {children}
    </ul>
  )
}

function Row({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5 text-sm",
        className
      )}
    >
      {children}
    </li>
  )
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
)

/** The tabbed profile sections on a rider's detail page. */
export function RiderProfileTabs({ rider: r }: { rider: Rider }) {
  const openComplaints = r.complaints.filter((c) => !c.resolved).length

  return (
    <section
      aria-label={`${r.name} profile`}
      className="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5"
    >
      <Tabs defaultValue="personal" className="gap-4">
        <div className="-mx-1 overflow-x-auto border-b px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList variant="line" className="h-auto gap-2 p-0">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className={TRIGGER}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="personal">
          <TileGrid>
            <Tile label="Phone & Emergency Contact">
              {r.phone}
              <span className="mt-1 block text-xs text-muted-foreground">
                {r.emergencyContact.name} ({r.emergencyContact.relation}) ·{" "}
                {r.emergencyContact.phone}
              </span>
            </Tile>
            <Tile label="Vehicle Registration">
              {r.registration} ({r.vehicleModel})
            </Tile>
            <Tile label="Lifetime Earnings & Trips">
              {formatValue(r.earnings.lifetime, "inr")} ·{" "}
              {formatValue(r.trips, "count")} Trips
            </Tile>
          </TileGrid>
        </TabsContent>

        <TabsContent value="vehicle">
          <TileGrid>
            <Tile label="Class & Model">
              {r.vehicleClass} · {r.vehicleModel}
            </Tile>
            <Tile label="Registration & Permit">
              {r.registration} · valid till {formatDate(r.permitValidTill)}
            </Tile>
            <Tile label="On-board Equipment">
              {r.vehicleEquipment.join(", ")}
            </Tile>
          </TileGrid>
        </TabsContent>

        <TabsContent value="documents">
          <ListRows>
            {r.documents.map((d) => (
              <Row key={d.name}>
                <span className="font-medium">{d.name}</span>
                <span className="flex items-center gap-3">
                  {d.expires ? (
                    <span className="font-mono text-xs text-muted-foreground">
                      Expires {formatDate(d.expires)}
                    </span>
                  ) : null}
                  <TonePill
                    size="sm"
                    tone={DOCUMENT_STATUS_META[d.status].tone}
                  >
                    {DOCUMENT_STATUS_META[d.status].label}
                  </TonePill>
                </span>
              </Row>
            ))}
          </ListRows>
        </TabsContent>

        <TabsContent value="payment">
          <TileGrid>
            <Tile label="Payout Method">{r.payout.method}</Tile>
            <Tile label="Payout Account">{r.payout.account}</Tile>
            <Tile label="Last Payout">
              {r.payout.lastPayout
                ? formatDate(r.payout.lastPayout)
                : "None yet"}
            </Tile>
          </TileGrid>
        </TabsContent>

        <TabsContent value="trips">
          {r.recentTrips.length === 0 ? (
            <Empty>No trips yet.</Empty>
          ) : (
            <ListRows>
              {r.recentTrips.map((t) => (
                <Row key={t.id}>
                  <span className="grid gap-0.5">
                    <span className="font-semibold">{t.id}</span>
                    <span className="text-muted-foreground">
                      {t.from} → {t.to}
                    </span>
                  </span>
                  <span className="grid justify-items-end gap-0.5 font-mono text-xs">
                    <span className="font-semibold">
                      {formatValue(t.fare, "inr")}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDate(t.date)}
                    </span>
                  </span>
                </Row>
              ))}
            </ListRows>
          )}
        </TabsContent>

        <TabsContent value="earnings">
          <TileGrid>
            <Tile label="This Month">
              {formatValue(r.earnings.thisMonth, "inr")}
            </Tile>
            <Tile label="Last Month">
              {formatValue(r.earnings.lastMonth, "inr")}
            </Tile>
            <Tile label="Pending Payout">
              {formatValue(r.earnings.pendingPayout, "inr")}
            </Tile>
          </TileGrid>
        </TabsContent>

        <TabsContent value="ratings" className="grid gap-3">
          <TileGrid>
            <Tile label="Average Rating">
              {r.rating.toFixed(1)} ★ from {formatValue(r.ratingCount, "count")}{" "}
              ratings
            </Tile>
            <Tile label="Complaints">
              {r.complaints.length} total · {openComplaints} open
            </Tile>
          </TileGrid>
          {r.complaints.length > 0 ? (
            <ListRows>
              {r.complaints.map((c) => (
                <Row key={c.id}>
                  <span>
                    <span className="font-mono text-xs font-semibold">
                      {c.id}
                    </span>{" "}
                    · {c.summary}
                  </span>
                  <TonePill size="sm" tone={c.resolved ? "success" : "warning"}>
                    {c.resolved ? "Resolved" : "Open"}
                  </TonePill>
                </Row>
              ))}
            </ListRows>
          ) : null}
        </TabsContent>

        <TabsContent value="activity">
          {r.activity.length === 0 ? (
            <Empty>No activity recorded.</Empty>
          ) : (
            <ListRows>
              {r.activity.map((a) => (
                <Row key={a.at}>
                  <span>{a.text}</span>
                  <time
                    dateTime={a.at}
                    className="font-mono text-xs text-muted-foreground"
                  >
                    {formatDate(a.at.slice(0, 10))} · {formatTime(a.at)}
                  </time>
                </Row>
              ))}
            </ListRows>
          )}
        </TabsContent>
      </Tabs>
    </section>
  )
}
