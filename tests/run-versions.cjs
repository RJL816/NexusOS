const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s);
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const lab = () => q('.projectNav button[aria-label="实验本"]').click();
  const dock = () => q('.dock [aria-label="科研项目"]').click();
  const confirm = () => q(".dialog .primary").click();
  const replay = async () => {
    await button("复跑快照").click();
    await confirm();
  };
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  const csv = path.join(profile, "复现实验.csv");
  fs.writeFileSync(csv, "76,78,80");
  const sha = crypto
    .createHash("sha256")
    .update(fs.readFileSync(csv))
    .digest("hex");
  try {
    await resize(1480, 950);
    await dock();
    await lab();
    await button("新建实验本").click();
    await q(".dialog input").fill("分组精度验证");
    await confirm();
    await q(".nbCell.python .cm-content").first().click();
    await p.keyboard.press("Control+End");
    await p.keyboard.insertText(
      "\nfrom pathlib import Path\nvalues = Path(" +
        JSON.stringify(csv) +
        ').read_text().split(",")\nscale = 1',
    );
    await p.keyboard.press("Shift+Enter");
    await confirm();
    await q(".nbCell.python .cm-content").nth(1).click();
    await p.keyboard.insertText(
      "print(sum(map(float, values)) * scale / len(values))",
    );
    await p.keyboard.press("Control+Enter");
    await q(".nbOut pre").filter({ hasText: "78.0" }).waitFor();
    await p.getByTitle("将当前单元的结果记入项目").click();
    await p.getByLabel("实验方法").fill("分组均值");
    await p.getByLabel("实验条件").fill("scale=1");
    await button("保存并对比").click();
    await q(".study table").getByText("分组均值").waitFor();
    await p.reload();
    await dock();
    await lab();
    await q(".rvCard summary").click();
    await q(".rvCard").getByText(sha, { exact: false }).waitFor();
    assert.match(await q(".rvCard").innerText(), /2 段代码/);
    await replay();
    await q(".rvCheck")
      .getByText(/指标一致/)
      .waitFor();
    assert.match(await q(".rvCheck").innerText(), /差值 0/);
    await shot("replay-match");
    await button("重建环境并复跑").click();
    await confirm();
    await q(".rvCheck")
      .getByText(/离线重建/)
      .first()
      .waitFor();
    assert.match(await q(".rvCheck").innerText(), /差值 0/);
    await shot("replay-rebuilt");
    fs.writeFileSync(csv, "80,82,84");
    await replay();
    await q(".rvCheck")
      .getByText(/指标变化/)
      .waitFor();
    assert.match(await q(".rvCheck").innerText(), /差值 \+4/);
    assert.match(await q(".rvCheck").innerText(), /数据指纹或读取顺序有变化/);
    await shot("replay-change");
    await resize(810, 670);
    assert.equal(
      await q(".projectBody").evaluate(
        (e) => e.scrollWidth <= e.clientWidth + 1,
      ),
      true,
    );
    await shot("replay-narrow");
    await resize(1480, 950);
    await button("从快照新建实验本").click();
    await q(".nbCell.python .cm-content").nth(1).waitFor();
    assert.equal(await q(".nbOut").count(), 0);
    await p.reload();
    await dock();
    await lab();
    await q(".rvCard summary").click();
    await q(".rvCheck")
      .getByText(/指标变化/)
      .waitFor();
    assert.equal(await q(".rvCard").count(), 1);
    await q('.projectNav [aria-label="科研周报"]').click();
    assert.match(
      await q(".deskSheet").innerText(),
      /分组均值 · 原记录 78 → 82/,
    );
    assert.match(await q(".deskSheet").innerText(), /分组均值　1 次，均值 78/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS saved two-cell trace, SHA-256, replay after restart, data drift, independent branch, compact UI",
    );
  } catch (e) {
    await shot("replay-error");
    console.log((await q("body").innerText()).slice(-1600));
    throw e;
  }
});
