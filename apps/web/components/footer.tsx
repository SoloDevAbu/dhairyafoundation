// Based on "Footer 02" from shadcnui-blocks (https://www.shadcnui-blocks.com, MIT),
// installed from https://www.shadcnui-blocks.com/r/footer-02.json and adapted for Dhairya Foundation.
import Link from "next/link"
import { IconDropletFilled } from "@tabler/icons-react"

import { NGO_REGISTRATION } from "@workspace/shared/constants"
import { Separator } from "@workspace/ui/components/separator"

import { SITE, SOCIAL_LINKS } from "@/lib/site-content"

const footerSections = [
  {
    title: "Get Help",
    links: [
      { title: "Request Blood", href: "/request-blood" },
      { title: "Medical Aid", href: "/medical-help" },
      {
        title: "Emergency Helpline",
        href: SITE.helplineHref,
      },
    ],
  },
  {
    title: "Donate",
    links: [
      { title: "Become a Donor", href: "/become-donor" },
      { title: "Donor Eligibility", href: "/donor-eligibility" },
      { title: "Camps & Events", href: "/camps" },
    ],
  },
  {
    title: "Organisation",
    links: [
      { title: "About Us", href: "/about" },
      { title: "Donate Funds", href: "/donate" },
      { title: "Become a Volunteer", href: "/become-volunteer" },
      { title: "CSR Partnership", href: "/csr" },
      { title: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { title: "Privacy Policy", href: "/privacy-policy" },
      { title: "Terms of Use", href: "/terms-of-use" },
      { title: "Donor Consent", href: "/terms-of-use#blood-donors" },
    ],
  },
]

export function Footer() {
  return (
    <footer className="border-t bg-background">
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 px-4 py-12 sm:grid-cols-3 sm:px-6 md:grid-cols-4 lg:grid-cols-6">
          <div className="col-span-full lg:col-span-2">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
                <IconDropletFilled className="size-5" aria-hidden />
              </span>
              <span className="text-lg font-semibold tracking-tight">
                {SITE.name}
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-sm text-muted-foreground">
              An NBTC-aligned voluntary blood donor network connecting verified
              donors, patients and partner blood banks across 28 Indian cities.
            </p>
            <p className="mt-4 text-sm">
              24/7 helpline:{" "}
              <a
                href={SITE.helplineHref}
                className="font-mono font-medium text-primary hover:underline"
              >
                {SITE.helpline}
              </a>
            </p>
            <address className="mt-4 grid max-w-sm gap-2 text-sm text-muted-foreground not-italic">
              <a
                href={`mailto:${SITE.email}`}
                className="[overflow-wrap:anywhere] hover:text-foreground"
              >
                {SITE.email}
              </a>
              <a
                href={SITE.addressHref}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground"
              >
                {SITE.address}
              </a>
            </address>
          </div>

          {footerSections.map(({ title, links }) => (
            <nav key={title} aria-label={title}>
              <h2 className="text-sm font-semibold">{title}</h2>
              <ul className="mt-5 space-y-3">
                {links.map(({ title, href }) => (
                  <li key={title}>
                    <Link
                      className="text-sm text-muted-foreground hover:text-foreground"
                      href={href}
                    >
                      {title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <Separator />
        <div className="flex flex-col-reverse items-center justify-between gap-x-2 gap-y-5 px-4 py-8 sm:flex-row sm:px-6">
          <div className="space-y-1 text-center text-sm text-muted-foreground sm:text-left">
            <p>
              &copy; {new Date().getFullYear()}{" "}
              <Link href="/">{SITE.legalName}</Link>. All rights reserved.
            </p>
            <p>Reg. No. {NGO_REGISTRATION.number}</p>
            <p lang="mr">नोंदणी क्र. {NGO_REGISTRATION.numberMarathi}</p>
          </div>

          <ul
            aria-label="Follow us"
            className="flex items-center gap-2 text-muted-foreground"
          >
            {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
              <li key={label}>
                <a
                  href={href}
                  aria-label={`Dhairya Foundation on ${label}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="grid size-10 place-items-center rounded-full border transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
                >
                  <Icon className="size-5" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  )
}
