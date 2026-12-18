const fs = require("node:fs");
const path = require("node:path");
const https = require("node:https");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { spawnSync } = require("node:child_process");

function digest(data, kind = "sha256") {
  return crypto.createHash(kind).update(data).digest("hex");
}
function gitDigest(data) {
  return digest(Buffer.concat([Buffer.from(`blob ${data.length}\0`), data]), "sha1");
}
function matching(file, record) {
  try {
    return fs.statSync(file).size === record.size &&
      digest(fs.readFileSync(file)) === record.sha256;
  } catch {
    return false;
  }
}
function findGit(root) {
  const candidates = ["git"];
  if (process.env.LOCALAPPDATA) {
    const desktop = path.join(process.env.LOCALAPPDATA, "GitHubDesktop");
    if (fs.existsSync(desktop)) {
      for (const name of fs.readdirSync(desktop).filter((x) => x.startsWith("app-")).reverse()) {
        candidates.push(path.join(desktop, name, "resources", "app", "git", "cmd", "git.exe"));
      }
    }
  }
  return candidates.find((git) => spawnSync(git, ["-C", root, "rev-parse", "--git-dir"], {
    stdio: "ignore",
  }).status === 0);
}
function download(url, destination, redirects = 0) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { "User-Agent": "TunnelFree-map-data" } }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume();
        if (redirects >= 5 || !response.headers.location) return reject(Error("지도 자료의 다운로드 주소를 확인할 수 없어요."));
        return download(new URL(response.headers.location, url).href, destination, redirects + 1).then(resolve, reject);
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(Error(`지도 자료 다운로드 실패 (${response.statusCode})`));
      }
      const output = fs.createWriteStream(destination);
      const fail = (error) => { output.destroy(); reject(error); };
      response.on("error", fail);
      output.on("error", reject);
      output.on("finish", () => output.close(resolve));
      response.pipe(output);
    });
    request.setTimeout(120000, () => request.destroy(Error("지도 자료 다운로드 시간이 초과됐어요. 다시 실행하면 이어서 준비해요.")));
    request.on("error", reject);
  });
}

function extractAssets(archive, root, source) {
  const expected = new Map(source.assets.map((record) => [record.path, record]));
  const restored = new Set();
  const fd = fs.openSync(archive, "r");
  const size = fs.fstatSync(fd).size;
  let offset = 0;
  try {
    while (offset + 4 <= size) {
      const signature = Buffer.alloc(4);
      fs.readSync(fd, signature, 0, 4, offset);
      if ([0x02014b50, 0x06054b50].includes(signature.readUInt32LE(0))) break;
      if (signature.readUInt32LE(0) !== 0x04034b50 || offset + 30 > size) throw Error("지도 압축 자료의 형식이 올바르지 않아요.");
      const header = Buffer.alloc(30);
      fs.readSync(fd, header, 0, header.length, offset);
      const flags = header.readUInt16LE(6), method = header.readUInt16LE(8);
      const compressed = header.readUInt32LE(18), uncompressed = header.readUInt32LE(22);
      const nameLength = header.readUInt16LE(26), extraLength = header.readUInt16LE(28);
      if (flags & 9) throw Error("지원하지 않는 지도 압축 형식이에요.");
      const name = Buffer.alloc(nameLength);
      fs.readSync(fd, name, 0, name.length, offset + 30);
      const start = offset + 30 + nameLength + extraLength;
      if (start + compressed > size) throw Error("지도 압축 자료가 완전하지 않아요.");
      const prefix = `${source.archiveRoot}/`;
      const fullName = name.toString("utf8");
      const relative = fullName.startsWith(prefix) ? fullName.slice(prefix.length) : "";
      const record = expected.get(relative);
      if (record) {
        if (!relative.startsWith("assets/") || relative.split("/").includes("..") || uncompressed !== record.size) throw Error("지도 파일 경로 또는 크기가 올바르지 않아요.");
        const packed = Buffer.alloc(compressed);
        fs.readSync(fd, packed, 0, packed.length, start);
        const data = method === 0 ? packed : method === 8 ? zlib.inflateRawSync(packed) : null;
        if (!data || data.length !== record.size || digest(data) !== record.sha256) throw Error(`지도 파일 검증 실패: ${relative}`);
        const destination = path.join(root, relative);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination + ".part", data);
        fs.renameSync(destination + ".part", destination);
        restored.add(relative);
      }
      offset = start + compressed;
    }
  } finally {
    fs.closeSync(fd);
  }
  if (restored.size !== expected.size) throw Error("일부 지도 파일이 빠져 있어요.");
}

