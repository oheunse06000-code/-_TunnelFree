import type { ParkingKind } from "./parking";

export type Point = { latitude: number; longitude: number };
export type Place = Point & {
  name: string;
  category?: string;
  phone?: string;
  website?: string;
  hours?: string;
  wheelchair?: string;
  brand?: string;
  fee?: string;
  cuisine?: string;
  address?: string;
  parkingKind?: ParkingKind;
  parkingAccess?: string;
};
export const KOREA = {
  latitude: 35.85,
  longitude: 128.3,
  latitudeDelta: 6.9,
  longitudeDelta: 8.2,
};
export const CAP = 1048576;
export const tileOf = (p: Point) =>
  Math.floor((p.latitude - 32) * 4) * 48 + Math.floor((p.longitude - 123) * 4);
export const distance = (a: Point, b: Point) =>
  111320 *
  Math.hypot(
    a.latitude - b.latitude,
    (a.longitude - b.longitude) *
      Math.cos(((a.latitude + b.latitude) * Math.PI) / 360),
  );
export const meters = (m: number) =>
  m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1) + " km";
export const region = (p: Point, d: number) => ({
  latitude: p.latitude,
  longitude: p.longitude,
  latitudeDelta: d,
  longitudeDelta: d,
});
const rings: number[][][] = require("../../assets/boundary.json");
export function korea(p: Point) {
  if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude))
    return false;
  let inside = false;
  for (const ring of rings) {
    let odd = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x, y] = ring[i],
        [u, v] = ring[j];
      if (
        y > p.latitude !== v > p.latitude &&
        p.longitude < ((u - x) * (p.latitude - y)) / (v - y) + x
      )
        odd = !odd;
    }
    if (odd) inside = !inside;
  }
  return inside;
}
