const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    dock = (t) => q('.dock [aria-label="' + t + '"]').click(),
    title = (t) => p.getByTitle(t, { exact: true }).click();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  const appWin = (id) => q('[data-app="' + id + '"]');
  try {
    await resize(1440, 902);
    await dock("学习中心");
    await q(".learnBanner button").click();
    await q(".nbCell").first().waitFor();
    await title("与配套笔记并排");
    await q(".front .write").fill("# 本节记录\n\n均值与离散程度。");
    await q(".spaceGrip").waitFor();
    const grip = await q(".spaceGrip").boundingBox();
    await p.mouse.move(grip.x + 4, grip.y + 75);
    await p.mouse.down();
    await p.mouse.move(grip.x + 119, grip.y + 75, { steps: 10 });
    await p.mouse.up();
    assert.ok((await appWin("notebook").boundingBox()).width > 791);
    await shot("spaces-tiled");
    await q('header [aria-label="窗口总览"]').click();
    await title("保存当前桌面布局");
    await title("新建桌面");
    await q(".spaceTab.chosen").getByText("桌面 2").waitFor();
    await title("重命名当前桌面");
    await q(".dialog input").fill("资料查阅");
    await q(".dialog .primary").click();
    await key("Escape");
    assert.equal(await q(".win:visible").count(), 0);
    await dock("文件");
    await dock("日程");
    await q('header [aria-label="窗口总览"]').click();
    await q(".overviewHit").last().waitFor();
    await shot("spaces-alt");
    const move = q('.overviewHit[aria-label="切换到日程"]');
    await move.dragTo(q(".spaceMini").first());
    await p.waitForTimeout(350);
    assert.equal(await q(".overviewHit").count(), 1);
    await title("切换到桌面 1");
    await q('.front[data-app="tasks"]').waitFor();
    await q(".front").focus();
    await key("Control+Shift+ArrowRight");
    await q('.front[data-app="tasks"]').waitFor();
    assert.equal(await q(".win:visible").count(), 2);
    await q(".front .title").dblclick();
    await q(".front").focus();
    await key("Control+ArrowLeft");
    await q(".front .write").waitFor();
    assert.match(await q(".write").inputValue(), /均值与离散程度/);
    await q('header [aria-label="窗口总览"]').click();
    await p.waitForTimeout(3500);
    await shot("spaces");
    await p.reload();
    await q(".dock").waitFor();
    await key("Control+ArrowUp");
    await title("恢复桌面布局");
    await q(".spaceGrip").waitFor();
    assert.ok((await appWin("notebook").boundingBox()).width > 791);
    assert.match(await q(".front .write").inputValue(), /均值与离散程度/);
    await key("Control+w");
    await key("Control+w");
    await key("Control+ArrowUp");
    await q(".spaceTab").nth(1).hover();
    await title("移除资料查阅");
    assert.equal(await q(".spaceTab").count(), 1);
    assert.deepEqual(errs, []);
    console.log(
      "PASS adjustable split, layout, desktop create/rename, drag, hotkey, existing editor, reload and delete",
    );
  } catch (e) {
    await shot("spaces-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
