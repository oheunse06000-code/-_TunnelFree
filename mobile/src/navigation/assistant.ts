import {
  duration,
  extraTime,
  recommend,
  type JourneySettings,
  type RoutePair,
} from "./experience";
import type { Route } from "./national";
import { meters } from "./region";

type JourneyContext = {
  pair: RoutePair | null;
  route: Route | null;
  prefs: JourneySettings;
  driving: boolean;
  progress: number | null;
};

export function answerJourneyQuestion(
  question: string,
  current: JourneyContext,
) {
  const words = question.replace(/\s+/g, "");
  const { pair, route, prefs, driving, progress } = current;
  if (/주차/.test(words) && /만차|빈자리|잔여|실시간/.test(words)) {
    return "이 앱의 주차 자료에는 실시간 빈자리가 없어요. 주차장 위치와 지도에 등록된 유형을 확인할 수 있어요.";
  }
  if (/추천(?:이유|한이유)|왜.*추천|왜.*이길|어떤길이좋/.test(words)) {
    if (!pair) return "길찾기를 하면 설정한 조건과 추천 이유를 알려 드려요.";
    const advice = recommend(pair, prefs);
    return advice.choice
      ? `회피 조건을 적용한 경로를 추천해요. ${advice.reason}`
      : advice.reason;
  }
  if (/몇분더|얼마나더|시간차|얼마나늦|회피.*몇분|둘.*비교/.test(words)) {
    if (!pair?.fast)
      return "목적지를 정하고 길찾기를 하면 시간 차이를 알려 드려요.";
    if (!pair.avoid)
      return "설정한 조건으로 회피 경로를 찾지 못했어요. 회피 조건을 바꾸면 다시 비교할 수 있어요.";
    return `일반 경로 약 ${duration(pair.fast.seconds)}, 회피 경로 약 ${duration(pair.avoid.seconds)}예요. ${extraTime(pair.avoid.seconds - pair.fast.seconds)}예요. 도로 자료 기준 예상 시간이에요.`;
  }
  if (
    /터널|지하차도/.test(words) &&
    /다음|앞|남았|몇곳|몇개|있어/.test(words)
  ) {
    if (!route)
      return "먼저 경로를 찾아 주세요. 선택한 경로의 터널과 지하차도를 확인해 드려요.";
    if (driving && progress === null)
      return "GPS 위치를 확인 중이에요. 위치가 잡히면 다음 터널까지 거리를 알려 드려요.";
    const at = progress ?? 0;
    const upcoming = route.tunnels.filter((tunnel) => tunnel.end > at);
    const next = upcoming[0];
    if (!next)
      return "선택한 경로의 남은 구간에 등록된 터널·지하차도가 없어요.";
    if (next.at <= at)
      return `지금 ${next.name} 구간이에요. 출구까지 약 ${meters(next.end - at)} 남았어요.`;
    return `등록된 터널·지하차도는 ${upcoming.length}곳이에요. ${next.name}까지 ${driving ? "현재 위치에서" : "출발점에서"} 약 ${meters(next.at - at)}예요.`;
  }
  if (/도착.*언제|얼마나남|지금부터몇분/.test(words)) {
    if (!route) return "목적지를 정하고 길찾기를 하면 예상 시간을 알려 드려요.";
    if (driving && progress === null)
      return "GPS 위치가 잡히면 남은 시간을 알려 드려요.";
    const remaining = Math.max(0, route.length - (progress ?? 0));
    const seconds = (remaining / route.length) * route.seconds;
    return `남은 거리 약 ${meters(remaining)}, 예상 시간 약 ${duration(seconds)}이에요. 실시간 교통은 반영되지 않아요.`;
  }
  return null;
}
