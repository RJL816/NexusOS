import { S, config, list, item, trashed, toast, uid, ask } from "./model";
import { parseVideo, validVideo } from "./videoLinks";

export const kindText = {
  parts: "分 P",
  season: "合集",
  series: "系列",
  single: "单集",
  batch: "自选",
  range: "分 P",
};
export const videoId = (e) => e.videoKey + "-" + e.part;
export const inDirectory = (set, e) =>
  set?.entries.findIndex((f) => videoId(e) === videoId(f)) ?? -1;
export function parseCourse(raw) {
  const video = parseVideo(raw);
  if (video) return video;
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(
      raw.slice(0, 4096).match(/https?:\/\/[^\s，。；【】<>《》]+/i)?.[0] ||
        raw.trim(),
    );
    if (
      url.username ||
      url.password ||
      url.port ||
      !/^https?:$/.test(url.protocol)
    )
      return null;
    if (
      ["www.bilibili.com", "bilibili.com", "m.bilibili.com"].includes(
        url.hostname,
      )
    ) {
      // The "Play all" URL is distinct from the creator's space listings.
      const q = url.searchParams,
        match = url.pathname.match(
          /^\/(?:list|medialist\/play)\/([1-9]\d{0,15})\/?$/,
        );
      const listId = q.get("sid") || q.get("business_id");
      if (
        !match ||
        !/^[1-9]\d{0,15}$/.test(listId) ||
        (!q.has("sid") &&
          !["space_series", "space_collection"].includes(q.get("business")))
      )
        return null;
      const kind =
        q.get("business") === "space_collection" || q.get("type") === "season"
          ? "season"
          : "series";
      const startVideo = q.get("bvid");
      return {
        kind,
        mid: match[1],
        listId,
        ...(/^BV[A-Za-z0-9]{10}$/.test(startVideo) ? { startVideo } : {}),
      };
    }
    if (url.hostname !== "space.bilibili.com") return null;
    const m = url.pathname.match(
      /^\/([1-9]\d{0,15})\/(?:lists\/([1-9]\d{0,15})|channel\/(collectiondetail|seriesdetail))\/?$/,
    );
    if (!m) return null;
    const kind = m[3]
      ? m[3] === "collectiondetail"
        ? "season"
        : "series"
      : url.searchParams.get("type") || "season";
    const listId = m[2] || url.searchParams.get("sid");
    if (!["series", "season"].includes(kind) || !/^[1-9]\d{0,15}$/.test(listId))
      return null;
    return { kind, mid: m[1], listId };
  } catch {
    return null;
  }
}

export function readBatch(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length || lines.length > 1000)
    throw Error("请每行粘贴一条视频长链接或 BV 号，最多 1000 条。");
  const entries = lines.map((line, n) => {
    const v = parseVideo(line);
    if (!v?.videoKey)
      throw Error(
        "第 " + (n + 1) + " 行无法识别，请使用完整视频地址或 BV 号。",
      );
    const custom =
      line.match(/^【([^】]+)】/)?.[1] ||
      line.match(/^(.+?)\s+https?:\/\//)?.[1];
    return {
      ...v,
      title:
        custom?.slice(0, 160) ||
        v.videoKey + (v.part > 1 ? " · P" + v.part : ""),
    };
  });
  return { title: "自选视频", entries, kind: "batch" };
}

export function rangeList(v, total) {
  const length = Number(total);
  if (
    !v?.videoKey ||
    v.videoKey.startsWith("ep") ||
    !Number.isInteger(length) ||
    length < v.part ||
    length < 2 ||
    length > 1000
  )
    throw Error("请填写包含当前分 P 的总集数，范围 2 至 1000。");
  return {
    kind: "range",
    title: v.videoKey,
    entries: Array.from({ length }, (_, j) => ({
      videoKey: v.videoKey,
      title: "第 " + (j + 1) + " 讲",
      part: j + 1,
    })),
  };
}

export async function resolveCourse(raw) {
  let info = parseCourse(raw);
  if (!info) throw Error("请粘贴视频、合集、系列链接，或填写 BV 号。");
  if (info.short) {
    const full = await window.desktop?.("bili:expand", info.short);
    info = parseCourse(full);
    if (!info || info.short)
      throw Error("短链接解析失败，请从原网页复制完整地址。");
  }
  return info;
}

