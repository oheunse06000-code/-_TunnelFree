import { Asset } from "expo-asset";
import { strFromU8, unzlibSync } from "fflate";
import { catalog } from "../../assets/korea/catalog";
import { NationalMap } from "./national";
const cache = new Map<string, unknown>();
async function read(name: string) {
  const asset = Asset.fromModule(catalog[name]);
  const response = await fetch(asset.uri);
  if (!response.ok) throw Error("전국 데이터 조각을 불러오지 못했어요.");
  return unzlibSync(new Uint8Array(await response.arrayBuffer()));
}
export const national = new NationalMap({
  has: (n) => Object.hasOwn(catalog, n),
  read,
  async json(n) {
    if (cache.has(n)) return cache.get(n);
    const value = JSON.parse(strFromU8(await read(n)));
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    cache.set(n, value);
    return value;
  },
});
