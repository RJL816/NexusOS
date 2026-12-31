// Exercise the real Electron bridge with the IPC completion resolving first.
// Only the temporary test window is delayed. No external model or API key.
const assert = require("node:assert/strict");
const http = require("node:http");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let requests = 0;
  const packet = (text) =>
    "data: " +
    JSON.stringify({ choices: [{ delta: { content: text } }] }) +
    "\n\n";
  const mock = http.createServer(async (req, res) => {
    for await (const _ of req) {
    }
    requests++;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    if (requests === 1)
      return res.end(packet("第一段完整回复") + "data: [DONE]\n\n");
    res.write(packet("顺序一，"));
    setTimeout(() => res.end(packet("顺序二。") + "data: [DONE]\n\n"), 100);
  });
  await new Promise((ok, fail) =>
    mock.once("error", fail).listen(0, "127.0.0.1", ok),
  );
  try {
    await resize(1200, 780);
    await app.evaluate(({ BrowserWindow }) => {
      const host = BrowserWindow.getAllWindows()[0].webContents;
      const send = host.send.bind(host);
      host.send = (topic, ...args) => {
        if (topic !== "model-data") return send(topic, ...args);
        const delay = args[1].includes("顺序二") ? 20 : 270;
        setTimeout(() => {
          if (!host.isDestroyed()) send(topic, ...args);
        }, delay);
      };
    });
    await p.keyboard.press("Control+j");
    const ai = p.locator('.win[data-app="ai"]');
    await ai.getByText("离线命令").click();
    await p
      .getByLabel("API 地址", { exact: true })
      .fill("http://127.0.0.1:" + mock.address().port + "/v1");
    await p.getByLabel("模型名称", { exact: true }).fill("消息顺序验证");
    await p.getByLabel("启用模型", { exact: true }).click();
    await p.getByText("打开助手", { exact: true }).click();
    const composer = ai.locator(".composer textarea");
    for (const [ask, answer] of [
      ["单包测试", "第一段完整回复"],
      ["分段测试", "顺序一，顺序二。"],
    ]) {
      await composer.fill(ask);
      await composer.press("Enter");
      await ai
        .locator(".msg.assistant")
        .last()
        .getByText(answer, { exact: true })
        .waitFor({ timeout: 5000 });
      assert.equal(await ai.locator(".chatError").count(), 0);
    }
    assert.equal(requests, 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS reply before first IPC chunk and out-of-order stream chunks produce two complete, ordered answers with no retries",
    );
  } catch (e) {
    await shot("model-delivery-failure");
    throw e;
  } finally {
    mock.closeAllConnections();
    mock.close();
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
