import { cn } from "@workspace/ui/lib/utils"

type SectionHeaderProps = {
  title: string
  description?: string
  /** "page" renders the h1; "section" renders an h2. */
  as?: "page" | "section"
  /** Right-hand slot: a badge, button or link. */
  action?: React.ReactNode
  id?: string
  className?: string
}

export function SectionHeader({
  title,
  description,
  as = "section",
  action,
  id,
  className,
}: SectionHeaderProps) {
  const Heading = as === "page" ? "h1" : "h2"

  return (
    <div
      className={cn(
        "flex flex-wrap items-end justify-between gap-x-4 gap-y-2",
        className
      )}
    >
      <div className="grid gap-1">
        <Heading
          id={id}
          className={cn(
            "font-bold tracking-tight",
            as === "page" ? "text-2xl sm:text-3xl" : "text-xl"
          )}
        >
          {title}
        </Heading>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  )
}
