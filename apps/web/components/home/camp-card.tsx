import Link from "next/link"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { CAMP_REGISTER_HREF } from "@/lib/camps-content"
import { campDateLabel, campStart, type Camp } from "@/lib/camps"

export function CampCard({ camp }: { camp: Camp }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <CardDescription className="text-xs font-semibold text-primary">
          <time dateTime={campStart(camp)}>{campDateLabel(camp)}</time>
        </CardDescription>
        <CardTitle className="text-lg font-semibold">
          <h3>{camp.name}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="text-muted-foreground">
        <address className="not-italic">
          {camp.venue}, {camp.city}
        </address>
        <p className="mt-0.5">Partner: {camp.partner}</p>
      </CardContent>
      <CardFooter className="mt-auto border-t-0 bg-transparent pt-0">
        <Button asChild size="lg" className="h-10 w-full">
          <Link href={CAMP_REGISTER_HREF}>
            Register for Camp
            <span className="sr-only">: {camp.name}</span>
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}
