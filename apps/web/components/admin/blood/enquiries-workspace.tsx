"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import { IconCheck, IconMail, IconMessageCheck } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import type {
  EnquiryCounts,
  EnquiryFilter,
  EnquiryRow,
  Paged,
} from "@/lib/admin/blood"
import { updateEnquiryStatus } from "@/lib/admin/blood-actions"
import { formatDateTime, formatPhone, timeAgo } from "@/lib/admin/rider-meta"
import { CONTACT_STATUS_META } from "@/lib/blood-meta"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { SectionHeader } from "../section-header"
import { TonePill } from "../tone-pill"

const TABS: { value: EnquiryFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "responded", label: "Responded" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
]

export function EnquiriesWorkspace({
  data,
  query,
  filter,
  counts,
}: {
  data: Paged<EnquiryRow>
  query: string
  filter: EnquiryFilter
  counts: EnquiryCounts | null
}) {
  const pathname = usePathname()
  const filtered = Boolean(query) || filter !== "open"

  const listHref = (next: { filter?: EnquiryFilter; page?: number }) => {
    const params = new URLSearchParams()
    const f = next.filter ?? filter
    if (query) params.set("q", query)
    if (f !== "open") params.set("status", f)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Enquiries"
        description="Messages from the website contact form. Reply by phone or email, then mark them responded or closed."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter enquiries"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: listHref({ filter: tab.value, page: 1 }),
            selected: tab.value === filter,
            count: counts?.[tab.value],
          }))}
        />
        <AdminSearch
          className="sm:w-80"
          placeholder="Search name, email, phone or subject"
          label="Search enquiries"
        />
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconMail}
            title={
              filtered
                ? "No enquiries match these filters"
                : "No open enquiries"
            }
            description={
              filtered ? undefined : "New contact form messages appear here."
            }
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <AdminTableCard minWidth="56rem">
            <TableHeader>
              <TableRow>
                <TableHead className={ADMIN_TH}>From</TableHead>
                <TableHead className={ADMIN_TH}>Message</TableHead>
                <TableHead className={ADMIN_TH}>Status</TableHead>
                <TableHead className={cn(ADMIN_TH, "text-right")}>
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((e) => (
                <EnquiryRowView key={e.id} enquiry={e} />
              ))}
            </TableBody>
          </AdminTableCard>
        )}
        <AdminPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          hrefFor={(page) => listHref({ page })}
          itemLabel="enquiries"
        />
      </div>
    </>
  )
}

function EnquiryRowView({ enquiry: e }: { enquiry: EnquiryRow }) {
  const [pending, startTransition] = React.useTransition()
  const status = CONTACT_STATUS_META[e.status]

  function set(next: "responded" | "closed") {
    startTransition(async () => {
      const result = await updateEnquiryStatus({
        enquiry_id: e.id,
        status: next,
      })
      if ("error" in result) toast.error(result.error)
      else
        toast.success(next === "closed" ? "Enquiry closed" : "Marked responded")
    })
  }

  return (
    <TableRow className="align-top">
      <TableCell className="py-3">
        <span className="grid min-w-0">
          <span className="truncate font-semibold">{e.name}</span>
          {e.phone ? (
            <a
              href={`tel:${e.phone}`}
              className="font-mono text-xs text-muted-foreground hover:text-primary"
            >
              {formatPhone(e.phone)}
            </a>
          ) : null}
          {e.email ? (
            <a
              href={`mailto:${e.email}`}
              className="truncate text-xs text-muted-foreground hover:text-primary"
            >
              {e.email}
            </a>
          ) : null}
          <span
            className="text-xs text-muted-foreground"
            title={formatDateTime(e.createdAt)}
          >
            {timeAgo(e.createdAt)}
          </span>
        </span>
      </TableCell>
      <TableCell className="max-w-[28rem] py-3">
        <details className="group">
          <summary className="cursor-pointer list-none">
            <span className="block font-medium">{e.subject}</span>
            <span className="line-clamp-2 text-sm whitespace-normal text-muted-foreground group-open:hidden">
              {e.message}
            </span>
          </summary>
          <p className="mt-1 text-sm whitespace-pre-wrap">{e.message}</p>
        </details>
      </TableCell>
      <TableCell className="py-3">
        <TonePill size="sm" tone={status.tone}>
          {status.label}
        </TonePill>
      </TableCell>
      <TableCell className="py-3 text-right">
        {e.status === "closed" ? (
          <span className="text-xs text-muted-foreground">Closed</span>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            {e.status === "open" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => set("responded")}
              >
                <IconMessageCheck data-icon="inline-start" aria-hidden />
                Responded
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => set("closed")}
            >
              <IconCheck data-icon="inline-start" aria-hidden />
              Close
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  )
}
