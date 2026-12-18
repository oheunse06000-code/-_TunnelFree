import React from "react";
import { Share, Text, View } from "react-native";
import type { Point } from "../navigation/region";
import { Action, Icon } from "./Controls";
import CalmTools from "./CalmTools";
import { Section, journeyStyles as j } from "./JourneyScreens";
export default function JourneyHelp({
  kind,
  setKind,
  fix,
  status,
  preview,
  onParking,
  onAvoid,
  onCall,
  canRoute,
}: {
  kind: string;
  setKind: (v: string) => void;
  fix: Point | null;
  status: string;
  preview: boolean;
  onParking: () => void;
  onAvoid: () => void;
  onCall: () => void;
  canRoute: boolean;
}) {
  const [feedback, setFeedback] = React.useState("");
  return (
    <View style={j.stack}>
      <View>
        <Text style={j.eyebrow}>안심 도움</Text>
        <Text style={j.heading}>지금 어떤 도움이 필요하세요?</Text>
        <Text style={j.muted}>
          이동 중이라면 안전한 곳에 정차한 뒤 조작해 주세요.
        </Text>
      </View>
      <View style={j.wrap}>
        {["불안해요", "몸이 불편해요", "이동에 문제가 있어요"].map((v) => (
          <Action
            key={v}
            text={v}
            selected={kind === v}
            onPress={() => setKind(v)}
          />
        ))}
      </View>
      <View style={j.section}>
        <View style={j.row}>
          <Icon name="location" color="#78adff" />
          <Text style={j.sectionTitle}>
            {preview ? "확인용 위치" : "현재 위치"}
          </Text>
        </View>
        <Text style={j.body}>{status}</Text>
        {fix && (
          <Text style={j.muted}>
            {fix.latitude.toFixed(5)}, {fix.longitude.toFixed(5)}
          </Text>
        )}
      </View>
      <View style={j.row}>
        <View style={j.flex}>
          <Action
            text="가까운 주차장"
            icon="parkingsign.circle"
            disabled={!fix}
            onPress={onParking}
          />
        </View>
        <View style={j.flex}>
          <Action
            text="터널 회피 재탐색"
            disabled={!canRoute}
            onPress={onAvoid}
          />
        </View>
      </View>
      <Section title="잠시 마음 가라앉히기">
        <CalmTools />
      </Section>
      <View style={j.row}>
        <View style={j.flex}>
          <Action
            text="내 위치 공유"
            disabled={!fix}
            onPress={() => {
              if (!fix) return;
              void Share.share({
                message:
                  (preview
                    ? "[터널프리 화면 확인용 위치] "
                    : "터널프리 내 위치 ") +
                  `https://www.openstreetmap.org/?mlat=${fix.latitude}&mlon=${fix.longitude}`,
              }).catch(() => setFeedback("위치 공유 창을 열지 못했어요."));
            }}
          />
        </View>
        <View style={j.flex}>
          <Action text="119 전화 화면" onPress={onCall} />
        </View>
      </View>
      {preview && (
        <Text style={j.muted}>화면 확인 중에는 119 전화 앱을 열지 않아요.</Text>
      )}
      {!!feedback && <Text style={j.amber}>{feedback}</Text>}
    </View>
  );
}
