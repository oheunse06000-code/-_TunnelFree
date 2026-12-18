import type { Point } from "../navigation/region";
export type Camera = { x: number; y: number; zoom: number; bearing?: number };
export type Region = Point & { latitudeDelta: number; longitudeDelta: number };
export function world(p: Point) {
  const lat = (Math.max(-80, Math.min(80, p.latitude)) * Math.PI) / 180;
  return {
    x: (p.longitude + 180) / 360,
    y: (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2,
  };
}
export function point(x: number, y: number): Point {
  return {
    longitude: x * 360 - 180,
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - y * 2))) * 180) / Math.PI,
  };
}
export function cameraFor(r: Region, width: number, height: number): Camera {
  const c = world(r);
  const top = world({ ...r, latitude: r.latitude + r.latitudeDelta / 2 });
  const bottom = world({ ...r, latitude: r.latitude - r.latitudeDelta / 2 });
  return {
    ...c,
    zoom: Math.max(
      5,
      Math.min(
        19,
        Math.log2(
          Math.min(
            width / (r.longitudeDelta / 360),
            height / Math.max(0.000001, bottom.y - top.y),
          ) / 256,
        ),
      ),
    ),
  };
}
export function bounds(c: Camera, w: number, h: number): Region {
  const s = 256 * 2 ** c.zoom;
  const angle = ((c.bearing ?? 0) * Math.PI) / 180;
  const width = Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h;
  const height = Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * h;
  const a = point(c.x - width / 2 / s, c.y - height / 2 / s);
  const b = point(c.x + width / 2 / s, c.y + height / 2 / s);
  return {
    ...point(c.x, c.y),
    longitudeDelta: b.longitude - a.longitude,
    latitudeDelta: a.latitude - b.latitude,
  };
}
export function screen(p: Point, c: Camera, w: number, h: number) {
  const q = world(p),
    s = 256 * 2 ** c.zoom;
  return rotateScreen(
    (q.x - c.x) * s + w / 2,
    (q.y - c.y) * s + h / 2,
    c,
    w,
    h,
  );
}
export function rotateScreen(
  x: number,
  y: number,
  c: Camera,
  w: number,
  h: number,
) {
  const angle = ((c.bearing ?? 0) * Math.PI) / 180;
  const dx = x - w / 2,
    dy = y - h / 2;
  return {
    x: w / 2 + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: h / 2 + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}
export function fromScreen(
  x: number,
  y: number,
  c: Camera,
  w: number,
  h: number,
) {
  const p = rotateScreen(x, y, { ...c, bearing: -(c.bearing ?? 0) }, w, h);
  const scale = 256 * 2 ** c.zoom;
  return point(c.x + (p.x - w / 2) / scale, c.y + (p.y - h / 2) / scale);
}
export function gestureCamera(
  c: Camera,
  zoom: number,
  bearing: number,
  anchorX: number,
  anchorY: number,
  x: number,
  y: number,
  w: number,
  h: number,
): Camera {
  const anchor = world(fromScreen(anchorX, anchorY, c, w, h));
  const offset = rotateScreen(x, y, { ...c, bearing: -bearing }, w, h);
  const scale = 256 * 2 ** zoom;
  return {
    x: anchor.x - (offset.x - w / 2) / scale,
    y: anchor.y - (offset.y - h / 2) / scale,
    zoom,
    bearing,
  };
}
export function anchoredZoom(
  c: Camera,
  zoom: number,
  x: number,
  y: number,
  w: number,
  h: number,
): Camera {
  return gestureCamera(c, zoom, c.bearing ?? 0, x, y, x, y, w, h);
}
export function bounded(c: Camera): Camera {
  return {
    bearing: c.bearing ?? 0,
    x: Math.max((123.8 + 180) / 360, Math.min((132.6 + 180) / 360, c.x)),
    y: Math.max(
      world({ latitude: 39, longitude: 0 }).y,
      Math.min(world({ latitude: 32.5, longitude: 0 }).y, c.y),
    ),
    zoom: Math.max(5, Math.min(19, c.zoom)),
  };
}

export type MapPadding = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export function fitCamera(
  pts: Point[],
  width: number,
  height: number,
  pad: MapPadding,
): Camera {
  const coordinates = pts.map(world);
  const xs = coordinates.map((p) => p.x),
    ys = coordinates.map((p) => p.y);
  const loX = Math.min(...xs),
    hiX = Math.max(...xs),
    loY = Math.min(...ys),
    hiY = Math.max(...ys);
  const zoom = Math.max(
    5,
    Math.min(
      18,
      Math.log2(
        Math.min(
          Math.max(20, width - pad.left - pad.right) /
            Math.max(0.000005, hiX - loX),
          Math.max(20, height - pad.top - pad.bottom) /
            Math.max(0.000005, hiY - loY),
        ) / 256,
      ),
    ),
  );
  const scale = 256 * 2 ** zoom;
  return {
    x: (loX + hiX) / 2 + (pad.right - pad.left) / 2 / scale,
    y: (loY + hiY) / 2 + (pad.bottom - pad.top) / 2 / scale,
    zoom,
  };
}
