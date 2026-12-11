import { Alert } from "react-native"

import { callSos, SOS_NUMBER } from "@/components/common"

/** Mock: guest emergency booking lands with the (user) screens. Until then offer the SOS call. */
export function skipToEmergency() {
  Alert.alert(
    "Book emergency ambulance",
    `Guest booking opens here next. For immediate help, call ${SOS_NUMBER}.`,
    [
      { text: "Cancel", style: "cancel" },
      { text: `Call ${SOS_NUMBER}`, style: "destructive", onPress: callSos },
    ]
  )
}
