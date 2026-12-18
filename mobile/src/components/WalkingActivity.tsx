import React, { useEffect, useState } from "react";
import { AppState, Platform, Text, TextInput, View } from "react-native";
import { Pedometer } from "expo-sensors";
import { load, save } from "../navigation/local";
import { Action } from "./Controls";

const text = { color: "#e3e7f0", fontSize: 15 };
export default function WalkingActivity() {
  const [enabled, setEnabled] = useState(false),
    [steps, setSteps] = useState<number | null>(null);
  const [status, setStatus] = useState(
    "동작 권한을 허용하면 오늘 걸음수를 확인할 수 있어요.",
  );
  const [goal, setGoal] = useState(() => String(load("step-goal", 6000)));
  const [stride, setStride] = useState(() => String(load("step-stride", 0.7)));
  const [history, setHistory] = useState<{ day: string; steps: number }[]>([]);
  const [request, setRequest] = useState(0);
  async function enable() {
    if (Platform.OS !== "ios") {
      setStatus("아이폰에서 걸음수를 확인할 수 있어요.");
      return;
    }
    try {
      const perm = await Pedometer.requestPermissionsAsync();
      if (!perm.granted) {
        setStatus("아이폰 설정에서 동작 및 피트니스를 허용해 주세요.");
        return;
      }
      if (!(await Pedometer.isAvailableAsync())) {
        setStatus("이 기기의 걸음 센서를 사용할 수 없어요.");
        return;
      }
      setEnabled(true);
      setRequest((v) => v + 1);
    } catch {
      setStatus("걸음 센서에 연결하지 못했어요.");
    }
  }
  useEffect(() => {
    if (!enabled) return;
    let live = true,
      reading = false;
    async function refresh() {
      if (reading || AppState.currentState !== "active") return;
      reading = true;
      try {
        const end = new Date(),
          start = new Date(end);
        start.setHours(0, 0, 0, 0);
        const result = await Pedometer.getStepCountAsync(start, end);
        if (live) {
          setSteps(result.steps);
          setStatus(end.toLocaleTimeString("ko-KR") + " 확인");
        }
      } catch {
        if (live) setStatus("걸음수를 다시 가져오지 못했어요.");
      } finally {
        reading = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      live = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [enabled, request]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={text}>도보 활동</Text>
      <Action
        text={enabled ? "오늘 걸음수 새로고침" : "걸음 센서 연결"}
        onPress={() => void enable()}
      />
      {steps !== null && (
        <Text style={text}>
          오늘 {steps.toLocaleString()}걸음 · 목표{" "}
          {Math.floor((steps / Number(load("step-goal", 6000))) * 100)}% · 보폭
          기준 추정{" "}
          {((steps * Number(load("step-stride", 0.7))) / 1000).toFixed(2)} km
        </Text>
      )}
      <Text style={text}>{status}</Text>
      <TextInput
        accessibilityLabel="하루 목표 걸음수"
        placeholder="하루 목표 걸음수"
        placeholderTextColor="#aaa"
        style={text}
        value={goal}
        onChangeText={setGoal}
        keyboardType="number-pad"
      />
      <TextInput
        accessibilityLabel="한 걸음 보폭 미터"
        placeholder="한 걸음 보폭 미터"
        placeholderTextColor="#aaa"
        style={text}
        value={stride}
        onChangeText={setStride}
        keyboardType="decimal-pad"
      />
      <Action
        text="걸음 목표와 보폭 저장"
        onPress={() => {
          const n = Number(goal),
            m = Number(stride);
          if (
            !Number.isInteger(n) ||
            n < 1 ||
            n > 100000 ||
            !Number.isFinite(m) ||
            m < 0.1 ||
            m > 2
          ) {
            setStatus("목표는 1~100000걸음, 보폭은 0.1~2m로 입력해 주세요.");
            return;
          }
          try {
            save("step-goal", n);
            save("step-stride", m);
            setStatus("저장했어요.");
          } catch {
            setStatus("저장할 수 없어요.");
          }
        }}
      />
      {enabled && (
        <Action
          text="최근 7일 걸음수 조회"
          onPress={() =>
            void (async () => {
              try {
                const now = new Date(),
                  rows = [];
                for (let i = 6; i >= 0; i--) {
                  const a = new Date(now);
                  a.setDate(a.getDate() - i);
                  a.setHours(0, 0, 0, 0);
                  const b = new Date(a);
                  b.setDate(b.getDate() + 1);
                  const r = await Pedometer.getStepCountAsync(
                    a,
                    b < now ? b : now,
                  );
                  rows.push({
                    day: a.toLocaleDateString("ko-KR"),
                    steps: r.steps,
                  });
                }
                setHistory(rows);
              } catch {
                setStatus("기간별 걸음수를 확인하지 못했어요.");
              }
            })()
          }
        />
      )}
      {history.map((r) => (
        <Text style={text} key={r.day}>
          {r.day} · {r.steps.toLocaleString()}걸음
        </Text>
      ))}
    </View>
  );
}
