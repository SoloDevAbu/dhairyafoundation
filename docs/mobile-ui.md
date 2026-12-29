# Mobile UI Guide (apps/mobile)

Short rules for building the ambulance booking UI. Read before any mobile screen work.
Sizes, breakpoints, image ratios and Play Store assets: see [android-sizing.md](android-sizing.md).

## Target

- Release on **Android / Google Play only** (no App Store). Design and test for Android first: back button, status/nav bars, Google Maps.
- iPhone is used only to preview during development (Expo Go), so avoid iOS-only APIs.

## App identity (Play Store)

- App name: **DHAIRYA HELPLINE** (`expo.name`, shown under the icon; also the Play Store title, set in Play Console).
- Developer / publisher name: **Dhairya Social Welfare Foundation** (Play Console developer account, not in app code).
- Package ID: **`org.dhairyafoundation.app`** (from the website domain). Permanent once uploaded, never change it. `versionCode` must go up on every upload.
- Deep link scheme: `dhairya://`.
- Icon: white blood drop with a red medical cross on brand red `#b91c1c`, matching the website's red logo tile (drop = blood, cross = ambulance/medical). Files in `assets/images/` (`android-icon-*` adaptive + themed icon, `icon.png`, `splash-icon.png`, `favicon.png`); 512×512 Play listing icon in `assets/store/play-store-icon-512.png`.

## Phase

