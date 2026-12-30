"""Build a fresh venv for one explicit replay, never modify the source installation."""
import importlib.metadata as metadata
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import venv


def restore_local(pins, target):
    # Use RECORD paths relative to the package root. Do not take scripts,
    # interpreter startup hooks, links or data outside site-packages.
    for name, version in pins.items():
        try:
            dist = metadata.distribution(name)
        except metadata.PackageNotFoundError:
            raise RuntimeError(f"缺少 {name}=={version}。可以选择从 PyPI 重建。")
        if dist.version != version:
            raise RuntimeError(f"{name} 本机版本 {dist.version} 与锁定版本 {version} 不一致。可以选择从 PyPI 重建。")
        if not dist.files:
            raise RuntimeError(f"{name} 缺少文件清单，无法离线重建。")
        base = Path(dist.locate_file("")).resolve()
        entries = dist.files
        meta = getattr(dist, "_path", None)
        if isinstance(meta, Path) and meta.suffix == ".egg-info" and meta.parent == base:
            # Conda's legacy egg-info often lists only __init__.py.
            entries = []
            for folder in [meta.name, *(dist.read_text("top_level.txt") or "").splitlines()]:
                if folder != meta.name and not folder.isidentifier():
                    continue
                src_dir = base / folder
                if not src_dir.resolve().is_relative_to(base):
                    continue
                if src_dir.is_dir():
                    entries.extend(x.relative_to(base) for x in src_dir.rglob("*"))
                else:
                    entries.extend([folder, folder+".py"])
        for entry in entries:
            rel = Path(entry)
            if rel.anchor or ".." in rel.parts or rel.suffix.lower() in (".pyc", ".pth"):
                continue
            src = base / rel
            if not src.is_file() or not src.resolve().is_relative_to(base):
                continue
            dest = target / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest)


def main():
    request = json.load(sys.stdin)
    pins = request["pins"]
    if sys.version.split()[0] != request["python"]:
        raise RuntimeError("Python 版本已更改，请先切换解释器。")
    env = Path.cwd()
    online = request["online"] and bool(pins)
    venv.EnvBuilder(with_pip=online).create(str(env))
    windows = os.name == "nt"
    exe = str(env / ("Scripts/python.exe" if windows else "bin/python"))
    target = env / ("Lib/site-packages" if windows else f"lib/python{sys.version_info.major}.{sys.version_info.minor}/site-packages")
    if online:
        subprocess.run([exe, "-I", "-m", "pip", "--isolated", "--disable-pip-version-check",
                        "--no-input", "install", "--no-deps", "--only-binary=:all:",
                        "--retries", "1", "--timeout", "25", "--index-url", "https://pypi.org/simple",
                        *(name + "==" + version for name, version in pins.items())],
                       check=True)
    else:
        restore_local(pins, target)
    verify = """import importlib.metadata as m,json,sys
if sys.prefix==sys.base_prefix: raise RuntimeError("独立环境不可用")
for name, version in json.load(sys.stdin).items():
    if m.version(name)!=version: raise RuntimeError(name+" 版本校验失败")
"""
    subprocess.run([exe, "-I", "-X", "utf8", "-c", verify],
                   input=json.dumps(pins).encode("utf-8"), check=True)


try:
    main()
except subprocess.CalledProcessError:
    sys.exit("未能安装或校验锁定依赖。请确认本机解释器支持 venv，或检查 PyPI 是否提供对应的二进制包。")
except Exception as exc:
    sys.exit(str(exc))
