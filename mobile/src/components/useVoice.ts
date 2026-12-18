import { useEffect, useRef, useState } from "react";
import { AppState, NativeModules } from "react-native";
import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import { fetch } from "expo/fetch";
import {
  useAudioRecorder,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  RecordingPresets,
  IOSOutputFormat,
  AudioQuality,
} from "expo-audio";
import * as Speech from "expo-speech";
import type { ExpoSpeechRecognitionModuleType } from "expo-speech-recognition/build/ExpoSpeechRecognitionModule.types";
const native = requireOptionalNativeModule<ExpoSpeechRecognitionModuleType>(
  "ExpoSpeechRecognition",
);
const options = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: ".wav",
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 256000,
  ios: {
    extension: ".wav",
    outputFormat: IOSOutputFormat.LINEARPCM,
    audioQuality: AudioQuality.HIGH,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};
type Phase = "idle" | "permission" | "listening" | "processing";
function bridge() {
  const source =
    NativeModules.SourceCode?.getConstants?.()?.scriptURL ||
    NativeModules.SourceCode?.scriptURL ||
    "";
  if (/^https?:\/\//.test(source))
    return new URL("/_tunnelfree/voice", source).href;
  const host = Constants.expoConfig?.hostUri;
  if (!host) throw Error("그램에서 START-WINDOWS.cmd로 열어 주세요.");
  return (
    (/^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(
      host,
    )
      ? "http://"
      : "https://") +
    host +
    "/_tunnelfree/voice"
  );
}
export function useVoice(
  onCommand: (t: string) => void,
  onMessage: (m: string) => void,
) {
  const recorder = useAudioRecorder(options),
    [phase, setPhase] = useState<Phase>("idle");
  const state = useRef<Phase>("idle"),
    epoch = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    controller = useRef<AbortController | null>(null),
    mounted = useRef(true),
    activeRecording = useRef(false);
  const handlers = useRef({ onCommand, onMessage });
  handlers.current = { onCommand, onMessage };
  function change(p: Phase) {
    state.current = p;
    if (mounted.current) setPhase(p);
  }
  function clearTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }
  function cleanFile() {
    try {
      if (recorder.uri) {
        const f = new File(recorder.uri);
        if (f.exists) f.delete();
      }
    } catch {}
  }
  async function cancel() {
    epoch.current++;
    clearTimer();
    controller.current?.abort();
    controller.current = null;
    if (native) {
      if (state.current !== "idle") native.abort();
    } else if (activeRecording.current) {
      activeRecording.current = false;
      try {
        await recorder.stop();
      } catch {}
      cleanFile();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    if (!native) cleanFile();
    change("idle");
  }
  async function finish() {
    if (state.current !== "listening") return;
    clearTimer();
    change("processing");
    const id = epoch.current;
    if (native) {
      native.stop();
      timer.current = setTimeout(() => {
        if (state.current === "processing") {
          void cancel();
          handlers.current.onMessage(
            "음성을 확인하지 못했어요. 다시 말해 주세요.",
          );
        }
      }, 6000);
      return;
    }
    try {
      await recorder.stop();
      activeRecording.current = false;
      await setAudioModeAsync({ allowsRecording: false });
      if (epoch.current !== id) return;
      if (!recorder.uri) throw Error("녹음 파일이 없어요.");
      const abort = new AbortController();
      controller.current = abort;
      timer.current = setTimeout(() => abort.abort(), 60000);
      const response = await fetch(bridge(), {
        method: "POST",
        body: new File(recorder.uri),
        headers: {
          "Content-Type": "audio/wav",
          "X-TF-Session": process.env.EXPO_PUBLIC_TF_SESSION || "",
        },
        signal: abort.signal,
      });
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error(
          "그램의 START-WINDOWS.cmd로 표시한 QR코드를 다시 찍어 주세요.",
        );
      const data = (await response.json()) as { text?: string; error?: string };
      if (epoch.current !== id) return;
      if (!response.ok || !data.text)
        throw Error(data.error || "음성이 들리지 않았어요.");
      handlers.current.onCommand(data.text);
    } catch (e) {
      if (epoch.current === id)
        handlers.current.onMessage(
          e instanceof Error ? e.message : "음성을 인식하지 못했어요.",
        );
    } finally {
      if (epoch.current === id) {
        clearTimer();
        cleanFile();
        controller.current = null;
        change("idle");
      }
    }
  }
  async function toggle() {
    if (state.current === "listening") {
      await finish();
      return;
    }
    if (state.current !== "idle") return;
    const id = ++epoch.current;
    change("permission");
    try {
      await Speech.stop();
      if (native) {
        const auth = await native.requestPermissionsAsync();
        if (epoch.current !== id) return;
        if (!auth.granted)
          throw Error("아이폰 설정에서 마이크와 음성 인식을 허용해 주세요.");
        change("listening");
        native.start({
          lang: "ko-KR",
          continuous: false,
          interimResults: false,
          contextualStrings: [
            "터널프리",
            "터널 피해서",
            "길찾기",
            "안내 시작",
            "안내 종료",
            "도보",
            "서울역",
            "부산역",
            "제주국제공항",
          ],
        });
      } else {
        if (!process.env.EXPO_PUBLIC_TF_SESSION)
          throw Error(
            "그램에서 START-WINDOWS.cmd로 실행한 뒤 새 QR코드를 찍어 주세요.",
          );
        const auth = await requestRecordingPermissionsAsync();
        if (epoch.current !== id) return;
        if (!auth.granted)
          throw Error("아이폰 설정에서 Expo Go의 마이크를 허용해 주세요.");
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        await recorder.prepareToRecordAsync(options);
        if (epoch.current !== id) {
          await setAudioModeAsync({ allowsRecording: false });
          return;
        }
        recorder.record();
        activeRecording.current = true;
        change("listening");
      }
      timer.current = setTimeout(() => void finish(), 9500);
    } catch (e) {
      if (epoch.current === id) {
        await cancel();
        handlers.current.onMessage(
          e instanceof Error ? e.message : "마이크를 시작하지 못했어요.",
        );
      }
    }
  }
  useEffect(() => {
    mounted.current = true;
    const subs = [
      native?.addListener("result", (r) => {
        if (!r.isFinal || state.current === "idle") return;
        clearTimer();
        change("idle");
        const t = r.results[0]?.transcript;
        if (t) handlers.current.onCommand(t);
      }),
      native?.addListener("error", (e) => {
        if (state.current === "idle") return;
        clearTimer();
        change("idle");
        if (e.error !== "aborted")
          handlers.current.onMessage(
            "음성 인식을 다시 시도해 주세요. " + e.message,
          );
      }),
      native?.addListener("end", () => {
        clearTimer();
        change("idle");
      }),
      AppState.addEventListener("change", (s) => {
        if (s === "background") void cancel();
      }),
    ];
    return () => {
      mounted.current = false;
      subs.forEach((s) => s?.remove());
      void cancel();
    };
  }, [recorder]);
  return { phase, toggle, cancel, usingGram: !native };
}
