import { Asset } from "expo-asset";
import { unzlibSync, strFromU8 } from "fflate";
import { displayTiles } from "../../assets/display/catalog";
import type { DisplayTile } from "./data";
export type { DisplayTile, Feature } from "./data";
const cache = new Map<string, DisplayTile>();
export async function getTile(key: string): Promise<DisplayTile> {
  if (cache.has(key)) return cache.get(key)!;
  if (!Object.hasOwn(displayTiles, key)) return { r: [], a: [], l: [] };
  const asset = Asset.fromModule(displayTiles[key]);
  const response = await fetch(asset.uri);
  if (!response.ok) throw Error("지도 자료를 불러오지 못했어요.");
  const data: DisplayTile = JSON.parse(
    strFromU8(unzlibSync(new Uint8Array(await response.arrayBuffer()))),
  );
  if (cache.size >= 12) cache.delete(cache.keys().next().value!);
  cache.set(key, data);
  return data;
}
