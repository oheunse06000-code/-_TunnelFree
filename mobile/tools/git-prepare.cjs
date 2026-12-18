const fs = require("node:fs"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
process.chdir(root);
const candidates = ["git"];
const desktop = path.join(process.env.LOCALAPPDATA || root, "GitHubDesktop");
if (fs.existsSync(desktop))
  for (const d of fs
    .readdirSync(desktop)
    .filter((x) => x.startsWith("app-"))
    .reverse())
    candidates.push(
      path.join(desktop, d, "resources", "app", "git", "cmd", "git.exe"),
    );
const git = candidates.find(
  (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0,
);
if (!git) {
  console.error("GitHub Desktop을 설치한 뒤 다시 실행해 주세요.");
  process.exitCode = 1;
} else {
  const inside = spawnSync(git, ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  let repositoryRoot = root;
  if (inside.status === 0) {
    repositoryRoot = path.resolve(inside.stdout.trim());
  } else if (!fs.existsSync(".git")) {
    const result = spawnSync(git, ["init", "-b", "main"], { stdio: "inherit" });
    process.exitCode = result.status ?? 1;
  }
  if (!process.exitCode)
    console.log(
      "GitHub Desktop → File → Add local repository에서 이 폴더를 선택해 주세요.\n" +
        repositoryRoot,
    );
}
