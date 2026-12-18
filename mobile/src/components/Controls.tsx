import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
export type SymbolName = string;
const drawings: Record<string, string> = {
  tunnel: "M3 21V11a9 9 0 0 1 18 0v10M7 21V11a5 5 0 0 1 10 0v10M12 13v2m0 3v3",
  magnifyingglass: "M21 21l-5-5M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16",
  "chevron.left": "M15 5l-7 7 7 7",
  "chevron.right": "M9 5l7 7-7 7",
  bookmark: "M6 3h12v18l-6-4-6 4Z",
  "bubble.left": "M3 4h18v12H10l-5 4v-4H3ZM7 9h10M7 12h7",
  location: "M21 3l-6 18-4-8-8-4Z",
  "location.fill": "M21 3l-6 18-4-8-8-4Z",
  heart: "M20 5c-3-3-6-1-8 1C6-1-3 7 4 14l8 7 8-7c3-3 3-7 0-9Z",
  "mic.fill":
    "M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM6 10v2a6 6 0 0 0 12 0v-2M12 18v4M8 22h8",
  "slider.horizontal.3":
    "M3 5h4m6 0h8M3 12h11m5 0h2M3 19h3m6 0h9M7 2v6h6V2ZM14 9v6h5V9ZM6 16v6h6v-6Z",
  "arrow.triangle.turn.up.right.diamond.fill":
    "M4 20v-9a3 3 0 0 1 3-3h11M13 3l6 5-6 5",
  "car.fill": "M4 9l2-6h12l2 6M3 9h18v10H3ZM6 19v3M18 19v3M6 13h2m8 0h2",
  "figure.walk":
    "M13 7l-3 6 4 3-1 6M10 13l-3 8M11 10l5 3 3-2M9 9l-4 4M14 3h.01",
  "parkingsign.circle":
    "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0M9 17V7h4a3 3 0 0 1 0 6H9",
  clock: "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0M12 6v6l4 2",
  mappin:
    "M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13M15 9a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  "cup.and.saucer":
    "M4 4h12v9a5 5 0 0 1-10 0V4M16 5h2a3 3 0 0 1 0 6h-2M2 21h20",
  "fork.knife": "M4 3v7h6V3M7 3v19M18 3c-4 4-4 9 0 9h2V3h-2ZM20 12v10",
  layers: "M12 2l10 6-10 6L2 8ZM2 13l10 6 10-6M2 18l10 5 10-5",
  "sun.max":
    "M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0",
  "stop.circle.fill": "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0M8 8h8v8H8Z",
  "stop.fill": "M5 5h14v14H5Z",
  plus: "M12 4v16M4 12h16",
  minus: "M4 12h16",
};
export function Icon({
  name,
  color = "#cad0da",
  size = 20,
}: {
  name: SymbolName;
  color?: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={drawings[name] ?? drawings.mappin}
        stroke={color}
        fill="none"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function Action({
  text,
  icon,
  onPress,
  disabled,
  filled = false,
  selected = false,
}: {
  text: string;
  icon?: SymbolName;
  onPress: () => void;
  disabled?: boolean;
  filled?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        c.action,
        filled && c.filled,
        selected && c.selected,
        (disabled || pressed) && { opacity: disabled ? 0.45 : 0.75 },
      ]}
    >
      {icon && (
        <Icon name={icon} color={filled ? "white" : "#c4d4eb"} size={16} />
      )}
      <Text style={[c.actionText, filled && c.white]}>{text}</Text>
    </Pressable>
  );
}
export function Back({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  return (
    <View style={c.bar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="이전 화면으로"
        onPress={onPress}
        style={c.back}
      >
        <Icon name="chevron.left" />
        <Text style={c.actionText}>뒤로</Text>
      </Pressable>
      <Text style={c.title}>{title}</Text>
    </View>
  );
}
const c = StyleSheet.create({
  action: {
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#30343d",
    flexDirection: "row",
    gap: 6,
  },
  filled: { backgroundColor: "#247dff" },
  selected: {
    backgroundColor: "#233d5f",
    borderColor: "#348cff",
    borderWidth: 1,
  },
  actionText: { fontSize: 14, fontWeight: "700", color: "#d6e0ef" },
  white: { color: "white" },
  bar: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56 },
  back: {
    minHeight: 44,
    minWidth: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  title: { fontSize: 23, fontWeight: "800", color: "#f0f3f7" },
});
