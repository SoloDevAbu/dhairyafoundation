"use client"

import * as React from "react"

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"

import type { AidCase } from "@/lib/admin-aid-case-content"

import { CaseChecklist } from "./case-checklist"
import { CaseCommittee } from "./case-committee"
import { CaseDetailsForm } from "./case-details-form"
import { CaseDocuments } from "./case-documents"
import { CasePayment } from "./case-payment"
import { CaseSummaryCard } from "./case-summary-card"
import { CaseTimeline } from "./case-timeline"

const TRIGGER =
  "h-9 flex-none rounded-lg border-border bg-card px-3.5 text-[0.8125rem] font-semibold text-foreground ring-1 ring-border hover:bg-secondary data-[state=active]:bg-primary! data-[state=active]:text-primary-foreground! data-[state=active]:ring-primary after:hidden"

export function CaseTabs({ aidCase }: { aidCase: AidCase }) {
  // TODO(data): persist checklist ticks with the verifier's name and time.
  const [checklist, setChecklist] = React.useState(aidCase.checklist)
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
    <Tabs defaultValue="overview" className="gap-5">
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
            <CaseDetailsForm aidCase={aidCase} />
            <CaseSummaryCard aidCase={aidCase} />
          </div>
        </div>
      </TabsContent>
      <TabsContent value="documents">
        <CaseDocuments documents={aidCase.documents} />
      </TabsContent>
      <TabsContent value="checklist">
        <CaseChecklist
          items={checklist}
          onToggle={(i, value) =>
            setChecklist((prev) =>
              prev.map((c, j) => (j === i ? { ...c, done: value } : c))
            )
          }
        />
      </TabsContent>
      <TabsContent value="committee">
        <CaseCommittee
          aidCase={aidCase}
          checklistComplete={done === checklist.length}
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
