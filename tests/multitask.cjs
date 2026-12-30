const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  p.setDefaultTimeout(5000);
  const q = (s) => p.locator(s),
    dock = (t) => q('.dock [aria-label="' + t + '"]').click(),
    press = (k) => p.keyboard.press(k);
  const front = () => q(".front").getAttribute("data-app");
  const search = async (word) => {
    await press("Control+k");
    await q(".search input").fill(">" + word);
    await press("Enter");
  };
  await resize(1360, 850);
  await dock("文件");
  await dock("笔记");
  await dock("设置");
  await p.keyboard.down("Control");
  await press("Tab");
  await q(".switcher").waitFor();
  await shot("new-switcher");
  await p.keyboard.up("Control");
  assert.equal(await front(), "notes");
  await press("Control+Tab");
  assert.equal(await front(), "settings");
  await press("Control+Shift+Tab");
  assert.equal(await front(), "files");
  console.log("PASS recent app switcher forward and reverse");
  const drag = async (x, y) => {
    await p.waitForTimeout(240);
    const r = await q(".front .title").boundingBox();
    await p.mouse.move(r.x + 150, r.y + 24);
    await p.mouse.down();
    await p.mouse.move(x, y, { steps: 5 });
    if (x < 10 || x > 1350 || y < 35) await q(".snapPreview").waitFor();
    await p.mouse.up();
    await q(".snapPreview").waitFor({ state: "detached" });
    return q(".front").getAttribute("data-layout");
  };
  assert.equal(await drag(5, 150), "left");
  assert.equal(await drag(1357, 150), "right");
  assert.equal(await drag(566, 28), "max");
  assert.equal(await drag(588, 155), "free");
  console.log("PASS snap left, right, top, drag out of maximized");
  await search("深色");
  await q(".desktop.dark").waitFor();
  await search("GLM");
  await q(".modelPane").waitFor();
  await search("新建对话");
  await q(".front .composer").waitFor();
  await q(".composer textarea").fill("今天有什么安排");
  await press("Enter");
  await q(".assistant").waitFor();
  await search("新建对话");
  await q(".assistant").waitFor({ state: "hidden" });
  await q('.front [aria-label="历史对话"]').click();
  await q(".chatHistory").getByText("今天有什么安排").waitFor();
  console.log(
    "PASS quick actions: dark mode, provider, separate chat and history",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
