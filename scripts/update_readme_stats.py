"""Refresh only the marked README table, after building the site snapshot."""
import argparse
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = "<!-- platform-stats:start -->"
END = "<!-- platform-stats:end -->"


def table(root):
    html = (root / "index.html").read_text("utf8")
    nav = re.findall(r'data-nav="[^"]+"[^>]*>([^<]+)</a>', html)
    js = (root / "data/snapshot.js").read_text("utf8")
    data, _ = json.JSONDecoder().raw_decode(js.split("window.LabIntelData=", 1)[1].lstrip())
    stats = data["metaStats"]
    corpus = json.loads((root / "assets/public-data/rag-corpus.json").read_bytes())
    methods = [c for c in corpus["chunks"] if c["m"] == "M21_methods"]
    models = {c['i'].removeprefix("method:") for c in methods if c["c"] == "定量模型"}
    if not nav or not models or models != set(data["toolUsage"]):
        raise ValueError("Check navigation, method cards and quantitative tool coverage.")
    with (root / "docs/branch1-pages.csv").open(encoding="utf-8-sig", newline="") as stream:
        pages = len(list(csv.DictReader(stream)))
    counts = corpus['stats']['moduleCounts']
    source = (root / "page-directory.js").read_text("utf8")
    groups, _ = json.JSONDecoder().raw_decode(source.split("const sectionsByTask =", 1)[1].lstrip())
    routes = [row[0] for _, _, group in groups for row in group]
    if len(set(routes)) != len(routes) or {top for top, _, _ in groups} != set(nav):
        raise ValueError("Check duplicate routes or missing sections in the shared directory.")
    return "\n".join([
        "| 统计项 | 当前仓库快照 |",
        "| --- | --- |",
        f"| 顶部导航 | {len(nav)} 栏，{'、'.join(nav)} |",
        f"| 功能目录 | {len(routes)} 个导航地址，含 {counts['M23_workbench']} 个研究专题。原试用版 {pages} 项另作回归核对 |",
        f"| 数据与动态 | {stats['primarySourceSites']} 个一手数据源，{stats['digestItems']} 条精选动态，覆盖 {stats['digestDays']} 个收录日 |",
        f"| 政策与观点 | {stats['policiesTotal']} 份政策，其中 {stats['policiesReviewed']} 份标记为已复核，另有 {stats['viewsTotal']} 条观点 |",
        f"| 知识图谱 | {stats['kgNodes']} 个节点，{stats['kgEdges']} 条关系 |",
        f"| 研究工具箱 | {len(methods)} 项方法（含 {len(models)} 项定量模型），另有 {counts['M22_examples']} 个应用案例 |",
        f"| 站内检索 | {len(corpus['chunks'])} 条记录，关联 {len({c['r'] for c in corpus['chunks']})} 个页面地址 |",
    ])


def update(text, block):
    if text.count(START) != 1 or text.count(END) != 1 or text.index(END) < text.index(START):
        raise ValueError("README statistics markers must form a single pair.")
    return text[:text.index(START) + len(START)] + "\n\n" + block + "\n\n" + text[text.index(END):]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Replace the marked table in README.md")
    args = parser.parse_args()
    path = ROOT / "README.md"
    original = path.read_text("utf8")
    refreshed = update(original, table(ROOT))
    if original != refreshed:
        if not args.write:
            raise SystemExit("Refresh the table with python scripts/update_readme_stats.py --write")
        path.write_bytes(refreshed.encode("utf8"))
    print("README statistics match the snapshot and public catalogue.")


if __name__ == "__main__":
    main()
