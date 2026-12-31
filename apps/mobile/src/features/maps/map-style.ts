import type { MapStyleElement } from "react-native-maps"

/**
 * Clean daytime style (Uber / Ola feel): no business pins or transit clutter,
 * soft roads, so the route and vehicles stand out.
 */
export const LIGHT_MAP_STYLE: MapStyleElement[] = [
  { featureType: "poi.business", stylers: [{ visibility: "off" }] },
  { featureType: "poi", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "poi.medical", elementType: "labels.icon", stylers: [{ visibility: "on" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "landscape", elementType: "geometry", stylers: [{ color: "#f5f3f2" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road.arterial", elementType: "geometry", stylers: [{ color: "#fdfcfc" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#fbe9d0" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#6b5b59" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#c9e2f2" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#dcefd9" }] },
]

/** Google Maps night style in the brand's dark palette (used when the theme is dark). */
export const DARK_MAP_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#1d1716" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#b1a09f" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#130e0e" }] },
  {
    featureType: "administrative",
    elementType: "geometry.stroke",
    stylers: [{ color: "#3a2c2b" }],
  },
  {
    featureType: "poi",
    elementType: "geometry",
    stylers: [{ color: "#241b1a" }],
  },
  { featureType: "poi.business", stylers: [{ visibility: "off" }] },
  { featureType: "poi", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#1c231d" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#2d2020" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#3d2a29" }],
  },
  {
    featureType: "road",
    elementType: "labels.text.fill",
    stylers: [{ color: "#9a8988" }],
  },
  {
    featureType: "transit",
    elementType: "geometry",
    stylers: [{ color: "#241b1a" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#0d1418" }],
  },
]

export const mapStyleFor = (scheme: "light" | "dark") =>
  scheme === "dark" ? DARK_MAP_STYLE : LIGHT_MAP_STYLE
