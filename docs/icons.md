# Icon Guidelines — Tabler Icons only

The Dhairya Foundation web UI uses **one icon library: [Tabler Icons](https://tabler.io/icons)** via the
[`@tabler/icons-react`](https://www.npmjs.com/package/@tabler/icons-react) package.

Do not add or import any other icon library (`lucide-react`, `react-icons`, `@heroicons/*`,
`@radix-ui/react-icons`, Font Awesome, Simple Icons, inline SVG copies, icon fonts, or image files used as icons).

## Why Tabler Icons

| Need                                   | Tabler Icons                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| One library for UI **and** brand icons | 5,900+ icons, including `IconBrandInstagram`, `IconBrandYoutube`, `IconBrandFacebook`, `IconBrandWhatsapp`                              |
| Domain coverage                        | Medical & NGO icons such as `IconDroplet`, `IconAmbulance`, `IconMedicalCross`, `IconHeartbeat`, `IconHeartHandshake`                   |
| Consistent look                        | Every icon is drawn on a 24×24 grid with a 2px stroke, so icons match each other                                                        |
| Performance                            | Each icon is a separate, tree-shaken React component — only the icons you import ship to the browser                                    |
| shadcn/ui support                      | `iconLibrary` is set to `"tabler"` in `apps/web/components.json` and `packages/ui/components.json`, so new shadcn components use Tabler |
| License                                | MIT — free for commercial use                                                                                                           |

## Where it is installed

- `apps/web` — page and section icons
- `packages/ui` — icons inside shared shadcn components (for example carousel arrows)

## How to use

```tsx
import { IconAmbulance, IconBrandWhatsapp } from "@tabler/icons-react"

;<IconAmbulance className="size-5 text-primary" aria-hidden />
```

Rules:

1. **Named imports only** from `@tabler/icons-react`. Never `import * as Icons`, and never the dynamic-import entry.
2. **Size with Tailwind** (`size-4`, `size-5`, …), not the `size` prop. Inside a shadcn `Button`, icons are sized to `size-4` automatically.
3. **Colour with theme tokens** (`text-primary`, `text-muted-foreground`, `text-white` on dark surfaces). Icons use `currentColor`, so they follow the text colour. Don't hard-code hex colours.
4. **Keep the default 2px stroke** for a consistent look. Use the `…Filled` variant (for example `IconDropletFilled`, used for the logo) only when a solid shape is needed.
5. **Accessibility**
   - Decorative icon next to visible text: add `aria-hidden`.
   - Icon-only link or button: give the link/button an `aria-label` (for example `aria-label="Dhairya Foundation on Instagram"`) and keep `aria-hidden` on the icon.
6. **Typing icon props**: use the `TablerIcon` type.

   ```ts
   import { type TablerIcon } from "@tabler/icons-react"

   type Feature = { title: string; icon: TablerIcon }
   ```

## Social media icons

Social profiles are defined once in `SOCIAL_LINKS` in `apps/web/lib/site-content.ts` and shown in the hero side rail
(tablet and desktop) and the footer (all screen sizes).

| Platform  | Icon                                                            |
| --------- | --------------------------------------------------------------- |
| Instagram | `IconBrandInstagram`                                            |
| YouTube   | `IconBrandYoutube`                                              |
| Facebook  | `IconBrandFacebook`                                             |
| WhatsApp  | `IconBrandWhatsapp` (link format: `https://wa.me/91XXXXXXXXXX`) |

External social links open in a new tab with `target="_blank" rel="noopener noreferrer"`.

## Common mappings

| Meaning                  | Icon                                                                          |
| ------------------------ | ----------------------------------------------------------------------------- |
| Blood / donation         | `IconDroplet`, `IconDropletFilled`                                            |
| Ambulance / emergency    | `IconAmbulance`, `IconAsterisk`, `IconMedicalCross`                           |
| Phone / helpline         | `IconPhone`                                                                   |
| Verified / safety        | `IconRosetteDiscountCheck`, `IconShieldCheck`, `IconShieldPlus`               |
| Volunteers / partnership | `IconHeartHandshake`, `IconUserPlus`                                          |
| Navigation               | `IconArrowRight`, `IconChevronLeft`, `IconChevronRight`, `IconMenu2`, `IconX` |

Browse and search all icons at <https://tabler.io/icons>. The component name is `Icon` + the icon name in PascalCase
(for example `brand-whatsapp` → `IconBrandWhatsapp`).
