import type { Mode, Route } from "./national";
import { limits } from "./national";
import type { Place, Point } from "./region";
export type JourneySettings = {
  mode: Mode;
  policy: number;
  night: boolean;
  budget: number | null;
  voice: boolean;
  surfaceParking?: boolean;
};
export type RoutePair = { fast: Route | null; avoid: Route | null };
export type RouteChoice = "fast" | "avoid";
// These are explicitly selected test coordinates, never a fallback for real GPS.
export const previewOrigin: Place = {
  name: "건양대 메디컬캠퍼스 근처",
  latitude: 36.306181,
  longitude: 127.342204,
};
export const previewDestination: Place = {
  name: "갈마도서관",
  latitude: 36.341371,
  longitude: 127.366487,
};
export const previewSettings: JourneySettings = {
  mode: "drive",
  policy: 0,
  night: true,
  budget: 10,
  voice: true,
};
export const duration = (seconds: number) =>
  Math.max(1, Math.round(seconds / 60)) + "분";
export function extraTime(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return "추가 시간 없음";
  return s < 60 ? `약 ${s}초 추가` : `약 ${Math.ceil(s / 60)}분 추가`;
}
export function recommend(pair: RoutePair, prefs: JourneySettings) {
  if (!pair.avoid)
    return {
      choice: null,
      reason: "현재 조건에 맞는 회피 경로를 찾지 못했어요.",
    };
  const extra = Math.max(
    0,
    pair.avoid.seconds - (pair.fast?.seconds ?? pair.avoid.seconds),
  );
  if (prefs.budget !== null && extra > prefs.budget * 60)
    return {
      choice: null,
      reason: `회피 경로가 허용 추가 시간 ${prefs.budget}분을 넘어요. 조건을 바꾸거나 경로를 직접 골라 주세요.`,
    };
  return {
    choice: "avoid" as const,
    reason:
      pair.avoid.tunnels.length === 0
        ? `터널·지하차도 0곳 · ${extraTime(extra)}`
        : "설정한 터널 길이와 추가 시간 조건에 맞아요.",
  };
}
export function tunnelNotice(
  route: Route | null,
  at: number,
  fresh: boolean,
  off: boolean,
) {
  if (!route || !fresh || off) return null;
  const tunnel = route.tunnels.find((t) => t.end > at);
  if (!tunnel || tunnel.at - at > 500) return null;
  return {
    ...tunnel,
    inside: at >= tunnel.at,
    remaining: Math.max(0, tunnel.at > at ? tunnel.at - at : tunnel.end - at),
  };
}
export function pointAt(
  route: Route,
  offset: number,
): Point & { heading: number } {
  const at = Math.max(0, Math.min(route.length, offset));
  let i = route.meters.findIndex((m) => m >= at);
  if (i < 0) i = route.points.length - 1;
  i = Math.max(1, i);
  const a = route.points[i - 1],
    b = route.points[i];
  const span = route.meters[i] - route.meters[i - 1];
  const t = span > 0 ? (at - route.meters[i - 1]) / span : 0;
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
    heading:
      ((Math.atan2(
        (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180),
        b.latitude - a.latitude,
      ) *
        180) /
        Math.PI +
        360) %
      360,
  };
}
export function policyText(prefs: JourneySettings) {
  const cap = limits[prefs.policy];
  return cap === 0
    ? "터널·지하차도 모두 회피"
    : cap === Infinity
      ? "터널 길이 제한 없음"
      : `${cap >= 1000 ? cap / 1000 + " km" : cap + " m"} 이하 허용`;
}
