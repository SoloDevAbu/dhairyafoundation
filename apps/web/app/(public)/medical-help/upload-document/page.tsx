import type { Metadata } from "next"
import Link from "next/link"

import { AccountHeader } from "@/components/account/account-header"
import { AidReuploadForm } from "@/components/medical-help/aid-reupload-form"

export const metadata: Metadata = {
  title: "Upload a Medical Aid Document",
  description:
    "Send a new copy of a document for your medical aid application with the code from our team.",
  alternates: { canonical: "/medical-help/upload-document" },
  // Only for applicants our team has contacted; not useful in search.
  robots: { index: false, follow: true },
}

export default function UploadAidDocumentPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-blush">
      <AccountHeader>
        <Link
          href="/medical-help"
          className="text-sm font-semibold whitespace-nowrap text-primary hover:underline"
        >
          Back to Medical Help
        </Link>
      </AccountHeader>

      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:px-6 sm:py-12">
        <AidReuploadForm />
      </main>
    </div>
  )
}
