// The same engine runs on Hermes and in the Node regression tests.
// Lazy tile access keeps unrelated regions out of phone memory.
import { Queue } from "./queue";
import { CAP, distance, korea, tileOf } from "./region";
import type { Point, Place } from "./region";
import {
  parkingRadius,
  type ParkingResults,
  type ParkingView,
} from "./parking";
import { placeKey } from "./placeNames";
export type Mode = "walk" | "drive";
type Step = { at: number; label: string };
export type Route = {
  points: Point[];
  viaOffsets?: number[];
  meters: number[];
  length: number;
  seconds: number;
  turns: Step[];
  tunnels: { name: string; at: number; end: number; length: number }[];
};
export type TileStore = {
  has: (name: string) => boolean;
  read: (name: string) => Promise<Uint8Array>;
  json: (name: string) => Promise<unknown>;
};
export const labels = [
  "전체 회피",
  "300 m 이하",
  "1 km 이하",
  "3 km 이하",
  "회피 안 함",
];
export const limits = [0, 300, 1000, 3000, Infinity];
const mask = (m: Mode) => (m === "walk" ? 2 : 1);
const parts = (n: number) => Math.floor(n / CAP);
type Rule = [number, number, number, number];
class Tile {
  metrics: Partial<
    Record<Mode, { components: Int32Array; landmarks: Uint16Array }>
  > = {};
  readonly a: Int32Array;
  readonly count: number;
  readonly offsets: number;
  readonly arcs: number;
  readonly rules = new Map<number, Rule[]>();
  constructor(raw: Uint8Array) {
    this.a =
      raw.byteOffset % 4 === 0
        ? new Int32Array(raw.buffer, raw.byteOffset, raw.length / 4)
        : new Int32Array(raw.slice().buffer);
    const a = this.a;
    this.count = a[0];
    this.offsets = 3 + 2 * this.count;
    this.arcs = this.offsets + this.count + 1;
    let i = this.arcs + a[1] * 6;
    for (let r = 0; r < a[2]; r++, i += 5) {
      const v = a[i];
      let list = this.rules.get(v);
      if (!list) {
        list = [];
        this.rules.set(v, list);
      }
      list.push([a[i + 1], a[i + 2], a[i + 3], a[i + 4]]);
    }
  }
  point(v: number): Point {
    return {
      latitude: this.a[3 + 2 * v] / 1e6,
      longitude: this.a[4 + 2 * v] / 1e6,
    };
  }
  begin(v: number) {
    return this.arcs + 6 * this.a[this.offsets + v];
  }
  end(v: number) {
    return this.arcs + 6 * this.a[this.offsets + v + 1];
  }
}
function decode(str: string) {
  let i = 0,
    x = 0,
    y = 0;
  const pts: Point[] = [];
  function delta() {
    let shift = 0,
      v = 0,
      b = 0;
    do {
      b = str.charCodeAt(i++) - 63;
      v |= (b & 31) << shift;
      shift += 5;
    } while (b >= 32);
    return v & 1 ? ~(v >> 1) : v >> 1;
  }
  while (i < str.length) {
    x += delta();
    y += delta();
    pts.push({ latitude: x / 1e6, longitude: y / 1e6 });
  }
  return pts;
}
const bearing = (a: Point, b: Point) =>
  (Math.atan2(
    (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180),
    b.latitude - a.latitude,
  ) *
    180) /
  Math.PI;
