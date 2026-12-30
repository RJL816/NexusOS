// Main-process metadata lookup. Only IDs go on the wire. No renderer URLs,
// browsing session, authentication headers, player data or redirect targets.
const BV = /^BV[A-Za-z0-9]{10}$/;
const AV = /^av[1-9]\d{0,15}$/;
const MAX_ENTRIES = 1000;
const MAX_BYTES = 4 * 1024 * 1024;
const PAGE_SIZE = 50;
const MAX_PAGES = MAX_ENTRIES / PAGE_SIZE;
const invalid = "请提供有效的 B 站视频、合集或系列链接。";
const limited =
  "B 站暂未开放此目录。请粘贴课内某一集的完整视频链接，或稍后再试。";
const partial = "部分课程条目暂时不可用，已列出可以读取的内容。";
const tooLarge = "目录太大，请分批添加视频。";
const cap = "已显示前 " + MAX_ENTRIES + " 节，其余课程请分批添加。";
const empty = "没有读到公开课程。请检查链接，或从原网页打开视频。";
class LookupError extends Error {}
function reject(message = invalid) {
  throw new LookupError(message);
}
const numeric = (v) =>
  (typeof v === "string" || Number.isSafeInteger(v)) &&
  /^[1-9]\d{0,15}$/.test(v);
const keyOK = (key) =>
  typeof key === "string" && (BV.test(key) || AV.test(key));
const partOK = (n) => Number.isInteger(n) && n >= 1 && n <= 10000;
function label(value, fallback = "") {
  if (typeof value !== "string") return fallback;
  return (
    value
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180) || fallback
  );
}

function fromURL(raw) {
  if (typeof raw !== "string" || raw.length > 4096) reject();
  if (keyOK(raw)) return { videoKey: raw };
  let u;
  try {
    u = new URL(raw);
  } catch {
    reject();
  }
  if (u.username || u.password || u.port || !/^https?:$/.test(u.protocol))
    reject();
  const q = u.searchParams;
  if (u.hostname === "space.bilibili.com") {
    const list = u.pathname.match(/^\/(\d+)\/lists\/(\d+)\/?$/);
    if (list)
      return { mid: list[1], listId: list[2], kind: q.get("type") ?? "season" };
    const old = u.pathname.match(
      /^\/(\d+)\/channel\/(collection|series)detail\/?$/,
    );
    if (old)
      return {
        mid: old[1],
        listId: q.get("sid"),
        kind: old[2] === "series" ? "series" : "season",
      };
  }
  if (
    ["bilibili.com", "www.bilibili.com", "m.bilibili.com"].includes(u.hostname)
  ) {
    const list = u.pathname.match(/^\/(?:list|medialist\/play)\/(\d+)\/?$/);
    if (
      list &&
      (q.has("sid") ||
        ["space_series", "space_collection"].includes(q.get("business")))
    )
      return {
        kind:
          q.get("business") === "space_collection" || q.get("type") === "season"
            ? "season"
            : "series",
        mid: list[1],
        listId: q.get("sid") || q.get("business_id"),
        startVideo: q.get("bvid"),
      };
    const videoKey = u.pathname.match(/^\/video\/([^/]+)\/?$/)?.[1];
    const p = q.get("p") ?? "1";
    if (keyOK(videoKey) && /^\d+$/.test(p))
      return { videoKey, part: Number(p) };
  }
  reject();
}

function source(input) {
  const data =
    typeof input === "string"
      ? fromURL(input)
      : input?.url !== undefined
        ? fromURL(input.url)
        : input;
  if (!data || typeof data !== "object" || Array.isArray(data)) reject();
  if (data.videoKey !== undefined) {
    const { videoKey, part = 1 } = data;
    if (!keyOK(videoKey) || !partOK(part)) reject();
    return { videoKey, part };
  }
  const { kind, mid, listId } = data;
  if (!["season", "series"].includes(kind) || !numeric(mid) || !numeric(listId))
    reject();
  return {
    kind,
    mid: String(mid),
    listId: String(listId),
    startVideo: keyOK(data.startVideo) ? data.startVideo : null,
  };
}

