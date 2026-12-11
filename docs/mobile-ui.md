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

| Token          | Light                 | Dark                     | Use                                  |
| -------------- | --------------------- | ------------------------ | ------------------------------------ |
| primary        | `#b91c1c`             | `#de3b3d`                | Book / emergency / main actions only |
| primary-fg     | `#ffffff`             | `#fcfcfc`                | Text/icons on primary                |
| background     | `#fff8f7`             | `#130e0e`                | Screen background                    |
| card           | `#ffffff`             | `#1d1716`                | Cards, inputs, sheets                |
| blush          | `#fff0ee`             | `#1b1414`                | Alternate section / soft surface     |
| secondary      | `#ffedea`             | `#2d2020`                | Soft chips, secondary buttons        |
| foreground     | `#231918`             | `#f8f4f4`                | Main text                            |
| muted-fg       | `#534341`             | `#b1a09f`                | Secondary text                       |
| border         | `#f3d6d2`             | `rgba(255,255,255,0.12)` | Borders, separators                  |
| destructive    | `#ba1a1a`             | `#f14d4c`                | Errors                               |
| success / warn | `#16a34a` / `#f59e0b` | `#51b67a` / `#f59e0b`    | Status badges                        |

Dark values are the website's `.dark` tokens (oklch in `globals.css`) converted to hex for React Native.

- Radius `0.75rem` (12px) base; cards 12–16px. Fonts: **Instrument Sans** (titles), **Red Hat Text** (body), Red Hat Mono (numbers like phone, vehicle no.).
- Tokens live in `packages/ui/src/styles/globals.css`; copy values from there, re-check if it changes.
- Tokens for mobile code: `apps/mobile/src/lib/theme.ts` (`lightColors`, `darkColors`, `radius`, `spacing`, `fonts`, `motion`). Never hardcode a hex value in a screen.
- Red sparingly. Clean, minimal, healthcare feel: no heavy gradients, extra animation or clutter (see Animation).

## Theme modes: Light, Dark, Automatic (mandatory)

Every screen and component must work in **all three modes**:

- **Automatic (default):** follows the phone's setting (Android Settings → Display → Dark theme) and switches live when the user changes it. `app.json` keeps `"userInterfaceStyle": "automatic"`.
- **Light** and **Dark:** user can force one from Profile → Appearance (Automatic / Light / Dark). Save the choice on the device and apply it on next launch.

Rules:

- Read colours only from the active theme via `lib/theme-provider.tsx`:
  - Styles: `const useStyles = makeStyles((colors) => ({ ... }))` at module level, `const styles = useStyles()` in the component (one cached StyleSheet per palette).
  - Inline colours (icons, map, `placeholderTextColor`…): `const { colors, scheme } = useTheme()`.
  - **Never** import a palette directly into a screen, **never hardcode a hex value**, and never assume a white background. Extra tokens exist for `placeholder`, `overlay` and the map circle.
