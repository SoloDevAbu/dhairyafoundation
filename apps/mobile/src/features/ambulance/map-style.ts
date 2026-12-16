import type { MapStyleElement } from "react-native-maps"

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
