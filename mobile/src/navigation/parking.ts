import { distance, type Place, type Point } from "./region";

export type ParkingKind =
  "surface" | "underground" | "structure" | "street" | "unknown";
export type ParkingView = "surface" | "all";
export type ParkingResults = Record<ParkingView, Place[]>;
export const parkingRadius = 3500;
const adjacentRadius = 120;

export function parkingLabel(place: Place) {
  switch (place.parkingKind) {
    case "surface":
      return "지도상 지상";
    case "underground":
      return "지하";
    case "structure":
      return "주차 건물·구조물";
    case "street":
      return "노상";
    default:
      return "유형 미등록";
  }
}

export function parkingAtDestination(center: Point, hits: ParkingResults) {
  const surface = hits.surface[0];
  const nearbyUnderground = hits.all.some(
    (place) =>
      place.parkingKind === "underground" &&
      distance(center, place) <= adjacentRadius,
  );
  if (
    nearbyUnderground &&
    (!surface || distance(center, surface) > adjacentRadius)
  ) {
    return surface
      ? {
          text: "목적지 가까이에 등록된 지하 주차장이 있어요. 근처 지상 후보를 확인해 보세요.",
          surface,
        }
      : {
          text: "목적지 가까이에 등록된 지하 주차장이 있어요. 반경 3.5km 안에서 지도상 지상 후보를 찾지 못했어요.",
          surface: null,
        };
  }
  return surface
    ? { text: "목적지 근처 지상 주차장을 찾았어요.", surface }
    : null;
}