export class NationalMap {
  cache = new Map<number, Tile>();
  loading = new Map<number, Promise<Tile>>();
  store: TileStore;
  constructor(store: TileStore) {
    this.store = store;
  }
  async tile(id: number) {
    const hit = this.cache.get(id);
    if (hit) return hit;
    const waiting = this.loading.get(id);
    if (waiting) return waiting;
    const get = this.store
      .read("g" + id)
      .then((bytes) => {
        const value = new Tile(bytes);
        if (this.cache.size >= 80)
          this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(id, value);
        return value;
      })
      .finally(() => this.loading.delete(id));
    this.loading.set(id, get);
    return get;
  }
  async ready(id: number, mode: Mode) {
    const t = await this.tile(id);
    if (t.metrics[mode]) return t;
    const key = (mode === "walk" ? "w" : "d") + id;
    if (this.store.has(key)) {
      const b = await this.store.read(key),
        data = b.byteOffset % 4 === 0 ? b : b.slice();
      t.metrics[mode] = {
        components: new Int32Array(data.buffer, data.byteOffset, t.count),
        landmarks: new Uint16Array(
          data.buffer,
          data.byteOffset + t.count * 4,
          t.count * 8,
        ),
      };
    }
    return t;
  }
  async nearest(p: Point, mode: Mode) {
    if (!korea(p)) return [];
    const center = tileOf(p),
      result: { v: number; d: number }[] = [];
    for (const dy of [-48, 0, 48])
      for (const dx of [-1, 0, 1]) {
        const k = center + dy + dx;
        if (!this.store.has("g" + k)) continue;
        const west = 123 + (k % 48) / 4,
          south = 32 + Math.floor(k / 48) / 4;
        if (
          p.latitude < south - 0.005 ||
          p.latitude > south + 0.255 ||
          p.longitude < west - 0.007 ||
          p.longitude > west + 0.257
        )
          continue;
        const t = await this.tile(k);
        for (let v = 0; v < t.count; v++) {
          const d = distance(p, t.point(v));
          if (d > 480) continue;
          let valid = false;
          for (let i = t.begin(v); i < t.end(v); i += 6)
            if (t.a[i + 4] & mask(mode)) {
              valid = true;
              break;
            }
          if (valid) result.push({ v: k * CAP + v, d });
        }
      }
    result.sort((a, b) => a.d - b.d);
    return result.filter((x) => x.d <= result[0].d + 55).slice(0, 8);
  }
  async search(q: string, near: Point | null) {
    const key = placeKey(q);
    if (!key) return [];
    const bucket = "p" + (key.charCodeAt(0) % 101);
    if (!this.store.has(bucket)) return [];
    const rows = (await this.store.json(bucket)) as [
      string,
      number,
      number,
      string,
      number,
    ][];
    const ranked = rows
      .filter((r) => r[0].toLowerCase().replace(/\s+/g, "").startsWith(key))
      .map((r) => {
        const p = {
          name: r[0],
          latitude: r[1] / 1e6,
          longitude: r[2] / 1e6,
          category: r[3],
        };
        return {
          p,
          rank:
            r[4] + (r[0].toLowerCase().replace(/\s/g, "") === key ? -30 : 0),
          d: near ? distance(near, p) : 0,
        };
      })
      .sort(
        (a, b) =>
          a.rank - b.rank || a.d - b.d || a.p.name.length - b.p.name.length,
      );
    const places: Place[] = [];
    const groups = new Map<string, Place[]>();
    for (const { p } of ranked) {
      const name = p.name.toLowerCase().replace(/\s+/g, "");
      const earlier = groups.get(name) || [];
      if (earlier.some((v) => distance(v, p) < 500)) continue;
      earlier.push(p);
      groups.set(name, earlier);
      places.push(p);
      if (places.length === 35) break;
    }
    return places;
  }
  async details(p: Place): Promise<Place | null> {
    const key = "poiExtra" + tileOf(p);
    if (!this.store.has(key)) return null;
    const rows = (await this.store.json(key)) as Place[];
    const same = rows
      .filter(
        (x) =>
          x.name.replace(/\s/g, "") === p.name.replace(/\s/g, "") &&
          distance(p, x) < 150,
      )
      .sort((a, b) => distance(a, p) - distance(b, p))[0];
    return same ? { ...p, ...same } : null;
  }
  async discover(
    center: Point,
    outer: { latitudeDelta: number; longitudeDelta: number },
    category: string,
  ) {
    const rows: Place[] = [];
    const lat = Math.min(0.25, outer.latitudeDelta) / 2,
      lon = Math.min(0.25, outer.longitudeDelta) / 2;
    for (
      let y = Math.floor((center.latitude - lat - 32) * 4);
      y <= Math.floor((center.latitude + lat - 32) * 4);
      y++
    ) {
      for (
        let x = Math.floor((center.longitude - lon - 123) * 4);
        x <= Math.floor((center.longitude + lon - 123) * 4);
        x++
      ) {
        const key = "poiExtra" + (y * 48 + x);
        if (!this.store.has(key)) continue;
        const records = (await this.store.json(key)) as Place[];
        for (const p of records)
          if (
            p.category === category &&
            Math.abs(p.latitude - center.latitude) <= lat &&
            Math.abs(p.longitude - center.longitude) <= lon
          )
            rows.push(p);
      }
    }
    return rows
      .sort((a, b) => distance(center, a) - distance(center, b))
      .slice(0, 60);
  }
  async parkingNearby(p: Point): Promise<ParkingResults> {
    const hits: { place: Place; meters: number }[] = [];
    const t = tileOf(p);
    for (const dy of [-48, 0, 48])
      for (const dx of [-1, 0, 1]) {
        const tile = t + dy + dx;
        let places: Place[];
        if (this.store.has("park" + tile)) {
          places = (await this.store.json("park" + tile)) as Place[];
        } else if (this.store.has("k" + tile)) {
          // Older extracts lack parking type. Preserve them as unclassified.
          const rows = (await this.store.json("k" + tile)) as [
            string,
            number,
            number,
          ][];
          places = rows.map(([name, lat, lon]) => ({
            name,
            latitude: lat / 1e6,
            longitude: lon / 1e6,
            category: "주차장",
            parkingKind: "unknown",
          }));
        } else continue;
        for (const place of places) {
          const meters = distance(p, place);
          if (meters <= parkingRadius) hits.push({ place, meters });
        }
      }
    hits.sort((a, b) => a.meters - b.meters);
    return {
      all: hits.slice(0, 25).map((hit) => hit.place),
      surface: hits
        .filter((hit) => hit.place.parkingKind === "surface")
        .slice(0, 25)
        .map((hit) => hit.place),
    };
  }
  async parking(p: Point, view: ParkingView = "all") {
    return (await this.parkingNearby(p))[view];
  }
  async itinerary(
    start: Point,
    end: Point,
    mode: Mode,
    limit: number,
    cancelled: () => boolean,
    via: Place[],
  ) {
    if (!via.length) return this.route(start, end, mode, limit, cancelled);
    let from = start;
    const result: Route = {
      points: [],
      meters: [],
      seconds: 0,
      length: 0,
      tunnels: [],
      turns: [],
      viaOffsets: [],
    };
    for (const [index, to] of [...via, end].entries()) {
      if (cancelled()) return null;
      const leg = await this.route(from, to, mode, limit, cancelled, index > 0);
      if (!leg) return null;
      if (index && distance(from, leg.points[0]) > 1) return null;
      const base = result.length;
      leg.points.forEach((p, i) => {
        if (index && !i) return;
        result.points.push(p);
        result.meters.push(base + leg.meters[i]);
      });
      for (const turn of leg.turns)
        result.turns.push({ ...turn, at: turn.at + base });
      for (const t of leg.tunnels)
        result.tunnels.push({ ...t, at: t.at + base, end: t.end + base });
      result.length += leg.length;
      result.seconds += leg.seconds;
      from = leg.points[leg.points.length - 1];
      if (index < via.length) {
        result.viaOffsets!.push(result.length);
        result.turns.push({
          at: result.length,
          label: via[index].name + " 경유",
        });
      }
    }
    return result;
  }
  async route(
    start: Point,
    end: Point,
    mode: Mode,
    limit: number,
    cancel = () => false,
    exactStart = false,
  ): Promise<Route | null> {
    const candidates = await this.nearest(start, mode),
      sources = exactStart ? candidates.filter((v) => v.d < 1) : candidates,
      ends = await this.nearest(end, mode);
    if (!sources.length || !ends.length) return null;
    const speed = mode === "walk" ? 1.3 : 25,
      flag = mask(mode);
    const goal = new Map(ends.map((x) => [x.v, x.d / 1.3]));
    const components = new Set<number>(),
      low = new Int32Array(8).fill(65535),
      high = new Int32Array(8);
    for (const e of ends) {
      const t = await this.ready(parts(e.v), mode),
        l = e.v % CAP,
        m = t.metrics[mode];
      if (!m) continue;
      components.add(m.components[l]);
      for (let j = 0; j < 8; j++) {
        const d = m.landmarks[l * 8 + j];
        low[j] = Math.min(low[j], d);
        high[j] = Math.max(high[j], d);
      }
    }
    function heuristic(t: Tile, l: number) {
      const a = t.a,
        dy = (a[3 + 2 * l] / 1e6 - end.latitude) * 110000,
        dx = (a[4 + 2 * l] / 1e6 - end.longitude) * 84500;
      let h = Math.hypot(dx, dy) / speed;
      const m = t.metrics[mode];
      if (m)
        for (let j = 0; j < 8; j++) {
          const d = m.landmarks[l * 8 + j];
          if (d !== 65535 && high[j] !== 65535)
            h = Math.max(h, (low[j] - d - 1) * 15, (d - high[j] - 1) * 15);
        }
      return h;
    }
    const queue = new Queue(),
      cost = new Map<number, number>(),
      prev = new Map<number, [number, number, number, number]>();
    const startNodes = new Set<number>();
    // Use an additional state only at junctions with turn restrictions.
    const special = new Map<string, number>(),
      nodeOf = new Map<number, number>();
    let serial = -1;
    const state = (v: number, id: number) => {
      const k = v + "/" + id;
      let s = special.get(k);
      if (s === undefined) {
        s = serial--;
        special.set(k, s);
        nodeOf.set(s, v);
      }
      return s;
    };
    for (const src of sources) {
      const t = await this.ready(parts(src.v), mode),
        l = src.v % CAP,
        cc = t.metrics[mode]?.components[l];
      if (cc !== undefined && !components.has(cc)) continue;
      cost.set(src.v, src.d / 1.3);
      startNodes.add(src.v);
      queue.push(src.v, src.d / 1.3 + heuristic(t, l));
    }
    let best = Infinity,
      last: number | null = null,
      iterations = 0;
    const closed = new Set<number>();
    while (queue.items.length) {
      if (iterations++ % 1800 === 0) {
        if (cancel()) throw new Error("cancelled");
        await new Promise<void>((r) => setTimeout(r, 0));
      }
      const job = queue.pop(),
        s = job.v;
      if (job.cost >= best) break;
      if (closed.has(s)) continue;
      closed.add(s);
      const v = nodeOf.get(s) ?? s,
        local = v % CAP,
        t = this.cache.get(parts(v)) ?? (await this.ready(parts(v), mode)),
        g = cost.get(s)!;
      const arrival = prev.get(s),
        penalty = goal.get(v);
      if (penalty !== undefined && arrival && g + penalty < best) {
        best = g + penalty;
        last = s;
      }
      const restrictions = mode === "drive" ? t.rules.get(local) : undefined;
      for (let i = t.begin(local); i < t.end(local); i += 6) {
        const a = t.a,
          other = a[i],
          edge = a[i + 1],
          way = a[i + 2],
          packed = a[i + 4],
          tunnel = a[i + 5];
        if (!(packed & flag) || tunnel > limit) continue;
        if (restrictions && arrival) {
          let onlyTurn = false,
            allowedTurn = false,
            blockedTurn = false;
          for (const [from, to, only, uturn] of restrictions) {
            if (from !== arrival[2]) continue;
            const matches =
              way === to && (!uturn || from !== to || edge === -arrival[1]);
            if (only) {
              onlyTurn = true;
              allowedTurn ||= matches;
            } else blockedTurn ||= matches;
          }
          if (blockedTurn || (onlyTurn && !allowedTurn)) continue;
        }
        const dest =
          parts(other) === parts(v)
            ? t
            : this.cache.get(parts(other))?.metrics[mode]
              ? this.cache.get(parts(other))!
              : await this.ready(parts(other), mode);
        const ns =
          mode === "drive" && dest.rules.has(other % CAP)
            ? state(other, edge)
            : other;
        if (closed.has(ns)) continue;
        const sec =
            a[i + 3] / 10 / (mode === "walk" ? 1.3 : (packed >> 2) / 3.6),
          ng = g + sec;
        if (ng >= (cost.get(ns) ?? Infinity)) continue;
        cost.set(ns, ng);
        prev.set(ns, [s, edge, way, tunnel]);
        queue.push(ns, ng + heuristic(dest, other % CAP));
      }
    }
    if (last === null) return null;
    const steps: { edge: number; tunnel: number; intersection: boolean }[] = [];
    let total = 0;
    for (let s = last; prev.has(s);) {
      const [parent, edge, , tunnel] = prev.get(s)!;
      const v = nodeOf.get(parent) ?? parent;
      const t = this.cache.get(parts(v)) ?? (await this.ready(parts(v), mode));
      let branches = 0;
      for (let i = t.begin(v % CAP); i < t.end(v % CAP); i += 6)
        if (t.a[i + 4] & flag) branches++;
      steps.push({ edge, tunnel, intersection: branches >= 2 });
      s = parent;
      if (startNodes.has(s) && !prev.has(s)) {
        total = cost.get(last)! - cost.get(s)!;
        break;
      }
    }
    const points: Point[] = [],
      meters: number[] = [],
      turns: Step[] = [],
      tunnels: Route["tunnels"] = [];
    let length = 0;
    let chunk = -1,
      geom: [string, string][] = [],
      lastTunnel = false;
    for (const step of steps.reverse()) {
      if (cancel()) throw new Error("cancelled");
      const id = Math.abs(step.edge) - 1,
        t = parts(id);
      if (t !== chunk) {
        geom = (await this.store.json("s" + t)) as [string, string][];
        chunk = t;
      }
      const [name, line] = geom[id % CAP],
        pts = decode(line);
      if (step.edge < 0) pts.reverse();
      const at = length;
      if (points.length > 1 && pts.length > 1 && step.intersection) {
        let a = points.length - 2,
          b = 1;
        while (a > 0 && length - meters[a] < 14) a--;
        while (b < pts.length - 1 && distance(pts[0], pts[b]) < 14) b++;
        const angle =
          ((bearing(pts[0], pts[b]) - bearing(points[a], pts[0]) + 540) % 360) -
          180;
        if (Math.abs(angle) > 35) {
          const label =
            (Math.abs(angle) > 155 ? "유턴" : angle > 0 ? "우회전" : "좌회전") +
            (name ? " · " + name : "");
          turns.push({ at, label });
        }
      }
      for (const p of pts) {
        const d = points.length ? distance(points[points.length - 1], p) : 0;
        if (points.length && d < 0.02) continue;
        length += d;
        points.push(p);
        meters.push(length);
      }
      const label = name || "터널·지하 통로",
        previous = tunnels[tunnels.length - 1];
      if (step.tunnel) {
        if (lastTunnel && previous.name === label) {
          previous.end = length;
          previous.length = Math.max(previous.length, step.tunnel);
        } else
          tunnels.push({ name: label, at, end: length, length: step.tunnel });
      }
      lastTunnel = step.tunnel > 0;
    }
    return points.length >= 2
      ? { points, meters, length, seconds: total, turns, tunnels }
      : null;
  }
}
export function project(p: Point, r: Route, prior: number) {
  let score = Infinity,
    away = Infinity,
    at = 0;
  const cosine = Math.cos((p.latitude * Math.PI) / 180);
  for (let i = 1; i < r.points.length; i++) {
    const a = r.points[i - 1],
      b = r.points[i];
    const dx = (b.longitude - a.longitude) * cosine,
      dy = b.latitude - a.latitude,
      x = (p.longitude - a.longitude) * cosine,
      y = p.latitude - a.latitude;
    const f = Math.max(
      0,
      Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)),
    );
    const d = 111320 * Math.hypot(x - f * dx, y - f * dy),
      m = r.meters[i - 1] + f * (r.meters[i] - r.meters[i - 1]);
    const v = d + Math.min(24, Math.abs(m - prior) * 0.01);
    if (v < score) {
      score = v;
      away = d;
      at = m;
    }
  }
  return { at, away };
}
