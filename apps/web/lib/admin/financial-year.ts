// India's financial year runs from 1 April to 31 March. A year is named by the
// calendar year it starts in: 2026 is FY 2026-27. Days are yyyy-mm-dd.

export const financialYearOf = (day: string) => {
  const year = Number(day.slice(0, 4))
  return Number(day.slice(5, 7)) >= 4 ? year : year - 1
}

export const financialYearLabel = (start: number) =>
  `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}`
