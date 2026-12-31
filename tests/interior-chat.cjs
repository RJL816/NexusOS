// Only the loopback fixture receives the synthetic document in this test.
const start = require("./launch.cjs");
const assert = require("node:assert/strict");
const http = require("node:http");

start(async (p, shot, resize) => {
  const ai = p.locator(".win[data-app=ai]"),
    input = ai.locator(".composer textarea");
  const key = (key) => p.keyboard.press(key);
  const click = (title) => ai.getByTitle(title, { exact: true }).click();
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const server = http.createServer(async (req, res) => {
    let payload = "";
    for await (const b of req) payload += b;
    requests.push(JSON.parse(payload).messages.at(-1).content);
    const content =
      requests.length === 1
        ? "校核结论：需要补充误差条。"
        : "对比第 " + requests.length + " 组的结果。";
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(
      "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  async function toolbar() {
    const info = await ai.evaluate((win) => {
      const bar = win.querySelector(".bar");
      return {
        height:
          bar.getBoundingClientRect().bottom - win.getBoundingClientRect().top,
        overflow: bar.scrollWidth - bar.clientWidth,
        covered: [...bar.querySelectorAll("button:not(:disabled)")]
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return !b.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            );
          })
          .map((b) => b.title || b.textContent),
      };
    });
    assert.ok(info.height < 55, JSON.stringify(info));
    assert.ok(info.overflow <= 1, JSON.stringify(info));
    assert.deepEqual(info.covered, []);
  }
  try {
    p.setDefaultTimeout(6500);
    await resize(1240, 816);
    await key("Control+j");
    await ai.locator(".composer textarea:focus").waitFor();
    await shot("interior-chat-start");
    await toolbar();
    await input.fill("先比较两组实验的稳定性。");
    await key("Control+o");
    const picker = ai.locator(".chatSources input");
    await picker.fill("研究资料 实验");
    await key("Control+k");
    await p.locator(".search input").waitFor();
    await key("Escape");
    await ai.locator(".chatSources input:focus").waitFor();
    await ai
      .locator(".chatSources [role=option]")
      .getByText(/持续学习消融实验/)
      .waitFor();
    await shot("interior-chat-source");
    await key("Escape");
    assert.equal(await picker.inputValue(), "");
    await key("Escape");
    await ai.locator(".composer textarea:focus").waitFor();
    await ai.getByLabel("附加资料", { exact: true }).click();
    await picker.fill("研究课题");
    await key("Enter");
    await click("预览附加文字");
    assert.match(await ai.locator(".chatPreview pre").innerText(), /Accuracy/);
    await shot("interior-chat-context");
    await key("Escape");
    await ai.locator(".composer textarea:focus").waitFor();
    assert.equal(await input.inputValue(), "先比较两组实验的稳定性。");
    await click("移除附件");
    await key("Control+n");
    const note = p.locator(".win.front[data-app=notes]");
    await note.locator(".docTitle").fill("论文补充材料");
    await note
      .locator(".write")
      .fill(
        "这是一份本地复现实验记录。\n".repeat(1280) + "只留在末尾的未附加标记",
      );
    await key("Control+j");
    await ai.getByText("离线命令", { exact: true }).click();
    await p
      .getByLabel("API 地址", { exact: true })
      .fill("http://127.0.0.1:" + server.address().port + "/v1");
    await p.getByLabel("模型名称", { exact: true }).fill("本地实验模型");
    await p.getByLabel("启用模型", { exact: true }).click();
    await p.getByText("打开助手", { exact: true }).click();
    await ai.locator(".composer textarea:focus").waitFor();
    await key("Control+o");
    await picker.fill("论文补充材料");
    await key("Enter");
    await click("预览附加文字");
    const preview = await ai.locator(".chatPreview pre").textContent();
    assert.equal(preview.length, 15000);
    assert.ok(!preview.includes("未附加标记"));
    assert.equal(requests.length, 0);
    await key("Escape");
    await input.press("Enter");
    await ai
      .locator(".assistant")
      .getByText(/需要补充误差条/)
      .waitFor();
    assert.equal(
      requests[0],
      "先比较两组实验的稳定性。\n附加资料：\n" + preview,
    );
    console.log(
      "PASS attachment picker, Escape, preview matched the bounded model request",
    );
    for (let i = 2; i <= 7; i++) {
      await input.fill("第 " + i + " 组结果怎么样？");
      await input.press("Enter");
      await ai
        .locator(".assistant")
        .nth(i - 1)
        .getByText(/对比第/)
        .waitFor();
    }
    await input.fill("下一步再对比平均值。");
    await click("新对话");
    await input.fill("另一份未发出的想法。");
    await key("Control+f");
    const find = ai.locator(".chatHistory input");
    await find.fill("误差条");
    await shot("interior-chat-find");
    await find.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    assert.ok(await find.isVisible());
    await key("ArrowDown");
    await key("Enter");
    await ai.locator(".composer textarea:focus").waitFor();
    assert.equal(await input.inputValue(), "下一步再对比平均值。");
    const hit = ai.locator(".messages .msg.assistant").first();
    assert.equal(
      await ai.evaluate(
        () =>
          CSS.highlights
            ?.get("nexus-chat-match")
            ?.values()
            .next()
            .value.toString() || "",
      ),
      "误差条",
    );
    assert.match(await hit.innerText(), /误差条/);
    assert.ok(
      await hit.evaluate((el) => {
        const r = el.getBoundingClientRect(),
          v = el.closest(".messages").getBoundingClientRect();
        return r.top >= v.top - 1 && r.bottom <= v.bottom + 1;
      }),
    );
    await shot("interior-chat-result");
    await click("返回最新消息");
    await key("Control+Alt+ArrowRight");
    await resize(844, 588);
    await p.locator("header [aria-label=控制中心]").click();
    await p.locator(".controls").getByText("深色模式").click();
    await key("Escape");
    await shot("interior-chat-dark");
    assert.ok(
      await ai
        .locator(".messages")
        .evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 3),
      "Reading the latest answer should stay anchored through resize",
    );
    await toolbar();
    await click("草稿箱");
    await key("Control+f");
    await ai.locator(".chatDrafts input").fill("想法");
    await key("ArrowDown");
    await key("Enter");
    assert.equal(await input.inputValue(), "另一份未发出的想法。");
    assert.equal(requests.length, 7);
    assert.deepEqual(errors, []);
    console.log(
      "PASS search within replies, IME guard, jump and resume, narrow dark toolbar and draft routing",
    );
  } catch (e) {
    await shot("interior-chat-issue").catch(() => {});
    throw e;
  } finally {
    server.close();
    server.closeAllConnections();
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
