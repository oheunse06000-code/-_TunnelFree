import type { Point } from "./region";
// Solar altitude and the 0.7 night factor come from Daylight.kt and RoutePolicy.kt.
export function isNight(p: Point, now: number) {
  const rad = Math.PI / 180,
    days = now / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * days) * rad,
    q = 280.459 + 0.98564736 * days;
  const lng = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad,
    tilt = (23.439 - 0.00000036 * days) * rad;
  const asc = Math.atan2(Math.cos(tilt) * Math.sin(lng), Math.cos(lng)),
    dec = Math.asin(Math.sin(tilt) * Math.sin(lng));
  const hour =
    (280.46061837 + 360.98564736629 * days + p.longitude) * rad - asc;
  const lat = p.latitude * rad;
  return (
    Math.asin(
      Math.sin(lat) * Math.sin(dec) +
        Math.cos(lat) * Math.cos(dec) * Math.cos(hour),
    ) /
      rad <
    -0.833
  );
}
