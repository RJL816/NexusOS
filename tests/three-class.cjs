// A real class, a disposable profile and a real Python kernel. --online only
// loads a public lecture. The guest stays muted and no credentials are used.
const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (sel) => p.locator(sel);
  const key = (combo) => p.keyboard.press(combo);
  const input = (text) => p.keyboard.insertText(text);
  const title = (name) => p.getByTitle(name, { exact: true }).first();
  const web = q(".lecMedia webview");
  const editor = q(".courseNotes textarea.write");
  const code = q(".nbCell.python .cm-content").first();
  const guest = () => web.evaluate((el) => el.getWebContentsId());
  const front = (id) => q('.front[data-app="' + id + '"]').waitFor();
  const pane = (id) => q('.win[data-class-pane="' + id + '"]');
  const mark = q(".lecCapture textarea");
  const shell = q(".lecTitle .classLayoutTrigger");
  const paneIds = ["lecture", "notes", "notebook"];
  const dividers = q(".classDivider");
  const state = () =>
    web.evaluate((el) =>
      el.executeJavaScript(
        "(()=>{const v=document.querySelector('video');return {paused:v.paused,time:v.currentTime,src:v.currentSrc}})()",
      ),
    );
  const photo = (name) =>
    shot("three-" + name + (online ? "-live" : "-offline"));
  const wait = () => p.waitForTimeout(300);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }, online) => {
    app.on("web-contents-created", (_, guest) => {
      if (guest.getType() === "webview") guest.setAudioMuted(true);
    });
    if (!online)
      session.fromPartition("persist:nexus-browser").webRequest.onBeforeRequest(
        {
          urls: [
            "https://player.bilibili.com/*",
            "https://www.bilibili.com/*",
            "https://api.bilibili.com/*",
          ],
        },
        (_, cb) => cb({ cancel: true }),
      );
  }, online);
  let id;
  async function layout(label) {
    await Promise.all(paneIds.map((k) => pane(k).waitFor()));
    await wait();
    assert.equal(await guest(), id, label + " must not reload the video");
    const bounds = await p.evaluate(() => {
      const box = {};
      for (const el of document.querySelectorAll(".win[data-class-pane]")) {
        const { x, y, right, bottom, width, height } =
          el.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        box[el.dataset.classPane] = {
          x,
          y,
          right,
          bottom,
          width,
          height,
          hit: !!hit && el.contains(hit),
        };
      }
      return { box, width: innerWidth, height: innerHeight };
    });
    const { box, width, height } = bounds;
    assert.equal(Object.keys(box).length, 3, label);
    for (let i = 0; i < 3; i++) {
      const a = box[paneIds[i]];
      assert.ok(
        a.x >= -1 &&
          a.right <= width + 1 &&
          a.y >= -1 &&
          a.bottom <= height + 1 &&
          a.width > 0 &&
          a.height > 0,
        label + ": " + JSON.stringify(bounds),
      );
      assert.ok(a.hit, label + " obscured " + paneIds[i]);
      for (let j = 0; j < i; j++) {
        const b = box[paneIds[j]];
        assert.ok(
          a.x >= b.right - 1 ||
            a.y >= b.bottom - 1 ||
            b.x >= a.right - 1 ||
            b.y >= a.bottom - 1,
          label + " overlap " + JSON.stringify(box),
        );
      }
    }
    assert.equal(await dividers.count(), 2, label + " must expose two handles");
    const clipped = await p.evaluate(() => {
      const selectors = [
        ".lecTitle",
        ".noteBar",
        ".noteFoot",
        ".nbTop",
        ".nbTools",
        ".nbScroll",
        ".lecMedia",
      ];
      return selectors
        .map((s) => [s, document.querySelector(s)])
        .filter(
          ([s, el]) =>
            el && el.clientWidth && el.scrollWidth > el.clientWidth + 2,
        )
        .map(([s, el]) => [s, el.clientWidth, el.scrollWidth]);
    });
    assert.deepEqual(
      clipped,
      [],
      label + " controls overflow " + JSON.stringify(clipped),
    );
    return box;
  }
  async function drag(axis, delta) {
    const handle = q('.classDivider[data-axis="' + axis + '"]').first();
    const before = await handle.boundingBox();
    assert.ok(before, axis + " handle missing");
    const x = before.x + before.width * (axis === "x" ? 0.5 : 0.35);
    const y = before.y + before.height * (axis === "x" ? 0.35 : 0.5);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(
      x + (axis === "x" ? delta : 0),
      y + (axis === "y" ? delta : 0),
      { steps: 12 },
    );
    await p.mouse.up();
    await p.mouse.move(5, 5);
    await wait();
    const after = await handle.boundingBox();
    assert.ok(
      Math.sign(delta) * (after[axis] - before[axis]) > Math.abs(delta) * 0.55,
      "divider " +
        axis +
        " did not follow the pointer " +
        JSON.stringify({ before, after }),
    );
  }
  async function popupClick(sel) {
    if (!(await q(".classPopover").isVisible())) await shell.click();
    await q(".classPopover " + sel).click();
    if (await q(".classPopover").isVisible()) await key("Escape");
    await q(".classPopover").waitFor({ state: "hidden" });
    await p.mouse.move(4, 4);
  }
  async function swapByTitle(source, target) {
    const hit = await pane(source)
      .locator(":scope > .title")
      .evaluate((el) => {
        const b = el.getBoundingClientRect();
        const y = Math.floor(b.y + b.height / 2);
        let best = 0,
          start = 0,
          n = 0;
        for (let x = Math.ceil(b.x) + 5; x < b.right - 5; x++) {
          const node = document.elementFromPoint(x, y);
          if (!node || !el.contains(node) || node.closest("button")) {
            n = 0;
            continue;
          }
          n++;
          if (n > best) {
            best = n;
            start = x - n + 1;
          }
        }
        return { x: start + Math.floor(best / 2), y, best };
      });
    assert.ok(hit.best > 0, source + " has no drag region in the title");
    const to = await pane(target).boundingBox();
    await p.mouse.move(hit.x, hit.y);
    await p.mouse.down();
    await p.mouse.move(to.x + to.width * 0.55, to.y + to.height * 0.55, {
      steps: 15,
    });
    await q(".classTarget").waitFor({ timeout: 3500 });
    await p.mouse.up();
    await p.mouse.move(2, 2);
    await q(".classTarget").waitFor({ state: "hidden" });
    return layout("drag " + source + " onto " + target);
  }
  try {
    await resize(1580, 1000);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".shelfModes").getByText("指定集数").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q('.lecCatalog input[type="number"]').fill("370");
    await q(".lecFields input").fill("计算机组成原理 · 课内实验");
    await q(".shelfSubmit").click();
    await q(".lecNav .lecPart").getByText("P2", { exact: true }).waitFor();
    await web.waitFor();
    id = await guest();
    let start;
    if (online) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 35000,
      });
      await web.evaluate((el) =>
        el.executeJavaScript(
          "(()=>{const v=document.querySelector('video');v.muted=true;return v.play().then(()=>true)})()",
          true,
        ),
      );
      start = await state();
      assert.equal(start.paused, false);
      await web.evaluate((el) => {
        el.focus();
        for (const type of ["keyDown", "keyUp"])
          el.sendInputEvent({ type, keyCode: "5", modifiers: ["alt"] });
      });
    } else await key("Alt+5");
    await layout("automatic first open");
    // Check the explicit left-hand template independently of video fitting.
    await popupClick('[data-preset="left"]');
    const initial = await layout("fixed left");
    assert.ok(
      initial.lecture.x < initial.notes.x &&
        initial.notes.y < initial.notebook.y,
      JSON.stringify(initial),
    );
    // Include a movement over the embedded player, where the guest can
    // intercept mouse-up and leave a divider stuck to the pointer.
    await drag("x", -66);
    await drag("x", 150);
    await drag("y", -58);
    const adjusted = await layout("adjusted");
    assert.ok(
      adjusted.lecture.width > initial.lecture.width + 35 &&
        adjusted.notes.height < initial.notes.height - 24,
    );
    console.log(
      "PASS Alt+5 opens three non-overlapping panes, both splitters draggable",
    );
    await editor.click();
    await key("Control+End");
    await input(
      "\n\n## 课堂练习\n平均每条指令用几个周期？\n\n~~~python\ncycles = [3, 5, 4]\nprint(sum(cycles)//len(cycles))\n~~~\n",
    );
    await editor.evaluate((el) =>
      el.setSelectionRange(
        el.value.indexOf("print"),
        el.value.indexOf("print"),
      ),
    );
    await key("Control+Enter");
    await front("notebook");
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(await q(".nbOut").count(), 0);
    assert.ok((await code.textContent()).includes("cycles = [3, 5, 4]"));
    await layout("note-to-code");
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("4", { exact: true }).waitFor();
    const originalMemo = await editor.inputValue();
    await q(".nbRecord").first().click();
    await q(".write:focus").waitFor();
    const newMemo = await editor.inputValue();
    assert.ok(
      newMemo.startsWith(originalMemo.trimEnd()) &&
        newMemo.includes("~~~text\n4\n~~~"),
    );
    await key("Control+z");
    assert.equal(await editor.inputValue(), originalMemo);
    await q(".nbRecord").first().click();
    await q(".write:focus").waitFor();
    assert.equal(await editor.inputValue(), newMemo);
    const recorded = await layout("code-to-note");
    assert.ok(
      Math.abs(adjusted.lecture.width - recorded.lecture.width) <= 1 &&
        Math.abs(adjusted.notes.height - recorded.notes.height) <= 1,
    );
    await q(".toast").waitFor({ state: "hidden" });
    await p.mouse.move(3, 3);
    await photo("lesson");
    await q(".noteModes").getByText("阅读", { exact: true }).click();
    await q(".noteBody .read").waitFor();
    await q(".noteBody .read").evaluate((e) => {
      e.scrollTop = 0;
    });
    await p.mouse.move(3, 3);
    await photo("reading");
    await q(".noteModes").getByText("编辑", { exact: true }).click();
    console.log(
      "PASS Markdown to Python, real run, result excerpt, native undo, retained custom layout",
    );
    await title("插入代码单元").click();
    await q(".nbCell.current .cm-content").click();
    await input("import time\ntime.sleep(1.7)\nprint(sum(cycles))");
    await key("Shift+Enter");
    await q(".nbCell.running").waitFor();
    await editor.click();
    await key("Control+End");
    await input("\n实验时继续做记录");
    await q(".nbOut pre").getByText("12", { exact: true }).waitFor();
    assert.ok(
      await editor.evaluate((el) => el === document.activeElement),
      "late background run stole focus",
    );
    const at = await editor.evaluate((el) => el.selectionStart);
    await key("Control+Shift+b");
    await q(".lecCapture textarea:focus").waitFor();
    await mark.fill("重新核对指令总周期");
    await key("Control+Enter");
    await q(".write:focus").waitFor();
    assert.equal(await editor.evaluate((el) => el.selectionStart), at);
    const memo = await editor.inputValue();
    assert.ok(
      memo.includes("实验时继续做记录") && memo.includes("重新核对指令总周期"),
    );
    await layout("quick capture");
    if (online) {
      const now = await state();
      assert.ok(
        !now.paused && now.time > start.time + 1,
        JSON.stringify({
          start: start.time,
          now: now.time,
          paused: now.paused,
        }),
      );
      console.log(
        "PASS public Bilibili lecture continues playing while editing and running code",
        start.time,
        now.time,
      );
    }
    console.log(
      "PASS slow run stays in background and Ctrl+Shift+B restores caret and notes",
    );
    await popupClick('[data-preset="right"]');
    const right = await layout("right");
    assert.ok(right.lecture.x > right.notes.x);
    await popupClick(".classSwap");
    const swapped = await layout("swap");
    assert.ok(
      Math.sign(swapped.notes.y - swapped.notebook.y) !==
        Math.sign(right.notes.y - right.notebook.y),
    );
    await popupClick('[data-preset="columns"]');
    const columns = await layout("columns");
    assert.ok(
      Math.abs(columns.lecture.y - columns.notes.y) < 2 &&
        Math.abs(columns.lecture.y - columns.notebook.y) < 2,
    );
    await popupClick('[data-preset="top"]');
    const top = await layout("top");
    assert.ok(top.lecture.y < top.notes.y);
    await popupClick('[data-preset="bottom"]');
    const bottom = await layout("bottom");
    assert.ok(bottom.lecture.y > bottom.notes.y);
    await popupClick(".classOrder button:nth-child(3)");
    const lead = await layout("code as primary pane");
    assert.ok(
      lead.notebook.y > lead.lecture.y &&
        lead.notebook.width > lead.lecture.width,
    );
    await popupClick(".classOrder button:nth-child(1)");
    await layout("video as primary pane");
    await editor.click();
    await key("Alt+5");
    await q(".win[data-class-pane]").first().waitFor({ state: "detached" });
    await key("Alt+5");
    const resumed = await layout("resume custom split");
    assert.ok(
      Math.abs(bottom.lecture.y - resumed.lecture.y) <= 1 &&
        Math.abs(bottom.notes.width - resumed.notes.width) <= 1,
    );
    await popupClick(".classReset");
    await layout("automatic reset");
    await popupClick('[data-preset="left"]');
    const reset = await layout("reset");
    assert.ok(
      Math.abs(reset.lecture.width - initial.lecture.width) <= 1 &&
        Math.abs(reset.notes.height - initial.notes.height) <= 1,
      JSON.stringify({ initial, reset }),
    );
    const vertical = q('.classDivider[data-axis="x"]');
    await vertical.focus();
    await key("Shift+ArrowLeft");
    const shifted = await layout("keyboard resize");
    assert.ok(shifted.lecture.width < reset.lecture.width - 20);
    await vertical.focus();
    await key("Home");
    const centered = await layout("keyboard equalize");
    assert.ok(Math.abs(centered.lecture.width - centered.notes.width) <= 1);
    await drag("x", 55);
    await vertical.dblclick();
    assert.ok(
      Math.abs(
        (await layout("double click equalize")).lecture.width -
          centered.lecture.width,
      ) <= 1,
    );
    console.log("PASS main pane reassignment, keyboard and click equalization");
    await resize(1190, 810);
    await layout("small");
    await q(".toast").waitFor({ state: "hidden" });
    await photo("compact");
    await resize(860, 610);
    await layout("minimum");
    await shell.click();
    const menu = q(".classPopover");
    await menu.waitFor();
    assert.ok(
      await menu.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return (
          rect.left >= 0 &&
          rect.top >= 0 &&
          rect.right <= innerWidth &&
          rect.bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth + 2
        );
      }),
      "layout menu must remain usable in a small desktop",
    );
    assert.ok(await menu.locator('[data-preset="columns"]').isDisabled());
    await photo("menu");
    await key("Escape");
    await menu.waitFor({ state: "hidden" });
    await photo("minimum");
    await resize(1580, 1000);
    await editor.click();
    await key("Alt+1");
    await front("lecture");
    await q(".win[data-class-pane]").first().waitFor({ state: "detached" });
    assert.equal(await guest(), id);
    await key("Alt+5");
    await layout("reopen");
    assert.equal(await editor.inputValue(), memo);
    await q(".nbOut pre").getByText("12", { exact: true }).waitFor();
    const moved = await swapByTitle("notes", "lecture");
    assert.ok(moved.notes.x < moved.lecture.x);
    const restored = await swapByTitle("notes", "lecture");
    assert.ok(restored.lecture.x < restored.notes.x);
    assert.equal(await editor.inputValue(), memo);
    await title("下一集").click();
    await q(".lecPart").getByText("P3", { exact: true }).waitFor();
    await q(".lecUnpaired").waitFor();
    assert.equal(await editor.inputValue(), memo);
    await q(".nbOut pre").getByText("12", { exact: true }).waitFor();
    await title("上一集").click();
    await q(".lecPart").getByText("P2", { exact: true }).waitFor();
    await q(".lecUnpaired").waitFor({ state: "hidden" });
    assert.equal(await editor.inputValue(), memo);
    console.log(
      "PASS drag title over video, switch episode and back without rewriting peer files",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS five layouts, note/code swap, reset, resize, exit and re-entry preserve player, notes and output",
    );
  } catch (err) {
    console.log(
      await p.evaluate(() => [
        document.querySelector(".win.front")?.dataset.app,
        document.activeElement?.className,
        document.querySelector(".toast")?.innerText,
        document.querySelector(".win.front")?.innerText.slice(0, 220),
      ]),
    );
    await photo("failure");
    throw err;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
