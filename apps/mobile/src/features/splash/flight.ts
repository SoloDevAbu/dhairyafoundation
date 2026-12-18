import {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

/** Where a piece starts and how it bends on the way to its final place (0, 0). */
export type Flight = {
  x: number
  y: number
  /** Control point of the quadratic curve (gives the arc). */
  cx: number
  cy: number
  /** Start rotation in degrees; ends at 0. */
  rotate: number
  /** Start scale; ends at 1 (or `endScale`). */
  scale: number
  endScale?: number
}

/**
 * Moves a view along a curved path as `progress` goes 0 → 1, turning and
 * growing into place. A short stretch along the motion at the start stands in
 * for motion blur without any blur filter (cheap on low-end GPUs).
 */
export function useFlightStyle(
  progress: SharedValue<number>,
  f: Flight,
  fade: "in" | "through" = "in"
) {
  return useAnimatedStyle(() => {
    const p = progress.value
    const u = 1 - p
    const x = u * u * f.x + 2 * u * p * f.cx
    const y = u * u * f.y + 2 * u * p * f.cy
    const end = f.endScale ?? 1
    const s = f.scale + (end - f.scale) * Math.min(p, 1)
    const stretch = interpolate(p, [0, 0.45, 0.8], [1.18, 1.06, 1], "clamp")
    const opacity =
      fade === "in"
        ? interpolate(p, [0, 0.22], [0, 1], "clamp")
        : interpolate(p, [0, 0.2, 0.72, 1], [0, 0.9, 0.9, 0], "clamp")
    return {
      opacity,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${f.rotate * u}deg` },
        { scale: s },
        { scaleY: stretch },
      ],
    }
  })
}
