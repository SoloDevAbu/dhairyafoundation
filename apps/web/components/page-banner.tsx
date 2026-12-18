import Image from "next/image"
import Link from "next/link"
import { IconChevronRight } from "@tabler/icons-react"

type PageBannerProps = {
  title: string
  /** Trail after "Home"; the last item is the current page. */
  breadcrumbs: { label: string; href?: string }[]
  image: { src: string; alt: string }
}

/** Dark photo banner with the page title and breadcrumb, used at the top of inner pages. */
export function PageBanner({ title, breadcrumbs, image }: PageBannerProps) {
  const trail = [{ label: "Home", href: "/" }, ...breadcrumbs]

  return (
    <section
      aria-labelledby="page-title"
      className="relative isolate overflow-hidden bg-charcoal text-white"
    >
      <Image
        src={image.src}
        alt={image.alt}
        fill
        preload
        sizes="100vw"
        className="-z-20 object-cover"
      />
      <div aria-hidden className="absolute inset-0 -z-10 bg-black/65" />

      <div className="mx-auto flex max-w-7xl flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-20 lg:py-24">
        <h1
          id="page-title"
          className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl"
        >
          {title}
        </h1>
        <nav aria-label="Breadcrumb" className="mt-4">
          <ol className="flex items-center gap-1.5 text-sm text-white/80">
            {trail.map((item, index) => {
              const isLast = index === trail.length - 1
              return (
                <li key={item.label} className="flex items-center gap-1.5">
                  {index > 0 ? (
                    <IconChevronRight className="size-3.5" aria-hidden />
                  ) : null}
                  {isLast || !item.href ? (
                    <span
                      aria-current={isLast ? "page" : undefined}
                      className="font-medium text-primary-container"
                    >
                      {item.label}
                    </span>
                  ) : (
                    <Link href={item.href} className="hover:text-white">
                      {item.label}
                    </Link>
                  )}
                </li>
              )
            })}
          </ol>
        </nav>
      </div>
    </section>
  )
}
