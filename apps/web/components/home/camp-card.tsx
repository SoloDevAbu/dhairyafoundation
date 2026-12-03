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

import type { Camp } from "@/lib/site-content"

export function CampCard({
  camp,
  registerHref = "#camps",
}: {
  camp: Camp
  registerHref?: string
}) {
  return (
    <Card className="h-full">
      <CardHeader>
        <CardDescription className="text-xs font-semibold text-primary">
          <time dateTime={camp.startDate}>{camp.dateLabel}</time>
        </CardDescription>
        <CardTitle className="text-lg font-semibold">
          <h3>{camp.name}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="text-muted-foreground">
        <address className="not-italic">
          {camp.address}, {camp.city}
        </address>
        <p className="mt-0.5">Partner: {camp.partner}</p>
      </CardContent>
      <CardFooter className="mt-auto border-t-0 bg-transparent pt-0">
        <Button asChild size="lg" className="h-10 w-full">
          <Link href={registerHref}>
            Register for Camp
            <span className="sr-only">: {camp.name}</span>
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}
