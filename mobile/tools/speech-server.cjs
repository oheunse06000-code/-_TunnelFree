// Development only. Accepts short PCM clips and returns Korean text to the same device.
const fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const { execFile } = require("node:child_process"),
  { promisify } = require("node:util");
const execute = promisify(execFile);
const maxBytes = 3000000;
function wav16k(w) {
  if (
    w.toString("ascii", 0, 4) !== "RIFF" ||
    w.toString("ascii", 8, 12) !== "WAVE"
  )
    throw Error("PCM WAV 녹음이 필요해요.");
  let rate = 0,
    channels = 0,
    pcm;
  for (let p = 12; p + 8 <= w.length;) {
    const kind = w.toString("ascii", p, p + 4),
      size = w.readUInt32LE(p + 4);
    p += 8;
    if (p + size > w.length) throw Error("녹음 파일이 잘렸어요.");
    if (kind === "fmt " && size >= 16) {
      const fmt = w.readUInt16LE(p);
      if (
        (fmt !== 1 &&
          !(fmt === 65534 && size >= 40 && w.readUInt16LE(p + 24) === 1)) ||
        w.readUInt16LE(p + 14) !== 16
      )
        throw Error("16비트 PCM 형식이 필요해요.");
      channels = w.readUInt16LE(p + 2);
      rate = w.readUInt32LE(p + 4);
    }
    if (kind === "data") pcm = w.subarray(p, p + size);
    p += size + (size % 2);
  }
  if (!pcm || rate < 8000 || rate > 96000 || channels < 1 || channels > 2)
    throw Error("녹음 형식을 확인해 주세요.");
  const src = Math.floor(pcm.length / (2 * channels)),
    seconds = src / rate;
  if (seconds < 0.25 || seconds > 13)
    throw Error("한 문장을 10초 이내로 말해 주세요.");
  const n = Math.round(seconds * 16000),
    out = Buffer.alloc(44 + 2 * n);
  out.write("RIFF");
  out.writeUInt32LE(out.length - 8, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(16000, 24);
  out.writeUInt32LE(32000, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(2 * n, 40);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.min(src - 1, Math.floor((i * rate) / 16000));
    let value = pcm.readInt16LE(k * channels * 2);
    if (channels === 2)
      value = Math.round((value + pcm.readInt16LE(k * 4 + 2)) / 2);
    out.writeInt16LE(value, 44 + 2 * i);
    energy += value * value;
  }
  if (Math.sqrt(energy / n) < 28) throw Error("목소리가 들리지 않았어요.");
  return out;
}
let busy = false;
function middleware(base) {
  return async (req, res, next) => {
    if (req.url?.split("?")[0] !== "/_tunnelfree/voice")
      return base(req, res, next);
    const json = (code, data) => {
      res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    const token = process.env.EXPO_PUBLIC_TF_SESSION;
    if (
      req.method !== "POST" ||
      !token ||
      req.headers["x-tf-session"] !== token
    )
      return json(403, {
        error: "실행 중인 그램의 QR코드로 다시 열어 주세요.",
      });
    if (!process.env.TF_WHISPER_EXE || !process.env.TF_WHISPER_MODEL)
      return json(503, {
        error: "그램에서 START-WINDOWS.cmd를 실행해 주세요.",
      });
    if (busy) return json(429, { error: "이전 명령을 처리 중이에요." });
    let dir;
    busy = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => {
      controller.abort();
      if (!req.complete) req.destroy();
    }, 55000);
    try {
      let len = 0;
      const buffers = [];
      for await (const part of req) {
        len += part.length;
        if (len > maxBytes) {
          json(413, { error: "녹음이 너무 길어요." });
          return;
        }
        buffers.push(part);
      }
      const wav = wav16k(Buffer.concat(buffers));
      dir = await fs.mkdtemp(path.join(os.tmpdir(), "tf-voice-"));
      const input = path.join(dir, "voice.wav"),
        out = path.join(dir, "answer");
      await fs.writeFile(input, wav);
      await execute(
        process.env.TF_WHISPER_EXE,
        [
          "-m",
          process.env.TF_WHISPER_MODEL,
          "-l",
          "ko",
          "-t",
          "4",
          "-nt",
          "-otxt",
          "-of",
          out,
          "-f",
          input,
        ],
        {
          cwd: dir,
          timeout: 48000,
          windowsHide: true,
          signal: controller.signal,
          maxBuffer: 600000,
        },
      );
      const text = (await fs.readFile(out + ".txt", "utf8"))
        .trim()
        .replace(/\[[^\]]*\]|\([^)]*\)/g, "")
        .trim();
      json(200, { text });
    } catch (e) {
      if (!res.headersSent && !res.destroyed)
        json(422, {
          error: e?.code
            ? "음성 엔진이 응답하지 않았어요. 그램의 실행 창을 확인해 주세요."
            : String(e.message).slice(0, 120),
        });
    } finally {
      clearTimeout(deadline);
      if (dir)
        await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      busy = false;
    }
  };
}
module.exports = { middleware, wav16k };
