import { Columns2, FileText, ChevronRight } from "lucide-react";
import {
  S,
  add,
  item,
  live,
  patch,
  show,
  toast,
  trashed,
  windowPatch,
} from "./model";
import { B } from "./ui";
import "./handout.css";

function linkedPages(note) {
  return Array.isArray(note.handoutPages)
    ? note.handoutPages.filter((n) => Number.isInteger(n) && n > 0)
    : [];
}
function pair(sourceId, noteId, focus) {
  const paper = { max: false, tile: "left" },
    notes = { max: false, tile: "right" };
  if (focus === "paper") {
    windowPatch("notes", notes);
    show("paper", sourceId, paper);
  } else {
    windowPatch("paper", paper);
    show("notes", noteId, notes);
  }
}

// Keep the reference independent of filenames and the extracted page text.
// Notes survive even when the source has been removed from the library.
export function HandoutLinks({ note }) {
  const source = item(note.handoutId);
  if (source?.type !== "paper" || trashed(source)) return null;
  const pages = linkedPages(note);
  function jump(page) {
    if (page) patch(source.id, { page });
    pair(source.id, note.id, "paper");
  }
  return (
    <div className="handoutLinks">
      <button
        className="jumpSource"
        title={"并排打开 " + source.name}
        onClick={() => jump(null)}
      >
        <FileText size={14} />
        <span className="ell">{source.name}</span>
        <ChevronRight size={13} />
      </button>
      {pages.length > 0 && (
        <div className="jumpPages">
          {pages.map((page) => (
            <button
              className={source.page === page ? "atPage" : ""}
              key={page}
              title={"返回课件第 " + page + " 页"}
              onClick={() => jump(page)}
            >
              第 {page} 页
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function pairNote(i, clip) {
  const base = i.name.replace(/\.(?:pptx|pdf)$/i, "");
  const old = live().find((n) => n.type === "notes" && n.handoutId === i.id);
  const id =
    old?.id ||
    add("notes", base + " · 课堂笔记", i.parent, {
      text: "# " + base + "\n\n",
      handoutId: i.id,
    });
  if (clip) {
    const note = item(id);
    const pages = linkedPages(note);
    const page = clip.page;
    const selection = clip.text.trim().slice(0, 12000);
    const quote = selection
      .split(/\r?\n/)
      .map((line) => "> " + line)
      .join("\n");
    const excerpt = "## 第 " + page + " 页" + (selection ? "\n\n" + quote : "");
    const duplicate =
      pages.includes(page) &&
      (!selection || (note.text + "\n").includes(excerpt + "\n"));
    if (!duplicate)
      patch(id, {
        text: note.text.trimEnd() + "\n\n" + excerpt + "\n\n",
        handoutPages: pages.includes(page) ? pages : [...pages, page],
      });
    if (duplicate) toast("本页内容已记入笔记");
    else if (clip.text.trim().length > 12000)
      toast("已摘录前 12000 字，笔记中的页码可回到原文");
  }
  pair(i.id, id, "notes");
  if (clip)
    requestAnimationFrame(() => {
      const view = document.querySelector('[data-app="notes"] .noteBody');
      const field = view?.querySelector(".write");
      if (field && S.wins.some((w) => w.id === "notes" && w.file === id)) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(field.value.length, field.value.length);
        field.scrollTop = field.scrollHeight;
      }
      const read = view?.querySelector(".read");
      if (read) read.scrollTop = read.scrollHeight;
    });
}
export function PairButton({ i }) {
  return (
    <B c="handoutPair" t="并排记笔记" fn={() => pairNote(i)}>
      <Columns2 size={16} />
      <span>并排笔记</span>
    </B>
  );
}
