const {
  app,
  protocol,
  net,
  safeStorage,
  screen,
  BrowserWindow,
  webContents,
  session,
  ipcMain,
  dialog,
  shell,
} = require("electron");
const { createVault } = require("./vault.cjs");
const path = require("node:path"),
  fs = require("node:fs"),
  { pathToFileURL } = require("node:url");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "nexus",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);
if (process.env.NEXUS_TEST_DIR && !app.isPackaged)
  app.setPath("userData", process.env.NEXUS_TEST_DIR);
const { createKernel } = require("./kernel.cjs");
let win, python, paper;
// Only the course view registered by our top-level renderer may take the
// display. The general-purpose browser shares its session but not this grant.
const players = new WeakSet();
let fullPlayer = null;
function canFullscreen(guest, permission, origin, details) {
  if (
    permission !== "fullscreen" ||
    !players.has(guest) ||
    guest.isDestroyed() ||
    !details.isMainFrame
  )
    return false;
  const url = URL.parse(guest.getURL());
  return (
    !!url &&
    url.origin === origin &&
    ((url.origin === "https://player.bilibili.com" &&
      url.pathname === "/player.html") ||
      (url.origin === "https://www.bilibili.com" &&
        /^\/(?:video|bangumi\/play)\/[^/]+\/?$/.test(url.pathname)))
  );
}
function playerKey(event, input) {
  if (input.type !== "keyDown") return false;
  if (input.key === "F11" && !fullPlayer) {
    event.preventDefault();
    if (!input.isAutoRepeat) win.webContents.send("screen-command", "toggle");
    return true;
  }
  if (
    fullPlayer &&
    input.alt &&
    input.code === "KeyV" &&
    !input.control &&
    !input.shift &&
    !input.meta &&
    !input.isComposing
  ) {
    event.preventDefault();
    if (!input.isAutoRepeat) win.webContents.send("screen-command", "fit");
    return true;
  }
  if (!fullPlayer || !["Escape", "F11"].includes(input.key)) return false;
  event.preventDefault();
  if (!input.isAutoRepeat && !fullPlayer.isDestroyed())
    fullPlayer
      .executeJavaScript(
        "document.fullscreenElement && document.exitFullscreen()",
      )
      .catch(() => {});
  return true;
}
function registerPlayer(id) {
  const guest = Number.isInteger(id) && webContents.fromId(id);
  if (
    !guest ||
    guest.getType() !== "webview" ||
    guest.hostWebContents !== win.webContents ||
    guest.session !== session.fromPartition("persist:nexus-browser") ||
    players.has(guest)
  )
    return;
  players.add(guest);
  const leave = () => {
    if (fullPlayer === guest) fullPlayer = null;
  };
  guest.on("enter-html-full-screen", () => {
    fullPlayer = guest;
  });
  guest.on("leave-html-full-screen", leave);
  guest.once("destroyed", leave);
  guest.on("before-input-event", (event, input) => {
    if (playerKey(event, input) || fullPlayer) return;
    if (input.type !== "keyDown" || input.meta || input.isComposing) return;
    const key = input.key?.toLowerCase();
    let channel;
    if (input.control && !input.alt) {
      if (!input.shift && key === "f") channel = "lesson-find";
      if (input.shift && key === "b") channel = "lesson-capture";
    } else if (
      input.alt &&
      !input.control &&
      !input.shift &&
      /^Digit[1-5]$/.test(input.code)
    ) {
      channel = "lesson-mode";
    }
    if (!channel) return;
    event.preventDefault();
    if (!input.isAutoRepeat)
      guest.hostWebContents?.send(
        channel,
        guest.id,
        channel === "lesson-mode" ? input.code.at(-1) : null,
      );
  });
}
function paperService() {
  return (paper ??= require("./paperBridge.cjs").createPaperBridge({
    app,
    findApp,
  }));
}
const targets = {
  paper: "PaperReading/.build/windows/win-unpacked/PaperInsight Desktop.exe",
  research: "research-os/desktop/release/win-unpacked/Research OS.exe",
};
const linksFile = () => path.join(app.getPath("userData"), "links.json");
function findApp(id) {
  if (!Object.hasOwn(targets, id)) return "";
  let links = {};
  try {
    links = JSON.parse(fs.readFileSync(linksFile(), "utf8"));
  } catch {}
  return (
    [
      links[id],
      path.resolve(__dirname, "..", targets[id]),
      path.resolve(process.execPath, "../../../..", targets[id]),
      ...(id === "paper"
        ? [
            path.resolve(
              __dirname,
              "../PaperReading/electron/dist/win-unpacked/PaperInsight Desktop.exe",
            ),
            path.resolve(
              process.execPath,
              "../../../../PaperReading/electron/dist/win-unpacked/PaperInsight Desktop.exe",
            ),
            path.join(
              app.getPath("home"),
              "AppData",
              "Local",
              "Programs",
              "PaperInsight Desktop",
              "PaperInsight Desktop.exe",
            ),
          ]
        : []),
    ].find((v) => v && fs.existsSync(v)) || ""
  );
}
const isWeb = (url) => /^https?:\/\//i.test(url);
function create(updates) {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(width, 1470),
    height: Math.min(height, 930),
    minWidth: Math.min(width, 840),
    minHeight: Math.min(height, 560),
    frame: false,
    show: false,
    backgroundColor: "#211f21",
    icon: path.join(__dirname, "public/nexus.ico"),
    webPreferences: {
      backgroundThrottling: !process.env.NEXUS_TEST_DIR,
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  });
  const wc = win.webContents;
  require("./closeGuard.cjs").guardWorkspace(
    win,
    () => updates.state()?.status === "installing",
  );
  const currentKernel = (python = createKernel({ app, dialog, win }));
  const dispose = () => {
    currentKernel.dispose();
    paper?.dispose();
  };
  win.once("closed", dispose);
  wc.on("render-process-gone", dispose);
  wc.on("did-start-navigation", (_, url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) dispose();
  });
  wc.on("before-input-event", (event, input) => {
    playerKey(event, input);
  });
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-navigate", (e, url) => {
    if (url !== "nexus://desk/index.html") e.preventDefault();
  });
  wc.on("will-attach-webview", (e, p, params) => {
    if (
      params.partition === "persist:nexus-paper"
        ? !paper?.allowsPage(params.src)
        : !isWeb(params.src) || params.partition !== "persist:nexus-browser"
    )
      return e.preventDefault();
    delete p.preload;
    Object.assign(p, {
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webSecurity: true,
      contextIsolation: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
    });
  });
  wc.on("did-attach-webview", (_, guest) => {
    // A native click between guest views does not focus or blur the host.
    // Forward only the sender's identity; the page still owns its input.
    guest.on("before-mouse-event", (_, input) => {
      if (input.type === "mouseDown" && !fullPlayer && !wc.isDestroyed())
        wc.send("screen-command", "guest-activate", guest.id);
    });
    guest.on("before-input-event", (event, input) => {
      if (!players.has(guest) && input.key === "F11") playerKey(event, input);
      if (
        !fullPlayer &&
        input.type === "keyDown" &&
        input.control &&
        !input.shift &&
        !input.alt &&
        !input.meta &&
        !input.isComposing &&
        (input.code === "KeyL" || input.code === "KeyF") &&
        !players.has(guest) &&
        guest.session === session.fromPartition("persist:nexus-browser") &&
        !wc.isDestroyed()
      ) {
        event.preventDefault();
        if (!input.isAutoRepeat)
          wc.send(
            "screen-command",
            input.code === "KeyL" ? "browser-address" : "browser-find",
            guest.id,
          );
        return;
      }
      if (
        !fullPlayer &&
        input.type === "keyDown" &&
        input.control &&
        input.shift &&
        !input.alt &&
        !input.meta &&
        !input.isComposing &&
        input.code === "KeyL" &&
        !wc.isDestroyed()
      ) {
        event.preventDefault();
        if (!input.isAutoRepeat) wc.send("screen-command", "share", guest.id);
        return;
      }
      if (
        !fullPlayer &&
        input.type === "keyDown" &&
        !input.isAutoRepeat &&
        input.key === "Escape" &&
        !input.isComposing &&
        !wc.isDestroyed()
      )
        wc.send("screen-command", "escape", guest.id);
    });
    if (guest.session === session.fromPartition("persist:nexus-paper")) {
      guest.setWindowOpenHandler(() => ({ action: "deny" }));
      const guard = (e, url) => {
        if (!paper?.allowsPage(url)) e.preventDefault();
      };
      guest.on("will-navigate", guard);
      guest.on("will-redirect", guard);
      return;
    }
    guest.setWindowOpenHandler(({ url }) => {
      if (isWeb(url))
        setImmediate(() => {
          if (!guest.isDestroyed()) guest.loadURL(url).catch(() => {});
        });
      return { action: "deny" };
    });
    guest.on("will-navigate", (e, url) => {
      if (!isWeb(url)) e.preventDefault();
    });
  });
  win.once("ready-to-show", () => {
    if (!process.env.NEXUS_TEST_DIR || app.isPackaged) win.show();
  });
  win.loadURL("nexus://desk/index.html");
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win) {
      win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    const root = path.join(__dirname, "dist");
    protocol.handle("nexus", (req) => {
      const u = new URL(req.url),
        f = path.resolve(root, "." + decodeURIComponent(u.pathname));
      if (u.host !== "desk" || !f.startsWith(root + path.sep))
        return new Response("Missing", { status: 404 });
      return net.fetch(pathToFileURL(f).href);
    });
    for (const s of [
      session.defaultSession,
      session.fromPartition("persist:nexus-paper"),
    ]) {
      s.setPermissionRequestHandler((_, __, cb) => cb(false));
      s.setPermissionCheckHandler(() => false);
    }
    const paperSession = session.fromPartition("persist:nexus-paper");
    paperSession.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (d, cb) =>
      cb({ cancel: !paper?.allows(d.url) }),
    );
    const guestSession = session.fromPartition("persist:nexus-browser");
    guestSession.setPermissionCheckHandler(canFullscreen);
    guestSession.setPermissionRequestHandler((guest, perm, cb, details) => {
      const url = URL.parse(details.requestingUrl);
      cb(!!url && canFullscreen(guest, perm, url.origin, details));
    });
    guestSession.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (d, cb) =>
      cb({
        cancel:
          !!d.url.match(/^(file|nexus):/i) ||
          (!!paper?.allows(d.url) && /^https?:/i.test(d.url)),
      }),
    );
    const modelRuns = new Map();
    const updates = require("./updates.cjs").createUpdates(
      app.isPackaged && process.platform === "win32"
        ? require("electron-updater").autoUpdater
        : null,
      app.getVersion(),
      (state) => {
        if (win && !win.isDestroyed())
          win.webContents.send("update-state", state);
      },
    );
    const modelVault = createVault(app.getPath("userData"), safeStorage);
    app.on("web-contents-created", (_, contents) => {
      contents.on("destroyed", () => {
        for (const run of modelRuns.values())
          if (run.owner === contents) run.control.abort();
      });
    });
    ipcMain.handle("desktop", async (e, action, data) => {
      if (
        e.sender !== win.webContents ||
        e.senderFrame !== win.webContents.mainFrame
      )
        throw Error("拒绝访问");
      if (typeof action === "string" && action.startsWith("python:"))
        return python.handle(action, data);
      if (typeof action === "string" && action.startsWith("paper:"))
        return paperService().handle(action, data);
      if (action === "tex:compile" || action === "tex:stop")
        return require("./texCompiler.cjs").handle(action, data, app);
      switch (action) {
        case "update:state":
          return updates.state();
        case "update:check":
          return updates.check();
        case "update:download":
          return updates.download();
        case "update:install":
          return updates.install();
        case "update:releases":
          return shell.openExternal(
            "https://github.com/RJL816/NexusOS/releases/latest",
          );
        case "bili:player":
          return registerPlayer(data);
        case "bili:catalog":
          return require("./biliCatalog.cjs").catalog(data);
        case "bili:login":
          return require("./biliLogin.cjs").login(win);
        case "bili:expand": {
          if (
            typeof data !== "string" ||
            !/^https:\/\/b23\.tv\/[A-Za-z0-9_-]{1,40}$/.test(data)
          )
            return "";
          try {
            // Only inspect the first response. Never follow user-supplied redirects
            // or send cookies from the in-app browser.
            const to = await new Promise((resolve) => {
              const req = require("node:https").get(
                data,
                { signal: AbortSignal.timeout(8000) },
                (res) => {
                  resolve(
                    res.statusCode >= 300 && res.statusCode < 400
                      ? res.headers.location
                      : null,
                  );
                  res.destroy();
                },
              );
              req.on("error", () => resolve(null));
            });
            if (!to) return "";
            const address = new URL(to, data);
            if (
              address.protocol === "https:" &&
              !address.username &&
              !address.password &&
              !address.port &&
              [
                "www.bilibili.com",
                "m.bilibili.com",
                "space.bilibili.com",
                "bilibili.com",
              ].includes(address.hostname)
            )
              return address.href;
          } catch {}
          return "";
        }
        case "refresh":
          win.webContents.reload();
          break;
        case "fullscreen":
          if (!fullPlayer)
            win.setFullScreen(
              typeof data === "boolean" ? data : !win.isFullScreen(),
            );
          return win.isFullScreen() && !fullPlayer;
        case "shell-full":
          return win.isFullScreen() && !fullPlayer;
        case "min":
          win.minimize();
          break;
        case "max":
          win.isMaximized() ? win.unmaximize() : win.maximize();
          break;
        case "close":
          win.close();
          break;
        case "links":
          return Object.fromEntries(
            Object.keys(targets).map((k) => [k, findApp(k)]),
          );
        case "open":
          if (findApp(data)) return shell.openPath(findApp(data));
          return "未找到应用，请先在设置中关联";
        case "link": {
          if (!Object.hasOwn(targets, data)) return;
          const { filePaths } = await dialog.showOpenDialog(win, {
            properties: ["openFile"],
            filters: [{ name: "Windows 应用", extensions: ["exe"] }],
          });
          if (filePaths[0]) {
            let links = {};
            try {
              links = JSON.parse(fs.readFileSync(linksFile(), "utf8"));
            } catch {}
            links[data] = filePaths[0];
            fs.writeFileSync(linksFile(), JSON.stringify(links));
          }
          break;
        }
        case "external":
          if (isWeb(data)) await shell.openExternal(data);
          break;
        case "modelKey":
          return modelVault.command(data);
        case "stopModel":
          modelRuns.get(data)?.control.abort();
          return;
        case "model": {
          const { id, body } = data;
          if (typeof id !== "string" || modelRuns.has(id))
            throw Error("请求参数不正确");
          const { url, key, error } = modelVault.forRequest(data.url);
          if (error) return { error };
          const control = new AbortController();
          modelRuns.set(id, { control, owner: e.sender });
          const signal = AbortSignal.any([
            control.signal,
            AbortSignal.timeout(120000),
          ]);
          let pending = "",
            sent = 0;
          try {
            const response = await net.fetch(url, {
              method: "POST",
              redirect: "error",
              credentials: "omit",
              headers: {
                "Content-Type": "application/json",
                ...(key ? { Authorization: "Bearer " + key } : {}),
              },
              body: JSON.stringify(body),
              signal,
            });
            if (!response.ok) {
              await response.body?.cancel();
              return { status: response.status };
            }
            if (
              !response.headers
                .get("content-type")
                ?.includes("text/event-stream")
            )
              return { json: await response.json() };
            const stream = response.body
              .pipeThrough(new TextDecoderStream())
              .getReader();
            let last = 0;
            while (true) {
              const { done, value } = await stream.read();
              if (done) break;
              pending += value;
              if (Date.now() - last >= 48) {
                e.sender.send("model-data", id, pending, sent);
                sent++;
                pending = "";
                last = Date.now();
              }
            }
            return { tail: pending, sent };
          } catch (err) {
            return {
              sent,
              tail: pending,
              error: signal.aborted
                ? control.signal.aborted
                  ? "已停止生成"
                  : "响应超时，请重试"
                : sent || pending
                  ? "回答传输中断，已保留收到的内容，请重试"
                  : "无法连接或响应格式无效，请检查服务地址和网络",
            };
          } finally {
            modelRuns.delete(id);
          }
        }
      }
    });
    create(updates);
    if (app.isPackaged && !process.env.NEXUS_TEST_DIR) {
      const refresh = () => {
        if (["idle", "current", "error"].includes(updates.state().status))
          void updates.check();
      };
      setTimeout(refresh, 12000).unref();
      setInterval(refresh, 6 * 60 * 60 * 1000).unref();
    }
  });
}
app.on("window-all-closed", () => app.quit());
