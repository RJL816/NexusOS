import { useState, useEffect, useRef } from "react";
import {
  ChevronRight,
  ChevronLeft,
  Check,
  Plus,
  Search,
  SquareArrowUp,
  CornerUpLeft,
  ArrowUpRight,
  Link2,
  X,
} from "lucide-react";
import {
  S,
  active,
  add,
  day,
  task,
  show,
  openFile,
  item,
  ui,
  patch,
  toast,
  list,
  trashed,
  uid,
  names,
  currentProject,
  returnProject,
  isProjectFile,
} from "./model";
import { Icon } from "./ui";
import { snapshot } from "./Versions";
import {
  captureSource,
  canShare,
  connectProject,
  sourceInfo,
  openSource,
  companions,
  filePath,
} from "./sourceLinks";

const modes = {
  research: ["关联科研项目", "项目资料", "关联"],
  tasks: ["加入日程", "日程", "添加"],
  notes: ["摘录到笔记", "笔记", "保存"],
  board: ["放到画布", "画布", "添加"],
};
export async function startShare(mode, target) {
  if (S.overlay === "share" || S.dialog) return;
  const from = captureSource(target);
  const info = sourceInfo(from?.loc);
  if (!info) return toast("请先打开要使用的资料");
  if (from.loc.url) {
    const web = document.querySelector(".win.front webview");
    try {
      const selection = await Promise.race([
        web.executeJavaScript(
          "window.getSelection().toString().trim().slice(0,12000)",
        ),
        new Promise((resolve) => setTimeout(() => resolve(""), 280)),
      ]);
      if (typeof selection === "string") from.text = selection.slice(0, 12000);
    } catch {}
    if (
      S.overlay ||
      S.dialog ||
      active() !== "browser" ||
      captureSource()?.loc.url !== from.loc.url
    )
      return;
  }
  ui({ overlay: "share", transfer: { from, mode } });
}
export function ShareStatus({ win }) {
  if (!canShare(win)) return null;
  const origin = win.fromProject;
  const owner = item(origin?.projectId);
  const back = origin?.file === win.file && isProjectFile(owner, win.file);
  return (
    <>
      <button
        className="shareStatus"
        aria-keyshortcuts="Control+Shift+L"
        aria-label="分享与关联"
        aria-expanded={S.overlay === "share"}
        title="分享与关联 · Ctrl + Shift + L"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => startShare()}
      >
        <SquareArrowUp size={16.5} />
      </button>
      {back && (
        <button
          className="backToProject line"
          title={"返回项目 · " + owner.name}
          onClick={() => returnProject(origin)}
        >
          <CornerUpLeft size={15} />
          <span className="ell">{owner.name}</span>
        </button>
      )}
    </>
  );
}

function contents(text, loc, info) {
  if (loc.url) return loc.url + (text ? "\n\n" + text : "");
  if (text) return text;
  if (info.file?.type === "notebook") {
    const c = info.file.cells.find((c) => c.id === loc.cell);
    if (c?.source.trim())
      return c.cell_type === "code"
        ? ["```python", c.source.slice(0, 10000), "```"].join("\n")
        : c.source.slice(0, 10000);
  }
  return "";
}

