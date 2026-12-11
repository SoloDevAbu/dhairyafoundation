import { Ambulance as AmbulanceIcon } from "lucide-react-native"
import { useEffect, useState } from "react"
import { View } from "react-native"
import { Marker } from "react-native-maps"

import { AMBULANCE_TYPE_LABELS } from "@/features/ambulance/ambulance-types"
import type { LatLng } from "@/features/ambulance/geo"
import type { Ambulance } from "@/features/ambulance/mock-ambulances"
import { radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props = {
  ambulance: Ambulance
  /** Override position (live driver location). */
  position?: LatLng
  highlighted?: boolean
  onPress?: () => void
}

/** Custom ambulance pin: red when free, grey when busy. */
export function AmbulanceMarker({
  ambulance,
  position,
  highlighted,
  onPress,
}: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  // Android needs a few frames to draw the custom view, then we freeze it for performance.
  const [track, setTrack] = useState(true)
  useEffect(() => {
    setTrack(true)
    const t = setTimeout(() => setTrack(false), 600)
    return () => clearTimeout(t)
  }, [highlighted, ambulance.available])

  const bg = !ambulance.available ? colors.mutedForeground : colors.primary

  return (
    <Marker
      coordinate={position ?? ambulance.position}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={track}
      onPress={onPress}
      title={`${AMBULANCE_TYPE_LABELS[ambulance.type]} · ${ambulance.vehicleNumber}`}
      description={ambulance.available ? "Available" : "On a trip"}
    >
      <View
        style={[
          styles.pin,
          { backgroundColor: bg },
          highlighted && styles.highlight,
        ]}
      >
        <AmbulanceIcon size={16} color={colors.primaryForeground} />
      </View>
    </Marker>
  )
}

const useStyles = makeStyles((colors) => ({
  pin: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.card,
  },
  highlight: { width: 40, height: 40, borderWidth: 3 },
}))