- **Ambulance V2 (user + driver) is on the real backend** since 2026-12-27: `src/services/{api,ambulance,driver,driver-application}.ts`; screens load with `src/lib/use-load.ts` (polling in the foreground). Profile (name, photo, Blood SMS Alerts), blood request status and complaints are real too (`src/services/{profile,blood,complaints}.ts`). Only the hidden Donate screens still use mock data.
- Not in the app yet: online payment (needs the Razorpay SDK and keys; bookings are cash), the Razorpay window for commission dues (the Pay Commission screen and its server order are ready; only `openCommissionCheckout` in `src/services/commission.ts` is left), unblocking a blocked day (no backend function), push notifications.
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
- Pop-ups: never `Alert.alert` (it shows the phone's default box). Use `showAlert(title, message, buttons, tone)` from `src/lib/app-alert.ts`, and `ConfirmSheet` (`components/common/confirm-sheet.tsx`) when the person must check details first. A `Modal` that can show a pop-up needs its own `<AppAlertHost />` inside.
- Shared screens parts in `components/common` (ScreenContainer, AppHeader, LocationHeader, Loading/Empty/ErrorState); domain parts in `components/ambulance` (AmbulanceCard, BookingCard, DriverInfo, StatusTimeline).
- Extract anything repeated; no one-off custom components for static bits.

## Animation (Splash only)

- **Animation only on the Splash screen** (first screen, `src/app/index.tsx`, ≤ 2.6 s): soft red radial glow + rising particles, an ECG trace draws across, the logo (red tile · white drop · cross bars, traced from `splash-icon.png`) flies in as four pieces on curved paths and locks with a shockwave ring and a heartbeat, ambulance / drop / heartbeat / heart chips sweep in and are absorbed, then the name and the tagline "Connecting Lives. Saving Lives." slide up. Tap anywhere skips. With the system Reduce Motion setting it shows the finished logo and continues after 0.7 s. Built with `react-native-reanimated` + `react-native-svg` (transform / opacity only); pieces live in `features/splash/` (`timeline.ts` holds every timing).
- **All other screens: no animation.** No fade-ins, pulses, shakes, sliding tabs or press-scale. Taps use `PressableArea` / `Button` (standard pressed dim only).
- **Between screens:** the standard native stack transition `animation: "slide_from_right"` (set once in the Stack layouts). Do not add custom transitions per screen.
- Splash timings live in `features/splash/timeline.ts`; navigation still waits for the auth check (signed in → home, else Login).

## Layout & type

- Screen margin 16dp on phones, 24dp from 600dp width up; card padding 16, section gap 24, item gap 8–12 (8dp grid). Buttons 48–56dp tall, every tap target ≥ 48dp.
- Titles 24–28 bold · section 18–20 semibold · card 16 semibold · body 14–16 · meta 12–13 · button 15–16 semibold.
- SafeAreaView, ScrollView/FlatList, KeyboardAvoidingView; no hardcoded screen sizes.
- Every screen handles loading (skeleton), empty, error (retry), success and disabled states.

## Ambulance V2 screens (live backend, replaces the V1 dispatch screens below)

V2 rules: [product requirements](product-requirements.md). The V1 bullets under **Screens** that describe instant dispatch, OTP, Ambulance Assigned, Live Trip Tracking, ON/OFF duty and the base-fare rate card are superseded. The app only creates requests when the server says `intake_mode = v2`; otherwise it shows the helpline.

- User (`features/booking/booking-context.tsx`, `BookingProvider` in the root layout): **Ambulance** tab (`(user)/(tabs)/home.tsx`, full-screen map, Pickup / Where to?, shortest road route preview, Request Ambulance) → `book/place` search → `request/[id]` compare drivers (sort Earliest / Price / Rating, category filter, 15-min countdown) → `request/driver/[responseId]` → `request/schedule/[responseId]` (IST 30-min slots, 30 days) → `request/review` (Confirm) → `booking/[id]` (change time, cancel with reason) → `booking/track/[id]` (live map from driver departure) → `trip-completed?id=` (pay after trip, rate). **My Trips** tab (`trip.tsx`): live, open request, Upcoming / Past.
- Driver (`features/rider/rider-context.tsx`): tabs **Today · Requests · Calendar · Earnings · Settings**. Header toggle = new requests ON/OFF (not GPS duty). Requests inbox New / Awaiting / Closed (accept freezes your ₹/km quote; the user decides). Calendar: 14 days, block days, weekly hours. Journey (`journey/[id].tsx`): map, Navigate (Google Maps directions), Start Pickup → Arrived → Start Trip → Complete → Ride Receipt (km × rate, NGO commission due). Earnings → **Pay Commission** (`(rider)/pay-commission.tsx`): dues, pay in full, payment history; "paid" is shown only after the server confirms.
- Shared components: `components/ambulance/*` (response card, driver avatar, rating, facility chips, route summary, status timeline, booking card, helpline button).

## Maps & routing

- `features/maps/`: `RouteMap` (fit to route, recenter, light/dark map style from the theme), `VehicleMarker` (top-down ambulance rotated by heading), `PickupMarker` / `DropMarker`, `useRoute(from, to)`.
- Route line looks like ride-hailing apps: dark line on a light casing; the travelled part turns grey. Colours are theme tokens `mapRoute`, `mapRouteCasing`, `mapRouteTravelled`, `mapVehicle`.
- `getRoute` asks OSRM for up to 3 alternatives and keeps the **shortest by distance**, then decodes the polyline. It caches results, times out after 8 s and falls back to a curved line (`onRoad: false`).
- **Development only:** it calls the public OSRM demo server (no key, rate limited, no SLA). Before release route requests go through a Supabase Edge Function that holds the provider key server-side (Google Routes API or a hosted OSRM). Never ship a routing or Maps web-service key in the app.

## Screens

- `(auth)`: Splash · Login (email, or phone → OTP) · Forgot Password (email → 6-digit code + new password) · Create Account · OTP verify. No separate location page: sign-in goes straight to Ambulance home (users) or Duty (drivers).
  - **Location permission pop-up** (`features/location/location-prompt.tsx`, `LocationPrompt`, mounted in both `(user)/_layout.tsx` and `(rider)/_layout.tsx`): a centred modal over the app whenever location permission is off: illustration (phone with crossed-out pin + lock), "Location permission is not enabled", a role-specific reason, **Enable Location** (real Android permission via `expo-location`; blocked → Open Settings; GPS off → Android's own turn-on dialog) and **Select location manually** (city field, pre-filled Yavatmal; hides the pop-up for this session; users get the city centre as pickup). The dim backdrop fades in and the card slides up from the bottom to the middle (plain 280 ms Reanimated `SlideInDown`, no spring). Checks again when the app returns from the phone's Settings.
  - **Create Account** (`src/app/(auth)/register.tsx`): fixed header (back, title) and fixed bottom button. All fields required:
    - Both roles: join as (User / Donor or Ambulance Driver cards), full name, mobile (OTP), email + password (min 8), city (pre-filled Yavatmal) + area / locality, terms checkbox.
    - User / Donor: blood group (8 chips, used for nearby SMS alerts).
    - Ambulance Driver: vehicle number and driving licence number (no ambulance type choice); documents are uploaded after sign-up for admin verification.
    - Validation reuses `@workspace/shared` schemas; submit goes to OTP verify. A new Ambulance Driver then goes to **Upload Documents** (not Duty).
  - **User or Driver at sign-in:** the choice on Login decides the first screen (`features/auth/home-route.ts`). "User" opens booking even for an approved driver's account; "Driver" opens Duty, verification or the application. The choice is saved on the phone (`saved-role.ts`) for the next app start. To change side, sign out and sign in again.
  - **Driver onboarding** (`src/app/(onboarding)/`, its own Stack outside `(rider)`; `features/rider/application-context.tsx`, always read from the server):
    - **Driver Application** (`rider-documents.tsx`): details (mobile, licence number, service city, rate), ambulance (number, model, type, facilities), two public photos (driver, ambulance) and five private documents. Uploads and the ambulance are saved on the server at once; one Submit sends everything. Locked while the NGO checks it.
    - **Verification Status** (`rider-verification.tsx`): Under review · Action needed (with reasons per item) · Approved · Suspended. Approved drivers open it from Settings → My Application.
    - Gate: `(rider)/_layout.tsx` (`AuthGate approvedRiderOnly`). The NGO decides on the website (Rider Approvals).
  - **Splash** (`src/app/index.tsx`, first screen on every launch): cinematic logo reveal (see Animation), then auto-continues to Login (or home if signed in). No buttons; tap to skip.
  - No onboarding slides: after the splash a signed-out user goes straight to Login. Native splash background is `#fff8f7` so there is no colour flash.
- `(user)/home` **Map home (built, mock)** (`src/app/(user)/home.tsx`, opened right after sign-in for users):
  - Full-screen `react-native-maps` map: user location (or Yavatmal centre if location is off), matching-radius circle, custom ambulance markers (red = free, grey = on a trip).
  - Top: pickup address + refresh location, red 108 call button. Bottom panel: how many ambulances are free nearby, the nearest one's distance + ETA, and one **Request Ambulance** button. **No ambulance-type choice and no confirm dialog**: the request goes straight to the nearest free driver (any type).
  - Auto-dispatch mock (`features/ambulance/use-mock-dispatch.ts`) follows `docs/architecture.md` §5.2: nearest free drivers (any type) within the radius get the offer in waves of 2, first accept wins, otherwise next wave; nobody → `no_rider_available` with Call 108 / Try again. Accepted driver drives towards the pickup (dashed line, ETA, Requested → Accepted → Arriving → Arrived timeline, Call driver, Cancel), then Done.
  - Mock data only (`features/ambulance/mock-ambulances.ts`); replaced by Supabase RPC + Realtime later. Google Maps works in Expo Go with no key; production builds need `androidGoogleMapsApiKey` passed from an env var in `app.config.js` (never in git).
- `(user)` **bottom tabs** (`src/app/(user)/_layout.tsx`, Expo Router `Tabs`): **Ambulance** (not "Home": this tab books an ambulance) · **Blood** (ask for blood yourself) · **Live Trip** · **Settings**. The Donate tab is hidden (`href: null`, W-ADR-004): donating lives on the website. No SOS tab: the 108 call stays on the Ambulance screen and in the booking panel. One `TripProvider` (`features/ambulance/trip-context.tsx`) holds the pickup location and the active trip so every tab sees the same booking; the Live Trip icon shows a red dot while a request/trip is active.
  - **Blood** (`blood.tsx`): request form using `bloodRequestSchema` (patient, blood group, units 1–10, urgency, hospital with shortcuts, city + area, contact person + mobile, genuine-need consent) → mock success with Request ID and how many nearby donors got the SMS.
  - **Nearby Donor Alert** (`src/app/(user)/donor-alert/[id].tsx`, deep link `dhairya://donor-alert/<request id>`, what a donor opens from the SMS link): header with blood-group "Urgent" badge; SMS preview bubble (donors alerted, time, message); request card (distance, request ID, patient + blood group, units · urgency, hospital + area box); **Yes, I Can Donate** (green `success` button) → thank-you card with Get Directions (Google Maps), Call Requester and "I can't make it"; **Not Available Right Now** → thanks card with Change my response; unknown ID → "Request not found"; footer **Back to App Home**.
  - **Your Blood Request** (`src/app/(user)/blood-request/[id].tsx`, opened by **See Request Status** after sending, or from **Your requests** on the Blood tab): real `blood_requests` row: status set by the NGO (Received / In progress / Blood arranged / Cancelled / Closed), people alerted, request details, Call Helpline; refreshes every 30 s. Accepted donors are not shown: the backend does not store donor answers.
  - **Live Trip** (`trip.tsx`): active request/trip on a map with the same panel as the Ambulance tab (searching → driver arriving → arrived); when idle, an empty state with Book Ambulance plus recent trips (mock).
  - **Donate** (`donate.tsx`): "Requests Near You" list of incoming blood requests (mock `features/blood/mock-donor-alerts.ts`): blood group + distance badges, time, patient + units · urgency, hospital + area, **View & Respond** → Nearby Donor Alert. Empty state when there are none.
  - **Ambulance Assigned** (`src/app/(user)/ambulance-assigned.tsx`): opens by itself once per booking when a driver accepts (`OpenAssignedOnAccept` in `(user)/_layout.tsx`); reopen from the Live Trip panel ("Trip OTP · Details"). Header `#AMB-<year>-<id>` + green "N mins away" / "Arrived" badge; green "Driver is on the way" banner; **Trip Start OTP** (4 digits, share with the driver on arrival); driver card (avatar, rating, role · trips, vehicle number, ambulance type, **Call Driver**, **Share Live Trip** via the share sheet); Trip Route (pickup → hospital, mock `MOCK_DESTINATION`); footer **Track Live Ambulance** → Live Trip. Booking ID and OTP come from the mock dispatch (`use-mock-dispatch.ts`); the real OTP must be generated and checked server-side.
  - **Live Trip Tracking** (`src/app/(user)/trip-tracking.tsx`): opens by itself when the driver enters the OTP (status `in_progress`; replaces Ambulance Assigned if it is open). Dark header (vehicle · driver, red LIVE badge); map with dashed pickup → hospital route, green "Pickup" and red "Hospital" chips, moving red "✱ N min" ambulance pill; ETA card ("N mins to VNMC Hospital", km left); Trip Status steps with times (Dispatched, Arrived at Pickup, En Route to Hospital = Now, Reached ~time); **Call Driver** + **Emergency SOS** (108, `soft` button); footer **Complete Trip & View Receipt** (enabled on reaching the hospital) → Trip Completed. Ambulance and Live Trip tabs show an "On the way to the hospital" panel with **Open Live Tracking**. Mock: driver enters the OTP 8 s after arriving; route is a curved line (`curvePath` in `geo.ts`) until a directions API is wired in.
  - **Trip Completed** (`src/app/(user)/trip-completed.tsx`, replaces Live Trip Tracking; trip data passed as route params, then the trip resets): header with `#bookingId`; green "Reached <hospital>" card (drop time · km · mins); **Payment Receipt** (base dispatch line by ambulance type, distance charge = per-km × km, Amount Due → Total Paid in Indian ₹ format, "Payment due" → "Paid via UPI / Card / Net Banking" or "Paid to driver" badge, Payment ID, "Receipt sent to +91 … via SMS" after paying); **Rate Your Driver / Paramedic & Driver** (5 tappable stars, optional feedback up to 500 chars, Submit Rating → thanks). Footer starts as **Pay ₹… Now**, which opens the **Pay for your trip** sheet (`features/payment/payment-sheet.tsx`): amount, UPI / Card / Net Banking (Razorpay) or Cash to driver, "Secure payment by Razorpay" note, Pay → processing (can't close) → paid, or Payment failed with Try Again / Change Method (dev-only toggle forces a failure). Validation: booking ID and fare params must be present and ≥ 0 and the amount whole paise ≥ ₹1 (`ridePaymentAmountSchema`, built on shared `paiseSchema`), else "Fare unavailable" and no Pay button; a double tap starts only one payment; cash needs a confirm; leaving while unpaid (header back, Android back, swipe) asks "Payment pending" (Pay Now / Leave) via `usePreventRemove`. After paying the footer becomes **Back to Home** + **Book Another** (confirm, then books and opens Live Trip). Payment and rating are mock: `features/payment/mock-gateway.ts` (`payRideOnline`) stands in for the Phase 5 `create-ride-payment-order` Edge Function + `react-native-razorpay` checkout + webhook confirmation (needs an Expo dev build, not Expo Go).
  - Tabs live in `src/app/(user)/(tabs)/`; `src/app/(user)/_layout.tsx` is a Stack (with `ProfileProvider` + `TripProvider`) so Edit Profile opens on top of the tabs. No avatar/profile button in screen headers: everything account-related lives in the Settings tab.
  - **Settings tab** (`(tabs)/settings.tsx` → shared `features/settings/settings-screen.tsx`, `role="user"`): header badge (blood group · first name); Profile card → Edit Profile; Appearance (Light / Dark / Automatic switches, exactly one on, saved on the device and applied app-wide immediately); Notifications & Location (Blood SMS Alerts, Ride Status Updates, Location Access reflecting the real Android permission; turning it off opens phone Settings); Support & Account (24/7 helpline call; Sign Out with confirm → Login). The app is English only: no language option; app version.
  - **Edit Profile** (`edit-profile.tsx`): photo (square crop, uploaded to the private `avatars` bucket, 2 MB) and full name are saved to `profiles`; mobile is read-only (call the helpline). Blood group, city and emergency contact sit under "Saved on this phone only" because `profiles` has no columns for them.
  - `features/profile/profile-context.tsx` reads the account from `useAuth()`; Blood SMS Alerts writes `profiles.blood_alert_opt_in`. Theme, ride updates and the phone-only details stay in AsyncStorage (details are kept per account).
  - **Complaints** (`src/app/complaint.tsx`, users and drivers): send through `submit_complaint`, linked to a trip when opened from it, and see the NGO status and answer. Opened from Settings, a booking and Trip Completed.
  - Still to add: full My Bookings history.
- `(rider)` (= driver), `src/app/(rider)/` (Stack with `RiderProvider`; tabs in `(rider)/(tabs)/`): a driver who signs in (role Ambulance Driver) lands on **Duty** right after sign-in (location pop-up on top if permission is off). Bottom tabs **Duty · Requests · Earnings · Settings**, no role-switch button. Mock state in `features/rider/rider-context.tsx` (`RiderProvider`: on duty, offered rides, active ride, trips; driver payout rate card per ambulance type, separate from the patient fare).
  - Every tab has the dark driver header (`features/rider/rider-header.tsx`): initials (tap → Settings), name, vehicle · type, **ON DUTY / OFF DUTY** pill (tap to toggle; off duty asks first; blocked during a ride).
  - **Duty** (`duty.tsx`): Your Active Rate Card (per km + base dispatch, "You earn ₹base + ₹per km…"); Today's Earnings + Completed Trips (count · km); then the active ride, or the newest **New Emergency Ride** card (route, trip km, Est. Driver Payout = base + km × per km, **View Request & Payout** → Requests), or Off duty (Go On Duty) / Waiting for rides.
  - **Requests** (`requests.tsx`): offered rides with pickup details, payout and **Accept Ride** / **Decline** (confirm); accepted ride card with **Navigate** (Google Maps directions to pickup), **Call Patient**, **Complete Ride** (confirm → adds the payout to Earnings and opens Ride Receipt). Off duty and empty states. Tab badge = new requests.
  - **Settings** also has **Verification → My Documents** (opens Verification Status).
  - **Settings** (`driver-settings.tsx`; route name differs from the user `settings` so paths do not clash): the same screen as the user Settings (`features/settings/settings-screen.tsx`, `role="rider"`) inside the driver header. Profile shows driver, vehicle · type and phone; tapping it explains changes go through the NGO (Call Helpline). Notifications: **New Ride Alerts** + Location Access (no Blood SMS Alerts). Appearance, Helpline and Sign Out are identical.
  - **Earnings** (`earnings.tsx`): Today and Recent Total, list of completed trips with payout (tap → Ride Receipt); weekly NGO settlement note.
  - **Ride Receipt** (`(rider)/ride-receipt/[id].tsx`, opened after Complete Ride or from Earnings): header "Ride Completed" + `#id`; green "You earned ₹…" card (route · km · time); **Payout Breakdown** (Base Dispatch by type + distance km × per km = Total Earned, "Added to Earnings" badge); Ride Details (booking ID, pickup, drop, distance, completed); Today's Earnings; weekly bank settlement note; footer **View Earnings** + **Back to Duty**.
  - Not built yet: OTP entry at pickup and live trip for the driver (the user side mocks the OTP entry), editing the driver profile.
- Admin stays on the web app (`apps/web` `(admin)`); not in mobile.

User must instantly see: where they are, which ambulances are nearby and free, how far, and how to book.
