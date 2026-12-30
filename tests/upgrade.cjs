const assert = require("node:assert/strict");
const JSZip = require("jszip");
require("./launch.cjs")(async (p, shot, resize) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await resize(1300, 812);
  const dock = (name) => p.locator('.dock [aria-label="' + name + '"]').click();
  const choose = (label) => p.getByText(label, { exact: true }).first().click();
  const key = (k) => p.keyboard.press(k);
  const legacy = {
    items: [
      {
        id: "legacy",
        type: "notes",
        name: "存量课堂笔记",
        text: "# 旧课程\n旧版笔记正文",
        parent: "",
        updated: Date.now(),
      },
    ],
    tasks: [
      { id: "old-task", name: "旧作业", date: "2026-12-28", done: false },
    ],
    cfg: {
      wall: 4,
      skin: 2,
      dark: true,
      model: "old-custom",
      endpoint: "http://localhost:11434/v1",
      embed: true,
    },
    bookmarks: [],
    chat: [],
  };
  const archive = new JSZip();
  archive.file("workspace.json", JSON.stringify(legacy));
  await dock("设置");
  await choose("数据与应用");
  const open = p.waitForEvent("filechooser");
  await choose("恢复备份");
  await (
    await open
  ).setFiles({
    name: "legacy.zip",
    mimeType: "application/zip",
    buffer: await archive.generateAsync({ type: "nodebuffer" }),
  });
  await p.locator(".dialog .primary").click();
  await p.waitForSelector(".desktop.dark");
  await dock("学习中心");
  await p.locator(".learnFile").filter({ hasText: "存量课堂笔记" }).click();
  assert.match(await p.locator(".write").inputValue(), /旧版笔记正文/);
  await key("Control+w");
  await shot("legacy-dark");
  await key("Control+Shift+n");
  await p.locator(".nbDesk .cm-content").click();
  await p.keyboard.insertText("print(42)");
  await key("Control+Enter");
  await p.locator(".dialog .primary").click();
  await p.locator(".nbOut pre").getByText("42").waitFor();
  await shot("legacy-book");
  await key("Control+w");
  await key("Control+k");
  await p.locator(".search input").fill("jupyter");
  await key("Enter");
  await p.locator(".learnHub").waitFor();
  await p.reload();
  await p.locator(".desktop.dark").waitFor();
  await dock("学习中心");
  assert.equal(await p.locator(".learnFile").count(), 2);
  await choose("继续学习");
  await p.locator(".nbOut pre").getByText("42").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS pre-1.3 backup without study data, existing note, dark mode, keyboard, notebook persistence",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
