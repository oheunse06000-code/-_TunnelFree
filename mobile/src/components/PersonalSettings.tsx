import React, { useEffect, useState } from "react";
import { Alert, Linking, Share, Text, TextInput, View } from "react-native";
import * as Speech from "expo-speech";
import { korea, type Place } from "../navigation/region";
import { load, save } from "../navigation/local";
import TrackImport from "./TrackImport";
import type { TrackSegment } from "../navigation/gpx";
import WalkingActivity from "./WalkingActivity";
import { Action } from "./Controls";

type Entry = { place: Place; nickname: string; note: string; url: string };
type PlaceList = { name: string; entries: Entry[]; color?: string };
type Report = {
  kind: string;
  latitude: number;
  longitude: number;
  time: string;
};
const body = { color: "#eee", fontSize: 15 };
const same = (a: Place, b: Place) =>
  a.latitude === b.latitude && a.longitude === b.longitude;
export default function PersonalSettings({
  places,
  onPick,
  onTrack,
}: {
  places: Place[];
  onPick: (p: Place) => void;
  onTrack: (track: TrackSegment) => void;
}) {
  const [lists, setLists] = useState<PlaceList[]>(() =>
    load("personal-lists", []),
  );
  const [active, setActive] = useState("");
  const [name, setName] = useState(""),
    [entryPlace, setEntryPlace] = useState<Place | null>(null);
  const [nick, setNick] = useState(""),
    [note, setNote] = useState(""),
    [url, setUrl] = useState("");
  const [importText, setImportText] = useState(""),
    [status, setStatus] = useState("");
  const [reports, setReports] = useState<Report[]>(() =>
    load("national-reports", []),
  );
  const [voices, setVoices] = useState<Speech.Voice[]>([]),
    [voice, setVoice] = useState(() => load("korean-voice", ""));
  useEffect(() => {
    let live = true;
    Speech.getAvailableVoicesAsync()
      .then((v) => {
        if (live) setVoices(v.filter((x) => x.language.startsWith("ko")));
      })
      .catch(() => {});
    return () => {
      live = false;
      void Speech.stop();
    };
  }, []);
  const list = lists.find((l) => l.name === active);
  function persist(next: PlaceList[]) {
    try {
      save("personal-lists", next);
      setLists(next);
      setStatus("저장했어요.");
      return true;
    } catch {
      setStatus("저장할 수 없어요.");
      return false;
    }
  }
  function edit(entries: Entry[]) {
    persist(lists.map((l) => (l.name === active ? { ...l, entries } : l)));
  }
  function chooseEntry(p: Place, entry?: Entry) {
    setEntryPlace(p);
    setNick(entry?.nickname ?? "");
    setNote(entry?.note ?? "");
    setUrl(entry?.url ?? "");
  }
  function reorder<T>(items: T[], index: number, delta: number) {
    const next = [...items],
      to = index + delta;
    if (to < 0 || to >= next.length) return items;
    [next[index], next[to]] = [next[to], next[index]];
    return next;
  }
  function importList() {
    try {
      const value: unknown = JSON.parse(importText);
      if (
        !value ||
        typeof value !== "object" ||
        !("name" in value) ||
        !("entries" in value)
      )
        throw Error();
      const v = value as PlaceList;
      if (
        typeof v.name !== "string" ||
        !v.name.trim() ||
        v.name.length > 100 ||
        !Array.isArray(v.entries) ||
        v.entries.length > 1000
      )
        throw Error();
      for (const e of v.entries) {
        if (
          !e ||
          !e.place ||
          typeof e.place.name !== "string" ||
          e.place.name.length > 160 ||
          !korea(e.place)
        )
          throw Error();
        if (
          ![e.nickname, e.note, e.url].every(
            (x) => typeof x === "string" && x.length <= 2048,
          )
        )
          throw Error();
      }
      const name = v.name.trim();
      if (lists.some((l) => l.name === name)) {
        setStatus(
          "같은 이름의 리스트가 있어요. 기존 이름을 바꾼 뒤 가져와 주세요.",
        );
        return;
      }
      const entries = v.entries.map((e) => ({
        place: {
          name: e.place.name,
          latitude: e.place.latitude,
          longitude: e.place.longitude,
        },
        nickname: e.nickname,
        note: e.note,
        url: e.url,
      }));
      if (persist([...lists, { name, entries }])) {
        setActive(name);
        setImportText("");
      }
    } catch {
      setStatus("터널프리에서 공유한 리스트 JSON을 붙여 넣어 주세요.");
    }
  }
  function input(
    label: string,
    value: string,
    update: (v: string) => void,
    multiline = false,
  ) {
    return (
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor="#aab1bc"
        style={{
          ...body,
          padding: 10,
          backgroundColor: "#343840",
          minHeight: 44,
        }}
        value={value}
        onChangeText={update}
        multiline={multiline}
      />
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Text style={body}>내 장소 리스트</Text>
      {input("리스트 이름", name, setName)}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Action
          text="리스트 만들기"
          onPress={() => {
            const title = name.trim();
            if (!title || lists.some((l) => l.name === title)) {
              setStatus("새 리스트 이름을 입력해 주세요.");
              return;
            }
            if (persist([...lists, { name: title, entries: [] }])) {
              setActive(title);
              setName("");
              setEntryPlace(null);
            }
          }}
        />
        {list && (
          <Action
            text="선택한 리스트 이름 변경"
            onPress={() => {
              const title = name.trim();
              if (!title || lists.some((l) => l.name === title)) {
                setStatus("새 리스트 이름을 입력해 주세요.");
                return;
              }
              if (
                persist(
                  lists.map((l) => (l === list ? { ...l, name: title } : l)),
                )
              ) {
                setActive(title);
                setName("");
              }
            }}
          />
        )}
      </View>
      {lists.map((l, i) => (
        <View key={l.name}>
          <Action
            text={l.name + " · " + l.entries.length + "곳"}
            selected={l.name === active}
            onPress={() => {
              setActive(l.name);
              setEntryPlace(null);
            }}
          />
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Action
              text="위로"
              disabled={i === 0}
              onPress={() => persist(reorder(lists, i, -1))}
            />
            <Action
              text="아래로"
              disabled={i === lists.length - 1}
              onPress={() => persist(reorder(lists, i, 1))}
            />
          </View>
        </View>
      ))}
      {list && (
        <>
          <Text style={[body, { color: list.color ?? "#73aaff" }]}>
            {list.name}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {[
              ["파랑", "#73aaff"],
              ["초록", "#49d69d"],
              ["보라", "#bc93ff"],
              ["노랑", "#f4cc60"],
            ].map(([label, color]) => (
              <Action
                key={color}
                text={label}
                selected={list.color === color}
                onPress={() =>
                  persist(lists.map((l) => (l === list ? { ...l, color } : l)))
                }
              />
            ))}
          </View>
          {list.entries.map((e, i) => (
            <View key={i} style={{ gap: 5 }}>
              <Action
                text={e.nickname || e.place.name}
                onPress={() => onPick(e.place)}
              />
              <Text style={body}>
                {[e.place.name, e.note].filter(Boolean).join(" · ")}
              </Text>
              {/^https?:\/\//i.test(e.url) && (
                <Action
                  text="관련 링크 열기"
                  onPress={() =>
                    void Linking.openURL(e.url).catch(() =>
                      setStatus("링크를 열 수 없어요."),
                    )
                  }
                />
              )}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Action
                  text="메모 수정"
                  onPress={() => chooseEntry(e.place, e)}
                />
                <Action
                  text="앞으로"
                  disabled={i === 0}
                  onPress={() => edit(reorder(list.entries, i, -1))}
                />
                <Action
                  text="뒤로"
                  disabled={i === list.entries.length - 1}
                  onPress={() => edit(reorder(list.entries, i, 1))}
                />
                <Action
                  text="리스트에서 빼기"
                  onPress={() => edit(list.entries.filter((_, j) => j !== i))}
                />
              </View>
            </View>
          ))}
          <Text style={body}>즐겨찾기에서 추가할 장소</Text>
          {places.map((p, i) => (
            <Action
              key={i}
              text={p.name}
              selected={!!entryPlace && same(entryPlace, p)}
              onPress={() =>
                chooseEntry(
                  p,
                  list.entries.find((e) => same(e.place, p)),
                )
              }
            />
          ))}
          {entryPlace && (
            <>
              <Text style={body}>{entryPlace.name}</Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {["집", "회사", "학교"].map((v) => (
                  <Action key={v} text={v} onPress={() => setNick(v)} />
                ))}
              </View>
              {input("장소 별명", nick, setNick)}
              {input("장소 메모", note, setNote, true)}
              {input("관련 URL", url, setUrl)}
              <Action
                text="장소와 메모 저장"
                onPress={() => {
                  const e = {
                    place: entryPlace,
                    nickname: nick.trim(),
                    note: note.trim(),
                    url: url.trim(),
                  };
                  const index = list.entries.findIndex((x) =>
                    same(x.place, entryPlace),
                  );
                  edit(
                    index < 0
                      ? [...list.entries, e]
                      : list.entries.map((x, i) => (i === index ? e : x)),
                  );
                  setEntryPlace(null);
                }}
              />
            </>
          )}
          <Action
            text="리스트 공유"
            onPress={() =>
              void Share.share({
                message: JSON.stringify(list, null, 2),
              }).catch(() => setStatus("공유할 수 없어요."))
            }
          />
          <Action
            text="선택한 리스트 삭제"
            onPress={() =>
              Alert.alert(list.name + " 리스트를 삭제할까요?", undefined, [
                { text: "취소" },
                {
                  text: "삭제",
                  style: "destructive",
                  onPress: () => {
                    if (persist(lists.filter((l) => l !== list))) {
                      setActive("");
                      setEntryPlace(null);
                    }
                  },
                },
              ])
            }
          />
        </>
      )}
      {input("공유받은 리스트 JSON", importText, setImportText, true)}
      <Action text="리스트 가져오기" onPress={importList} />
      <Text style={body}>기기에 저장한 신고 {reports.length}건</Text>
      {reports
        .slice(-30)
        .reverse()
        .map((r, i) => (
          <View key={r.time + i}>
            <Action
              text={r.kind}
              onPress={() => onPick({ ...r, name: r.kind })}
            />
            <Text style={body}>{new Date(r.time).toLocaleString("ko-KR")}</Text>
          </View>
        ))}
      {!!reports.length && (
        <>
          <Action
            text="신고 기록 공유"
            onPress={() =>
              void Share.share({
                message: JSON.stringify(reports, null, 2),
              }).catch(() => setStatus("공유할 수 없어요."))
            }
          />
          <Action
            text="신고 기록 삭제"
            onPress={() =>
              Alert.alert("기기의 신고 기록을 모두 삭제할까요?", undefined, [
                { text: "취소" },
                {
                  text: "삭제",
                  style: "destructive",
                  onPress: () => {
                    try {
                      save("national-reports", []);
                      setReports([]);
                    } catch {
                      setStatus("삭제할 수 없어요.");
                    }
                  },
                },
              ])
            }
          />
        </>
      )}
      <TrackImport onTrack={onTrack} />
      <WalkingActivity />
      <Text style={body}>음성 명령 예시</Text>
      <Text style={body}>
        서울역으로 가줘 · 터널 피해서 · 첫 번째 · 경로 비교 · 내 위치 · 안내
        종료
      </Text>
      <Text style={body}>한국어 안내 목소리</Text>
      {!voices.length && (
        <Text style={body}>아이폰의 기본 한국어 목소리를 사용해요.</Text>
      )}
      {voices.map((v) => (
        <Action
          key={v.identifier}
          text={v.name}
          selected={voice === v.identifier}
          onPress={() => {
            try {
              save("korean-voice", v.identifier);
              setVoice(v.identifier);
              void Speech.stop()
                .then(() =>
                  Speech.speak("잠시 후 우회전하세요.", {
                    language: "ko-KR",
                    voice: v.identifier,
                  }),
                )
                .catch(() => setStatus("음성을 재생할 수 없어요."));
            } catch {
              setStatus("목소리를 저장할 수 없어요.");
            }
          }}
        />
      ))}
      {!!status && (
        <Text accessibilityLiveRegion="polite" style={body}>
          {status}
        </Text>
      )}
    </View>
  );
}
