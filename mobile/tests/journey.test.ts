import assert from "node:assert/strict";
import { map } from "./store";
import {
  previewOrigin,
  previewDestination,
  previewSettings,
  pointAt,
  recommend,
  tunnelNotice,
} from "../src/navigation/experience";
import { project } from "../src/navigation/national";
import { fitCamera, screen } from "../src/map/camera";
async function main() {
  const fast = await map.itinerary(
    previewOrigin,
    previewDestination,
    "drive",
    Infinity,
    () => false,
    [],
  );
  const avoid = await map.itinerary(
    previewOrigin,
    previewDestination,
    "drive",
    0,
    () => false,
    [],
  );
  assert(fast && avoid);
  assert(fast.tunnels.some((t) => t.name === "도솔터널"));
  assert.equal(avoid.tunnels.length, 0);
  assert(recommend({ fast, avoid }, previewSettings).choice === "avoid");
  assert.equal(recommend({ fast, avoid: null }, previewSettings).choice, null);
  assert.equal(
    recommend(
      { fast, avoid: { ...avoid, seconds: fast.seconds + 601 } },
      previewSettings,
    ).choice,
    null,
  );
  const tunnel = fast.tunnels.find((t) => t.name === "도솔터널")!;
  const at = tunnel.at - 350,
    fix = pointAt(fast, at),
    tracking = project(fix, fast, at);
  assert(Math.abs(tracking.at - at) < 2);
  assert(tracking.away < 1);
  const alert = tunnelNotice(fast, tracking.at, true, false);
  assert(alert && !alert.inside && alert.name === "도솔터널");
  assert(Math.abs(alert.remaining - 350) < 2);
  assert.equal(
    tunnelNotice(fast, at, false, false),
    null,
    "no stale GPS distance",
  );
  assert.equal(
    tunnelNotice(fast, at, true, true),
    null,
    "no off-route distance",
  );
  assert.equal(tunnelNotice(fast, tunnel.at - 501, true, false), null);
  assert(tunnelNotice(fast, tunnel.at + 100, true, false)?.inside);
  assert.equal(tunnelNotice(fast, tunnel.end + 1, true, false), null);
  assert.equal(tunnelNotice(avoid, at, true, false), null);
  for (const height of [300, 430, 650]) {
    const pad = { left: 35, right: 65, top: 132, bottom: 48 };
    const c = fitCamera(avoid.points, 393, height, pad);
    for (const p of avoid.points) {
      const q = screen(p, c, 393, height);
      assert(q.x >= pad.left - 0.1 && q.x <= 393 - pad.right + 0.1);
      assert(q.y >= pad.top - 0.1 && q.y <= height - pad.bottom + 0.1);
    }
  }
  console.log(
    JSON.stringify(
      {
        origin: previewOrigin,
        destination: previewDestination,
        fast: {
          length: fast.length,
          seconds: fast.seconds,
          tunnels: fast.tunnels,
        },
        avoid: {
          length: avoid.length,
          seconds: avoid.seconds,
          tunnels: avoid.tunnels,
        },
        previewPoint: fix,
        alert,
      },
      null,
      2,
    ),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
