const start = require("./launch.cjs"),
  assert = require("node:assert/strict"),
  http = require("node:http");
const received = [];
let aborted = 0;
const server = http.createServer(async (req, res) => {
  let payload = "";
  for await (const chunk of req) payload += chunk;
  const body = JSON.parse(payload),
    q = body.messages.at(-1).content;
  received.push(body);
  if (q === "错误测试" || received.length === 3) {
    res.writeHead(429);
    return res.end();
  }
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const send = (content) =>
    res.write(
      "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n",
    );
  if (received.length === 1 || q.startsWith("中断")) {
    res.on("close", () => aborted++);
    send("先按方法分组，再比较各组均值。");
    return;
  }
  if (q === "长回答") send("这是一个段落。\n\n".repeat(50));
  send("**建议** 选择至少三个随机种子。");
  send("\n\n同时报告均值和标准差。");
  res.end("data: [DONE]\n\n");
});
server.listen(0, "127.0.0.1", () =>
  start(async (p, shot, resize) => {
    await resize(1200, 800);
    p.setDefaultTimeout(5500);
    const ai = p.locator('[data-app="ai"]'),
      input = ai.locator(".composer textarea"),
      button = (t) => ai.getByTitle(t, { exact: true }),
      open = () => p.keyboard.press("Control+j"),
      ask = async (text) => {
        await input.fill(text);
        await input.press("Enter");
      },
      stream = () =>
        ai
          .locator(".chatStream")
          .getByText("先按方法分组", { exact: false })
          .waitFor(),
      complete = () =>
        ai
          .locator(".assistant")
          .last()
          .getByText("同时报告均值和标准差。")
          .waitFor(),
      switchTo = async (text) => {
        await button("历史对话").click();
        await ai.locator(".chatHistory input").fill(text);
        await ai.locator(".chatHistory button").getByText(text).click();
      };
    try {
      await open();
      await ai.getByText("离线命令").click();
      await p
        .getByLabel("API 地址", { exact: true })
        .fill("http://127.0.0.1:" + server.address().port + "/v1");
      await p.getByLabel("模型名称", { exact: true }).fill("本地测试模型");
      await p.getByLabel("启用模型", { exact: true }).click();
      await p.getByText("打开助手", { exact: true }).click();
      await ask("怎样比较多组实验的结果？");
      await stream();
      assert.equal(received[0].stream, true);
      await shot("ux-apps-chat-stream");
      await ask("草稿内容");
      assert.equal(await input.inputValue(), "草稿内容");
      await button("停止生成").click();
      await ai.getByText("已停止", { exact: true }).waitFor();
      await button("重试").click();
      await complete();
      assert.equal(await ai.locator(".user").count(), 1);
      assert.deepEqual(received[0], received[1]);
      await button("重试").click();
      await p
        .locator(".toast")
        .getByText(/已保留之前的回答/)
        .waitFor();
      await complete();
      assert.equal(await ai.locator(".assistant").count(), 1);
      console.log("PASS unsuccessful retry retains original answer");
      await p.evaluate(
        () =>
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: async (t) => (window.testCopy = t) },
          }) && true,
      );
      await button("复制回答").click();
      assert.equal(
        await p.evaluate(() => window.testCopy),
        "**建议** 选择至少三个随机种子。\n\n同时报告均值和标准差。",
      );
      await shot("ux-apps-chat");
      console.log("PASS stream, stop, retry, copy, pending draft");
      await button("新对话").click();
      assert.equal(await input.inputValue(), "");
      await ask("有哪些方法可以验证稳定性？");
      await complete();
      assert.equal(received.at(-1).messages.length, 2);
      await button("历史对话").click();
      await shot("ux-apps-chat-history");
      await button("历史对话").click();
      await switchTo("怎样比较");
      assert.equal(await input.inputValue(), "草稿内容");
      await ask("中断切换");
      await stream();
      assert.equal(
        received.at(-1).messages[1].content,
        "怎样比较多组实验的结果？",
      );
      await switchTo("有哪些方法");
      assert.equal(await ai.locator(".user").count(), 1);
      await ask("中断关窗");
      await stream();
      await p.keyboard.press("Control+w");
      await ai.waitFor({ state: "detached" });
      await open();
      await ai.getByText("生成已中断").waitFor();
      assert.equal(await button("停止生成").count(), 0);
      assert.equal(aborted, 3);
      console.log("PASS separate histories, switch, close and cancel");
      await ask("错误测试");
      await ai.locator(".chatError").getByText(/429/).waitFor();
      await ask("长回答");
      await ai
        .locator(".assistant")
        .nth(2)
        .getByText("同时报告均值和标准差。")
        .waitFor();
      assert.equal(received.at(-1).messages.length, 4);
      const box = ai.locator(".messages");
      await box.evaluate((el) => (el.scrollTop = 0));
      await button("返回最新消息").click();
      assert.ok(await box.evaluate((el) => el.scrollTop > 0));
      await button("清空对话").click();
      await p.getByText("确定", { exact: true }).click();
      await ai.getByText("有什么可以帮你？").waitFor();
      await p.waitForTimeout(500);
      await p.reload();
      await p.waitForSelector(".dock");
      if (!(await ai.isVisible())) await open();
      await button("历史对话").click();
      await ai.locator(".chatHistory button").getByText("怎样比较").waitFor();
      assert.equal(await ai.locator(".chatHistory button").count(), 1);
      console.log(
        "PASS HTTP error, skip failed turns, scroll, clear one chat and reload",
      );
    } catch (e) {
      await shot("ux-apps-chat-issue").catch(() => {});
      throw e;
    }
  })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => server.close()),
);