export async function getDirectory(info) {
  if (info?.videoKey?.startsWith("ep"))
    throw Error("番剧请按单集打开，也可以批量粘贴多条链接。");
  let result;
  try {
    result = await window.desktop?.("bili:catalog", info);
  } catch {}
  if (!result?.entries?.length)
    throw Error(
      result?.error || "暂时读不到公开目录，可改用批量粘贴或指定分 P 总数。",
    );
  return result;
}

const validEntry = (e) =>
  !!e &&
  typeof e.title === "string" &&
  e.title.length <= 512 &&
  (!e.section || typeof e.section === "string") &&
  validVideo({ ...e, position: e.position ?? 0, markers: [] });
export function validDirectories(sets) {
  return (
    Array.isArray(sets) &&
    sets.every(
      (d) =>
        d &&
        typeof d.id === "string" &&
        typeof d.parent === "string" &&
        typeof d.title === "string" &&
        Object.hasOwn(kindText, d.kind) &&
        Array.isArray(d.entries) &&
        d.entries.length >= 1 &&
        d.entries.length <= 1000 &&
        d.entries.every(validEntry),
    )
  );
}
export function directories() {
  return (S.cfg.lessonSets || []).filter(
    (d) => !d.parent || (item(d.parent) && !trashed(item(d.parent))),
  );
}
export function directoryFor(video) {
  const matches = directories().filter(
    (d) => d.parent === video.parent && inDirectory(d, video) >= 0,
  );
  return matches.find((d) => d.id === video.directory) || matches[0];
}

export function saveDirectory(data, parent, name, source, previous) {
  if (parent && (!item(parent) || trashed(item(parent))))
    throw Error("课程文件夹已移除。");
  const seen = new Set(),
    entries = [];
  for (const e of data.entries) {
    const id = videoId(e);
    if (seen.has(id)) continue;
    seen.add(id);
    const entry = {
      title: e.title?.slice(0, 280) || e.videoKey,
      videoKey: e.videoKey,
      part: e.part,
      section: e.section?.slice(0, 100),
    };
    if (Number.isInteger(e.duration) && e.duration > 0 && e.duration < 604800)
      entry.duration = e.duration;
    if (Number.isInteger(e.position) && e.position > 0 && e.position < 604800)
      entry.position = e.position;
    entries.push(entry);
  }
  const sets = S.cfg.lessonSets || [];
  const existing =
    previous ||
    sets.find(
      (d) =>
        d.parent === parent &&
        d.kind === data.kind &&
        d.entries.length === entries.length &&
        d.entries.every((e, j) => videoId(e) === videoId(entries[j])),
    );
  const dir = {
    id: existing?.id || uid(),
    kind: data.kind,
    parent,
    source,
    title: (name || existing?.title || data.title || "视频课程").slice(0, 160),
    entries,
  };
  if (!validDirectories([dir]))
    throw Error("课程目录格式不完整，请用完整视频地址重试。");
  config({ lessonSets: [dir, ...sets.filter((d) => d.id !== dir.id)] });
  return dir;
}
export async function forgetDirectory(dir) {
  if (
    await ask(
      "移除这份视频目录？",
      null,
      "已打开的单集、笔记、复习卡和代码都会保留。",
    )
  ) {
    config({
      lessonSets: (S.cfg.lessonSets || []).filter((d) => d.id !== dir.id),
    });
    toast("目录已移除，学习记录已保留");
  }
}

export function localLessons(parent) {
  const all = list("lecture").filter((v) => v.parent === parent);
  return new Map(all.reverse().map((v) => [videoId(v), v]));
}
export async function login() {
  if (!window.desktop) return toast("请在桌面版登录 B 站");
  try {
    const r = await window.desktop("bili:login");
    if (r?.failed)
      return toast("未能打开登录页或保存状态，请在内置浏览器打开 B 站。");
    toast(
      r?.returned
        ? "已从 B 站返回，登录状态由网站管理"
        : "登录窗口已关闭，可在原站视图确认账号",
    );
    return true;
  } catch {
    toast("无法打开登录窗口，请稍后重试");
  }
}
