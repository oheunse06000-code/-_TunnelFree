import React from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Action, Icon } from "./Controls";
import { labels, type Route } from "../navigation/national";
import { meters } from "../navigation/region";
import {
  duration,
  extraTime,
  policyText,
  recommend,
  type JourneySettings,
  type RouteChoice,
  type RoutePair,
  type tunnelNotice,
} from "../navigation/experience";

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={j.section}>
      <Text style={j.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}
export function JourneyOptions({
  prefs,
  change,
  apply,
}: {
  prefs: JourneySettings;
  change: (v: Partial<JourneySettings>) => void;
  apply: () => void;
}) {
  return (
    <View style={j.stack}>
      <View>
        <Text style={j.eyebrow}>나에게 맞는 길</Text>
        <Text style={j.heading}>편안하게 갈 수 있도록</Text>
        <Text style={j.muted}>설정한 조건으로 전국 경로를 비교해요.</Text>
      </View>
      <Section title="이동 방법">
        <View style={j.row}>
          <Action
            text="운전"
            icon="car.fill"
            selected={prefs.mode === "drive"}
            onPress={() => change({ mode: "drive" })}
          />
          <Action
            text="도보"
            icon="figure.walk"
            selected={prefs.mode === "walk"}
            onPress={() => change({ mode: "walk" })}
          />
        </View>
      </Section>
      <Section title="터널·지하차도 회피">
        <View style={j.wrap}>
          {labels.map((v, i) => (
            <Action
              key={v}
              text={v}
              selected={prefs.policy === i}
              onPress={() => change({ policy: i })}
            />
          ))}
        </View>
        <Text style={j.muted}>지도에 등록된 터널·지하차도에 적용해요.</Text>
      </Section>
      <Section title="우회할 때 더 걸려도 괜찮은 시간">
        <View style={j.wrap}>
          {[5, 10, 15, null].map((v) => (
            <Action
              key={String(v)}
              text={v ? `${v}분` : "제한 없음"}
              selected={prefs.budget === v}
              onPress={() => change({ budget: v })}
            />
          ))}
        </View>
      </Section>
      <View style={j.section}>
        <View style={j.between}>
          <View style={j.flex}>
            <Text style={j.sectionTitle}>야간 회피 강화</Text>
            <Text style={j.muted}>일몰 후 허용 터널 길이를 70%로 줄여요.</Text>
          </View>
          <Switch
            accessibilityLabel="야간 회피 강화"
            value={prefs.night}
            onValueChange={(night) => change({ night })}
            trackColor={{ true: "#287fff" }}
          />
        </View>
        <View style={j.line} />
        <View style={j.between}>
          <Text style={j.sectionTitle}>음성 길안내</Text>
          <Switch
            accessibilityLabel="음성 길안내"
            value={prefs.voice}
            onValueChange={(voice) => change({ voice })}
            trackColor={{ true: "#287fff" }}
          />
        </View>
        <View style={j.line} />
        <View style={j.between}>
          <View style={j.flex}>
            <Text style={j.sectionTitle}>지상 주차장 우선</Text>
            <Text style={j.muted}>
              목적지 근처에 등록된 지상 주차장을 제안해요.
            </Text>
          </View>
          <Switch
            accessibilityLabel="지상 주차장 우선"
            value={prefs.surfaceParking !== false}
            onValueChange={(surfaceParking) => change({ surfaceParking })}
            trackColor={{ true: "#287fff" }}
          />
        </View>
      </View>
      <Action filled text="이 조건으로 경로 찾기" onPress={apply} />
    </View>
  );
}
function RouteCard({
  r,
  kind,
  selected,
  onPress,
}: {
  r: Route | null;
  kind: RouteChoice;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        kind === "avoid" ? "터널 회피 경로 선택" : "일반 경로 선택"
      }
      accessibilityState={{ selected, disabled: !r }}
      disabled={!r}
      onPress={onPress}
      style={[j.routeCard, selected && j.selected]}
    >
      <View style={j.between}>
        <Text style={kind === "avoid" ? j.green : j.muted}>
          {kind === "avoid" ? "터널 회피" : "일반 경로"}
        </Text>
        <Text style={selected ? j.blue : j.muted}>{selected ? "●" : "○"}</Text>
      </View>
      <Text style={j.big}>{r ? duration(r.seconds) : "경로 없음"}</Text>
      <Text style={j.body}>{r ? meters(r.length) : "조건 변경 필요"}</Text>
      <Text style={r?.tunnels.length ? j.amber : j.green}>
        터널·지하차도 {r ? r.tunnels.length + "곳" : "—"}
      </Text>
    </Pressable>
  );
}
export function RouteComparison({
  pair,
  prefs,
  choice,
  onChoose,
  onRecommend,
  onTools,
  from,
  to,
  onOptions,
  onAssistant,
  parking,
}: {
  pair: RoutePair;
  prefs: JourneySettings;
  choice: RouteChoice;
  onChoose: (c: RouteChoice) => void;
  onRecommend: () => void;
  onTools: () => void;
  from: string;
  to: string;
  onOptions: () => void;
  onAssistant: () => void;
  parking?: React.ReactNode;
}) {
  const advice = recommend(pair, prefs);
  return (
    <View style={j.stack}>
      <View style={j.between}>
        <Text style={j.heading}>어떤 길로 갈까요?</Text>
        <Pressable accessibilityRole="button" onPress={onOptions}>
          <Text style={j.blue}>조건 변경</Text>
        </Pressable>
      </View>
      <Text style={j.body} numberOfLines={2}>
        {from} → {to}
      </Text>
      <View style={j.row}>
        <Text style={j.blue}>━ 선택 경로</Text>
        <Text style={{ fontSize: 12, color: "#b2a1ff" }}>┄ 비교 경로</Text>
      </View>
      <View style={j.row}>
        <RouteCard
          kind="fast"
          r={pair.fast}
          selected={choice === "fast"}
          onPress={() => onChoose("fast")}
        />
        <RouteCard
          kind="avoid"
          r={pair.avoid}
          selected={choice === "avoid"}
          onPress={() => onChoose("avoid")}
        />
      </View>
      <View style={j.summary}>
        <Icon name="heart" color="#5dd2ad" size={18} />
        <Text style={[j.flex, j.body]}>{advice.reason}</Text>
      </View>
      <Text style={j.muted}>
        시간은 도로 자료 기준 예상값 · 실시간 교통 미반영
      </Text>
      <View style={j.row}>
        <View style={j.flex}>
          <Action text="상세·저장" onPress={onTools} />
        </View>
        <View style={{ flex: 1.7 }}>
          <Action filled text="추천 확인·경로 선택" onPress={onRecommend} />
        </View>
      </View>
      {parking}
      <Action text="주행 비서" icon="bubble.left" onPress={onAssistant} />
    </View>
  );
}
export function RouteRecommendation({
  pair,
  prefs,
  choice,
  onChoose,
  onBegin,
  onOptions,
  parking,
}: {
  pair: RoutePair;
  prefs: JourneySettings;
  choice: RouteChoice;
  onChoose: (c: RouteChoice) => void;
  onBegin: () => void;
  onOptions: () => void;
  parking?: React.ReactNode;
}) {
  const advice = recommend(pair, prefs),
    selected = pair[choice];
  return (
    <View style={j.stack}>
      <View style={j.hero}>
        <View style={j.between}>
          <Text style={j.eyebrow}>TUNNELFREE</Text>
          <Icon name="heart" size={23} color="#5dd2ad" />
        </View>
        <Text style={j.heading}>
          {advice.choice ? "내 조건에 맞는 길" : "조건을 확인해 주세요"}
        </Text>
        <Text style={j.body}>{advice.reason}</Text>
      </View>
      <Section title="추천에 반영한 조건">
        <Text style={j.body}>✓ {policyText(prefs)}</Text>
        <Text style={j.body}>
          ✓ 추가 시간{" "}
          {prefs.budget === null ? "제한 없음" : prefs.budget + "분 이내"}
        </Text>
        <Text style={j.muted}>
          야간 회피 {prefs.night ? "켜짐" : "꺼짐"} · 음성 안내{" "}
          {prefs.voice ? "켜짐" : "꺼짐"}
        </Text>
      </Section>
      {(["avoid", "fast"] as const).map((kind) => {
        const r = pair[kind];
        return (
          <Pressable
            key={kind}
            accessibilityRole="button"
            accessibilityLabel={
              kind === "avoid"
                ? "추천 화면 터널 회피 선택"
                : "추천 화면 일반 경로 선택"
            }
            accessibilityState={{ selected: choice === kind, disabled: !r }}
            onPress={() => onChoose(kind)}
            disabled={!r}
            style={[j.section, choice === kind && j.selected]}
          >
            <View style={j.between}>
              <Text style={j.sectionTitle}>
                {kind === "avoid" ? "터널 회피 경로" : "일반 경로"}
              </Text>
              <Text style={advice.choice === kind ? j.green : j.muted}>
                {advice.choice === kind
                  ? "추천"
                  : choice === kind
                    ? "선택됨"
                    : ""}
              </Text>
            </View>
            <Text style={j.body}>
              {r
                ? `${duration(r.seconds)} · ${meters(r.length)} · 터널·지하차도 ${r.tunnels.length}곳`
                : "현재 조건으로 경로를 찾지 못했어요."}
            </Text>
          </Pressable>
        );
      })}
      {choice === "fast" && !!selected?.tunnels.length && (
        <Text style={j.amber}>
          선택한 일반 경로에 터널·지하차도가 포함돼요.
        </Text>
      )}
      <Text style={j.muted}>예상 시간에 실시간 교통은 반영되지 않아요.</Text>
      <Action
        text={
          choice === "avoid"
            ? "터널 회피 경로로 안내 시작"
            : "일반 경로로 안내 시작"
        }
        filled
        disabled={!selected}
        onPress={onBegin}
      />
      <Action text="주행 조건 다시 설정" onPress={onOptions} />
      {parking}
    </View>
  );
}
export function TunnelApproach({
  notice,
  onAvoid,
  onHelp,
}: {
  notice: NonNullable<ReturnType<typeof tunnelNotice>>;
  onAvoid: () => void;
  onHelp: () => void;
}) {
  return (
    <View style={j.tunnel}>
      <View style={j.between}>
        <Text style={j.amber}>
          {notice.inside ? "터널·지하차도 통과 중" : "터널·지하차도 진입 전"}
        </Text>
        <Icon name="tunnel" color="#f8c57f" size={22} />
      </View>
      <Text style={j.distance}>
        {notice.inside ? "출구까지 " : ""}
        {meters(notice.remaining)}
        {notice.inside ? "" : " 앞"}
      </Text>
      <Text style={j.sectionTitle}>{notice.name}</Text>
      <Text style={j.muted}>등록 구간 길이 {meters(notice.length)}</Text>
      <View style={j.row}>
        <View style={j.flex}>
          <Action text="터널 회피 재탐색" onPress={onAvoid} />
        </View>
        <View style={j.flex}>
          <Action text="안심 도움" icon="heart" onPress={onHelp} />
        </View>
      </View>
    </View>
  );
}
export function GpsWaiting({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={j.tunnel}>
      <Text style={j.amber}>GPS 신호를 확인하고 있어요</Text>
      <Text style={j.body}>
        마지막으로 확인한 위치를 표시하고 있어요. 위치가 다시 잡힐 때까지 진입
        거리·도착 안내를 멈춰요.
      </Text>
      <Action text="위치 다시 확인" onPress={onRetry} />
    </View>
  );
}
export const journeyStyles = StyleSheet.create({
  stack: { gap: 10 },
  row: { flexDirection: "row", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  flex: { flex: 1 },
  section: {
    padding: 12,
    gap: 8,
    backgroundColor: "#282c34",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#353b46",
  },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: "#edf2fa" },
  heading: { fontSize: 23, fontWeight: "800", color: "#f2f5fb" },
  eyebrow: {
    fontSize: 12,
    fontWeight: "800",
    color: "#65d7b2",
    letterSpacing: 1,
  },
  body: { fontSize: 14, lineHeight: 21, color: "#d1d9e7" },
  muted: { fontSize: 12, lineHeight: 18, color: "#a2acbd" },
  blue: { fontSize: 13, fontWeight: "700", color: "#79afff" },
  green: { fontSize: 12, fontWeight: "700", color: "#65d7b2" },
  amber: { fontSize: 13, fontWeight: "600", color: "#f5c17d" },
  big: { fontSize: 29, fontWeight: "800", color: "#f2f5fb" },
  routeCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#424955",
    borderRadius: 15,
    padding: 13,
    gap: 6,
  },
  selected: { borderColor: "#488fff", backgroundColor: "#223752" },
  summary: {
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    backgroundColor: "#253a36",
    padding: 11,
    borderRadius: 12,
  },
  hero: {
    backgroundColor: "#233a36",
    borderWidth: 1,
    borderColor: "#365e53",
    borderRadius: 19,
    padding: 18,
    gap: 12,
  },
  line: { height: 1, backgroundColor: "#41454f" },
  tunnel: {
    backgroundColor: "#292924",
    borderColor: "#736146",
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 8,
  },
  distance: { fontSize: 34, fontWeight: "800", color: "#ffce8a" },
});
const j = journeyStyles;
