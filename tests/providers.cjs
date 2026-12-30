const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
const http = require("node:http");
const received = [];
const server = http.createServer(async (req, res) => {
  let text = "";
  for await (const part of req) text += part;
  const body = JSON.parse(text);
  received.push({ path: req.url, key: req.headers.authorization, ...body });
  if (body.model === "denied") {
    res.writeHead(401);
    res.end();
    return;
  }
  if (body.model === "cut") {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n');
    return;
  }
  if (!body.stream) {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: "正常" } }] }));
    return;
  }
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  let chunk = Buffer.from(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content: "已连接" } }] }) +
      "\r\n\r\ndata: [DONE]\n\n",
  );
  const n = chunk.indexOf("连");
  res.write(chunk.subarray(0, n + 1));
  setTimeout(() => res.end(chunk.subarray(n + 1)), 100);
});
server.listen(0, "127.0.0.1", () =>
  launch(async (p, shot, resize) => {
    p.setDefaultTimeout(6500);
    await resize(1360, 830);
    const q = (s) => p.locator(s),
      click = (name) => q(".prefs").getByText(name, { exact: true }).click();
    await q('.dock [aria-label="设置"]').click();
    await q(".front .side").getByText("AI 模型").click();
    const fields = q(".providerFields input"),
      endpoint = fields.nth(0),
      model = fields.nth(1),
      key = fields.nth(2);
    await click("DeepSeek");
    assert.equal(await endpoint.inputValue(), "https://api.deepseek.com");
    assert.equal(await model.inputValue(), "deepseek-flash");
    await shot("new-providers");
    await click("测试连接");
    await q(".probe.error")
      .getByText(/API Key/)
      .waitFor();
    await key.fill("API-TEST-fake");
    await click("智谱 GLM");
    assert.equal(await key.inputValue(), "");
    assert.equal(
      await endpoint.inputValue(),
      "https://open.bigmodel.cn/api/paas/v4",
    );
    assert.equal(await model.inputValue(), "glm-5.2");
    await model.fill("glm-remember-this-model");
    await click("DeepSeek");
    await q(".vaultState").getByText("已加密保存").waitFor();
    assert.equal(await key.inputValue(), "");
    await click("智谱 GLM");
    await q(".vaultState").getByText("自动保存到此设备").waitFor();
    assert.equal(await model.inputValue(), "glm-remember-this-model");
    console.log("PASS presets, key isolation, missing-key handling");
    await click("自定义");
    await endpoint.fill(
      "http://127.0.0.1:" + server.address().port + "/v1/chat/completions/",
    );
    await model.fill("test");
    await key.fill("API-TEST-fake");
    await click("测试连接");
    await q(".probe.ok").waitFor();
    assert.equal(received[0].stream, true);
    assert.equal(received[0].messages.length, 1);
    assert.equal(received[0].key, "Bearer API-TEST-fake");
    assert.equal(received[0].path, "/v1/chat/completions");
    await q('[aria-label="流式输出"]').uncheck();
    await click("测试连接");
    await q(".probe.ok").waitFor();
    assert.equal(received[1].stream, false);
    await q('[aria-label="流式输出"]').check();
    await model.fill("cut");
    await click("测试连接");
    await q(".probe.error")
      .getByText(/传输中断/)
      .waitFor();
    await model.fill("denied");
    await click("测试连接");
    await q(".probe.error").getByText(/401/).waitFor();
    console.log(
      "PASS SSE split UTF-8, JSON, full endpoint normalization and HTTP errors",
    );
    await q(".switch").click();
    await endpoint.fill("https://example.com/v1?api_key=API-TEST-fake");
    await q(".probe.error").getByText(/凭据/).waitFor();
    assert.equal(await key.inputValue(), "");
    assert.equal(await q(".switch").getAttribute("aria-checked"), "false");
    await p.waitForTimeout(200);
    const saved = await p.evaluate(
      async () =>
        new Promise((resolve, reject) => {
          const op = indexedDB.open("keyval-store");
          op.onsuccess = () => {
            const req = op.result
              .transaction("keyval")
              .objectStore("keyval")
              .get("workspace");
            req.onsuccess = () => resolve(JSON.stringify(req.result));
            req.onerror = reject;
          };
        }),
    );
    assert.ok(saved && !saved.includes("API-TEST-fake"));
    console.log(
      "PASS key is absent from saved workspace; endpoint change disables model",
    );
    await p.keyboard.press("Control+w");
    await q('.dock [aria-label="启动台"]').click();
    await shot("new-launch");
    await q(".launchPanel input").fill("文件");
    await p.keyboard.press("Enter");
    await q(".front[data-app=files]").waitFor();
    await p.keyboard.press("Control+w");
    await q("header [aria-label=控制中心]").click();
    await shot("new-control");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Control+k");
    await shot("new-search");
    console.log("PASS app shelf, control center, search");
  })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => server.close()),
);
