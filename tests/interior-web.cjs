const http = require("node:http"),
  assert = require("node:assert/strict"),
  launch = require("./launch.cjs");
const srv = http.createServer((r, res) => {
  const next = r.url.startsWith("/more");
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(
    "<!doctype html><meta charset='utf-8'><title>" +
      (next ? "数据集说明" : "研究数据与方法") +
      "</title><style>body{margin:8%;font:16px/1.75 system-ui;color:#202833}h1{font-size:24px}input{font:inherit;width:95%}</style><h1>多语言语料标注与评估</h1><p>对照实验使用统一分词，记录每次运行的版本。</p><p>第二组实验只改变词表大小。</p><input placeholder='记录你的问题'><p><a href='/more'>查看数据说明</a></p>",
  );
});
srv.listen(0, "127.0.0.1", () =>
  launch(async (p, shot, resize, app) => {
    const base = "http://127.0.0.1:" + srv.address().port;
    const q = (s) => p.locator(s),
      dock = (id) => q('.dock [data-dock-id="' + id + '"]').click(),
      front = q(".win.front"),
      title = (t) => front.getByTitle(t, { exact: true }),
      key = (s) => p.keyboard.press(s);
    const save = async (tag) => {
      await p.mouse.move(8, 381);
      await shot("interior-web-" + tag);
    };
    const issues = [];
    p.on("pageerror", (e) => issues.push(e.message));
    const compact = async () => {
      await key("Control+Alt+ArrowRight");
      await resize(850, 600);
    };
    const checkBar = async (css) =>
      assert.deepEqual(
        await front.locator(css).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [
            ...el.querySelectorAll("button:not(:disabled),input,select"),
          ].flatMap((x) => {
            const b = x.getBoundingClientRect();
            if (!b.width) return [];
            return b.left >= r.left - 1 &&
              b.right <= r.right + 1 &&
              x.contains(
                document.elementFromPoint(
                  b.x + b.width / 2,
                  b.y + b.height / 2,
                ),
              )
              ? []
              : [x.outerHTML.slice(0, 120)];
          });
        }),
        [],
      );
    try {
      await resize(1440, 900);
      await dock("browser");
      await checkBar(".webBar");
      const browser = q('.win[data-app="browser"]'),
        address = browser.locator(".webAddress input"),
        web = browser.locator("webview");
      const guest = (script) =>
        web.evaluate((w, t) => w.executeJavaScript(t, true), script);
      const guestKey = async (key) =>
        app.evaluate(
          ({ webContents }, [id, key]) => {
            const guest = webContents.fromId(id);
            guest.focus();
            for (const type of ["keyDown", "keyUp"])
              guest.sendInputEvent({
                type,
                keyCode: key,
                modifiers: key === "Escape" ? [] : ["control"],
              });
          },
          [await web.evaluate((el) => el.getWebContentsId()), key],
        );
      const loaded = (url) =>
        p.waitForFunction((url) => {
          try {
            return (
              document.querySelector(".front webview").getURL() === url &&
              !document.querySelector(".front webview").isLoading()
            );
          } catch {
            return false;
          }
        }, url);
      const focused = (css) =>
        p.waitForFunction((s) => document.activeElement?.matches(s), css);
      const open = async (path) => {
        await address.fill(base + path);
        await address.press("Enter");
        await loaded(base + path);
      };
      await open("/study");
      await checkBar(".webBar");
      await guestKey("L");
      await focused(".webAddress input");
      assert.equal(
        await address.evaluate((el) => el.selectionEnd - el.selectionStart),
        (base + "/study").length,
      );
      await address.fill("未提交的课程关键词");
      await guest("history.pushState(null,'','#method');true");
      await p.waitForFunction(
        () => !document.querySelector('.front [title="后退"]').disabled,
      );
      assert.equal(await address.inputValue(), "未提交的课程关键词");
      await address.press("Escape");
      assert.equal(await address.inputValue(), base + "/study#method");
      await title("后退").click();
      await loaded(base + "/study");
      await title("前进").click();
      await loaded(base + "/study#method");
      // A native guest consumes pointer events before they reach React. Click
      // inside the document, not its title bar and not the address field.
      const focusPage = async () => {
        const box = await web.boundingBox();
        await p.mouse.click(box.x + 103, box.y + 121);
        await focused('.win.front[data-app="browser"] webview');
      };
      await key("Control+Alt+ArrowLeft");
      await dock("notes");
      await key("Control+Alt+ArrowRight");
      await q('.win.front[data-app="notes"][data-layout="right"]').waitFor();
      await focusPage();
      await guestKey("L");
      await focused(".webAddress input");
      assert.equal(await address.inputValue(), base + "/study#method");
      await dock("notes");
      await q('.win.front[data-app="notes"]').waitFor();
      await focusPage();
      await guestKey("F");
      await focused(".pageFind input");
      await key("Escape");
      await browser.locator(".pageFind").waitFor({ state: "hidden" });
      await dock("notes");
      await key("Control+w");
      await q('.win.front[data-app="browser"]').waitFor();

      // Esc from the guest should dismiss its search before leaving full screen.
      await browser.locator(".lights button").last().click();
      const expanded = q('.win.front[data-app="browser"][data-expanded]');
      await expanded.waitFor();
      await guestKey("F");
      await focused(".pageFind input");
      await focusPage();
      await guestKey("Escape");
      await browser.locator(".pageFind").waitFor({ state: "hidden" });
      assert.ok(
        await expanded.isVisible(),
        "Esc closed fullscreen before find",
      );
      await guestKey("Escape");
      await expanded.waitFor({ state: "hidden" });
      await resize(1440, 900);
      console.log("PASS split guest focus and Esc precedence in fullscreen");
      await guestKey("F");
      await focused(".pageFind input");
      const finder = front.locator(".pageFind input"),
        counter = front.locator(".pageFind [role=status]");
      await finder.fill("实验");
      await counter.filter({ hasText: "1 / 2" }).waitFor();
      await finder.press("Enter");
      await counter.filter({ hasText: "2 / 2" }).waitFor();
      await save("find");
      await finder.press("Shift+Enter");
      await counter.filter({ hasText: "1 / 2" }).waitFor();
      await finder.fill("未收录内容");
      await counter.filter({ hasText: "无匹配" }).waitFor();
      await finder.press("Escape");
      await front.locator(".pageFind").waitFor({ state: "hidden" });
      await title("收藏网页").click();
      await guest("document.querySelector('input').value='保留网页内的输入'");
      await title("主页").click();
      await front.locator(".webStart").getByText("个人收藏").waitFor();
      await p.waitForFunction(() =>
        document.querySelector(".front webview")?.isAudioMuted(),
      );
      await key("Control+Shift+l");
      await front.locator(".webStart").waitFor();
      assert.equal(await q(".shareShield").count(), 0);
      await title("后退").click();
      await p.waitForFunction(
        () => !document.querySelector(".front webview")?.isAudioMuted(),
      );
      assert.equal(
        await guest("document.querySelector('input').value"),
        "保留网页内的输入",
      );
      await open("/more");
      await address.fill("研究数据");
      await front.locator(".webMatches").waitFor();
      await address.press("ArrowDown");
      await address.press("Enter");
      await loaded(base + "/study#method");
      await compact();
      assert.ok((await front.locator(".webBar").boundingBox()).height <= 48);
      await checkBar(".webBar");
      await title("网页操作").focus();
      await key("ArrowDown");
      await focused(".webMenu button");
      await key("ArrowUp");
      await focused(".webMenu button:last-child");
      await save("menu");
      await key("Escape");
      await focused(".webMore > button");
      await title("网页操作").click();
      await front.getByRole("menuitem", { name: "摘录为笔记" }).click();
      await front.locator("textarea.write").waitFor();
      assert.match(
        await front.locator("textarea.write").inputValue(),
        /统一分词/,
      );
      await dock("browser");
      await title("主页").click();
      await front.locator(".webSaved").getByText("研究数据与方法").waitFor();
      await front.locator(".webSaved").scrollIntoViewIfNeeded();
      await save("start");
      await front
        .locator(".webSaved button[title^='打开笔记']")
        .first()
        .click();
      await front.locator("textarea.write").waitFor();
      assert.match(
        await front.locator("textarea.write").inputValue(),
        /第二组实验/,
      );
      await dock("browser");
      await key("Control+w");
      await key("Control+w");
      console.log(
        "PASS embedded Ctrl+L/F, anchored navigation, page search, bookmark completion, compact menu and clipping",
      );

      await resize(1440, 900);
      await dock("studio");
      await checkBar(".studioBar");
      await save("welcome");
      await front.getByText("创建网页项目", { exact: true }).click();
      await front.locator(".studioPrompt input").fill("待办清单");
      await front.getByText("使用模板", { exact: true }).click();
      const editor = front.locator(".code textarea"),
        history = front.getByLabel("历史版本", { exact: true }),
        frame = p.frameLocator(".studioPreview iframe");
      const original = await editor.inputValue();
      assert.match(original, /onsubmit/);
      await editor.press("Control+s");
      await history.locator("option[value='0']").waitFor({ state: "attached" });
      await editor.press("Control+Enter");
      await frame.locator("input").fill("检查对照组指标");
      await frame.locator("button").click();
      await frame.locator("li").filter({ hasText: "检查对照组指标" }).waitFor();
      await checkBar(".studioBar");
      await checkBar(".studioCodeBar");
      await checkBar(".studioPrompt");
      const grip = front.locator(".studioGrip");
      await grip.focus();
      await key("Shift+ArrowRight");
      assert.equal(await grip.getAttribute("aria-valuenow"), "60");
      const drag = async (dx) => {
        const b = await grip.boundingBox();
        await p.mouse.move(b.x + b.width / 2, b.y + 44);
        await p.mouse.down();
        await p.mouse.move(b.x + dx, b.y + 48, { steps: 7 });
      };
      await drag(-118);
      await key("Escape");
      await p.mouse.up();
      assert.equal(await grip.getAttribute("aria-valuenow"), "60");
      await drag(-120);
      await p.mouse.up();
      assert.ok(Number(await grip.getAttribute("aria-valuenow")) < 55);
      await grip.dblclick();
      assert.equal(await grip.getAttribute("aria-valuenow"), "50");
      await front.getByText("代码", { exact: true }).click();
      assert.ok(await editor.isVisible());
      await front.getByText("并排", { exact: true }).click();
      assert.equal(await frame.locator("li").textContent(), "检查对照组指标");
      await front.locator(".studioChecks button").click();
      assert.equal(
        await front.locator(".studioChecks .tests > div").count(),
        5,
      );
      await save("checks");
      await key("Escape");
      assert.equal(await front.locator(".studioChecks .tests").count(), 0);
      await compact();
      await checkBar(".studioBar");
      await checkBar(".studioPrompt");
      await save("studio-compact");
      assert.ok(
        (await front.locator(".studioPrompt").boundingBox()).height <= 48,
      );
      assert.equal(await frame.locator("li").textContent(), "检查对照组指标");
      await front.getByText("代码", { exact: true }).click();
      await focused(".code textarea");
      await editor.fill("<h1>修订版</h1>");
      await front
        .locator(".studioStatus")
        .getByText("代码已修改", { exact: false })
        .waitFor();
      await history.selectOption("0");
      assert.equal(await editor.inputValue(), original);
      await front.getByText("预览", { exact: true }).click();
      assert.equal(await frame.locator("li").textContent(), "检查对照组指标");
      await title("停止").click();
      assert.equal(await front.locator("iframe").count(), 0);
      await q('header [aria-label="控制中心"]').click();
      await q(".controls").getByText("深色模式").click();
      await key("Escape");
      await save("dark-code");
      await resize(1440, 900);
      await key("Control+w");
      console.log(
        "PASS version save/restore, offline templates, live preview state, resizable split and compact/dark toolbars",
      );
      assert.deepEqual(issues, []);
    } catch (e) {
      await save("error");
      throw e;
    }
  })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => srv.close()),
);
