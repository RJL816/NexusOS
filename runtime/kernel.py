"""One local interpreter per open notebook. Only explicit run requests arrive here."""

import ast
import base64
import builtins
import contextlib
import io
import json
import linecache
import os
import sys
import traceback
import types
import warnings


# Keep protocol traffic separate from print(), input() and native library writes.
requests = os.fdopen(os.dup(0), "r", encoding="utf-8")
responses = os.fdopen(os.dup(1), "w", encoding="utf-8", errors="backslashreplace")
with open(os.devnull, "rb") as null:
    os.dup2(null.fileno(), 0)
os.dup2(2, 1)
main = types.ModuleType("__main__")
sys.modules["__main__"] = main
namespace = vars(main)
namespace["__builtins__"] = builtins


# The renderer receives an inline PNG even when a lesson explicitly calls plt.show().
warnings.filterwarnings(
    "ignore",
    message=r"^FigureCanvasAgg is non-interactive, and thus cannot be shown$",
    category=UserWarning,
)


def configure_plot_fonts():
    # Only touch the app's private Matplotlib cache. Do not import Matplotlib
    # during startup: ordinary Python lessons also work without it installed.
    cache = os.environ.get("MPLCONFIGDIR")
    if os.name != "nt" or not cache:
        return
    try:
        os.makedirs(cache, exist_ok=True)
        with open(os.path.join(cache, "matplotlibrc"), "x", encoding="utf-8") as config:
            config.write("font.sans-serif: Microsoft YaHei, SimHei, SimSun, DejaVu Sans\n")
            config.write("axes.unicode_minus: False\n")
    except OSError:
        pass  # Existing custom config or a read-only profile.


configure_plot_fonts()


class Stream(io.TextIOBase):
    def __init__(self, results, name):
        self.results = results
        self.name = name

    @property
    def encoding(self):
        return "utf-8"

    def writable(self):
        return True

    def write(self, text):
        self.results.stream(self.name, text)
        return len(text)


class Results:
    def __init__(self, count):
        self.count = count
        self.outputs = []
        self.remaining = 120_000
        self.truncated = False
        self.figures = set()
        self.image_budget = 5_000_000
        self.tables = 0

    def limit(self, text):
        if len(text) > self.remaining:
            text = text[: self.remaining]
            self.truncated = True
        self.remaining -= len(text)
        return text

    def stream(self, name, text):
        if not text or not self.remaining or len(self.outputs) >= 200:
            if text:
                self.truncated = True
            return
        text = self.limit(text)
        if self.outputs and self.outputs[-1].get("name") == name:
            self.outputs[-1]["text"] += text
        else:
            self.outputs.append({"output_type": "stream", "name": name, "text": text})

    def rich(self, data, final=False):
        if len(self.outputs) >= 200:
            self.truncated = True
            return
        item = {"output_type": "display_data", "data": data, "metadata": {}}
        if final:
            item.update(output_type="execute_result", execution_count=self.count)
        self.outputs.append(item)

    def figure(self, fig):
        if fig in self.figures:
            return
        self.figures.add(fig)
        if self.image_budget <= 0 or len(self.figures) > 6:
            self.truncated = True
            return
        buffer = io.BytesIO()
        dpi = min(125, 1800 / max(fig.get_size_inches()))
        fig.savefig(buffer, format="png", dpi=dpi)
        if buffer.tell() > self.image_budget:
            self.truncated = True
            return
        self.image_budget -= buffer.tell()
        self.rich({"image/png": base64.b64encode(buffer.getvalue()).decode("ascii"),
                   "text/plain": "<Matplotlib Figure>"})

    def show(self, value, final=False):
        if value is None and final:
            return
        figures = sys.modules.get("matplotlib.figure")
        if figures and isinstance(value, getattr(figures, "Figure", ())):
            self.figure(value)
            return
        data = {"text/plain": self.limit(repr(value))}
        pd = sys.modules.get("pandas")
        if pd and isinstance(value, (pd.DataFrame, pd.Series)) and self.tables < 3:
            frame = value.to_frame() if isinstance(value, pd.Series) else value
            sample = frame.iloc[:50, :20]
            data["application/vnd.nexus.table+json"] = {
                "columns": [str(sample.index.name or "")[:100]] + [str(col)[:100] for col in sample.columns],
                "rows": [[str(cell)[:160] for cell in row] for row in sample.itertuples(index=True, name=None)],
                "total": len(frame),
            }
            self.tables += 1
        self.rich(data, final)

    def error(self, exc):
        tb = exc.__traceback__
        while tb and tb.tb_frame.f_code.co_filename == "<string>":
            tb = tb.tb_next
        lines = traceback.format_exception(type(exc), exc, tb, limit=-15)
        self.outputs.append({
            "output_type": "error",
            "ename": type(exc).__name__,
            "evalue": str(exc)[:4000],
            "traceback": "".join(lines)[-20_000:].splitlines(),
        })

    def finish(self):
        if self.truncated:
            self.outputs.append({"output_type": "stream", "name": "stderr",
                                 "text": "\n输出过长，已截断。请减少打印内容或缩小图片。\n"})
        return {"count": self.count, "outputs": self.outputs}


def display(*values):
    for value in values:
        results.show(value)


def no_input(prompt=""):
    raise EOFError("笔记本暂不支持 input()，请在单元格中直接给变量赋值。")


namespace.update(display=display, input=no_input)


def execute(code, current):
    filename = f"In [{current.count}]"
    # Preserve source locations when a later cell calls an earlier function.
    linecache.cache[filename] = (len(code), None, code.splitlines(True), filename)
    linecache.cache.pop(f"In [{current.count - 50}]", None)
    with contextlib.redirect_stdout(Stream(current, "stdout")), contextlib.redirect_stderr(Stream(current, "stderr")):
        try:
            tree = ast.parse(code, filename)
            expr = None
            if tree.body and isinstance(tree.body[-1], ast.Expr) and not code.rstrip().endswith(";"):
                expr = ast.Expression(tree.body.pop().value)
            exec(compile(tree, filename, "exec"), namespace)
            if expr is not None:
                value = eval(compile(expr, filename, "eval"), namespace)
                if value is not None:
                    namespace["_"] = value
                    current.show(value, final=True)
        except BaseException as exc:
            current.error(exc)
        finally:
            plt = sys.modules.get("matplotlib.pyplot")
            if plt and hasattr(plt, "get_fignums"):
                for number in plt.get_fignums():
                    try:
                        current.figure(plt.figure(number))
                    except BaseException as exc:
                        current.error(exc)
                        break
                plt.close("all")


for count, request in enumerate(requests, 1):
    results = Results(count)
    execute(json.loads(request)["code"], results)
    responses.write(json.dumps(results.finish(), ensure_ascii=False, separators=(",", ":")) + "\n")
    responses.flush()
