"""离线检索五省区重大用电项目的公开线索。只更新待核列表，绝不自动采纳。"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import tempfile
import unicodedata
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from publish_digest import CHINA, as_date, valid_pub_url  # noqa: E402

DATA = Path(__file__).resolve().parents[1] / "data"
PLACES = {
    "gd": "广东 广州 黄埔 南沙 深圳 珠海 佛山 东莞 惠州 汕头 江门 肇庆 湛江 茂名 梅州 韶关 清远 揭阳 阳江 汕尾 中山 云浮 潮州 河源",
    "gx": "广西 南宁 防城港 柳州 桂林 北海 钦州 贵港 玉林 百色 隆林 梧州 贺州 崇左 来宾 河池",
    "yn": "云南 昆明 大理州 曲靖 楚雄 玉溪 红河 泸西 昭通 保山 龙陵 丽江 临沧 普洱市 文山州 德宏 迪庆 西双版纳 怒江",
    "gz": "贵州 贵阳 遵义 桐梓 贵安 安顺 毕节 六盘水 铜仁 黔南 黔西南 黔东南",
    "hn": "海南 海口 三亚 儋州 文昌 洋浦 白马井 东方市 琼海 万宁 澄迈",
}
PLACES = {k: re.compile("|".join(v.split())) for k, v in PLACES.items()}
OTHER = re.compile("北京|上海|重庆|天津|河北|河南|山西|陕西|山东|湖北|湖南|安徽|江西|江苏|浙江|福建|四川|西藏|"
                   "新疆|内蒙古|宁夏|甘肃|青海|吉林|辽宁|黑龙江|台湾|香港|澳门|安庆")
# 设备生产线与电源设备本身分开。含供电工程的报道不能证明用户已经投产。
SUPPLY = re.compile("电厂|发电机组|核电|风电场|光伏电站|风电项目|光伏项目|储能电站|抽水蓄能|输变电|"
                    "电网工程|外部供电|配套供电|变电站|换流站|间隔扩建|送出工程|供电工程|并网发电|水电站|"
                    "煤电机组|燃气机组|输电线路|电力线路|电源项目|变电工程|储能站|发电项目|并网运行")
INDUSTRY = re.compile("化纤|聚酰胺|铝合金|煤矿|电解铝|氧化铝|铝厂|铝业|电解槽|炼钢|炼铁|钢铁|钢厂|高炉|转炉|水泥|熟料|工业硅|硅业|"
                      "多晶硅|硅片|化工|炼化|乙烯|合成氨|磷化|铜冶炼|锂电|电池|半导体|芯片|晶圆|"
                      "数据中心|智算|算力中心|算力园区|机楼|汽车|整车|充换电|充电站|超充站|生产线|工厂")
UNIT = re.compile("项目|产线|生产线|园区|产业园|装置|工程|工厂|厂区|分厂|车间|基地|中心|高炉|转炉|电解槽|"
                  "煤矿|钢厂|铝厂|机楼|充电站|超充站|有限公司|股份公司")
# 一篇文章可以同时涉及多个阶段。分类仅用于查找，保留命中的阶段供逐项复核。
STAGES = {
    "延期": r"延期|推迟|推后|延后|工期.{0,6}延长|检修.{0,8}延长",
    "复产": r"复产|恢复生产|恢复运行|复运|[进转]入正常生产|恢复正常生产",
    "退出": r"退役|永久关停|淘汰|拆除|关闭退出|关闭煤矿|产能退出|退出产能|永久停产|破坏性停产",
    "置换": r"置换|产能转移|搬迁|迁建|产能补充",
    "检修": r"检修|停车大修|停机大修",
    "减产": r"减产|限产|降负荷|压减产量|减负荷",
    "停运": r"停产|停运|停机|停车|关停|停炉|停槽|停工",
    "爬坡": r"爬坡|达产|满产|满负荷|上架|开工率|产能利用率",
    "投产": r"投产|投运|投用|开车|试车|试产|试运[行转]|试生产|点火|通电|送电|上电|首批下线|投入运营|投入生产",
    "建设": r"开工(?:建设)?(?!率)|在建|建设进度|场平|封顶|竣工|设备进场|设备调试|土建验收",
    "实绩": r"月均用电|年用电|实际用电|用电量达|产品.{0,8}发运",
    "计划": r"拟建|签约|备案|环评|节能审查|节能报告|规划建设|预计|拟于|计划",
}
STAGES = {k: re.compile(v) for k, v in STAGES.items()}
PROPOSED = re.compile("预计|拟|计划|规划|力争|预期|即将|将于|有望|节能审查|节能报告|环评|备案|"
                      "将(?:在|恢复|复产|投运|投产|进入|启动|开展|达产|上架|关停|退出|停产|停运)")
UNSURE = re.compile("未(?!来)|尚无|暂不|不再|暂缓|暂无|无法|不会|不能|否认|辟谣|尚待|待核实|未明确|取消")
HINT = {
    "延期": "核实原计划、延期范围及新的时间安排", "复产": "核实实际恢复日期和复产负荷",
    "退出": "区分停产、拆除和披露日期", "置换": "分别核实旧线退出和新线投产",
    "检修": "核实检修起止、辅助用电和复产进度", "减产": "核实减产幅度和持续时间",
    "停运": "核实停运装置、起始时间和剩余用电", "爬坡": "核实稳定产量和实际利用水平",
    "投产": "区分试产、投产和稳定运行", "建设": "土建或设备进度不能替代送电和投产记录",
    "实绩": "核实统计期、计量范围及原预测已含量", "计划": "核实后续进展，不按计划日期自动认定投产",
    "核查": "原文含未确定事项或未标明披露日，需核对",
}


def text(value):
    return re.sub(r"\s+", " ", value).strip() if isinstance(value, str) else ""


def norm(value):
    return re.sub(r"[\W_]", "", unicodedata.normalize("NFKC", text(value)).casefold())


def day(value):
    parsed = as_date(value)
    if not parsed or parsed.isoformat() != value:
        raise ValueError(f"需提供有效的 YYYY-MM-DD 日期，收到 {value!r}")
    return value


def key(url, publisher=""):
    # 复用站内同源判定，延迟导入避免与 daily_digest 循环引用。
    from editorial_gate import article_key
    if not valid_pub_url(url, publisher) or re.search(r'[<>"\x00-\x1f\x7f]', url):
        return ""
    if urlsplit(url).hostname.lower().rstrip(".").endswith((".local", ".internal", ".localhost")):
        return ""
    return article_key(url)


def regions(value):
    return {k for k, pattern in PLACES.items() if pattern.search(value)}


def _subjects(row, projects):
    """按句匹配项目及所在地。跨省或重名无法区分时不强行归属。"""
    title = text(row.get("title"))
    area = text(row.get("region"))
    declared = {area} if area in PLACES else regions(area)
    if len(declared) > 1 or OTHER.search(area):
        return
    aliases = [(p, [norm(name) for name in [p["name"], *p.get("aliases", [])] if len(norm(name)) >= 3])
               for p in projects]
    # 先按标题识别，再检查摘要与正文。不同句中的项目和状态不得拼接。
    chunks = [title, *(text(row.get(k))[:4000] for k in ("snippet", "summary", "text"))]
    found = {}
    for fragment in chunks:
        for clause in re.split(r"[。！？；;]|[，,](?=(?:广东|广西|海南|云南|贵州|安庆|安徽))", fragment):
            if not clause or SUPPLY.search(clause):
                continue
            hits = [kind for kind, pattern in STAGES.items() if pattern.search(clause)]
            if not hits:
                continue
            normalized = norm(clause)
            matched = [p for p, names in aliases if any(name in normalized for name in names)]
            if len(matched) > 1:
                continue
            project = matched[0] if matched else None
            areas = declared | regions(clause)
            if project:
                areas.add(project["region"])
            elif (OTHER.search(clause) or not INDUSTRY.search(clause) or not UNIT.search(clause)
                  or hits == ["计划"] and not re.search("项目|拟建|签约|备案|环评|审查", clause)):
                continue
            if len(areas) != 1:
                continue
            region = next(iter(areas))
            code = project["id"] if project else None
            kind = hits[0]
            if UNSURE.search(clause) and (kind != "延期" or re.search(r"并未|未延期|不会延期|否认|辟谣", clause)):
                kind = "核查"
            elif kind != "延期" and PROPOSED.search(clause) and not re.search(
                    "已[经于]|已投|已开工|已复产|已恢复|推进场平|场平完成|场平施工", clause):
                kind = "计划"
            # 上游已恢复供气不表示用户已复产，预计复产尤其需要复核。
            if kind == "复产" and re.search(r"(?:计划|拟|预计|将于|有望).{0,18}(?:复产|恢复生产|恢复运行|复运)", clause):
                kind = "计划"
            entry = found.setdefault((region, code), (kind, []))
            entry[1].extend(k for k in hits if k not in entry[1])
    known_regions = {region for region, code in found if code}
    for (region, code), (kind, hits) in found.items():
        if code or region not in known_regions:
            yield region, code, kind, hits


def is_project_lead(row, projects):
    """仅筛选题材，供采集端在还原来源地址前调用，不代表通过来源核验。"""
    if isinstance(projects, dict):
        projects = projects["projects"]
    return bool(next(_subjects(row, projects), None))


def _articles(payload, cutoff):
    """接受每日动态、原始候选集合或独立文章数组。保留每条原文自己的发布日期。"""
    from editorial_gate import current
    now = datetime.now(CHINA)
    if isinstance(payload, dict) and "days" in payload:
        if not isinstance(payload["days"], list):
            raise ValueError("每日动态 days 应为数组")
        for group in payload["days"]:
            if isinstance(group, dict) and as_date(group.get("date")) and current(group, cutoff, now):
                yield from _articles(group.get("items", []), cutoff)
        return
    if isinstance(payload, dict):
        if not current(payload, cutoff, now):
            return
        payload = payload.get("candidates", payload.get("items", [payload]))
    if not isinstance(payload, list):
        raise ValueError("候选资料应为数组、单条文章或含 days、items、candidates 的对象")
    for row in payload:
        if not current(row, cutoff, now) or not text(row.get("title")):
            continue
        sources = row.get("sources", [row])
        if not isinstance(sources, list):
            continue
        for source in sources:
            if not current(source, cutoff, now):
                continue
            publisher = text(source.get("publisher")) or text(source.get("source"))
            url = source.get("url")
            if not publisher or not key(url, publisher):
                continue
            stamp = source.get("published") or source.get("date") or source.get("publishedAt")
            published = as_date(stamp)
            if stamp and (not published or published > cutoff):
                continue
            if source is row:
                article = row
            else:
                # 多来源摘要不把某篇报道的观点移给其他文章。
                article = {**(row if len(sources) == 1 else {}), **source,
                           "region": source.get("region", row.get("region"))}
            yield article, publisher, url, published.isoformat() if published else None


def _candidates(payload, projects, as_of):
    for row, publisher, url, published in _articles(payload, date.fromisoformat(as_of)):
        title = text(row.get("title"))[:180]
        for region, pid, kind, signals in _subjects(row, projects):
            if not published:
                kind = "核查"
            identity = f"{pid or region}|{key(url)}"
            source = {"source": publisher[:96], "url": url, "published": published, "firstSeen": as_of}
            yield {"id": "lead-" + hashlib.sha256(identity.encode()).hexdigest()[:20],
                   "projectId": pid, "region": region, "title": title, "type": kind,
                   "signals": signals, **source, "evidence": [source],
                   "summary": f"涉及{'、'.join(signals)}。{HINT[kind]}。"}


def _reviews(projects, as_of):
    result = []
    for p in projects:
        target, reason = p.get("reviewOn"), "建议复核"
        if not target and p["events"]:
            latest = p["events"][-1]
            if latest["type"] in ("计划", "建设", "延期", "检修"):
                target = latest.get("planned")
                if target and len(target) == 7:
                    target += "-01"
                reason = "计划到期核对"
        if target:
            result.append({"projectId": p["id"], "region": p["region"], "reviewOn": day(target),
                           "due": target <= as_of, "reason": reason})
    return sorted(result, key=lambda r: (r["reviewOn"], r["projectId"]))


def _merge(history, incoming, known, decisions, as_of):
    """同项目同源只保留一次，同标题同阶段近七日合并来源，不覆盖旧文。"""
    entries, seen, groups = {}, {}, {}

    def register(item):
        if item["id"] in entries:
            raise ValueError("候选编号重复，请核查旧版记录")
        entries[item["id"]] = item
        for source in item["evidence"]:
            if not key(source["url"], source["source"]) or day(source["firstSeen"]) > as_of:
                raise ValueError("历史候选含无效来源或未来记录")
            seen[(item["projectId"] or item["region"], key(source["url"]))] = item
        group = (item["projectId"] or item["region"], norm(item["title"]), item["type"])
        groups.setdefault(group, []).append(item)

    for old in history["candidates"] + history.get("archive", []):
        if (not key(old["url"], old["source"]) or not old["evidence"]
                or day(old["firstSeen"]) > as_of or old["region"] not in PLACES
                or old["type"] not in HINT):
            raise ValueError("历史候选结构异常，未覆盖原文件")
        register(old)

    for item in sorted(incoming, key=lambda r: (r["published"] or as_of, r["id"])):
        subject = item["projectId"] or item["region"]
        article = key(item["url"])
        if (subject, article) in seen or (subject, article) in known:
            continue
        group = (subject, norm(item["title"]), item["type"])
        match = next((a for a in groups.get(group, []) if item["published"] and a["published"]
                      and abs((as_date(item["published"]) - as_date(a["published"])).days) <= 7), None)
        if match:
            match["evidence"].extend(item["evidence"])
            seen[(subject, article)] = match
        else:
            register(item)

    handled = set()
    for decision in decisions:
        oid = decision["id"]
        if (oid not in entries or oid in handled or decision["decision"] not in ("duplicate", "dismiss")
                or not text(decision.get("reason"))
                or not entries[oid]["firstSeen"] <= day(decision["date"]) <= as_of):
            raise ValueError(f"请核查人工处理记录 {oid}")
        handled.add(oid)
        item = entries[oid]
        if item.get("decision") and (item["decision"], item["decisionOn"]) != (decision["decision"], decision["date"]):
            raise ValueError(f"处理记录与归档冲突 {oid}")
        item.update(decision=decision["decision"], decisionOn=decision["date"])

    active, archive = [], []
    for item in entries.values():
        subject = item["projectId"] or item["region"]
        if not item.get("decision") and any((subject, key(src["url"])) in known for src in item["evidence"]):
            item.update(decision="recorded", decisionOn=as_of)
        (archive if item.get("decision") else active).append(item)
    order = lambda x: (x["published"] or x["firstSeen"], x["id"])
    return sorted(active, key=order, reverse=True), sorted(archive, key=order, reverse=True)


def _load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _dump(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")


def _save(path, raw):
    if path.exists() and path.read_bytes() == raw:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        target = Path(tmp.name)
        tmp.write(raw)
    try:
        target.replace(path)
    finally:
        target.unlink(missing_ok=True)


def update_candidates(collected=None, *, as_of=None, data_dir=DATA, dry_run=False, freeze=None):
    """合并本次原始采集和本地每日动态。先验证再原子替换，失败不清空既有记录。"""
    as_of = day(as_of or datetime.now(CHINA).date().isoformat())
    data = Path(data_dir)
    folder = data / "tracking"
    path = folder / "candidates.json"
    registry = _load(folder / "projects.json")
    history = _load(path) if path.exists() else {"version": 1, "asOf": as_of, "candidates": []}
    if not registry.get("projects") or not isinstance(history["candidates"], list):
        raise ValueError("缺少项目库或候选记录格式错误")
    for obj in (registry, history):
        if obj["version"] != 1 or day(obj["asOf"]) > as_of:
            raise ValueError("数据版本不符或早于当前底表，历史复演须使用当时冻结的记录")
    projects = registry["projects"]
    known, ids = set(), set()
    for project in projects:
        if project["region"] not in PLACES or project["id"] in ids:
            raise ValueError("项目地区有误或编号重复")
        ids.add(project["id"])
        for event in project["events"]:
            for record in [event, *event["sources"]]:
                if record.get("published") and day(record["published"]) > as_of:
                    raise ValueError("核验记录包含起报日之后的披露")
            # 同一公告可能涵盖数个工厂。已核实甲厂不得冲销乙厂尚未核实的变化。
            # 未匹配项目的线索按省区和文章排重，不能将跨省披露视作同一事件。
            for source in event["sources"]:
                article = key(source["url"])
                if article:
                    known.add((project["id"], article))
                    known.add((project["region"], article))
    sources, briefs = [], {}
    # 只有项目组单独整理的公开摘编可以作为简要说明。采集正文和外部导入不得直接展示。
    public_file = folder / "public-leads.json"
    if public_file.exists():
        public = _load(public_file)
        if not isinstance(public, list):
            raise ValueError("公开线索应为文章数组")
        sources.append(public)
        for row, _, url, _ in _articles(public, date.fromisoformat(as_of)):
            if snippet := text(row.get("snippet")):
                briefs[key(url)] = snippet
    if (data / "digest.json").exists():
        sources.append(_load(data / "digest.json"))
    if collected is not None:
        sources.append(collected)
    if not sources:
        raise FileNotFoundError("未找到每日动态，也未指定其他候选资料")
    decisions_file = folder / "decisions.json"
    manual = _load(decisions_file) if decisions_file.exists() else {"version": 1, "decisions": []}
    if manual["version"] != 1 or not isinstance(manual["decisions"], list):
        raise ValueError("人工处理记录格式异常")
    incoming = (item for src in sources for item in _candidates(src, projects, as_of))
    active, archive = _merge(history, incoming, known, manual["decisions"], as_of)
    for item in active:
        # 也覆盖先被采集、后补人工摘编的原文。撤去摘编后同步撤去简要说明。
        item.pop("brief", None)
        if brief := briefs.get(key(item["url"])):
            item["brief"] = brief
    result = {"version": 1, "asOf": as_of, "candidates": active,
              "reviews": _reviews(projects, as_of), "archive": archive}
    if freeze is not None:
        target = Path(freeze)
        if dry_run or target.resolve().is_relative_to(data.resolve()):
            raise ValueError("冻结文件须放在 data 目录外，且不能与 dry_run 同用")
        packet = {"version": 1, "asOf": as_of, "registry": registry, "tracking": result}
        packet["sha256"] = hashlib.sha256(_dump(packet)).hexdigest()
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as out:
            out.write(_dump(packet))
    if not dry_run:
        _save(path, _dump(result))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=DATA, help="项目库与每日动态所在的 data 目录")
    parser.add_argument("--as-of", help="起报日 YYYY-MM-DD，默认北京时间当日")
    parser.add_argument("--input", type=Path, help="同时读取指定的公开候选 JSON")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="只检查并统计，不写入文件")
    mode.add_argument("--freeze", type=Path, help="另存起报记录，拒绝覆盖已有文件")
    args = parser.parse_args()
    try:
        result = update_candidates(_load(args.input) if args.input else None, as_of=args.as_of,
                                   data_dir=args.data_dir, dry_run=args.dry_run, freeze=args.freeze)
    except (OSError, KeyError, TypeError, ValueError, AttributeError) as exc:
        parser.error(str(exc))
    print(f"{result['asOf']} 待核线索 {len(result['candidates'])}，"
          f"到期复核 {sum(r['due'] for r in result['reviews'])}，归档 {len(result['archive'])}")


if __name__ == "__main__":
    main()
