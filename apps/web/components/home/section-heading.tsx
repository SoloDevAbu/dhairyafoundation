import Link from "next/link"
import { IconArrowRight } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

type SectionHeadingProps = {
  id?: string
  /** Small red label above the title, e.g. "About Us". */
  eyebrow?: string
  title: string
  description?: string
  action?: { label: string; href: string }
  align?: "left" | "center"
  className?: string
}

export function SectionEyebrow({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        "text-xs font-semibold tracking-wider text-primary uppercase",
        className
      )}
    >
      <span aria-hidden>« </span>
      {children}
      <span aria-hidden> »</span>
    </p>
  )
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  action,
  align = "left",
  className,
}: SectionHeadingProps) {
  const centered = align === "center"

  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        centered
          ? "items-center text-center"
          : "sm:flex-row sm:items-end sm:justify-between sm:gap-8",
        className
      )}
    >
      <div className={cn("max-w-2xl", centered && "mx-auto")}>
        {eyebrow ? (
          <SectionEyebrow className="mb-2">{eyebrow}</SectionEyebrow>
        ) : null}
        <h2
          id={id}
          className="text-2xl font-bold tracking-tight text-balance sm:text-3xl"
        >
          {title}
        </h2>
        {description ? (
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            {description}
          </p>
        ) : null}
      </div>
      {action ? (
        <Link
          href={action.href}
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          {action.label}
          <IconArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  )
}
