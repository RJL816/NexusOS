// A single session through a public lecture, Markdown, Python, review and reload.
// The disposable Electron profile is enforced by launch.cjs.
const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    title = (s) => p.getByTitle(s, { exact: true }).first(),
    key = (k) => p.keyboard.press(k);
  const web = q(".lecMedia webview"),
    edit = q(".courseNotes .write");
  const guest = () => web.evaluate((el) => el.getWebContentsId());
  const media = (js) =>
    web.evaluate(
      (el, js) =>
        el.executeJavaScript(
          "(()=>{const v=document.querySelector('video');" + js + "})()",
        ),
      js,
    );
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }, online) => {
    app.on("web-contents-created", (_, c) => {
      if (c.getType() === "webview") c.setAudioMuted(true);
    });
    if (!online)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest(
          { urls: ["https://player.bilibili.com/*"] },
          (_, cb) => cb({ cancel: true }),
        );
  }, online);
  const dock = () => q('.dock [aria-label="学习中心"]').click();
  const send = async (keyCode, modifiers) =>
    web.evaluate(
      (el, args) => {
        el.focus();
        for (const type of ["keyDown", "keyUp"])
          el.sendInputEvent({ type, ...args });
      },
      { keyCode, modifiers },
    );
  const front = async (id) => q('.front[data-app="' + id + '"]').waitFor();
  const noClip = async (sel) =>
    assert.deepEqual(
      await q(sel).evaluateAll((nodes) =>
        nodes
          .filter((n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1)
          .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
      ),
      [],
    );
  try {
    await resize(1480, 950);
    await dock();
    const hub = q(".learnHub");
    await hub.getByText("新建课程", { exact: true }).click();
    await q(".dialog input").fill("计算机组成原理");
    await q(".dialog .primary").click();
    await hub.getByText("B 站课程").first().click();
    await q(".shelfModes").getByText("指定集数").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q('.lecCatalog input[type="number"]').fill("370");
    await q(".lecFields input").fill("计算机组成与程序执行");
    await q(".shelfSubmit").click();
    await q(".lecNav .lecPart").getByText("P2", { exact: true }).waitFor();
    if (online) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 35000,
      });
      await media("v.muted=true;v.pause();v.currentTime=95");
      await p.waitForFunction(() =>
        document
          .querySelector(".lecMedia webview")
          .executeJavaScript("!document.querySelector('video').seeking"),
      );
      await send("B", ["control", "shift"]);
    } else await key("Control+Shift+b");
    const mark = q(".lecCapture textarea");
    await q(".lecCapture textarea:focus").waitFor();
    const original = await guest();
    await p.keyboard.insertText("CPU 按顺序读取并执行指令。");
    assert.equal(await q(".lecCapture input").inputValue(), "01:35");
    await key("Control+Enter");
    await q(".lecTabs")
      .getByText(/时间点.*1/)
      .click();
    await title("制作片段复习卡").click();
    await q(".dialog input").fill("CPU 如何处理指令？");
    await q(".dialog .primary").click();
    if (online) await send("2", ["alt"]);
    else await key("Alt+2");
    await front("notes");
    await edit.focus();
    await key("Control+End");
    const body =
      "\n\n## 课堂实验\n\n~~~python\ncycles = 7\nprint(cycles * 6)\n~~~\n";
    await p.keyboard.insertText(body);
    const memo = await edit.inputValue();
    assert.ok(memo.includes("CPU 按顺序读取并执行指令。"));
    if (online) {
      await key("Alt+j");
      await p.waitForFunction(() =>
        document
          .querySelector(".lecMedia webview")
          .executeJavaScript(
            "Math.abs(document.querySelector('video').currentTime-85)<1",
          ),
      );
      await key("Alt+p");
      await p.waitForFunction(() =>
        document
          .querySelector(".lecMedia webview")
          .executeJavaScript("!document.querySelector('video').paused"),
      );
      await key("Alt+p");
      assert.equal(
        await edit.evaluate((e) => document.activeElement === e),
        true,
      );
      assert.equal(await edit.inputValue(), memo);
    }
    await p.mouse.move(3, 3);
    if(online){
      await p.waitForFunction(()=>document.querySelector(".lecMedia webview").executeJavaScript("document.querySelector('video').readyState>=2 && document.querySelector('video').paused"));
      await q(".toast").waitFor({state:"hidden"});
      const dimensions=await media("return [innerWidth,innerHeight,v.videoWidth,v.videoHeight,v.getBoundingClientRect().toJSON(),getComputedStyle(v).objectFit,document.querySelector('.bpx-player-container')?.getBoundingClientRect().toJSON()]");
      console.log('Paired viewport, source, video, fit and container',JSON.stringify(dimensions), await web.boundingBox());
    }
    await shot(online ? "17-paired-note" : "17-note-offline");
    await edit.evaluate((el) =>
      el.setSelectionRange(
        el.value.indexOf("print"),
        el.value.indexOf("print"),
      ),
    );
    await key("Control+Enter");
    await front("notebook");
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(await q(".nbOut").count(), 0);
    assert.equal(await guest(), original);
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("42", { exact: true }).waitFor();
    await q(".toast").waitFor({ state: "hidden" });
    await shot(online ? "17-paired-code" : "17-code-offline");
    await q(".nbRecord").first().click();
    await q(".write:focus").waitFor();
    const result = await edit.inputValue();
    assert.ok(
      result.startsWith(memo.trimEnd()) && result.includes("~~~text\n42\n~~~"),
    );
    await key("Alt+3");
    await front("notebook");
    await q(".nbOut pre").getByText("42", { exact: true }).waitFor();
    await key("Alt+2");
    await front("notes");
    assert.equal(await edit.inputValue(), result);
    await key("Alt+1");
    await front("lecture");
    assert.equal(await guest(), original);
    console.log(
      "PASS timestamp, video identity, paired note, explicit run, excerpt, Alt+1/2/3 and preserved edits",
    );
    if (online)
      console.log(
        "PASS focused Bilibili shortcuts, rewind, play/pause without leaving Markdown",
      );
    await key("Alt+4");
    await q(".reviewReplay").waitFor();
    await key("Control+f");
    await hub.locator(".learnSearch input:focus").waitFor();
    await key("Escape");
    assert.equal(await q(".reviewReplay").first().innerText(), "01:35");
    await key("Space");
    await title("按 2 记住了").click();
    await hub.getByText("今日复习完成").waitFor();
    await q(".toast").waitFor({state:"hidden"});
    await shot(online ? "17-round-live" : "17-round");
    await resize(855, 600);
    await noClip(".learnHeader,.reviewPage,.studyFlash");
    await shot("17-compact-round");
    await resize(1480, 950);
    if (online) await title("返回练习，保留 Python 变量").click();
    else await key("Control+w");
    await title("插入代码单元").click();
    await q(".nbCell.current .cm-content").click();
    await p.keyboard.insertText("print(cycles * 8)");
    await key("Control+Enter");
    await q(".nbOut pre").getByText("56", { exact: true }).waitFor();
    await title("返回学习中心").click();
    await hub.locator(".classModes").waitFor();
    assert.match(await hub.locator(".studyResume").innerText(), /0 \/ 370 集/);
    console.log(
      "PASS Alt+4 review search, grading and return to same Python variables",
    );
    await p.reload();
    await dock();
    await hub.locator(".learnFolders button").first().click();
    await hub.locator(".classModes").waitFor();
    await p.mouse.move(2, 2);
    await shot("17-hub");
    await resize(855, 600);
    await key("Control+Alt+ArrowRight");
    await noClip(
      ".learnHub section,.classModes,.studyResume,.learnScroll,.learnHeader",
    );
    await shot("17-hub-narrow");
    if (online) await key("Alt+3");
    else await hub.locator(".classModes").getByText("边看边练").click();
    await q(".nbOut pre").getByText("42", { exact: true }).waitFor();
    await q(".lecPart").getByText("P2", { exact: true }).waitFor();
    await key("Alt+2");
    await front("notes");
    assert.equal(await edit.inputValue(), result);
    await title("下一集").click();
    await q(".lecPart").getByText("P3", { exact: true }).waitFor();
    await q(".lecUnpaired").waitFor();
    assert.equal(await edit.inputValue(), result);
    await q(".lecUnpaired button").click();
    await front("notes");
    assert.ok(!(await edit.inputValue()).includes("cycles"));
    await title("上一集").click();
    await q(".lecUnpaired").waitFor();
    await edit.focus();
    await key("Alt+2");
    await p.waitForFunction(() =>
      document.querySelector(".courseNotes .write")?.value.includes("cycles"),
    );
    assert.equal(await edit.inputValue(), result);
    console.log(
      "PASS episode mismatch notice and safe return to original notes",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS review, no progress inflation, restart restores the same episode, note and Python outputs in narrow split",
    );
  } catch (e) {
    console.log(
      await p.evaluate(() => [
        document.activeElement?.className,
        document.querySelector(".win.front")?.dataset.app,
        document.querySelector(".win.front")?.innerText.slice(0, 300),
      ]),
    );
    await shot(online ? "17-online-failure" : "17-session-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
