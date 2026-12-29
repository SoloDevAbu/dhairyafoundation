"use client"

import * as React from "react"
import { toast } from "sonner"

import { geoJsonBoundarySchema } from "@workspace/shared"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"
import { Textarea } from "@workspace/ui/components/textarea"

import { saveServiceCity } from "@/lib/admin/coverage-actions"
import {
  circleBoundary,
  extractBoundary,
  type ServiceCityRow,
  toCode,
} from "@/lib/admin/coverage-meta"
import { createIdempotencyKey } from "@/lib/api/idempotency"

type Area = "keep" | "circle" | "geojson"

const inRange = (text: string, min: number, max: number) => {
  const value = Number(text)
  return text.trim() !== "" && value >= min && value <= max
}

/**
 * Adds a service city, or edits the name and area of an existing one. Staff
 * can give a centre and radius, or paste an exact GeoJSON boundary.
 */
export function CityFormDialog({
  city,
  trigger,
}: {
  /** The city to edit. Omit to add a new one. */
  city?: ServiceCityRow
  trigger: React.ReactNode
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [label, setLabel] = React.useState(city?.label ?? "")
  const [area, setArea] = React.useState<Area>(city ? "keep" : "circle")
  const [lat, setLat] = React.useState("")
  const [lng, setLng] = React.useState("")
  const [radius, setRadius] = React.useState("20")
  const [geojson, setGeojson] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  function boundary() {
    if (area === "circle") {
      if (
        !inRange(lat, 6, 38) ||
        !inRange(lng, 68, 98) ||
        !inRange(radius, 1, 200)
      ) {
        setError(
          "Enter a latitude and longitude inside India and a radius from 1 to 200 km."
        )
        return null
      }
      return circleBoundary(Number(lat), Number(lng), Number(radius))
    }
    const parsed = geoJsonBoundarySchema.safeParse(extractBoundary(geojson))
    if (!parsed.success) {
      setError("Paste a valid GeoJSON Polygon or MultiPolygon.")
      return null
    }
    return parsed.data
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const name = label.trim()
    const code = toCode(name, "-")
    if (name.length < 2 || code.length < 2) {
      setError("Enter the city name in English letters.")
      return
    }
    const shape = area === "keep" ? undefined : boundary()
    if (shape === null) return

    startTransition(async () => {
      const result = await saveServiceCity({
        ...(city ? { city_id: city.id } : { code, is_active: true }),
        label: name,
        boundary_geojson: shape,
        idempotency_key: createIdempotencyKey(),
      })
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success(city ? `${name} updated` : `${name} added`)
      setOpen(false)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        setError(null)
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>
              {city ? `Edit ${city.label}` : "Add service city"}
            </DialogTitle>
            <DialogDescription>
              A pickup inside this area reaches the drivers approved for the
              city. Areas of active cities cannot overlap.
            </DialogDescription>
          </DialogHeader>

          <Field>
            <FieldLabel htmlFor={`${id}-label`}>City name</FieldLabel>
            <Input
              id={`${id}-label`}
              value={label}
              maxLength={100}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Yavatmal"
            />
          </Field>

          <Tabs value={area} onValueChange={(v) => setArea(v as Area)}>
            <TabsList>
              {city ? <TabsTrigger value="keep">Keep area</TabsTrigger> : null}
              <TabsTrigger value="circle">Centre and radius</TabsTrigger>
              <TabsTrigger value="geojson">GeoJSON</TabsTrigger>
            </TabsList>
            <TabsContent value="circle" className="grid gap-3 pt-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor={`${id}-lat`}>Latitude</FieldLabel>
                  <Input
                    id={`${id}-lat`}
                    inputMode="decimal"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="20.3888"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-lng`}>Longitude</FieldLabel>
                  <Input
                    id={`${id}-lng`}
                    inputMode="decimal"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    placeholder="78.1204"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-radius`}>Radius (km)</FieldLabel>
                  <Input
                    id={`${id}-radius`}
                    inputMode="decimal"
                    value={radius}
                    onChange={(e) => setRadius(e.target.value)}
                  />
                </Field>
              </div>
              <FieldDescription>
                In Google Maps, right-click the city centre to copy its latitude
                and longitude.
              </FieldDescription>
            </TabsContent>
            <TabsContent value="geojson" className="pt-3">
              <Field>
                <FieldLabel htmlFor={`${id}-geojson`}>Boundary</FieldLabel>
                <Textarea
                  id={`${id}-geojson`}
                  className="max-h-48 font-mono text-xs"
                  value={geojson}
                  onChange={(e) => setGeojson(e.target.value)}
                  placeholder='{"type":"Polygon","coordinates":[…]}'
                />
              </Field>
            </TabsContent>
          </Tabs>

          {error ? <FieldError>{error}</FieldError> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : city ? "Save changes" : "Add city"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
