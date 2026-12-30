const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const JSZip = require("jszip");
const { _electron } = require("playwright-core");
const { createVault } = require("../vault.cjs");

fs.mkdirSync(".tests", { recursive: true });
const profile = fs.mkdtempSync(path.resolve(".tests/vault-"));
const keyDir = path.join(profile, "model-keys");
const alpha = "TEST-ONLY-fake-alpha-vault";
const beta = "TEST-ONLY-fake-beta-vault";
const headers = [];
const server = http.createServer(async (req, res) => {
  for await (const data of req) {
  } // consume the complete request
  headers.push([req.url, req.headers.authorization]);
  if (req.url.startsWith("/redirect/")) {
    res.writeHead(307, { Location: "/other/chat/completions" });
    return res.end();
  }
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
});

function offlineTest() {
  const driver = { isEncryptionAvailable: () => false };
  const vault = createVault(profile, driver);
  const url = "https://models.invalid/service";
  const save = { action: "save", url, key: alpha, remember: true };
  for (const invalid of [
    "http://models.invalid",
    "ftp://localhost",
    "https://user:pass@models.invalid",
    url + "?secret=data",
    url + "?",
    url + "#fragment",
    url + "#",
    "https://@models.invalid",
    "http://localhost.invalid",
  ]) {
    assert.ok(vault.command({ ...save, url: invalid }).error);
    assert.ok(vault.forRequest(invalid).error);
  }
  assert.ok(vault.command(save).error);
  assert.equal(vault.forRequest(url).key, "");
  assert.equal(vault.command({ ...save, remember: false }).mode, "session");
  assert.equal(
    vault.forRequest("https://MODELS.invalid:443/service/chat/completions/")
      .key,
    alpha,
  );
  assert.equal(vault.forRequest(url + "2").key, "");
  assert.equal(vault.forRequest("https://models.invalid:444/service").key, "");
  assert.equal(createVault(profile, driver).forRequest(url).key, "");
  driver.isEncryptionAvailable = () => true;
  driver.getSelectedStorageBackend = () => "gnome_libsecret";
  driver.encryptString = () => {
    throw Error(alpha);
  };
  const result = vault.command({ ...save, key: beta });
  assert.ok(result.error && !JSON.stringify(result).includes(alpha));
  assert.equal(vault.forRequest(url).key, alpha);
  assert.ok(!fs.existsSync(keyDir));
  console.log(
    "PASS secure-storage failure, URL validation, explicit session-only scope",
  );
}

async function launch(test) {
  const app = await _electron.launch({
    args: [
      ".",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
    ],
    env: { ...process.env, NEXUS_TEST_DIR: profile },
    timeout: 30000,
  });
  try {
    const p = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setOpacity(0);
      w.setSkipTaskbar(true);
      w.showInactive();
    });
    assert.equal(
      await app.evaluate(({ app }) => app.getPath("userData")),
      profile,
    );
    p.setDefaultTimeout(12000);
    await p.waitForSelector(".dock");
    const label = (name) => p.getByLabel(name, { exact: true });
    const open = async () => {
      await p.locator('.dock [aria-label="设置"]').click();
      await p.locator(".front .side").getByText("AI 模型").click();
    };
    const click = (name) =>
      p.locator(".prefs").getByText(name, { exact: true }).click();
    const status = (text) =>
      p.locator(".vaultState").filter({ hasText: text }).waitFor();
    const probe = async (subpath, expected) => {
      const before = headers.length;
      await click("测试连接");
      await p.locator(".probe.ok").waitFor();
      assert.equal(headers.length, before + 1);
      assert.deepEqual(headers.at(-1), [
        subpath + "/chat/completions",
        expected && "Bearer " + expected,
      ]);
    };
    await test({ app, p, open, label, click, status, probe });
  } finally {
    await app.close();
  }
}

