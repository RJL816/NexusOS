// Run with electron after publication. Downloads into a disposable cache,
// using a synthetic previous version. Never executes the downloaded file.
const { app } = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
fs.mkdirSync(path.resolve(".tests"), { recursive: true });
const dir = fs.mkdtempSync(path.resolve(".tests/update-probe-"));
app.setPath("userData", dir);
app
  .whenReady()
  .then(async () => {
    const client = require("electron-updater").autoUpdater;
    const { createUpdates } = require("../updates.cjs");
    client.currentVersion = new client.currentVersion.constructor("0.0.1");
    Object.defineProperty(client.app, "baseCachePath", { value: dir });
    client.updateConfigPath = path.resolve(
      "release/win-unpacked/resources/app-update.yml",
    );
    client.forceDevUpdateConfig = true;
    client.disableDifferentialDownload = true;
    client.quitAndInstall = () => {
      throw Error("Test must not install");
    };
    client.on("error", (err) =>
      console.error(err.code || err.name, err.message.slice(0, 140)),
    );
    let last = -1;
    const api = createUpdates(client, "0.0.1", (s) => {
      const pct = Math.floor((s.percent ?? 0) / 25);
      if (s.status !== "downloading" || pct > last)
        console.log(
          s.status,
          s.version || "",
          s.percent ?? "",
          s.message || "",
        );
      last = pct;
    });
    const offer = await api.check();
    assert.equal(offer.status, "available");
    assert.equal(offer.version, require("../package.json").version);
    assert.equal((await api.download()).status, "downloaded");
    const cached = client.downloadedUpdateHelper.file;
    assert.ok(cached.startsWith(dir + path.sep));
    const file = path.resolve(
      "release",
      "NexusOS-Setup-" + offer.version + ".exe",
    );
    if (fs.existsSync(file))
      assert(fs.readFileSync(cached).equals(fs.readFileSync(file)));
    console.log(
      "PASS public update download and integrity. No installation.",
      dir,
    );
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
