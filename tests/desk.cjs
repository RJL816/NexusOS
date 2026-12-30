const assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs");
const sent = [];
const server = http.createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const body = JSON.parse(raw);
  sent.push(JSON.parse(body.messages[1].content));
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      choices: [{ message: { content: "按所选资料核对实验结果 [1]。" } }],
    }),
  );
});
server.listen(0, "127.0.0.1", () =>
  require("./launch.cjs")(async (p, shot, resize) => {
    const q = (s) => p.locator(s),
      nav = (t) => q('.projectNav [aria-label="' + t + '"]').click(),
      btn = (name) =>
        q(".projectBody").getByRole("button", { name, exact: true });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    try {
      await resize(1480, 960);
      await q('.dock [aria-label="设置"]').click();
      await q(".front .side").getByText("AI 模型").click();
      await q(".prefs").getByText("自定义", { exact: true }).click();
      const fields = q(".providerFields input");
      await fields
        .nth(0)
        .fill("http://127.0.0.1:" + server.address().port + "/v1");
      await fields.nth(1).fill("fixture");
      await q('.dock [aria-label="科研项目"]').click();
      await nav("科研助手");
      await btn("比较各实验均值与基线").click();
      const checks = q(".deskSource input");
      assert.ok((await checks.count()) >= 5);
      await checks.first().uncheck();
      const blocked = await q(".deskSource button").first().innerText();
      await btn("发送给模型").click();
      await q(".deskAnswer").waitFor();
      assert.equal(sent.length, 1);
      assert.ok(sent[0].sources.every((s) => s.name !== blocked));
      await btn("[1]").click();
      await nav("LaTeX");
      await q(".texPreview .katex").first().waitFor();
      const code = p.getByLabel("LaTeX 源码");
      const initial = await code.inputValue();
      assert.match(initial, /79\.5/);
      fs.writeFileSync(".tests/desk.tex", initial);
      await code.fill(initial.replace("研究问题", "验证目标"));
      await q(".texPreview").getByText("验证目标").waitFor();
      await shot("tex111");
      await nav("科研周报");
      assert.match(await q(".deskSheet").innerText(), /79\.5/);
      await q("aside textarea").last().fill("核对独立测试集的结果");
      await btn("上一周").click();
      assert.doesNotMatch(
        await q(".deskSheet").innerText(),
        /79\.5|独立测试集/,
      );
      await btn("本周").click();
      assert.match(await q(".deskSheet").innerText(), /独立测试集/);
      await shot("weekly111");
      await btn("追加到组会").click();
      await q(".pwScreen").waitFor();
      assert.match(await q(".pwScreen").innerText(), /实验进展/);
      await nav("LaTeX");
      assert.match(await code.inputValue(), /验证目标/);
      await nav("科研助手");
      await btn("上次回答").click();
      await q(".deskAnswer").waitFor();
      assert.deepEqual(errors, []);
      console.log(
        "PASS selected-only assistant context, citation, TeX math, weekly isolation, live slide append",
      );
    } catch (e) {
      await shot("desk111-fail");
      throw e;
    }
  }).finally(() => server.close()),
);
