# Mobile UI Guide (apps/mobile)

Short rules for building the ambulance booking UI. Read before any mobile screen work.
Sizes, breakpoints, image ratios and Play Store assets: see [android-sizing.md](android-sizing.md).

## Target

- Release on **Android / Google Play only** (no App Store). Design and test for Android first: back button, status/nav bars, Google Maps.
- iPhone is used only to preview during development (Expo Go), so avoid iOS-only APIs.

## Phase

- UI first, **mock data + local state only**. No backend, Supabase or realtime wiring yet.
- Every visible control must do something (navigate, toggle, open a dialog). No dead buttons.

## Brand = the website (single source of truth)

Match `apps/web` exactly: same brand, adapted for mobile, never a new palette.

| Token          | Value                 | Use                                  |
| -------------- | --------------------- | ------------------------------------ |
| primary        | `#b91c1c`             | Book / emergency / main actions only |
| background     | `#fff8f7`             | Screen background                    |
| blush          | `#fff0ee`             | Alternate section / soft surface     |
| secondary      | `#ffedea`             | Soft chips, secondary buttons        |
| foreground     | `#231918`             | Main text                            |
| muted-fg       | `#534341`             | Secondary text                       |
| border         | `#f3d6d2`             | Borders, separators                  |
| destructive    | `#ba1a1a`             | Errors                               |
| success / warn | `#16a34a` / `#f59e0b` | Status badges                        |

- Radius `0.75rem` (12px) base; cards 12–16px. Fonts: **Instrument Sans** (titles), **Red Hat Text** (body), Red Hat Mono (numbers like phone, vehicle no.).
- Tokens live in `packages/ui/src/styles/globals.css`; copy values from there, re-check if it changes.
- Red sparingly. Clean, minimal, healthcare feel: no heavy gradients, extra animation or clutter.

## Stack

- **React Native Reusables** (shadcn-style, RN) + **NativeWind**. gluestack-ui only if a component is missing.
- Never web shadcn, `@workspace/ui`, HTML elements or CSS files in mobile.
- Icons: **lucide-react-native** only (web keeps Tabler).
- Maps: `react-native-maps`, mock coordinates, custom ambulance markers. No API keys in source.
- Install with `npx expo install`; check Expo SDK compatibility first (see `apps/mobile/AGENTS.md`).

## Components (mandatory reuse)

- Buttons, Input, Card, Badge, Avatar, AlertDialog, Sheet, Skeleton, Select, Switch, Tabs, Label, Separator, Toast, Progress, Checkbox, RadioGroup: always the shared `components/ui` version.
- Shared screens parts in `components/common` (ScreenContainer, AppHeader, LocationHeader, Loading/Empty/ErrorState); domain parts in `components/ambulance` (AmbulanceCard, BookingCard, DriverInfo, StatusTimeline).
- Extract anything repeated; no one-off custom components for static bits.

## Layout & type

- Screen margin 16dp on phones, 24dp from 600dp width up; card padding 16, section gap 24, item gap 8–12 (8dp grid). Buttons 48–56dp tall, every tap target ≥ 48dp.
- Titles 24–28 bold · section 18–20 semibold · card 16 semibold · body 14–16 · meta 12–13 · button 15–16 semibold.
- SafeAreaView, ScrollView/FlatList, KeyboardAvoidingView; no hardcoded screen sizes.
- Every screen handles loading (skeleton), empty, error (retry), success and disabled states.

## Screens

- `(auth)`: Splash · Login (phone + OTP) · Register (name, phone, optional email).
- `(user)` tabs Home / My Bookings / Profile:
  - **Home (most important):** greeting + avatar, current location (change), big Book Ambulance, nearby ambulances (type, distance, ETA, availability), small map.
  - Nearby (map/list toggle) · Ambulance details (vehicle, number, status, ETA, driver, call, Book) · Booking confirm (summary + AlertDialog) · Booking status (Requested → Accepted → Arriving → Arrived → Completed, driver, call, map) · My Bookings (current + past) · Profile.
- `(rider)` (= driver): Dashboard (online toggle, today, incoming requests) · Request (accept/reject) · Active booking (navigate, call, update status) · Profile.
- Admin stays on the web app (`apps/web` `(admin)`); not in mobile.

User must instantly see: where they are, which ambulances are nearby and free, how far, and how to book.
