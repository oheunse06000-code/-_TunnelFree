import React, { useState } from "react";
import { Platform, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { parseGpx, type TrackSegment } from "../navigation/gpx";
import { meters } from "../navigation/region";
import { Action } from "./Controls";
export default function TrackImport({
  onTrack,
}: {
  onTrack: (track: TrackSegment) => void;
}) {
  const [tracks, setTracks] = useState<TrackSegment[]>([]),
    [status, setStatus] = useState("");
  async function pick() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.size ?? 0) > 2000000)
        throw Error("2MB 이하의 GPX 파일을 선택해 주세요.");
      let xml: string;
      if (Platform.OS === "web") {
        const response = await fetch(asset.uri);
        xml = await response.text();
      } else {
        const file = new File(asset.uri);
        try {
          xml = await file.text();
        } finally {
          if (file.exists) file.delete();
        }
      }
      const parsed = parseGpx(xml);
      setTracks(parsed);
      setStatus("이어진 구간을 골라 지도에서 확인하세요.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "GPX를 읽을 수 없어요.");
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: "#eee", fontSize: 16 }}>GPX 코스</Text>
      <Action text="GPX 파일 열기" onPress={() => void pick()} />
      {tracks.map((t, i) => (
        <Action
          key={i}
          text={t.name + " · " + meters(t.length)}
          onPress={() => onTrack(t)}
        />
      ))}
      {!!status && <Text style={{ color: "#bbc4d2" }}>{status}</Text>}
    </View>
  );
}
