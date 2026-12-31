import { sourceInfo, openSource, taskLocation, filePath } from "./sourceLinks";
import { Artwork, illustrated } from "./art";
import * as L from "./icons";
import {
  apps,
  active,
  S,
  taskVisible,
  linkedStep,
  revealStep,
  openFile,
  show,
  create,
  list,
  names,
  day,
  rename,
  patch,
  item,
  toast,
  add,
  ui,
} from "./model";
import { download, pick, ingest } from "./storage";
export function I({ n, size = 17, ...rest }) {
  const C = L[n] || L.File;
  return <C size={size} strokeWidth={1.85} {...rest} />;
}
export function B({ n, t, fn, children, c = "", ...p }) {
  return (
    <button
      type="button"
      className={"btn " + c}
      onClick={fn}
      title={t}
      aria-label={t}
      {...p}
    >
      {n && <I n={n} />}
      {children}
    </button>
  );
}
export function Brand() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="40 40 176 176"
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M52 75C52 55 63 48 78 48H82C92 48 98 52 105 61L159 131V70C159 57 169 48 181 48C194 48 204 57 204 70V181C204 200 193 208 179 208H174C164 208 158 204 151 195L97 125V186C97 199 87 208 75 208C62 208 52 199 52 186Z" />
    </svg>
  );
}
export function Icon({ id, size = 48, hue }) {
  const [title, g, a, b] = apps[id] || apps.files;
  const folder = ["folder", "violet"].includes(id);
  return (
    <span
      className={
        "icon " +
        (id === "notebook" ? "academia" : id) +
        (illustrated.includes(id) ? " appTile" : "")
      }
      aria-hidden="true"
      style={{
        "--a": a,
        "--b": b,
        filter:
          folder && Number.isFinite(hue)
            ? `hue-rotate(${hue - 202}deg) drop-shadow(0 3px 5px #0013334d)`
            : undefined,
        width: size,
        height: size,
        fontSize: size,
      }}
    >
      {illustrated.includes(id) ? (
        <Artwork
          id={id}
          full={id === "bin" && S.items.some((i) => i.deleted)}
        />
      ) : folder ? (
        <svg width="100%" viewBox="0 0 64 60">
          <defs>
            <linearGradient id={id} x2="0" y2="1">
              <stop stopColor="#9ae7ff" />
              <stop offset="1" stopColor="#239ffa" />
            </linearGradient>
          </defs>
          <path
            d="M2 12Q2 6 8 6H22Q25 6 31 12H56Q62 12 62 18V49H2Z"
            fill="#118bde"
            stroke="#7ce3ff"
          />
          <rect x="5" y="16" width="54" height="21" rx="2" fill="#efffff" />
          <rect
            x="1"
            y="19"
            width="62"
            height="36"
            rx="5"
            fill={"url(#" + id + ")"}
            stroke="#cef8ff"
            strokeWidth=".8"
          />
        </svg>
      ) : (
        <I n={g} size={"68%"} strokeWidth={id === "settings" ? 2.5 : 2.2} />
      )}
    </span>
  );
}
export function FIcon({ i, size = 36 }) {
  return <Icon id={i.violet ? "violet" : i.type} size={size} hue={i.hue} />;
}
export function Empty({ id, children, action }) {
  return (
    <div className="empty">
      <Icon id={id} size={58} />
      <h3>{children}</h3>
      {action}
    </div>
  );
}
export const newDoc = (id) =>
  id === "paper" ? pick((f) => ingest(f, "", true), ".pdf,.pptx") : create(id);
const trigger = () =>
  document.querySelector(".win.front .docPick[data-document-picker]");
