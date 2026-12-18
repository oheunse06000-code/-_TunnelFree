"""Index parking types from a South Korea OSM extract for offline search."""

import json
import math
import sys
import zlib
from collections import Counter, defaultdict
from pathlib import Path

import osmium


RESTRICTED = {
    "agricultural", "emergency", "forestry", "military", "no", "permit",
    "private", "residents", "staff",
}
STRUCTURE = {"multi-storey", "rooftop", "garage_boxes", "carports"}
STREET = {"lane", "street_side", "on_street"}


def parking_kind(tags):
    kind = tags.get("parking")
    if kind == "underground" or tags.get("location") == "underground":
        return "underground"
    levels = (tags.get("level") or "").split(";")
    if any(level.strip().startswith("-") for level in levels):
        if all(level.strip().startswith("-") for level in levels):
            return "underground"
        return "structure"
    if kind == "surface":
        return "surface"
    if kind in STRUCTURE:
        return "structure"
    if kind in STREET:
        return "street"
    return "unknown"


class Parking(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.tiles = defaultdict(list)
        self.seen = set()

    def add(self, tags, lat, lon):
        if tags.get("amenity") != "parking":
            return
        access = next(
            (tags.get(k) for k in ("motorcar", "motor_vehicle", "vehicle", "access")
             if tags.get(k)),
            None,
        )
        if access in RESTRICTED or tags.get("parking") == "layby":
            return
        if not (32.8 <= lat <= 38.8 and 124 <= lon <= 132.1):
            return
        kind = parking_kind(tags)
        name = tags.get("name:ko") or tags.get("name") or "주차장"
        key = (name, round(lat, 5), round(lon, 5), kind)
        if key in self.seen:
            return
        self.seen.add(key)
        tile = math.floor((lat - 32) * 4) * 48 + math.floor((lon - 123) * 4)
        row = {
            "name": name,
            "latitude": round(lat, 6),
            "longitude": round(lon, 6),
            "category": "주차장",
            "parkingKind": kind,
        }
        if access:
            row["parkingAccess"] = access
        if tags.get("fee") in ("yes", "no"):
            row["fee"] = tags["fee"]
        self.tiles[tile].append(row)

    def node(self, node):
        if node.tags.get("amenity") == "parking" and node.location.valid():
            self.add(node.tags, node.location.lat, node.location.lon)

    def way(self, way):
        if way.tags.get("amenity") != "parking" or way.is_closed():
            return
        points = [node.location for node in way.nodes if node.location.valid()]
        if points:
            point = points[len(points) // 2]
            self.add(way.tags, point.lat, point.lon)

    def area(self, area):
        if area.tags.get("amenity") != "parking":
            return
        for ring in area.outer_rings():
            points = [node.location for node in ring if node.location.valid()]
            if len(points) > 1 and points[0] == points[-1]:
                points.pop()
            if points:
                # The point anchors a nearby road route. It is not an entrance.
                self.add(area.tags, sum(p.lat for p in points) / len(points),
                         sum(p.lon for p in points) / len(points))


def main(source, root):
    parking = Parking()
    parking.apply_file(source, locations=True)
    catalog = root / "catalog.ts"
    entries = [line for line in catalog.read_text(encoding="utf-8").splitlines()
               if not line.startswith('  "park') and line.strip() != "};"]
    counts = Counter()
    for asset in root.glob("park*.tfz"):
        asset.unlink()
    for tile, rows in sorted(parking.tiles.items()):
        name = f"park{tile}"
        data = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
        (root / f"{name}.tfz").write_bytes(zlib.compress(data.encode(), 9))
        entries.append(f'  "{name}": require("./{name}.tfz"),')
        counts.update(row["parkingKind"] for row in rows)
    catalog.write_text("\n".join(entries + ["};", ""]), encoding="utf-8")
    print(dict(counts), len(parking.tiles), "tiles", flush=True)


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
