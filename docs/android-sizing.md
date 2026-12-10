# Android Sizes, Ratios & Breakpoints (apps/mobile)

Reference for making the Android app fit every phone, foldable and tablet, and for Play Store assets.
Values are from official Google sources (listed at the end), checked 11 Dec 2026. Rows marked **(ours)** are project choices, not Google rules.

## 1. Units

| Unit | Meaning                                                                                              |
| ---- | ---------------------------------------------------------------------------------------------------- |
| dp   | Density-independent pixel. 1dp = 1px at 160 dpi. `px = dp × (dpi ÷ 160)`. React Native sizes are dp. |
| sp   | Like dp but follows the user's font size setting. Use for text only, **never for layout**.           |
| Grid | Layout, components and spacing on an **8dp** grid; icons, type and small details on a **4dp** grid.  |

Density buckets (for raster images; ratio 3 : 4 : 6 : 8 : 12 : 16):

| Bucket | ~dpi | Scale | Bucket  | ~dpi | Scale |
| ------ | ---- | ----- | ------- | ---- | ----- |
| ldpi   | 120  | 0.75× | xhdpi   | 320  | 2×    |
| mdpi   | 160  | 1×    | xxhdpi  | 480  | 3×    |
| hdpi   | 240  | 1.5×  | xxxhdpi | 640  | 4×    |

In React Native ship images as `@1x / @2x / @3x` (or one large image / SVG) and set size in dp.

## 2. Screen breakpoints (window size classes)

Decide layout by **window width**, not by "phone" or "tablet". Read it with `useWindowDimensions()`, never hardcode.

| Width class | Width (dp)  | Typical device             | Margins | Panes           | Navigation                       |
| ----------- | ----------- | -------------------------- | ------- | --------------- | -------------------------------- |
| Compact     | < 600       | Phone portrait             | 16dp    | 1               | Bottom navigation bar            |
| Medium      | 600 – 839   | Tablet / foldable portrait | 24dp    | 1 (or 2)        | Navigation bar or collapsed rail |
| Expanded    | 840 – 1199  | Tablet landscape           | 24dp    | 2 (recommended) | Navigation rail                  |
| Large       | 1200 – 1599 | Large tablet               | 24dp    | 2               | Navigation rail                  |
| Extra-large | ≥ 1600      | Desktop / Chromebook       | 24dp    | 1 – 3           | Navigation rail                  |

- Space between two panes: **24dp**. Fixed side pane: **360dp** (expanded), **412dp** (large and up).
- Two panes: medium splits 50 / 50; expanded uses about **70 / 30** (main / side).
- Height classes: compact < 480dp (phone landscape), medium 480 – 899dp, expanded ≥ 900dp.
- Do **not** use a bottom navigation bar on large screens; switch to a rail.
- Keep text lines about **40 – 60 characters** wide on any screen (cap card/text width on tablets).
- Test sizes Google lists: 8" tablet 1024×640dp, 10.5" tablet 1280×800dp, 13" Chromebook 1600×900dp, foldable 802×802dp (1:1) and 1024×768dp (4:3).

**(ours) for this app:** Home on compact = one column; on medium/expanded = list on the left, map on the right (two panes). Bottom tabs on compact, rail from 600dp up.

## 3. Touch, text & contrast

- Every tappable element: **at least 48 × 48dp** touch area (larger is better). Our buttons 48 – 56dp tall.
- Text in **sp**; let it scale with system font size and test with the largest setting.
- Contrast: **4.5 : 1** for normal text, **3 : 1** for text ≥ 18sp (or bold ≥ 14sp) and icons.
- Hindi / Marathi (Devanagari) need about **7% taller line height** than Latin text; never fix text box heights.

Material 3 type scale (size / line height, sp):

| Role     | Large   | Medium  | Small   |
| -------- | ------- | ------- | ------- |
| Display  | 57 / 64 | 45 / 52 | 36 / 44 |
| Headline | 32 / 40 | 28 / 36 | 24 / 32 |
| Title    | 22 / 28 | 16 / 24 | 14 / 20 |
| Body     | 16 / 24 | 14 / 20 | 12 / 16 |
| Label    | 14 / 20 | 12 / 16 | 11 / 16 |

**(ours) mapping:** screen title = Headline M/S, section = Title L, card title = Title M, body = Body L/M, meta = Body S / Label M, button = Label L (semibold).

## 4. Component sizes (Material 3 defaults)

