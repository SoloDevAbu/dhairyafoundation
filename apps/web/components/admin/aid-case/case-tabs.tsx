"use client"

import * as React from "react"
import { toast } from "sonner"

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"

import { setAidChecklistItem } from "@/lib/admin/aid-actions"
import type { AidCase, ChecklistItem } from "@/lib/admin/aid-meta"

import { CaseChecklist } from "./case-checklist"
import { CaseCommittee } from "./case-committee"
import { CaseDetails } from "./case-details"
import { CaseDocuments } from "./case-documents"
import { CasePayment } from "./case-payment"
import { CaseSummaryCard } from "./case-summary-card"
import { CaseTimeline } from "./case-timeline"

const TRIGGER =
  "h-9 flex-none rounded-lg border-border bg-card px-3.5 text-[0.8125rem] font-semibold text-foreground ring-1 ring-border hover:bg-secondary data-[state=active]:bg-primary! data-[state=active]:text-primary-foreground! data-[state=active]:ring-primary after:hidden"

export const CASE_TABS = [
  "overview",
  "documents",
  "checklist",
  "committee",
  "payment",
  "timeline",
] as const

export type CaseTab = (typeof CASE_TABS)[number]

export function CaseTabs({
  aidCase,
  initialTab = "overview",
}: {
  aidCase: AidCase
  /** Tab to open first, e.g. from `?tab=checklist` in a queue link. */
  initialTab?: CaseTab
}) {
  // Optimistic ticks; the server copy replaces them after each refresh.
  const [checklist, setChecklist] = React.useOptimistic(
    aidCase.checklist,
    (items: ChecklistItem[], change: { key: string; done: boolean }) =>
      items.map((c) => (c.key === change.key ? { ...c, done: change.done } : c))
  )
  const [pending, start] = React.useTransition()

  const toggle = (item: ChecklistItem, value: boolean) =>
    start(async () => {
      setChecklist({ key: item.key, done: value })
      const result = await setAidChecklistItem({
        id: aidCase.id,
        reference: aidCase.reference,
        key: item.key,
        done: value,
      })
      if ("error" in result) toast.error(result.error)
    })

  const done = checklist.filter((c) => c.done).length

  const tabs = [
    { value: "overview", label: "Overview" },
    { value: "documents", label: `Documents (${aidCase.documents.length})` },
    {
      value: "checklist",
      label: `Verification Checklist (${done}/${checklist.length})`,
    },
    { value: "committee", label: "Committee Decision" },
    { value: "payment", label: "Payment" },
    { value: "timeline", label: "Timeline" },
  ]

  return (
    <Tabs defaultValue={initialTab} className="gap-5">
      <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <TabsList variant="line" className="h-auto gap-2 p-0">
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value} className={TRIGGER}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent value="overview">
        <div className="@container">
          <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
            <CaseDetails aidCase={aidCase} />
            <CaseSummaryCard aidCase={aidCase} />
          </div>
        </div>
      </TabsContent>
      <TabsContent value="documents">
        <CaseDocuments
          caseId={aidCase.id}
          reference={aidCase.reference}
          documents={aidCase.documents}
          open={aidCase.status === "under_verification"}
        />
      </TabsContent>
      <TabsContent value="checklist">
        <CaseChecklist
          items={checklist}
          locked={aidCase.status !== "under_verification"}
          pending={pending}
          onToggle={toggle}
        />
      </TabsContent>
      <TabsContent value="committee">
        <CaseCommittee
          aidCase={aidCase}
          readyForCommittee={
            aidCase.status === "under_verification" &&
            done === checklist.length &&
            aidCase.documents.every(
              (d) => d.status === "verified" || d.status === "superseded"
            )
          }
        />
      </TabsContent>
      <TabsContent value="payment">
        <CasePayment aidCase={aidCase} />
      </TabsContent>
      <TabsContent value="timeline">
        <CaseTimeline events={aidCase.timeline} />
      </TabsContent>
    </Tabs>
  )
}
