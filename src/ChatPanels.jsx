import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { B, FIcon, I } from "./ui";
import { filePath } from "./sourceLinks";
import { names } from "./model";

const normalize = (v) =>
  String(v || "")
    .normalize("NFKC")
    .toLowerCase();
const stamp = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
function excerpt(text, term) {
  const compact = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  const from = term ? Math.max(0, normalize(compact).indexOf(term) - 9) : 0;
  return (from ? "…" : "") + compact.slice(from, from + 110);
}

// Keep focus in search while navigating. Only draw visible rows, including
// when the user has several thousand files in the assistant's picker.
function SearchPanel({
  title,
  label,
  kind,
  items,
  value,
  setValue,
  onChoose,
  onClose,
  empty,
  render,
}) {
  const input = useRef(null),
    viewport = useRef(null);
  const [index, move] = useState(0);
  const [top, scroll] = useState(0);
  const row = 56;
  const n = items.length;
  const cursor = Math.min(index, n - 1);
  const start = Math.max(0, Math.floor(top / row) - 4);
  const id = "chat-results-" + kind;
  const [height, resize] = useState(640);
  useLayoutEffect(() => {
    const el = viewport.current;
    const observer = new ResizeObserver(() => resize(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  function select(next) {
    const box = viewport.current;
    move(next);
    if (next * row < box.scrollTop) box.scrollTop = next * row;
    else if ((next + 1) * row > box.scrollTop + box.clientHeight)
      box.scrollTop = (next + 1) * row - box.clientHeight;
    scroll(box.scrollTop);
  }
  function change(text) {
    setValue(text);
    select(0);
  }
  function key(e) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (value) {
        change("");
        input.current.focus();
      } else onClose();
      return;
    }
    if (e.target !== input.current || e.altKey || e.metaKey) return;
    const page = Math.max(1, Math.floor(height / row));
    const step = { ArrowDown: 1, ArrowUp: -1, PageUp: -page, PageDown: page }[
      e.key
    ];
    const end = ["Home", "End"].includes(e.key) && (!value || e.ctrlKey);
    if (!step && !end && e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    if (!n) return;
    if (e.key === "Enter") onChoose(items[cursor]);
    else
      select(
        end
          ? e.key === "Home"
            ? 0
            : n - 1
          : Math.abs(step) === 1
            ? (cursor + step + n) % n
            : Math.max(0, Math.min(n - 1, cursor + step)),
      );
  }
  const limit = Math.ceil(height / row) + 8;
  return (
    <section className="chatPane col flex" aria-label={title} onKeyDown={key}>
      <div className="line chatPaneHeader">
        <h3 className="flex">{title}</h3>
        <small>{n} 项</small>
        <B t={"关闭" + title} n="X" fn={onClose} />
      </div>
      <div className={kind + " chatResults col flex"}>
        <label className="line chatSearch">
          <I n="Search" size={15} />
          <input
            ref={input}
            autoFocus
            autoComplete="off"
            type="search"
            placeholder={label}
            aria-label={label}
            value={value}
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={
              cursor >= start && cursor < start + limit
                ? id + "-" + cursor
                : undefined
            }
            onChange={(e) => change(e.target.value)}
          />
          <kbd>Esc</kbd>
        </label>
        <div
          className="scroll flex"
          id={id}
          role="listbox"
          aria-label={title}
          ref={viewport}
          onScroll={(e) => scroll(e.currentTarget.scrollTop)}
        >
          {!!n && (
            <div style={{ height: n * row, paddingTop: start * row }}>
              {items.slice(start, start + limit).map((item, k) => {
                const i = k + start;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    id={id + "-" + i}
                    aria-selected={i === cursor}
                    aria-setsize={n}
                    aria-posinset={i + 1}
                    tabIndex={-1}
                    className="line chatResult"
                    style={{ height: row }}
                    onPointerMove={(e) => {
                      if (
                        e.pointerType === "mouse" &&
                        (e.movementX || e.movementY)
                      )
                        move(i);
                    }}
                    onClick={() => onChoose(item)}
                  >
                    {render(item)}
                  </button>
                );
              })}
            </div>
          )}
          {!n && <p className="chatEmpty">{value ? "没有匹配结果" : empty}</p>}
        </div>
      </div>
    </section>
  );
}

export function ChatHistory({
  groups,
  chat,
  thread,
  threadOf,
  onChoose,
  onClose,
}) {
  const [query, set] = useState("");
  const term = normalize(query.trim()).replace(/\s+/g, " ");
  const hits = useMemo(() => {
    const last = new Map();
    for (const message of chat) {
      const id = threadOf(message);
      if (
        !term ||
        normalize(message.content).replace(/\s+/g, " ").includes(term)
      )
        last.set(id, message);
    }
    return groups
      .filter((group) => last.has(group.id))
      .map((group) => ({ ...group, hit: last.get(group.id) }));
  }, [groups, chat, term, threadOf]);
  return (
    <SearchPanel
      title="历史对话"
      label="搜索标题、提问和回答"
      kind="chatHistory"
      value={query}
      setValue={set}
      items={hits}
      onChoose={(group) => onChoose(group.id, term ? group.hit : null, term)}
      onClose={onClose}
      empty="发送第一条消息后，对话会保存在本机。"
      render={(g) => (
        <>
          <I
            n="MessageCircle"
            fill={g.id === thread ? "var(--chrome-selected)" : "none"}
            size={18}
          />
          <div className="flex">
            <div className="line">
              <span className="ell flex" title={g.title}>
                {excerpt(g.title, term)}
              </span>
              <small>
                {g.at && Math.abs(g.at) <= 8640000000000000
                  ? stamp.format(g.at)
                  : ""}
              </small>
            </div>
            <div className="line chatDigest">
              <small className="flex ell">
                {g.hit.content === g.title
                  ? g.id === thread
                    ? "当前对话"
                    : "第一条提问"
                  : excerpt(g.hit.content, term).replace(/\*\*/g, "")}
              </small>
              <small>{g.count} 条</small>
            </div>
          </div>
        </>
      )}
    />
  );
}

export function ChatSources({ files, selected, onChoose, onClose }) {
  const [query, set] = useState("");
  const entries = useMemo(
    () =>
      files
        .map((f) => {
          const subtitle = (names[f.type] || "文件") + " · " + filePath(f);
          return {
            id: f.id,
            f,
            subtitle,
            key: normalize(f.name + " " + subtitle),
          };
        })
        .sort((a, b) => (b.f.updated || 0) - (a.f.updated || 0)),
    [files],
  );
  const words = normalize(query.trim()).split(/\s+/);
  const hits = entries.filter((entry) =>
    words.every((word) => entry.key.includes(word)),
  );
  return (
    <SearchPanel
      title="附加资料"
      label="搜索资料名称、类型或路径"
      kind="chatSources"
      value={query}
      setValue={set}
      items={hits}
      onChoose={(entry) => onChoose(entry.id)}
      onClose={onClose}
      empty="还没有可附加的资料。"
      render={({ f, subtitle }) => (
        <>
          <FIcon i={f} size={30} />
          <div className="flex">
            <div className="ell" title={f.name}>
              {f.name}
            </div>
            <small className="chatDigest ell">{subtitle}</small>
          </div>
          {f.id === selected && <I n="Check" size={16} aria-label="当前附件" />}
        </>
      )}
    />
  );
}

export function ChatPreview({
  source,
  text,
  total,
  onClose,
  onChoose,
  onRemove,
}) {
  const box = useRef(null);
  useLayoutEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      className="chatPreview chatPane flex col"
      aria-label="预览附加文字"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="line chatPaneHeader">
        {source ? <FIcon i={source} size={26} /> : <I n="Quote" />}
        <h3 className="flex ell">{source?.name || "选中的文字"}</h3>
        <B t="关闭预览" n="X" fn={onClose} />
      </div>
      <p className="previewCount">
        {source && source.name === text
          ? "此资料仅有标题可附加。可在阅读器里选择正文再询问。"
          : text.length < total
            ? "附加前 " +
              text.length.toLocaleString() +
              " 个字符，共 " +
              total.toLocaleString() +
              " 个字符"
            : "附加文字 · " + text.length.toLocaleString() + " 个字符"}
      </p>
      <pre className="flex scroll" tabIndex={0} ref={box}>
        {text}
      </pre>
      <div className="line chatPreviewActions">
        <B t="移除此附件" n="Trash2" fn={onRemove}>
          移除
        </B>
        <span className="flex" />
        <B fn={onChoose}>更换资料</B>
        <B c="primary" fn={onClose}>
          完成
        </B>
      </div>
    </section>
  );
}

// Avoid modifying Markdown nodes or collapsing the user's text selection.
export function revealMatch(view, el, term) {
  const name = "nexus-chat-match";
  const walker = document.createTreeWalker(
    el.querySelector(".markdown") || el,
    NodeFilter.SHOW_TEXT,
  );
  let start = el.getBoundingClientRect(),
    range;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.data.toLowerCase().indexOf(term);
    if (at < 0 || at + term.length > node.length) continue;
    range = new Range();
    range.setStart(node, at);
    range.setEnd(node, at + term.length);
    start = range.getClientRects()[0] || start;
    break;
  }
  const visible = Math.min(start.height, view.clientHeight - 22);
  view.scrollTop +=
    start.top -
    view.getBoundingClientRect().top -
    (view.clientHeight - visible) / 2;
  if (range && CSS.highlights && window.Highlight)
    CSS.highlights.set(name, new Highlight(range));
  else el.dataset.chatHit = "";
  const clear = () => {
    CSS.highlights?.delete(name);
    delete el.dataset.chatHit;
  };
  const timer = setTimeout(clear, 3700);
  return () => {
    clearTimeout(timer);
    clear();
  };
}
