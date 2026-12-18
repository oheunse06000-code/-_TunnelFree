// Optional integration test with a spoken Korean WAV. Uses the app's actual bridge and recognizer.
const { Readable } = require("node:stream"),
  fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { middleware } = require("../tools/speech-server.cjs");
async function main() {
  const file = process.argv[2];
  if (!file || !process.env.TF_WHISPER_EXE || !process.env.TF_WHISPER_MODEL)
    throw Error("Supply a WAV, TF_WHISPER_EXE and TF_WHISPER_MODEL");
  process.env.EXPO_PUBLIC_TF_SESSION = "local-test-only";
  const req = Readable.from([fs.readFileSync(file)]);
  req.url = "/_tunnelfree/voice";
  req.method = "POST";
  req.headers = { "x-tf-session": "local-test-only" };
  let status = 0,
    body;
  const res = {
    writeHead(c) {
      status = c;
    },
    end(x) {
      body = JSON.parse(x);
    },
  };
  await middleware(() => {
    throw Error("Wrong endpoint");
  })(req, res);
  assert.equal(status, 200, JSON.stringify(body));
  assert(body.text);
  console.log("인식 결과", body.text);
  if (process.argv[3]) assert(body.text.includes(process.argv[3]));
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
