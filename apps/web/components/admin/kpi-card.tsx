import {
  IconArrowsExchange,
  IconAsterisk,
  IconBuildingBank,
  IconCircleCheck,
  IconClipboardList,
  IconCurrencyRupee,
  IconDeviceMobile,
  IconFilePlus,
  IconFileSearch,
  IconPhone,
  IconShieldCheck,
  IconAmbulance,
  IconUserDollar,
  IconUsers,
  IconWallet,
  type Icon,
} from "@tabler/icons-react"

import { Card, CardContent } from "@workspace/ui/components/card"
import { cn } from "@workspace/ui/lib/utils"

import type { Kpi, KpiIcon } from "@/lib/admin-dashboard-content"

import { TONE_SOFT, TONE_TEXT } from "./tone"

const KPI_ICONS: Record<KpiIcon, Icon> = {
  users: IconUsers,
  clipboard: IconClipboardList,
  asterisk: IconAsterisk,
  phone: IconPhone,
  "circle-check": IconCircleCheck,
  "device-mobile": IconDeviceMobile,
  truck: IconAmbulance,
  shield: IconShieldCheck,
  arrows: IconArrowsExchange,
  currency: IconCurrencyRupee,
  "file-plus": IconFilePlus,
  "file-search": IconFileSearch,
  "user-dollar": IconUserDollar,
  "building-bank": IconBuildingBank,
  wallet: IconWallet,
}

export function KpiCard({
  label,
  value,
  note,
  icon,
  iconTone,
  noteTone,
  valueTone,
  mono,
}: Kpi) {
  const IconComp = icon ? KPI_ICONS[icon] : null

  return (
    <Card className="h-full justify-center sm:[--card-spacing:--spacing(5)]">
      <CardContent className="flex items-center justify-between gap-3">
        <dl className="flex min-w-0 flex-col">
          <dt className="order-1 text-xs font-medium text-muted-foreground">
            {label}
          </dt>
          <dd
            className={cn(
              "order-2 mt-1.5 text-2xl tracking-tight tabular-nums",
              mono
                ? "font-mono font-semibold"
                : "font-[family-name:var(--font-display)] font-bold",
              valueTone && TONE_TEXT[valueTone]
            )}
          >
            {value}
          </dd>
          <dd
            className={cn(
              "order-3 mt-1 text-xs font-medium",
              TONE_TEXT[noteTone]
            )}
          >
            {note}
          </dd>
        </dl>
        {IconComp ? (
          <span
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-xl",
              TONE_SOFT[iconTone ?? noteTone]
            )}
          >
            <IconComp className="size-6" aria-hidden />
          </span>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function KpiGrid({
  items,
  className,
  label,
}: {
  items: Kpi[]
  className?: string
  label: string
}) {
  return (
    <ul
      aria-label={label}
      className={cn(
        "grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3",
        className
      )}
    >
      {items.map((kpi) => (
        <li key={kpi.label}>
          <KpiCard {...kpi} />
        </li>
      ))}
    </ul>
  )
}