export function openDocuments(node = trigger()) {
  if (!node || S.dialog || !node.getClientRects().length) return false;
  const owner = node.closest(".win")?.dataset.app;
  if (owner !== active()) return false;
  const r = node.getBoundingClientRect();
  ui({
    overlay: "documents",
    docAnchor: {
      owner,
      reference: node.hasAttribute("data-reference-picker"),
      left: r.left,
      bottom: r.bottom,
      top: r.top,
    },
  });
  return true;
}
export const documentPickerEvents = {
  "aria-haspopup": "dialog",
  onMouseDown(e) {
    if (e.button === 0 && openDocuments(e.currentTarget)) e.preventDefault();
  },
  onKeyDown(e) {
    if (
      !e.nativeEvent.isComposing &&
      ["Enter", " ", "ArrowUp", "ArrowDown", "F4"].includes(e.key) &&
      openDocuments(e.currentTarget)
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
};
export function SelectDoc({ w }) {
  const current = item(w.file);
  return (
    <>
      <select
        className="docPick"
        data-document-picker=""
        aria-keyshortcuts="Control+O"
        {...documentPickerEvents}
        aria-label="选择文件"
        title={current ? current.name + " · " + filePath(current) : "选择文件"}
        value={current?.id || ""}
        onChange={(e) => openFile(e.target.value)}
      >
        {!current && (
          <option value="" disabled>
            {w.id === "paper" ? "导入论文或课件" : "选择" + names[w.id]}
          </option>
        )}
        {list(w.id).map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
      <B n="Plus" t={"新建" + names[w.id]} fn={() => newDoc(w.id)} />
    </>
  );
}
export function Actions({ i }) {
  return (
    <>
      <B n="Pencil" t="重命名" fn={() => rename(i)} />
      <B n="Download" t="导出" fn={() => download(i)} />
      <B n="Sparkles" t="询问 AI" fn={() => attach(i)} />
    </>
  );
}
export function attach(i, text) {
  show("ai", "", { refId: i?.id, context: text || "", stamp: Date.now() });
}
export function toBoard(i, text) {
  const id = list("board")[0]?.id || add("board", "灵感画布");
  const b = item(id),
    nodes = b.nodes || [],
    last = nodes.at(-1);
  const x = last ? last.x + 255 : 64,
    y = last?.y || 64;
  window.dispatchEvent(new CustomEvent("nexus-before-card", { detail: id }));
  patch(id, {
    nodes: [
      ...nodes,
      {
        id: crypto.randomUUID(),
        x,
        y,
        text,
        color: nodes.length % 5,
        source: i.id,
        sourcePage: i.type === "paper" ? i.page || 1 : null,
      },
    ],
    view: { x: 130 - x, y: 115 - y, z: 1 },
  });
  openFile(id);
}
export async function original(id) {
  const e = await window.desktop("open", id);
  if (e) toast(e);
}
export function Todo({ t, change, del }) {
  return (
    <div className={"line todo " + (t.done ? "done" : "")}>
      <button className="check" onClick={change} aria-label="切换任务">
        {t.done && <I n="Check" size={13} />}
      </button>
      <span className="ell flex">{t.name}</span>
      {linkedStep(t) && (
        <B n="ArrowUpRight" t="查看项目任务" fn={() => revealStep(t)} />
      )}
      {t.source && sourceInfo(t.source) && (
        <B
          n="ArrowUpRight"
          t="打开待办来源"
          fn={() => openSource(taskLocation(t))}
        />
      )}
      {del && <B n="X" t="删除" fn={del} />}
    </div>
  );
}
export function Month({ v, on, offset, setOffset, compact = false }) {
  const d = new Date(),
    m = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  return (
    <div className="month">
      <div className="line">
        <button
          className="flex"
          onClick={() => {
            setOffset(0);
            on(day());
          }}
        >
          {!compact && m.getFullYear() + "年 "}
          {m.getMonth() + 1}月
        </button>
        <B n="ChevronLeft" t="上个月" fn={() => setOffset(offset - 1)} />
        <B n="ChevronRight" t="下个月" fn={() => setOffset(offset + 1)} />
      </div>
      <div className="dates">
        {"一二三四五六日".split("").map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from(
          {
            length:
              Math.ceil(
                (((m.getDay() + 6) % 7) +
                  new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()) /
                  7,
              ) * 7,
          },
          (_, i) => {
            const d = new Date(
                m.getFullYear(),
                m.getMonth(),
                1 + i - ((m.getDay() + 6) % 7),
              ),
              id = day(d);
            return (
              <button
                key={i}
                onClick={() => on(id)}
                className={
                  (v === id ? "chosen " : id === day() ? "today " : "") +
                  (m.getMonth() !== d.getMonth() ? "out " : "") +
                  (S.tasks.some(
                    (t) => !t.done && t.date === id && taskVisible(t),
                  )
                    ? "event"
                    : "")
                }
              >
                {d.getDate()}
              </button>
            );
          },
        )}
      </div>
    </div>
  );
}
