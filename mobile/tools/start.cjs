const { spawnSync } = require("node:child_process");
const path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const { prepare } = require("./prepare-voice.cjs");
const { restoreData } = require("./restore-data.cjs");
process.chdir(path.resolve(__dirname, ".."));
function run(cmd, args, env = process.env) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env });
  if (r.error) console.error(r.error.message);
  if (r.status !== 0)
    throw Error("실행이 종료됐어요. 위의 메시지를 확인해 주세요.");
}
async function main() {
  if (process.platform !== "win32")
    throw Error(
      "Windows용 시작 파일이에요. 다른 운영체제는 README를 확인해 주세요.",
    );
  await restoreData();
  const digest = crypto
    .createHash("sha256")
    .update(fs.readFileSync("package-lock.json"))
    .digest("hex");
  const stamp = path.join("node_modules", ".tunnelfree-lock");
  if (!fs.existsSync(stamp) || fs.readFileSync(stamp, "utf8") !== digest) {
    console.log("아이폰 앱 실행 도구를 설치하고 있어요.");
    run("cmd.exe", ["/d", "/c", "npm ci --no-audit --no-fund"]);
    fs.writeFileSync(stamp, digest);
  }
  console.log("한국어 음성 인식 준비 중 · 첫 실행에만 모델을 내려받아요.");
  const { exe, model } = await prepare();
  const env = {
    ...process.env,
    EXPO_PUBLIC_TF_SESSION: crypto.randomBytes(24).toString("hex"),
    TF_WHISPER_EXE: exe,
    TF_WHISPER_MODEL: model,
  };
  console.log("그램을 켜 둔 상태로 아이폰 카메라로 QR코드를 찍어 주세요.");
  run(
    process.execPath,
    [require.resolve("expo/bin/cli"), "start", "--go", "--tunnel", "--clear"],
    env,
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
