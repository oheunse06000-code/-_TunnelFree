import { fromScreen, rotateScreen, type Camera } from "./camera";
import type { DisplayTile, Feature } from "./data";
import type { Place } from "../navigation/region";
export type Label = Place & { x: number; y: number; kind: string };
export const roadWidths: Record<string, number> = {
  motorway: 10,
  trunk: 10,
  primary: 8,
  secondary: 7,
  tertiary: 6,
  residential: 4,
  unclassified: 4,
  service: 2.5,
  living_street: 3,
  pedestrian: 2,
  footway: 1,
  path: 1,
  steps: 1,
  track: 1,
  cycleway: 1.5,
  water: 4,
};
export function paint(
  tiles: { key: string; data: DisplayTile }[],
  camera: Camera,
  width: number,
  height: number,
) {
  const paths: Record<string, string[]> = {},
    labels: Label[] = [];
  const occupied: { x: number; y: number; width: number }[] = [];
  const names = new Set<string>();
  for (const { key, data } of tiles) {
    const [z, tx, ty] = key.split("_").map(Number);
    const factor = 256 * 2 ** (camera.zoom - z),
      n = 2 ** z;
    const ox = (tx / n - camera.x) * n * factor + width / 2,
      oy = (ty / n - camera.y) * n * factor + height / 2;
    const convert = (p: number[]) => {
      const coords: number[] = [];
      for (let i = 0; i < p.length; i += 2) {
        const q = rotateScreen(
          ox + (p[i] / 4096) * factor,
          oy + (p[i + 1] / 4096) * factor,
          camera,
          width,
          height,
        );
        coords.push(q.x, q.y);
      }
      return coords;
    };
    function path(f: Feature, area: boolean) {
      const [kind, name, raw] = f;
      if (kind === "building" && camera.zoom < 15.2) return;
      const pts = convert(raw);
      let minx = Infinity,
        miny = Infinity,
        maxx = -Infinity,
        maxy = -Infinity;
      for (let i = 0; i < pts.length; i += 2) {
        minx = Math.min(minx, pts[i]);
        maxx = Math.max(maxx, pts[i]);
        miny = Math.min(miny, pts[i + 1]);
        maxy = Math.max(maxy, pts[i + 1]);
      }
      if (minx > width + 30 || maxx < -30 || miny > height + 30 || maxy < -30)
        return;
      const k = (area ? "a:" : "r:") + kind;
      (paths[k] ??= []).push(
        pts
          .map(
            (v, i) => (i === 0 ? "M" : i % 2 === 0 ? "L" : ",") + v.toFixed(1),
          )
          .join("") + (area ? "Z" : ""),
      );
      if (
        !area &&
        name &&
        camera.zoom >= 15 &&
        maxx - minx > 100 &&
        !names.has(name) &&
        Math.abs(maxy - miny) < height * 0.75
      ) {
        const x = (Math.max(20, minx) + Math.min(width - 20, maxx)) / 2,
          y = (Math.max(20, miny) + Math.min(height - 20, maxy)) / 2;
        addLabel(name, "road", x, y);
      }
    }
    function addLabel(name: string, kind: string, x: number, y: number) {
      const lw = Math.min(130, name.length * 11 + (kind === "road" ? 0 : 20));
      if (
        x < 35 ||
        x > width - 45 ||
        y < 80 ||
        y > height - 45 ||
        names.has(name) ||
        labels.length >= 38
      )
        return;
      if (
        occupied.some(
          (p) =>
            Math.abs(p.x - x) < (p.width + lw) / 2 + 6 &&
            Math.abs(p.y - y) < 25,
        )
      )
        return;
      const loc = fromScreen(x, y, camera, width, height);
      labels.push({ ...loc, name, category: kind, x, y, kind });
      occupied.push({ x, y, width: lw });
      names.add(name);
    }
    data.a.forEach((f) => path(f, true));
    data.r.forEach((f) => path(f, false));
    const sorted = [...data.l].sort(
      (a, b) => (a[0] === "region" ? 0 : 1) - (b[0] === "region" ? 0 : 1),
    );
    for (const [kind, name, raw] of sorted) {
      if (camera.zoom < 15 && kind !== "region" && kind !== "station") continue;
      const [x, y] = convert(raw);
      addLabel(name, kind, x, y);
    }
  }
  return {
    paths: Object.fromEntries(
      Object.entries(paths).map(([k, v]) => [k, v.join("")]),
    ),
    labels,
  };
}
