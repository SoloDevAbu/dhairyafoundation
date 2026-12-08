"use client"

import * as React from "react"
import Link from "next/link"
import { IconExternalLink, IconPlus } from "@tabler/icons-react"
import { toast } from "sonner"

import type { CampData } from "@workspace/shared/schemas"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components/tabs"

import type { AdminCamp } from "@/lib/admin-camps-content"

import { formatValue } from "../format"
import { SectionHeader } from "../section-header"
import { CampFormSheet } from "./camp-form-sheet"
import { CampsTable } from "./camps-table"

type View = "upcoming" | "drafts" | "past"

const byDate = (a: AdminCamp, b: AdminCamp) =>
  `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)

export function CampsWorkspace({
  initialCamps,
  today,
}: {
  initialCamps: AdminCamp[]
  /** ISO date (from the server) that splits upcoming from past camps. */
  today: string
}) {
  // TODO(data): replace local state with Supabase inserts / updates and
  // revalidate the public /camps page after each change.
  const [camps, setCamps] = React.useState(initialCamps)
  const [view, setView] = React.useState<View>("upcoming")
  const [sheet, setSheet] = React.useState<{ id?: string } | null>(null)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)
  const nextId = React.useRef(
    Math.max(...initialCamps.map((c) => Number(c.id.slice(4)) || 0), 100) + 1
  )

  const upcoming = camps.filter((c) => c.date >= today)
  const counts = {
    upcoming: upcoming.filter((c) => c.published).length,
    drafts: camps.filter((c) => !c.published).length,
    past: camps.filter((c) => c.date < today).length,
  }
  const visible = (
    view === "upcoming"
      ? upcoming.filter((c) => c.published)
      : view === "drafts"
        ? camps.filter((c) => !c.published)
        : camps.filter((c) => c.date < today)
  ).sort(byDate) // filter() already returned a copy

  const stats = [
    { label: "Live on Website", value: counts.upcoming },
    { label: "Drafts", value: counts.drafts },
    {
      label: "Donor Slots Booked (Upcoming)",
      value: upcoming.reduce((n, c) => n + c.slotsReserved, 0),
    },
  ]

  const editing = sheet?.id ? camps.find((c) => c.id === sheet.id) : undefined
  const deleting = camps.find((c) => c.id === deleteId)

  const save = (data: CampData) => {
    setCamps((prev) => {
      // Only one featured drive is shown on the Camps page.
      const base = data.featured
        ? prev.map((c) => ({ ...c, featured: false }))
        : prev
      if (editing) {
        return base.map((c) => (c.id === editing.id ? { ...c, ...data } : c))
      }
      return [
        ...base,
        { ...data, id: `CMP-${nextId.current++}`, slotsReserved: 0 },
      ]
    })
    toast.success(editing ? "Camp updated" : "Camp added", {
      description: data.published
        ? `${data.name} is shown on the website.`
        : `${data.name} is saved as a draft.`,
    })
    setSheet(null)
    if (!editing) setView(data.published ? "upcoming" : "drafts")
  }

  const togglePublished = (id: string, published: boolean) => {
    const camp = camps.find((c) => c.id === id)
    setCamps((prev) => prev.map((c) => (c.id === id ? { ...c, published } : c)))
    if (camp) {
      toast.success(
        published ? "Published on website" : "Hidden from website",
        { description: camp.name }
      )
    }
  }

  const confirmDelete = () => {
    if (!deleting) return
    setCamps((prev) => prev.filter((c) => c.id !== deleting.id))
    toast.success("Camp deleted", { description: deleting.name })
    setDeleteId(null)
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Camps & Events"
        description="Create blood donation camps and events. Published ones appear on the website's Camps page."
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="lg">
              <Link href="/camps" target="_blank" rel="noopener">
                <IconExternalLink data-icon="inline-start" aria-hidden />
                View on Website
              </Link>
            </Button>
            <Button size="lg" onClick={() => setSheet({})}>
              <IconPlus data-icon="inline-start" aria-hidden />
              Add Camp / Event
            </Button>
          </div>
        }
      />

      <section aria-label="Camp summary" className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader>
              <CardDescription className="text-xs font-semibold text-foreground/80">
                {s.label}
              </CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {formatValue(s.value, "count")}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </section>

      <Card className="gap-0 pb-0">
        <CardHeader className="border-b">
          <CardTitle className="font-semibold">
            <h2>All Camps &amp; Events</h2>
          </CardTitle>
          <CardAction>
            <Tabs value={view} onValueChange={(v) => setView(v as View)}>
              <TabsList>
                <TabsTrigger value="upcoming">
                  Live ({counts.upcoming})
                </TabsTrigger>
                <TabsTrigger value="drafts">
                  Drafts ({counts.drafts})
                </TabsTrigger>
                <TabsTrigger value="past">Past ({counts.past})</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardAction>
        </CardHeader>
        <div className="overflow-x-auto">
          <CampsTable
            camps={visible}
            onEdit={(id) => setSheet({ id })}
            onDelete={setDeleteId}
            onTogglePublished={togglePublished}
          />
        </div>
      </Card>

      {sheet ? (
        <CampFormSheet
          key={sheet.id ?? "new"}
          open
          onOpenChange={(open) => !open && setSheet(null)}
          initial={editing}
          onSave={save}
        />
      ) : null}

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this camp?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.name} will be removed from the website
              {deleting && deleting.slotsReserved > 0
                ? `, and its ${deleting.slotsReserved} booked donors will need to be told`
                : ""}
              . To keep it but hide it, switch off “On Website” instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete}>
              Delete Camp
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
