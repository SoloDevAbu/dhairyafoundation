"use client"

import { IconHeartHandshake } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

/** Event the sponsor form listens to, so a card can preselect its project. */
export const SELECT_PROJECT_EVENT = "csr:select-project"

/**
 * "Sponsor this" button on a project card. Without JavaScript it is a plain
 * link to the form; with it, it also preselects the project in the form.
 */
export function SponsorLink({ itemId, title }: { itemId: string; title: string }) {
  return (
    <Button asChild variant="outline" className="w-full">
      <a
        href="#sponsor"
        onClick={() =>
          window.dispatchEvent(
            new CustomEvent(SELECT_PROJECT_EVENT, { detail: itemId })
          )
        }
      >
        <IconHeartHandshake aria-hidden />
        Sponsor this
        <span className="sr-only">: {title}</span>
      </a>
    </Button>
  )
}
