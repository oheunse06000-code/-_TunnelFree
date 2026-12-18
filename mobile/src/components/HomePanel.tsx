import React, { useMemo, useState } from "react";
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { Place } from "../navigation/region";
import { distance, meters, type Point } from "../navigation/region";
import { Icon } from "./Controls";
type Props = {
  district: string;
  status: string;
  fix: Point | null;
  places: Place[];
  recent: Place[];
  bottom: number;
  expanded: boolean;
  onExpand(v: boolean): void;
  onSearch(): void;
  onSaved(): void;
  onOptions(): void;
  onHelp(): void;
  onAssistant(): void;
  onPick(p: Place): void;
};
export default function HomePanel(p: Props) {
  const [tab, setTab] = useState<"near" | "recent">("near");
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12,
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dy) > 25) p.onExpand(g.dy < 0);
        },
      }),
    [p.onExpand],
  );
  const list = (tab === "near" ? p.places : p.recent).slice(
    0,
    p.expanded ? 12 : 2,
  );
  return (
    <View style={[h.panel, { paddingBottom: Math.max(p.bottom, 10) }]}>
      <View {...pan.panHandlers}>
        <Pressable
          style={h.grabArea}
          accessibilityLabel={
            p.expanded ? "아래 패널 접기" : "아래 패널 펼치기"
          }
          onPress={() => p.onExpand(!p.expanded)}
        >
          <View style={h.grab} />
        </Pressable>
      </View>
      <View style={h.switcher}>
        <Pressable
          style={[h.segment, tab === "near" && h.segmentOn]}
          onPress={() => setTab("near")}
        >
          <Icon name="location.fill" size={17} color="#4e9eff" />
          <Text style={h.segmentText}>{p.district || "내 주변"}</Text>
        </Pressable>
        <Pressable
          style={[h.segment, tab === "recent" && h.segmentOn]}
          onPress={() => setTab("recent")}
        >
          <Icon name="clock" size={17} color="#a0a5b0" />
          <Text style={h.segmentText}>최근 목적지</Text>
        </Pressable>
      </View>
      <View style={h.heading}>
        <Text style={h.title}>
          {tab === "near" ? "내 주변 장소" : "최근 찾은 장소"}
        </Text>
        <Text style={h.status}>{p.status}</Text>
      </View>
      <ScrollView
        style={{ maxHeight: p.expanded ? 255 : 100 }}
        contentContainerStyle={{ paddingHorizontal: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        {list.length ? (
          list.map((v, i) => (
            <Pressable
              key={v.name + i}
              style={h.place}
              onPress={() => p.onPick(v)}
            >
              <View style={h.placeIcon}>
                <Icon
                  name={
                    v.category === "cafe"
                      ? "cup.and.saucer"
                      : v.category === "food"
                        ? "fork.knife"
                        : "mappin"
                  }
                  color="#73aaff"
                  size={19}
                />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={h.placeName} numberOfLines={1}>
                  {v.name}
                </Text>
                <Text style={h.detail}>
                  {v.category === "cafe"
                    ? "카페"
                    : v.category === "food"
                      ? "음식점"
                      : "장소"}
                  {p.fix ? " · " + meters(distance(p.fix, v)) : ""}
                </Text>
              </View>
              <Icon name="chevron.right" size={14} color="#969ba5" />
            </Pressable>
          ))
        ) : (
          <Pressable style={h.empty} onPress={p.onSearch}>
            <Text style={h.placeName}>
              {tab === "near" ? "어디로 갈까요?" : "목적지를 찾아보세요"}
            </Text>
            <Text style={h.detail}>
              {p.fix
                ? "장소나 주소를 검색해 길을 찾아보세요."
                : "위치를 확인하면 주변 장소를 보여 드려요."}
            </Text>
          </Pressable>
        )}
      </ScrollView>
      <View style={h.nav}>
        {[
          { label: "주변", icon: "location.fill", go: () => setTab("near") },
          {
            label: "이동",
            icon: "arrow.triangle.turn.up.right.diamond.fill",
            go: p.onSearch,
          },
          { label: "터널프리", icon: "slider.horizontal.3", go: p.onOptions },
          { label: "저장", icon: "bookmark", go: p.onSaved },
          { label: "주행 비서", icon: "bubble.left", go: p.onAssistant },
          { label: "도움", icon: "heart", go: p.onHelp },
        ].map((v, i) => (
          <Pressable
            key={v.label}
            style={h.navItem}
            accessibilityRole="button"
            onPress={v.go}
          >
            <Icon
              name={v.icon}
              color={i === 0 ? "#3187ff" : "#bec3cb"}
              size={24}
            />
            <Text style={[h.navText, i === 0 && { color: "#4594ff" }]}>
              {v.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const h = StyleSheet.create({
  panel: {
    backgroundColor: "#1e2024",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  grabArea: { height: 23, alignItems: "center", justifyContent: "center" },
  grab: { width: 38, height: 4, borderRadius: 3, backgroundColor: "#60646e" },
  switcher: {
    marginHorizontal: 16,
    flexDirection: "row",
    padding: 4,
    backgroundColor: "#2a2c31",
    borderRadius: 14,
  },
  segment: {
    flex: 1,
    minHeight: 43,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    borderRadius: 11,
  },
  segmentOn: { backgroundColor: "#3a3d43" },
  segmentText: { fontSize: 14, color: "#e4e6eb", fontWeight: "600" },
  heading: {
    paddingHorizontal: 18,
    paddingTop: 15,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: { fontSize: 18, fontWeight: "700", color: "#f7f8fb" },
  status: { fontSize: 10, color: "#999fab", flexShrink: 1 },
  place: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#34363d",
  },
  placeIcon: {
    width: 35,
    height: 35,
    borderRadius: 12,
    backgroundColor: "#293747",
    alignItems: "center",
    justifyContent: "center",
  },
  placeName: { fontSize: 14, color: "#f5f6f8", fontWeight: "600" },
  detail: { fontSize: 12, color: "#a3a8b4" },
  empty: { paddingVertical: 15, gap: 7 },
  nav: {
    flexDirection: "row",
    backgroundColor: "#2b2e34",
    borderRadius: 25,
    marginHorizontal: 16,
    marginTop: 12,
    paddingVertical: 9,
    shadowColor: "black",
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  navItem: { flex: 1, alignItems: "center", gap: 5, minHeight: 43 },
  navText: { fontSize: 11, color: "#b8bec8" },
});
