const names = new Map([
  ["건양대메디컬캠퍼스", "건양대학교대전메디컬캠퍼스"],
  ["대전건양대메디컬캠퍼스", "건양대학교대전메디컬캠퍼스"],
  ["건양대대전메디컬캠퍼스", "건양대학교대전메디컬캠퍼스"],
  ["건양대학교메디컬캠퍼스", "건양대학교대전메디컬캠퍼스"],
  ["대전건양대학교메디컬캠퍼스", "건양대학교대전메디컬캠퍼스"],
]);

export function placeKey(text: string) {
  const key = text.toLowerCase().replace(/\s+/g, "");
  return names.get(key) ?? key;
}
