"""Check the downloadable course submission offline. No key or external checkout."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools.export_public_site import generate
from review_presenter import FILES


def main():
    directory = ROOT / "public"
    fresh = generate()
    shipped = {p.name for p in directory.iterdir() if p.name != ".DS_Store"}
    mismatches = [
        name for name, blob in fresh.items()
        if not (directory / name).is_file()
        or (directory / name).read_bytes() != blob
    ]
    if mismatches or set(fresh) != FILES or shipped != FILES:
        print("网页与源文件不一致。请用 Python 3.12 重新生成 public 目录。")
        print(sorted(set(mismatches) | (shipped ^ FILES) | (set(fresh) ^ FILES)))
        return 1
    print(f"通过 · 公开版 {len(fresh)} 个文件与源码、月账和图表一致。", flush=True)
    suite = unittest.defaultTestLoader.discover(str(ROOT / "tests"))
    return 0 if unittest.TextTestRunner().run(suite).wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
