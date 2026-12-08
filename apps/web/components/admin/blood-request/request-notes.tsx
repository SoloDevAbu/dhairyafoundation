"use client"

import { useState } from "react"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

import { ADMIN_USER } from "@/lib/admin-dashboard-content"
import type { RequestNote } from "@/lib/admin-blood-requests-content"

import { DashboardCard } from "../dashboard-card"
import { formatTime } from "../format"
import { TONE_FILL } from "../tone"

export function RequestNotes({ initial }: { initial: RequestNote[] }) {
  const [notes, setNotes] = useState(initial)
  const [draft, setDraft] = useState("")

  return (
    <DashboardCard title="Internal Notes & Timeline" className="h-auto">
      <form
        className="flex gap-2 border-b pb-4"
        onSubmit={(e) => {
          e.preventDefault()
          const text = draft.trim()
          if (!text) return
          // TODO(data): insert into blood_request_notes.
          setNotes((n) => [
            {
              id: crypto.randomUUID(),
              author: ADMIN_USER.name,
              text,
              at: new Date().toISOString(),
              tone: "primary",
            },
            ...n,
          ])
          setDraft("")
        }}
      >
        <Input
          aria-label="Coordination note"
          placeholder="Add coordination note…"
          className="h-9"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" size="lg" disabled={!draft.trim()}>
          Add
        </Button>
      </form>

      {notes.length > 0 ? (
        <ol className="mt-4 grid gap-4">
          {notes.map((n) => (
            <li key={n.id} className="flex gap-2.5">
              <span
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  TONE_FILL[n.tone]
                )}
                aria-hidden
              />
              <div className="grid gap-0.5">
                <p className="text-sm">
                  {n.author ? (
                    <span className="font-semibold">{n.author} </span>
                  ) : null}
                  {n.text}
                </p>
                <time
                  dateTime={n.at}
                  className="font-mono text-xs text-muted-foreground"
                >
                  {formatTime(n.at)}
                </time>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">No notes yet.</p>
      )}
    </DashboardCard>
  )
}
