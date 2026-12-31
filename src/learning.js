import {
  S,
  show,
  add,
  openFile,
  item,
  day,
  toast,
  uid,
  update,
  patch,
  windowPatch,
  list,
  config,
  trashed,
} from "./model";
import { cell } from "./notebookFormat";

export function studyCourse(parent) {
  let p = item(parent),
    depth = 0;
  while (p?.type === "folder" && !p.deleted && depth++ < S.items.length) {
    if (p.course) return p.id;
    p = item(p.parent);
  }
  return "";
}
// Keep recent intentional opens. Marking lessons complete and background
// indexing must not replace the last document read.
export function studyHistory() {
  if (Array.isArray(S.cfg.recentStudy)) {
    return S.cfg.recentStudy
      .filter((id) => typeof id === "string")
      .slice(0, 24);
  }
  return S.cfg.recentBook ? [S.cfg.recentBook] : [];
}
export function rememberStudy(id) {
  const file = item(id);
  if (!file || trashed(file)) return;
  const previous = studyHistory();
  if (previous[0] === id) return;
  config({
    recentStudy: [
      id,
      ...previous.filter((other) => id !== other && item(other)),
    ].slice(0, 24),
    ...(file.type === "notebook" ? { recentBook: id } : {}),
  });
}
export function openStudy(id) {
  rememberStudy(id);
  openFile(id);
}

export function makeBook({
  name,
  sourceId,
  code = "",
  markdown = "",
  parent,
  cells,
} = {}) {
  const id = add(
    "notebook",
    name || "未命名 Python 笔记本",
    parent ?? item(sourceId)?.parent ?? "",
    {
      sourceId,
      cells: cells || [
        ...(markdown ? [cell(markdown, "markdown")] : []),
        cell(code),
      ],
    },
  );
  openFile(id);
  return id;
}
export function visitVideo(i, position, options = {}) {
  if (!i || i.type !== "lecture" || trashed(i)) return;
  rememberStudy(i.id);
  show("lecture", i.id, {
    jump: position ?? null,
    replayClip: !!options.replayClip,
    resumeCapture: !!options.resumeCapture,
    resumeStudy: options.resumeStudy ?? (position == null && !options.advance),
    advance: !!options.advance,
    tab: options.tab || "",
    parent: i.parent,
    stamp: Date.now(),
  });
}
export function openLessonReview(v, episodeOnly = false) {
  const lesson = item(v?.id);
  if (lesson?.type !== "lecture" || trashed(lesson)) return;
  const book = S.wins.find((w) => w.id === "notebook");
  const player = S.wins.find((w) => w.id === "lecture");
  const beside =
    player?.file === lesson.id && player.space === S.space && !player.min;
  if (beside) {
    windowPatch("lecture", {
      max: false,
      tile: player.classFloating ? null : "left",
      wide: true,
      lessonPair: player.lessonPair === "triple" ? "triple" : "review",
      lessonLayout: player.lessonLayout || {
        tile: player.tile || null,
        max: !!player.max,
        wide: !!player.wide,
      },
    });
    const guest = document.querySelector(".lecMedia webview");
    try {
      guest
        ?.executeJavaScript('document.querySelector("video")?.pause()')
        .catch(() => {});
    } catch {}
  }
  // Preserve the mounted notebook and its live kernel while reviewing.
  show("notebook", book?.file || "", {
    ...(beside
      ? { tile: player.classFloating ? null : "right", max: false }
      : {}),
    quickReview: lesson.id,
    // Opening the timeline from Notes should reveal it again even if the
    // review window is still mounted and showing the card browser.
    expandRecap: episodeOnly ? uid() : null,
    section: "review",
    reviewCourse: episodeOnly
      ? "@episode"
      : studyCourse(lesson.parent) || "@episode",
  });
}
export function makeCard({ sourceId, question, answer, videoAt, markerId }) {
  if (!question?.trim() || !answer?.trim()) return toast("请填写问题和答案");
  const card = {
    sourceId,
    ...(Number.isInteger(videoAt) ? { videoAt } : {}),
    ...(markerId ? { markerId } : {}),
    question: question.trim(),
    answer: answer.trim(),
    id: uid(),
    due: day(),
    stage: 0,
  };
  update({ cards: [card, ...S.cards] });
  toast("已加入「学习中心 → 复习卡」");
  return card.id;
}
export const gaps = [1, 3, 7, 14, 30, 60];
export function reviewCard(card, recalled) {
  const due = new Date();
  due.setDate(due.getDate() + (recalled ? gaps[card.stage] : 0));
  update({
    cards: [
      ...S.cards.filter((x) => x.id !== card.id),
      {
        ...card,
        due: day(due),
        stage: recalled ? Math.min(card.stage + 1, gaps.length - 1) : 0,
      },
    ],
  });
}
export function startExample() {
  const previous = list("notebook").find((i) => i.example);
  if (previous) return openFile(previous.id);
  const parent = add("folder", "Python 数据分析入门", "", { course: true });
  const sourceId = add("notes", "课堂笔记 · 数据与趋势", parent, {
    text: "# 数据与趋势\n\n## 问题\n每天的学习时长如何变化？平均值能说明什么？\n\n$$\\bar{x}=\\frac{1}{n}\\sum_{i=1}^n x_i$$\n\n## 实验记录\n- 修改数据前的平均时长是 \n- 修改后，图中最大的变化是 \n\n## 课后思考\n平均值相同的两组数据，趋势也一样吗？",
  });
  const id = makeBook({
    parent,
    sourceId,
    name: "01  用 Python 看学习趋势",
    cells: [
      cell(
        "# 一周的学习趋势\n用 7 天的学习时长练习列表、均值和折线图。选中下方代码，按 **Shift + Enter** 逐步运行。",
        "markdown",
      ),
      cell(
        'minutes = [25, 40, 30, 55, 50, 70, 65]\naverage = sum(minutes) / len(minutes)\nprint(f"日均学习 {average:.1f} 分钟")',
      ),
      cell(
        "## 画出每天的变化\n虚线表示日均时长 $\\bar{x}=\\frac{1}{7}\\sum_{i=1}^{7}x_i$。这里可以直接使用上一单元定义的变量。",
        "markdown",
      ),
      cell(
        'import matplotlib.pyplot as plt\nfig, ax = plt.subplots(figsize=(7, 2.6))\nax.plot(range(1, 8), minutes, "o-", color="#0979ef", linewidth=2.5)\nax.axhline(average, color="#f59136", linestyle="--", label="平均时长")\nax.set(xlabel="星期", ylabel="学习时长（分钟）", xticks=range(1, 8))\nax.legend()\nplt.show()',
      ),
      cell(
        "## 练习 · 找出高于平均值的天数\n尝试修改第一格中的学习时长，再点「全部运行」。把你的发现写进配套笔记。",
        "markdown",
      ),
      cell("sum(value > average for value in minutes)"),
    ],
  });
  patch(id, { example: true });
  return id;
}
