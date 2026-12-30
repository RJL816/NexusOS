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


class Provenance:
    """Best-effort fingerprints for common data files opened in project runs."""

    def __init__(self):
        import hashlib
        import platform
        import stat
        self.hash = hashlib.sha256
        self.system = f"{platform.system()} {platform.release()} · {platform.machine()}"
        self.regular = stat.S_ISREG
        self.busy = False
        self.active = False
        self.pins = {}
        self.unknown = set()
        self.seen = set(sys.modules)
        sys.addaudithook(self.observe)

    def dependencies(self):
        # Resolve the packages actually imported by this session, including
        # distributions whose import name differs from the installer name.
        import re
        import importlib.metadata as md
        aliases = {"mkl":"mkl-service", "PIL":"pillow", "sklearn":"scikit-learn", "cv2":"opencv-python",
                   "bs4":"beautifulsoup4", "yaml":"pyyaml", "dateutil":"python-dateutil",
                   "skimage":"scikit-image", "serial":"pyserial", "fitz":"pymupdf",
                   "attr":"attrs", "Bio":"biopython", "docx":"python-docx",
                   "dotenv":"python-dotenv","mpl_toolkits":"matplotlib","win32api":"pywin32"}
        queue=[]
        for name,module in list(sys.modules.items()):
            if name in self.seen or "." in name or not isinstance(module, types.ModuleType):
                continue
            filename=types.ModuleType.__getattribute__(module, "__dict__").get("__file__")
            if isinstance(filename,str) and re.search(r"[/\\](?:site|dist)-packages[/\\]",filename,re.I):
                self.seen.add(name)
                queue.append(aliases.get(name,name))
        if queue:
            prior=set(sys.modules)
            try:
                from packaging.requirements import Requirement
            except ImportError:
                try:
                    from pip._vendor.packaging.requirements import Requirement
                except ImportError:
                    Requirement = None
            self.seen.update(set(sys.modules)-prior)
        while queue:
            name=re.sub("[-_.]+","-",queue.pop()).lower()
            if name in self.pins or name in self.unknown:
                continue
            if len(self.pins)>=300:
                self.unknown.add("依赖超过 300 项")
                break
            try:
                dist=md.distribution(name)
                self.pins[name]=dist.version
                for req in dist.requires or ():
                    if Requirement:
                        dep=Requirement(req)
                        if not dep.marker or dep.marker.evaluate({"extra":""}):
                            queue.append(dep.name)
                    elif ";" not in req:
                        queue.append(re.split(r"[ \[(=<>!~]",req,1)[0])
                    elif "extra" not in req:
                        self.unknown.add(name)
            except Exception:
                self.unknown.add(name)
        return {"python":sys.version.split()[0],"pins":dict(sorted(self.pins.items())),
                "unresolved":sorted(self.unknown)[:40]}

    def begin(self):
        self.files = {}
        self.budget = 128 * 1024 * 1024
        self.limited = False
        self.active = True

    def observe(self, event, args):
        if event != "open" or not self.active or self.busy:
            return
        name, mode, _ = args
        if not (isinstance(name, str) and mode and mode.startswith("r") and
                name.lower().endswith((".csv", ".tsv", ".json", ".xlsx", ".npy", ".npz", ".parquet"))):
            return
        self.busy = True
        try:
            path = os.path.abspath(name)
            if path.startswith(("\\\\", "//")) or path.startswith(sys.base_prefix + os.sep):
                return
            if path in self.files:
                return
            if len(self.files) >= 24:
                self.limited = True
                return
            info = os.stat(path)
            if not self.regular(info.st_mode):
                return
            entry = self.files[path] = {"name": os.path.basename(path), "bytes": info.st_size}
            if info.st_size > self.budget:
                self.limited = True
                return
            self.budget -= info.st_size
            digest = self.hash()
            with open(path, "rb") as handle:
                for _ in range(info.st_size // 1048576 + 1):
                    chunk = handle.read(1048576)
                    if not chunk:
                        break
                    digest.update(chunk)
            entry["sha256"] = digest.hexdigest()
        except Exception:
            self.limited = True
        finally:
            self.busy = False

    def finish(self):
        self.active = False
        try:
            lock=self.dependencies()
        except Exception:
            lock=None
        packages = {}
        standard = getattr(sys, "stdlib_module_names", ())
        for name, module in list(sys.modules.items()):
            if name in standard or "." in name or name.startswith("_") or not isinstance(module, types.ModuleType):
                continue
            version = types.ModuleType.__getattribute__(module, "__dict__").get("__version__")
            if isinstance(version, str) and len(packages) < 100:
                packages[name[:100]] = str(version)[:80]
        return {"python": sys.version.split()[0], "system": self.system,
                  "packages": dict(sorted(packages.items())), "lock":lock,
                "files": list(self.files.values()), "limited": self.limited}


tracker = None
for count, request in enumerate(requests, 1):
    message = json.loads(request)
    if message.get("track"):
        tracker = tracker or Provenance()
        tracker.begin()
    results = Results(count)
    execute(message["code"], results)
    packet = results.finish()
    if message.get("track"):
        packet["provenance"] = tracker.finish()
    responses.write(json.dumps(packet, ensure_ascii=False, separators=(",", ":")) + "\n")
    responses.flush()
