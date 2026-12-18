import assert from "node:assert/strict";
import { map } from "./store";
import { answerJourneyQuestion } from "../src/navigation/assistant";
import { interpret } from "../src/navigation/commands";
import { previewSettings, recommend } from "../src/navigation/experience";
import { NationalMap } from "../src/navigation/national";
import { parkingAtDestination } from "../src/navigation/parking";
import { distance, tileOf, type Place } from "../src/navigation/region";

async function main() {
  const [campus] = await map.search("대전건양대메디컬캠퍼스", null);
  const [station] = await map.search("서울역", null);
  assert.equal(campus?.name, "건양대학교 대전메디컬캠퍼스");
  assert.equal(station?.name, "서울역");
  const fast = await map.route(campus, station, "drive", Infinity);
  const avoid = await map.route(campus, station, "drive", 0);
  assert(fast && avoid && fast.length > 140_000);
  assert(fast.tunnels.length > 0);
  assert.equal(avoid.tunnels.length, 0);
  assert.equal(recommend({ fast, avoid }, previewSettings).choice, "avoid");
  assert.equal(
    recommend({ fast, avoid }, { ...previewSettings, budget: 5 }).choice,
    null,
  );

  const parking = await map.parkingNearby(station);
  assert(parking.surface.length > 0);
  assert(
    parking.surface.every(
      (p) => p.parkingKind === "surface" && distance(station, p) <= 3500,
    ),
  );
  const [lot] = parking.surface;
  const driveToParking = await map.route(campus, lot, "drive", 0);
  const walkToStation = await map.route(lot, station, "walk", 0);
  assert(driveToParking && walkToStation);
  assert.equal(driveToParking.tunnels.length, 0);

  const underground: Place = {
    ...station,
    name: "지하 후보",
    parkingKind: "underground",
  };
  const other: Place[] = Array.from({ length: 26 }, (_, index) => ({
    ...station,
    name: `유형 미등록 ${index}`,
    latitude: station.latitude + (index + 1) * 0.00001,
    parkingKind: "unknown",
  }));
  const tile = "park" + tileOf(station);
  const fixture = new NationalMap({
    has: (key) => key === tile,
    read: async () => new Uint8Array(),
    json: async () => [underground, ...other, lot],
  });
  const candidates = await fixture.parkingNearby(station);
  assert.equal(candidates.all.length, 25);
  assert.deepEqual(candidates.surface, [lot]);
  assert.equal(parkingAtDestination(station, candidates)?.surface, lot);
  assert.match(parkingAtDestination(station, candidates)!.text, /지하 주차장/);
  assert.equal(
    parkingAtDestination(station, { ...candidates, surface: [] })?.surface,
    null,
  );

  const progress = {
    pair: { fast, avoid },
    route: fast,
    prefs: previewSettings,
    driving: true,
    progress: null,
  };
  assert.match(
    answerJourneyQuestion("회피로 가면 몇 분 더 걸려?", progress)!,
    /약 8분 추가/,
  );
  assert.match(
    answerJourneyQuestion("다음 터널까지 얼마나 남았어?", progress)!,
    /GPS/,
  );
  assert.match(
    answerJourneyQuestion("다음 터널까지 얼마나 남았어?", {
      ...progress,
      route: avoid,
      progress: 0,
    })!,
    /없어요/,
  );
  assert.equal(
    interpret("목적지 근처 지상 주차장 찾아줘").surfaceParking,
    true,
  );
  assert.equal(
    interpret("현재 위치 근처 지하 말고 주차장 찾아줘").currentPositionParking,
    true,
  );
  console.log(
    JSON.stringify(
      {
        from: campus.name,
        to: station.name,
        fast: {
          km: fast.length / 1000,
          minutes: fast.seconds / 60,
          tunnels: fast.tunnels.length,
        },
        avoid: {
          km: avoid.length / 1000,
          minutes: avoid.seconds / 60,
          tunnels: avoid.tunnels.length,
        },
        addedMinutes: (avoid.seconds - fast.seconds) / 60,
        surfaceLot: {
          name: lot.name,
          straightMeters: distance(station, lot),
          walkMeters: walkToStation.length,
        },
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
