export function load<T>(name: string, fallback: T): T {
  try {
    const value = localStorage.getItem("tunnelfree:" + name);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}
export function save(name: string, data: unknown) {
  localStorage.setItem("tunnelfree:" + name, JSON.stringify(data));
}
