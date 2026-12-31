import type { Metadata } from "next"

import { getDonationReceiptSchema } from "@workspace/shared"
import { Card, CardContent } from "@workspace/ui/components/card"

import {
  InvalidReceipt,
  ReceiptStatus,
} from "@/components/donate/receipt-status"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"

export const metadata: Metadata = {
  title: "Donation Receipt",
  description: "Your donation receipt from Dhairya Foundation.",
  // Personal page: never index it.
  robots: { index: false, follow: false },
}

export default async function DonationReceiptPage({
  searchParams,
}: PageProps<"/donate/receipt">) {
  const { d, o } = await searchParams
  const link = getDonationReceiptSchema.safeParse({
    donation_id: d,
    razorpay_order_id: o,
  })

  return (
    <>
      <div className="print:hidden">
        <SiteHeader />
      </div>
      <main className="bg-blush print:bg-transparent">
        <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:py-16 print:p-0">
          {link.success ? (
            <ReceiptStatus
              donationId={link.data.donation_id}
              orderId={link.data.razorpay_order_id}
            />
          ) : (
            <Card>
              <CardContent className="py-8">
                <InvalidReceipt />
              </CardContent>
            </Card>
          )}
        </div>
      </main>
      <div className="print:hidden">
        <Footer />
      </div>
    </>
  )
}
