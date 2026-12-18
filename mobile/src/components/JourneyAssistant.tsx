import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Action, Icon } from "./Controls";
import { journeyStyles as j } from "./JourneyScreens";

type Props = {
  exchange: { question: string; reply: string } | null;
  micText: string;
  micStatus: string;
  onMic(): void;
  onAsk(text: string): void;
};

export default function JourneyAssistant({
  exchange,
  micText,
  micStatus,
  onMic,
  onAsk,
}: Props) {
  const [text, setText] = useState("");
  function send() {
    const question = text.trim();
    if (!question) return;
    onAsk(question);
    setText("");
  }
  return (
    <View style={j.stack}>
      <View style={j.section}>
        <Text style={j.sectionTitle}>경로와 주차장에 대해 물어보세요</Text>
        <Text style={j.muted}>
          음성이나 글로 요청하면 지도 자료와 현재 경로를 바탕으로 답해요.
        </Text>
        {[
          "회피 경로가 몇 분 더 걸려?",
          "다음 터널까지 얼마나 남았어?",
          "목적지 근처 지상 주차장 찾아줘",
        ].map((question) => (
          <Action
            key={question}
            text={question}
            onPress={() => onAsk(question)}
          />
        ))}
      </View>
      {exchange && (
        <View style={j.section} accessibilityLiveRegion="polite">
          <Text style={j.muted}>{exchange.question}</Text>
          <View style={j.row}>
            <Icon name="bubble.left" color="#79baff" />
            <Text style={[j.body, j.flex]}>{exchange.reply}</Text>
          </View>
        </View>
      )}
      <View style={j.section}>
        <TextInput
          accessibilityLabel="주행 비서에게 질문"
          placeholder="터널 피해서 서울역까지 가 줘"
          placeholderTextColor="#9ea8b8"
          style={[j.body, { minHeight: 48 }]}
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          maxLength={180}
          returnKeyType="send"
        />
        <View style={j.wrap}>
          <Action text="보내기" filled disabled={!text.trim()} onPress={send} />
          <Action text={micText} icon="mic.fill" onPress={onMic} />
        </View>
        {!!micStatus && <Text style={j.muted}>{micStatus}</Text>}
      </View>
    </View>
  );
}
