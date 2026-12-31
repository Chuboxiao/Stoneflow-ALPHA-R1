"""Check the downloadable course submission offline. No key or external checkout."""
from pathlib import Path
from hashlib import sha256
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools.export_public_site import generate
from review_presenter import FILES
from tools.build_r1_review import WITH_RESEARCH_FILES
from strategy import reproduce


def verify_sources():
    source = ROOT / "strategy/r1_source"
    inventory = source / "SHA256SUMS.txt"
    if not inventory.is_file():
        print("课程包缺少 strategy/r1_source/SHA256SUMS.txt，请完整解压。")
        return 1
    manifest = inventory.read_bytes()
    if sha256(manifest).hexdigest() != "41e5e651acc266397a5ec3c4acc4f4b5d4e4ce25f5bb1b51e258bde2a80d5a82":
        print("策略文件清单已发生变化。")
        return 1
    entries = manifest.decode().splitlines()
    for entry in entries:
        digest, name = entry.split("  ", 1)
        path = source / name
        if not path.is_file() or sha256(path.read_bytes()).hexdigest() != digest:
            print("策略文件缺失或校验失败", name)
            return 1
    print(f"通过 · {len(entries)} 份策略文件及汇总材料校验一致。", flush=True)
    return 0


def main():
    if WITH_RESEARCH_FILES:
        if verify_sources():
            return 1
    else:
        print("公开版 · 验收范围为月度组合、网站和离线实验。五项依赖课程包汇总表的测试将标为跳过。", flush=True)
    reproduce.main([])
    directory = ROOT / "public"
    fresh = generate()
    shipped = {p.name for p in directory.iterdir() if p.name != ".DS_Store"}
    mismatches = [
        name for name, blob in fresh.items()
        if not (directory / name).is_file()
        or (directory / name).read_bytes() != blob
    ]
    if mismatches or set(fresh) != FILES or shipped != FILES:
        print("网页与源文件不一致。请核对文件版本，确认后可用 python3 tools/export_public_site.py public 重新导出。")
        print(sorted(set(mismatches) | (shipped ^ FILES) | (set(fresh) ^ FILES)))
        return 1
    print(f"通过 · 离线站点 {len(fresh)} 个文件与源码、月账和图表一致。", flush=True)
    suite = unittest.defaultTestLoader.discover(str(ROOT / "tests"))
    return 0 if unittest.TextTestRunner().run(suite).wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
