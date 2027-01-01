import { UrlSelectFilter } from "../url-select-filter"

/** City menu for ambulance lists (`?city=`). */
export function CityFilter({
  cities,
}: {
  cities: { id: string; label: string }[]
}) {
  return (
    <UrlSelectFilter
      param="city"
      label="Filter by city"
      allLabel="All cities"
      options={cities}
    />
  )
}