async function restoreData(options = {}) {
  const root = options.root || path.resolve(__dirname, "..");
  const source = options.source || JSON.parse(fs.readFileSync(path.join(root, "data-source.json"), "utf8"));
  const cache = path.join(root, ".data-cache");
  const stamp = path.join(cache, "verified.json");
  const manifestDigest = digest(Buffer.from(JSON.stringify(source.assets)));
  fs.mkdirSync(cache, { recursive: true });
  if (!options.force && !options.verify) {
    try {
      const saved = JSON.parse(fs.readFileSync(stamp, "utf8"));
      if (saved.manifest === manifestDigest && source.assets.every((r) => fs.statSync(path.join(root, r.path)).size === r.size)) return;
    } catch {}
  }
  if (!options.force && source.assets.every((r) => matching(path.join(root, r.path), r))) {
    fs.writeFileSync(stamp, JSON.stringify({ manifest: manifestDigest }));
    console.log("전국 지도 자료를 확인했어요.");
    return;
  }
  let archive = options.archivePath;
  if (!archive) {
    console.log("전국 지도 자료 약 456 MB를 준비해요. 첫 실행에만 필요해요.");
    const git = findGit(root);
    const parts = [];
    for (const chunk of source.chunks) {
      const destination = path.join(cache, `part-${String(chunk.index).padStart(3, "0")}`);
      let data;
      try { data = fs.readFileSync(destination); } catch {}
      if (!data || data.length !== chunk.size || gitDigest(data) !== chunk.sha) {
        if (git) {
          const local = spawnSync(git, ["-C", root, "cat-file", "blob", chunk.sha], { maxBuffer: chunk.size + 1024 * 1024 });
          if (local.status === 0 && local.stdout.length === chunk.size && gitDigest(local.stdout) === chunk.sha) data = local.stdout;
          else data = null;
        } else data = null;
        if (!data) {
          const temporary = destination + ".part";
          const url = `https://raw.githubusercontent.com/${source.repository}/${source.ref}/.tunnelfree-data/part-${String(chunk.index).padStart(3, "0")}`;
          let lastError;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              await download(url, temporary);
              data = fs.readFileSync(temporary);
              if (data.length !== chunk.size || gitDigest(data) !== chunk.sha) throw Error("내려받은 지도 자료가 원본과 달라요.");
              lastError = null;
              break;
            } catch (error) { lastError = error; }
          }
          if (lastError) throw lastError;
          fs.rmSync(temporary, { force: true });
        }
        fs.writeFileSync(destination, data);
      }
      parts.push(destination);
      console.log(`지도 자료 준비 ${parts.length}/${source.chunks.length}`);
    }
    archive = path.join(cache, "source.zip");
    const output = fs.openSync(archive, "w");
    try { for (const file of parts) fs.writeFileSync(output, fs.readFileSync(file)); }
    finally { fs.closeSync(output); }
  }
  const hash = crypto.createHash("sha256");
  const input = fs.openSync(archive, "r");
  const block = Buffer.alloc(1024 * 1024);
  let bytes = 0, count;
  try { while ((count = fs.readSync(input, block, 0, block.length, null)) > 0) { hash.update(block.subarray(0, count)); bytes += count; } }
  finally { fs.closeSync(input); }
  if (bytes !== source.archiveSize || hash.digest("hex") !== source.archiveSha256) throw Error("지도 자료 전체 검증에 실패했어요.");
  extractAssets(archive, root, source);
  fs.writeFileSync(stamp, JSON.stringify({ manifest: manifestDigest }));
  console.log(`전국 지도 ${source.assets.length}개 파일을 준비했어요.`);
  if (!options.archivePath) {
    fs.rmSync(archive, { force: true });
    for (const chunk of source.chunks) fs.rmSync(path.join(cache, `part-${String(chunk.index).padStart(3, "0")}`), { force: true });
  }
}
module.exports = { restoreData };
if (require.main === module) restoreData({ verify: process.argv.includes("--verify") }).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
