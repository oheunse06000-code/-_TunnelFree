import React from "react";
import { StyleSheet, View } from "react-native";
import { Marker } from "react-native-maps";
import type { Point } from "../navigation/region";

// The map stays north-up, so screen rotation equals the geographic heading.
export default function LocationPuck({
  coordinate,
  heading,
  fresh,
}: {
  coordinate: Point;
  heading: number | null;
  fresh: boolean;
}) {
  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      centerOffset={{ x: 0, y: 0 }}
      zIndex={10}
      title={fresh ? "내 위치" : "마지막 확인 위치"}
    >
      <View collapsable={false} style={style.halo}>
        <View style={[style.core, !fresh && style.stale]}>
          {fresh && heading !== null ? (
            <View style={{ transform: [{ rotate: heading + "deg" }] }}>
              <View style={style.arrow} />
            </View>
          ) : (
            <View style={style.dot} />
          )}
        </View>
      </View>
    </Marker>
  );
}
const style = StyleSheet.create({
  halo: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(34,126,251,0.17)",
    alignItems: "center",
    justifyContent: "center",
  },
  core: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: "white",
    backgroundColor: "#2574E8",
    alignItems: "center",
    justifyContent: "center",
  },
  stale: { backgroundColor: "#778497" },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "white" },
  arrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 15,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: "white",
  },
});
