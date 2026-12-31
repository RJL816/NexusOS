import { ContinueWork } from "./ContinueWork";
import { useState, useEffect, useRef } from "react";
import {
  S,
  taskVisible,
  overdue,
  ui,
  config,
  task,
  day,
  toggle,
  item,
  patch,
  live,
  openFile,
  show,
  rename,
  remove,
  toast,
  content,
  overlay,
} from "./model";
import { workspaceHeight } from "./dockState";
import { I, B, FIcon, Month, Todo } from "./ui";
import { HandoutPeek, isSlides } from "./handoutReader";
import { gleam, Rim } from "./glass";
import { ingest, blob, download } from "./storage";

const polar = (a, r) => [
  80 + Math.sin((a * Math.PI) / 30) * r,
  80 - Math.cos((a * Math.PI) / 30) * r,
];
function Clock() {
  const [t, tick] = useState(new Date());
  useEffect(() => {
    const h = setInterval(() => tick(new Date()), 1000);
    return () => clearInterval(h);
  }, []);
  const minutes = t.getMinutes() + t.getSeconds() / 60;
  const hand = (angle, width, y) => (
    <g
      transform={"rotate(" + angle + " 80 80)"}
      stroke="currentColor"
      strokeLinecap="round"
    >
      <path d="M80 81V66" strokeWidth="3" />
      <path d={"M80 66V" + y} strokeWidth={width} />
    </g>
  );
  const timer = S.cfg.timer;
  return (
    <button
      className="dial glass"
      title="专注计时"
      aria-label="专注计时"
      onPointerMove={gleam}
      onClick={() => overlay("focus")}
    >
      <Rim />
      <svg viewBox="0 0 160 160">
        <circle
          cx="80"
          cy="80"
          r="76"
          fill="#08192822"
          stroke="#ffffff22"
          strokeWidth=".75"
        />
        {Array.from({ length: 60 }, (_, k) => (
          <path
            key={k}
            transform={"rotate(" + k * 6 + " 80 80)"}
            d={k % 5 ? "M80 8V11" : "M80 8V14"}
            stroke={k % 5 ? "#ffffff85" : "#fff"}
            strokeWidth={k % 5 ? 1 : 1.65}
          />
        ))}
        {Array.from({ length: 12 }, (_, k) => {
          const [x, y] = polar(k * 5, 54.8);
          return (
            <text
              key={k}
              x={x}
              y={y + 6.1}
              textAnchor="middle"
              fontSize="18"
              fontWeight="500"
              fill="white"
            >
              {k || 12}
            </text>
          );
        })}
        {hand((t.getHours() + minutes / 60) * 30, 5.4, 45)}
        {hand(minutes * 6, 4.3, 20)}
        <circle cx="80" cy="80" r="5.1" fill="white" />
        <path
          d="M80 11V97"
          transform={"rotate(" + t.getSeconds() * 6 + " 80 80)"}
          stroke="#fd7226"
          strokeWidth="1.8"
        />
        <circle cx="80" cy="80" r="3" fill="#ff7826" />
        <circle cx="80" cy="80" r="1" fill="#fff" />
        {timer && (
          <circle
            cx="80"
            cy="80"
            r="76"
            stroke="#ff7226"
            strokeWidth="4"
            fill="none"
            pathLength="100"
            strokeDasharray={(remaining(timer) / timer.duration) * 100 + " 100"}
            transform="rotate(-90 80 80)"
          />
        )}
      </svg>
    </button>
  );
}
const remaining = (t) =>
  !t
    ? 0
    : t.until
      ? Math.max(0, Math.ceil((t.until - Date.now()) / 1000))
      : t.left;
const clockText = (n) =>
  [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, "0")).join(":");
