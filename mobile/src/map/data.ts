import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { unzlibSync, strFromU8 } from "fflate";
import { displayTiles } from "../../assets/display/catalog";
export type Feature = [kind: string, name: string, coordinates: number[]];
export type DisplayTile = { r: Feature[]; a: Feature[]; l: Feature[] };
const cache = new Map<string, DisplayTile>();
const loading = new Map<string, Promise<DisplayTile>>();
export async function getTile(key: string): Promise<DisplayTile> {
  if (cache.has(key)) return cache.get(key)!;
  if (loading.has(key)) return loading.get(key)!;
  if (!Object.hasOwn(displayTiles, key)) return { r: [], a: [], l: [] };
  const task = (async () => {
    const asset = Asset.fromModule(displayTiles[key]);
    await asset.downloadAsync();
    if (!asset.localUri) throw Error("지도 자료를 불러오지 못했어요.");
    const tile: DisplayTile = JSON.parse(
      strFromU8(unzlibSync(await new File(asset.localUri).bytes())),
    );
    if (cache.size >= 5) cache.delete(cache.keys().next().value!);
    cache.set(key, tile);
    return tile;
  })().finally(() => loading.delete(key));
  loading.set(key, task);
  return task;
}
