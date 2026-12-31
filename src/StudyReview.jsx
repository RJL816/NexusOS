import { useState, useEffect, useRef } from "react";
import "./studyReview.css";
import {
  S,
  item,
  ask,
  active,
  update,
  show,
  toast,
  day,
  trashed,
  windowPatch,
} from "./model";
import { Markdown } from "./library";
import { clock } from "./videoLinks";
import { seekLessonClip, markerCard, ExerciseLink } from "./lecture";
import { reviewCard, gaps, openStudy } from "./learning";
import {
  ArrowUpRight,
  Play,
  Check,
  CheckCircle2,
  Layers,
  Pencil,
  RotateCcw,
  BookOpen,
  Trash2,
  Undo2,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Eye,
  X,
} from "lucide-react";

// Keep a large course library usable even when it contains years of cards.
export function StudyRows({ rows, resumeId, children }) {
  const [count, limit] = useState(() => {
    const index = resumeId ? rows.findIndex((f) => f.id === resumeId) : -1;
    return 60 + Math.floor(Math.max(0, index) / 60) * 60;
  });
  const more = useRef(null);
  useEffect(() => {
    const node = more.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) limit((n) => n + 60);
      },
      { root: node.closest(".learnScroll"), rootMargin: "180px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [count, rows.length]);
  return (
    <>
      {rows.slice(0, count).map(children)}
      {count < rows.length && (
        <button
          ref={more}
          className="learnLoad"
          onClick={() => limit((n) => n + 60)}
        >
          加载更多 · 剩余 {rows.length - count}
        </button>
      )}
    </>
  );
}

function EditCard({ card, close }) {
  const [question, ask] = useState(card.question),
    [answer, set] = useState(card.answer);
  function save(e) {
    e.preventDefault();
    if (!question.trim() || !answer.trim()) return;
    update({
      cards: S.cards.map((c) =>
        c.id === card.id
          ? { ...c, question: question.trim(), answer: answer.trim() }
          : c,
      ),
    });
    close();
    toast("复习卡已保存");
  }
  return (
    <form
      className="studyFlash studyEdit"
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
        if (e.ctrlKey && e.key === "Enter" && !e.nativeEvent.isComposing)
          save(e);
      }}
    >
      <h3>编辑复习卡</h3>
      <label>
        问题
        <input
          autoFocus
          value={question}
          onChange={(e) => ask(e.target.value)}
        />
      </label>
      <label>
        答案
        <textarea
          rows={5}
          value={answer}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="line">
        <button type="button" onClick={close}>
          取消
        </button>
        <button
          type="submit"
          disabled={!answer.trim() || !question.trim()}
          className="solid"
        >
          保存修改
        </button>
      </div>
    </form>
  );
}

function openSource(card) {
  const source = item(card.sourceId);
  if (!source || trashed(source)) return;
  openStudy(source.id);
  if (source.type !== "notes") return;
  const text = (source.text || "").replace(/\r\n?/g, "\n");
  const quote = [card.answer, card.question].find(
    (part) =>
      part &&
      text.includes(part) &&
      text.indexOf(part) === text.lastIndexOf(part),
  );
  if (quote)
    windowPatch("notes", {
      reviewQuote: { file: source.id, text: quote, stamp: Date.now() },
    });
}