async function integration() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const one = origin + "/first";
  const two = origin + "/second";
  const other = origin + "/import";
  await launch(async ({ open, label, click, status, probe, p }) => {
    await open();
    await click("自定义");
    await label("API 地址").fill(one);
    await label("模型名称").fill("model-one");
    await label("流式输出").uncheck();
    await label("API Key").fill(alpha);
    await status("已加密保存");
    await probe("/first", alpha);
    assert.equal(await label("API Key").inputValue(), "");
    await label("切换自定义接口").selectOption("");
    await label("API 地址").fill(two);
    await label("模型名称").fill("model-two");
    await probe("/second");
    await click("仅本次");
    await label("API Key").fill("draft");
    await label("API Key").fill("");
    await status("退出后自动清除");
    await label("API Key").fill(beta);
    await probe("/second", beta);
    await status("仅本次运行有效");
    await label("切换自定义接口").selectOption(one);
    assert.equal(await label("模型名称").inputValue(), "model-one");
    assert.equal(await label("流式输出").isChecked(), false);
    await label("启用模型").click();
    await probe("/first", alpha);
    await p.screenshot({ path: ".tests/vault-settings.png", scale: "css" });
    console.log(
      "PASS settings autosave, per-URL models, streaming, key isolation",
    );
  });
  const files = fs.readdirSync(keyDir);
  assert.equal(files.length, 1);
  const cipher = fs.readFileSync(path.join(keyDir, files[0]));
  for (const value of [one, alpha, beta])
    assert.equal(cipher.includes(Buffer.from(value)), false);

  await launch(async ({ app, p, open, label, click, status, probe }) => {
    // Before opening Settings, the key must already work after a full process restart.
    const request = (url) =>
      p.evaluate(
        (url) =>
          window.desktop("model", {
            id: crypto.randomUUID(),
            url,
            key: "spoofed",
            body: { model: "sample", messages: [] },
          }),
        url,
      );
    const result = await request(one + "/chat/completions/");
    assert.ok(result.json && !JSON.stringify(result).includes(alpha));
    assert.deepEqual(headers.at(-1), [
      "/first/chat/completions",
      "Bearer " + alpha,
    ]);
    const before = headers.length;
    assert.ok((await request(one + "?key=invalid")).error);
    assert.ok((await request(origin + "/redirect")).error);
    assert.equal(headers.length, before + 1);
    const saved = await p.evaluate(
      (url) => window.desktop("modelKey", { action: "status", url }),
      one,
    );
    assert.deepEqual(saved, { secure: true, mode: "saved" });
    await open();
    assert.equal(await label("启用模型").getAttribute("aria-checked"), "true");
    assert.equal(await label("API Key").inputValue(), "");
    await label("切换自定义接口").selectOption(two);
    await status("自动保存到此设备");
    await probe("/second");
    await label("切换自定义接口").selectOption(one);
    await status("已加密保存");
    console.log(
      "PASS encrypted key restart, no key read-back, session expiry, redirect blocked",
    );

    const backup = path.join(profile, "workspace.zip");
    await app.evaluate(({ session, app }, name) => {
      app.backupReady = new Promise((resolve) => {
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(name);
          item.once("done", (_, state) => resolve(state));
        });
      });
    }, backup);
    await p.locator(".front .side").getByText("数据与应用").click();
    await click("导出备份");
    assert.equal(
      await app.evaluate(({ app }) =>
        Promise.race([
          app.backupReady,
          new Promise((resolve) => setTimeout(() => resolve("timeout"), 12000)),
        ]),
      ),
      "completed",
    );
    const zip = await JSZip.loadAsync(fs.readFileSync(backup));
    const json = await zip.file("workspace.json").async("string");
    assert.ok(!json.includes(alpha) && !json.includes(beta));
    assert.ok(!Object.keys(zip.files).some((s) => s.includes("model-keys")));
    const snapshot = JSON.parse(json);
    Object.assign(snapshot.cfg, {
      endpoint: other,
      embed: true,
      keyUrl: one,
      model: "model-one",
    });
    zip.file("workspace.json", JSON.stringify(snapshot));
    const choosing = p.waitForEvent("filechooser");
    await click("恢复备份");
    await (
      await choosing
    ).setFiles({
      name: "restore.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
    await p.locator(".dialog .primary").click();
    await p.waitForFunction(
      () => !document.querySelector(".win") && document.querySelector(".dock"),
    );
    await open();
    assert.equal(await label("启用模型").getAttribute("aria-checked"), "false");
    await probe("/import");
    await label("切换自定义接口").selectOption(one);
    await probe("/first", alpha);
    await click("仅本次");
    await status("仅本次运行有效");
    assert.equal(fs.readdirSync(keyDir).length, 0);
    await probe("/first", alpha);
    await click("本机加密");
    await status("已加密保存");
    await label("忘记密钥").click();
    await p.locator(".dialog .primary").click();
    await status("自动保存到此设备");
    await probe("/first");
    assert.equal(fs.readdirSync(keyDir).length, 0);
    console.log(
      "PASS ZIP exclusion, import isolation, scope migration, explicit forget",
    );
  });
}

offlineTest();
if (!process.argv.includes("--unit"))
  integration()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => server.close());