- How it works: `ThemeProvider` (root `_layout.tsx`, inside `ProfileProvider`) reads `settings.themeMode`, calls `Appearance.setColorScheme` (`unspecified` for Automatic) so native Alerts, Switches and the keyboard follow, picks the palette from `useColorScheme()`, and sets the window background (`expo-system-ui`). Status bar flips light/dark; maps use `DARK_MAP_STYLE` (`features/ambulance/map-style.ts`); the native splash has a dark colour in `app.json`.
- Status bar, navigation bar, Stack `contentStyle`, splash background, inputs (`placeholderTextColor`, `cursorColor`), icons and shadows all follow the theme. Native splash needs a dark colour too (`expo-splash-screen` `dark.backgroundColor` in `app.json`).
- Dark mode is not just inverted: use the dark tokens above, keep red for main/emergency actions only, and prefer borders over shadows (shadows barely show on dark).
- Images/illustrations must read on both backgrounds (transparent PNGs with enough contrast, or a themed surface behind them).
- Contrast: text ≥ 4.5:1 against its background in both modes.
- Before finishing any screen, check it in Light, Dark and Automatic (toggle the phone's dark theme while the app is open).
- Current state: implemented on every screen; the choice is saved on the device (AsyncStorage). Syncing it to the user's Supabase profile is optional, later.

## Stack

- **React Native Reusables** (shadcn-style, RN) + **NativeWind**. gluestack-ui only if a component is missing.
- Never web shadcn, `@workspace/ui`, HTML elements or CSS files in mobile.
- Icons: **lucide-react-native** only (web keeps Tabler).
- Maps: `react-native-maps`, mock coordinates, custom ambulance markers. No API keys in source.
- Install with `npx expo install`; check Expo SDK compatibility first (see `apps/mobile/AGENTS.md`).
- Current state: NativeWind + React Native Reusables are not installed yet. Primitives in `components/ui` use `StyleSheet` + `lib/theme.ts` with the same API shape, so they can move to RNR later without touching screens.

## Components (mandatory reuse)

- Buttons, Input, Card, Badge, Avatar, AlertDialog, Sheet, Skeleton, Select, Switch, Tabs, Label, Separator, Toast, Progress, Checkbox, RadioGroup: always the shared `components/ui` version.
- Shared screens parts in `components/common` (ScreenContainer, AppHeader, LocationHeader, Loading/Empty/ErrorState); domain parts in `components/ambulance` (AmbulanceCard, BookingCard, DriverInfo, StatusTimeline).
- Extract anything repeated; no one-off custom components for static bits.

## Animation (Splash only)

- **Animation only on the Splash screen** (first screen, `src/app/index.tsx`): logo intro, fade-in text, progress bar. Built with `react-native-reanimated`; components live in `apps/mobile/src/components/animated` (`FadeInView`, `AnimatedProgressBar`) and `features/splash/animated-logo.tsx`.
- **All other screens: no animation.** No fade-ins, pulses, shakes, sliding tabs or press-scale. Taps use `PressableArea` / `Button` (standard pressed dim only).
- **Between screens:** the standard native stack transition `animation: "slide_from_right"` (set once in the Stack layouts). Do not add custom transitions per screen.
- Keep using `motion` timings from `lib/theme.ts` for the splash.

## Layout & type

- Screen margin 16dp on phones, 24dp from 600dp width up; card padding 16, section gap 24, item gap 8–12 (8dp grid). Buttons 48–56dp tall, every tap target ≥ 48dp.
- Titles 24–28 bold · section 18–20 semibold · card 16 semibold · body 14–16 · meta 12–13 · button 15–16 semibold.
- SafeAreaView, ScrollView/FlatList, KeyboardAvoidingView; no hardcoded screen sizes.
- Every screen handles loading (skeleton), empty, error (retry), success and disabled states.

## Screens

- `(auth)`: Splash · Welcome · Login (phone + OTP) · Create Account · OTP verify · Location Access.
  - **Location Access** (`src/app/(auth)/location.tsx`, "Step 2 of 2", shown right after OTP verify / email login): pin icon, title, two benefit rows (Fast Ambulance Pickup, Nearby Blood Donor SMS), **Allow Location Access** (real Android permission via `expo-location`; handles denied, blocked → Open Settings, GPS off), **Enter City Manually** (inline city field, pre-filled Yavatmal), Skip, and a privacy line. Until home screens exist it ends with a mock "You're all set" dialog.
  - **Create Account** (`src/app/(auth)/register.tsx`): fixed header (back, title) and fixed bottom button. All fields required:
    - Both roles: join as (User / Donor or Ambulance Driver cards), full name, mobile (OTP), email + password (min 8), city (pre-filled Yavatmal) + area / locality, terms checkbox.
    - User / Donor: blood group (8 chips, used for nearby SMS alerts).
    - Ambulance Driver: vehicle number, ambulance type (`basic_life_support` / `advanced_life_support` / `patient_transport`), driving licence number; documents are uploaded after sign-up for admin verification.
    - Validation reuses `@workspace/shared` schemas; submit goes to OTP verify.
  - **Splash** (`src/app/index.tsx`, first screen on every launch): animated logo (tile springs in, asterisk spins in, halo beats like a heart), name + tagline fade in, progress bar fills, then auto-continues to Welcome. No buttons or loading text.
  - **Welcome / Onboarding** (`src/app/(auth)/welcome.tsx`): 3 swipeable slides (Ambulance in minutes · Track it live · Blood when it matters) with page dots and the **Get Started** button → Login. Slides auto-change every 3.5 s and loop; the timer resets when the user swipes or taps a dot, and pauses while the screen is hidden. No other animation; Back from Login returns here. Native splash background is `#fff8f7` so there is no colour flash.
- `(user)/home` **Map home (built, mock)** (`src/app/(user)/home.tsx`, opened after Location Access for users):
  - Full-screen `react-native-maps` map: user location (or Yavatmal centre if location is off), matching-radius circle, custom ambulance markers (red = free, grey = on a trip).
  - Top: pickup address + refresh location, red 108 call button. Bottom panel: how many ambulances are free nearby, the nearest one's distance + ETA, and one **Request Ambulance** button. **No ambulance-type choice and no confirm dialog**: the request goes straight to the nearest free driver (any type).
  - Auto-dispatch mock (`features/ambulance/use-mock-dispatch.ts`) follows `docs/architecture.md` §5.2: nearest free drivers (any type) within the radius get the offer in waves of 2, first accept wins, otherwise next wave; nobody → `no_rider_available` with Call 108 / Try again. Accepted driver drives towards the pickup (dashed line, ETA, Requested → Accepted → Arriving → Arrived timeline, Call driver, Cancel), then Done.
  - Mock data only (`features/ambulance/mock-ambulances.ts`); replaced by Supabase RPC + Realtime later. Google Maps works in Expo Go with no key; production builds need `androidGoogleMapsApiKey` passed from an env var in `app.config.js` (never in git).
- `(user)` **bottom tabs** (`src/app/(user)/_layout.tsx`, Expo Router `Tabs`): **Ambulance** (not "Home": this tab books an ambulance) · **Blood** · **Live Trip** · **SOS** · **Settings**. One `TripProvider` (`features/ambulance/trip-context.tsx`) holds the pickup location and the active trip so every tab sees the same booking; the Live Trip icon shows a red dot while a request/trip is active.
  - **Blood** (`blood.tsx`): request form using `bloodRequestSchema` (patient, blood group, units 1–10, urgency, hospital with shortcuts, city + area, contact person + mobile, genuine-need consent) → mock success with Request ID and how many nearby donors got the SMS.
  - **Live Trip** (`trip.tsx`): active request/trip on a map with the same panel as the Ambulance tab (searching → driver arriving → arrived); when idle, an empty state with Book Ambulance plus recent trips (mock).
  - **SOS** (`sos.tsx`): big Call 108, Book Nearest Ambulance Now (jumps to Live Trip), Call NGO helpline (`lib/contact.ts`, same number as the website), Share My Location (Google Maps link via the share sheet), and first-aid tips.
  - Tabs live in `src/app/(user)/(tabs)/`; `src/app/(user)/_layout.tsx` is a Stack (with `ProfileProvider` + `TripProvider`) so Edit Profile opens on top of the tabs. No avatar/profile button in screen headers: everything account-related lives in the Settings tab.
  - **Settings tab** (`(tabs)/settings.tsx`): header badge (blood group · first name); Profile card → Edit Profile; Appearance (Light / Dark / Automatic switches, exactly one on, saved on the device and applied app-wide immediately); Notifications & Location (Blood SMS Alerts, Ride Status Updates, Location Access reflecting the real Android permission; turning it off opens phone Settings); Support & Account (Language select: English / मराठी / हिन्दी, translations coming; 24/7 helpline call; Sign Out with confirm → Login); app version.
  - **Edit Profile** (`edit-profile.tsx`): photo from the gallery via `expo-image-picker` (square crop, `AVATAR_UPLOAD` limits), full name, mobile (read-only: changing it needs a new OTP sign-in), blood group dropdown, city, optional emergency contact (Indian mobile, not your own) → Save Changes.
  - Profile + settings are mock data saved with AsyncStorage (`features/profile/profile-context.tsx`) until Supabase profiles are wired.
  - Still to add: full My Bookings history.
- `(rider)` (= driver): Dashboard (online toggle, today, incoming requests) · Request (accept/reject) · Active booking (navigate, call, update status) · Profile.
- Admin stays on the web app (`apps/web` `(admin)`); not in mobile.

User must instantly see: where they are, which ambulances are nearby and free, how far, and how to book.
