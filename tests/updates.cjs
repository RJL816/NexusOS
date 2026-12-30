const { test } = require("node:test");
const { EventEmitter } = require("node:events");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const digest = require("node:crypto")
  .createHash("sha512")
  .update("ok")
  .digest("base64");
const { createUpdates } = require("../updates.cjs");
function fake(t) {
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "nexus-check-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "test.bin");
  fs.writeFileSync(file, "ok");
  const log = [],
    client = new EventEmitter();
  const release = {
    version: "2.0.0",
    files: [{ url: "NexusOS-Setup-2.0.0.exe", sha512: digest }],
  };
  client.checkForUpdates = async () => ({
    isUpdateAvailable: true,
    updateInfo: release,
  });
  client.downloadUpdate = async () => {
    client.emit("download-progress", { percent: 50 });
    return [file];
  };
  client.quitAndInstall = (silent, restart) => {
    assert(silent && restart);
    log.push("quit");
  };
  const api = createUpdates(client, "1.9.0", (s) =>
    log.push(s.percent ?? s.status),
  );
  return { api, log, file, client, release };
}
test("stable NSIS updates require explicit download and explicit restart", async (t) => {
  const { api, log, client } = fake(t);
  assert.equal(client.autoDownload, false);
  assert.equal(client.autoInstallOnAppQuit, false);
  assert.equal(client.allowDowngrade, false);
  assert.equal(client.allowPrerelease, false);
  await api.install();
  await api.download();
  assert.deepEqual(log, []);
  await Promise.all([api.check(), api.check()]);
  await api.download();
  await api.install();
  await api.install();
  assert.deepEqual(log, [
    "checking",
    "available",
    0,
    50,
    "downloaded",
    "installing",
    "quit",
  ]);
});
test("bad manifest, network failure, retry and cache tampering", async (t) => {
  const { api, log, file, client, release } = fake(t);
  const ok = client.checkForUpdates;
  client.checkForUpdates = async () => {
    throw Error("offline");
  };
  assert.equal((await api.check()).status, "error");
  client.checkForUpdates = ok;
  release.files[0].url = "../other.exe";
  assert.equal((await api.check()).status, "error");
  release.files[0].url = "NexusOS-Setup-2.0.0.exe";
  await api.check();
  await api.download();
  fs.writeFileSync(file, "corrupt");
  assert.equal((await api.install()).status, "error");
  await api.check();
  assert.equal((await api.download()).status, "error");
  assert(!log.includes("quit"));
  client.checkForUpdates = async () => ({ isUpdateAvailable: false });
  assert.equal((await api.check()).status, "current");
  assert.equal(createUpdates(null, "dev").install().status, "disabled");
});
