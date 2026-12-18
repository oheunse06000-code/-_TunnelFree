export type Command = {
  action:
    | "search"
    | "plan"
    | "start"
    | "stop"
    | "settings"
    | "help"
    | "report"
    | "locate"
    | "compare"
    | "parking"
    | "policy"
    | "mode"
    | "unknown"
    | "back"
    | "mute"
    | "unmute"
    | "choose";
  index?: number;
  query?: string;
  policy?: number;
  mode?: "drive" | "walk";
  surfaceParking?: boolean;
  currentPositionParking?: boolean;
};
export function interpret(raw: string): Command {
  const text = raw.replace(/[.!?,。！？]/g, " ").trim();
  const key = text.replace(/\s/g, "");
  const ordinals = ["첫번째", "두번째", "세번째", "네번째", "다섯번째"];
  const sel = ordinals.findIndex(
    (v, i) =>
      key.startsWith(v) || key === i + 1 + "번" || key === i + 1 + "번째",
  );
  if (sel >= 0) return { action: "choose", index: sel };
  let policy: number | undefined;
  if (/회피안함|회피해제|최속경로|빠른길|터널허용/.test(key)) policy = 4;
  else if (/(?:삼|3)(?:킬로|키로|km)/i.test(key)) policy = 3;
  else if (/(?:일|1|한)(?:킬로|키로|km)/i.test(key)) policy = 2;
  else if (/(?:삼백|300)(?:미터|m)/i.test(key)) policy = 1;
  else if (/터널.*(?:피해|피하기|회피|없는)|모든터널/.test(key)) policy = 0;
  const mode = /도보|걸어서/.test(key)
    ? "walk"
    : /운전|자동차로/.test(key)
      ? "drive"
      : undefined;
  if (/(?:안내|주행|경로)(?:종료|중지|꺼)|안내그만/.test(key))
    return { action: "stop" };
  if (/안내시작|길안내시작|출발하자|^출발$/.test(key))
    return { action: "start" };
  if (/뒤로|검색취소/.test(key)) return { action: "back" };
  if (/불안|도와|도움|몸이이상/.test(key)) return { action: "help" };
  if (/신고/.test(key)) return { action: "report" };
  if (
    /주차/.test(key) &&
    /지상|지하(?:말고|피해)|주변주차|근처주차|주차장찾|주차장추천/.test(key)
  )
    return {
      action: "parking",
      surfaceParking: /지상|지하(?:말고|피해)/.test(key) || undefined,
      currentPositionParking: /내위치|현위치|현재위치/.test(key),
    };
  if (/내위치|현위치|현재위치/.test(key)) return { action: "locate" };
  if (/음성.*(?:꺼|끄기)/.test(key)) return { action: "mute" };
  if (/음성.*(?:켜|켜기)/.test(key)) return { action: "unmute" };
  if (/경로비교|다른경로|다른길/.test(key)) return { action: "compare" };
  const match =
    text.match(
      /^(.*?)(?:까지|으로|로)\s*(?:길\s*찾(?:아\s*줘|기)?|가\s*(?:줘|죠|자)|안내(?:해\s*줘)?|데려다\s*줘)\s*$/,
    ) || text.match(/^(.*?)\s*(?:검색해\s*줘|찾아\s*줘|검색)$/);
  if (match) {
    const query = match[1]
      .replace(
        /^(?:터널\s*(?:피해서|회피해서)|걸어서|도보로|자동차로|운전해서)\s*/g,
        "",
      )
      .trim();
    if (query) return { action: "search", query, policy, mode };
  }
  if (policy !== undefined) return { action: "policy", policy };
  if (mode) return { action: "mode", mode };
  if (/경로찾|길찾기/.test(key)) return { action: "plan" };
  if (/경로옵션|설정/.test(key)) return { action: "settings" };
  if (/(?:역|청|병원|학교|공원|터미널|공항|시장|해수욕장|박물관)$/.test(key))
    return { action: "search", query: text };
  return { action: "unknown" };
}
