import { useState } from "react";
import { openFile, add, toast, live, item } from "./model";
import { pick, blob, saveAs, ingest } from "./storage";
import { B, I } from "./ui";

export async function docText(file) {
  const zip = await (await import("jszip")).default.loadAsync(file);
  const doc = zip.file("word/document.xml");
  if (!doc) throw Error("文件中没有 Word 正文");
  const xml = new DOMParser().parseFromString(
    await doc.async("string"),
    "application/xml",
  );
  if (xml.querySelector("parsererror")) throw Error("无法解析 Word 正文");
  return Array.from(xml.getElementsByTagNameNS("*", "p"), (p) =>
    Array.from(p.getElementsByTagNameNS("*", "t"), (s) => s.textContent).join(
      "",
    ),
  ).join("\n\n");
}
function pageIndices(t, count) {
  if (!t.trim()) return Array.from({ length: count }, (_, i) => i);
  return t
    .replaceAll("，", ",")
    .split(",")
    .flatMap((part) => {
      const a = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!a) throw Error("页码格式示例：1, 3-5");
      const first = Number(a[1]),
        last = Number(a[2] || first);
      if (first < 1 || last > count || first > last)
        throw Error("页码范围无效，文档共 " + count + " 页");
      return Array.from({ length: last - first + 1 }, (_, i) => first + i - 1);
    });
}
export function Conversion({ word }) {
  const [files, set] = useState([]),
    [working, busy] = useState(false),
    [name, title] = useState("合并文档");
  const append = (items) =>
    set((prev) => [...prev, ...items.map((file) => ({ file, pages: "" }))]);
  const existing = live().filter(
    (i) => i.type === "paper" || /^image\/(png|jpeg)$/.test(i.mime),
  );
  function reorder(k) {
    const next = files.slice();
    next.splice(k - 1, 0, ...next.splice(k, 1));
    set(next);
  }
  async function build(inside) {
    busy(true);
    try {
      const { PDFDocument } = await import("pdf-lib"),
        out = await PDFDocument.create();
      for (const { file, pages } of files) {
        const data = await file.arrayBuffer();
        if (/\.pdf$/i.test(file.name)) {
          const source = await PDFDocument.load(data);
          const copied = await out.copyPages(
            source,
            pageIndices(pages, source.getPageCount()),
          );
          copied.forEach((p) => out.addPage(p));
        } else {
          const img = await (/\.png$/i.test(file.name)
            ? out.embedPng(data)
            : out.embedJpg(data));
          const page = out.addPage([img.width, img.height]);
          page.drawImage(img, {
            x: 0,
            y: 0,
            width: img.width,
            height: img.height,
          });
        }
      }
      const result = new File(
        [await out.save()],
        (name.trim() || "合并文档").replace(/\.pdf$/i, "") + ".pdf",
        { type: "application/pdf" },
      );
      if (inside) await ingest([result], "", true);
      else saveAs(result, result.name);
    } catch (e) {
      toast("无法生成 PDF · " + e.message);
    } finally {
      busy(false);
    }
  }
  if (word)
    return (
      <>
        <p>
          提取 DOCX
          的正文和表格文字，转为可检索、可编辑的本地笔记。图片、样式、脚注与批注不会导入。
        </p>
        <button
          className="drop"
          onClick={() =>
            pick(
              async ([f]) =>
                openFile(
                  add("notes", f.name.replace(/\.docx$/i, ""), "", {
                    text: await docText(f),
                  }),
                ),
              ".docx",
              false,
            )
          }
        >
          <I n="FileText" size={42} />
          <p>选择 Word 文档</p>
        </button>
      </>
    );
  return (
    <>
      <p>按列表顺序合并 PDF、PNG 和 JPEG，也可以只提取一份 PDF 中的指定页。</p>
      <div className="line">
        <B n="Plus" c="primary" fn={() => pick(append, ".pdf,.png,.jpg,.jpeg")}>
          选择文件
        </B>
        <select
          className="flex"
          value=""
          onChange={async (e) => {
            const i = item(e.target.value);
            append([new File([await blob(i.id)], i.name)]);
          }}
        >
          <option value="" disabled>
            从资料库添加
          </option>
          {existing.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex scroll">
        {files.map(({ file, pages }, k) => (
          <div key={k} className="line pref">
            <B n="ArrowUp" t="向上移动" disabled={!k} fn={() => reorder(k)} />
            <span className="ell flex">{file.name}</span>
            {/\.pdf$/i.test(file.name) && (
              <input
                style={{ width: "40%" }}
                value={pages}
                onChange={(e) =>
                  set(
                    files.map((f, j) =>
                      k === j ? { ...f, pages: e.target.value } : f,
                    ),
                  )
                }
                placeholder="全部页，或 1,3-5"
              />
            )}
            <B n="X" t="移除" fn={() => set(files.filter((_, j) => k !== j))} />
          </div>
        ))}
      </div>
      <div className="line">
        <input
          className="flex"
          value={name}
          onChange={(e) => title(e.target.value)}
        />
        .pdf
        <B
          n="Download"
          disabled={!files.length || working}
          fn={() => build(false)}
        >
          导出
        </B>
        <B
          c="primary"
          disabled={!files.length || working}
          fn={() => build(true)}
        >
          存到论文库
        </B>
      </div>
    </>
  );
}
