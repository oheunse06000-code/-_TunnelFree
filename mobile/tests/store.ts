import fs from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { NationalMap } from "../src/navigation/national";
const dir = path.resolve("assets/korea"),
  file = (n: string) => path.join(dir, n + ".tfz");
const cache = new Map<string, unknown>();
export const map = new NationalMap({
  has: (n) => fs.existsSync(file(n)),
  read: async (n) => new Uint8Array(inflateSync(fs.readFileSync(file(n)))),
  json: async (n) => {
    if (!cache.has(n)) {
      if (cache.size >= 6) cache.delete(cache.keys().next().value!);
      cache.set(
        n,
        JSON.parse(inflateSync(fs.readFileSync(file(n))).toString()),
      );
    }
    return cache.get(n);
  },
});
