import assert from "node:assert/strict";
import { parseGpx, exportGpx } from "../src/navigation/gpx";
import { map } from "./store";
async function main() {
  const sample = exportGpx("산책 & 휴식", [
    { latitude: 36.3024, longitude: 127.3375 },
    { latitude: 36.303, longitude: 127.338 },
  ]);
  const tracks = parseGpx(sample);
  assert.equal(tracks.length, 1);
  assert(tracks[0].length > 0);
  assert.equal(
    parseGpx(
      sample.replace(
        "</gpx>",
        '<trk><trkseg><trkpt lat="37.55" lon="126.97"/><trkpt lat="37.551" lon="126.97"/></trkseg></trk></gpx>',
      ),
    ).length,
    2,
  );
  assert.throws(() => parseGpx(sample.replace('lat="36.3024"', 'lat="90"')));
  assert.throws(() => parseGpx("<gpx></gpx>"));
  const seoul = { latitude: 37.5547, longitude: 126.9707 };
  const hits = await map.discover(
    seoul,
    { latitudeDelta: 0.02, longitudeDelta: 0.02 },
    "카페",
  );
  assert(hits.length > 0);
  assert(
    hits.every(
      (p) =>
        p.category === "카페" &&
        Math.abs(p.latitude - seoul.latitude) <= 0.01 &&
        Math.abs(p.longitude - seoul.longitude) <= 0.01,
    ),
  );
  const end = { latitude: 37.5663, longitude: 126.9779 };
  const base = await map.route(seoul, end, "walk", 0);
  assert(base);
  const stop = {
    ...base.points[Math.floor(base.points.length / 2)],
    name: "중간 지점",
  };
  const route = await map.itinerary(seoul, end, "walk", 0, () => false, [stop]);
  assert(route);
  assert.equal(route.viaOffsets?.length, 1);
  assert.equal(route.points.length, route.meters.length);
  assert.equal(route.tunnels.length, 0);
  assert(route.meters.every((v, i, a) => !i || v >= a[i - 1]));
  const drive = await map.itinerary(seoul, end, "drive", 0, () => false, [
    stop,
  ]);
  assert(drive);
  assert.equal(drive.tunnels.length, 0);
  assert(drive.viaOffsets?.length === 1);
  assert(
    drive.points.every(
      (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
    ),
  );
  for (const p of hits.slice(0, 3)) {
    const details = await map.details(p);
    assert(details && details.name === p.name);
  }
  console.log("업종 결과", hits.length, "경유 경로", Math.round(route.length));
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
