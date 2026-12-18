import { distance, korea, type Point } from "./region";
export type TrackSegment = {
  name: string;
  points: Point[];
  length: number;
  meters: number[];
};
const escapeXml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function parseGpx(xml: string): TrackSegment[] {
  if (
    xml.length > 2000000 ||
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    !/<(?:\w+:)?gpx\b/i.test(xml) ||
    !/<\/(?:\w+:)?gpx\s*>/i.test(xml)
  )
    throw Error("2MB 이하의 GPX 파일을 선택해 주세요.");
  xml = xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const parts = [
    ...xml.matchAll(
      /<(?:\w+:)?(trkseg|rte)\b[^>]*>([\s\S]*?)<\/(?:\w+:)?\1\s*>/gi,
    ),
  ];
  const segments: TrackSegment[] = [];
  let total = 0;
  for (const [, kind, part] of parts) {
    const points: Point[] = [];
    const tag = kind.toLowerCase() === "rte" ? "rtept" : "trkpt";
    for (const m of part.matchAll(
      new RegExp("<(?:\\w+:)?" + tag + "\\b([^>]*)>", "gi"),
    )) {
      const attrs = m[1];
      const lat = attrs.match(/\blat\s*=\s*["']([^"']+)["']/i),
        lon = attrs.match(/\blon\s*=\s*["']([^"']+)["']/i);
      if (!lat || !lon) throw Error("좌표가 누락된 GPX 지점이 있어요.");
      const p = { latitude: Number(lat[1]), longitude: Number(lon[1]) };
      if (!korea(p)) throw Error("대한민국 안의 GPX 코스를 선택해 주세요.");
      if (!points.length || distance(points[points.length - 1], p) > 0.02)
        points.push(p);
      if (++total > 20000)
        throw Error("지점이 2만 개 이하인 GPX 파일을 선택해 주세요.");
    }
    if (points.length < 2) continue;
    let length = 0;
    const meters = [0];
    for (let i = 1; i < points.length; i++) {
      length += distance(points[i - 1], points[i]);
      meters.push(length);
    }
    segments.push({
      name: "GPX 구간 " + (segments.length + 1),
      points,
      length,
      meters,
    });
  }
  if (!segments.length)
    throw Error("연속된 트랙 또는 경로 구간이 없는 GPX 파일이에요.");
  return segments;
}
export function exportGpx(name: string, points: Point[]) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="TunnelFree" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>' +
    escapeXml(name) +
    "</name><trkseg>" +
    points
      .map((p) => '<trkpt lat="' + p.latitude + '" lon="' + p.longitude + '"/>')
      .join("") +
    "</trkseg></trk></gpx>"
  );
}
