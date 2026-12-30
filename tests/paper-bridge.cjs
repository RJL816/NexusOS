const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { setTimeout: delay } = require("node:timers/promises");
const { PDFDocument } = require("pdf-lib");
const { createPaperBridge } = require("../paperBridge.cjs");

async function run() {
  fs.mkdirSync(".tests", { recursive: true });
  const profile = fs.mkdtempSync(path.resolve(".tests/paper-bridge-"));
  const app = {
    getPath(name) {
      assert.equal(name, "userData");
      return profile;
    },
  };
  const desktop = path.resolve(
    "../PaperReading/.build/windows/win-unpacked/PaperInsight Desktop.exe",
  );
  const missing = createPaperBridge({ app, findApp: () => "" });
  assert.equal((await missing.handle("paper:start")).ok, false);
  const wrong = createPaperBridge({ app, findApp: () => process.execPath });
  assert.equal((await wrong.handle("paper:start")).ok, false);
  const make = () =>
    createPaperBridge({
      app,
      findApp: (id) => {
        assert.equal(id, "paper");
        return desktop;
      },
      localOnly: true,
    });
  const bridge = make();
  assert.equal((await bridge.handle("paper:status")).ok, false);
  for (const bad of [
    { name: "not.pdf", bytes: new Uint8Array([65]) },
    { name: "bad.pdf", bytes: "secret" },
    { name: "../bad.pdf", bytes: Buffer.from("%PDF-1.6") },
  ]) {
    assert.equal((await bridge.handle("paper:import", bad)).ok, false);
  }
  console.log("PASS invalid applications and malformed PDFs are rejected");
  if (!fs.existsSync(desktop)) {
    if (process.argv.includes("--require-local"))
      throw new Error("A PaperInsight build is required");
    console.log("SKIP PaperInsight is not installed beside this workspace");
    return;
  }
  const server = http.createServer((req, res) => {
    res.end("unrelated");
  });
  let second;
  try {
    await new Promise((done, reject) => {
      server.on("error", reject);
      server.listen(0, "127.0.0.1", done);
    });
    const occupied = server.address().port,
      root = path.join(profile, "PaperInsight");
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, "port"), String(occupied));
    const [info, again] = await Promise.all([
      bridge.handle("paper:start"),
      bridge.handle("paper:start"),
    ]);
    assert.ok(info.ok, info.error);
    assert.deepEqual(again, info);
    assert.ok(info.initialized);
    assert.equal(info.libraryPath, path.join(root, "library"));
    assert.equal(info.count, 0);
    const { origin, port } = new URL(info.url);
    assert.notEqual(Number(port), occupied);
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(bridge.allowsPage(info.url + "#/library"), true);
    assert.equal(bridge.allowsPage(origin + "/api/papers"), false);
    assert.equal(bridge.allowsPage("https://www.example.org/desktop/"), false);
    assert.equal(
      bridge.allows("http://127.0.0.1:" + occupied + "/api/papers"),
      false,
    );
    assert.equal(
      bridge.allows("http://x@127.0.0.1:" + port + "/api/papers"),
      false,
    );
    assert.equal(bridge.allows(origin + "/api/papers"), true);
    assert.equal(bridge.allows("file:///desktop/index.html"), false);
    assert.equal(bridge.allows("blob:" + origin + "/test"), true);
    const html = await (await fetch(info.url)).text();
    assert.match(html, /PaperInsight Desktop/);
    const bundle = new URL(
      html.match(/<script [^>]*src="([^"]+)"/)[1],
      info.url,
    );
    assert.ok(bridge.allows(bundle.href));
    const js = await (await fetch(bundle)).text();
    assert.match(js, /\/api\/papers\/import/);
    assert.doesNotMatch(js, /127\.0\.0\.1:8000/);
    assert.ok(fs.existsSync(path.join(root, ".paperinsight/config.json")));
    console.log(
      "PASS real local backend, isolated profile, private library, busy port fallback and same-origin desktop assets",
    );
    const pdf = await PDFDocument.create();
    pdf.addPage([400, 200]).drawText("Test only.", { x: 20, y: 100, size: 12 });
    const attach = { name: "测试用讲义.pdf", bytes: (await pdf.save()).buffer };
    const [r, r2] = await Promise.all([
      bridge.handle("paper:import", attach),
      bridge.handle("paper:import", attach),
    ]);
    assert.ok(r.ok, r.error);
    assert.equal(r.id, r2.id);
    assert.equal(r.url, info.url + "#/library");
    assert.equal((await bridge.handle("paper:status")).count, 1);
    assert.equal((await bridge.handle("paper:import", attach)).reused, true);
    const stored = await (
      await fetch(origin + "/api/papers/" + r.id + "/file")
    ).arrayBuffer();
    assert.deepEqual(Buffer.from(stored), Buffer.from(attach.bytes));
    for (let k = 0; k < 30; k++) {
      const state = await (
        await fetch(origin + "/api/papers/" + r.id + "/status")
      ).json();
      if (state.data.status !== "parsing") break;
      await delay(80);
    }
    assert.equal((await bridge.handle("paper:stop")).ok, true);
    assert.equal(bridge.allowsPage(info.url), false);
    assert.equal((await bridge.handle("paper:status")).ok, false);
    assert.equal(
      await (await fetch("http://127.0.0.1:" + occupied)).text(),
      "unrelated",
    );
    console.log(
      "PASS explicit PDF import, idempotent copies, original bytes preserved, only owned process stopped",
    );
    await delay(300);
    second = make();
    const after = await second.handle("paper:start");
    assert.ok(after.ok, after.error);
    assert.equal(after.url, info.url);
    assert.equal(after.count, 1);
    assert.equal((await second.handle("paper:import", attach)).reused, true);
    assert.equal((await second.handle("paper:status")).count, 1);
    console.log(
      "PASS restart restores previous origin, paper library and import de-duplication",
    );
  } finally {
    second?.dispose();
    bridge.dispose();
    server.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
