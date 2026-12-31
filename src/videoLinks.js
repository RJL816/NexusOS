const code = /^(BV[A-Za-z0-9]{10}|av[1-9]\d{0,15}|ep[1-9]\d{0,15})$/;
const host = /^(?:(?:www|m|player)\.)?bilibili\.com$/i;
const seconds = (s) => Number.isSafeInteger(s) && s >= 0 && s < 604800;
const exercise = (ref) =>
  ref == null ||
  [ref.bookId, ref.cellId].every(
    (id) => typeof id === "string" && id.length > 0 && id.length <= 512,
  );
export const validVideo = (i) =>
  typeof i.videoKey === "string" &&
  code.test(i.videoKey) &&
  Number.isInteger(i.part) &&
  i.part > 0 &&
  i.part <= 10000 &&
  seconds(i.position) &&
  (i.duration === undefined || seconds(i.duration)) &&
  (i.returnAt == null || seconds(i.returnAt)) &&
  (i.draft == null ||
    (typeof i.draft?.text === "string" &&
      i.draft.text.length <= 2000 &&
      exercise(i.draft.exercise) &&
      (i.draft.at === null ||
        (typeof i.draft.at === "string" && i.draft.at.length <= 10)))) &&
  Array.isArray(i.markers) &&
  i.markers.every(
    (m) =>
      typeof m?.id === "string" &&
      seconds(m.at) &&
      typeof m.body === "string" &&
      exercise(m.exercise),
  );
export function readTime(value) {
  const a = String(value).trim().split(/[:：]/);
  if (
    !a.length ||
    a.length > 3 ||
    !a.every((p, j) => /^\d+$/.test(p) && (!j || Number(p) < 60))
  )
    return null;
  const n = a.reduce((v, s) => v * 60 + Number(s), 0);
  return seconds(n) ? n : null;
}
export function clock(value = 0) {
  const n = Math.floor(value),
    h = Math.floor(n / 3600);
  return (
    (h ? h + ":" : "") +
    [Math.floor(n / 60) % 60, n % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":")
  );
}
export function parseVideo(raw) {
  if (typeof raw !== "string") return null;
  const value = raw.trim().slice(0, 4096);
  let key = value,
    part = 1,
    position = 0;
  if (!code.test(value)) {
    const input =
      value.match(/(?:[a-z][a-z\d+.-]*:)?\/\/[^\s，。；【】<>《》]+/i)?.[0] ||
      value;
    let url;
    try {
      url = new URL(
        /^[a-z][a-z\d+.-]*:/i.test(input)
          ? input
          : "https://" + input.replace(/^\/\//, ""),
      );
    } catch {
      return null;
    }
    if (
      url.username ||
      url.password ||
      url.port ||
      !["https:", "http:"].includes(url.protocol)
    )
      return null;
    if (url.hostname === "b23.tv" && /^\/[\w-]{1,40}\/?$/.test(url.pathname))
      return { short: "https://b23.tv" + url.pathname.replace(/\/$/, "") };
    if (!host.test(url.hostname)) return null;
    const q = url.searchParams;
    key = url.pathname.match(/^\/(?:video|bangumi\/play)\/([^/]+)\/?$/)?.[1];
    if (
      url.hostname === "player.bilibili.com" &&
      url.pathname === "/player.html"
    )
      key =
        q.get("bvid") ||
        (q.get("episodeId") ? "ep" + q.get("episodeId") : "av" + q.get("aid"));
    if (
      !/^\d+$/.test(q.get("p") ?? "1") ||
      !/^\d+(?:\.\d+)?$/.test(q.get("t") ?? "0")
    )
      return null;
    part = Number(q.get("p") || 1);
    position = Math.floor(Number(q.get("t") || 0));
  }
  if (
    !code.test(key) ||
    !Number.isInteger(part) ||
    part < 1 ||
    part > 10000 ||
    !seconds(position)
  )
    return null;
  return { videoKey: key, part: key.startsWith("ep") ? 1 : part, position };
}
export function playerLink(video, at = video.position) {
  const { videoKey: key, part } = video;
  if (!code.test(key) || !seconds(at)) throw Error("无效的课程地址");
  const q = new URLSearchParams({ autoplay: "0", danmaku: "0", t: String(at) });
  if (key.startsWith("ep")) q.set("episodeId", key.slice(2));
  else {
    if (key.startsWith("av")) q.set("aid", key.slice(2));
    else q.set("bvid", key);
    q.set("p", String(part));
  }
  return "https://player.bilibili.com/player.html?" + q;
}
export function originalLink(v, at = v.position) {
  return (
    "https://www.bilibili.com/" +
    (v.videoKey.startsWith("ep") ? "bangumi/play/" : "video/") +
    v.videoKey +
    "/?p=" +
    v.part +
    "&t=" +
    Math.floor(at)
  );
}
