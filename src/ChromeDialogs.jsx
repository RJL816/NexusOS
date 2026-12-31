import { useRef, useState } from "react";
import { S, active, finish, ui, item, patch } from "./model";
import { B, I, Icon } from "./ui";

export function dismissDialog() {
  const field = document.querySelector(".systemDialog input");
  if (field && field.value !== field.defaultValue) {
    field.focus({ preventScroll: true });
    return;
  }
  finish(null);
}

export function Dialog() {
  const d = S.dialog;
  const entry = d.defaultValue !== null;
  const danger =
    !entry && /^(永久删除|删除|清空|清除|移除|丢弃|重置|放弃)/.test(d.title);
  const [valid, setValid] = useState(!entry || !!String(d.defaultValue).trim());
  const composition = useRef(false);
  const submit = (e) => {
    e.preventDefault();
    if (composition.current || !valid) return;
    const answer = entry ? e.currentTarget.elements.value.value.trim() : true;
    if (answer) finish(answer);
  };
  const icon =
    entry && d.title.includes("文件夹")
      ? "folder"
      : danger && /(删除|回收站)/.test(d.title)
        ? "bin"
        : active() || "files";
  return (
    <form
      className="dialog surface systemDialog"
      role={danger ? "alertdialog" : "dialog"}
      aria-modal="true"
      aria-labelledby="ask-title"
      aria-describedby={d.info ? "ask-detail" : undefined}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || composition.current)
          e.stopPropagation();
      }}
    >
      <div className="dialogMessage">
        <Icon id={icon} size={52} />
        <h3 id="ask-title">{d.title}</h3>
        {d.info && <p id="ask-detail">{d.info}</p>}
      </div>
      {entry && (
        <input
          name="value"
          autoFocus
          autoComplete="off"
          aria-labelledby="ask-title"
          defaultValue={d.defaultValue}
          onChange={(e) => setValid(!!e.target.value.trim())}
          onFocus={(e) => {
            if (!e.target.dataset.seen) {
              e.target.select();
              e.target.dataset.seen = "yes";
            }
          }}
          onCompositionStart={() => {
            composition.current = true;
          }}
          onCompositionEnd={() => {
            composition.current = false;
          }}
          required
        />
      )}
      <div className="line">
        <B autoFocus={!entry} fn={() => finish(null)}>
          取消
        </B>
        <button
          type="submit"
          disabled={!valid}
          className={"btn primary" + (danger ? " destructive" : "")}
        >
          确定
        </button>
      </div>
    </form>
  );
}