// Enforce the size limit on the decompressed stream even when Content-Length
// is absent. Time and byte budgets apply across all pages of one lookup.
function reader(fetcher) {
  const signal = AbortSignal.timeout(15000);
  let budget = MAX_BYTES;
  return async (path, params) => {
    const url = new URL("https://api.bilibili.com" + path);
    url.search = new URLSearchParams(params).toString();
    const res = await fetcher(url.href, {
      signal,
      redirect: "error",
      credentials: "omit",
      headers: { Accept: "application/json" },
    });
    if (!res.ok || Number(res.headers.get("content-length")) > budget) {
      await res.body?.cancel();
      reject(
        res.ok
          ? tooLarge
          : [401, 403, 412, 429].includes(res.status)
            ? limited
            : empty,
      );
    }
    if (!res.body) reject(empty);
    const chunks = [];
    for await (const chunk of res.body) {
      budget -= chunk.byteLength;
      if (budget < 0) reject(tooLarge);
      chunks.push(chunk);
    }
    let value;
    try {
      value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      reject("B 站未返回有效的公开目录，请稍后再试。");
    }
    if (value?.code !== 0 || !value.data || typeof value.data !== "object")
      reject(
        [-352, -412, -403, -101, -799].includes(value?.code) ? limited : empty,
      );
    return value.data;
  };
}

function directory(title, kind) {
  const entries = [],
    seen = new Set();
  let warning = "";
  return {
    entries,
    warn(message = partial) {
      warning = message;
    },
    add(videoKey, part, title, duration, section) {
      if (!keyOK(videoKey) || !partOK(part)) {
        warning ||= partial;
        return;
      }
      const id = videoKey + ":" + part;
      if (seen.has(id)) return;
      if (entries.length === MAX_ENTRIES) {
        warning = cap;
        return;
      }
      seen.add(id);
      entries.push({
        videoKey,
        part,
        title: label(title, videoKey + " · P" + part),
        duration:
          Number.isFinite(duration) && duration > 0 && duration < 604800
            ? Math.floor(duration)
            : 0,
        ...(section ? { section: label(section) } : {}),
      });
    },
    finish(currentIndex = 0) {
      if (!entries.length) reject(empty);
      return {
        title,
        kind,
        entries,
        currentIndex,
        ...(warning ? { warning } : {}),
      };
    },
  };
}

function videoID(item) {
  return keyOK(item?.bvid)
    ? item.bvid
    : numeric(item?.aid)
      ? "av" + item.aid
      : null;
}

function addPages(dir, key, pages, title, section) {
  for (const [index, page] of pages.entries()) {
    if (dir.entries.length === MAX_ENTRIES) {
      dir.warn(cap);
      break;
    }
    if (!page || typeof page !== "object") {
      dir.warn();
      continue;
    }
    const part = page.page ?? index + 1;
    dir.add(
      key,
      part,
      label(page.part, title + " · P" + part),
      page.duration,
      section,
    );
  }
}