function Replay({ card }) {
  const video = item(item(card.sourceId)?.lectureId);
  if (
    !Number.isSafeInteger(card.videoAt) ||
    card.videoAt < 0 ||
    card.videoAt >= 604800 ||
    video?.type !== "lecture" ||
    trashed(video)
  )
    return null;
  const linked =
    card.markerId &&
    video.sourceId === card.sourceId &&
    video.markers.find((m) => m.id === card.markerId);
  return (
    <>
      <button
        className="reviewReplay"
        title={"回看视频 " + clock(card.videoAt)}
        onClick={() => seekLessonClip(video, card.videoAt)}
      >
        <Play />
        {clock(card.videoAt)}
      </button>
      {linked?.exercise && (
        <ExerciseLink video={video} marker={linked} compact />
      )}
    </>
  );
}
function LessonRecap({ lesson, cards, practice, expanded }) {
  const [open, toggle] = useState(expanded || !cards.length),
    [query, filter] = useState(""),
    [limit, more] = useState(12);
  const marks = lesson.markers;
  const byId = new Map();
  const byTime = new Map();
  for (const c of cards) {
    if (c.sourceId !== lesson.sourceId || c.videoAt == null) continue;
    if (c.markerId) byId.set(c.markerId, c);
    else byTime.set(c.videoAt, c);
  }
  const card = (m) => {
    if (byId.has(m.id)) return byId.get(m.id);
    const old = byTime.get(m.at);
    if (old && (old.question === m.body.trim() || old.answer === m.body.trim()))
      return old;
  };
  const term = query.trim().toLowerCase();
  const matches = term
    ? marks.filter((m) =>
        (m.body + " " + clock(m.at)).toLowerCase().includes(term),
      )
    : marks;
  const ready = marks.filter((m) => card(m)).length;
  return (
    <section className="lessonRecap" aria-label={lesson.name}>
      <button
        className="recapSummary"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <span>本节回顾</span>
        <small>
          {marks.length} 个时间点 · {ready} 个已制卡
        </small>
        {open ? <ChevronDown /> : <ChevronRight />}
      </button>
      {open && (
        <>
          <div className="recapTools">
            <span className="ell" title={lesson.name}>
              {lesson.name}
            </span>
            {marks.length > 4 && (
              <label>
                <Search />
                <input
                  aria-label="筛选时间点"
                  placeholder="搜索时间点"
                  value={query}
                  onChange={(e) => {
                    filter(e.target.value);
                    more(12);
                  }}
                />
              </label>
            )}
          </div>
          {matches.slice(0, limit).map((m) => {
            const saved = card(m);
            return (
              <div key={m.id} className="recapMoment">
                <button
                  title={"定位视频 " + clock(m.at)}
                  onClick={() => seekLessonClip(lesson, m.at)}
                >
                  <Play />
                  {clock(m.at)}
                </button>
                <span>{m.body}</span>
                <ExerciseLink video={lesson} marker={m} />
                {saved ? (
                  <button
                    title="练习这张卡，不改变复习进度"
                    onClick={() => practice(saved)}
                  >
                    <Layers />
                    自测
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      if (await markerCard(lesson, m)) toggle(false);
                    }}
                  >
                    <Plus />
                    制卡
                  </button>
                )}
              </div>
            );
          })}
          {!matches.length && <p>没有匹配的时间点</p>}
          {matches.length > limit && (
            <button onClick={() => more(limit + 20)}>
              继续显示 · 剩余 {matches.length - limit} 个
            </button>
          )}
        </>
      )}
    </section>
  );
}
export default function StudyReview({
  lesson,
  expandRecap,
  cards,
  course,
  createNote,
  search,
  all,
  setAll,
}) {
  const [revealed, reveal] = useState(""),
    [editing, edit] = useState(""),
    [round, setRound] = useState([]),
    [practice, practiceAt] = useState(null);
  const today = day();
  const due = cards.filter((c) => c.due <= today);
  const edited = cards.find((c) => c.id === editing);
  const list = search
    ? cards.filter((c) =>
        (c.question + "\n" + c.answer + "\n" + item(c.sourceId).name)
          .toLowerCase()
          .includes(search),
      )
    : cards;
  const next = cards.reduce(
    (min, c) => (!min || c.due < min ? c.due : min),
    "",
  );
  const browse = all || !!search;
  const byId = new Map(cards.map((c) => [c.id, c]));
  const grades = round.filter((r) => byId.has(r.id));
  const last = grades.at(-1);
  const difficult = new Set(grades.filter((r) => !r.ok).map((r) => r.id));
  const done = new Set(grades.filter((r) => r.ok).map((r) => r.id)).size;
  const total = done + due.length;
  const deck = practice?.weak ? cards.filter((c) => difficult.has(c.id)) : list;
  const pos = practice ? deck.findIndex((c) => c.id === practice.id) : -1;
  const preview = pos >= 0;
  const current = preview ? deck[pos] : due[0];
  const flip = current && current.id === revealed;
  const browsing = !preview && browse;
  const flash = useRef(null);
  const returnTo = useRef(null);
  const front = active() === "notebook";
  const returning = useRef(false);
  useEffect(() => {
    reveal("");
    practiceAt(null);
  }, [search, all, expandRecap]);
  function practiceCard(card, weak = false) {
    if (!preview) returnTo.current = document.activeElement;
    practiceAt({ id: card.id, weak });
    reveal("");
  }
  function stopPractice() {
    practiceAt(null);
    reveal("");
    const target = returnTo.current;
    requestAnimationFrame(() => {
      if (
        active() === "notebook" &&
        !S.overlay &&
        !S.dialog &&
        target?.isConnected
      )
        target.focus();
    });
  }
  function source(card) {
    returning.current = true;
    openSource(card);
  }
  useEffect(() => {
    // Navigation buttons keep keyboard focus after a click. Give Space to
    // the active card while retaining normal keyboard access to its actions.
    const node = flash.current;
    if (!node || !front || S.overlay || S.dialog) return;
    if (
      returning.current ||
      !document.activeElement.closest("input,textarea,[contenteditable=true]")
    )
      node.focus({ preventScroll: true });
    if (!returning.current) node.closest(".learnScroll").scrollTop = 0;
    returning.current = false;
  }, [current?.id, browsing, edited?.id, front, grades.length, preview]);
  function grade(ok) {
    setRound((prev) => [
      ...prev,
      {
        id: current.id,
        due: current.due,
        stage: current.stage,
        ok,
        index: S.cards.findIndex((c) => c.id === current.id),
      },
    ]);
    reviewCard(current, ok);
    reveal("");
  }
  function undo() {
    const restored = S.cards.filter((c) => c.id !== last.id);
    const existing = S.cards.find((c) => c.id === last.id);
    if (!existing) return;
    restored.splice(last.index, 0, {
      ...existing,
      stage: last.stage,
      due: last.due,
    });
    update({ cards: restored });
    reveal("");
    setRound(grades.slice(0, -1));
  }
  async function remove(c) {
    if (await ask("删除这张复习卡？", null, "保留原始笔记。")) {
      update({ cards: S.cards.filter((t) => t.id !== c.id) });
      setRound((prev) => prev.filter((t) => t.id !== c.id));
    }
  }
  useEffect(() => {
    if (edited || browsing) return;
    function press(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        e.altKey ||
        e.metaKey ||
        active() !== "notebook" ||
        S.overlay ||
        S.dialog ||
        e.target.closest?.("input,textarea,select,[contenteditable=true]")
      )
        return;
      if (e.ctrlKey) {
        if (!preview && last && !e.shiftKey && e.key.toLowerCase() === "z") {
          e.preventDefault();
          undo();
        }
        return;
      }
      if (!current) return;
      if (e.key === "Escape" && (preview || flip)) {
        e.preventDefault();
        if (preview) stopPractice();
        else reveal("");
      }
      if (preview && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const next = deck[pos + (e.key === "ArrowLeft" ? -1 : 1)];
        if (next) practiceCard(next, practice.weak);
      }
      if (
        (e.code === "Space" || e.key === "Enter") &&
        !e.target.closest?.("button,a")
      ) {
        e.preventDefault();
        reveal(flip ? "" : current.id);
      }
      if (!preview && flip && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        grade(e.key === "2");
      }
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [current, flip, browsing, edited, practice, cards, round, search]);
  if (edited)
    return (
      <div className="learnScroll">
        <EditCard
          key={edited.id}
          card={edited}
          close={() => {
            edit("");
            reveal("");
          }}
        />
      </div>
    );
  const recap = !!lesson?.markers?.length && !browse && !preview && (
    <LessonRecap
      key={expandRecap || lesson.id}
      expanded={!!expandRecap}
      lesson={lesson}
      cards={cards}
      practice={practiceCard}
    />
  );
  return (
    <div className="learnScroll reviewPage" key={browse ? "all" : "today"}>
      {expandRecap && recap}
      <div className="learnRowHead">
        <h3>
          {preview
            ? (practice.weak ? "再练难题" : "自由练习") +
              " · " +
              (pos + 1) +
              " / " +
              deck.length
            : search
              ? "搜索结果 · " + list.length
              : browse
                ? "全部卡片 · " + cards.length
                : "今日待复习 · " + due.length}
        </h3>
        <div className="flex" />
        {last && !browse && !preview && (
          <button
            title="撤销上次评分"
            aria-keyshortcuts="Control+Z"
            onClick={undo}
          >
            <Undo2 />
            撤销
          </button>
        )}
        {preview ? (
          <button title="结束练习 · Esc" onClick={stopPractice}>
            <X /> 结束练习
          </button>
        ) : (
          !search && (
            <button
              onClick={() => {
                reveal("");
                setAll(!all);
              }}
            >
              {all ? "回到今日" : "全部卡片"}
            </button>
          )
        )}
      </div>
      {!expandRecap && recap}
      {browse && (
        <div hidden={preview}>
          {!list.length && (
            <div className="learnBlank">
              {search
                ? "没有找到对应卡片"
                : "从课程笔记里选中文字，制作第一张复习卡。"}
            </div>
          )}
          <StudyRows rows={list} key={search}>
            {(c) => (
              <div className="learnRow" key={c.id}>
                <button
                  className="learnFile"
                  title="回到原笔记"
                  onClick={() => source(c)}
                >
                  <Layers />
                  <span className="ell">
                    {c.question}
                    <small>
                      {item(c.sourceId).name}　·　
                      {c.due <= today ? "今天复习" : c.due + " 复习"}
                    </small>
                  </span>
                </button>
                <Replay card={c} />
                <button
                  title="自由练习，不改复习计划"
                  onClick={() => practiceCard(c)}
                >
                  <Eye />
                </button>
                <button
                  title="编辑复习卡"
                  onClick={() => {
                    edit(c.id);
                  }}
                >
                  <Pencil />
                </button>
                <button title="删除复习卡" onClick={() => remove(c)}>
                  <Trash2 />
                </button>
              </div>
            )}
          </StudyRows>
        </div>
      )}
      {!browsing && current ? (
        <div
          key={current.id}
          className="studyFlash activeFlash"
          ref={flash}
          tabIndex={-1}
        >
          <div className="reviewProgress">
            <div
              className="reviewMeter"
              role="progressbar"
              aria-label={preview ? "自由练习进度" : "本轮已记住"}
              aria-valuemin={0}
              aria-valuemax={preview ? deck.length : total}
              aria-valuenow={preview ? pos + 1 : done}
            >
              <span
                style={{
                  width:
                    (preview ? (pos + 1) / deck.length : done / total) * 100 +
                    "%",
                }}
              />
            </div>
            <small aria-live="polite">
              {preview ? "不改变复习计划" : "已记住 " + done + " / " + total}
            </small>
          </div>
          <div className="studySource">
            <button title="回到原笔记" onClick={() => source(current)}>
              <BookOpen />
              <span className="ell">{item(current.sourceId).name}</span>
              <ArrowUpRight />
            </button>
            <Replay card={current} />
            <button
              title="编辑复习卡"
              onClick={() => {
                edit(current.id);
              }}
            >
              <Pencil />
            </button>
          </div>
          <div className="reviewPrompt">
            {!preview && difficult.has(current.id) && (
              <small className="reviewRepeat">待巩固</small>
            )}
            <h2>{current.question}</h2>
            {flip ? (
              <>
                <div className="learnAnswer">
                  <Markdown math text={current.answer} />
                </div>
              </>
            ) : null}
          </div>
          {preview ? (
            <div className="studyGrade rehearsal">
              <button
                title="上一张 · ←"
                disabled={pos === 0}
                onClick={() => practiceCard(deck[pos - 1], practice.weak)}
              >
                <ChevronLeft />
                上一张
              </button>
              <button
                className="solid"
                onClick={() => {
                  reveal(flip ? "" : current.id);
                  flash.current?.focus({ preventScroll: true });
                }}
              >
                {flip ? "收起答案" : "显示答案"}
              </button>
              {pos === deck.length - 1 ? (
                <button onClick={stopPractice}>
                  完成
                  <Check />
                </button>
              ) : (
                <button
                  title="下一张 · →"
                  onClick={() => practiceCard(deck[pos + 1], practice.weak)}
                >
                  下一张
                  <ChevronRight />
                </button>
              )}
            </div>
          ) : flip ? (
            <div className="studyGrade">
              <button
                title="按 1 再练一次"
                data-key="1"
                onClick={() => grade(false)}
              >
                <RotateCcw />
                再练一次
              </button>
              <button
                title="按 2 记住了"
                className="solid"
                data-key="2"
                onClick={() => grade(true)}
              >
                <Check />
                记住了 · {gaps[current.stage]} 天后
              </button>
            </div>
          ) : (
            <div className="studyGrade">
              <button
                className="solid"
                data-key="空格"
                onClick={() => reveal(current.id)}
              >
                显示答案
              </button>
            </div>
          )}
        </div>
      ) : (
        !browsing &&
        (cards.length > 0 || !lesson?.markers?.length) && (
          <div className="studyFlash reviewDone" ref={flash} tabIndex={-1}>
            <CheckCircle2 size={44} color="var(--learnColor)" />
            <h2>{cards.length ? "今日复习完成" : "把重要知识做成复习卡"}</h2>
            {!!done && (
              <div className="reviewResult" role="status">
                本轮完成 {done} 张　·　一次记住 {done - difficult.size}{" "}
                张　·　重练 {difficult.size} 张
              </div>
            )}
            <p>
              {cards.length
                ? "下次复习 " +
                  next +
                  "　·　" +
                  cards.filter((c) => c.due === next).length +
                  " 张"
                : "在笔记里选中一段内容，制作第一张卡片。"}
            </p>
            {cards.length ? (
              <div className="studyGrade">
                {!!difficult.size && (
                  <button
                    onClick={() =>
                      practiceCard(
                        cards.find((c) => difficult.has(c.id)),
                        true,
                      )
                    }
                  >
                    <RotateCcw />
                    再练难题
                  </button>
                )}
                <button
                  className="solid"
                  onClick={() => practiceCard(cards[0])}
                >
                  <Layers />
                  自由练习
                </button>
              </div>
            ) : course ? (
              <button className="solid" onClick={createNote}>
                <Plus />
                新建课堂笔记
              </button>
            ) : (
              <button className="solid" onClick={() => show("notes")}>
                <BookOpen />
                打开笔记
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
