/**
 * Splash timeline in ms (whole intro ≤ 3 s, navigation at DONE).
 * Every step animates only transform / opacity (or one SVG dash offset), so it
 * stays on the UI thread and holds 60 FPS on low-end phones.
 */
export const T = {
  glowIn: 0,
  ecgStart: 80,
  ecgDraw: 820,
  ecgFadeAt: 900,
  satellites: 120,
  satelliteFly: 1050,
  /** Logo pieces: tile, drop, cross vertical, cross horizontal. */
  pieces: [150, 260, 360, 430] as const,
  pieceFly: 880,
  /** All pieces have landed: shockwave + heartbeat. */
  merge: 1320,
  name: 1560,
  tagline: 1760,
  textIn: 420,
  done: 2550,
  /** Reduced motion: static logo, then continue. */
  reducedDone: 700,
} as const

/** Logo artwork is drawn in a 100 × 100 box (traced from assets/images/splash-icon.png). */
export const LOGO_VIEWBOX = "0 0 100 100"

/** Rounded red tile (25% corner radius, like the app icon). */
export const TILE = { x: 0, y: 0, size: 100, r: 25 }

/** White blood drop: rounded tip, straight sides, round bottom. */
export const DROP_PATH =
  "M43 19.5 Q50 11.5 57 19.5 L74 44.1 A28 28 0 1 1 26 44.1 Z"

/** Red medical cross inside the drop, as two bars. */
export const CROSS_V = { x: 46.75, y: 47, w: 6.5, h: 22.75, r: 1.5 }
export const CROSS_H = { x: 38.5, y: 55.1, w: 23, h: 6.5, r: 1.5 }
