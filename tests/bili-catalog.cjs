const test = require("node:test");
const assert = require("node:assert/strict");
const { catalog } = require("../biliCatalog.cjs");
const key = "BV1o4411M71o",
  second = "BV1hS4y1S7wL";
const keyByNumber = (i) => "BV" + String(i).padStart(10, "0");
const page = (page, part = "第" + page + "讲", duration = 120) => ({
  page,
  part,
  duration,
});
const data = {
  aid: 991,
  bvid: key,
  title: "课程 A",
  videos: 3,
  pages: [page(1), page(2), page(3)],
};
const ok = (data) => Response.json({ code: 0, data });
const input = { videoKey: key, part: 2 };

test("按目录返回全套分 P，av 与链接规范化，保持分享的分 P", async () => {
  for (const source of [
    input,
    { url: "https://m.bilibili.com/video/" + key + "?p=2&extra=query" },
    { videoKey: "av991", part: 2 },
  ]) {
    let args;
    const result = await catalog(source, async (...req) => {
      args = req;
      return ok(data);
    });
    const [url, options] = args;
    assert.equal(
      url,
      "https://api.bilibili.com/x/web-interface/view?" +
        (source.videoKey === "av991" ? "aid=991" : "bvid=" + key),
    );
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.deepEqual(options.headers, { Accept: "application/json" });
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(result, {
      title: "课程 A",
      kind: "parts",
      currentIndex: 1,
      entries: [1, 2, 3].map((part) => ({
        videoKey: key,
        part,
        title: "第" + part + "讲",
        duration: 120,
      })),
    });
  }
  assert.match(
    (await catalog({ ...input, part: 5 }, async () => ok(data))).error,
    /分 P/,
  );
  const single = await catalog(key, async () =>
    ok({ ...data, pages: [page(1, "Untitled")], videos: 1 }),
  );
  assert.equal(single.kind, "single");
  assert.equal(single.entries[0].title, "课程 A");
});
test("合集保留分组、去重、展开子分 P，忽略无关合集", async () => {
  const ugc_season = {
    title: "合集 A",
    sections: [
      {
        title: "课前",
        episodes: [
          {
            bvid: second,
            title: "预热",
            page: page(1),
            arc: { duration: 120 },
          },
        ],
      },
      {
        title: "基础",
        episodes: [
          { bvid: key, title: "课程 A", page: page(2) },
          { bvid: key, title: "重复项", page: page(1) },
          { bvid: "BVbad", title: "损坏记录" },
        ],
      },
    ],
  };
  const res = await catalog(input, async () => ok({ ...data, ugc_season }));
  assert.equal(res.kind, "season");
  assert.equal(res.title, "合集 A");
  assert.equal(res.entries.length, 4);
  assert.equal(res.currentIndex, 2);
  assert.equal(res.entries[0].title, "预热");
  assert.equal(res.entries[0].section, "课前");
  assert.equal(res.entries[3].section, "基础 · 课程 A");
  assert.ok(res.warning);
  ugc_season.sections.pop();
  assert.equal(
    (await catalog(input, async () => ok({ ...data, ugc_season }))).kind,
    "parts",
  );
});
test("空间链接兼容新旧格式，跨页顺序保留，遇到空页停止，不追加身份信息", async () => {
  for (const type of ["series", "season"]) {
    const series = type === "series";
    for (const source of [
      { mid: 123, listId: "456", kind: type },
      "https://www.bilibili.com/list/123?sid=456&bvid=" +
        keyByNumber(2) +
        "&type=" +
        type,
      "https://space.bilibili.com/123/lists/456?type=" + type,
      {
        url:
          "https://space.bilibili.com/123/channel/" +
          (series ? "series" : "collection") +
          "detail?sid=456",
      },
    ]) {
      const seen = [];
      const result = await catalog(source, async (raw) => {
        const u = new URL(raw);
        const n = Number(u.searchParams.get(series ? "pn" : "page_num"));
        seen.push([u.origin, u.pathname, n]);
        if (u.pathname === "/x/series/series")
          return ok({ meta: { name: "系列 A" } });
        const archives = Array.from({ length: n === 1 ? 2 : 1 }, (_, i) => ({
          bvid: keyByNumber((n - 1) * 2 + i + 1),
          title: "标题",
          duration: 10,
        }));
        return ok({
          archives,
          page: { total: 3, size: 2, page_size: 2 },
          ...(!series ? { meta: { name: "合集 B" } } : {}),
        });
      });
      assert.equal(result.kind, type);
      if (typeof source === "string" && source.includes("/list/"))
        assert.equal(result.currentIndex, 1);
      assert.equal(result.title, series ? "系列 A" : "合集 B");
      assert.deepEqual(
        result.entries.map((e) => e.videoKey),
        [1, 2, 3].map(keyByNumber),
      );
      assert.equal(result.warning, undefined);
      assert.deepEqual(
        seen.map((e) => e[2]),
        series ? [1, 2, 0] : [1, 2],
      );
      assert.ok(seen.every((e) => e[0] === "https://api.bilibili.com"));
      assert.equal(
        seen[0][1],
        series
          ? "/x/series/archives"
          : "/x/polymer/web-space/seasons_archives_list",
      );
    }
  }
  const s = { mid: 123, listId: 456, kind: "season" };
  for (const next of [
    () => ok({ archives: [], page: { total: 4 } }),
    () => Response.json({ code: -352 }),
  ]) {
    let calls = 0;
    const response = await catalog(s, async () =>
      ++calls > 1
        ? next()
        : ok({
            archives: [{ bvid: key, title: "列表第 1 集" }],
            page: { size: 1, total: 4 },
          }),
    );
    assert.equal(calls, 2);
    assert.ok(response.warning);
    assert.equal(response.entries.length, 1);
  }
});
test("拒绝错误来源和参数，避免把外部 URL 交给网络层", async () => {
  let calls = 0;
  for (const raw of [
    null,
    [],
    {},
    42,
    "",
    "https://bilibili.com.example.com/video/" + key,
    "https://space.bilibili.com@invalid.example/3/lists/4",
    "https://space.bilibili.com:3301/3/lists/4",
    "https://who:password@space.bilibili.com/3/lists/4",
    "ftp://www.bilibili.com/video/" + key,
    "https://space.bilibili.com/000/series/24",
    "https://space.bilibili.com/1/lists/2?type=foo",
    { kind: "season", listId: 1, mid: "1&x=2" },
    { kind: "series", listId: "0x13", mid: 3 },
    { videoKey: key, part: 10001 },
    { videoKey: key, part: "2" },
    { videoKey: key, part: 1.5 },
    { videoKey: key + "&x=123" },
    { videoKey: "av-1" },
    { videoKey: "ep234" },
  ])
    assert.match(
      (
        await catalog(raw, async () => {
          calls++;
        })
      ).error,
      /有效/,
    );
  assert.equal(calls, 0);
});
test("处理不可用、超时、超限及异常响应，不把网络或服务端原始内容传给界面", async () => {
  for (const [fn, re] of [
    [() => Response.json({ code: -352, message: "private" }), /暂未开放/],
    [() => new Response(null, { status: 429 }), /暂未开放/],
    [() => new Response("private"), /有效的公开目录/],
    [() => ok({ ...data, bvid: second }), /没有读到/],
    [
      () => {
        throw new Error("private");
      },
      /网络/,
    ],
    [
      () => {
        throw new DOMException("private", "TimeoutError");
      },
      /超时/,
    ],
    [
      () =>
        new Response("private", { headers: { "Content-Length": "8000000" } }),
      /太大/,
    ],
    [() => new Response(new Uint8Array(4 * 1024 * 1024 + 1)), /太大/],
  ]) {
    const res = await catalog(input, fn);
    assert.match(res.error, re);
    assert.doesNotMatch(res.error, /private/);
    assert.equal(res.entries, undefined);
  }
  const many = await catalog(input, () =>
    ok({ ...data, pages: Array.from({ length: 1001 }, (_, i) => page(i + 1)) }),
  );
  assert.equal(many.entries.length, 1000);
  assert.match(many.warning, /1000/);
});
if (process.argv.includes("--online")) {
  test("匿名读取公开 Python 课分 P、GitHub 合集、UP 主系列", async () => {
    const [parts, season, series] = [
      await catalog(input),
      await catalog(second),
      await catalog(
        "https://space.bilibili.com/39665558/lists/534501?type=series",
      ),
    ];
    for (const [result, kind] of [
      [parts, "parts"],
      [season, "season"],
      [series, "series"],
    ]) {
      assert.equal(result.kind, kind, result.error);
      assert.ok(result.entries.length > 1);
      console.log(
        result.title,
        result.entries.length,
        result.entries[result.currentIndex],
      );
    }
    assert.equal(parts.currentIndex, 1);
    assert.match(parts.title, /Python/);
    assert.match(parts.entries[1].title, /计算机组成/);
    assert.equal(parts.entries[1].duration, 506);
    assert.ok(parts.entries.length >= 370);
    assert.ok(new Set(season.entries.map((e) => e.videoKey)).size > 1);
  });
}
