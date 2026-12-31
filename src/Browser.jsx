import { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { S, list, active, update, add, openFile, show, toast } from "./model";
import { captureSource, sourceInfo } from "./sourceLinks";
import { parseCourse } from "./videoDirectory";
import { I, B } from "./ui";
import "./webChrome.css";

const quickSites = [
  {
    title: "arXiv",
    url: "https://arxiv.org/",
    icon: "FileText",
    color: "#b04742",
  },
  {
    title: "GitHub",
    url: "https://github.com/",
    icon: "CodeXml",
    color: "#424952",
  },
  {
    title: "Google Scholar",
    url: "https://scholar.google.com/",
    icon: "GraduationCap",
    color: "#296cd5",
  },
];
function host(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function recentSources() {
  const out = [],
    seen = new Set();
  for (const note of list("notes")) {
    if (!Array.isArray(note.sourceLinks)) continue;
    for (const source of note.sourceLinks) {
      if (!source?.url || seen.has(source.url)) continue;
      const details = sourceInfo(source);
      if (details?.type !== "browser") continue;
      out.push({
        url: source.url,
        title: details.title,
        from: note.id,
        name: note.name,
      });
      seen.add(source.url);
      if (out.length === 5) return out;
    }
  }
  return out;
}
function StartPage({
  go,
  back,
  bookmarks,
  fields,
  selected,
  matches,
  query,
  focusInput,
}) {
  const sources = useMemo(
    () => (S.cfg.rememberWork === false ? [] : recentSources()),
    [S.items, S.cfg.rememberWork],
  );
  const [all, expand] = useState(false);
  const tiles = (links, custom = false) => (
    <div className="webShortcuts">
      {links.map((b, k) => (
        <button
          key={b.url}
          type="button"
          title={b.title + " · " + b.url}
          onClick={() => go(b.url)}
          aria-current={query && k === selected ? "true" : undefined}
        >
          <span
            className="webTileMark"
            style={{ "--mark": b.color || "#307aa2" }}
          >
            {b.icon ? (
              <I n={b.icon} size={25} />
            ) : (
              host(b.url).charAt(0).toUpperCase() || "↗"
            )}
          </span>
          <span className="ell">{b.title || host(b.url)}</span>
          {custom && <small className="ell">{host(b.url)}</small>}
        </button>
      ))}
    </div>
  );
  return (
    <div className="scroll flex webStart">
      <div className="webStartInner">
        {back && (
          <button className="line webReturn" type="button" onClick={back}>
            <I n="ChevronLeft" size={15} />
            返回<span className="ell">{fields}</span>
          </button>
        )}
        {query ? (
          <>
            <h2>匹配的网址</h2>
            {matches.length ? (
              tiles(matches, true)
            ) : (
              <div className="webNoSites">输入网址或按 Enter 搜索网页</div>
            )}
          </>
        ) : (
          <>
            {bookmarks.length > 0 && (
              <>
                <div className="line savedHead">
                  <h2 className="flex">个人收藏</h2>
                  {bookmarks.length > 6 && (
                    <button
                      type="button"
                      aria-expanded={all}
                      onClick={() => expand(!all)}
                    >
                      {all ? "收起" : "显示全部 (" + bookmarks.length + ")"}
                    </button>
                  )}
                </div>
                {tiles(all ? bookmarks : bookmarks.slice(0, 6), true)}
              </>
            )}
            <h2>常用网站</h2>
            {tiles(quickSites)}
            {sources.length > 0 && (
              <section className="webSaved">
                <h2>来自笔记</h2>
                {sources.map(({ url, title, from, name }) => (
                  <div key={url} className="line">
                    <button
                      className="line flex"
                      title={url}
                      onClick={() => go(url)}
                    >
                      <I n="Link2" size={16} />
                      <span className="ell">{title}</span>
                      <small className="ell">{host(url)}</small>
                    </button>
                    <B
                      n="NotebookPen"
                      t={"打开笔记 · " + name}
                      fn={() => openFile(from)}
                    />
                  </div>
                ))}
              </section>
            )}
            <button className="webHint line" onClick={focusInput}>
              <I n="Search" size={14} />
              {window.desktop ? "定位到地址栏" : "在新标签页打开网址"}{" "}
              <kbd>Ctrl L</kbd>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function PageFind({ guest, field, close }) {
  const [text, set] = useState(""),
    [count, result] = useState(null);
  const request = useRef(0),
    last = useRef(""),
    timer = useRef(null);
  useLayoutEffect(() => {
    const web = guest.current;
    field.current.focus({ preventScroll: true });
    const receive = (e) => {
      if (e.result.requestId === request.current && e.result.finalUpdate)
        result([e.result.activeMatchOrdinal, e.result.matches]);
    };
    web.addEventListener("found-in-page", receive);
    return () => {
      web.removeEventListener("found-in-page", receive);
      try {
        web.stopFindInPage("clearSelection");
      } catch {}
    };
  }, []);
  const find = (forward = true) => {
    clearTimeout(timer.current);
    if (!text) return;
    try {
      // Electron starts a new search session with findNext=true.
      request.current = guest.current.findInPage(text, {
        forward,
        findNext: last.current !== text,
      });
      last.current = text;
    } catch {
      result([0, 0]);
    }
  };
  useEffect(() => {
    result(null);
    last.current = "";
    request.current = 0;
    if (!text) {
      try {
        guest.current.stopFindInPage("clearSelection");
      } catch {}
      return;
    }
    timer.current = setTimeout(find, 110);
    return () => clearTimeout(timer.current);
  }, [text]);
  return (
    <div className="line pageFind" role="search">
      <I n="Search" size={14} />
      <input
        ref={field}
        className="flex"
        value={text}
        aria-label="页内查找"
        placeholder="在此网页中查找"
        autoComplete="off"
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (
            !e.ctrlKey &&
            !e.altKey &&
            !e.metaKey &&
            ["Enter", "F3"].includes(e.key)
          ) {
            e.preventDefault();
            e.stopPropagation();
            find(!e.shiftKey);
          }
        }}
      />
      <span role="status">
        {count && (count[1] ? count[0] + " / " + count[1] : "无匹配")}
      </span>
      <B
        n="ArrowUp"
        t="上一处 (Shift + Enter)"
        disabled={!text || count?.[1] === 0}
        fn={() => find(false)}
      />
      <B
        n="ArrowDown"
        t="下一处 (Enter)"
        disabled={!text || count?.[1] === 0}
        fn={() => find()}
      />
      <B n="X" t="关闭查找 (Esc)" fn={close} />
    </div>
  );
}
function PageMenu({ actions }) {
  const [open, toggle] = useState(false);
  const wrap = useRef(null);
  function close(restore = false) {
    toggle(false);
    if (restore)
      wrap.current?.querySelector("button")?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    const dismiss = (e) => {
      if (!wrap.current?.contains(e.target)) close();
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);
  function nav(e) {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      e.preventDefault();
      close(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    move(e.key);
  }
  function move(key) {
    toggle(true);
    requestAnimationFrame(() => {
      if (!wrap.current) return;
      const items = [
          ...wrap.current.querySelectorAll('[role="menuitem"]:not(:disabled)'),
        ],
        index = items.indexOf(document.activeElement),
        n = items.length;
      const i =
        key === "Home"
          ? 0
          : key === "End"
            ? n - 1
            : key === "ArrowDown"
              ? (index + 1) % n
              : index <= 0
                ? n - 1
                : index - 1;
      items[i]?.focus({ preventScroll: true });
    });
  }
  return (
    <div className="webMore" ref={wrap} onKeyDown={nav}>
      <B
        n="Ellipsis"
        t="网页操作"
        aria-haspopup="menu"
        aria-expanded={open}
        fn={(e) => {
          if (!e.detail && !open) move("ArrowDown");
          else toggle(!open);
        }}
      />
      {open && (
        <div className="webMenu" role="menu" aria-label="网页操作">
          {actions.map(([name, icon, fn]) => (
            <button
              role="menuitem"
              type="button"
              key={name}
              onClick={() => {
                close(true);
                fn();
              }}
            >
              <I n={icon} size={15} />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Browser({ w }) {
  const [url, load] = useState(""),
    [address, save] = useState(""),
    [title, name] = useState("");
  const [draft, edit] = useState(null),
    [start, setStart] = useState(true),
    [focused, focus] = useState(false);
  const [history, links] = useState({}),
    [loading, busy] = useState(false),
    [err, fail] = useState("");
  const [finding, showFind] = useState(false),
    [selected, select] = useState(-1);
  const ref = useRef(null),
    input = useRef(null),
    search = useRef(null);
  const current = !start && S.bookmarks.find((b) => b.url === address);
  const typed = focused || start ? draft : null;
  const query = (typed || "").trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return [];
    const tokens = query.split(/\s+/),
      seen = new Set(),
      out = [];
    for (const b of [...S.bookmarks, ...quickSites]) {
      if (
        seen.has(b.url) ||
        !tokens.every((q) => (b.title + " " + b.url).toLowerCase().includes(q))
      )
        continue;
      seen.add(b.url);
      out.push(b);
      if (out.length >= (start ? 60 : 6)) break;
    }
    return out;
  }, [S.bookmarks, query, start]);
  const actual = start ? "" : address,
    ready = !start && !!address && !err;
  const suggestions = !start && focused && matches.length > 0;
  const compact = w.w < 590;
  function go(raw) {
    let q = raw.trim();
    if (!q) return;
    if (!/^https?:\/\//i.test(q))
      q = /^([\w-]+\.)+[\w-]+([/:?#].*)?$|^localhost(:\d+)?(\/.*)?$/i.test(q)
        ? "https://" + q
        : "https://www.bing.com/search?q=" + encodeURIComponent(q);
    try {
      q = new URL(q).href;
    } catch {
      return toast("网址格式错误");
    }
    if (!window.desktop) return window.open(q, "_blank", "noopener,noreferrer");
    if (start && url && address === q && !err) return navigate(false);
    showFind(false);
    setStart(false);
    edit(null);
    select(-1);
    name("");
    fail("");
    busy(true);
    input.current?.blur();
    save(q);
    // Keep a single guest alive when switching between the start page and a document.
    if (url === q && ref.current)
      ref.current.loadURL(q).catch((e) => {
        if (e.code !== "ERR_ABORTED" && e.errno !== -3) {
          fail(e.message);
          busy(false);
        }
      });
    else load(q);
  }
  useEffect(() => {
    if (w.url) go(w.url);
  }, [w.stamp]);
  useEffect(() => {
    if (!start || !url) return;
    const guest = ref.current;
    let muted = false;
    function hideAudio() {
      try {
        if (!guest.isAudioMuted()) {
          guest.setAudioMuted(true);
          muted = true;
        }
      } catch {}
    }
    hideAudio();
    guest.addEventListener("dom-ready", hideAudio);
    return () => {
      guest.removeEventListener("dom-ready", hideAudio);
      if (muted)
        try {
          guest.setAudioMuted(false);
        } catch {}
    };
  }, [start, url]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const refresh = () => {
      try {
        const back = el.canGoBack(),
          forward = el.canGoForward();
        links((old) =>
          old.back === back && old.forward === forward
            ? old
            : { back, forward },
        );
      } catch {}
    };
    function sync(e) {
      if (e.isMainFrame === false || !/^https?:\/\//i.test(e.url)) return;
      save(e.url);
      fail("");
      refresh();
      if (e.type === "did-navigate") showFind(false);
    }
    const events = {
      "did-start-loading": () => busy(true),
      "did-stop-loading": () => {
        busy(false);
        refresh();
      },
      "did-navigate": sync,
      "did-navigate-in-page": sync,
      "page-title-updated": (e) => name(e.title || ""),
      "dom-ready": refresh,
      "did-fail-load": (e) => {
        if (e.errorCode !== -3 && e.isMainFrame) {
          fail(e.errorDescription);
          busy(false);
        }
      },
    };
    Object.entries(events).forEach(([key, fn]) => el.addEventListener(key, fn));
    return () =>
      Object.entries(events).forEach(([key, fn]) =>
        el.removeEventListener(key, fn),
      );
  }, [url]);
  function focusAddress() {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }
  function beginFind() {
    if (!ready) return focusAddress();
    if (search.current) {
      search.current.focus();
      search.current.select();
    } else showFind(true);
  }
  function closeFind() {
    showFind(false);
    input.current?.focus({ preventScroll: true });
  }
  function available() {
    return (
      active() === "browser" &&
      !S.overlay &&
      !S.dialog &&
      !S.switcher &&
      !document.querySelector("dialog[open]")
    );
  }
  useEffect(() => {
    function key(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        (!e.ctrlKey && e.key !== "Escape") ||
        !available()
      )
        return;
      if (e.key === "Escape" && finding) {
        e.preventDefault();
        e.stopPropagation();
        closeFind();
        return;
      }
      if (
        !e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        e.metaKey ||
        !["KeyL", "KeyF"].includes(e.code)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) (e.code === "KeyL" ? focusAddress : beginFind)();
    }
    const guest = ref.current;
    function guestKey(event) {
      if (!available() || !ready) return;
      const op = event.detail;
      if (op === "browser-address") focusAddress();
      else if (op === "browser-find") beginFind();
      else if (op === "escape" && finding) closeFind();
      else return;
      event.preventDefault();
    }
    guest?.addEventListener("nexus-browser-key", guestKey);
    document.addEventListener("keydown", key);
    return () => {
      guest?.removeEventListener("nexus-browser-key", guestKey);
      document.removeEventListener("keydown", key);
    };
  }, [ready, finding, url]);
  function home() {
    showFind(false);
    setStart(true);
    edit(null);
    select(-1);
    focusAddress();
  }
  function navigate(forward) {
    edit(null);
    select(-1);
    showFind(false);
    if (start) {
      setStart(false);
      return;
    }
    if (forward) ref.current?.goForward();
    else ref.current?.goBack();
  }
  function toggleBookmark() {
    if (!ready) return;
    update({
      bookmarks: current
        ? S.bookmarks.filter((b) => b !== current)
        : [...S.bookmarks, { title: title || host(address), url: address }],
    });
    toast(current ? "已取消收藏" : "已添加到个人收藏");
  }
  async function clip(note) {
    try {
      const el = ref.current;
      if (!el || el.getURL() !== address) return toast("请等待页面载入");
      const source = note && captureSource()?.loc;
      const t = await el.executeJavaScript(
        "window.getSelection().toString() || document.body.innerText.slice(0,40000)",
      );
      if (
        el !== ref.current ||
        el.getURL() !== address ||
        el.dataset.startHidden
      )
        return toast("网页已切换，请重新选择内容");
      if (!t) return toast("页面暂无可读文字");
      if (note)
        openFile(
          add("notes", el.getTitle() || address, "", {
            text: address + "\n\n" + t,
            ...(source?.url === address ? { sourceLinks: [source] } : {}),
          }),
        );
      else
        show("ai", "", {
          refId: "",
          context: t,
          draft: "请总结这篇网页的关键观点。",
          stamp: Date.now(),
        });
    } catch (e) {
      toast(e.message);
    }
  }
  function addCourse() {
    show("lecture", "", {
      parent: w.courseId || "",
      prefill: address,
      suggested: title.replace(/_哔哩哔哩.*$/, "").slice(0, 120),
      stamp: Date.now(),
    });
  }
  const actions = [
    ["查找网页", "Search", beginFind],
    ["摘录为笔记", "NotebookPen", () => clip(true)],
    ["总结网页", "Sparkles", () => clip(false)],
  ];
  if (ready && parseCourse(address))
    actions.unshift(["加入课程", "BookOpen", addCourse]);
  function addressKey(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (draft === null && finding) closeFind();
      else {
        edit(null);
        select(-1);
        input.current.blur();
      }
    }
    if (
      !matches.length ||
      !["ArrowUp", "ArrowDown"].includes(e.key) ||
      e.ctrlKey ||
      e.altKey
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    const idx =
      e.key === "ArrowUp"
        ? selected <= 0
          ? matches.length - 1
          : selected - 1
        : (selected + 1) % matches.length;
    select(idx);
    requestAnimationFrame(() =>
      document
        .querySelector('.win.front .webBrowser [aria-current="true"]')
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <div className="col full webBrowser">
      <form
        className="bar webBar"
        onSubmit={(e) => {
          e.preventDefault();
          go(matches[selected]?.url ?? typed ?? actual);
        }}
      >
        <B n="House" t="主页" fn={home} aria-pressed={start} />
        <B
          n="ChevronLeft"
          t="后退"
          disabled={start ? !url : !history.back}
          fn={() => navigate(false)}
        />
        <B
          n="ChevronRight"
          t="前进"
          disabled={start || !history.forward}
          fn={() => navigate(true)}
        />
        <div
          className="webField flex"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              focus(false);
              select(-1);
            }
          }}
        >
          <div className="line webAddress">
            <I n={start || typed !== null ? "Search" : "Compass"} size={15} />
            <input
              autoFocus
              ref={input}
              className="flex"
              value={typed ?? actual}
              onChange={(e) => {
                edit(e.target.value);
                select(-1);
              }}
              placeholder="搜索网页或输入网址"
              aria-label="搜索网页或输入网址"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggestions}
              aria-controls={suggestions ? "web-choices" : undefined}
              aria-activedescendant={
                suggestions && selected >= 0
                  ? "web-match-" + selected
                  : undefined
              }
              aria-keyshortcuts="Control+L"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              onFocus={(e) => {
                focus(true);
                if (draft === null) e.target.select();
              }}
              onKeyDown={addressKey}
            />
            {typed !== null ? (
              <button
                type="submit"
                className="btn"
                title="前往"
                aria-label="前往"
                disabled={!typed.trim()}
                onPointerDown={(e) => e.preventDefault()}
              >
                <I n="ArrowRight" size={15} />
              </button>
            ) : !start ? (
              <B
                n={loading ? "X" : "RotateCw"}
                t={loading ? "停止加载" : "刷新"}
                fn={() => {
                  if (loading) ref.current?.stop();
                  else {
                    fail("");
                    ref.current?.reload();
                  }
                }}
              />
            ) : null}
          </div>
          {suggestions && (
            <div
              className="webMatches"
              id="web-choices"
              role="listbox"
              aria-label="建议网址"
            >
              {matches.map((b, k) => (
                <button
                  type="button"
                  role="option"
                  id={"web-match-" + k}
                  tabIndex={-1}
                  aria-current={k === selected ? "true" : undefined}
                  aria-selected={k === selected}
                  key={b.url}
                  className="line"
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerMove={() => select(k)}
                  onClick={() => go(b.url)}
                >
                  <I n={b.icon || "Star"} size={15} />
                  <span className="ell flex">{b.title}</span>
                  <small className="ell">{host(b.url)}</small>
                </button>
              ))}
            </div>
          )}
        </div>
        {!start && (
          <B
            n="Star"
            t="收藏网页"
            disabled={!ready}
            aria-pressed={!!current}
            c={current ? "star" : ""}
            fn={toggleBookmark}
          />
        )}
        {!start &&
          (compact ? (
            <PageMenu
              actions={ready ? actions : [["前往主页", "House", home]]}
            />
          ) : (
            actions.map(([label, icon, fn]) => (
              <B
                key={label}
                n={icon}
                t={label}
                aria-pressed={icon === "Search" ? finding : undefined}
                disabled={!ready}
                fn={fn}
              >
                {icon === "BookOpen" ? label : null}
              </B>
            ))
          ))}
      </form>
      {finding && <PageFind field={search} guest={ref} close={closeFind} />}
      {url && (
        <webview
          className="flex"
          ref={ref}
          data-start-hidden={start || err ? true : undefined}
          partition="persist:nexus-browser"
          src={url}
          style={{ display: start || err ? "none" : "flex" }}
        />
      )}
      {start ? (
        <StartPage
          focusInput={focusAddress}
          go={go}
          bookmarks={S.bookmarks}
          back={url ? () => navigate(false) : null}
          fields={title || host(address)}
          matches={matches}
          query={query}
          selected={selected}
        />
      ) : err ? (
        <div className="empty webError" role="status">
          <I n="WifiOff" size={32} />
          <h3>无法打开此网页</h3>
          <p>
            {host(address)} · {err}
          </p>
          <B n="RotateCw" fn={() => go(address)}>
            重新载入
          </B>
        </div>
      ) : null}
    </div>
  );
}
