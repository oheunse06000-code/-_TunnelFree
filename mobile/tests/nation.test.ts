import assert from "node:assert/strict";
import { map } from "./store";
import { korea } from "../src/navigation/region";
import { interpret } from "../src/navigation/commands";
const point = (latitude: number, longitude: number) => ({
  latitude,
  longitude,
});
const cities = [
  ["서울", 37.5547, 126.9707, 37.5663, 126.9779],
  ["부산", 35.1153, 129.0412, 35.1012, 129.0348],
  ["대구", 35.8797, 128.6284, 35.8714, 128.6014],
  ["인천", 37.4758, 126.6169, 37.4851, 126.6151],
  ["광주", 35.1653, 126.9094, 35.1592, 126.9064],
  ["대전", 36.332, 127.4342, 36.3504, 127.3845],
  ["울산", 35.5395, 129.3113, 35.5376, 129.3386],
  ["세종", 36.4801, 127.289, 36.4808, 127.2612],
  ["경기 수원", 37.2661, 126.9996, 37.2774, 127.0153],
  ["강원 춘천", 37.884, 127.7165, 37.8814, 127.7297],
  ["충북 청주", 36.6424, 127.4892, 36.6374, 127.4894],
  ["충남 천안", 36.8096, 127.1464, 36.8194, 127.156],
  ["전북 전주", 35.8242, 127.1481, 35.8151, 127.1512],
  ["전남 목포", 34.7911, 126.3866, 34.8041, 126.3894],
  ["경북 경주", 35.8424, 129.2171, 35.8351, 129.2126],
  ["경남 창원", 35.2274, 128.6816, 35.2248, 128.6892],
  ["제주", 33.5065, 126.4932, 33.4996, 126.5312],
] as const;
async function main() {
  assert(!korea(point(35.68, 139.76)));
  assert(korea(point(33.5, 126.52)));
  assert(korea(point(37.48, 130.9)));
  for (const [name, lat, lon, a, b] of cities) {
    for (const mode of ["walk", "drive"] as const) {
      const r = await map.route(point(lat, lon), point(a, b), mode, 0);
      assert(r, name + " " + mode);
      assert.equal(r.tunnels.length, 0);
      assert(r.length > 0 && Number.isFinite(r.seconds) && r.seconds > 0);
      console.log(name, mode, Math.round(r.length));
    }
  }
  for (const q of ["서울역", "부산역", "제주국제공항", "강릉역", "독도"]) {
    const p = await map.search(q, null);
    console.log(q, p.length, p[0]);
    assert(p.length > 0);
  }
  const cross = await map.route(
    point(37.5547, 126.9707),
    point(35.1153, 129.0412),
    "drive",
    Infinity,
  );
  assert(cross && cross.length > 300000);
  console.log("서울–부산", Math.round(cross.length), cross.tunnels.length);
  const avoid = await map.route(
    point(37.5547, 126.9707),
    point(35.1153, 129.0412),
    "drive",
    0,
  );
  assert(avoid && avoid.tunnels.length === 0);
  console.log("서울–부산 전체회피", Math.round(avoid.length));
  assert.equal(
    await map.route(
      point(35.1153, 129.0412),
      point(33.4996, 126.5312),
      "drive",
      0,
    ),
    null,
  );
  for (const text of [
    "서울역으로 가 줘",
    "서울역으로 가죠.",
    "터널 피해서 부산역까지 가줘",
    "300미터 이하만 허용",
    "안내 시작",
    "안내 종료",
    "도보로",
    "현재 위치",
  ]) {
    const cmd = interpret(text);
    assert.notEqual(cmd.action, "unknown");
    console.log(text, cmd);
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
