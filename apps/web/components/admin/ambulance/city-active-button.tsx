"use client"

import { Button } from "@workspace/ui/components/button"

import { saveServiceCity } from "@/lib/admin/coverage-actions"
import type { ServiceCityRow } from "@/lib/admin/coverage-meta"
import { createIdempotencyKey } from "@/lib/api/idempotency"

import { ReasonDialog } from "../reason-dialog"

/** Activate or deactivate a city, showing what deactivating affects first. */
export function CityActiveButton({ city }: { city: ServiceCityRow }) {
  return (
    <ReasonDialog
      trigger={
        <Button variant={city.active ? "destructive" : "outline"} size="sm">
          {city.active ? "Deactivate" : "Activate"}
        </Button>
      }
      title={`${city.active ? "Deactivate" : "Activate"} ${city.label}?`}
      description={
        city.active
          ? `New pickups here will be refused. ${city.approvedDrivers} approved drivers stop getting requests from this city, and ${city.openRequests} requests are open now. The ${city.upcomingBookings} upcoming bookings stay valid.`
          : "New pickups in this city will reach its approved drivers."
      }
      confirmLabel={city.active ? "Deactivate" : "Activate"}
      destructive={city.active}
      reason="none"
      successMessage={`${city.label} ${city.active ? "deactivated" : "activated"}`}
      onConfirm={() =>
        saveServiceCity({
          city_id: city.id,
          is_active: !city.active,
          idempotency_key: createIdempotencyKey(),
        })
      }
    />
  )
}
