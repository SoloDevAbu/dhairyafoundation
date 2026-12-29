import type { Metadata } from "next"
import Link from "next/link"
import { IconChevronRight } from "@tabler/icons-react"

import { DonateFaq } from "@/components/donate/donate-faq"
import { DonateSidebar } from "@/components/donate/donate-sidebar"
import { DonationForm } from "@/components/donate/donation-form"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { DONATE_FAQS, DONATE_INTRO } from "@/lib/donate-content"
import { getDonationPresets } from "@/lib/donation-presets"
import { SITE } from "@/lib/site-content"

const title = "Donate Online — Fund Blood Camps & Emergency Medical Aid"
const description =
  "Donate to Dhairya Foundation by UPI, card or net banking. Fund blood donation camps, emergency donor matching and surgery bills for families in need. 80G tax receipt available."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/donate" },
  openGraph: {
    type: "website",
    url: "/donate",
    siteName: SITE.legalName,
    title: `${title} | ${SITE.legalName}`,
    description,
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | ${SITE.legalName}`,
    description,
  },
}

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${SITE.url}/donate#webpage`,
      url: `${SITE.url}/donate`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
      potentialAction: {
        "@type": "DonateAction",
        target: `${SITE.url}/donate`,
        recipient: { "@id": `${SITE.url}/#organization` },
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: DONATE_FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "Donate",
          item: `${SITE.url}/donate`,
        },
      ],
    },
  ],
}

export default async function DonatePage() {
  const presets = await getDonationPresets()

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />
      <main>
        <div className="bg-blush">
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
            <nav aria-label="Breadcrumb">
              <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <li>
                  <Link href="/" className="hover:text-primary">
                    Home
                  </Link>
                </li>
                <li aria-hidden>
                  <IconChevronRight className="size-3.5" />
                </li>
                <li aria-current="page" className="font-medium text-primary">
                  Donate
                </li>
              </ol>
            </nav>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              {DONATE_INTRO.title}
            </h1>
            <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">
              {DONATE_INTRO.description}
            </p>

            <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
              <DonationForm presets={presets} />
              <DonateSidebar />
            </div>
          </div>
        </div>
        <DonateFaq />
      </main>
      <Footer />
    </>
  )
}
