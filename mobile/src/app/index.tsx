import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Share,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  ActivityIndicator,
} from "react-native";
import PhoneMap, { type PhoneMapHandle } from "../components/PhoneMap";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { exportGpx, type TrackSegment } from "../navigation/gpx";
import PersonalSettings from "../components/PersonalSettings";
import HomePanel from "../components/HomePanel";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import JourneyHelp from "../components/JourneyHelp";
import JourneyAssistant from "../components/JourneyAssistant";
import {
  JourneyOptions,
  RouteComparison,
  RouteRecommendation,
  TunnelApproach,
  GpsWaiting,
  journeyStyles,
} from "../components/JourneyScreens";
import {
  previewOrigin,
  previewDestination,
  previewSettings,
  pointAt,
  tunnelNotice,
  type JourneySettings,
} from "../navigation/experience";
import {
  usePreviewGps,
  type PreviewPosition,
} from "../navigation/usePreviewGps";
import { Action, Back, Icon } from "../components/Controls";
import { useVoice } from "../components/useVoice";
import { interpret } from "../navigation/commands";
import { answerJourneyQuestion } from "../navigation/assistant";
import {
  parkingAtDestination,
  parkingLabel,
  type ParkingView,
} from "../navigation/parking";
import { placeKey } from "../navigation/placeNames";
import { national } from "../navigation/store";
import {
  project,
  labels,
  limits,
  type Route,
  type Mode,
} from "../navigation/national";
import {
  KOREA,
  region,
  tileOf,
  distance,
  korea,
  meters,
  type Point,
  type Place,
} from "../navigation/region";
import { isNight } from "../navigation/preferences";
import { useGps } from "../navigation/useGps";
import { load, save } from "../navigation/local";

type Sheet =
  | "scenes"
  | "assistant"
  | "recommend"
  | "routeTools"
  | "via"
  | "manage"
  | "origin"
  | "destination"
  | "parking"
  | "saved"
  | "options"
  | "help"
  | "report"
  | null;