async function videoCatalog(read, { videoKey, part }) {
  const isBV = BV.test(videoKey);
  const data = await read(
    "/x/web-interface/view",
    isBV ? { bvid: videoKey } : { aid: videoKey.slice(2) },
  );
  const key = videoID(data);
  if (
    !key ||
    (isBV ? key !== videoKey : String(data.aid) !== videoKey.slice(2))
  )
    reject(empty);
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const title = label(data.title, key);
  const season = data.ugc_season;
  const findPart = (e) => e.videoKey === key && e.part === part;
  if (Array.isArray(season?.sections)) {
    const dir = directory(label(season.title, title), "season");
    const expanded = new Set();
    let episodes = 0;
    seasonEpisodes: for (const section of season.sections) {
      if (!Array.isArray(section?.episodes)) {
        dir.warn();
        continue;
      }
      const chapter = label(section.title);
      for (const ep of section.episodes) {
        if (dir.entries.length === MAX_ENTRIES) {
          dir.warn(cap);
          break seasonEpisodes;
        }
        const id = videoID(ep);
        if (!id) {
          dir.warn();
          continue;
        }
        episodes++;
        if (expanded.has(id)) continue;
        const name = label(ep.title, label(ep.arc?.title, id));
        const sub =
          id === key && pages.length
            ? pages
            : Array.isArray(ep.pages)
              ? ep.pages
              : [];
        if (sub.length > 1) {
          expanded.add(id);
          addPages(dir, id, sub, name, chapter ? chapter + " · " + name : name);
        } else {
          const p = sub[0] ?? ep.page;
          dir.add(
            id,
            p?.page ?? 1,
            name,
            p?.duration ?? ep.arc?.duration,
            chapter,
          );
        }
      }
    }
    if (season.ep_count > episodes && dir.entries.length < MAX_ENTRIES)
      dir.warn();
    const current = dir.entries.findIndex(findPart);
    // Some videos advertise another season that does not contain this video.
    if (current >= 0 && dir.entries.length > 1) return dir.finish(current);
  }
  const dir = directory(title, pages.length > 1 ? "parts" : "single");
  if (pages.length > 1) addPages(dir, key, pages, title);
  else
    dir.add(
      key,
      pages[0]?.page ?? 1,
      title,
      pages[0]?.duration ?? data.duration,
    );
  if (data.videos > pages.length && data.videos > 1) dir.warn();
  const current = dir.entries.findIndex(findPart);
  if (current < 0) reject("公开目录里没有这个分 P，请检查分 P 编号。");
  return dir.finish(current);
}

async function listCatalog(read, { mid, listId, kind, startVideo }) {
  const series = kind === "series";
  let name = "";
  const dir = directory((series ? "系列 " : "合集 ") + listId, kind);
  for (let n = 1; n <= MAX_PAGES; n++) {
    let data;
    try {
      data = series
        ? await read("/x/series/archives", {
            mid,
            series_id: listId,
            pn: n,
            ps: PAGE_SIZE,
          })
        : await read("/x/polymer/web-space/seasons_archives_list", {
            mid,
            season_id: listId,
            page_num: n,
            page_size: PAGE_SIZE,
          });
    } catch (error) {
      if (!dir.entries.length) throw error;
      dir.warn();
      break;
    }
    if (!Array.isArray(data.archives) || !data.archives.length) {
      if (n > 1 && data.page?.total > dir.entries.length) dir.warn();
      break;
    }
    name ||= label(data.meta?.name);
    const before = dir.entries.length;
    for (const row of data.archives) {
      dir.add(videoID(row), 1, row?.title, row?.duration);
    }
    const total = data.page?.total ?? data.meta?.total;
    const size = data.page?.page_size ?? data.page?.size ?? PAGE_SIZE;
    if (
      Number.isInteger(total) && total > 0
        ? n * size >= total
        : data.archives.length < size
    )
      break;
    if (before === dir.entries.length) {
      dir.warn();
      break;
    }
    if (n === MAX_PAGES || dir.entries.length >= MAX_ENTRIES) {
      dir.warn(dir.entries.length >= MAX_ENTRIES ? cap : partial);
      break;
    }
  }
  const result = dir.finish(
    Math.max(
      0,
      dir.entries.findIndex((e) => e.videoKey === startVideo),
    ),
  );
  if (series && !name) {
    // Series pages may omit the name. A missing label should not prevent import.
    try {
      const meta = (await read("/x/series/series", { series_id: listId })).meta;
      name = label(meta?.name);
    } catch {}
  }
  if (name) result.title = name;
  return result;
}

async function catalog(input, fetcher = globalThis.fetch) {
  try {
    const query = source(input);
    const read = reader(fetcher);
    return await (query.videoKey
      ? videoCatalog(read, query)
      : listCatalog(read, query));
  } catch (e) {
    return {
      error:
        e instanceof LookupError
          ? e.message
          : ["AbortError", "TimeoutError"].includes(e?.name)
            ? "读取课程目录超时，请检查网络后重试。"
            : "暂时无法读取 B 站目录，请检查网络或稍后重试。",
    };
  }
}

module.exports = { catalog };
