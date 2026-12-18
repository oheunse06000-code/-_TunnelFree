import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import {
  cameraFor,
  bounds,
  screen,
  world,
  point,
  anchoredZoom,
  fromScreen,
  gestureCamera,
} from "../src/map/camera";
import { paint } from "../src/map/paint";
import type { DisplayTile } from "../src/map/data";
const user = { latitude: 36.3024, longitude: 127.3375 };
const camera = cameraFor(
  { ...user, latitudeDelta: 0.0045, longitudeDelta: 0.0045 },
  393,
  550,
);
assert(camera.zoom > 16 && camera.zoom < 18);
assert.deepEqual(screen(user, camera, 393, 550), { x: 196.5, y: 275 });
const visible = bounds(camera, 393, 550);
assert(visible.latitudeDelta < 0.006);
const a = world(user),
  roundtrip = point(a.x, a.y);
assert(Math.abs(roundtrip.latitude - user.latitude) < 1e-8);
const screenPoint = { x: 105, y: 200 };
const anchor = point(
  camera.x + (screenPoint.x - 393 / 2) / (256 * 2 ** camera.zoom),
  camera.y + (screenPoint.y - 550 / 2) / (256 * 2 ** camera.zoom),
);
const zoom = anchoredZoom(camera, camera.zoom + 1, 105, 200, 393, 550);
const after = screen(anchor, zoom, 393, 550);
assert(Math.hypot(after.x - 105, after.y - 200) < 1e-6);
const rotated = gestureCamera(
  camera,
  camera.zoom + 0.4,
  67,
  105,
  200,
  135,
  230,
  393,
  550,
);
const movedAnchor = screen(anchor, rotated, 393, 550);
assert(Math.hypot(movedAnchor.x - 135, movedAnchor.y - 230) < 1e-6);
const inverse = fromScreen(movedAnchor.x, movedAnchor.y, rotated, 393, 550);
assert(Math.abs(inverse.latitude - anchor.latitude) < 1e-8);
assert(Math.abs(inverse.longitude - anchor.longitude) < 1e-8);
const rotatedBox = bounds(rotated, 393, 550);
assert(rotatedBox.latitudeDelta > 0 && rotatedBox.longitudeDelta > 0);
const tiles = [];
for (let x = 3495; x <= 3497; x++)
  for (let y = 1603; y <= 1605; y++) {
    const key = "12_" + x + "_" + y;
    const file = path.join("assets/display", key + ".tfz");
    if (fs.existsSync(file))
      tiles.push({
        key,
        data: JSON.parse(
          inflateSync(fs.readFileSync(file)).toString(),
        ) as DisplayTile,
      });
  }
const result = paint(tiles, camera, 393, 550);
assert(Object.keys(result.paths).some((x) => x.startsWith("r:")));
assert(result.paths["a:building"]?.length > 100);
assert(result.labels.length > 2);
assert(
  result.labels.every(
    (p) =>
      p.latitude > 36.298 &&
      p.latitude < 36.307 &&
      p.longitude > 127.33 &&
      p.longitude < 127.344,
  ),
);
console.log(
  "Initial location zoom",
  camera.zoom.toFixed(2),
  "visible local labels",
  result.labels.length,
  "paint layers",
  Object.keys(result.paths).length,
);
console.log(result.labels.map((p) => p.name).join(", "));
