const assert = require("node:assert/strict"),
  http = require("node:http");
const posts = [];
const service = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const payload = JSON.parse(raw);
  posts.push(JSON.parse(payload.messages[1].content));
  const answer = [
    "从研究问题 [1] 可以追溯到 Baseline [2]，再定位至单次记录 [3]。请勿将单次记录当作总体均值。",
    "应复核随机种子与样本量 [2]，并核对原始记录 [4]。",
    "只用保留的材料回答 [1]。仍需独立的测试数据。",
    "完整方法的均值为 79.5，属于描述性结果 [1]。",
  ][posts.length - 1];
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ choices: [{ message: { content: answer } }] }));
});
service.listen(0, "127.0.0.1", () =>
  require("./launch.cjs")(async (p, shot, resize) => {
    const q = (s) => p.locator(s),
      dock = (t) => q('.dock [aria-label="' + t + '"]').click(),
      nav = (t) => q('.projectNav [aria-label="' + t + '"]').click(),
      btn = (t) =>
        q(".projectBody").getByRole("button", { name: t, exact: true }).first();
    const prompt = p.getByLabel("科研问题", { exact: true }),
      history = p.getByLabel("历史问答"),
      answer = q(".deskAnswer"),
      checks = q(".deskSource input");
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const title = "完整方法相对 Baseline 的提升能否复现？";
    const ask = async () => {
      await prompt.press("Control+Enter");
      await answer.waitFor();
    };
    try {
      await resize(1440, 930);
      await dock("设置");
      await q(".front .side").getByText("AI 模型").click();
      await q(".prefs").getByText("自定义", { exact: true }).click();
      await q(".providerFields input")
        .first()
        .fill("http://127.0.0.1:" + service.address().port + "/v1");
      await q(".providerFields input").nth(1).fill("local-fixture");
      await dock("科研项目");
      await nav("知识图谱");
      await btn("新建问题").click();
      await q(".dialog input").fill(title);
      await q(".dialog .primary").click();
      await btn("围绕节点提问").click();
      assert.equal(await prompt.inputValue(), title);
      assert.match(await q(".scopeTag").innerText(), /图谱节点/);
      assert.match(
        await q(".deskSource")
          .allTextContents()
          .then((a) => a.join(" ")),
        /79\.5/,
      );
      await btn("返回图谱").click();
      assert.equal(await q(".kgRail h3").innerText(), title);
      await btn("查找路径").click();
      await p.getByLabel("节点类型").selectOption("run");
      await p.getByLabel("搜索图谱", { exact: true }).fill("Baseline");
      await q(".kgRow").first().click();
      await btn("分析这条路径").click();
      assert.match(await q(".scopeTag").innerText(), /关联路径/);
      assert.equal(await checks.count(), 3);
      assert.equal(posts.length, 0);
      await shot("inquiry-path");
      await ask();
      assert.equal(posts.length, 1);
      assert.deepEqual(
        posts[0].sources.map((r) => r.number),
        [1, 2, 3],
      );
      assert.match(posts[0].sources[1].text, /均值 73/);
      assert.match(posts[0].sources[2].text, /运行记录/);
      await btn("[3]").click();
      assert.match(await q(".deskSource[data-cited]").innerText(), /Baseline/);
      await shot("inquiry-cited");
      await btn("基于回答追问").click();
      await prompt.fill("要复核这个结论，还缺哪些检查？");
      await ask();
      assert.equal(posts[1].sources.length, 4);
      assert.match(posts[1].sources[0].text, /总体均值/);
      await btn("基于回答追问").click();
      await checks.first().uncheck();
      await prompt.fill("不带上次的回答，单独评估证据。");
      await ask();
      assert.equal(posts[2].sources.length, 3);
      assert.ok(posts[2].sources.every((s) => !s.text.includes("随机种子")));
      await history.selectOption("2");
      assert.match(await answer.innerText(), /总体均值/);
      await btn("新提问").click();
      await p.getByLabel("资料类别").selectOption("0");
      await p.getByLabel("筛选资料").fill("完整方法");
      await prompt.fill("当前完整方法的均值是多少？");
      assert.equal(await checks.count(), 1);
      await btn("全不选").click();
      assert.ok(await btn("发送给模型").isDisabled());
      await btn("全选").click();
      await ask();
      assert.equal(posts[3].sources.length, 1);
      assert.match(posts[3].sources[0].name, /完整方法/);
      await p.reload();
      await dock("科研项目");
      await nav("科研助手");
      await history.selectOption("3");
      assert.match(await answer.innerText(), /总体均值/);
      await q(".deskSource button").first().click();
      assert.equal(await q(".kgRail h3").innerText(), title);
      await nav("科研助手");
      await history.selectOption("0");
      await resize(840, 680);
      assert.ok(
        await q(".projectBody").evaluate(
          (e) => e.scrollWidth <= e.clientWidth + 1,
        ),
      );
      await shot("inquiry-compact");
      await btn("保存为研究摘记").click();
      await q(".front[data-app=notes]").waitFor();
      assert.deepEqual(errors, []);
      console.log(
        "PASS graph node, shortest path, checked-only multi-turn context, source navigation, history after reload, filters, narrow layout and archive",
      );
    } catch (e) {
      await shot("inquiry-failure");
      console.log((await q(".projectBody").innerText()).slice(0, 900));
      throw e;
    }
  }).finally(() => service.close()),
);
