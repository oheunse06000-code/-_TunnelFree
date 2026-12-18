import React, { useEffect, useState } from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import { useAudioPlayer } from "expo-audio";
export default function CalmTools() {
  const player = useAudioPlayer(
    require("../../assets/tunnelfree/calm_pad.wav"),
  );
  const [music, setMusic] = useState(false),
    [tick, setTick] = useState<number | null>(null);
  const breathing = tick !== null;
  useEffect(() => {
    if (!breathing) return;
    const timer = setInterval(
      () => setTick((t) => (t === null ? null : (t + 1) % 10)),
      1000,
    );
    return () => clearInterval(timer);
  }, [breathing]);
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        style={s.control}
        onPress={() => setTick(breathing ? null : 0)}
      >
        <Text style={s.text}>
          {breathing ? "호흡 안내 끝내기" : "호흡 안내 시작"}
        </Text>
      </Pressable>
      {tick !== null && (
        <Text accessibilityLiveRegion="polite" style={s.prompt}>
          {tick < 4 ? "들이쉬기 " + (4 - tick) : "내쉬기 " + (10 - tick)}초
        </Text>
      )}
      <Pressable
        style={s.control}
        onPress={() => {
          if (music) player.pause();
          else {
            player.loop = true;
            player.volume = 0.3;
            player.play();
          }
          setMusic(!music);
        }}
      >
        <Text style={s.text}>
          {music ? "안심 음악 끄기" : "안심 음악 듣기"}
        </Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  control: {
    minHeight: 46,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "#303640",
  },
  text: { fontSize: 16, color: "#d3e2f8", fontWeight: "600" },
  prompt: { textAlign: "center", fontSize: 25, color: "#d3e2f8", padding: 12 },
});