function Destinations({
  mode,
  file,
  value,
  setValue,
  onNew,
  creating,
  query,
  filter,
  rows,
  count,
}) {
  function move(e) {
    if (
      creating ||
      !rows.length ||
      e.nativeEvent.isComposing ||
      !["ArrowUp", "ArrowDown"].includes(e.key)
    )
      return;
    e.preventDefault();
    const i = rows.findIndex((f) => f.id === value);
    setValue(
      rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]
        .id,
    );
  }
  const choices = useRef(null);
  useEffect(() => {
    choices.current
      ?.querySelector("[aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [value, creating]);
  const kind = modes[mode][1];
  return (
    <>
      <div className="shareDestination line">
        <div className="shareFilter line flex">
          <Search size={15} />
          <input
            className="flex"
            type="search"
            onKeyDown={move}
            value={query}
            placeholder={"查找" + kind}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="line"
          onClick={() => onNew(!creating)}
          aria-pressed={creating}
        >
          <Plus size={15} />
          新建{mode === "research" ? "课题" : kind}
        </button>
      </div>
      {creating ? (
        <input
          autoFocus
          className="shareText"
          aria-label="新建名称"
          maxLength={160}
          placeholder={"输入" + (mode === "research" ? "课题" : kind) + "名称"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      ) : (
        <div
          ref={choices}
          className="shareTargets"
          role="group"
          aria-label={"选择" + kind}
        >
          {rows.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={value === f.id}
              onClick={() => setValue(f.id)}
              className="line"
              title={f.name + " · " + filePath(f)}
            >
              <Icon id={mode} size={29} />
              <span className="flex">
                <b className="ell">{f.name}</b>
                <small className="ell">{filePath(f)}</small>
              </span>
              {file && isProjectFile(f, file.id) && <small>已关联</small>}
              {value === f.id && <Check size={17} />}
            </button>
          ))}
          {!rows.length && (
            <p>
              {query
                ? "没有匹配项，试试上级目录名"
                : "还没有可选的" + kind + "，可以新建一份"}
            </p>
          )}
          {count > rows.length && <p>找到 {count} 项，继续输入以缩小范围</p>}
        </div>
      )}
    </>
  );
}
export function DatePicker({ value, onDate }) {
  const today = day(),
    d = new Date();
  d.setDate(d.getDate() + 1);
  const tomorrow = day(d);
  return (
    <div className="shareDate line">
      <button
        type="button"
        aria-pressed={today === value}
        onClick={() => onDate(today)}
      >
        今天
      </button>
      <button
        type="button"
        aria-pressed={tomorrow === value}
        onClick={() => onDate(tomorrow)}
      >
        明天
      </button>
      <input
        aria-label="待办日期"
        type="date"
        min="1000-01-01"
        max="9999-12-31"
        value={value}
        required
        onChange={(e) => onDate(e.target.value)}
      />
    </div>
  );
}

export function ShareSheet({ data }) {
  const { loc, text } = data.from;
  const [mode, choose] = useState(data.mode || "");
  const [date, onDate] = useState(() => day()),
    [target, to] = useState(""),
    [fresh, create] = useState(false),
    [name, edit] = useState("");
  const [also, include] = useState([]),
    [go, open] = useState(false);
  const form = useRef(null);
  const info = sourceInfo(loc),
    file = info?.file;
  const [body, write] = useState(() => (info ? contents(text, loc, info) : ""));
  const [query, filter] = useState("");
  const related = companions(file);
  const lookup = mode && mode !== "tasks";
  const candidates = (q) =>
    lookup
      ? list(mode).filter(
          (f) =>
            f.id !== file?.id &&
            (f.name + " " + filePath(f))
              .toLowerCase()
              .includes(q.trim().toLowerCase()),
        )
      : [];
  const matches = candidates(query);
  const rows = matches.slice(0, 60);
  const selected = rows.find((f) => f.id === target);
  function search(q) {
    filter(q);
    create(false);
    const next = candidates(q).slice(0, 60);
    if (!next.some((f) => f.id === target)) to(next[0]?.id || "");
  }
  function change(next) {
    choose(next);
    filter("");
    const defaults =
      next === "research" && file
        ? currentProject(file.id, loc.project)
        : next === "notes" && file
          ? related.find((r) => r.type === "notes") ||
            (file.type === "paper"
              ? list("notes").find((n) => n.handoutId === file.id)
              : null)
          : null;
    const choices =
      next && next !== "tasks"
        ? list(next).filter((f) => f.id !== file?.id)
        : [];
    const first =
      choices.find((f) => next !== "notes" || f.id !== "hello") || choices[0];
    const def = defaults?.id || first?.id || "";
    to(def);
    if (defaults && choices.findIndex((f) => f.id === defaults.id) >= 60)
      filter(defaults.name);
    create(!first || (next === "notes" && first.id === "hello" && !defaults));
    edit(
      next === "tasks"
        ? text.trim().slice(0, 90).replace(/\s+/g, " ") ||
            "回看 " + (loc.tab ? info.detail + " · " : "") + info.title
        : next === "notes"
          ? info.title + " · 摘录"
          : "",
    );
    open(false);
    include([]);
  }
  useEffect(() => {
    if (data.mode) change(data.mode);
  }, []);
  useEffect(() => {
    const el = form.current?.querySelector(
      mode === "tasks"
        ? '[aria-label="待办内容"]'
        : mode
          ? fresh
            ? '[aria-label="新建名称"]'
            : ".shareFilter input"
          : "button[data-action]",
    );
    el?.focus({ preventScroll: true });
    if (mode === "tasks") el?.select();
  }, [mode, fresh]);
  if (!info)
    return (
      <div className="surface shareSheet">
        <button type="button" onClick={() => ui({ overlay: "" })}>
          资料已移除，点击关闭
        </button>
      </div>
    );
  const label = info.title + " · " + info.detail;
  const allowed = Object.keys(modes).filter(
    (key) =>
      !(key === "research" && (!file || file.type === "research")) &&
      !(key === "board" && file?.type === "board"),
  );
  function save(e) {
    e.preventDefault();
    if (!allowed.includes(mode)) return;
    if (mode === "tasks") {
      if (!name.trim() || !date) return;
      const byTitle =
        file?.type === "notes" &&
        text &&
        name.trim() === text &&
        loc.end - loc.offset === text.length;
      task(name.trim(), date, byTitle ? { ...loc, byTitle: true } : loc);
      ui({ overlay: "" });
      if (go) show("tasks", "", { date });
      toast("已加入日程 · " + date);
      return;
    }
    if (fresh ? !name.trim() : !selected) return;
    const existing = item(target);
    if (
      !fresh &&
      (!existing ||
        existing.type !== mode ||
        trashed(existing) ||
        existing.id === file?.id)
    )
      return toast("请选择有效的目标");
    const subject = fresh
      ? item(
          add(
            mode,
            name.trim(),
            "",
            mode === "board" ? { nodes: [], edges: [] } : {},
          ),
        )
      : existing;
    if (mode === "research") {
      const selected = related.filter((r) => also.includes(r.id));
      if (!connectProject(subject, file, loc, selected))
        return toast("资料已改变，请重新选择");
      ui({ overlay: "" });
      if (go)
        show("research", subject.id, {
          projectTab: "files",
          destination: null,
        });
      toast("已关联到「" + subject.name + "」");
      return;
    }
    const record = body.trim();
    if (mode === "notes") {
      const before = subject.text || "";
      const sourceLine = "### " + label.replace(/[\r\n]/g, " ");
      const block = sourceLine + (record ? "\n\n" + record : "") + "\n";
      const next = (before ? before.trimEnd() + "\n\n" : "") + block;
      const prev = Array.isArray(subject.sourceLinks)
        ? subject.sourceLinks
        : [];
      const sourceLinks = [
        loc,
        ...prev.filter((r) => JSON.stringify(r) !== JSON.stringify(loc)),
      ];
      patch(subject.id, {
        text: next,
        sourceLinks,
        ...(before
          ? { versions: snapshot(subject, "text", before, "摘录前") }
          : {}),
      });
      ui({ overlay: "" });
      if (go)
        show("notes", subject.id, {
          locateNote: {
            file: subject.id,
            offset: next.length,
            end: next.length,
          },
        });
    } else {
      window.dispatchEvent(
        new CustomEvent("nexus-before-card", { detail: subject.id }),
      );
      const nodes = item(subject.id).nodes || [],
        x = nodes.length ? Math.max(...nodes.map((n) => n.x)) + 252 : 64,
        y = nodes.at(-1)?.y || 64;
      const node = {
        x,
        y,
        id: uid(),
        color: nodes.length % 5,
        source: loc.file,
        sourceLocation: loc,
        text: label + (record ? "\n\n" + record : ""),
      };
      patch(subject.id, {
        nodes: [...nodes, node],
        ...(go ? { view: { x: 130 - x, y: 115 - y, z: 1 } } : {}),
      });
      ui({ overlay: "" });
      if (go) openFile(subject.id);
    }
    toast(
      (mode === "board" ? "已放到" : "已保存到") + "「" + subject.name + "」",
    );
  }
  const existing = selected;
  const linked =
    mode === "research" && !fresh && isProjectFile(existing, file?.id);
  return (
    <form
      ref={form}
      className="shareSheet surface"
      role="dialog"
      aria-modal="true"
      aria-label="分享与关联"
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Tab") {
          const controls = [
            ...form.current.querySelectorAll(
              "button:enabled,input:enabled,textarea:enabled",
            ),
          ].filter((el) => el.getClientRects().length);
          if (!controls.length) return;
          const at = controls.indexOf(document.activeElement);
          if (
            at < 0 ||
            (e.shiftKey && at === 0) ||
            (!e.shiftKey && at === controls.length - 1)
          ) {
            e.preventDefault();
            (e.shiftKey ? controls.at(-1) : controls[0]).focus();
          }
        }
        if (e.key === "Escape" && mode && !data.mode) {
          e.preventDefault();
          e.stopPropagation();
          change("");
        }
        if (!mode && ["ArrowDown", "ArrowUp"].includes(e.key)) {
          const rows = [
            ...form.current.querySelectorAll("button[data-action]"),
          ];
          const at = rows.indexOf(document.activeElement);
          rows[
            (at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length
          ]?.focus();
          e.preventDefault();
        }
      }}
    >
      <div className="shareHeading line">
        {mode && !data.mode && (
          <button
            type="button"
            aria-label="返回分享方式"
            onClick={() => change("")}
          >
            <ChevronLeft size={18} />
          </button>
        )}
        <strong className="flex">{mode ? modes[mode][0] : "分享与关联"}</strong>
        <button
          type="button"
          aria-label="关闭分享"
          onClick={() => ui({ overlay: "" })}
        >
          <X size={16} />
        </button>
      </div>
      <div className="sharePreview line">
        <Icon id={info.type} size={42} />
        <span className="flex">
          <b className="ell" title={info.title}>
            {info.title}
          </b>
          <small className="ell">
            {[
              info.detail,
              file && filePath(file),
              text ? "已选 " + text.length + " 字" : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
      </div>
      {!mode ? (
        <div className="shareChoices">
          {allowed.map((k) => (
            <button
              type="button"
              className="line"
              key={k}
              data-action={k}
              onClick={() => change(k)}
            >
              <Icon id={k} size={28} />
              <span className="flex">{modes[k][0]}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="shareFields">
            {mode === "tasks" ? (
              <>
                <input
                  aria-label="待办内容"
                  className="shareText"
                  maxLength={256}
                  value={name}
                  required
                  onChange={(e) => edit(e.target.value)}
                  placeholder="待办内容"
                />
                <DatePicker value={date} onDate={onDate} />
              </>
            ) : (
              <>
                <Destinations
                  key={mode}
                  rows={rows}
                  count={matches.length}
                  query={query}
                  filter={search}
                  mode={mode}
                  file={file}
                  creating={fresh}
                  onNew={create}
                  value={fresh ? name : target}
                  setValue={fresh ? edit : to}
                />
                {mode === "research" && related.length > 0 && (
                  <div className="sharePeers">
                    <strong>同时关联本节资料</strong>
                    {related.map((r) => (
                      <label key={r.id} className="line">
                        <input
                          type="checkbox"
                          checked={also.includes(r.id)}
                          onChange={(e) =>
                            include(
                              e.target.checked
                                ? [...also, r.id]
                                : also.filter((id) => id !== r.id),
                            )
                          }
                        />
                        <span className="ell" title={r.name}>
                          {names[r.type]} · {r.name}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                {mode !== "research" && (
                  <textarea
                    aria-label="摘录内容"
                    value={body}
                    maxLength={12000}
                    onChange={(e) => write(e.target.value)}
                    placeholder="补充想法，或只保存来源"
                  />
                )}
              </>
            )}
            <div className="shareHint line">
              <Link2 size={14} />
              {mode === "research"
                ? "保留原文件和当前位置，不移动资料。"
                : loc.url
                  ? "将保存当前网页链接，打开时回到浏览器。"
                  : "同时保留来源，可回到记录时的位置。"}
            </div>
          </div>
          <div className="shareFoot line">
            <label className="line">
              <input
                type="checkbox"
                checked={go}
                onChange={(e) => open(e.target.checked)}
              />
              完成后打开{modes[mode][1]}
            </label>
            <div className="flex" />
            <button type="button" onClick={() => ui({ overlay: "" })}>
              取消
            </button>
            <button
              type="submit"
              className="primary"
              disabled={
                mode === "tasks"
                  ? !name.trim() || !date
                  : fresh
                    ? !name.trim()
                    : !selected
              }
            >
              {linked ? "使用此课题" : modes[mode][2]}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
function SourceItem({ loc, remove, leave }) {
  const info = sourceInfo(loc);
  return (
    <div className="noteSource line">
      <button
        title={
          info ? "打开来源 · " + info.title + " · " + info.detail : "来源已移除"
        }
        disabled={!info}
        className="line"
        onClick={() => {
          leave?.();
          openSource(loc);
        }}
      >
        <ArrowUpRight size={14} />
        <span className="ell">
          {info ? info.title + " · " + info.detail : "来源已移除"}
        </span>
      </button>
      <button
        aria-label="取消来源关联"
        title="移除来源链接，保留摘录文字"
        onClick={() => remove(loc)}
      >
        <X size={12} />
      </button>
    </div>
  );
}
export function NoteSources({ doc }) {
  const links = Array.isArray(doc.sourceLinks) ? doc.sourceLinks : [];
  const [previous, rollback] = useState(null),
    [query, filter] = useState("");
  const dialog = useRef(null),
    [expanded, expand] = useState(false);
  useEffect(() => {
    if (!previous) return;
    const timer = setTimeout(() => rollback(null), 8000);
    return () => clearTimeout(timer);
  }, [previous]);
  if (!links.length && !previous) return null;
  function remove(loc) {
    rollback({ loc, at: links.indexOf(loc) });
    patch(doc.id, { sourceLinks: links.filter((v) => v !== loc) });
  }
  function restore() {
    const next = links.slice();
    if (!next.some((v) => JSON.stringify(v) === JSON.stringify(previous.loc))) {
      next.splice(previous.at, 0, previous.loc);
      patch(doc.id, { sourceLinks: next });
    }
    rollback(null);
  }
  const undo = previous && (
    <button className="undoSource line" onClick={restore}>
      撤销移除
    </button>
  );
  const term = query.trim().toLowerCase();
  const matching =
    expanded && term
      ? links.filter((loc) => {
          const src = sourceInfo(loc);
          return [src?.title, src?.detail, loc.url].some((text) =>
            text?.toLowerCase().includes(term),
          );
        })
      : links;
  return (
    <div className="noteSources line">
      {links.length > 0 && <SourceItem loc={links[0]} remove={remove} />}
      {links.length > 1 && (
        <button
          className="allSources line"
          onClick={() => {
            expand(true);
            dialog.current.showModal();
          }}
          title="查看全部来源"
        >
          <Link2 size={14} />
          {links.length}
        </button>
      )}
      {undo}
      <dialog
        className="linkedList surface"
        aria-label="笔记来源"
        ref={dialog}
        onClose={() => {
          filter("");
          expand(false);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <section>
          <div className="line">
            <strong className="flex">笔记来源 · {links.length}</strong>
            {undo}
            <button
              aria-label="关闭来源"
              onClick={() => dialog.current.close()}
            >
              <X size={16} />
            </button>
          </div>
          {(links.length > 4 || term) && (
            <input
              type="search"
              value={query}
              placeholder="搜索来源或页码"
              onChange={(e) => filter(e.target.value)}
            />
          )}
          <div className="sourceRows">
            {expanded &&
              matching.map((loc, index) => (
                <SourceItem
                  key={index}
                  loc={loc}
                  leave={() => dialog.current.close()}
                  remove={remove}
                />
              ))}
            {!matching.length && (
              <p>{term ? "没有匹配的来源" : "未关联来源"}</p>
            )}
          </div>
        </section>
      </dialog>
    </div>
  );
}
