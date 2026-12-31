// The only model used here is a loopback fixture in a disposable workspace.
// Inspect the actual request and exported ZIP, not just the text on screen.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  JSZip = require("jszip");
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = (name) => q('.dock [aria-label="' + name + '"]').click(),
    button = (view, name) =>
      view.getByRole("button", { name, exact: true }).click(),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);

  p.setDefaultTimeout(7000);
  const requests = [];
  const mock = http.createServer(async (req, res) => {
    let payload = "";
    for await (const chunk of req) payload += chunk;
    requests.push(JSON.parse(payload));
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(
      "data: " +
        JSON.stringify({
          choices: [{ delta: { content: "收到单独的提问。" } }],
        }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
  await new Promise((resolve, reject) =>
    mock.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const ai = q('.win[data-app="ai"]'),
    composer = ai.locator(".composer textarea"),
    drafts = ai.locator(".chatDrafts"),
    row = (text) => drafts.locator(".draftRow").filter({ hasText: text }),
    open = async () => {
      await key("Control+j");
      await composer.waitFor();
    },
    question = "如何验证测试集的结果能否迁移到另一个季节？",
    second = "组会补充两个独立种子，重新计算置信区间。",
    source = "ref_9532",
    stored = () =>
      p.evaluate(() => localStorage.getItem("nexus:assistant-drafts:1") || ""),
    archive = path.join(profile, "isolated-draft-test.zip");
  try {
    await resize(1320, 820);
    await open();
    await ai.getByText("离线命令").click();
    await p
      .getByLabel("API 地址", { exact: true })
      .fill("http://127.0.0.1:" + mock.address().port + "/v1");
    await p.getByLabel("模型名称", { exact: true }).fill("本机草稿测试");
    await p.getByLabel("启用模型", { exact: true }).click();
    await p.getByText("打开助手", { exact: true }).click();
    await composer.fill(question);
    await ai.getByLabel("附加资料", { exact: true }).selectOption("hyp");
    await button(ai, "草稿箱");
    await dock("科研项目");
    await key("Control+j");
    await drafts.locator("input:focus").waitFor();
    await key("Control+Shift+n");
    await q(".front .nbCell.python .cm-content").first().click();
    await p.keyboard.insertText("print('" + source + "')");
    await q(".front .nbAi:visible").click();
    await ai.locator(".composer small").filter({ hasText: source }).waitFor();
    await p.waitForFunction(() =>
      document
        .querySelector(".composer textarea")
        ?.value.includes("解释这个单元"),
    );
    await ai.locator(".composer textarea:focus").waitFor();
    await key("Control+End");
    await p.keyboard.insertText(" 给一个例子。");
    assert.match(await composer.inputValue(), /给一个例子。$/);
    assert.equal(requests.length, 0);
    const cache = await stored();
    assert.ok(cache.includes(question));
    for (const forbidden of [
      source,
      "hyp",
      "持续学习消融实验",
      "127.0.0.1",
      "本机草稿测试",
    ])
      assert.ok(!cache.includes(forbidden));
    await button(ai, "草稿箱");
    await row(question).locator(".draftPick").click();
    assert.equal(await composer.inputValue(), question);
    assert.equal(
      await ai.getByLabel("附加资料", { exact: true }).inputValue(),
      "",
    );
    await ai
      .locator(".chatDraftNotice")
      .getByText(/原附件未保留/)
      .waitFor();
    await key("Control+w");
    await open();
    assert.equal(await composer.inputValue(), question);
    await button(ai, "新对话");
    assert.equal(await composer.inputValue(), "");
    await composer.fill(second);
    await button(ai, "历史对话");
    await key("Control+k");
    await q(".search input").fill("独立用户提问");
    await q(".search .result").filter({ hasText: "询问 Nexus AI" }).click();
    await p.waitForFunction(
      () =>
        document.querySelector(".composer textarea")?.value === "独立用户提问",
    );
    assert.equal(requests.length, 0);
    await ai.locator(".composer textarea:focus").waitFor();
    await key("Enter");
    await ai.locator(".assistant").getByText("收到单独的提问。").waitFor();
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].messages.slice(1), [
      { role: "user", content: "独立用户提问" },
    ]);
    console.log(
      "PASS Notebook and search handoffs preserve unsent questions, never submit them or keep previous attachments",
    );
    await button(ai, "草稿箱");
    assert.equal(await drafts.locator(".draftRow").count(), 3);
    await q(".toast").waitFor({ state: "hidden" });
    await shot("day-switch-draft-shelf");
    await drafts.getByLabel("搜索草稿").fill("组会");
    assert.equal(await drafts.locator(".draftRow").count(), 1);
    await drafts.getByLabel("搜索草稿").press("ArrowDown");
    await row(second).locator(".draftPick:focus").waitFor();
    await key("Enter");
    await composer.waitFor();
    assert.equal(await composer.inputValue(), second);
    await p.reload();
    await q(".dock").waitFor();
    await open();
    assert.equal(await composer.inputValue(), second);
    await button(ai, "草稿箱");
    await row(question).getByTitle("删除草稿").click();
    await q(".dialog .primary").click();
    await row(question).waitFor({ state: "detached" });
    await drafts.locator("input:focus").waitFor();
    assert.ok(!(await stored()).includes(question));
    await button(ai, "关闭草稿箱");
    await app.evaluate(({ session, app }, file) => {
      app.receipt = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(file);
          item.once("done", (_, state) => resolve(state));
        }),
      );
    }, archive);
    await dock("设置");
    await button(q(".front"), "数据与应用");
    await button(q(".front"), "导出备份");
    assert.equal(
      await app.evaluate(({ app }) =>
        Promise.race([
          app.receipt,
          new Promise((ok) => setTimeout(() => ok("timeout"), 15000)),
        ]),
      ),
      "completed",
    );
    const zip = await JSZip.loadAsync(fs.readFileSync(archive));
    const text = await zip.file("workspace.json").async("string");
    assert.ok(!text.includes(second));
    assert.ok(text.includes("独立用户提问"));
    console.log(
      "PASS app reopen, reload, search, per-draft deletion and ZIP exclusion",
    );
    await open();
    await button(ai, "草稿箱");
    await button(drafts, "清空草稿");
    await q(".dialog .primary").click();
    await drafts.locator(".draftEmpty").waitFor();
    assert.equal(await stored(), "");
    await button(ai, "关闭草稿箱");
    await composer.fill("api_key=FAKE_LOCAL_TEST_ONLY");
    await ai.getByText(/可能包含密钥/).waitFor();
    assert.equal(await stored(), "");
    await key("Control+w");
    await open();
    assert.equal(await composer.inputValue(), "");
    await button(ai, "历史对话");
    await ai.locator(".chatHistory").getByText("独立用户提问").click();
    await composer.fill("清除历史对话后保留这行研究问题");
    await button(ai, "清空对话");
    await q(".dialog .primary").click();
    await ai.locator(".assistant").waitFor({ state: "detached" });
    assert.equal(await composer.inputValue(), "清除历史对话后保留这行研究问题");
    assert.ok((await stored()).includes("清除历史对话后保留这行研究问题"));
    console.log(
      "PASS clearing conversation messages preserves the unsent question",
    );
    await resize(880, 640);
    await key("Control+Alt+ArrowRight");
    for (let i = 0; i < 14; i++) {
      if (i) await button(ai, "新对话");
      await composer.fill("待复查实验 #" + i + " · " + "x".repeat(160));
    }
    await button(ai, "草稿箱");
    assert.equal(await drafts.locator(".draftRow").count(), 12);
    assert.equal(await row("待复查实验 #1 ·").count(), 0);
    await row("待复查实验 #2 ·").waitFor();
    assert.equal(
      await drafts.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      true,
    );
    assert.equal(
      await ai
        .locator(".bar")
        .first()
        .evaluate((el) => {
          const buttons = [...el.querySelectorAll("button")];
          return (
            buttons.every(
              (button) => button.offsetTop === buttons[0].offsetTop,
            ) && el.scrollWidth <= el.clientWidth + 1
          );
        }),
      true,
      "The controls should share a single line in a narrow split",
    );
    await shot("day-switch-draft-narrow");
    await button(ai, "关闭草稿箱");
    await dock("设置");
    await button(q(".front"), "数据与应用");
    const picker = p.waitForEvent("filechooser");
    await button(q(".front"), "恢复备份");
    await (await picker).setFiles(archive);
    const restored = p.waitForEvent("domcontentloaded");
    await q(".dialog .primary").click();
    await restored;
    await q(".dock").waitFor();
    assert.equal(await stored(), "");
    console.log(
      "PASS 12-slot limit, keyboard navigation, compact toolbar and local drafts cleared by workspace replacement",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS clearing drafts leaves sent conversations; API-key-like placeholders stay out of the on-disk drafts",
    );
  } catch (e) {
    await shot("day-switch-drafts-failure");
    throw e;
  } finally {
    mock.close();
    mock.closeAllConnections();
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
