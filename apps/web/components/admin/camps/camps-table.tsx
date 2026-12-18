import {
  IconDots,
  IconPencil,
  IconStarFilled,
  IconTrash,
} from "@tabler/icons-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { Progress } from "@workspace/ui/components/progress"
import { Switch } from "@workspace/ui/components/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { campDateLabel, type AdminCamp } from "@/lib/admin-camps-content"

import { TONE_SOFT } from "../tone"

export function CampsTable({
  camps,
  onEdit,
  onDelete,
  onTogglePublished,
}: {
  camps: AdminCamp[]
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onTogglePublished: (id: string, published: boolean) => void
}) {
  return (
    <Table className="min-w-[56rem] [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
      <TableHeader className="bg-secondary/70">
        <TableRow className="hover:bg-transparent">
          <TableHead className="font-semibold">Camp / Event</TableHead>
          <TableHead className="font-semibold">Date &amp; Time</TableHead>
          <TableHead className="font-semibold">Venue</TableHead>
          <TableHead className="font-semibold">Partner</TableHead>
          <TableHead className="font-semibold">Slots</TableHead>
          <TableHead className="font-semibold">On Website</TableHead>
          <TableHead className="w-12">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {camps.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={7}
              className="py-10 text-center text-muted-foreground"
            >
              No camps here yet. Use “Add Camp / Event” to create one.
            </TableCell>
          </TableRow>
        ) : (
          camps.map((c) => {
            const pct = Math.round((c.slotsReserved / c.slotsTotal) * 100)
            return (
              <TableRow key={c.id}>
                <TableCell className="py-3">
                  <div className="grid gap-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {c.featured ? (
                        <IconStarFilled
                          className="size-3.5 shrink-0 text-warning"
                          aria-label="Featured"
                        />
                      ) : null}
                      {c.name}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="font-mono text-xs text-muted-foreground">
                        {c.id}
                      </span>
                      <Badge
                        variant="secondary"
                        className="h-4.5 px-1.5 text-[0.625rem] capitalize"
                      >
                        {c.kind}
                      </Badge>
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap">
                  {campDateLabel(c)}
                </TableCell>
                <TableCell>
                  <div className="grid gap-0.5">
                    <span>{c.venue}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.city}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-sm">{c.partner}</TableCell>
                <TableCell>
                  <div className="grid w-28 gap-1">
                    <span className="font-mono text-xs tabular-nums">
                      {c.slotsReserved}/{c.slotsTotal} booked
                    </span>
                    <Progress value={pct} aria-label={`${pct}% booked`} />
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={c.published}
                      onCheckedChange={(v) => onTogglePublished(c.id, v)}
                      aria-label={`Show ${c.name} on website`}
                    />
                    <Badge
                      className={
                        c.published ? TONE_SOFT.success : TONE_SOFT.neutral
                      }
                    >
                      {c.published ? "Published" : "Draft"}
                    </Badge>
                  </div>
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Actions for ${c.name}`}
                      >
                        <IconDots />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onEdit(c.id)}>
                        <IconPencil aria-hidden />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => onDelete(c.id)}
                      >
                        <IconTrash aria-hidden />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
