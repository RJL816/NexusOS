const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    front = q(".win.front"),
    project = () => q(".dock [aria-label=科研项目]").click();
  const tab = (name) =>
    front.locator('.projectNav [aria-label="' + name + '"]').click();
  const sheet = q(".shareSheet"),
    current = front.locator(".kgRail h3");
  const make = async (name) => {
    await key("Control+Shift+l");
    await sheet.locator("[data-action=tasks]").click();
    await sheet.getByLabel("待办内容").fill(name);
    await sheet.locator(".shareFoot input").check();
    await sheet.locator("button[type=submit]").click();
    await front.locator(".todo").filter({ hasText: name }).waitFor();
  };
  async function select(el, part) {
    await el.click();
    await el.evaluate((input, part) => {
      const at = input.value.indexOf(part);
      if (at < 0) throw Error(part);
      input.focus();
      input.setSelectionRange(at, at + part.length);
    }, part);
  }
  async function open(name) {
    await q(".dock [aria-label=日程]").click();
    await front
      .locator(".todo")
      .filter({ hasText: name })
      .locator(".sourceTask")
      .click();
  }
  async function check(selector, part) {
    await p.waitForFunction(
      ([selector, part]) => {
        const el = document.querySelector(".front " + selector);
        return (
          el &&
          el.value.slice(el.selectionStart, el.selectionEnd) === part &&
          document.activeElement === el
        );
      },
      [selector, part],
      { timeout: 4500 },
    );
  }
  const question = "训练轮数能否解释不同模型的结果差异？",
    second = "第二个问题 · 数据量是否充足？";
  async function createQuestion(name) {
    await front
      .getByRole("button", { name: "新建问题", exact: true })
      .first()
      .click();
    await q(".dialog input").fill(name);
    await q(".dialog .primary").click();
    await current.getByText(name, { exact: true }).waitFor();
  }
  try {
    await resize(1360, 880);
    await project();
    await tab("知识图谱");
    await createQuestion(question);
    await make("确认训练轮数");
    await project();
    await createQuestion(second);
    await open("确认训练轮数");
    await current.getByText(question, { exact: true }).waitFor();
    await shot("day-graph-return");
    console.log(
      "PASS calendar restores the selected graph question when another node is displayed",
    );
    await tab("研究笔记");
    const conclusion = front.locator("[data-spot=conclusion]");
    await conclusion.fill("待补充内容\n核对方差后更新结论\n与论文表 2 对照。");
    await select(conclusion, "核对方差后更新结论");
    await make("核对方差与置信区间");
    await project();
    await tab("组会汇报");
    const pages = front.locator(".pwPages>div>button"),
      body = front.locator("textarea[data-spot=body]");
    await pages.nth(1).click();
    await body.fill("实验条件与误差分析\n补跑两组新基线\n补充假设条件");
    await select(body, "补跑两组新基线");
    await make("给组会第 2 页补实验");
    await shot("day-research-calendar");
    await project();
    await pages.first().click();
    await open("给组会第 2 页补实验");
    await check("textarea[data-spot=body]", "补跑两组新基线");
    assert.equal(await pages.nth(1).getAttribute("aria-current"), "true");
    await open("核对方差与置信区间");
    await check("[data-spot=conclusion]", "核对方差后更新结论");
    await key("Control+Home");
    await p.reload();
    await q(".dock").waitFor();
    await open("确认训练轮数");
    await current.getByText(question, { exact: true }).waitFor();
    await open("给组会第 2 页补实验");
    await check("textarea[data-spot=body]", "补跑两组新基线");
    await shot("day-meeting-return");
    assert.deepEqual(errors, []);
    console.log(
      "PASS project conclusion, second slide and selected passage survive switching within a project and relaunch",
    );
  } catch (e) {
    await shot("day-destinations-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
