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

import {
  deleteCamp,
  saveCamp,
  setCampPublished,
} from "@/lib/admin/camps-actions"
import { campStart, type Camp } from "@/lib/camps"

import { formatValue } from "../format"
import { SectionHeader } from "../section-header"
import { CampFormSheet } from "./camp-form-sheet"
import { CampsTable } from "./camps-table"

type View = "upcoming" | "drafts" | "past"

const byDate = (a: Camp, b: Camp) => campStart(a).localeCompare(campStart(b))

export function CampsWorkspace({
  camps,
  today,
}: {
  camps: Camp[]
  /** India date (from the server) that splits upcoming from past camps. */
  today: string
}) {
  const [view, setView] = React.useState<View>("upcoming")
  const [sheet, setSheet] = React.useState<{ id?: string } | null>(null)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()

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
  // Finished camps read best with the latest on top.
  if (view === "past") visible.reverse()

  const stats = [
    { label: "Live on Website", value: counts.upcoming },
    { label: "Drafts", value: counts.drafts },
    {
      label: "Donor Slots (Live Camps)",
      value: upcoming
        .filter((c) => c.published)
        .reduce((n, c) => n + c.slotsTotal, 0),
    },
  ]

  const editing = sheet?.id ? camps.find((c) => c.id === sheet.id) : undefined
  const deleting = camps.find((c) => c.id === deleteId)

  const save = (data: CampData) =>
    start(async () => {
      const result = await saveCamp(data, sheet?.id)
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      toast.success(editing ? "Camp updated" : "Camp added", {
        description: !data.published
          ? `${data.name} is saved as a draft.`
          : data.date >= today
            ? `${data.name} is shown on the website.`
            : `${data.name} is in the past, so the website does not show it.`,
      })
      setSheet(null)
      if (!editing)
        setView(
          !data.published ? "drafts" : data.date >= today ? "upcoming" : "past"
        )
    })

  const togglePublished = (id: string, published: boolean) =>
    start(async () => {
      const result = await setCampPublished(id, published)
      if ("error" in result) toast.error(result.error)
      else
        toast.success(
          published ? "Published on website" : "Hidden from website",
          { description: camps.find((c) => c.id === id)?.name }
        )
    })

  const confirmDelete = () => {
    if (!deleting) return
    start(async () => {
      const result = await deleteCamp(deleting.id)
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      toast.success("Camp deleted", { description: deleting.name })
      setDeleteId(null)
    })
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
            pending={pending}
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
          pending={pending}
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
              {deleting?.name} will be deleted for good and removed from the
              website. To keep it but hide it, switch off “On Website” instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                // Stay open until the server has deleted it.
                event.preventDefault()
                confirmDelete()
              }}
            >
              {pending ? "Deleting…" : "Delete Camp"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
