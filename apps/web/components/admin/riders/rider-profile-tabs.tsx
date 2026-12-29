import Link from "next/link"
import { IconArrowRight, IconExternalLink } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"

import { CATEGORY_LABELS, ratePerKm } from "@/lib/admin/driver-review-meta"
import type { RiderRatings } from "@/lib/admin/feedback"
import type { RiderDues } from "@/lib/admin/rider-dues-meta"
import {
  checklistProgress,
  documentChecklist,
  DOCUMENT_STATUS_META,
  formatDateTime,
  formatDay,
  formatPaise,
  formatPhone,
  vehicleTypeLabel,
} from "@/lib/admin/rider-meta"
import type { RiderDetail } from "@/lib/admin/riders"

import { TonePill } from "../tone-pill"
import { RiderDuesTab } from "./rider-dues-tab"
import { RiderRatingsTab } from "./rider-ratings-tab"

const TRIGGER =
  "h-8 flex-none rounded-lg bg-secondary/70 px-3 text-xs font-semibold text-foreground hover:bg-secondary data-[state=active]:bg-primary! data-[state=active]:text-primary-foreground! after:hidden"

const TABS = [
  { value: "personal", label: "Personal Info" },
  { value: "vehicle", label: "Vehicle" },
  { value: "documents", label: "Documents" },
  { value: "dues", label: "Dues & Ledger" },
  { value: "ratings", label: "Ratings" },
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
      <dd className="text-sm font-medium break-words">{children}</dd>
    </div>
  )
}

function TileGrid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-3 sm:grid-cols-2">{children}</dl>
}

/** The tabbed profile sections on a rider's detail page. */
export function RiderProfileTabs({
  rider: r,
  dues,
  ratings,
}: {
  rider: RiderDetail
  dues: RiderDues | { error: true }
  ratings: RiderRatings | { error: true }
}) {
  const items = documentChecklist(r.documents)
  const progress = checklistProgress(items)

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
                {t.value === "documents"
                  ? ` (${progress.verified}/${progress.total})`
                  : ""}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="personal">
          <TileGrid>
            <Tile label="Mobile">
              <span className="font-mono">{formatPhone(r.phone)}</span>
            </Tile>
            <Tile label="Email">{r.email ?? "—"}</Tile>
            <Tile label="Area">{r.cityArea ?? "—"}</Tile>
            <Tile label="Experience">
              {r.experienceYears === null
                ? "—"
                : `${r.experienceYears} year${r.experienceYears === 1 ? "" : "s"}`}
            </Tile>
            <Tile label="Emergency contact">
              <span className="font-mono">
                {formatPhone(r.emergencyContactPhone)}
              </span>
            </Tile>
            <Tile label="Account">
              {r.accountStatus
                ? r.accountStatus[0]!.toUpperCase() + r.accountStatus.slice(1)
                : "—"}
            </Tile>
            <Tile label="Approved on">{formatDay(r.approvedAt)}</Tile>
            <Tile label="Registered">{formatDay(r.createdAt)}</Tile>
          </TileGrid>
          <div className="mt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/users/${r.userId}`}>
                Open user account
                <IconArrowRight data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="vehicle">
          <TileGrid>
            <Tile label="Vehicle number">
              <span className="font-mono">
                {r.ambulance?.registrationNumber ?? r.vehicleNumber ?? "—"}
              </span>
            </Tile>
            <Tile label="Vehicle type">
              {r.ambulance
                ? CATEGORY_LABELS[r.ambulance.category]
                : vehicleTypeLabel(r.vehicleType)}
            </Tile>
            <Tile label="Model">
              {r.ambulance?.model ?? r.vehicleModel ?? "—"}
            </Tile>
            <Tile label="Rate">
              {r.ratePaisePerKm ? ratePerKm(r.ratePaisePerKm) : "—"}
            </Tile>
            <Tile label="Service city">{r.cities.join(", ") || "—"}</Tile>
            <Tile label="Driving license">
              <span className="font-mono">{r.licenseNumber ?? "—"}</span>
            </Tile>
          </TileGrid>
        </TabsContent>

        <TabsContent value="documents" className="grid gap-3">
          <ul className="divide-y overflow-hidden rounded-lg bg-secondary/40 ring-1 ring-border">
            {items.map((item) => {
              const meta = DOCUMENT_STATUS_META[item.status]
              return (
                <li
                  key={item.type}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5 text-sm"
                >
                  <span className="grid">
                    <span className="font-medium">{item.label}</span>
                    {item.document ? (
                      <span className="text-xs text-muted-foreground">
                        Uploaded {formatDateTime(item.document.uploadedAt)}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <TonePill size="sm" tone={meta.tone}>
                      {meta.label}
                    </TonePill>
                    {item.document?.url ? (
                      <Button asChild variant="ghost" size="icon-sm">
                        <a
                          href={item.document.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${item.label} in a new tab`}
                        >
                          <IconExternalLink aria-hidden />
                        </a>
                      </Button>
                    ) : null}
                  </span>
                </li>
              )
            })}
          </ul>
          {r.applicationId ? (
            <div>
              <Button asChild variant="outline" size="sm">
                <Link href={`/admin/rider-approvals/${r.applicationId}`}>
                  Verify documents
                  <IconArrowRight data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="dues" className="grid gap-5">
          <TileGrid>
            <Tile label="Commission due to NGO">
              {formatPaise(r.commissionDuePaise)}
            </Tile>
            <Tile label="Unpaid cash rides">{r.unpaidCashRides}</Tile>
            <Tile label="Online earnings payable to rider">
              {formatPaise(r.onlineEarningsPayablePaise)}
            </Tile>
            <Tile label="Last settled">
              {formatDay(r.lastCommissionSettledAt)}
            </Tile>
          </TileGrid>
          <RiderDuesTab rider={r} dues={dues} />
        </TabsContent>

        <TabsContent value="ratings">
          <RiderRatingsTab ratings={ratings} />
        </TabsContent>
      </Tabs>
    </section>
  )
}
