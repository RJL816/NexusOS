// Real UI -> Electron IPC -> loopback -> SSE -> live and saved chat messages.
// The server pauses on demand so a buffered final answer cannot pass as streaming.
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { setTimeout: pause } = require("node:timers/promises");

const delta = (content, finish_reason) =>
  "data: " +
  JSON.stringify({ choices: [{ delta: { content }, finish_reason }] }) +
  "\r\n\r\n";
const done = "data: [DONE]";
const stress = process.argv.includes("--stress");
const tokens = Array.from(
  { length: stress ? 8192 : 2048 },
  (_, i) => "项" + i + "，",
);
const first = "已经收到第一段。";
const partial = "这是尚未完成的分析。";
const utf = "中文和🧪都不能丢字。";

require("./launch.cjs")(async (p, shot, resize, app) => {
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let release;
  async function answer(req, res) {
    const bytes = [];
    for await (const part of req) bytes.push(part);
    const body = JSON.parse(Buffer.concat(bytes).toString("utf8"));
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.headers.authorization, undefined);
    assert.equal(body.stream, true);
    assert.equal(body.model, "day-stream-loopback");
    const q = body.messages.at(-1).content;
    requests.push(body.messages);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
    });
    if (q.startsWith("短答"))
      return res.end(delta(q + "已完成。") + done + "\n\n");
    if (q === "多段回复" || q === "物理断流") {
      const ready = new Promise((resolve) => {
        release = resolve;
      });
      res.write(delta(q === "多段回复" ? first : partial));
      await ready;
      release = undefined;
      if (q === "物理断流") return res.destroy();
      res.write(": keepalive\r\n\r\n" + delta("已经收到第二段。"));
      await pause(65);
      // A final finish_reason is sufficient when an endpoint omits [DONE].
      return res.end(delta("第三段结束。", "stop"));
    }
    if (q === "按字节拆分") {
      const payload = Buffer.from(delta(utf) + done);
      let start = 0;
      for (const end of [
        payload.indexOf("中") + 1,
        payload.indexOf("🧪") + 2,
        payload.indexOf("\r\n") + 1,
        payload.length - 3,
      ]) {
        res.write(payload.subarray(start, end));
        start = end;
        await pause(65);
      }
      return res.end(payload.subarray(start)); // no trailing newline
    }
    if (q === "连续小块") {
      for (const token of tokens) {
        if (!res.write(delta(token))) await once(res, "drain");
      }
      return res.end(done + "\r\n\r\n");
    }
    if (q === "缺少结束事件") return res.end(delta(partial));
    if (q === "复核记录") return res.end(delta("已复核。") + done + "\n\n");
    throw Error("Unexpected prompt: " + q);
  }
  const server = http.createServer((req, res) =>
    answer(req, res).catch((e) => {
      errors.push(e.message);
      res.destroy();
    }),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  p.setDefaultTimeout(12000);
  const ai = p.locator('.win[data-app="ai"]'),
    input = ai.locator(".composer textarea"),
    rows = ai.locator(".msg.assistant");
  const saved = [];
  async function ask(prompt, expected, { prefix, error } = {}) {
    const i = saved.length;
    await input.fill(prompt);
    await input.press("Enter");
    if (prefix) {
      await ai
        .locator(".chatStream .markdown")
        .getByText(prefix, { exact: true })
        .waitFor();
      assert.equal(await rows.count(), i);
      release();
    }
    const row = rows.nth(i);
    await row.waitFor({ state: "attached" });
    await ai.locator(".chatStream").waitFor({ state: "detached" });
    const diagnostic = (await row.locator(".chatError").allTextContents()).join(
      "",
    );
    if (error) assert.match(diagnostic, error, prompt);
    else
      assert.equal(
        diagnostic,
        "",
        prompt + " should finish without a diagnostic",
      );
    const text = (await row.locator(".markdown").textContent()).trim();
    assert.equal(
      text.length,
      expected.length,
      prompt + " lost or duplicated text",
    );
    assert.equal(
      text,
      expected,
      prompt + " changed response order or characters",
    );
    assert.equal(requests.length, i + 1);
    assert.equal(requests[i].at(-1).content, prompt);
    saved.push(expected);
  }
  try {
    await resize(1200, 800);
    await p.keyboard.press("Control+j");
    await ai.getByText("离线命令").click();
    await p
      .getByLabel("API 地址", { exact: true })
      .fill("http://127.0.0.1:" + server.address().port + "/v1");
    await p.getByLabel("模型名称", { exact: true }).fill("day-stream-loopback");
    await p.getByLabel("启用模型", { exact: true }).click();
    await p.getByText("打开助手", { exact: true }).click();
    const count = stress ? 60 : 12;
    for (let i = 0; i < count; i++) {
      const prompt = "短答" + i;
      await ask(prompt, prompt + "已完成。");
    }
    console.log(
      "PASS",
      count,
      "quick single-write SSE answers with exactly one reply per question",
    );
    await ask("多段回复", first + "已经收到第二段。第三段结束。", {
      prefix: first,
    });
    await ask("按字节拆分", utf);
    await ask("连续小块", tokens.join(""));
    console.log(
      "PASS live prefix, finish_reason without DONE, split UTF-8 and CRLF, unterminated final line and",
      tokens.length,
      "ordered deltas",
    );
    const goodContext = requests
      .slice(-4)
      .flatMap((messages, i) => [messages.at(-1).content, saved.at(i - 4)]);
    await ask("缺少结束事件", partial, { error: /传输中断/ });
    await ask("物理断流", partial, {
      prefix: partial,
      error: /中断|无法连接|流式响应异常/,
    });
    await ask("复核记录", "已复核。");
    assert.deepEqual(
      requests
        .at(-1)
        .slice(1, -1)
        .map((m) => m.content),
      goodContext,
    );
    console.log(
      "PASS premature EOF and socket loss retain partial text with an error, then stay out of subsequent context",
    );
    // Reopen after all in-flight renderer events have settled.
    await p.keyboard.press("Control+w");
    await ai.waitFor({ state: "detached" });
    await p.keyboard.press("Control+j");
    await rows.nth(saved.length - 1).waitFor({ state: "attached" });
    assert.equal(await ai.locator(".chatError").count(), 2);
    assert.deepEqual(
      (await rows.locator(".markdown").allTextContents()).map((text) =>
        text.trim(),
      ),
      saved,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS reopening retains exact history, no late appends or duplicate assistant rows",
    );
  } catch (error) {
    if (errors.length) console.error(errors);
    await shot("day-stream-failure").catch(() => {});
    throw error;
  } finally {
    release?.();
    server.close();
    server.closeAllConnections();
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
