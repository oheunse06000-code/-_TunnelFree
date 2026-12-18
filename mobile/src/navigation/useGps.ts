import { useEffect, useState } from "react";
import { AppState } from "react-native";
import * as Location from "expo-location";
import { korea, type Point } from "./region";
export function useGps(enabled = true) {
  const [active, setActive] = useState(AppState.currentState === "active"),
    [retry, setRetry] = useState(0);
  const [fix, setFix] = useState<
    (Point & { accuracy: number; time: number }) | null
  >(null);
  const [course, setCourse] = useState<number | null>(null),
    [compass, setCompass] = useState<number | null>(null);
  const [gps, setGps] = useState("현재 위치 확인 중"),
    [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const sub = AppState.addEventListener("change", (v) =>
      setActive(v === "active"),
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!active || !enabled) return;
    let live = true,
      watch: Location.LocationSubscription | undefined;
    const tick = setInterval(() => setClock(Date.now()), 4000);
    let headingWatch: Location.LocationSubscription | undefined;
    async function headings() {
      try {
        const sub = await Location.watchHeadingAsync((h) => {
          if (live)
            setCompass(
              h.accuracy >= 1 && h.trueHeading >= 0 ? h.trueHeading : null,
            );
        });
        if (live) headingWatch = sub;
        else sub.remove();
      } catch {
        if (live) setCompass(null);
      }
    }
    let newest = 0;
    const accept = (loc: Location.LocationObject) => {
      if (!live) return;
      if (
        loc.timestamp <= newest ||
        Date.now() - loc.timestamp > 30000 ||
        !Number.isFinite(loc.coords.latitude) ||
        !Number.isFinite(loc.coords.longitude) ||
        loc.coords.accuracy == null ||
        loc.coords.accuracy < 0
      )
        return;
      newest = loc.timestamp;
      const p = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        accuracy: loc.coords.accuracy ?? 9999,
        time: loc.timestamp,
      };
      setCourse(
        (loc.coords.speed ?? 0) >= 1.5 && (loc.coords.heading ?? -1) >= 0
          ? loc.coords.heading
          : null,
      );
      setFix(p);
      setClock(Date.now());
      setGps("GPS 연결");
    };
    let polling = false;
    async function refresh() {
      if (!live || polling || !watch) return;
      polling = true;
      try {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
        });
        accept(loc);
      } catch {
      } finally {
        polling = false;
      }
    }
    const refreshTimer = setInterval(() => {
      if (Date.now() - newest > 15000) void refresh();
    }, 15000);
    async function start() {
      try {
        setGps("현재 위치 확인 중");
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!live) return;
        if (!perm.granted) {
          setFix(null);
          setGps("아이폰 설정에서 Expo Go 위치 접근을 허용해 주세요.");
          return;
        }
        if (!(await Location.hasServicesEnabledAsync())) {
          if (live) {
            setFix(null);
            setGps("아이폰의 위치 서비스를 켜 주세요.");
          }
          return;
        }
        if (!live) return;
        void headings();
        watch = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            distanceInterval: 0,
          },
          accept,
          () => {
            if (live) {
              setFix(null);
              setGps("GPS 신호를 다시 확인해 주세요.");
            }
          },
        );
        if (!live) watch.remove();
        else void refresh();
      } catch {
        if (live) {
          setFix(null);
          setGps("위치를 가져올 수 없어요. 다시 시도해 주세요.");
        }
      }
    }
    void start();
    return () => {
      live = false;
      clearInterval(tick);
      clearInterval(refreshTimer);
      watch?.remove();
      headingWatch?.remove();
      setCompass(null);
      setCourse(null);
    };
  }, [active, retry, enabled]);

  const inside = !!fix && korea(fix),
    fresh =
      inside && active && clock - fix!.time < 30000 && fix!.accuracy <= 45;
  const status = !fix
    ? gps
    : !inside
      ? "대한민국 밖에서 접속 중"
      : !active || clock - fix.time >= 30000
        ? "최근 위치 대기 중"
        : fix.accuracy > 45
          ? "위치 오차 약 " + Math.round(fix.accuracy) + "m"
          : "내 위치 ±" + Math.ceil(fix.accuracy) + "m";
  return {
    fix,
    inside,
    fresh,
    active,
    clock,
    status,
    heading: course ?? compass,
    retry: () => setRetry((n) => n + 1),
  };
}
