"use client"

import * as React from "react"
import Image from "next/image"
import {
  IconFileTypePdf,
  IconPhotoPlus,
  IconUpload,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Field, FieldLabel } from "@workspace/ui/components/field"
import { Switch } from "@workspace/ui/components/switch"

import {
  type CompletedCsrEvent,
  formatCsrDate,
  fyLabel,
} from "@/lib/csr-content"

import { TonePill } from "../tone-pill"

function PickFiles({
  label,
  icon: Icon,
  accept,
  multiple,
  onPick,
}: {
  label: string
  icon: typeof IconUpload
  accept: string
  multiple?: boolean
  onPick: (files: File[]) => void
}) {
  const ref = React.useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          if (files.length) onPick(files)
        }}
      />
      <Button size="sm" variant="outline" onClick={() => ref.current?.click()}>
        <Icon aria-hidden /> {label}
      </Button>
    </>
  )
}

/**
 * Completed CSR events: add photos and the impact report, then publish to the
 * Impact section of /csr. An event needs at least one photo and an impact
 * report before it can go live. Mock: local state and object URLs only.
 */
export function CompletedEventsWorkspace({
  initial,
}: {
  initial: CompletedCsrEvent[]
}) {
  const [events, setEvents] = React.useState(initial)
  const urls = React.useRef<string[]>([])

  React.useEffect(() => {
    const created = urls.current
    return () => created.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const patch = (id: string, fn: (e: CompletedCsrEvent) => CompletedCsrEvent) =>
    setEvents((list) => list.map((e) => (e.id === id ? fn(e) : e)))

  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {events.map((e) => {
        const ready = e.photos.length > 0 && !!e.impactReport
        return (
          <li key={e.id}>
            <Card className="h-full">
              <CardContent className="grid gap-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="grid gap-0.5">
                    <h2 className="font-semibold">{e.title}</h2>
                    <p className="text-xs text-muted-foreground">
                      {formatCsrDate(e.date)} · {e.location}, {e.city} ·{" "}
                      {e.partner}
                    </p>
                  </div>
                  <TonePill tone={e.published ? "success" : "neutral"}>
                    {e.published ? "On website" : "Draft"}
                  </TonePill>
                </div>

                <p className="text-sm text-muted-foreground">{e.summary}</p>

                <dl className="flex flex-wrap gap-2">
                  {e.impact.map((m) => (
                    <div
                      key={m.label}
                      className="flex flex-col-reverse rounded-lg bg-secondary/60 px-3 py-1.5 text-sm"
                    >
                      <dt className="text-xs text-muted-foreground">
                        {m.label}
                      </dt>
                      <dd className="font-mono font-semibold">{m.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="grid gap-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Photos ({e.photos.length})
                  </p>
                  {e.photos.length > 0 ? (
                    <ul className="flex flex-wrap gap-2">
                      {e.photos.map((p, i) => (
                        <li
                          key={`${p.src}-${i}`}
                          className="group relative size-20 overflow-hidden rounded-lg ring-1 ring-border"
                        >
                          <Image
                            src={p.src}
                            alt={p.alt}
                            fill
                            sizes="80px"
                            className="object-cover"
                            unoptimized={p.src.startsWith("blob:")}
                          />
                          <Button
                            size="icon-xs"
                            variant="secondary"
                            className="absolute top-1 right-1"
                            aria-label={`Remove photo ${i + 1}`}
                            onClick={() =>
                              patch(e.id, (x) => {
                                const photos = x.photos.filter(
                                  (_, j) => j !== i
                                )
                                return {
                                  ...x,
                                  photos,
                                  published: photos.length > 0 && x.published,
                                }
                              })
                            }
                          >
                            <IconX aria-hidden />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No photos yet.
                    </p>
                  )}
                </div>

                <p className="flex items-center gap-2 text-sm">
                  <IconFileTypePdf
                    className="size-5 shrink-0 text-primary"
                    aria-hidden
                  />
                  {e.impactReport ?? (
                    <span className="text-muted-foreground">
                      No impact report uploaded
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Included in the {fyLabel(e.financialYear)} annual report.
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <div className="flex flex-wrap gap-2">
                    <PickFiles
                      label="Add photos"
                      icon={IconPhotoPlus}
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onPick={(files) => {
                        const photos = files.map((f) => {
                          const src = URL.createObjectURL(f)
                          urls.current.push(src)
                          return { src, alt: `${e.title}, ${e.city}` }
                        })
                        patch(e.id, (x) => ({
                          ...x,
                          photos: [...x.photos, ...photos],
                        }))
                        toast.success(
                          `${files.length} photo${files.length > 1 ? "s" : ""} added`
                        )
                      }}
                    />
                    <PickFiles
                      label={
                        e.impactReport
                          ? "Replace report"
                          : "Upload impact report"
                      }
                      icon={IconUpload}
                      accept="application/pdf"
                      onPick={([f]) => {
                        if (!f) return
                        patch(e.id, (x) => ({ ...x, impactReport: f.name }))
                        toast.success(`${f.name} attached`)
                      }}
                    />
                  </div>
                  <Field orientation="horizontal" className="w-auto">
                    <Switch
                      id={`pub-${e.id}`}
                      checked={e.published}
                      disabled={!ready && !e.published}
                      onCheckedChange={(published) => {
                        patch(e.id, (x) => ({ ...x, published }))
                        toast.success(
                          published
                            ? `${e.title} published to /csr`
                            : `${e.title} removed from the website`
                        )
                      }}
                    />
                    <FieldLabel htmlFor={`pub-${e.id}`}>Publish</FieldLabel>
                  </Field>
                </div>
                {!ready && !e.published ? (
                  <p className="text-xs text-warning">
                    Add at least one photo and the impact report to publish.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </li>
        )
      })}
    </ul>
  )
}
