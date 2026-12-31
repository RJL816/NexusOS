import React, { useMemo, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Compass,
  CircleUserRound,
  ArrowRight,
  Link2,
  Clapperboard,
  Play,
  ListVideo,
  Trash2,
  RefreshCw,
  Search,
  CheckCircle2,
  Circle,
  ChevronRight,
  LibraryBig,
  LoaderCircle,
  X,
} from "lucide-react";
import { Icon } from "./ui";
import {
  S,
  add,
  ask,
  config,
  list,
  item,
  patch,
  show,
  toast,
  trashed,
} from "./model";
import { clock } from "./videoLinks";
import { visitVideo, studyHistory } from "./learning";
import { lastClass, classLabel } from "./courseMemory";
import {
  login,
  parseCourse,
  readBatch,
  rangeList,
  resolveCourse,
  getDirectory,
  saveDirectory,
  forgetDirectory,
  directories,
  localLessons,
  kindText,
  videoId,
  inDirectory,
} from "./videoDirectory";
import "./courseShelf.css";
import { stepButtons } from "./studyNavigation";

export function LoginButton({ onReturn }) {
  const [busy, wait] = useState(false);
  return (
    <button
      type="button"
      className="lecLogin"
      title="登录 B 站"
      disabled={busy}
      onClick={async () => {
        wait(true);
        try {
          if (await login()) onReturn?.();
        } finally {
          wait(false);
        }
      }}
    >
      <CircleUserRound />
      <span>{busy ? "登录中…" : "登录 B 站"}</span>
    </button>
  );
}

function collect(parent, query) {
  const ids = studyHistory(),
    groups = directories().filter((d) => !parent || d.parent === parent);
  const rows = list("lecture").filter((v) => !parent || v.parent === parent);
  const recent = new Map(rows.map((v) => [v.id, v]));
  const ranked = [
    ...new Set([...ids.map((id) => recent.get(id)).filter(Boolean), ...rows]),
  ];
  const known = new Set();
  const grouped = [];
  for (const d of groups) {
    const keys = new Set(d.entries.map(videoId));
    const lessons = ranked.filter(
      (v) => v.parent === d.parent && keys.has(videoId(v)),
    );
    const remembered = lastClass(d.parent);
    const v = lessons.includes(remembered) ? remembered : lessons[0];
    lessons.forEach((l) => known.add(l.id));
    const match =
      query &&
      d.entries.find((e) =>
        (e.title + " " + (e.section || "")).toLowerCase().includes(query),
      );
    if (query && !d.title.toLowerCase().includes(query) && !match) continue;
    grouped.push({
      d,
      v,
      match: query ? match : null,
      done: lessons.filter((l) => l.learned).length,
      rank: v ? ranked.indexOf(v) : Infinity,
    });
  }
  return [
    ...grouped,
    ...ranked
      .map((v, rank) => ({ v, rank }))
      .filter(
        ({ v }) => !known.has(v.id) && v.name.toLowerCase().includes(query),
      ),
  ].sort((a, b) => a.rank - b.rank);
}

