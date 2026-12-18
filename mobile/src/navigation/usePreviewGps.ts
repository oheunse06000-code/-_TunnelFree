import { useEffect, useState } from "react";
import type { Point } from "./region";
export type PreviewPosition = Point & { heading: number; lost?: boolean };
export function usePreviewGps(position: PreviewPosition | null) {
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!position) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [position]);
  return (
    position && {
      fix: {
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: 9,
        time: position.lost ? clock - 31000 : clock,
      },
      heading: position.heading,
      clock,
      inside: true,
      fresh: !position.lost,
      active: true,
      status: position.lost
        ? "GPS 신호 대기 · 마지막 확인 위치"
        : "화면 확인용 위치",
    }
  );
}
