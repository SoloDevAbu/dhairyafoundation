"use client"

import { Bar, BarChart, Cell, Line, LineChart, XAxis, YAxis } from "recharts"

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@workspace/ui/components/chart"
import { cn } from "@workspace/ui/lib/utils"

import type { BarDatum } from "@/lib/admin-dashboard-content"

import { formatValue, type ValueFormat } from "./format"

type ChartProps = {
  data: BarDatum[]
  /** Series name shown in the tooltip. */
  seriesLabel: string
  format?: ValueFormat
  className?: string
}

function tooltipFormatter(seriesLabel: string, format: ValueFormat) {
  // Recharts passes the raw value; render one aligned row.
  // eslint-disable-next-line react/display-name
  return (value: unknown) => (
    <div className="flex w-full items-center justify-between gap-4">
      <span className="text-muted-foreground">{seriesLabel}</span>
      <span className="font-mono font-medium text-foreground tabular-nums">
        {formatValue(Number(value), format)}
      </span>
    </div>
  )
}

/** 7-day style trend line (e.g. donations). */
export function TrendLineChart({
  data,
  seriesLabel,
  format = "count",
  className,
}: ChartProps) {
  const config = {
    value: { label: seriesLabel, color: "var(--chart-1)" },
  } satisfies ChartConfig

  return (
    <ChartContainer
      config={config}
      className={cn(
        "aspect-auto h-48 w-full [&_.recharts-cartesian-axis-tick_text]:font-mono",
        className
      )}
    >
      <LineChart
        data={data}
        margin={{ top: 12, left: 12, right: 12, bottom: 0 }}
      >
        <XAxis
          dataKey="label"
          interval={0}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
        />
        <YAxis
          hide
          domain={[(min: number) => min * 0.8, (max: number) => max * 1.1]}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              hideIndicator
              formatter={tooltipFormatter(seriesLabel, format)}
            />
          }
        />
        <Line
          dataKey="value"
          type="linear"
          stroke="var(--color-value)"
          strokeWidth={2}
          dot={{ r: 3, fill: "var(--color-value)" }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ChartContainer>
  )
}

/** Bar series where the latest period is highlighted in the brand red. */
export function HighlightBarChart({
  data,
  seriesLabel,
  format = "count",
  className,
}: ChartProps) {
  const config = {
    value: { label: seriesLabel, color: "var(--chart-2)" },
    latest: { label: seriesLabel, color: "var(--chart-1)" },
  } satisfies ChartConfig
  const lastIndex = data.length - 1

  return (
    <ChartContainer
      config={config}
      className={cn(
        "aspect-auto h-48 w-full [&_.recharts-cartesian-axis-tick_text]:font-mono",
        className
      )}
    >
      <BarChart data={data} margin={{ top: 8, left: 0, right: 0, bottom: 0 }}>
        <XAxis
          dataKey="label"
          interval={0}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              hideIndicator
              formatter={tooltipFormatter(seriesLabel, format)}
            />
          }
        />
        <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={36}>
          {data.map((d, i) => (
            <Cell
              key={d.label}
              fill={
                i === lastIndex ? "var(--color-latest)" : "var(--color-value)"
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}
