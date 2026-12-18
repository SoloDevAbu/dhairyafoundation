import { IconDropletFilled } from "@tabler/icons-react"

import { SITE } from "@/lib/site-content"

function formatLong(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

/**
 * On-screen preview of the volunteer certificate. The emailed PDF will be
 * generated on the server from the same fields once the backend exists.
 */
export function VolunteerCertificate({
  name,
  certificateNo,
  issuedOn,
}: {
  name: string
  certificateNo: string
  issuedOn: string
}) {
  return (
    <div className="rounded-lg bg-[#fffaf5] p-2 text-[#2a1a1a] shadow-sm ring-1 ring-foreground/10">
      <div className="grid justify-items-center gap-3 rounded-md border-2 border-double border-primary/60 px-6 py-8 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-primary text-primary-foreground">
          <IconDropletFilled className="size-6" aria-hidden />
        </span>
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
          {SITE.legalName}
        </p>
        <h3 className="font-serif text-2xl font-bold sm:text-3xl">
          Certificate of Volunteering
        </h3>
        <p className="text-sm text-[#6b5555]">This is to certify that</p>
        <p className="border-b border-primary/40 px-6 pb-1 font-serif text-2xl font-semibold">
          {name}
        </p>
        <p className="max-w-sm text-sm text-[#6b5555]">
          is a registered volunteer of {SITE.name} and has offered their time to
          support blood donation, emergency care and community health work.
        </p>
        <div className="mt-3 flex w-full flex-wrap justify-between gap-3 text-left text-xs text-[#6b5555]">
          <span>
            Certificate No.
            <br />
            <span className="font-mono font-semibold text-[#2a1a1a]">
              {certificateNo}
            </span>
          </span>
          <span className="text-right">
            Issued on
            <br />
            <span className="font-semibold text-[#2a1a1a]">
              {formatLong(issuedOn)}
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}