type Settings = JourneySettings;
const defaults: Settings = {
  mode: "walk",
  policy: 0,
  night: true,
  budget: null,
  voice: true,
  surfaceParking: true,
};
const mins = (s: number) => Math.max(1, Math.round(s / 60));
const same = (a: Point, b: Point) => distance(a, b) < 15;
const pairs = (places: Place[], p: Place) => [
  p,
  ...places.filter((x) => x.name !== p.name || !same(x, p)),
];
const common = [
  {
    name: "서울역",
    latitude: 37.5547,
    longitude: 126.9707,
    category: "서울 · 역",
  },
  {
    name: "부산역",
    latitude: 35.1153,
    longitude: 129.0412,
    category: "부산 · 역",
  },
  {
    name: "제주국제공항",
    latitude: 33.5065,
    longitude: 126.4932,
    category: "제주 · 공항",
  },
];
function displayPoints(r: Route) {
  // Keep the full geometry for guidance. Limit the points passed across the native view boundary.
  const step = Math.max(1, Math.ceil(r.points.length / 6500));
  return r.points.filter((_, i) => i % step === 0 || i === r.points.length - 1);
}
export default function Home() {
  const [preview, setPreview] = useState<PreviewPosition | null>(null);
  const realGps = useGps(!preview),
    testGps = usePreviewGps(preview);
  const gp = testGps
    ? { ...testGps, retry: () => setPreview((p) => p && { ...p, lost: false }) }
    : realGps;
  const previewOriginal = useRef<Settings | null>(null),
    sceneToken = useRef(0);
  const map = useRef<PhoneMapHandle>(null),
    insets = useSafeAreaInsets(),
    { height } = useWindowDimensions();
  const [prefs, setPrefs] = useState<Settings>(() => ({
    ...defaults,
    ...load("national-options", defaults),
  }));
  const [darkMap, setDarkMap] = useState(() => load("dark-map", true));
  const [large, setLarge] = useState(() => load("large-map", false));
  const [cycle, setCycle] = useState(() => load("cycle-layer", false)),
    [pathsLayer, setPathsLayer] = useState(() => load("paths-layer", false));
  const [pins, setPins] = useState(() => load("saved-pins", true));
  const [recentPins, setRecentPins] = useState(() =>
    load("recent-pins", false),
  );
  const [startSearch, setStartSearch] = useState(() =>
    load("start-search", false),
  );
  const [via, setVia] = useState<Place[]>([]);
  const [routeName, setRouteName] = useState("");
  type Trip = {
    name: string;
    start: Place;
    end: Place;
    via?: Place[];
    prefs: Settings;
  };
  const [trips, setTrips] = useState<Trip[]>(() => load("my-trips", []));
  function persist<T>(key: string, value: T, update: (v: T) => void) {
    try {
      save(key, value);
      update(value);
    } catch {
      Alert.alert("변경 사항을 저장하지 못했어요.");
    }
  }
  const [autoReroute, setAutoReroute] = useState(() =>
    load("auto-reroute", true),
  );
  const [rerouting, setRerouting] = useState(false);
  const offSince = useRef(0),
    lastReroute = useRef(0);
  const [detail, setDetail] = useState(false);
  const [track, setTrack] = useState<TrackSegment | null>(null),
    [trackFollow, setTrackFollow] = useState(false);
  const [expandedHome, setExpandedHome] = useState(false);
  const [nearbyPlaces, setNearbyPlaces] = useState<Place[]>([]);
  const [district, setDistrict] = useState("");
  const centeredOnce = useRef(false);
  const onNearbyPlaces = React.useCallback((items: Place[]) => {
    setNearbyPlaces(items.filter((p) => !/^\d+동$/.test(p.name)));
  }, []);
  const [sheet, setSheet] = useState<Sheet>(startSearch ? "destination" : null),
    [query, setQuery] = useState(""),
    [refreshSearch, setRefreshSearch] = useState(0),
    [hits, setHits] = useState<Place[]>([]),
    [lookup, setLookup] = useState(false),
    [searchHint, setSearchHint] = useState("");
  const [parkingOrigin, setParkingOrigin] = useState<Point | null>(null);
  const [parkingView, setParkingView] = useState<ParkingView>("surface");
  const [parkingTrip, setParkingTrip] = useState<{
    lot: Place;
    destination: Place;
  } | null>(null);
  const [parkingTip, setParkingTip] =
    useState<ReturnType<typeof parkingAtDestination>>(null);
  const [assistantExchange, setAssistantExchange] = useState<{
    question: string;
    reply: string;
  } | null>(null);
  const [start, setStart] = useState<Place | null>(null),
    [end, setEnd] = useState<Place | null>(null);
  const [routes, setRoutes] = useState<{
      fast: Route | null;
      avoid: Route | null;
    } | null>(null),
    [choice, setChoice] = useState<"fast" | "avoid">("avoid"),
    [busy, setBusy] = useState(false);
  const route = routes?.[choice] ?? null,
    other = routes?.[choice === "fast" ? "avoid" : "fast"] ?? null;
  const line = React.useMemo(
      () => (route ? displayPoints(route) : []),
      [route],
    ),
    alt = React.useMemo(
      () => (other && other !== route ? displayPoints(other) : []),
      [other, route],
    );
  const [navigating, setNavigating] = useState(false),
    [follow, setFollow] = useState(true),
    [message, setMessage] = useState(""),
    [said, setSaid] = useState("");
  const originalDestination =
    parkingTrip && end && same(parkingTrip.lot, end)
      ? parkingTrip.destination
      : null;
  const parkingTarget =
    end &&
    routes &&
    !navigating &&
    prefs.mode === "drive" &&
    !originalDestination &&
    prefs.surfaceParking !== false
      ? end
      : null;
  useEffect(() => {
    setParkingTip(null);
    if (!parkingTarget) return;
    let active = true;
    void national
      .parkingNearby(parkingTarget)
      .then((results) => {
        if (active) setParkingTip(parkingAtDestination(parkingTarget, results));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [parkingTarget]);
  const [recent, setRecent] = useState<Place[]>(() =>
      load("national-recent", []),
    ),
    [saved, setSaved] = useState<Place[]>(() => load("national-saved", [])),
    [help, setHelp] = useState("불안해요");
  const intent = useRef(0),
    token = useRef(0),
    searchToken = useRef(0),
    atRef = useRef(0),
    spoken = useRef(new Set<string>()),
    lastView = useRef<number>(0);
  const tracking = React.useMemo(
    () =>
      navigating && route && gp.fix
        ? project(gp.fix, route, atRef.current)
        : null,
    [gp.fix, route, navigating],
  );
  const at = tracking?.at ?? 0,
    off = !!tracking && tracking.away > (prefs.mode === "walk" ? 45 : 75),
    left = Math.max(0, (route?.length ?? 0) - at),
    turn = route?.turns.find((t) => t.at > at + 9),
    tunnel = route?.tunnels.find((t) => t.end >= at);
  const nearStart = !!(
    navigating &&
    gp.fix &&
    route &&
    at < 35 &&
    distance(gp.fix, route.points[0]) > 55
  );
  const voice = useVoice(
    (text) => {
      if (sheet === "assistant") askAssistant(text, true);
      else void handleCommand(text);
    },
    (t) => {
      setSaid(t);
    },
  );
  const origin = start ?? (gp.fresh ? gp.fix : null);
  function tell(t: string) {
    setMessage(t);
  }
  function dismiss() {
    if (sheet === "assistant") void voice.cancel();
    intent.current++;
    Keyboard.dismiss();
    searchToken.current++;
    setSheet(null);
    setLookup(false);
    setQuery("");
    setSearchHint("");
  }
  function open(
    s: Sheet,
    q = "",
    parkingPoint: Point | null = null,
    parkingFilter?: ParkingView,
  ) {
    if (s === "parking") {
      setParkingOrigin(parkingPoint);
      setParkingView(
        parkingFilter ?? (prefs.surfaceParking === false ? "all" : "surface"),
      );
    }
    if (s === "assistant") {
      setAssistantExchange(null);
      setSaid("");
    } else if (sheet === "assistant") void voice.cancel();
    intent.current++;
    Keyboard.dismiss();
    searchToken.current++;
    setLookup(false);
    setQuery(q);
    setHits([]);
    setSearchHint("");
    setSheet(s);
  }
  function resetRoute() {
    token.current++;
    offSince.current = 0;
    lastReroute.current = 0;
    setRerouting(false);
    setBusy(false);
    setRoutes(null);
    setDetail(false);
    setNavigating(false);
    setMessage("");
    atRef.current = 0;
    spoken.current.clear();
    void Speech.stop();
  }
  function option(p: Partial<Settings>) {
    if (p.mode !== undefined || p.policy !== undefined || p.night !== undefined)
      resetRoute();
    setPrefs((old) => ({ ...old, ...p }));
  }
  useEffect(() => {
    if (preview) return;
    try {
      save("national-options", prefs);
    } catch {}
  }, [prefs, !!preview]);
  useEffect(
    () => () => {
      token.current++;
      searchToken.current++;
      void Speech.stop();
    },
    [],
  );
  function move(p: Point, delta = 0.018) {
    if (korea(p)) {
      lastView.current = Date.now();
      map.current?.animateToRegion(region(p, delta), 300);
    }
  }
  function allKorea() {
    setFollow(false);
    lastView.current = Date.now();
    map.current?.animateToRegion(KOREA, 400);
  }
  const home = !navigating && !end && !start;
  const districtKey =
    gp.fix && gp.inside
      ? Math.round(gp.fix.latitude * 1000) +
        "," +
        Math.round(gp.fix.longitude * 1000)
      : "";
  useEffect(() => {
    if (!gp.fix || !gp.inside || preview) return;
    let active = true;
    Location.reverseGeocodeAsync(gp.fix)
      .then((rows) => {
        if (!active || !rows[0]) return;
        const r = rows[0];
        setDistrict(
          [r.city, r.district].filter(Boolean).join(" ") ||
            r.region ||
            "내 주변",
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [districtKey]);
  useEffect(() => {
    if (!gp.fresh || !gp.fix || centeredOnce.current || !home) return;
    centeredOnce.current = true;
    move(gp.fix, 0.0045);
  }, [gp.fresh, gp.fix, home]);
  const viewport = useRef(KOREA);
  const onViewport = React.useCallback((r: typeof KOREA) => {
    viewport.current = r;
  }, []);
  const pendingLocation = useRef(false);
  useEffect(() => {
    if (pendingLocation.current && gp.fresh && gp.fix) {
      pendingLocation.current = false;
      setFollow(true);
      centeredOnce.current = true;
      move(gp.fix, 0.0045);
    }
  }, [gp.fresh, gp.fix]);
  function myPosition() {
    if (gp.fix && gp.fresh) {
      setFollow(true);
      centeredOnce.current = true;
      move(gp.fix, 0.0045);
    } else {
      pendingLocation.current = true;
      tell("현재 위치를 다시 확인하고 있어요.");
      gp.retry();
    }
  }
  function pick(p: Place, kind = sheet) {
    setTrack(null);
    setTrackFollow(false);
    if (!korea(p)) {
      setSearchHint("대한민국 내 지점을 선택해 주세요.");
      return;
    }
    const remaining =
      navigating && route
        ? via.filter(
            (_, i) => (route.viaOffsets?.[i] ?? 0) > atRef.current + 15,
          )
        : via;
    if (navigating) {
      setStart(null);
      setVia(remaining);
    }
    resetRoute();
    if (kind === "via")
      setVia(remaining.length < 5 ? [...remaining, p] : remaining);
    else if (kind === "origin") setStart(p);
    else {
      setEnd(p);
      setParkingTrip(null);
    }
    const list = pairs(recent, p).slice(0, 12);
    setRecent(list);
    try {
      save("national-recent", list);
    } catch {}
    dismiss();
    move(p);
    if (kind !== "via" && kind !== "origin" && !p.parkingKind) {
      const selection = intent.current;
      void national
        .details(p)
        .then((detail) => {
          if (intent.current === selection && detail) setEnd(detail);
        })
        .catch(() => {});
    }
  }
  function pickParking(lot: Place) {
    const destination = parkingOrigin ? null : (originalDestination ?? end);
    const from = navigating ? (gp.fresh ? gp.fix : null) : origin;
    const remaining =
      navigating && route
        ? via.filter(
            (_, i) => (route.viaOffsets?.[i] ?? 0) > atRef.current + 15,
          )
        : via;
    pick(lot, "destination");
    if (destination && !same(destination, lot))
      setParkingTrip({ lot, destination });
    setPrefs((old) => ({ ...old, mode: "drive" }));
    void plan({ mode: "drive" }, lot, from, remaining);
  }
  function walkFromParking() {
    if (!end || !originalDestination) return;
    const from =
      gp.fresh && gp.fix && distance(gp.fix, end) < 120 ? gp.fix : end;
    pick(originalDestination, "destination");
    setStart(from === end ? end : null);
    setVia([]);
    setPrefs((old) => ({ ...old, mode: "walk" }));
    void plan({ mode: "walk" }, originalDestination, from, []);
  }
  function bookmark() {
    if (!end) return;
    const exists = saved.some((p) => p.name === end.name && same(p, end));
    const list = exists
      ? saved.filter((p) => !(p.name === end.name && same(p, end)))
      : pairs(saved, end);
    setSaved(list);
    try {
      save("national-saved", list);
    } catch {
      tell("이 기기에 저장하지 못했어요.");
    }
  }
  const search =
    sheet === "via" ||
    sheet === "origin" ||
    sheet === "destination" ||
    sheet === "parking" ||
    sheet === "saved";
  useEffect(() => {
    if (!search) return;
    const id = ++searchToken.current;
    let live = true;
    if (sheet === "saved") {
      setHits(saved);
      setLookup(false);
      return;
    }
    if (!query.trim() && sheet !== "parking") {
      setHits(recent.length ? recent : common);
      setLookup(false);
      return;
    }
    setLookup(true);
    setSearchHint("");
    const timer = setTimeout(async () => {
      try {
        const near = gp.inside ? gp.fix : null;
        const center = parkingOrigin || originalDestination || end || near;
        const data =
          sheet === "parking"
            ? center
              ? await national.parking(center, parkingView)
              : []
            : await placeResults(query, near);
        if (live && id === searchToken.current) {
          const results =
            sheet === "parking"
              ? data.filter((p) => p.name.includes(query.trim()))
              : data;
          setHits(results);
          setSearchHint(
            results.length
              ? ""
              : sheet === "parking"
                ? !center
                  ? "목적지를 고르거나 현재 위치를 확인해 주세요."
                  : parkingView === "surface"
                    ? "반경 3.5km 이내에 조건과 일치하는 지도상 지상 주차장이 없어요. 모든 유형에서 다른 후보를 확인할 수 있어요."
                    : "반경 3.5km 이내에 일치하는 등록 주차장이 없어요."
                : "수록 장소가 없어요. 주소로 찾거나 지도에서 길게 눌러 주세요.",
          );
        }
      } catch {
        if (live && id === searchToken.current) {
          setHits([]);
          setSearchHint("검색 자료를 불러오지 못했어요. 다시 입력해 주세요.");
        }
      } finally {
        if (live && id === searchToken.current) setLookup(false);
      }
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [
    sheet,
    query,
    recent,
    saved,
    end,
    refreshSearch,
    parkingOrigin,
    parkingView,
    originalDestination,
  ]); // A GPS tick should not interrupt typing.
  const categories = [
    "카페",
    "음식점",
    "병원",
    "의원",
    "약국",
    "주유소",
    "전기차 충전소",
    "편의점",
    "버스정류장",
    "역",
    "공원",
    "주차장",
  ];
  async function placeResults(input: string, near: Point | null) {
    const q = input.trim();
    const category = categories.find((c) => q === c || q.endsWith(" " + c));
    if (!category) return national.search(q, near);
    const regionName = q.slice(0, q.length - category.length).trim();
    if (!regionName)
      return national.discover(viewport.current, viewport.current, category);
    const regions = await national.search(regionName, near);
    const area = regions.find(
      (p) => p.category === "지역" && p.name === regionName,
    );
    return area
      ? national.discover(
          area,
          { latitudeDelta: 0.04, longitudeDelta: 0.05 },
          category,
        )
      : national.search(q, near);
  }
  async function address() {
    const id = ++searchToken.current;
    setLookup(true);
    try {
      const results = await Location.geocodeAsync("대한민국 " + query.trim());
      if (id !== searchToken.current) return;
      const sorted = results.filter(korea).map((p, i) => ({
        ...p,
        name: query.trim(),
        category: "주소 검색 · " + (i + 1),
      }));
      setHits(sorted);
      setSearchHint(sorted.length ? "" : "국내 주소를 찾지 못했어요.");
    } catch {
      if (id === searchToken.current)
        setSearchHint(
          "주소 검색에 연결하지 못했어요. 장소명 검색을 이용해 주세요.",
        );
    } finally {
      if (id === searchToken.current) setLookup(false);
    }
  }
  function fit(r: Route) {
    lastView.current = Date.now();
    map.current?.fitToCoordinates(displayPoints(r), {
      edgePadding: { left: 35, right: 65, top: 132, bottom: 48 },
      animated: true,
    });
  }
  async function plan(
    overrides: Partial<Settings> = {},
    dest = end,
    from: Point | null = origin,
    stops: Place[] = via,
  ) {
    const attempt = token.current;
    if (!dest) {
      open("destination");
      return;
    }
    if (!from && !start && gp.inside) {
      try {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (
          korea(loc.coords) &&
          (loc.coords.accuracy ?? -1) >= 0 &&
          (loc.coords.accuracy ?? 999) <= 45 &&
          Date.now() - loc.timestamp < 20000
        ) {
          from = loc.coords;
          gp.retry();
        }
      } catch {}
    }
    if (attempt !== token.current) return;
    if (!from) {
      tell("GPS가 준비되면 내 위치를 사용하거나 출발지를 선택해 주세요.");
      open("origin");
      return;
    }
    if (!korea(from) || !korea(dest)) {
      tell("대한민국 내 출발지와 목적지를 선택해 주세요.");
      return;
    }
    resetRoute();
    dismiss();
    if (!stops.length && distance(from, dest) < 25) {
      tell("출발지와 목적지가 가까워요.");
      return;
    }
    const id = token.current,
      cfg = { ...prefs, ...overrides };
    setBusy(true);
    setFollow(false);
    const cancelled = () => id !== token.current;
    try {
      const cap =
        limits[cfg.policy] * (cfg.night && isNight(from, Date.now()) ? 0.7 : 1);
      const fast = await national.itinerary(
        from,
        dest,
        cfg.mode,
        Infinity,
        cancelled,
        stops,
      );
      if (cancelled()) return;
      let avoid: Route | null = null;
      if (fast)
        avoid = fast.tunnels.every((t) => t.length <= cap)
          ? fast
          : await national.itinerary(
              from,
              dest,
              cfg.mode,
              cap,
              cancelled,
              stops,
            );
      if (cancelled()) return;
      if (!fast) {
        tell(
          "연결된 " +
            (cfg.mode === "walk" ? "도보" : "운전") +
            " 도로를 찾지 못했어요. 출발·도착 지점 또는 이동수단을 바꿔 보세요.",
        );
        return;
      }
      setRoutes({ fast, avoid });
      setChoice(avoid ? "avoid" : "fast");
      fit(avoid || fast);
      tell(
        !avoid
          ? "이 조건으로 피하는 길이 없어요. 최속 경로의 터널을 확인해 주세요."
          : cfg.budget !== null &&
              avoid.seconds - fast.seconds > cfg.budget * 60
            ? "회피 경로가 허용 추가 시간 " +
              cfg.budget +
              "분을 넘어요. 두 길을 비교해 주세요."
            : "",
      );
      return { fast, avoid };
    } catch {
      if (!cancelled())
        tell(
          "전국 경로 자료를 읽지 못했어요. 그램 연결을 확인하고 다시 시도해 주세요.",
        );
    } finally {
      if (!cancelled()) setBusy(false);
    }
  }
  function begin() {
    if (!route || !end) {
      tell("먼저 경로를 찾아 주세요.");
      return;
    }
    if (!gp.fresh || !gp.fix) {
      tell(
        "현재 GPS를 다시 확인 중이에요. 위치가 잡히면 안내 시작을 눌러 주세요.",
      );
      gp.retry();
      return;
    }
    if (distance(gp.fix, route.points[0]) > 500) {
      tell(
        "지정한 출발지와 현재 위치가 달라요. 내 위치 출발로 바꿔 경로를 찾아 주세요.",
      );
      return;
    }
    setFollow(true);
    atRef.current = 0;
    spoken.current.clear();
    setNavigating(true);
    dismiss();
    setMessage("");
    move(gp.fix, 0.007);
  }
  function report(kind: string) {
    if (preview) {
      tell("화면 확인용 위치는 실제 신고 기록에 저장하지 않아요.");
      dismiss();
      return;
    }
    if (!gp.fresh || !gp.fix) {
      setMessage("신고하려면 현재 위치가 필요해요.");
      return;
    }
    try {
      const items = load<object[]>("national-reports", []);
      save("national-reports", [
        ...items,
        {
          kind,
          latitude: gp.fix.latitude,
          longitude: gp.fix.longitude,
          time: new Date().toISOString(),
        },
      ]);
      dismiss();
      tell("현재 위치와 신고 내용을 이 기기에 저장했어요.");
    } catch {
      tell("저장하지 못했어요.");
    }
  }
  function exitPreview() {
    sceneToken.current++;
    resetRoute();
    setPreview(null);
    setStart(null);
    setEnd(null);
    setVia([]);
    setTrack(null);
    if (previewOriginal.current) setPrefs(previewOriginal.current);
    previewOriginal.current = null;
    centeredOnce.current = false;
    dismiss();
    realGps.retry();
  }
  async function scene(
    which: "options" | "compare" | "recommend" | "tunnel" | "help" | "gps",
  ) {
    const id = ++sceneToken.current;
    if (!previewOriginal.current) previewOriginal.current = prefs;
    resetRoute();
    setTrack(null);
    setTrackFollow(false);
    setVia([]);
    setPreview({ ...previewOrigin, heading: 0 });
    setPrefs(previewSettings);
    setStart(previewOrigin);
    setEnd(previewDestination);
    setDistrict("건양대 메디컬캠퍼스 근처");
    if (which === "options") {
      open("options");
      return;
    }
    const result = await plan(
      previewSettings,
      previewDestination,
      previewOrigin,
      [],
    );
    if (id !== sceneToken.current || !result) return;
    if (which === "compare") return;
    if (which === "recommend") {
      open("recommend");
      return;
    }
    // Never invent a tunnel. Move the explicit test location onto the computed ordinary route.
    const r = result.fast;
    const t = r.tunnels.find((t) => t.name.includes("도솔")) ?? r.tunnels[0];
    if (!t) {
      tell("이 경로에 등록된 터널이 없어 진입 화면을 열 수 없어요.");
      return;
    }
    const offset = Math.max(0, t.at - 350),
      p = pointAt(r, offset);
    atRef.current = offset;
    spoken.current.clear();
    setChoice("fast");
    setNavigating(true);
    setFollow(true);
    setPreview({ ...p, lost: which === "gps" });
    move(p, 0.009);
    if (which === "help") {
      setHelp("불안해요");
      open("help");
    }
  }
  async function avoidNow() {
    if (rerouting) return;
    if (!gp.fresh || !gp.fix || !end) {
      tell("현재 위치를 확인한 뒤 경로를 다시 찾을 수 있어요.");
      return;
    }
    const id = ++token.current,
      from = gp.fix,
      dest = end,
      wasNavigating = navigating;
    const cancelled = () => id !== token.current;
    const remaining = route
      ? via.filter((_, i) => (route.viaOffsets?.[i] ?? 0) > atRef.current + 15)
      : via;
    setRerouting(true);
    dismiss();
    tell("현재 위치에서 터널 없는 길을 찾고 있어요.");
    try {
      const avoid = await national.itinerary(
        from,
        dest,
        prefs.mode,
        0,
        cancelled,
        remaining,
      );
      if (cancelled()) return;
      if (!avoid) {
        tell(
          "현재 도로에서 연결되는 회피 경로가 없어요. 기존 안내를 유지해요.",
        );
        return;
      }
      const fast = await national.itinerary(
        from,
        dest,
        prefs.mode,
        Infinity,
        cancelled,
        remaining,
      );
      if (cancelled()) return;
      const current = latestGps.current;
      if (!current.fresh || !current.fix || distance(current.fix, from) > 120) {
        tell("위치가 바뀌었어요. 다시 경로를 확인해 주세요.");
        return;
      }
      atRef.current = 0;
      spoken.current.clear();
      offSince.current = 0;
      setPrefs((p) => ({ ...p, policy: 0 }));
      setStart(null);
      setVia(remaining);
      setRoutes({ fast: fast ?? avoid, avoid });
      setChoice("avoid");
      setNavigating(wasNavigating);
      setFollow(true);
      if (wasNavigating) move(current.fix, 0.009);
      else fit(avoid);
      tell("터널 없는 경로로 바꿨어요.");
    } catch {
      if (!cancelled()) tell("경로를 불러오지 못했어요. 기존 안내를 유지해요.");
    } finally {
      if (!cancelled()) setRerouting(false);
    }
  }
  async function handleCommand(raw: string) {
    setSaid("“" + raw + "”");
    const c = interpret(raw);
    const next: Partial<Settings> = {};
    if (c.mode) next.mode = c.mode;
    if (c.policy !== undefined) next.policy = c.policy;
    if (c.action === "choose") {
      const p = hits[c.index ?? 0];
      if (!search || !p) {
        tell("먼저 검색 결과를 열어 주세요.");
        return;
      }
      if (sheet === "parking") {
        pickParking(p);
        return;
      }
      const what = sheet;
      pick(p, what);
      if (what === "origin" && end) void plan({}, end, p);
      else if (what !== "origin" && what !== "via" && origin)
        void plan({}, p, origin);
      return;
    }
    if (c.action === "search" && c.query) {
      if (Object.keys(next).length) option(next);
      const kind =
        sheet === "via" ? "via" : sheet === "origin" ? "origin" : "destination";
      open(kind, c.query);
      const id = intent.current;
      try {
        const found = await national.search(c.query, gp.inside ? gp.fix : null);
        if (id !== intent.current) return;
        const exact = found.filter(
          (p) => placeKey(p.name) === placeKey(c.query!),
        );
        if (exact.length && exact.every((p) => distance(p, exact[0]) < 700)) {
          const p = exact[0];
          pick(p, kind);
          if (kind === "origin" && end) void plan(next, end, p);
          else if (kind === "destination" && origin) void plan(next, p, origin);
        } else if (found.length) {
          const text =
            "검색 결과에서 선택해 주세요. 마이크를 누르고 첫 번째처럼 말해도 돼요.";
          setSaid(text);
          if (prefs.voice)
            Speech.speak(text, {
              language: "ko-KR",
              voice: load("korean-voice", "") || undefined,
            });
        }
      } catch {
        setSearchHint("장소명을 다시 확인해 주세요.");
      }
      return;
    }
    switch (c.action) {
      case "policy":
      case "mode": {
        const o: Partial<Settings> =
          c.action === "policy" ? { policy: c.policy } : { mode: c.mode };
        option(o);
        dismiss();
        if (end && origin) void plan(o);
        break;
      }
      case "plan":
      case "compare":
        void plan();
        break;
      case "start":
        begin();
        break;
      case "stop":
        resetRoute();
        dismiss();
        tell("안내를 종료했어요.");
        break;
      case "locate":
        dismiss();
        myPosition();
        break;
      case "settings":
        open("options");
        break;
      case "help":
        setHelp("");
        open("help");
        break;
      case "report":
        open("report");
        break;
      case "parking":
        if (c.currentPositionParking && (!gp.fresh || !gp.fix)) {
          tell("현재 위치를 확인한 뒤 주변 주차장을 찾을 수 있어요.");
          gp.retry();
          break;
        }
        open(
          "parking",
          "",
          c.currentPositionParking ? gp.fix : null,
          c.surfaceParking ? "surface" : undefined,
        );
        break;
      case "back":
        dismiss();
        break;
      case "mute":
        option({ voice: false });
        void Speech.stop();
        break;
      case "unmute":
        option({ voice: true });
        break;
      default:
        setSaid(
          "“" +
            raw +
            "” · 장소명이나 “터널 피해서”, “안내 시작”처럼 말해 주세요.",
        );
    }
  }
  function askAssistant(question: string, spokenInput = false) {
    const clean = question.trim();
    if (!clean) return;
    setSaid("");
    let reply = answerJourneyQuestion(clean, {
      pair: routes,
      route,
      prefs,
      driving: navigating,
      progress: navigating && gp.fresh && !off && !nearStart ? at : null,
    });
    if (!reply) {
      const command = interpret(clean);
      if (
        command.action === "parking" &&
        command.currentPositionParking &&
        (!gp.fresh || !gp.fix)
      ) {
        gp.retry();
        reply =
          "현재 위치를 확인 중이에요. 위치가 잡히면 지상 주차장을 찾아볼 수 있어요.";
      } else if (
        ["search", "plan", "compare", "parking", "help", "settings"].includes(
          command.action,
        )
      ) {
        void handleCommand(clean);
        return;
      } else {
        reply =
          "경로 시간 차이, 추천 이유, 다음 터널, 지상 주차장이나 장소 검색을 요청해 보세요.";
      }
    }
    setAssistantExchange({ question: clean, reply });
    if (spokenInput && prefs.voice)
      Speech.speak(reply, {
        language: "ko-KR",
        voice: load("korean-voice", "") || undefined,
      });
  }
  useEffect(() => {
    if (!navigating || !tracking || !gp.fix || !gp.fresh || !route || !end)
      return;
    if (follow) move(gp.fix, prefs.mode === "walk" ? 0.0045 : 0.009);
    if (!off) {
      atRef.current = tracking.at;
      if (left < 28 && tracking.away < 35) {
        resetRoute();
        tell(
          originalDestination && distance(gp.fix, end) < 60
            ? "주차장 근처에 도착했어요. 주차한 뒤 도보 길찾기를 이어 갈 수 있어요."
            : distance(gp.fix, end) < 60
              ? "목적지에 도착했어요."
              : "도로 안내가 끝났어요. 목적지까지 " +
                meters(distance(gp.fix, end)) +
                " 남았어요.",
        );
      }
    }
  }, [navigating, gp.fix, gp.fresh, route, tracking, follow]);
  useEffect(() => {
    if (trackFollow && track && follow && gp.fresh && gp.fix)
      move(gp.fix, 0.0045);
  }, [trackFollow, track, follow, gp.fresh, gp.fix]);
  const latestGps = useRef(gp);
  latestGps.current = gp;
  useEffect(() => {
    if (
      !navigating ||
      !autoReroute ||
      !off ||
      !gp.fresh ||
      !gp.fix ||
      !route ||
      !end
    ) {
      offSince.current = 0;
      return;
    }
    if (!offSince.current) {
      offSince.current = gp.clock;
      return;
    }
    if (
      rerouting ||
      gp.clock - offSince.current < 8000 ||
      gp.clock - lastReroute.current < 30000
    )
      return;
    const id = ++token.current;
    const cancelled = () => token.current !== id;
    const from = gp.fix,
      dest = end;
    const remaining = via.filter(
      (_, i) => (route.viaOffsets?.[i] ?? 0) > atRef.current + 15,
    );
    lastReroute.current = gp.clock;
    setRerouting(true);
    void (async () => {
      try {
        const cap =
          limits[prefs.policy] *
          (prefs.night && isNight(from, Date.now()) ? 0.7 : 1);
        const fast = await national.itinerary(
          from,
          dest,
          prefs.mode,
          Infinity,
          cancelled,
          remaining,
        );
        if (cancelled()) return;
        const avoid =
          fast &&
          (fast.tunnels.every((t) => t.length <= cap)
            ? fast
            : await national.itinerary(
                from,
                dest,
                prefs.mode,
                cap,
                cancelled,
                remaining,
              ));
        if (cancelled()) return;
        const picked = choice === "fast" ? fast : avoid;
        if (!picked) {
          tell(
            "같은 회피 조건으로 새 경로를 찾지 못했어요. 경로 설정을 확인해 주세요.",
          );
          return;
        }
        const current = latestGps.current;
        if (
          !current.fresh ||
          !current.fix ||
          distance(current.fix, from) > 120
        ) {
          tell("위치가 바뀌어 경로를 다시 확인하고 있어요.");
          return;
        }
        atRef.current = 0;
        spoken.current.clear();
        offSince.current = 0;
        setStart(null);
        setVia(remaining);
        setRoutes({ fast, avoid });
        tell("현재 위치에서 경로를 다시 찾았어요.");
      } catch {
        if (!cancelled())
          tell("새 경로를 불러오지 못했어요. 잠시 후 다시 시도해요.");
      } finally {
        if (!cancelled()) setRerouting(false);
      }
    })();
  }, [
    navigating,
    autoReroute,
    off,
    gp.fresh,
    gp.fix,
    gp.clock,
    route,
    end,
    choice,
    prefs,
    rerouting,
  ]);
  useEffect(() => {
    if (
      !navigating ||
      !prefs.voice ||
      !gp.fresh ||
      !gp.active ||
      voice.phase !== "idle"
    )
      return;
    let key = "",
      text = "";
    if (nearStart) {
      key = "start";
      text = "경로 시작 지점으로 이동해 주세요.";
    } else if (off) {
      key = "off";
      text = "경로를 벗어났어요.";
    } else if (tunnel && tunnel.at > at && tunnel.at - at <= 500) {
      key = "t" + tunnel.at;
      text = "전방 " + tunnel.name + " 구간이에요.";
    } else if (tunnel && tunnel.at <= at && tunnel.end - tunnel.at >= 3000) {
      key = "within" + tunnel.at + Math.ceil((tunnel.end - at) / 1000);
      text = "출구까지 " + meters(tunnel.end - at) + " 남았어요.";
    } else if (turn && turn.at - at <= (prefs.mode === "walk" ? 55 : 150)) {
      key = "r" + turn.at;
      text = "잠시 후 " + turn.label;
    }
    if (key && !spoken.current.has(key)) {
      spoken.current.add(key);
      Speech.speak(text, {
        language: "ko-KR",
        voice: load("korean-voice", "") || undefined,
      });
    }
  }, [
    at,
    off,
    nearStart,
    turn,
    tunnel,
    navigating,
    gp.fresh,
    gp.active,
    prefs.voice,
    prefs.mode,
    voice.phase,
  ]);
  const micText =
    voice.phase === "listening"
      ? "듣는 중 · 완료"
      : voice.phase === "processing"
        ? "인식 중…"
        : voice.phase === "permission"
          ? "마이크 준비 중"
          : "음성 명령";
  const mic = () => void voice.toggle();
  const searchTitle =
    sheet === "via"
      ? "경유지 검색"
      : sheet === "origin"
        ? "출발지 검색"
        : sheet === "parking"
          ? "주변 주차장"
          : sheet === "saved"
            ? "저장한 장소"
            : "목적지 검색";
  const stay = (p: Point) =>
    gp.fix && gp.inside ? " · " + meters(distance(gp.fix, p)) : "";
  const guidance = !gp.fresh
    ? "GPS 신호 대기"
    : nearStart
      ? "경로 시작 지점으로 이동"
      : off
        ? "경로를 벗어났어요"
        : turn?.label || "목적지 방면";
  const entryNotice = tunnelNotice(route, at, gp.fresh, off || nearStart);
  const parkingCenter =
    parkingOrigin || originalDestination || end || (gp.inside ? gp.fix : null);
  const parkingActions = prefs.mode === "drive" && end && (
    <View style={s.parkingNote}>
      {originalDestination ? (
        <>
          <Text style={s.body}>
            주차 후 목적지 · {originalDestination.name}
          </Text>
          <Action
            text="주차 후 도보 길찾기"
            icon="figure.walk"
            onPress={walkFromParking}
          />
        </>
      ) : (
        <>
          {parkingTip && <Text style={s.small}>{parkingTip.text}</Text>}
          <Action
            text={
              parkingTip?.surface
                ? `지상 주차장 · 직선 ${meters(distance(end, parkingTip.surface))}`
                : "목적지 근처 지상 주차장"
            }
            icon="parkingsign.circle"
            onPress={() => open("parking", "", null, "surface")}
          />
        </>
      )}
    </View>
  );
  return (
    <View style={s.page}>
      <StatusBar style="light" />
      {!!preview && (
        <View style={[s.previewBar, { paddingTop: insets.top + 6 }]}>
          <Text style={s.previewText}>화면 확인 · 테스트 위치</Text>
          <Pressable accessibilityRole="button" onPress={() => open("scenes")}>
            <Text style={s.previewLink}>장면</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={exitPreview}>
            <Text style={s.previewLink}>종료</Text>
          </Pressable>
        </View>
      )}
      <View style={s.mapBox}>
        <PhoneMap
          ref={map}
          followOffset={navigating ? 0.23 : 0}
          initialRegion={KOREA}
          track={track?.points ?? []}
          cycle={cycle}
          pathsLayer={pathsLayer}
          onViewport={onViewport}
          dark={darkMap}
          large={large}
          markers={[...(pins ? saved : []), ...(recentPins ? recent : [])]}
          fix={gp.inside ? gp.fix : null}
          fresh={gp.fresh}
          heading={gp.heading}
          route={line}
          alternative={!navigating ? alt : []}
          start={start}
          destination={end}
          onPanDrag={() => {
            setFollow(false);
            centeredOnce.current = true;
          }}
          onPlace={(place) => {
            if (!navigating) pick(place, "destination");
          }}
          onNearby={onNearbyPlaces}
          onLongPress={(p) => {
            if (navigating) return;
            if (!korea(p)) {
              tell("대한민국 내 지점을 선택해 주세요.");
              return;
            }
            Alert.alert("지도에서 선택", "이 지점을 어디에 사용할까요?", [
              { text: "취소", style: "cancel" },
              {
                text: "출발지",
                onPress: () =>
                  pick({ ...p, name: "지도에서 고른 출발지" }, "origin"),
              },
              {
                text: "목적지",
                onPress: () =>
                  pick({ ...p, name: "지도에서 고른 목적지" }, "destination"),
              },
            ]);
          }}
        />
        {!gp.fix && home && (
          <View pointerEvents="none" style={s.locationWait}>
            <ActivityIndicator color="#5099ff" />
            <Text style={s.body}>{gp.status}</Text>
            <Text style={s.small}>위치를 받으면 주변 도로로 확대해요.</Text>
          </View>
        )}

        <View style={[s.top, { top: (preview ? 0 : insets.top) + 7 }]}>
          {navigating ? (
            <View style={{ gap: 9 }}>
              <View style={s.turn}>
                <Text style={s.light}>{end?.name} 방면</Text>
                <Text style={s.turnTitle}>{guidance}</Text>
                {gp.fresh && !off && !nearStart && (
                  <Text style={s.light}>
                    {meters(turn ? Math.max(0, turn.at - at) : left)} 앞
                  </Text>
                )}
              </View>
              {entryNotice && (
                <TunnelApproach
                  notice={entryNotice}
                  onAvoid={avoidNow}
                  onHelp={() => open("help")}
                />
              )}
              {!gp.fresh && <GpsWaiting onRetry={gp.retry} />}
              {!!message && (
                <View style={s.navFeedback}>
                  <Text accessibilityLiveRegion="polite" style={s.body}>
                    {message}
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View style={s.searchRow}>
              {(end || start) && (
                <Pressable
                  style={s.circle}
                  accessibilityLabel="지도로 돌아가기"
                  onPress={() => {
                    resetRoute();
                    setEnd(null);
                    setVia([]);
                    setStart(null);
                    if (gp.fix && gp.inside) move(gp.fix, 0.0045);
                  }}
                >
                  <Icon name="chevron.left" color="#e1e7f1" />
                </Pressable>
              )}
              <View style={s.searchBox}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => open("destination")}
                  style={s.searchTap}
                >
                  <Icon name="magnifyingglass" color="#4b96ff" />
                  <Text style={s.query} numberOfLines={1}>
                    {end?.name || "터널프리 검색"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={micText}
                  style={s.mic}
                  onPress={mic}
                >
                  <Icon
                    name={
                      voice.phase === "listening"
                        ? "stop.circle.fill"
                        : "mic.fill"
                    }
                    color="#60a3ff"
                  />
                </Pressable>
              </View>
              <Pressable
                style={s.quickRoute}
                accessibilityLabel="길찾기"
                onPress={() => open("destination")}
              >
                <Icon
                  name="arrow.triangle.turn.up.right.diamond.fill"
                  color="white"
                  size={25}
                />
              </Pressable>
            </View>
          )}
          {!navigating && (
            <View style={s.topActions}>
              <Action
                text="터널 회피"
                icon="slider.horizontal.3"
                onPress={() => open("options")}
              />
              <Action
                text="저장"
                icon="bookmark"
                onPress={() => open("saved")}
              />
              <Action
                text="주차장"
                icon="parkingsign.circle"
                onPress={() => open("parking")}
              />
              <Action text="MY" onPress={() => open("manage")} />
            </View>
          )}
        </View>
        <View style={s.mapActions}>
          <Pressable
            style={s.circle}
            accessibilityLabel="북쪽을 위로"
            onPress={() => map.current?.northUp()}
          >
            <Text style={s.circleText}>N ↑</Text>
          </Pressable>
          {!routes && !expandedHome && (
            <>
              <Pressable
                style={s.circle}
                accessibilityLabel={
                  darkMap ? "밝은 지도 보기" : "어두운 지도 보기"
                }
                onPress={() => persist("dark-map", !darkMap, setDarkMap)}
              >
                <Icon name={darkMap ? "sun.max" : "layers"} color="#e0e5ed" />
              </Pressable>
            </>
          )}
          {!navigating && (
            <>
              <Pressable
                style={s.circle}
                accessibilityLabel="지도 확대"
                onPress={() => map.current?.zoomBy(1)}
              >
                <Icon name="plus" color="#e0e5ed" />
              </Pressable>
              <Pressable
                style={s.circle}
                accessibilityLabel="지도 축소"
                onPress={() => map.current?.zoomBy(-1)}
              >
                <Icon name="minus" color="#e0e5ed" />
              </Pressable>
              {!routes && !expandedHome && (
                <Pressable
                  style={s.circle}
                  accessibilityLabel="대한민국 전체 지도"
                  onPress={allKorea}
                >
                  <Text style={s.circleText}>전국</Text>
                </Pressable>
              )}
            </>
          )}
          <Pressable
            style={s.circle}
            accessibilityLabel="내 위치"
            onPress={myPosition}
          >
            <Icon name="location.fill" color="#236EE4" />
          </Pressable>
        </View>
      </View>
      {home && track && (
        <View style={{ padding: 10, gap: 6, backgroundColor: "#282336" }}>
          <Text style={s.body}>
            {track.name} · {meters(track.length)}{" "}
            {trackFollow && gp.fresh && gp.fix
              ? "· 남은 " +
                meters(
                  Math.max(
                    0,
                    track.length -
                      project(
                        gp.fix,
                        { ...track, seconds: 0, tunnels: [], turns: [] },
                        0,
                      ).at,
                  ),
                )
              : ""}
          </Text>
          <Text style={s.small}>
            가져온 코스의 터널·통행 가능 여부는 확인이 필요해요.
          </Text>
          <View style={s.wrap}>
            <Action
              text={trackFollow ? "코스 추적 중지" : "코스 따라가기"}
              onPress={() => {
                setTrackFollow(!trackFollow);
                myPosition();
              }}
            />
            <Action
              text="코스 닫기"
              onPress={() => {
                setTrack(null);
                setTrackFollow(false);
              }}
            />
          </View>
        </View>
      )}
      {home && (
        <HomePanel
          district={district}
          status={gp.status}
          fix={gp.inside ? gp.fix : null}
          places={nearbyPlaces}
          recent={recent}
          bottom={insets.bottom}
          expanded={expandedHome}
          onExpand={setExpandedHome}
          onSearch={() => open("destination")}
          onSaved={() => open("saved")}
          onOptions={() => open("options")}
          onHelp={() => open("help")}
          onAssistant={() => open("assistant")}
          onPick={(p) => pick(p, "destination")}
        />
      )}
      {!home && (
        <View
          style={[
            s.sheet,
            {
              maxHeight: height * (navigating ? 0.32 : routes ? 0.52 : 0.49),
              paddingBottom: Math.max(insets.bottom, 8),
            },
          ]}
        >
          <View style={s.handle} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.inner}
          >
            {navigating && route ? (
              <>
                <View style={s.spread}>
                  <Text style={s.h1}>
                    {gp.fresh ? meters(left) + " 남음" : "위치 확인 대기"}
                  </Text>
                  <Text style={s.small}>
                    {prefs.mode === "walk" ? "도보" : "운전"} ·{" "}
                    {choice === "fast" ? "일반 경로" : labels[prefs.policy]}
                  </Text>
                </View>
                {gp.fresh && !off && (
                  <Text style={s.body}>
                    도착 예정{" "}
                    {new Date(
                      gp.clock + route.seconds * (left / route.length) * 1000,
                    ).toLocaleTimeString("ko-KR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                )}
                <View style={s.wrap}>
                  {rerouting && <Text style={s.kicker}>새 경로 찾는 중…</Text>}
                  <Action text={micText} icon="mic.fill" onPress={mic} />
                  <Action
                    text="주행 비서"
                    icon="bubble.left"
                    onPress={() => open("assistant")}
                  />
                  <Action
                    text="다른 경로"
                    onPress={() => {
                      const remaining = via.filter(
                        (_, i) => (route.viaOffsets?.[i] ?? 0) > at,
                      );
                      setVia(remaining);
                      void plan({}, end, gp.fresh ? gp.fix : null, remaining);
                    }}
                  />
                  <Action
                    text="목적지 변경"
                    onPress={() => open("destination")}
                  />
                  {via.length < 5 && (
                    <Action text="경유지 추가" onPress={() => open("via")} />
                  )}
                  <Action text="도움" onPress={() => open("help")} />
                  <Action text="위치 신고" onPress={() => open("report")} />
                  <Action text="안내 종료" onPress={resetRoute} />
                </View>
              </>
            ) : routes ? (
              <RouteComparison
                pair={routes}
                prefs={prefs}
                choice={choice}
                from={start?.name || "내 위치"}
                to={end?.name || "목적지"}
                onChoose={(k) => {
                  setChoice(k);
                  const r = routes[k];
                  if (r) fit(r);
                }}
                onOptions={() => open("options")}
                onTools={() => open("routeTools")}
                onRecommend={() => open("recommend")}
                onAssistant={() => open("assistant")}
                parking={parkingActions}
              />
            ) : !end && !start ? (
              <>
                <View style={s.spread}>
                  <Text style={s.h1}>어디로 갈까요?</Text>
                  <Text style={s.small}>{gp.status}</Text>
                </View>
                <View style={s.tabs}>
                  <Action
                    text="길찾기"
                    filled
                    icon="arrow.triangle.turn.up.right.diamond.fill"
                    onPress={() => open("destination")}
                  />
                  <Action
                    text="출발지"
                    icon="location"
                    onPress={() => open("origin")}
                  />
                  <Action
                    text="안심 도움"
                    icon="heart"
                    onPress={() => open("help")}
                  />
                  <Action text="신고" onPress={() => open("report")} />
                </View>
              </>
            ) : (
              <>
                <View style={s.spread}>
                  <View>
                    <Text style={s.brand}>터널프리</Text>
                    <Text style={s.h1} numberOfLines={1}>
                      {end?.name || "대한민국 지도"}
                    </Text>
                  </View>
                  {end && (
                    <Action
                      text={saved.some((p) => same(p, end)) ? "저장됨" : "저장"}
                      icon="bookmark"
                      onPress={bookmark}
                    />
                  )}
                </View>
                <View style={s.wrap}>
                  <Action
                    text="도보"
                    icon="figure.walk"
                    selected={prefs.mode === "walk"}
                    onPress={() => option({ mode: "walk" })}
                  />
                  <Action
                    text="운전"
                    icon="car.fill"
                    selected={prefs.mode === "drive"}
                    onPress={() => option({ mode: "drive" })}
                  />
                  <Action
                    text={labels[prefs.policy] + " ›"}
                    onPress={() => open("options")}
                  />
                </View>
                <Pressable style={s.origin} onPress={() => open("origin")}>
                  <Text style={s.small}>출발</Text>
                  <Text
                    numberOfLines={1}
                    style={[s.originName, { color: "#e1e7f1" }]}
                  >
                    {start?.name || "내 위치"}
                  </Text>
                  <Text style={s.small}>{start ? "변경" : gp.status}</Text>
                </Pressable>
                {end && (
                  <>
                    <View style={s.wrap}>
                      {via.map((p, i) => (
                        <Action
                          key={i}
                          text={i + 1 + ". " + p.name + " ×"}
                          onPress={() => {
                            resetRoute();
                            setVia(via.filter((_, n) => i !== n));
                          }}
                        />
                      ))}
                      {via.length < 5 && (
                        <Action
                          text="경유지 추가"
                          onPress={() => open("via")}
                        />
                      )}
                    </View>
                    <Text style={s.small}>
                      {[
                        end.category,
                        end.address,
                        end.hours && "영업시간 " + end.hours,
                        end.brand,
                        end.cuisine,
                        end.wheelchair && "휠체어 접근 " + end.wheelchair,
                        end.fee && "요금 표시 " + end.fee,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                    <View style={s.wrap}>
                      {end.phone && /^[+0-9 ()-]+$/.test(end.phone) && (
                        <Action
                          text="전화"
                          onPress={() =>
                            void Linking.openURL(
                              "tel:" + end.phone!.replace(/[ ()-]/g, ""),
                            ).catch(() => tell("전화 앱을 열 수 없어요."))
                          }
                        />
                      )}
                      {end.website && /^https?:[/][/]/i.test(end.website) && (
                        <Action
                          text="홈페이지"
                          onPress={() =>
                            void Linking.openURL(end.website!).catch(() =>
                              tell("페이지를 열 수 없어요."),
                            )
                          }
                        />
                      )}
                      <Action
                        text="장소 공유"
                        onPress={() =>
                          void Share.share({
                            message:
                              end.name +
                              " https://www.openstreetmap.org/?mlat=" +
                              end.latitude +
                              "&mlon=" +
                              end.longitude,
                          }).catch(() => tell("공유 창을 열지 못했어요."))
                        }
                      />
                      {origin && (
                        <Action
                          text="출발·도착 교환"
                          onPress={() => {
                            resetRoute();
                            setVia([...via].reverse());
                            setStart(end);
                            setEnd(
                              start ?? { ...origin, name: "이전 내 위치" },
                            );
                          }}
                        />
                      )}
                    </View>
                  </>
                )}
                {busy ? (
                  <View style={s.spread}>
                    <ActivityIndicator />
                    <Text style={s.body}>전국 도로에서 경로 찾는 중…</Text>
                    <Action text="취소" onPress={resetRoute} />
                  </View>
                ) : route ? (
                  <Action
                    filled
                    text={start ? "GPS로 안내 시작" : "안내 시작"}
                    onPress={begin}
                  />
                ) : (
                  <Action
                    filled
                    text={end ? "길찾기" : "목적지 선택"}
                    icon="arrow.triangle.turn.up.right.diamond.fill"
                    onPress={() => (end ? void plan() : open("destination"))}
                  />
                )}
                {!!originalDestination && parkingActions}
                <View style={s.wrap}>
                  <Action text={micText} icon="mic.fill" onPress={mic} />
                  <Action text="도움" onPress={() => open("help")} />
                  <Action text="위치 신고" onPress={() => open("report")} />
                </View>
              </>
            )}
            {!!message && (
              <Text accessibilityLiveRegion="polite" style={s.notice}>
                {message}
              </Text>
            )}
            {!!said && (
              <Text accessibilityLiveRegion="polite" style={s.small}>
                {said}
              </Text>
            )}
            <Text style={s.credit}>© OpenStreetMap contributors</Text>
          </ScrollView>
        </View>
      )}
      <Modal
        visible={!!sheet}
        animationType="slide"
        presentationStyle="fullScreen"
        allowSwipeDismissal
        onRequestClose={dismiss}
      >
        {sheet && (
          <SafeAreaView style={s.modal}>
            {!!preview && (
              <View style={s.previewBar}>
                <Text style={s.previewText}>화면 확인 · 테스트 위치</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => open("scenes")}
                >
                  <Text style={s.previewLink}>장면</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={exitPreview}>
                  <Text style={s.previewLink}>종료</Text>
                </Pressable>
              </View>
            )}
            <Back
              title={
                search
                  ? searchTitle
                  : sheet === "assistant"
                    ? "주행 비서"
                    : sheet === "scenes"
                      ? "화면 확인"
                      : sheet === "recommend"
                        ? "경로 추천 및 선택"
                        : sheet === "routeTools"
                          ? "경로 상세·저장"
                          : sheet === "manage"
                            ? "MY · 지도와 기록"
                            : sheet === "options"
                              ? "사용자 주행 조건"
                              : sheet === "report"
                                ? "위치 신고"
                                : "주행 중 도움"
              }
              onPress={dismiss}
            />
            {search ? (
              <>
                <View style={s.inputRow}>
                  <Icon name="magnifyingglass" />
                  <TextInput
                    style={s.input}
                    value={query}
                    onChangeText={(q) => {
                      intent.current++;
                      setQuery(q);
                    }}
                    placeholder={
                      sheet === "parking"
                        ? "주차장 이름"
                        : "대한민국 장소명·주소"
                    }
                    placeholderTextColor="#929aaa"
                    autoFocus={sheet === "origin" || sheet === "destination"}
                    returnKeyType="search"
                    onSubmitEditing={() => {
                      if (sheet !== "parking" && query.trim() && !hits.length)
                        void address();
                    }}
                  />
                  <Pressable
                    style={s.mic}
                    accessibilityLabel={micText}
                    onPress={mic}
                  >
                    <Icon
                      name={
                        voice.phase === "listening" ? "stop.fill" : "mic.fill"
                      }
                    />
                  </Pressable>
                </View>
                {sheet === "parking" && (
                  <View style={s.parkingNote}>
                    <Text style={s.bold}>
                      {parkingOrigin
                        ? "내 위치 근처"
                        : (originalDestination || end)?.name || "내 위치 근처"}
                    </Text>
                    <View style={s.wrap}>
                      <Action
                        text="지도상 지상만"
                        selected={parkingView === "surface"}
                        onPress={() => setParkingView("surface")}
                      />
                      <Action
                        text="모든 유형"
                        selected={parkingView === "all"}
                        onPress={() => setParkingView("all")}
                      />
                    </View>
                    <Text style={s.small}>
                      직선거리 기준 · 운영 여부와 빈자리는 현장에서 확인해
                      주세요.
                    </Text>
                  </View>
                )}
                {sheet === "origin" && (
                  <Action
                    text="내 GPS 위치에서 출발"
                    onPress={() => {
                      resetRoute();
                      setStart(null);
                      dismiss();
                      myPosition();
                    }}
                  />
                )}
                {query.trim() !== "" &&
                  (sheet === "destination" || sheet === "origin") && (
                    <Action
                      text="입력한 국내 주소로 찾기"
                      onPress={() => void address()}
                    />
                  )}
                {(sheet === "origin" || sheet === "destination") && (
                  <View>
                    <Text style={s.small}>
                      현 지도 중심에서 업종 검색 · 가까운 60곳까지
                    </Text>
                    <ScrollView
                      horizontal
                      keyboardShouldPersistTaps="handled"
                      style={{ flexGrow: 0 }}
                    >
                      {categories.map((c) => (
                        <Action key={c} text={c} onPress={() => setQuery(c)} />
                      ))}
                    </ScrollView>
                  </View>
                )}
                {(sheet === "destination" ||
                  sheet === "origin" ||
                  sheet === "via") &&
                  query.trim() && (
                    <Action
                      text="현 지도에서 다시 검색"
                      onPress={() => setRefreshSearch((v) => v + 1)}
                    />
                  )}
                {lookup && <ActivityIndicator />}
                {!!searchHint && <Text style={s.small}>{searchHint}</Text>}
                {sheet === "saved" && !hits.length && (
                  <Text style={s.small}>
                    지도에서 목적지를 선택하고 ‘저장’을 눌러 주세요.
                  </Text>
                )}
                {voice.phase !== "idle" && (
                  <Text style={s.kicker}>{micText}</Text>
                )}
                {!!said && <Text style={s.small}>{said}</Text>}
                <ScrollView keyboardShouldPersistTaps="handled">
                  {hits.map((p, i) => (
                    <Pressable
                      key={p.latitude + "/" + p.longitude + "/" + i}
                      style={s.result}
                      accessibilityRole="button"
                      onPress={() =>
                        sheet === "parking" ? pickParking(p) : pick(p)
                      }
                    >
                      <View style={s.spread}>
                        <Text style={s.bold}>{p.name}</Text>
                        <Icon name="chevron.right" size={15} />
                      </View>
                      <Text style={s.small}>
                        {sheet === "parking"
                          ? parkingLabel(p)
                          : p.category || "장소"}
                        {sheet === "parking" && parkingCenter
                          ? ` · ${parkingOrigin || !(end || originalDestination) ? "내 위치에서" : "목적지에서"} 직선 ${meters(distance(parkingCenter, p))}`
                          : stay(p)}
                        {sheet === "parking" && p.parkingAccess === "customers"
                          ? " · 고객용"
                          : ""}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : (
              <ScrollView
                contentContainerStyle={s.inner}
                keyboardShouldPersistTaps="handled"
              >
                {sheet === "assistant" ? (
                  <JourneyAssistant
                    exchange={assistantExchange}
                    micText={micText}
                    micStatus={said}
                    onMic={mic}
                    onAsk={askAssistant}
                  />
                ) : sheet === "scenes" ? (
                  <View style={journeyStyles.stack}>
                    <Text style={journeyStyles.heading}>
                      건양대에서 출발해 보기
                    </Text>
                    <Text style={s.body}>
                      실제 도로 자료로 계산한 경로에 테스트 위치를 넣어요. 실제
                      GPS와 구분되며, 종료하면 내 위치로 돌아가요.
                    </Text>
                    <Text style={s.small}>
                      건양대 메디컬캠퍼스 근처 → 갈마도서관
                    </Text>
                    {(
                      [
                        ["options", "1. 사용자 맞춤형 주행 조건"],
                        ["compare", "2. 일반·회피 경로 비교"],
                        ["recommend", "3. 경로 추천 및 선택"],
                        ["tunnel", "4. 터널 진입 전 안내"],
                        ["help", "5. 주행 중 이상 상황"],
                        ["gps", "6. GPS 신호 끊김"],
                      ] as const
                    ).map(([key, label]) => (
                      <Action
                        key={key}
                        text={label}
                        onPress={() => void scene(key)}
                      />
                    ))}
                    <Text style={s.small}>
                      진입 전 장면은 일반 경로의 도솔터널 350m 전 지점으로
                      이동해요. 실제 주행 기록을 생성하지 않아요.
                    </Text>
                    {preview && (
                      <Action
                        text="화면 확인 종료 · 실제 GPS"
                        onPress={exitPreview}
                      />
                    )}
                  </View>
                ) : sheet === "recommend" && routes ? (
                  <RouteRecommendation
                    pair={routes}
                    prefs={prefs}
                    choice={choice}
                    onChoose={(k) => {
                      setChoice(k);
                      const r = routes[k];
                      if (r) fit(r);
                    }}
                    onOptions={() => open("options")}
                    onBegin={begin}
                    parking={parkingActions}
                  />
                ) : sheet === "routeTools" ? (
                  <>
                    {route && end && origin && (
                      <>
                        <TextInput
                          style={[s.input, { color: "#fff" }]}
                          placeholderTextColor="#aaa"
                          placeholder="저장할 경로 이름"
                          value={routeName}
                          onChangeText={setRouteName}
                        />
                        <Action
                          text="길찾기 저장"
                          onPress={() => {
                            const name =
                              routeName.trim() ||
                              (start?.name || "내 위치") + " → " + end.name;
                            if (trips.some((t) => t.name === name)) {
                              tell(
                                "이미 저장된 이름이에요. 다른 이름을 입력해 주세요.",
                              );
                              return;
                            }
                            persist(
                              "my-trips",
                              [
                                ...trips,
                                {
                                  name,
                                  start: start ?? {
                                    ...origin,
                                    name: "저장한 출발지",
                                  },
                                  end,
                                  via,
                                  prefs,
                                },
                              ],
                              setTrips,
                            );
                            setRouteName("");
                          }}
                        />
                        <Action
                          text="경로 GPX 공유"
                          onPress={() =>
                            void (async () => {
                              let file: File | undefined;
                              try {
                                if (!(await Sharing.isAvailableAsync()))
                                  throw Error("파일 공유를 사용할 수 없어요.");
                                file = new File(
                                  Paths.cache,
                                  "tunnelfree-" + Date.now() + ".gpx",
                                );
                                file.create();
                                file.write(exportGpx(end.name, route.points));
                                await Sharing.shareAsync(file.uri, {
                                  mimeType: "application/gpx+xml",
                                  UTI: "com.topografix.gpx",
                                  dialogTitle: "경로 GPX 공유",
                                });
                              } catch (e) {
                                tell(
                                  e instanceof Error
                                    ? e.message
                                    : "GPX를 공유하지 못했어요.",
                                );
                              } finally {
                                if (file?.exists) file.delete();
                              }
                            })()
                          }
                        />
                        <Action
                          text={detail ? "상세 경로 접기" : "상세 경로 보기"}
                          onPress={() => setDetail(!detail)}
                        />
                        {detail && (
                          <Text style={s.body}>
                            {[
                              start?.name || "내 위치",
                              ...route.turns.map(
                                (t) => meters(t.at) + " · " + t.label,
                              ),
                              end.name,
                            ].join("\n")}
                          </Text>
                        )}
                      </>
                    )}
                  </>
                ) : sheet === "manage" ? (
                  <>
                    <Action
                      text="주행 비서"
                      icon="bubble.left"
                      onPress={() => open("assistant")}
                    />
                    <Action
                      text="화면 확인 · 건양대 출발"
                      onPress={() => open("scenes")}
                    />
                    <PersonalSettings
                      onTrack={(t) => {
                        resetRoute();
                        setEnd(null);
                        setStart(null);
                        setTrack(t);
                        setTrackFollow(false);
                        dismiss();
                        map.current?.fitToCoordinates(t.points);
                      }}
                      places={saved}
                      onPick={(p) => pick(p, "destination")}
                    />
                    <Text style={s.bold}>지도 설정</Text>
                    {[
                      [
                        "자전거 전용도로 강조",
                        cycle,
                        () => persist("cycle-layer", !cycle, setCycle),
                      ],
                      [
                        "오솔길·비포장 통행로 강조",
                        pathsLayer,
                        () =>
                          persist("paths-layer", !pathsLayer, setPathsLayer),
                      ],
                      [
                        "이탈 시 자동 재탐색",
                        autoReroute,
                        () =>
                          persist("auto-reroute", !autoReroute, setAutoReroute),
                      ],
                      [
                        "큰 지도 글자",
                        large,
                        () => persist("large-map", !large, setLarge),
                      ],
                      [
                        "저장 장소 표시",
                        pins,
                        () => persist("saved-pins", !pins, setPins),
                      ],
                      [
                        "최근 장소 표시",
                        recentPins,
                        () =>
                          persist("recent-pins", !recentPins, setRecentPins),
                      ],
                      [
                        "시작할 때 목적지 검색",
                        startSearch,
                        () =>
                          persist("start-search", !startSearch, setStartSearch),
                      ],
                    ].map(([label, on, change]) => (
                      <Action
                        key={String(label)}
                        text={String(label) + (on ? " · 켬" : " · 끔")}
                        onPress={change as () => void}
                      />
                    ))}
                    <Text style={s.bold}>저장한 길찾기 {trips.length}개</Text>
                    <TextInput
                      style={s.input}
                      placeholder="변경할 경로 이름"
                      placeholderTextColor="#aaa"
                      value={routeName}
                      onChangeText={setRouteName}
                    />
                    {trips.map((t, index) => (
                      <View key={t.name}>
                        <Action
                          text={t.name}
                          onPress={() => {
                            resetRoute();
                            setStart(t.start);
                            setEnd(t.end);
                            setVia(t.via ?? []);
                            setPrefs(t.prefs);
                            void plan(t.prefs, t.end, t.start, t.via ?? []);
                          }}
                        />
                        <View style={s.wrap}>
                          <Action
                            text="경로 위로"
                            disabled={index === 0}
                            onPress={() => {
                              const next = [...trips];
                              [next[index - 1], next[index]] = [
                                next[index],
                                next[index - 1],
                              ];
                              persist("my-trips", next, setTrips);
                            }}
                          />
                          <Action
                            text="경로 아래로"
                            disabled={index === trips.length - 1}
                            onPress={() => {
                              const next = [...trips];
                              [next[index + 1], next[index]] = [
                                next[index],
                                next[index + 1],
                              ];
                              persist("my-trips", next, setTrips);
                            }}
                          />
                          <Action
                            text="이 경로 이름 변경"
                            onPress={() => {
                              const name = routeName.trim();
                              if (!name || trips.some((x) => x.name === name)) {
                                tell("새 경로 이름을 입력해 주세요.");
                                return;
                              }
                              persist(
                                "my-trips",
                                trips.map((x) =>
                                  x === t ? { ...x, name } : x,
                                ),
                                setTrips,
                              );
                              setRouteName("");
                            }}
                          />
                          <Action
                            text="경로 공유"
                            onPress={() =>
                              void Share.share({
                                message: [
                                  t.name,
                                  t.start.name,
                                  ...(t.via ?? []).map((p) => p.name),
                                  t.end.name,
                                  t.prefs.mode === "walk" ? "도보" : "운전",
                                  labels[t.prefs.policy],
                                ].join(" → "),
                              }).catch(() => tell("경로를 공유하지 못했어요."))
                            }
                          />
                        </View>
                        <Action
                          text="저장 경로 삭제"
                          onPress={() =>
                            persist(
                              "my-trips",
                              trips.filter((x) => x !== t),
                              setTrips,
                            )
                          }
                        />
                      </View>
                    ))}
                    <Text style={s.bold}>최근 장소 {recent.length}개</Text>
                    {recent.map((p, i) => (
                      <View key={i} style={s.spread}>
                        <Text style={s.body}>{p.name}</Text>
                        <Action
                          text="삭제"
                          onPress={() =>
                            persist(
                              "national-recent",
                              recent.filter((x) => x !== p),
                              setRecent,
                            )
                          }
                        />
                      </View>
                    ))}
                    {!!recent.length && (
                      <Action
                        text="최근 기록 전체 삭제"
                        onPress={() =>
                          Alert.alert(
                            "최근 장소 기록을 모두 삭제할까요?",
                            undefined,
                            [
                              { text: "취소" },
                              {
                                text: "삭제",
                                style: "destructive",
                                onPress: () =>
                                  persist("national-recent", [], setRecent),
                              },
                            ],
                          )
                        }
                      />
                    )}
                  </>
                ) : sheet === "options" ? (
                  <JourneyOptions
                    prefs={prefs}
                    change={option}
                    apply={() => {
                      dismiss();
                      if (end && origin) void plan();
                      else open("destination");
                    }}
                  />
                ) : sheet === "report" ? (
                  <>
                    <Text style={s.body}>
                      선택한 유형과 현재 위치를 이 아이폰에 기록해요.
                    </Text>
                    {[
                      "누락된 터널·지하 통로",
                      "잘못 표시된 터널",
                      "도로 정보 오류",
                      "장소 정보 수정",
                      "길안내 경로 제안",
                      "내비게이션 기능 오류",
                    ].map((kind) => (
                      <Action
                        key={kind}
                        text={kind}
                        disabled={!gp.fresh}
                        onPress={() => report(kind)}
                      />
                    ))}
                    <Text style={s.small}>{gp.status}</Text>
                  </>
                ) : (
                  <JourneyHelp
                    kind={help}
                    setKind={setHelp}
                    fix={gp.fix}
                    status={gp.status}
                    preview={!!preview}
                    canRoute={!!end && gp.fresh}
                    onAvoid={avoidNow}
                    onParking={() => open("parking", "", gp.fix)}
                    onCall={() => {
                      if (preview) {
                        Alert.alert(
                          "화면 확인 중",
                          "실제 119 전화 앱은 열지 않아요.",
                        );
                        return;
                      }
                      void Linking.openURL("tel:119").catch(() =>
                        Alert.alert("전화 앱을 열 수 없어요."),
                      );
                    }}
                  />
                )}
              </ScrollView>
            )}
          </SafeAreaView>
        )}
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  parkingNote: {
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#262e39",
  },
  page: { flex: 1, backgroundColor: "#1e2024" },
  navFeedback: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#282c34",
    borderWidth: 1,
    borderColor: "#556075",
  },
  previewBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingVertical: 7,
    paddingHorizontal: 14,
    backgroundColor: "#3b3425",
  },
  previewText: { flex: 1, fontSize: 11, color: "#e9cb8e", fontWeight: "600" },
  previewLink: {
    color: "#f7e1b4",
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 5,
  },
  mapBox: { flex: 1, minHeight: 90 },
  searchRow: { flexDirection: "row", gap: 9, alignItems: "center" },
  quickRoute: {
    width: 51,
    height: 51,
    borderRadius: 26,
    backgroundColor: "#147dff",
    alignItems: "center",
    justifyContent: "center",
  },
  locationWait: {
    position: "absolute",
    top: "43%",
    left: 35,
    right: 65,
    padding: 17,
    backgroundColor: "#20232dee",
    borderRadius: 16,
    gap: 8,
    alignItems: "center",
  },
  top: { zIndex: 20, position: "absolute", left: 14, right: 14, gap: 7 },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "#191b20",
    borderRadius: 28,
    shadowColor: "#172D25",
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  searchTap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    minHeight: 51,
    gap: 10,
  },
  query: { flex: 1, fontSize: 17, fontWeight: "600", color: "#e9edf4" },
  mic: {
    minHeight: 46,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  topActions: { flexDirection: "row", gap: 6 },
  turn: { backgroundColor: "#1262C4", borderRadius: 16, padding: 16, gap: 4 },
  light: { color: "#E2F6EA", fontSize: 15 },
  turnTitle: { fontSize: 24, color: "white", fontWeight: "800" },
  mapActions: {
    zIndex: 20,
    position: "absolute",
    right: 13,
    bottom: 20,
    gap: 7,
  },
  circle: {
    width: 45,
    height: 45,
    borderRadius: 23,
    backgroundColor: "#191b20",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#333740",
  },
  circleText: { fontWeight: "700", color: "#e1e7f1" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    marginTop: -8,
    backgroundColor: "#191b20",
    borderTopWidth: 1,
    borderColor: "#333740",
  },
  handle: {
    width: 36,
    height: 4,
    backgroundColor: "#C4CFC9",
    borderRadius: 2,
    marginTop: 7,
    alignSelf: "center",
  },
  inner: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 10 },
  spread: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  brand: { fontSize: 13, color: "#00794F", fontWeight: "800" },
  h1: { fontSize: 24, fontWeight: "800", color: "#f4f5f9", flexShrink: 1 },
  wrap: {
    flexDirection: "row",
    gap: 7,
    flexWrap: "wrap",
    alignItems: "center",
  },
  origin: {
    minHeight: 43,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    borderBottomColor: "#DEE6E2",
    borderBottomWidth: 1,
  },
  originName: { flex: 1, fontWeight: "700", fontSize: 16 },
  small: { fontSize: 13, color: "#a5acbb", flexShrink: 1 },
  bold: { fontSize: 18, fontWeight: "700", color: "#edf2fa", flexShrink: 1 },
  body: { fontSize: 15, color: "#c9d1dd" },
  kicker: { color: "#63a2ff", fontWeight: "700" },
  cards: { flexDirection: "row", gap: 8 },
  card: {
    flex: 1,
    padding: 11,
    borderWidth: 1,
    borderColor: "#414955",
    borderRadius: 13,
    gap: 3,
  },
  active: { borderColor: "#3187ff", backgroundColor: "#243b58" },
  notice: { color: "#e9b879", fontSize: 15 },
  credit: { fontSize: 10, color: "#66766D" },
  modal: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 10,
    backgroundColor: "#1e2024",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#2b2e36",
    borderRadius: 12,
    paddingLeft: 13,
  },
  input: { flex: 1, minHeight: 48, fontSize: 17, color: "#e1e7f1" },
  result: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: "#363a43",
    gap: 4,
  },
});
