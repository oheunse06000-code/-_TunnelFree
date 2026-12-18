import { File, Paths } from "expo-file-system";
export function load<T>(name: string, fallback: T): T {
  try {
    const f = new File(Paths.document, name + ".json");
    return f.exists ? JSON.parse(f.textSync()) : fallback;
  } catch {
    return fallback;
  }
}
export function save(name: string, data: unknown) {
  const f = new File(Paths.document, name + ".json");
  if (!f.exists) f.create();
  f.write(JSON.stringify(data));
}
