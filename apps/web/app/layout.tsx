import type { Metadata, Viewport } from "next"
import { Instrument_Sans, Red_Hat_Mono, Red_Hat_Text } from "next/font/google"

import "@workspace/ui/globals.css"
import { ThemeProvider } from "@/components/theme-provider"

// Design system type scale: Display (Red Hat Text), Body (Instrument Sans), Mono (Red Hat Mono)
const fontDisplay = Red_Hat_Text({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
})

const fontSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
})

const fontMono = Red_Hat_Mono({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-mono",
})

export const metadata: Metadata = {
  metadataBase: new URL("https://dhairyafoundation.org"),
  title: {
    default: "Dhairya Foundation",
    template: "%s | Dhairya Foundation",
  },
  robots: { index: true, follow: true },
}

export const viewport: Viewport = {
  themeColor: "#b91c1c",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${fontDisplay.variable} ${fontSans.variable} ${fontMono.variable} font-sans antialiased`}
    >
      <body>
        <ThemeProvider defaultTheme="light" enableSystem={false}>
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