const groups = [
  [
    "常用操作",
    [
      ["搜索应用和资料", "Ctrl K"],
      ["打开助手", "Ctrl J"],
      ["设置", "Ctrl ,"],
      ["新建笔记", "Ctrl N"],
      ["新建 Python 笔记本", "Ctrl Shift N"],
      ["分享与关联", "Ctrl Shift L"],
      ["重新打开刚关闭的文档", "Ctrl Shift T"],
      ["显示键盘快捷键", "Ctrl Shift /"],
    ],
  ],
  [
    "窗口和桌面",
    [
      ["聚焦顶部菜单", "Ctrl F2"],
      ["聚焦程序坞", "Ctrl F3"],
      ["窗口总览", "Ctrl ↑"],
      ["切换窗口", "Ctrl Tab"],
      ["切换桌面", "Ctrl ← / →"],
      ["平铺至左侧或右侧", "Ctrl Alt ← / →"],
      ["最小化窗口", "Ctrl M"],
      ["关闭窗口", "Ctrl W"],
      ["显示桌面", "Ctrl Shift D"],
      ["切换程序坞自动隐藏", "Ctrl Alt D"],
      ["退出当前全屏", "Esc"],
    ],
  ],
  [
    "应用内",
    [
      ["显示或隐藏边栏", "Ctrl Shift S"],
      ["查找文档、课题或助手附件", "Ctrl O"],
      ["查找", "Ctrl F"],
      ["在文件列表快速查看", "Space"],
      ["在全局搜索中预览", "Ctrl Space"],
      ["查看搜索结果操作", "Alt Enter"],
      ["在文件中显示搜索结果", "Ctrl Enter"],
      ["运行当前代码单元", "Ctrl Enter"],
      ["运行并前往下一单元", "Shift Enter"],
    ],
  ],
];
export function KeyGuide() {
  const [text, set] = useState("");
  const words = text
    .trim()
    .toLowerCase()
    .split(/[\s+]+/);
  const results = groups
    .map(([title, rows]) => [
      title,
      rows.filter(([action, chord]) =>
        words.every((w) =>
          (title + " " + action + " " + chord).toLowerCase().includes(w),
        ),
      ),
    ])
    .filter(([, rows]) => rows.length);
  const close = () => ui({ overlay: "" });
  return (
    <section
      className="surface shortcutGuide col"
      role="dialog"
      aria-modal="true"
      aria-label="键盘快捷键"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape" && text) {
          e.stopPropagation();
          e.preventDefault();
          set("");
        }
        if (
          (e.key === "Escape" && !text) ||
          (e.shiftKey && e.ctrlKey && e.code === "Slash")
        ) {
          e.stopPropagation();
          e.preventDefault();
          close();
        }
      }}
    >
      <div className="line guideHeading">
        <h2 className="flex">键盘快捷键</h2>
        <B n="X" t="关闭" fn={close} />
      </div>
      <label className="line guideQuery">
        <I n="Search" size={16} />
        <input
          aria-label="搜索快捷键"
          autoFocus
          type="search"
          value={text}
          placeholder="搜索操作或按键"
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div key={text} className="scroll guideResults" tabIndex={0}>
        {results.map(([heading, rows]) => (
          <section key={heading}>
            <h3>{heading}</h3>
            <dl>
              {rows.map(([name, chord]) => (
                <div key={name} className="line">
                  <dt className="flex">{name}</dt>
                  <dd>
                    {chord
                      .split(" ")
                      .map((key, i) =>
                        key === "/" ? (
                          <span key={i}>/</span>
                        ) : (
                          <kbd key={i}>{key}</kbd>
                        ),
                      )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {!results.length && <div className="empty">没有匹配的快捷键</div>}
      </div>
    </section>
  );
}

const hues = [202, 258, 316, 355, 29, 48, 156, 179];
const colorNames = [
  "蓝色",
  "紫色",
  "粉色",
  "红色",
  "橙色",
  "黄色",
  "绿色",
  "青色",
];
export function FolderColor() {
  const f = item(S.target);
  const original = f?.hue ?? (f?.violet ? 258 : 202);
  const [view, preview] = useState(original);
  if (!f) return null;
  const choose = (h) => {
    patch(f.id, { hue: h });
    ui({ overlay: "" });
  };
  return (
    <section
      className="surface dialog systemDialog folderPalette"
      role="dialog"
      aria-modal="true"
      aria-labelledby="color-heading"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        const cells = [...e.currentTarget.querySelectorAll(".hues button")];
        const i = cells.indexOf(e.target);
        if (i < 0) return;
        const delta = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -4,
          ArrowDown: 4,
        }[e.key];
        if (delta) {
          e.preventDefault();
          e.stopPropagation();
          cells[(i + delta + cells.length) % cells.length].focus();
        }
      }}
    >
      <div className="dialogMessage">
        <Icon id="folder" size={69} hue={view} />
        <h3 className="ell" id="color-heading" title={f.name}>
          {f.name}
        </h3>
      </div>
      <div
        className="line hues"
        role="group"
        aria-label="文件夹颜色"
        onPointerLeave={() => preview(original)}
      >
        {hues.map((h, k) => (
          <button
            key={h}
            autoFocus={h === original}
            title={colorNames[k]}
            aria-label={colorNames[k]}
            aria-pressed={original === h}
            style={{ "--swatch": "hsl(" + h + " 80% 59%)" }}
            onFocus={() => preview(h)}
            onPointerEnter={() => preview(h)}
            onClick={() => choose(h)}
          >
            {h === original && <I n="Check" size={13} strokeWidth={3} />}
          </button>
        ))}
      </div>
      <button
        className="restoreHue"
        onClick={() => {
          patch(f.id, { hue: undefined });
          ui({ overlay: "" });
        }}
      >
        恢复默认颜色
      </button>
    </section>
  );
}