function useSecond() {
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(h);
  }, []);
}
export function TimerStatus() {
  const timer = S.cfg.timer;
  useSecond();
  useEffect(() => {
    if (timer?.until && Date.now() >= timer.until) {
      config({
        timer: null,
        completed: [
          ...(S.cfg.completed || []).slice(-99),
          { date: day(), duration: timer.duration },
        ],
      });
      toast("专注结束，休息一下吧");
    }
  });
  if (!timer)
    return (
      <B
        n="Timer"
        t="专注模式"
        aria-expanded={S.overlay === "focus"}
        fn={() => overlay("focus")}
      />
    );
  return (
    <button
      className="liveTimer"
      aria-expanded={S.overlay === "focus"}
      onClick={() => overlay("focus")}
    >
      <I n={timer.until ? "Timer" : "Pause"} size={15} />{" "}
      {clockText(remaining(timer))}
    </button>
  );
}
export function FocusPanel() {
  useSecond();
  const t = S.cfg.timer,
    [duration, set] = useState(S.cfg.minutes || 25);
  const left = t ? remaining(t) : duration * 60;
  const today = (S.cfg.completed || [])
    .filter((x) => x.date === day())
    .reduce((n, x) => n + x.duration / 60, 0);
  function start() {
    if (duration > 0 && duration <= 180)
      config({
        minutes: duration,
        timer: {
          duration: duration * 60,
          until: Date.now() + duration * 60000,
        },
      });
  }
  return (
    <div className="surface focusPanel" role="dialog" aria-label="专注计时">
      <div className="line">
        <I n="Timer" />
        <b className="flex">专注计时</b>
        <B n="X" t="收起" fn={() => overlay("focus")} />
      </div>
      <div
        className="focusRing"
        style={{
          "--deg": (360 * left) / (t?.duration || duration * 60 || 1) + "deg",
        }}
      >
        <span>{clockText(left)}</span>
      </div>
      {!t && (
        <div className="line presets">
          {[5, 15, 25, 45].map((k) => (
            <B c={k === duration ? "sel" : ""} fn={() => set(k)} key={k}>
              {k} 分钟
            </B>
          ))}
        </div>
      )}
      <div className="line">
        {t ? (
          <>
            <B c="flex" fn={() => config({ timer: null })}>
              结束
            </B>
            <B
              c="primary flex"
              fn={() =>
                config({
                  timer: t.until
                    ? { ...t, left, until: 0 }
                    : { ...t, until: Date.now() + left * 1000 },
                })
              }
            >
              {t.until ? "暂停" : "继续"}
            </B>
          </>
        ) : (
          <B c="primary flex" n="Play" fn={start}>
            开始专注
          </B>
        )}
      </div>
      <small>今日已完成 {today} 分钟</small>
    </div>
  );
}
export function Agenda() {
  const [v, set] = useState(""),
    d = day(),
    late = overdue(),
    tasks = S.tasks.filter((t) => t.date === d && taskVisible(t));
  return (
    <div className="agenda surface" role="dialog" aria-label="今日待办">
      <div className="line">
        <h3 className="flex">今日待办</h3>
        <B n="CalendarDays" fn={() => show("tasks", "", { date: d })}>
          查看日程
        </B>
      </div>
      <div className="scroll">
        {late.length > 0 && (
          <button
            className="overdueAction line"
            onClick={() => show("tasks", "", { date: late[0].date })}
          >
            <I n="Clock" size={14} />
            {late.length} 项逾期
            <div className="flex" />
            <I n="ChevronRight" size={14} />
          </button>
        )}
        {tasks.map((t) => (
          <Todo key={t.id} t={t} change={() => toggle(t.id)} />
        ))}
        {!tasks.length && <small>今天还没有安排</small>}
      </div>
      <form
        className="line"
        onSubmit={(e) => {
          e.preventDefault();
          task(v);
          set("");
        }}
      >
        <input
          autoFocus
          className="flex"
          placeholder="添加待办…"
          value={v}
          onChange={(e) => set(e.target.value)}
        />
        <button className="btn primary" aria-label="添加任务">
          <I n="Plus" />
        </button>
      </form>
    </div>
  );
}
export function Islands({ now }) {
  const [offset, set] = useState(0);
  return (
    <div className="islands">
      <ContinueWork />
      {S.cfg.clock && <Clock />}
      {S.cfg.widgets && (
        <div className="calendarTile glass" onPointerMove={gleam}>
          <Rim />
          <Month
            compact
            v={day(now)}
            on={(date) => show("tasks", "", { date })}
            offset={offset}
            setOffset={set}
          />
        </div>
      )}
    </div>
  );
}
function Thumbnail({ i }) {
  const [url, set] = useState("");
  useEffect(() => {
    let u, stop;
    if (i.mime?.startsWith("image/"))
      blob(i.id).then((b) => {
        if (!stop && b)
          set((u = URL.createObjectURL(b.slice(0, b.size, i.mime))));
      });
    return () => {
      stop = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [i.id, i.mime]);
  if (url) return <img draggable="false" className="miniImage" src={url} />;
  if (i.type === "folder")
    return (
      <span
        className="folderArt"
        style={{ "--h": i.hue ?? (i.violet ? 259 : 202) }}
      >
        <span />
        <b />
        <i />
        {i.id === "lab" && <I n="GraduationCap" size={31} />}
      </span>
    );
  if (i.type === "notes" || i.type === "paper")
    return (
      <span className="docArt">
        <i />
        {i.text?.trim() ? (
          <>
            <b />
            <b />
            <b />
            <b />
            <b />
          </>
        ) : null}
        <strong className={i.type}>
          {i.type === "paper"
            ? isSlides(i)
              ? "PPTX"
              : "PDF"
            : i.name.match(/\.(\w{1,4})$/)?.[1].toUpperCase() || "MD"}
        </strong>
      </span>
    );
  if (i.type === "board")
    return (
      <span className="boardArt">
        <i />
        <b />
        <em />
      </span>
    );
  return <FIcon size={54} i={i} />;
}
export function peek(i, search = null) {
  if (!i) return;
  const order =
    search?.files ??
    [...document.querySelectorAll(".deskFile[data-file]")]
      .sort((a, b) => Number(a.dataset.slot) - Number(b.dataset.slot))
      .map((node) => node.dataset.file);
  ui({
    target: i.id,
    overlay: "peek",
    peekOrder: order,
    peekSearch: search,
    fromFiles: false,
  });
}
export function cyclePeek(step) {
  const ids = S.peekOrder || [];
  const next = ids[ids.indexOf(S.target) + step];
  if (next && item(next)) ui({ target: next });
}
export function dismissPeek() {
  const search = S.peekSearch;
  if (search?.fromDock && S.cfg.dockFavorites) {
    return ui({
      overlay: "dockstack",
      dockSelection: S.target,
      peekSearch: null,
      peekOrder: null,
      fromStudy: false,
      fromFiles: false,
    });
  }
  ui({
    overlay: search ? "search" : "",
    query: search?.query ?? "",
    searchSelection: search ? S.target : null,
    returnIcon: search ? null : S.target,
    returnToStudy: !!S.fromStudy,
    fromStudy: false,
    returnToList: !!S.fromFiles,
    fromFiles: false,
    peekSearch: null,
    peekOrder: null,
  });
}
function QuickMedia({ i }) {
  const [u, set] = useState();
  useEffect(() => {
    let u, cancel;
    blob(i.id).then((b) => {
      if (!cancel && b)
        set((u = URL.createObjectURL(b.slice(0, b.size, i.mime))));
    });
    return () => {
      cancel = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [i.id]);
  if (i.mime?.startsWith("image/")) return <img src={u} />;
  if (i.mime?.startsWith("video/")) return <video src={u} controls />;
  if (i.mime?.startsWith("audio/")) return <audio src={u} controls />;
  return (
    <p>
      {i.size ? Math.ceil(i.size / 1024) + " KB" : ""}　
      {i.type === "paper" ? "打开论文阅读查看 PDF" : "导出文件以查看"}
    </p>
  );
}
export function QuickLook() {
  const i = item(S.target);
  if (!i) return null;
  const count = S.peekOrder?.length || 0;
  const index = S.peekOrder?.indexOf(i.id) ?? -1;
  const kids = live().filter((f) => f.parent === i.id);
  return (
    <div
      className="surface peek col"
      role="dialog"
      aria-label={"快速查看" + i.name}
    >
      <div className="bar">
        <B t="关闭预览" n="X" fn={dismissPeek} />
        <b className="flex ell">{i.name}</b>
        {count > 1 && index >= 0 && (
          <div className="peekPager">
            <B
              t="上一个文件"
              n="ChevronLeft"
              disabled={!index}
              fn={() => cyclePeek(-1)}
            />
            <small aria-live="polite">
              {index + 1} / {count}
            </small>
            <B
              t="下一个文件"
              n="ChevronRight"
              disabled={index === count - 1}
              fn={() => cyclePeek(1)}
            />
          </div>
        )}
        {i.type !== "folder" && (
          <B n="Download" fn={() => download(i)}>
            导出
          </B>
        )}
        <B c="primary" fn={() => openFile(i.id)}>
          打开
        </B>
      </div>
      <div className="peekBody scroll flex" key={i.id}>
        {i.type === "folder" ? (
          kids.length ? (
            kids.map((f) => (
              <button
                key={f.id}
                className="line"
                onClick={() => openFile(f.id)}
              >
                <FIcon i={f} />
                {f.name}
              </button>
            ))
          ) : (
            <small>空文件夹</small>
          )
        ) : i.type === "paper" ? (
          <HandoutPeek i={i} />
        ) : i.binary && !i.text ? (
          <QuickMedia i={i} />
        ) : (
          <pre>{content(i).slice(0, 20000)}</pre>
        )}
      </div>
    </div>
  );
}
function moveHere(e, i) {
  const id = e.dataTransfer.getData("application/x-nexus");
  e.preventDefault();
  e.stopPropagation();
  if (id && item(id) && id !== i.id) {
    patch(id, { parent: i.id });
    toast("已移入「" + i.name + "」");
  } else if (e.dataTransfer.files.length)
    ingest(e.dataTransfer.files, i.id).catch((e) => toast(e.message));
}
export function DesktopFiles({ popup }) {
  const [selected, select] = useState(""),
    [over, highlight] = useState("");
  const items = live().filter((i) => !i.parent);
  const el = useRef();
  const rows = Math.max(1, Math.floor((workspaceHeight() - 14) / 104)),
    cols = Math.max(
      1,
      Math.floor(
        (innerWidth -
          (S.cfg.widgets ||
          S.cfg.clock ||
          (S.cfg.continueWidget && S.trail.length)
            ? 430
            : 30)) /
          106,
      ),
    );
  const count = rows * cols;
  const slots = new Map();
  for (const i of items) {
    const slot = S.cfg.places?.[i.id];
    if (Number.isInteger(slot) && slot >= 0 && slot < count && !slots.has(slot))
      slots.set(slot, i);
  }
  const used = new Set(slots.values());
  let next = 0;
  for (const i of items)
    if (!used.has(i)) {
      while (slots.has(next)) next++;
      slots.set(next, i);
    }
  function place(e) {
    const id = e.dataTransfer.getData("application/x-nexus");
    if (!id || !item(id)) return;
    e.preventDefault();
    e.stopPropagation();
    highlight("");
    const r = el.current.getBoundingClientRect(),
      index =
        Math.floor((r.right - e.clientX) / 106) * rows +
        Math.floor((e.clientY - r.top + el.current.scrollTop) / 104);
    if (index >= count || index < 0 || slots.has(index)) return;
    const p = { ...S.cfg.places };
    for (const [n, i] of slots) if (n < count) p[i.id] = n;
    p[id] = index;
    config({ places: p });
  }
  function key(e, i) {
    if (S.overlay) return;
    if (e.key === " " && !e.altKey && !e.repeat) {
      e.preventDefault();
      peek(i);
    }
    if (e.key === "Delete") {
      e.preventDefault();
      remove(i);
    }
    if (e.key === "F2") {
      e.preventDefault();
      rename(i);
    }
    if (e.key.startsWith("Arrow")) {
      const keys = [...slots.keys()].sort((a, b) => a - b),
        pos = keys.find((x) => slots.get(x) === i),
        d = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: rows, ArrowRight: -rows }[
          e.key
        ];
      const n = keys
        .filter((n) => Math.sign(n - pos) === Math.sign(d))
        .sort((a, b) => Math.abs(a - pos - d) - Math.abs(b - pos - d))[0];
      if (n !== undefined) {
        e.preventDefault();
        el.current.querySelector('[data-slot="' + n + '"]')?.focus();
      }
    }
  }
  if (S.cfg.hideFiles) return null;
  return (
    <section
      ref={el}
      className="desktopFiles"
      aria-label="桌面文件"
      style={{ width: 106 * cols, height: rows * 104 }}
      onDrop={place}
    >
      {[...slots].map(([n, i]) => (
        <button
          data-slot={n}
          data-file={i.id}
          key={i.id}
          className={
            "deskFile " +
            (selected === i.id ? "selected " : "") +
            (over === i.id ? "dropOver" : "")
          }
          style={{
            right: 106 * Math.floor((n % count) / rows),
            top: 104 * ((n % rows) + Math.floor(n / count) * rows),
          }}
          title={i.name}
          draggable
          onFocus={() => select(i.id)}
          onBlur={() => select("")}
          onKeyDown={(e) => key(e, i)}
          onDragStart={(e) => {
            e.dataTransfer.setData("application/x-nexus", i.id);
            e.dataTransfer.effectAllowed = "all";
          }}
          onDragEnd={() => highlight("")}
          onDragOver={(e) => {
            e.preventDefault();
            if (i.type === "folder") highlight(i.id);
          }}
          onDragLeave={() => highlight("")}
          onDrop={(e) => {
            highlight("");
            if (i.type === "folder") moveHere(e, i);
            else {
              const id = e.dataTransfer.getData("application/x-nexus");
              if (id) {
                e.preventDefault();
                e.stopPropagation();
                const p = { ...S.cfg.places };
                for (const [k, f] of slots) p[f.id] = k;
                p[i.id] = p[id];
                p[id] = n;
                config({ places: p });
              }
            }
          }}
          onClick={(e) => {
            if (
              e.detail === 0 ||
              S.cfg.singleClick ||
              e.pointerType === "touch"
            )
              openFile(i.id);
          }}
          onDoubleClick={() => {
            if (!S.cfg.singleClick) openFile(i.id);
          }}
          onContextMenu={(e) => {
            e.stopPropagation();
            e.preventDefault();
            e.currentTarget.focus();
            popup("file", e, false, i.id);
          }}
        >
          <span className="fileFace">
            <Thumbnail i={i} />
          </span>
          <span className="fileCaption ell">{i.name}</span>
        </button>
      ))}
    </section>
  );
}
