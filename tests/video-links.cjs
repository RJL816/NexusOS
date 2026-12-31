const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const {
  parseVideo,
  playerLink,
  originalLink,
  clock,
  readTime,
  validVideo,
} = require("../src/videoLinks.js");

const bv = "BV1o4411M71o";
const course = "https://www.bilibili.com/video/" + bv + "/";
const short = "https://b23.tv/Ab_9-c";
const video = (videoKey, part = 1, position = 0) => ({
  videoKey,
  part,
  position,
});

test("BV、av、ep 和分 P 链接在站内播放器与原站间往返", () => {
  for (const key of [bv, "av170001", "ep4242"])
    assert.deepEqual(parseVideo(" " + key + " "), video(key));
  for (const [text, expected] of [
    [
      "【公开课】" + course + "?p=2&t=10.8&share_source=abc。",
      video(bv, 2, 10),
    ],
    ["//m.bilibili.com/video/av170001?p=3&t=62", video("av170001", 3, 62)],
    ["bilibili.com/bangumi/play/ep4242?p=3&t=60", video("ep4242", 1, 60)],
    [course + "?p=10000&t=604799", video(bv, 10000, 604799)],
  ]) {
    const v = parseVideo(text);
    assert.deepEqual(v, expected, text);
    const player = new URL(playerLink(v));
    assert.equal(player.origin, "https://player.bilibili.com");
    assert.equal(player.searchParams.get("autoplay"), "0");
    assert.equal(player.searchParams.has("share_source"), false);
    assert.deepEqual(parseVideo(player.href), expected);
    assert.deepEqual(parseVideo(originalLink(v)), expected);
    for (const link of [originalLink, playerLink])
      assert.deepEqual(parseVideo(link(v, 23)), { ...expected, position: 23 });
  }
});

test("标记时间格式、边界和草稿校验", () => {
  assert.equal(readTime(" 90:05 "), 5405);
  assert.equal(readTime("1：02：03"), 3723);
  assert.equal(readTime("63"), 63);
  for (const n of [0, 1, 59, 60, 3599, 3600, 604799])
    assert.equal(readTime(clock(n)), n);
  for (const t of ["", "-1", "0:60", "1:60:00", "1::3", "1:2:3:4", "604800"])
    assert.equal(readTime(t), null, t);
  const saved = {
    ...video(bv, 2, 10),
    markers: [{ id: "a", at: 10, body: "例题" }],
    draft: { text: "待补充", at: "00:10" },
  };
  assert.ok(validVideo(saved));
  for (const change of [
    { markers: [null] },
    { part: 0 },
    { duration: -1 },
    { draft: { text: "a".repeat(2001), at: null } },
  ])
    assert.equal(validVideo({ ...saved, ...change }), false);
});

test("清理 b23.tv 分享参数，拒绝格式错误和站外链接", () => {
  for (const s of [
    short,
    "【课程】 " + short + "/?share_source=xyz，转发",
    "http://b23.tv/Ab_9-c#abc",
  ])
    assert.deepEqual(parseVideo(s), { short });
  for (const raw of [
    null,
    undefined,
    123,
    {},
    "",
    "av0",
    "ep-1",
    bv.slice(1),
    bv + "x",
    "b23.tv/",
    "b23.tv/a/b",
    "b23.tv/" + "a".repeat(41),
    "b23.tv.example.org/a",
    "ftp://b23.tv/test",
    "ftp://www.bilibili.com/video/av1",
    "https://user:password@b23.tv/test",
    "https://b23.tv:8080/test",
    "https://bilibili.com.example.org/video/av1",
    "https://example.org/video/" + bv,
    "https://www.bilibili.com@invalid.example/video/av1",
    "https://user@www.bilibili.com/video/av1",
    "https://user:password@www.bilibili.com/video/av1",
    "https://bilibili.com:8080/video/av1",
    "https://player.bilibili.com/player.html?aid=0",
    ...[
      "p=0",
      "p=-1",
      "p=1.5",
      "p=10001",
      "p=abc",
      "p=1e2",
      "p=0x10",
      "t=-1",
      "t=1e2",
      "t=0x10",
      "t=604800",
      "t=NaN",
    ].map((query) => course + "?" + query),
  ])
    assert.equal(parseVideo(raw), null, String(raw));
});

// Load the actual desktop IPC handler without starting Electron or opening sockets.
function mockDesktop(get) {
  const noop = () => {};
  const sender = { mainFrame: {}, on: noop, setWindowOpenHandler: noop };
  const session = {
    setPermissionRequestHandler: noop,
    setPermissionCheckHandler: noop,
    webRequest: { onBeforeRequest: noop },
  };
  let handler;
  const electron = {
    app: {
      on: noop,
      getPath: noop,
      getVersion: () => require("../package.json").version,
      requestSingleInstanceLock: () => true,
      whenReady: () => ({ then: (ready) => ready() }),
    },
    protocol: { registerSchemesAsPrivileged: noop, handle: noop },
    screen: {
      getPrimaryDisplay: () => ({ workAreaSize: { width: 1024, height: 768 } }),
    },
    session: { defaultSession: session, fromPartition: () => session },
    ipcMain: {
      handle(name, fn) {
        if (name === "desktop") handler = fn;
      },
    },
    BrowserWindow: class {
      webContents = sender;
      once() {}
      loadURL() {}
    },
  };
  const modules = {
    electron,
    "node:https": { get },
    "node:path": require("node:path"),
    "node:url": require("node:url"),
    "node:fs": {},
    "./vault.cjs": { createVault: noop },
    "./kernel.cjs": { createKernel: noop },
    "./updates.cjs": require("../updates.cjs"),
    "./closeGuard.cjs": { guardWorkspace: noop },
  };
  runInNewContext(readFileSync(require.resolve("../main.cjs"), "utf8"), {
    require: (id) => modules[id],
    process: { env: {} },
    __dirname,
    URL,
    AbortSignal,
  });
  return (url) =>
    handler({ sender, senderFrame: sender.mainFrame }, "bili:expand", url);
}

test("桌面端只读取短链首个响应的跳转头，关闭响应且不跟随跳转", async () => {
  let calls = 0,
    closed = 0,
    response;
  const expand = mockDesktop((url, options, callback) => {
    calls++;
    assert.equal(url, short);
    assert.equal(options.headers?.cookie, undefined);
    callback({
      ...response,
      destroy() {
        closed++;
      },
    });
    return { on() {} };
  });
  for (const bad of [
    course,
    "https://b23.tv.example.org/a",
    "https://user:password@b23.tv/test",
    "https://b23.tv:8080/test",
    short + "?extra=1",
  ])
    assert.equal(await expand(bad), "");
  assert.equal(calls, 0);
  for (const [statusCode, location, expected] of [
    [302, course + "?p=2&t=10", course + "?p=2&t=10"],
    [301, "//m.bilibili.com/video/av1", "https://m.bilibili.com/video/av1"],
    [200, course, ""],
    [302, undefined, ""],
    [302, short, ""],
    [302, "http://www.bilibili.com/video/av1", ""],
    [302, "https://user:password@www.bilibili.com/video/av1", ""],
    [302, "https://www.bilibili.com:8080/video/av1", ""],
    [302, "https://bilibili.com.example.org/video/av1", ""],
  ]) {
    response = { statusCode, headers: { location } };
    const before = calls;
    assert.equal(await expand(short), expected, location);
    assert.equal(calls, before + 1);
    assert.equal(closed, calls);
  }
});
