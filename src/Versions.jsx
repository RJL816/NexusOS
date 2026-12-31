import { useState, useRef, useEffect } from "react";
import {
  History,
  Plus,
  X,
  RotateCcw,
  Trash2,
  Check,
  ArrowDownToLine,
} from "lucide-react";
import { S, active, item, patch, trashed, uid, toast } from "./model";
import { saveAs } from "./storage";
import "./versions.css";

const sections = {
  manuscript: "论文草稿",
  latex: "LaTeX",
  meetingSlides: "组会汇报",
  text: "笔记",
};
function display(value) {
  return Array.isArray(value)
    ? value
        .map((s, n) =>
          [
            "第 " + (n + 1) + " 页　" + s.title,
            s.body,
            ...(Array.isArray(s.rows)
              ? s.rows
                  .filter(Boolean)
                  .map((r) =>
                    [
                      r.name,
                      r.n != null ? "n = " + r.n : "",
                      r.stats,
                      r.deltaText,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  )
              : []),
          ].join("\n"),
        )
        .join("\n\n")
    : value;
}
const valid = (field, value) =>
  field === "meetingSlides"
    ? Array.isArray(value) &&
      value.every(
        (s) => s && typeof s.title === "string" && typeof s.body === "string",
      )
    : typeof value === "string";
function history(doc, field) {
  const rows = doc.versions?.[field];
  return Array.isArray(rows)
    ? rows
        .filter(
          (r) =>
            r &&
            typeof r.id === "string" &&
            Number.isFinite(r.at) &&
            valid(field, r.value),
        )
        .slice(0, 12)
    : [];
}
const equal = (a, b) =>
  Array.isArray(a) ? JSON.stringify(a) === JSON.stringify(b) : a === b;
export function snapshot(doc, field, value, label) {
  const before = history(doc, field);
  if (
    before.length &&
    equal(before[0].value, value) &&
    before[0].label === label
  )
    return doc.versions;
  return {
    ...doc.versions,
    [field]: [{ id: uid(), label, at: Date.now(), value }, ...before].slice(
      0,
      12,
    ),
  };
}
export function saveWithUndo(doc, field, current, next, label) {
  const live = item(doc.id);
  if (!live || trashed(live)) return;
  patch(doc.id, {
    [field]: next,
    versions: snapshot(live, field, current, label),
  });
}
function VersionSheet({ doc, field, value, onRestored, close }) {
  const ref = useRef(null),
    input = useRef(null);
  const [label, rename] = useState(""),
    [chosen, choose] = useState(null),
    [comparing, compare] = useState(false),
    [remove, confirm] = useState(false);
  const versions = history(doc, field);
  const selected = versions.find((r) => r.id === chosen) || versions[0];
  const caption = sections[field],
    formatted = display(value);
  const shown = selected && !comparing ? display(selected.value) : formatted;
  const same = selected && equal(selected.value, value);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    input.current?.focus();
    return () => el.close();
  }, []);
  function create(e) {
    e.preventDefault();
    const live = item(doc.id);
    const next = snapshot(live, field, value, label.trim() || "手动保存");
    patch(doc.id, { versions: next });
    rename("");
    choose(next[field][0].id);
    compare(false);
    confirm(false);
  }
  function restore() {
    const live = item(doc.id);
    if (!live || trashed(live) || !selected || same) return;
    saveWithUndo(live, field, value, selected.value, "恢复前");
    onRestored?.();
    close();
    toast("已恢复" + caption + "，替换前的内容已保留");
  }
  function erase() {
    if (!remove) return confirm(true);
    patch(doc.id, {
      versions: {
        ...doc.versions,
        [field]: versions.filter((r) => r.id !== selected.id),
      },
    });
    choose(null);
    compare(false);
    confirm(false);
  }
  function download() {
    const ext = field === "latex" ? ".tex" : ".md";
    saveAs(
      display(selected.value),
      doc.name +
        " · " +
        caption +
        " " +
        new Date(selected.at).toISOString().slice(0, 10) +
        ext,
      "text/plain",
    );
  }
  return (
    <dialog
      className="versions"
      aria-label={caption + "版本历史"}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          close();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="verHead">
          <History size={18} />
          <strong>{caption}版本</strong>
          <span className="flex ell">{doc.name}</span>
          <button onClick={close} aria-label="关闭版本历史">
            <X size={17} />
          </button>
        </div>
        <form onSubmit={create}>
          <input
            className="flex"
            ref={input}
            maxLength={66}
            placeholder="版本名称（可选）"
            aria-label="版本名称"
            value={label}
            onChange={(e) => rename(e.target.value)}
          />
          <button className="verPrimary" type="submit">
            <Plus size={15} />
            保存当前版本
          </button>
        </form>
        <div className="verSplit">
          <nav aria-label="保存的版本">
            {versions.length ? (
              versions.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    choose(r.id);
                    compare(false);
                    confirm(false);
                  }}
                  aria-current={r === selected ? "true" : undefined}
                >
                  <strong className="ell">{r.label}</strong>
                  <small>
                    {new Date(r.at).toLocaleString("zh-CN", {
                      month: "numeric",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false,
                    })}
                  </small>
                </button>
              ))
            ) : (
              <small>还没有保存的版本</small>
            )}
          </nav>
          <div className="verText">
            <div>
              <strong>
                {selected && !comparing ? "历史内容" : "当前内容"}
              </strong>
              <small className="flex">{shown.length} 字符</small>
              {selected && !same && (
                <button onClick={() => compare(!comparing)}>
                  {comparing ? "查看历史内容" : "对照当前内容"}
                </button>
              )}
              {same && (
                <small>
                  <Check size={13} />
                  与当前相同
                </small>
              )}
            </div>
            <pre key={(selected?.id || "current") + comparing}>
              {shown || "（空白）"}
            </pre>
          </div>
        </div>
        <div className="verFoot">
          <small className="flex">
            每份文档保留最近 12 个版本。恢复前会保存当前内容。
          </small>
          {selected && (
            <>
              <button
                title={
                  field === "meetingSlides" ? "导出汇报文字" : "导出此版本"
                }
                aria-label="导出历史版本"
                onClick={download}
              >
                <ArrowDownToLine size={16} />
              </button>
              <button
                className="verDelete"
                aria-label="删除历史版本"
                title="删除此版本"
                onClick={erase}
              >
                <Trash2 size={15} />
                {remove && "确认删除"}
              </button>
              <button
                disabled={same || comparing}
                onClick={restore}
                className="verPrimary"
              >
                <RotateCcw size={15} />
                恢复此版本
              </button>
            </>
          )}
        </div>
      </section>
    </dialog>
  );
}
export function useSaveVersion(doc, field, value) {
  const state = useRef();
  state.current = { doc, field, value };
  useEffect(() => {
    const onKey = (e) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== "s" ||
        S.dialog ||
        S.overlay ||
        document.querySelector("dialog[open]")
      )
        return;
      const { doc, field, value } = state.current;
      if (!doc || active() !== doc.type || !valid(field, value)) return;
      const current = item(doc.id);
      if (!current || trashed(current)) return;
      e.preventDefault();
      if (equal(history(current, field)[0]?.value, value))
        return toast("已是最新版本");
      patch(current.id, {
        versions: snapshot(current, field, value, "手动保存"),
      });
      toast("已保存" + sections[field] + "版本");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
export function Versions({ doc, field, value, onRestored, compact = false }) {
  useSaveVersion(field === "text" ? null : doc, field, value);
  const [open, toggle] = useState(false);
  return (
    <>
      <button
        type="button"
        className="verTrigger"
        title="版本历史"
        aria-label="版本历史"
        onClick={() => toggle(true)}
      >
        <History size={15} />
        {!compact && "版本"}
      </button>
      {open && (
        <VersionSheet
          key={doc.id}
          doc={doc}
          field={field}
          value={value}
          onRestored={onRestored}
          close={() => toggle(false)}
        />
      )}
    </>
  );
}