| Component               | Size                                          |
| ----------------------- | --------------------------------------------- |
| Navigation bar          | 64dp tall (80dp tall variant), icons 24dp     |
| FAB                     | 56 × 56dp, icon 24dp                          |
| Button – small / medium | 40dp / 56dp tall (padding still ≥ 48dp touch) |
| Icons                   | 24dp standard, 20dp inside small buttons      |

## 5. Edge-to-edge & safe areas

- Apps targeting **Android 15 (API 35)** are always edge-to-edge: content draws behind the status and navigation bars.
- Use `react-native-safe-area-context` insets on every screen (status bar, gesture/nav bar, camera cutout). Bottom sheets and tab bars must add the bottom inset.
- Never place buttons inside the system gesture area at the screen edges.

## 6. Image & component ratios

| Asset                     | Ratio / size                                           |
| ------------------------- | ------------------------------------------------------ |
| Profile photo / avatar    | **1 : 1**, upload 512×512 (same as website) **(ours)** |
| Ambulance / vehicle photo | **16 : 9** in cards and details **(ours)**             |
| Map on Home (compact)     | **16 : 9** card, or full pane on tablets **(ours)**    |
| Banner / promo image      | **2 : 1** **(ours)**                                   |
| Map marker / small icons  | 24dp icon, 48dp touch area                             |

Use `aspectRatio` (not fixed heights) so images scale on every screen.

## 7. App icon & splash

| Item                      | Spec                                                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adaptive icon layers      | Foreground + background, each **108 × 108dp**; logo inside the central **66 × 66dp** safe zone (logo 48 – 66dp). Outer 18dp each side may be cropped. |
| Monochrome icon           | One extra single-colour layer for themed icons (Android 13+).                                                                                         |
| Expo source files         | `icon` and `adaptiveIcon.foregroundImage` as **1024 × 1024 PNG** (Android needs at least 512). Keep the logo within the middle ~61% (66 ÷ 108).       |
| Splash icon (Android 12+) | With icon background: 240 × 240dp, inside a **160dp circle**. Without: 288 × 288dp, inside a **192dp circle**. Background = one solid colour.         |
| Expo splash image         | **1024 × 1024 PNG**, transparent background.                                                                                                          |

## 8. Google Play Store assets

| Asset               | Spec                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| App icon            | **512 × 512** px, 32-bit PNG with alpha, max 1 MB                                                                                               |
| Feature graphic     | **1024 × 500** px, JPEG or 24-bit PNG (no alpha); keep key content away from the edges                                                          |
| Phone screenshots   | **2 – 8**, PNG/JPEG ≤ 8 MB, each side 320 – 3,840 px, long side ≤ 2.3× short side, **9 : 16** or **16 : 9**. Recommended: 4+ at **1080 × 1920** |
| Tablet screenshots  | Minimum **4**, each side 1,080 – 7,680 px, 16 : 9 or 9 : 16 (covers 7" and 10" tablets)                                                         |
| Short description   | Max 80 characters                                                                                                                               |
| Screenshot alt text | Max 140 characters                                                                                                                              |

## Sources

- Window size classes: https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes
- Material 3 breakpoints (margins, panes, navigation): https://m3.material.io/foundations/layout/breakpoints/overview (and /compact, /medium, /expanded, /large-extra-large)
- Adaptive layout, nav patterns, canonical layouts: https://developer.android.com/design/ui/mobile/guides/layout-and-content/adapt-layout , https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts
- Grid and units: https://developer.android.com/design/ui/mobile/guides/layout-and-content/grids-and-units
- Screen densities, dp/sp: https://developer.android.com/training/multiscreen/screendensities
- Touch targets and contrast: https://developer.android.com/guide/topics/ui/accessibility/apps
- Type scale, language height: https://m3.material.io/styles/typography/type-scale-tokens ; values from Google's Material 3 source `TypeScaleTokens.kt` (github.com/androidx/androidx)
- Component sizes: `NavigationBarTokens.kt`, `FabBaselineTokens.kt`, `ButtonSmallTokens.kt`, `ButtonMediumTokens.kt` (github.com/androidx/androidx, compose/material3 tokens)
- Edge-to-edge: https://developer.android.com/develop/ui/views/layout/edge-to-edge
- Adaptive app quality and test sizes: https://developer.android.com/docs/quality-guidelines/large-screen-app-quality
- Adaptive icons: https://developer.android.com/develop/ui/views/launch/icon_design_adaptive
- Splash screen: https://developer.android.com/develop/ui/views/launch/splash-screen
- Expo icon & splash: https://docs.expo.dev/develop/user-interface/splash-screen-and-app-icon/
- Play Store graphic assets: https://support.google.com/googleplay/android-developer/answer/9866151
