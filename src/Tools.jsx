import { useState, useRef, useEffect } from "react";
import { live, toast, windowPatch } from "./model";
import { I, B, FIcon } from "./ui";
import { pick, saveAs, blob } from "./storage";
import { Conversion } from "./conversion";
import { Markdown } from "./library";
export function Tools({ w }) {
  const [mode, change] = useState(0),
    [drafts, writeDraft] = useState({ 1: "", 2: "" }),
    [file, choose] = useState(),
    [format, fmt] = useState("png"),
    [quality, qualitySet] = useState(0.9),
    [error, fail] = useState(""),
    [output, out] = useState("");
  const value = drafts[mode] || "";
  const set = (v) => {
    writeDraft((prev) => ({ ...prev, [mode]: v }));
    if (mode === 1) {
      out("");
      fail("");
    }
  };
  const [search, filter] = useState("");
  const filterBox = useRef(null);
  const [preview, showPreview] = useState("");
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    showPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const pickTool = (k) => {
    change(k);
    if (w.w < 590) windowPatch("tools", { compactSidebar: false });
  };
  const tools = [
    "图片转换",
    "文本与 JSON",
    "Markdown",
    "ZIP 打包",
    "PDF 合并与提取",
    "Word 转笔记",
  ];
  async function convert() {
    if (!file) return;
    try {
      const image = await createImageBitmap(file),
        c = document.createElement("canvas");
      c.width = image.width;
      c.height = image.height;
      const ctx = c.getContext("2d");
      if (format === "jpeg") {
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, c.width, c.height);
      }
      ctx.drawImage(image, 0, 0);
      image.close();
      c.toBlob(
        (b) =>
          b
            ? saveAs(b, file.name.replace(/\.[^.]+$/, "") + "." + format)
            : toast("转换失败"),
        "image/" + format,
        quality,
      );
    } catch {
      toast("无法解析这张图片");
    }
  }
  const process = (fn) => {
    try {
      out(fn(value));
      fail("");
    } catch (e) {
      out("");
      fail(e.message);
    }
  };
  const files = live().filter((i) => i.type !== "folder");
  const [ids, select] = useState([]);
  const filtered = files.filter((f) =>
    f.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const chosen = files.filter((f) => ids.includes(f.id));
  const all = filtered.length > 0 && filtered.every((f) => ids.includes(f.id));
  function toggleAll() {
    const visible = new Set(filtered.map((f) => f.id));
    select(
      all
        ? ids.filter((id) => !visible.has(id))
        : [...new Set([...ids, ...visible])],
    );
  }
  async function zip() {
    const Z = (await import("jszip")).default,
      z = new Z();
    for (const i of chosen) {
      let name =
        i.name.replace(/[\\/:*?"<>|]/g, "_") +
        (i.binary
          ? ""
          : i.type === "studio"
            ? ".html"
            : i.type === "notes"
              ? ".txt"
              : ".json");
      while (z.file(name)) name = "副本-" + name;
      z.file(
        name,
        i.binary
          ? await blob(i.id)
          : i.type === "studio"
            ? i.code || ""
            : i.type === "notes"
              ? i.text
              : JSON.stringify(i),
      );
    }
    saveAs(
      await z.generateAsync({ type: "blob", compression: "DEFLATE" }),
      "Nexus.zip",
    );
  }
  return (
    <div
      className="split toolBrowser"
      onKeyDown={(e) => {
        if (
          e.ctrlKey &&
          e.code === "KeyF" &&
          mode === 3 &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          filterBox.current?.focus();
          filterBox.current?.select();
        }
      }}
    >
      <aside className="side" aria-label="转换工具">
        {tools.map((t, k) => (
          <B
            key={k}
            n={
              ["Image", "Braces", "FileText", "Archive", "Files", "FileText"][k]
            }
            c={mode === k ? "sel" : ""}
            aria-current={mode === k ? "page" : undefined}
            fn={() => pickTool(k)}
          >
            {t}
          </B>
        ))}
      </aside>
      <div className="flex col toolSheet">
        <div className="toolTop line">
          <h2 className="flex ell">{tools[mode]}</h2>
          {mode === 3 && <small>已选 {chosen.length} 项</small>}
        </div>
        <div className="flex scroll col toolBody" data-mode={mode}>
          {mode >= 4 ? (
            <Conversion word={mode === 5} />
          ) : mode === 0 ? (
            <>
              <button
                className="drop"
                onClick={() => pick(([f]) => choose(f), "image/*", false)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = "copy";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const first = e.dataTransfer.files[0];
                  if (first?.type.startsWith("image/")) choose(first);
                  else toast("请拖入一张图片");
                }}
              >
                {file && preview ? (
                  <img
                    className="fileProof"
                    src={preview}
                    alt=""
                    onError={() => {
                      toast("无法预览这张图片");
                      choose(null);
                    }}
                  />
                ) : (
                  <I n="ImagePlus" size={35} />
                )}
                <p className="ell">{file?.name || "点击选择或拖入图片"}</p>
                {file && <small>点击替换</small>}
              </button>
              <div className="line toolOptions">
                输出格式
                <select
                  aria-label="输出格式"
                  value={format}
                  onChange={(e) => fmt(e.target.value)}
                >
                  {["png", "jpeg", "webp"].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
                {format !== "png" && (
                  <>
                    质量
                    <input
                      type="range"
                      aria-label="质量"
                      min=".1"
                      max="1"
                      step=".05"
                      value={quality}
                      onChange={(e) => qualitySet(+e.target.value)}
                    />
                    {Math.round(quality * 100)}%
                  </>
                )}
                <div className="flex" />
                <B c="primary" n="Download" disabled={!file} fn={convert}>
                  转换并保存
                </B>
              </div>
            </>
          ) : mode === 3 ? (
            <>
              <div className="line toolFilters">
                <label className="line flex">
                  <I n="Search" size={15} />
                  <input
                    className="flex"
                    placeholder="按文件名筛选"
                    type="search"
                    aria-label="筛选打包文件"
                    ref={filterBox}
                    value={search}
                    onChange={(e) => filter(e.target.value)}
                  />
                </label>
                <B disabled={!filtered.length} fn={toggleAll}>
                  {all ? "取消全选" : "全选"}
                </B>
              </div>
              <div className="scroll flex packItems">
                {!filtered.length && (
                  <div className="empty">
                    {search ? "没有匹配的文件" : "还没有可以打包的文件"}
                  </div>
                )}
                {filtered.map((i) => (
                  <label className="line pref" key={i.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(i.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...ids, i.id]
                            : ids.filter((v) => v !== i.id),
                        )
                      }
                    />
                    <FIcon i={i} size={23} />
                    <span className="ell">{i.name}</span>
                  </label>
                ))}
              </div>
              <div className="line packExport">
                <small className="flex">
                  {search
                    ? "筛选结果 " + filtered.length + " 项，保留其他已选文件"
                    : "共 " + files.length + " 个文件"}
                </small>
                <B
                  c="primary"
                  n="Download"
                  disabled={!chosen.length}
                  fn={() => zip().catch((e) => toast("打包失败，" + e.message))}
                >
                  导出 ZIP
                </B>
              </div>
            </>
          ) : (
            <>
              <div className="bar textActions">
                <B
                  n="Upload"
                  fn={() =>
                    pick(
                      async ([f]) => set(await f.text()),
                      ".json,.md,.txt",
                      false,
                    )
                  }
                >
                  打开文本
                </B>
                {mode === 1 ? (
                  <>
                    <B
                      fn={() =>
                        process((v) => JSON.stringify(JSON.parse(v), null, 2))
                      }
                    >
                      美化 JSON
                    </B>
                    <B fn={() => process((v) => JSON.stringify(JSON.parse(v)))}>
                      压缩
                    </B>
                    <B fn={() => process(encodeURIComponent)}>URL 编码</B>
                    <B fn={() => process(decodeURIComponent)}>解码</B>
                    <B
                      n="Copy"
                      t="复制结果"
                      disabled={!output}
                      fn={async () => {
                        try {
                          await navigator.clipboard.writeText(output);
                          toast("已复制结果");
                        } catch {
                          toast("请选中结果后复制");
                        }
                      }}
                    />
                    <B
                      disabled={!output}
                      fn={() => saveAs(output, "output.txt")}
                    >
                      保存
                    </B>
                  </>
                ) : (
                  <B
                    c="primary"
                    fn={() =>
                      saveAs(
                        '<!doctype html><meta charset="utf-8">' +
                          document.querySelector(".mdOutput").innerHTML,
                        "document.html",
                      )
                    }
                  >
                    导出 HTML
                  </B>
                )}
              </div>
              <div className="split flex textWork">
                <textarea
                  value={value}
                  className="flex write"
                  aria-label={mode === 1 ? "输入文本" : "输入 Markdown"}
                  placeholder={
                    mode === 1 ? "在此输入文本…" : "在此输入 Markdown…"
                  }
                  onChange={(e) => set(e.target.value)}
                />
                {mode === 1 ? (
                  <textarea
                    className="flex write"
                    readOnly
                    aria-label="处理结果"
                    aria-invalid={!!error}
                    placeholder="处理结果"
                    value={error || output}
                  />
                ) : (
                  <div className="flex scroll mdOutput">
                    <Markdown text={value} />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
