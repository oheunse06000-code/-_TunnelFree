import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { unzlibSync, strFromU8 } from "fflate";
import { catalog } from "../../assets/korea/catalog";
import { NationalMap } from "./national";
const cache = new Map<string, unknown>();
async function read(name: string) {
  if (!Object.hasOwn(catalog, name)) throw Error("전국 데이터 조각이 없어요.");
  const asset = Asset.fromModule(catalog[name]);
  await asset.downloadAsync();
  if (!asset.localUri) throw Error("지도 자료 다운로드를 확인해 주세요.");
  return unzlibSync(await new File(asset.localUri).bytes());
}
export const national = new NationalMap({
  has: (n) => Object.hasOwn(catalog, n),
  read,
  async json(n) {
    if (cache.has(n)) return cache.get(n);
    const x = JSON.parse(strFromU8(await read(n)));
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    cache.set(n, x);
    return x;
  },
});