export function CourseShelf({ w, start }) {
  const options = list("folder").filter((f) => f.course);
  const [parent, setParent] = useState(
    options.some((f) => f.id === w.parent) ? w.parent : "",
  );
  const [raw, set] = useState(w.prefill || ""),
    [name, rename] = useState(w.suggested || ""),
    [loading, wait] = useState(false),
    [error, fail] = useState(""),
    [kind, mode] = useState("auto"),
    [total, count] = useState(""),
    [query, search] = useState("");
  const parsed = parseCourse(raw);
  const alive = useRef(true);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const recent = useMemo(
    () => collect(parent, query.trim().toLowerCase()),
    [parent, query, S.items, S.cfg],
  );
  function switchMode(v) {
    mode(v);
    fail("");
  }
  async function submit(single = false) {
    if (loading) return;
    wait(true);
    fail("");
    try {
      const info = kind === "batch" ? null : await resolveCourse(raw);
      if (!alive.current) return;
      if (parent && (!item(parent) || trashed(item(parent))))
        throw Error("请选择有效的课程。");
      if (single || info?.videoKey?.startsWith("ep")) {
        if (!info?.videoKey) throw Error("这是一个列表，请点「导入整套」。");
        return start(info, parent, name.trim());
      }
      const result =
        kind === "batch"
          ? readBatch(raw)
          : kind === "range"
            ? rangeList(info, total)
            : await getDirectory(info);
      if (!alive.current) return;
      if (
        result.warning &&
        !(await ask(
          "导入已找到的 " + result.entries.length + " 集？",
          null,
          result.warning,
        ))
      )
        return;
      if (!alive.current) return;
      const idx = info?.videoKey ? inDirectory(result, info) : -1;
      const first = result.entries[idx >= 0 ? idx : result.currentIndex || 0];
      // Keep a whole course off the desktop. Reimporting another episode
      // of the same set should continue the existing folder.
      let target = parent;
      if (!target && result.entries.length > 1) {
        const previous = directories().find(
          (d) =>
            d.kind === result.kind &&
            d.entries.length === result.entries.length &&
            d.entries.every(
              (e, j) => videoId(e) === videoId(result.entries[j]),
            ),
        );
        target =
          previous?.parent ||
          add(
            "folder",
            (name.trim() || result.title || "B 站视频课").slice(0, 120),
            "",
            { course: true },
          );
      }
      const dir = saveDirectory(
        result,
        target,
        name.trim(),
        kind === "auto" ? info : null,
      );
      start(
        { ...first, position: info?.position || first.position || 0 },
        target,
        first.title,
        dir,
      );
      toast(
        dir.entries.length === 1
          ? "已收录这一集"
          : "已收录 " + dir.entries.length + " 集，点击目录可选集",
      );
    } catch (e) {
      fail(e.message || "暂时无法加载目录，请稍后重试。");
    } finally {
      if (alive.current) wait(false);
    }
  }
  return (
    <div className="lecHome">
      <div className="lecTitle">
        <button
          title="返回学习中心"
          onClick={() => show("notebook", "", { section: parent })}
        >
          <ChevronLeft />
          <span>学习中心</span>
        </button>
        <strong>B 站课程</strong>
        <div className="flex" />
        <LoginButton />
        <button
          title="去 B 站选课"
          onClick={() =>
            show("browser", "", {
              url: "https://www.bilibili.com/",
              stamp: Date.now(),
              courseId: parent,
            })
          }
        >
          <Compass />
          <span>去 B 站选课</span>
        </button>
      </div>
      <div className="lecCatalog">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="lecHeading">
            <Icon id="lecture" size={52} />
            <div>
              <h2>添加视频课程</h2>
              <p>粘贴一集，读取分 P、合集或系列目录。</p>
            </div>
          </div>
          <div
            className="shelfModes"
            role="group"
            aria-label="课程导入方式"
            onKeyDown={(e) => stepButtons(e, "horizontal", { activate: true })}
          >
            {[
              ["auto", "识别目录"],
              ["batch", "批量粘贴"],
              ["range", "指定集数"],
            ].map(([id, label]) => (
              <button
                type="button"
                key={id}
                disabled={loading}
                aria-pressed={id === kind}
                tabIndex={id === kind ? 0 : -1}
                onClick={() => switchMode(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <label>
            {kind === "batch"
              ? "视频列表 · 每行一个长链接或 BV 号"
              : "视频链接"}
            {kind === "batch" ? (
              <textarea
                className="batchLinks"
                aria-label="视频列表"
                value={raw}
                rows={4}
                disabled={loading}
                placeholder={
                  "支持混合多个视频，例如\n第 1 讲 https://www.bilibili.com/video/…\n第 2 讲 https://www.bilibili.com/video/…"
                }
                onChange={(e) => {
                  set(e.target.value);
                  fail("");
                }}
              />
            ) : (
              <div className="lecField">
                <Link2 />
                <input
                  aria-label="视频链接"
                  disabled={loading}
                  placeholder="粘贴分享链接、BV 号或公开列表地址"
                  value={raw}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData("text");
                    if (
                      text
                        .trim()
                        .split(/\r?\n/)
                        .filter((l) => parseCourse(l)).length > 1
                    ) {
                      e.preventDefault();
                      set(text);
                      switchMode("batch");
                    }
                  }}
                  onChange={(e) => {
                    set(e.target.value);
                    fail("");
                  }}
                  autoFocus
                />
              </div>
            )}
          </label>
          {kind === "range" && (
            <label>
              总集数
              <input
                value={total}
                min="2"
                max="1000"
                type="number"
                placeholder="适用于同一 BV 号下的多个分 P"
                onChange={(e) => count(e.target.value)}
              />
            </label>
          )}
          <div className="lecFields">
            <label>
              课程名称
              <input
                maxLength={120}
                value={name}
                disabled={loading}
                onChange={(e) => rename(e.target.value)}
                placeholder="自动读取标题"
              />
            </label>
            <label>
              保存到
              <select
                value={parent}
                disabled={loading}
                onChange={(e) => setParent(e.target.value)}
              >
                {options.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
                <option value="">整套自动建课</option>
              </select>
            </label>
          </div>
          <div className="shelfStatus" role="status">
            {error ? (
              <span className="lecWarn">{error}</span>
            ) : loading ? (
              "正在读取公开目录…"
            ) : kind === "batch" ? (
              "按粘贴顺序合并，自动去重"
            ) : kind === "range" ? (
              "从第 1 P 到指定的集数生成目录"
            ) : parsed?.videoKey ? (
              parsed.videoKey +
              "　·　P" +
              parsed.part +
              "　·　" +
              clock(parsed.position)
            ) : parsed?.listId ? (
              "已识别公开" + kindText[parsed.kind]
            ) : (
              "只保存目录和学习记录，视频在线播放"
            )}
          </div>
          <div className="lecJoin">
            {kind === "auto" && !parsed?.listId && (
              <button
                type="button"
                className="lecBlue"
                disabled={!raw.trim() || loading}
                onClick={() => submit(true)}
              >
                仅打开这集
              </button>
            )}
            <button
              type="submit"
              className="shelfSubmit"
              disabled={!raw.trim() || loading}
            >
              {loading ? (
                <LoaderCircle className="courseSpin" />
              ) : kind === "auto" ? (
                "导入整套"
              ) : (
                "生成目录"
              )}
              <ArrowRight />
            </button>
          </div>
        </form>
        <section>
          <div className="lecHeading">
            <h3>{parent ? "本课视频" : "我的视频课"}</h3>
            <div className="flex" />
            {(recent.length > 3 || query) && (
              <input
                aria-label="搜索视频"
                value={query}
                placeholder="搜索课程或单集"
                onChange={(e) => search(e.target.value)}
              />
            )}
          </div>
          {recent.map(({ v, d, match, done }) =>
            d ? (
              <div className="shelfSet" key={d.id}>
                <button
                  className="lecRecent"
                  onClick={() => {
                    const entry = match || v || d.entries[0];
                    start(
                      { ...entry, position: 0 },
                      d.parent,
                      entry.title || entry.name,
                      d,
                    );
                  }}
                >
                  <span>
                    <ListVideo />
                  </span>
                  <div className="flex">
                    <b className="ell">{d.title}</b>
                    <small>
                      {kindText[d.kind]} · {d.entries.length} 集　已学 {done} 集
                    </small>
                    <small className="ell">
                      {match
                        ? "匹配 " + match.title
                        : v
                          ? "继续第 " +
                            (inDirectory(d, v) + 1) +
                            " 集 · " +
                            clock(v.position) +
                            (classLabel(v) ? " · " + classLabel(v) : "")
                          : "从第一集开始"}
                    </small>
                  </div>
                  <Play />
                </button>
                <button title="移除目录" onClick={() => forgetDirectory(d)}>
                  <Trash2 />
                </button>
              </div>
            ) : (
              <button
                className="lecRecent"
                key={v.id}
                onClick={() => visitVideo(v)}
              >
                <span>
                  <Clapperboard />
                </span>
                <div className="flex">
                  <b className="ell">{v.name}</b>
                  <small>
                    P{v.part}　·　{clock(v.position)}
                    {v.duration ? " / " + clock(v.duration) : ""}　·　
                    {v.markers.length} 个时间点
                    {classLabel(v) && " · " + classLabel(v)}
                  </small>
                  {!!v.duration && (
                    <progress max={v.duration} value={v.position} />
                  )}
                </div>
                <Play />
              </button>
            ),
          )}
          {!recent.length && (
            <div className="lecEmpty">
              <LibraryBig size={40} />
              <b>{query ? "未找到视频" : "在这里继续上课"}</b>
              <p>
                {query
                  ? "换一个课程名或单集标题试试。"
                  : "整套课程只占一行。选集、记笔记和做练习都能从上次的位置继续。"}
              </p>
            </div>
          )}
          <div className="shelfHelp">
            <CircleUserRound />
            <div>
              <b>账号与播放</b>
              <p>
                在 Nexus 内登录一次，课程与内置浏览器共用 B
                站会话。若仍提示登录，可在播放器切到「原站」。
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export function DirectoryPane({ video, dir, index, play, attach }) {
  const [query, find] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const refs = useRef(null);
  const input = useRef(null);
  const lessons = useMemo(
    () => localLessons(video.parent),
    [video.parent, S.items],
  );
  const entries = dir?.entries || [];
  const done = entries.filter((e) => lessons.get(videoId(e))?.learned).length;
  const matches = useMemo(() => {
    const key = query.trim().toLowerCase();
    const number = key.match(/^(?:第\s*)?(\d+)\s*集?$/)?.[1];
    const part = key.match(/^p\s*(\d+)$/)?.[1];
    const rows = entries.map((e, j) => ({ e, j }));
    if (!key) return rows;
    // Numeric queries are direct episode jumps. Keep text search for years
    // and numbers outside the directory's episode range.
    if (number && rows[Number(number) - 1]) return [rows[Number(number) - 1]];
    if (part) return rows.filter(({ e }) => e.part === Number(part));
    return rows.filter(({ e, j }) =>
      [e.title, e.section, "P" + e.part, "第" + (j + 1) + "集", e.videoKey]
        .join(" ")
        .toLowerCase()
        .includes(key),
    );
  }, [dir, query]);
  const [page, move] = useState(Math.floor(Math.max(0, index) / 60));
  const p = Math.min(page, Math.max(0, Math.ceil(matches.length / 60) - 1));
  useLayoutEffect(() => {
    const root = refs.current;
    if (!root) return;
    const focused = root.querySelector('[aria-current="true"]');
    if (!focused) {
      root.scrollTop = 0;
      return;
    }
    const reveal = () =>
      focused.scrollIntoView({ block: "nearest", container: "nearest" });
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(root);
    return () => observer.disconnect();
  }, [index, p, query, dir]);
  function locate() {
    find("");
    move(Math.max(0, Math.floor(index / 60)));
    refs.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "center", container: "nearest" });
  }
  function navigate(e) {
    if (
      e.nativeEvent.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey
    )
      return;
    const fromSearch = e.target === input.current;
    if (!fromSearch && !e.target.classList.contains("dirEpisode")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      locate();
      input.current.focus();
      return;
    }
    const rows = [...refs.current.querySelectorAll(".dirEpisode")];
    const current = rows.indexOf(e.target);
    let next;
    if (e.key === "ArrowDown") next = Math.min(rows.length - 1, current + 1);
    else if (e.key === "ArrowUp")
      next = current < 0 ? rows.length - 1 : current - 1;
    else if (!fromSearch && e.key === "Home") next = 0;
    else if (!fromSearch && e.key === "End") next = rows.length - 1;
    else if (fromSearch && e.key === "Enter" && query.trim() && rows.length) {
      e.preventDefault();
      rows[0].click();
      return;
    } else return;
    e.preventDefault();
    const target = rows[next] || input.current;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest", container: "nearest" });
  }
  async function load() {
    wait(true);
    fail("");
    try {
      const info = dir?.source || {
        videoKey: video.videoKey,
        part: video.part,
      };
      const data = await getDirectory(info);
      if (inDirectory(data, video) < 0)
        throw Error("新目录中找不到当前单集，请从视频列表重新导入。");
      if (data.entries.length < 2 && !dir)
        throw Error(
          "只查到这一集。可在添加视频时选择「批量粘贴」或「指定集数」。",
        );
      if (
        dir &&
        dir.entries.length > data.entries.length &&
        !(await ask(
          "用较短的目录替换？",
          null,
          "新目录有 " +
            data.entries.length +
            " 集。已打开的所有笔记和学习记录都会保留。",
        ))
      )
        return;
      if (!S.wins.some((w) => w.id === "lecture" && w.file === video.id))
        return;
      const next = saveDirectory(data, video.parent, dir?.title, info, dir);
      attach(next);
      move(Math.floor(inDirectory(next, video) / 60));
      find("");
      toast(data.warning || "目录已更新，共 " + next.entries.length + " 集");
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  if (!dir)
    return (
      <div className="lecEmpty emptyDir">
        <ListVideo size={34} />
        <b>从这一集补齐整套课</b>
        <p>{error || "读取公开分 P 或合集，保留现有笔记和进度。"}</p>
        <button disabled={busy} onClick={load}>
          {busy ? "正在读取…" : "读取完整目录"}
        </button>
      </div>
    );
  return (
    <div className="lecDirectory" onKeyDown={navigate}>
      <div className="dirInfo">
        <div className="flex">
          <b title={dir.title} className="ell">
            {dir.title}
          </b>
          <small>
            {kindText[dir.kind]} · 共 {entries.length} 集　已学 {done} 集
          </small>
        </div>
        {dir.source && (
          <button title="刷新课程目录" disabled={busy} onClick={load}>
            <RefreshCw className={busy ? "courseSpin" : ""} />
          </button>
        )}
      </div>
      {error && <p className="lecWarn">{error}</p>}
      <div className="dirSearch">
        <Search />
        <input
          aria-label="搜索目录"
          ref={input}
          aria-keyshortcuts="Control+f"
          title="Ctrl + F 搜索，↑ ↓ 选择，回车播放，Esc 返回当前集"
          value={query}
          onChange={(e) => {
            find(e.target.value);
            move(0);
          }}
          placeholder="搜课名或输入集数"
        />
        {query ? (
          <button
            title="清空目录搜索"
            onClick={() => {
              locate();
              input.current.focus();
            }}
          >
            <X />
          </button>
        ) : (
          <kbd>Ctrl F</kbd>
        )}
        <button title="定位当前集" onClick={locate}>
          定位
        </button>
      </div>
      <div className="dirEpisodes" ref={refs}>
        {matches.slice(60 * p, 60 * p + 60).map(({ e, j }) => {
          const v = lessons.get(videoId(e));
          return (
            <React.Fragment key={videoId(e)}>
              {e.section && entries[j - 1]?.section !== e.section && (
                <h4>{e.section}</h4>
              )}
              <button
                title={e.title}
                aria-current={j === index}
                className="dirEpisode"
                onClick={() => play(j)}
              >
                <span>
                  {v?.learned ? (
                    <CheckCircle2 />
                  ) : j === index ? (
                    <Play fill="currentColor" />
                  ) : (
                    j + 1
                  )}
                </span>
                <div className="flex">
                  <b>{e.title}</b>
                  <small>
                    {v?.duration || e.duration
                      ? (v?.position ? clock(v.position) + " / " : "") +
                        clock(v?.duration || e.duration)
                      : v?.position
                        ? "已播至 " + clock(v.position)
                        : "待学习"}
                    {v?.markers.length
                      ? "　·　" + v.markers.length + " 个时间点"
                      : ""}
                  </small>
                </div>
              </button>
            </React.Fragment>
          );
        })}
        {!matches.length && <p className="lecEmpty">没有匹配的单集</p>}
      </div>
      <div className="dirFoot">
        {matches.length > 60 && (
          <div className="dirPaging">
            <button
              title="上一页目录"
              disabled={p === 0}
              onClick={() => move(p - 1)}
            >
              <ChevronLeft />
            </button>
            {p * 60 + 1} – {Math.min(matches.length, (p + 1) * 60)} /{" "}
            {matches.length}
            <button
              title="下一页目录"
              disabled={(p + 1) * 60 >= matches.length}
              onClick={() => move(p + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        <div className="dirBottom">
          <button
            aria-pressed={!!video.learned}
            onClick={() => patch(video.id, { learned: !video.learned })}
          >
            {video.learned ? <CheckCircle2 /> : <Circle />}
            {video.learned ? "已学完" : "标记学完"}
          </button>
          <label>
            <input
              type="checkbox"
              checked={!!S.cfg.playNext}
              onChange={(e) => config({ playNext: e.target.checked })}
            />
            自动连播
          </label>
        </div>
      </div>
    </div>
  );
}
