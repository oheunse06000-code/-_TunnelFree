const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { createHash } = require("node:crypto"),
  { spawnSync } = require("node:child_process");
function hash(file) {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    fs.createReadStream(file)
      .on("error", reject)
      .on("data", (c) => h.update(c))
      .on("end", () => resolve(h.digest("hex")));
  });
}
function command(program, args) {
  const r = spawnSync(program, args, { stdio: "inherit", windowsHide: true });
  if (r.error || r.status !== 0)
    throw Error(
      program +
        " 실행에 실패했어요. 인터넷 연결을 확인하고 다시 실행해 주세요.",
    );
}
async function download(to, url, expected) {
  if (fs.existsSync(to) && (await hash(to)) === expected) return;
  const tmp = to + "." + process.pid + ".part";
  try {
    command("curl.exe", [
      "--fail",
      "--location",
      "--retry",
      "2",
      "--connect-timeout",
      "20",
      "--output",
      tmp,
      url,
    ]);
    if ((await hash(tmp)) !== expected)
      throw Error("받은 파일의 체크섬이 일치하지 않아요.");
    fs.renameSync(tmp, to);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
async function prepare() {
  const base = path.join(
    process.env.LOCALAPPDATA || os.homedir(),
    "TunnelFree",
    "whisper-1.8.2",
  );
  fs.mkdirSync(base, { recursive: true });
  const zip = path.join(base, "whisper-win.zip"),
    exe = path.join(base, "Release", "whisper-cli.exe"),
    model = path.join(base, "ko-model.bin");
  await download(
    zip,
    "https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.2/whisper-bin-x64.zip",
    "b1514ebc099765e39fa37eb780b92a140a94c86bb0b3b3d98226b38825979732",
  );
  command("tar.exe", ["-xf", zip, "-C", base]);
  await download(
    model,
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
    "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
  );
  return { exe, model };
}
module.exports = { prepare };
