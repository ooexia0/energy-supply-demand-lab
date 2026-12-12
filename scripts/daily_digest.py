"""Draft the daily energy digest with DeepSeek Max-Thinking iterative executive-briefing loop.

Drafts are written to data/review/digest/YYYY-MM-DD.json with status "pending",
and deterministic verification in `auto_publish_verified.py` promotes verified items.

Environment:
  DEEPSEEK_API_KEY      required; without it the script exits quietly.
  DEEPSEEK_MODEL        optional; defaults to empirical winner in active-deepseek-config.json.
  DEEPSEEK_LOOP_ROUNDS  optional; defaults to empirical optimal round count (3–5) in active-deepseek-config.json.
  DEEPSEEK_BASE_URL     optional, defaults to https://api.deepseek.com.
"""

import argparse
import html
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
from deepseek_engine import (  # noqa: E402
    EXECUTIVE_BRIEFING_CHARTER,
    PIPELINE_SCENARIO_FRAMEWORKS,
    OffPeakWindowGuardError,
    call_deepseek_max,
    get_scenario_settings,
    run_iterative_briefing_loop,
)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW = DATA / "review" / "digest"
STYLE = ROOT / "docs" / "writing-style.md"
CHINA = timezone(timedelta(hours=8))
AGENT = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
TOPICS = ["电力工程", "电力供需", "电力市场", "新能源", "水电", "政策", "南方区域", "煤炭", "天然气", "原油", "航运", "霍尔木兹海峡", "国际"]


def gnews(query, english=False):
    locale = "hl=en-US&gl=US&ceid=US:en" if english else "hl=zh-CN&gl=CN&ceid=CN:zh-Hans"
    return "https://news.google.com/rss/search?q=" + quote(query) + "&" + locale


FEEDS = [
    ("中东局势与油气", gnews("霍尔木兹 OR 中东 原油 OR LNG OR 天然气 when:2d")),
    ("电力供需", gnews("电力供需 OR 用电量 OR 迎峰度冬 OR 电力保供 OR 最高负荷 when:2d")),
    ("电力市场", gnews("电力现货 OR 电力交易 OR 上网电价 OR 容量电价 when:2d")),
    ("各省交易中心现货简报", gnews("(\"广东电力交易中心\" OR \"山东电力交易中心\" OR \"山西电力交易中心\" OR \"甘肃电力交易中心\" OR \"内蒙古电力交易中心\" OR \"浙江电力交易中心\" OR \"广州电力交易中心\" OR \"北京电力交易中心\" OR \"南方区域电力现货市场\") when:4d")),
    ("燃料价格", gnews("电煤 OR 动力煤 OR LNG价格 OR 天然气价格 OR 煤价 when:2d")),
    ("南方区域", gnews("南方电网 OR 广东电力 OR 云南水电 OR 广西电力 OR 贵州电力 OR 海南电力 when:2d")),
    ("官方发布", gnews("国家能源局 OR 国家发展改革委 能源 OR 电力 when:2d")),
    ("International", gnews("Strait of Hormuz oil OR LNG OR tanker when:2d", english=True)),
    ("International", gnews("IEA OR EIA OR OPEC oil OR gas market when:2d", english=True)),
    ("算力与新型负荷", gnews("算力中心 OR 数据中心用电 OR 算电协同 OR 虚拟电厂 OR 绿电直连 OR 车网互动 when:3d")),
    ("特高压与输变电工程", gnews("(特高压 OR 输变电工程 OR 换流站 OR 跨省通道 OR 柔直工程 OR 电网工程) (纳规 OR 核准 OR 开工 OR 贯通 OR 投产 OR 投运 OR 带电) when:3d")),
    ("电源与储能工程建设投产", gnews("(核电 OR 抽水蓄能 OR 水电站 OR 水风光 OR 燃机 OR 煤电项目 OR 海上风电 OR 独立储能) (核准 OR 开工 OR 并网 OR 投产 OR 商运 OR 倒送电) when:3d")),
    ("统计与规划发布", gnews("全社会用电量 OR 中电联 OR 规上工业发电量 OR 十五五电力规划 OR 新型储能 when:3d")),
    ("International Grid & Power Projects", gnews("(HVDC OR transmission line OR interconnector OR nuclear unit OR pumped storage OR grid-scale battery) (approved OR construction OR commissioned OR grid connection) when:4d", english=True)),
    ("International Grid & Power", gnews("electricity demand OR data center power OR NERC OR Ember OR ENTSO-E when:3d", english=True)),
    ("EIA Today in Energy", "https://www.eia.gov/rss/todayinenergy.xml"),
    ("Frontier AI Power & Water", gnews("(OpenAI OR Google OR Microsoft OR Anthropic OR Meta OR LBNL OR EPRI) (\"electricity\" OR \"energy use\" OR \"watt-hours\" OR \"water and energy\" OR \"data center power\") when:4d", english=True)),
    ("Ember Global Electricity", "https://ember-energy.org/feed/"),
    ("Oxford Energy Institute", "https://www.oxfordenergy.org/publications/feed/"),
]


def fetch(url, timeout=25):
    request = Request(url, headers={"User-Agent": AGENT, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with urlopen(request, timeout=timeout) as response:
        return response.read()


BROWSER = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"


def resolve_google(url):
    """Return the publisher URL behind a Google News RSS link, or None."""
    article = urlsplit(url).path.rstrip("/").split("/")[-1]
    page = urlopen(Request("https://news.google.com/articles/" + article, headers={"User-Agent": BROWSER}), timeout=20)
    text = page.read().decode("utf-8", "replace")
    signature = re.search(r'data-n-a-sg="([^"]+)"', text)
    stamp = re.search(r'data-n-a-ts="([^"]+)"', text)
    if not signature or not stamp:
        return None
    inner = json.dumps(["garturlreq", [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None, None, 0, 1],
                        "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0], article, int(stamp.group(1)), signature.group(1)])
    form = urlencode({"f.req": json.dumps([[["Fbv4je", inner, None, "generic"]]])}).encode()
    reply = urlopen(Request("https://news.google.com/_/DotsSplashUi/data/batchexecute", data=form, headers={
        "User-Agent": BROWSER, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"}), timeout=20)
    body = reply.read().decode("utf-8", "replace").split("\n\n", 1)[1]
    found = json.loads(json.loads(body)[0][2])[1]
    return found if isinstance(found, str) and found.startswith("http") else None


def article_text(url, limit=1100):
    """Fetch the paragraphs of an article so the model can work from the text, not just the headline."""
    response = urlopen(Request(url, headers={"User-Agent": BROWSER}), timeout=20)
    raw = response.read(1_500_000)
    charset = response.headers.get_content_charset() or ""
    if not charset:
        meta = re.search(rb'charset=["\']?([\w-]+)', raw[:3000])
        charset = meta.group(1).decode() if meta else "utf-8"
    try:
        page = raw.decode("gb18030" if charset.lower() in ("gb2312", "gbk") else charset, "replace")
    except LookupError:
        page = raw.decode("utf-8", "replace")
    page = re.sub(r"(?is)<(script|style|nav|footer|header)[^>]*>.*?</\1>", " ", page)
    paragraphs = [clean(p) for p in re.findall(r"(?is)<p[^>]*>(.*?)</p>", page)]
    paragraphs = [p for p in paragraphs if len(p) >= 18 and not re.search(r"版权|责任编辑|免责声明|Copyright|cookie", p, re.I)]
    return " ".join(paragraphs)[:limit]


def enrich(candidate):
    """Attach an article excerpt. Failures are tolerated."""
    try:
        if urlsplit(candidate["url"]).hostname != "news.google.com":
            candidate["text"] = article_text(candidate["url"])
    except Exception as error:  # noqa: BLE001
        candidate["enrichError"] = str(error)[:120]
    return candidate


def resolve_all(candidates):
    """Decode Google News links one at a time; Google throttles parallel requests."""
    refused = 0
    for candidate in candidates:
        if urlsplit(candidate["url"]).hostname != "news.google.com":
            continue
        if refused >= 3:
            candidate["enrichError"] = "link not resolved (rate limited)"
            continue
        try:
            original = resolve_google(candidate["url"])
            if original:
                candidate["aggregatorUrl"], candidate["url"] = candidate["url"], original
            refused = 0
        except HTTPError as error:
            refused += error.code == 429
            candidate["enrichError"] = f"link not resolved ({error.code})"
            time.sleep(6 if error.code == 429 else 1)
        except Exception as error:  # noqa: BLE001
            candidate["enrichError"] = f"link not resolved ({str(error)[:80]})"
        time.sleep(0.8)


def clean(text):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    return re.sub(r"\s+", " ", text).strip()


def parse_feed(label, payload, since):
    items = []
    root = ET.fromstring(payload)
    for node in root.iter("item"):
        title = clean(node.findtext("title"))
        link = (node.findtext("link") or "").strip()
        source = node.find("source")
        publisher = clean(source.text) if source is not None and source.text else label
        if publisher and title.endswith(" - " + publisher):
            title = title[: -len(publisher) - 3].strip()
        try:
            published = parsedate_to_datetime(node.findtext("pubDate") or "").astimezone(CHINA)
        except (TypeError, ValueError):
            continue
        if not title or not link or published < since:
            continue
        snippet = clean(node.findtext("description"))
        if snippet.startswith(title):
            snippet = snippet[len(title):].strip(" -")
        items.append({"title": title, "publisher": publisher, "date": published.strftime("%Y-%m-%d %H:%M"),
                      "url": link, "feed": label, "snippet": snippet[:280]})
    return items


def normal(title):
    return re.sub(r"[\W_]+", "", title.lower())[:40]


def seen_titles(today):
    titles = set()
    digest = DATA / "digest.json"
    if digest.exists():
        for day in json.loads(digest.read_text(encoding="utf-8"))["days"][:7]:
            titles.update(normal(i["title"]) for i in day["items"])
            titles.update(normal(s["title"]) for i in day["items"] for s in i["sources"])
    for path in sorted(REVIEW.glob("*.json"))[-4:]:
        if path.stem == today:
            continue
        draft = json.loads(path.read_text(encoding="utf-8"))
        titles.update(normal(c["title"]) for c in draft.get("candidates", []))
    return titles


def collect(now, hours):
    since = now - timedelta(hours=hours)
    found, errors = [], []
    for label, url in FEEDS:
        for attempt in range(2):
            try:
                found += parse_feed(label, fetch(url), since)[:14]
                break
            except (HTTPError, URLError, TimeoutError, ET.ParseError, OSError) as error:
                if attempt:
                    errors.append(f"{label}: {error}")
                time.sleep(2)
    unique, keys = [], set()
    for item in sorted(found, key=lambda i: i["date"], reverse=True):
        key = normal(item["title"])
        if key and key not in keys:
            keys.add(key)
            unique.append(item)
    return unique, errors


def data_notes(now):
    notes = []
    recent = (now - timedelta(days=12)).strftime("%Y-%m-%d")
    for key in ("energy", "provinces"):
        path = DATA / f"{key}.json"
        if not path.exists():
            continue
        for s in json.loads(path.read_text(encoding="utf-8-sig"))["series"]:
            points = s["points"]
            last = points[-1]
            stamp = last["period"] if len(last["period"]) == 10 else last["period"] + "-28"
            if stamp < recent or len(points) < 2:
                continue
            prev = points[-2]
            change = (last["value"] / prev["value"] - 1) * 100 if prev["value"] else None
            text = f"{s['region']}{s['name']}（{s['frequency']}）{last['period']}为{last['value']:g}{s['unit']}"
            if change is not None:
                text += f"，比上期（{prev['period']}）{'上升' if change >= 0 else '下降'}{abs(change):.1f}%"
            notes.append({"text": text + "。", "series": s["id"], "source": s["sourceName"], "url": s["sourceUrl"]})
    policies = DATA / "policies.json"
    if policies.exists():
        cutoff = (now - timedelta(days=4)).strftime("%Y-%m-%d")
        for p in json.loads(policies.read_text(encoding="utf-8-sig"))["items"]:
            if p["date"] >= cutoff:
                notes.append({"text": f"新收录政策：{p['issuer']}《{p['title']}》（{p['date']}），待研究人员补充政策要点。",
                              "policy": p["id"], "source": p["sourceName"], "url": p["url"]})
    return notes


def hotspot_topics():
    path = DATA / "hotspots.json"
    if not path.exists():
        return []
    return [{"id": t["id"], "title": t["title"]} for t in json.loads(path.read_text(encoding="utf-8"))["topics"]]


DIGEST_SCHEMA_HINT = (
    '{"overviewBrief":"100至180字专报式当日供需热点总览导语：提炼当日国内外电力供需形势、燃料量价变化与重点政策市场动向",'
    '"items":[{"title":"不超过30字的专报判断式陈述句","summary":"140至250字行业专报摘编：先准确交代核心数据与同比变化，再说明主要结构特征或政策规则，最后平实点明对电力供需形势、保供调节或燃料成本的影响",'
    '"topics":["从给定主题中选1至3个（凡涉及电源/电网/储能规划核准、开工建设、并网投产必含“电力工程”）"],"projectStage":"规划核准/开工建设/并网投产/null","region":"全球/全国/南方区域/具体省区","sourceIds":["c1"],'
    '"hotspot":"相关热点专题id或null","confidence":"high/medium/low","reviewNote":"复核提示"}],"skipped":"简述未收录的主要原因"}'
)


def system_prompt():
    style = STYLE.read_text(encoding="utf-8") if STYLE.exists() else ""
    return (
        "你是能源电力供需研究平台的首席专报编辑，面向国家级电力规划院与电网智库研究人员整编每日《能源电力供需决策参阅要闻》。\n\n"
        f"{EXECUTIVE_BRIEFING_CHARTER}\n\n"
        f"{PIPELINE_SCENARIO_FRAMEWORKS['daily_digest']}\n\n"
        "硬性事实与格式边界：\n"
        "1. 严格只采用候选材料标题、摘要与正文摘录（text）中明确记载的事实与数字，绝不补充材料以外的数字、日期、机构或推测。\n"
        "2. 从候选材料中精选 6 至 10 条与能源电力供需平衡、重大电力工程（特高压与输变电通道、核电、水风光、抽水蓄能、支撑煤气电、海上风电、独立储能的规划核准、开工建设与并网投产）、负荷特性、燃料量价、电力现货/容量市场及南方五省区关系最紧密的高价值动态；同一事件多源报道合并为一条并完整列出全部 sourceIds。\n"
        "3. 只输出一个合法 JSON 对象，格式严格为：\n"
        f"{DIGEST_SCHEMA_HINT}\n\n"
        f"可用主题：{'、'.join(TOPICS)}\n\n平台专报写作规范：\n{style}"
    )


def call_deepseek(key, model, base, messages):
    """Backward-compatible wrapper enforcing maximum thinking intensity (`reasoning_effort='max'`)."""
    parsed, tele = call_deepseek_max(
        api_key=key,
        model=model,
        messages=messages,
        base_url=base,
        effort="max",
    )
    return parsed, tele


def draft_digest_with_loop(key, model, base, payload, rounds=3, keep_snapshots=False):
    user_prompt = "请按专报要闻标准筛选并提炼今日能源电力供需动态：\n" + json.dumps(payload, ensure_ascii=False)
    return run_iterative_briefing_loop(
        api_key=key,
        model=model,
        system_prompt=system_prompt(),
        initial_user_prompt=user_prompt,
        output_schema_hint=DIGEST_SCHEMA_HINT,
        extract_blocks_fn=lambda obj: [
            f"{it.get('title', '')}。{it.get('summary', '')}"
            for it in (obj.get("items") or []) if isinstance(it, dict)
        ],
        total_rounds=rounds,
        effort="max",
        base_url=base,
        min_total_chars=750,
        max_total_chars=3600,
        keep_all_snapshots=keep_snapshots,
    )


def build_items(result, candidates, hotspots):
    by_id = {c["id"]: c for c in candidates}
    hotspot_ids = {t["id"] for t in hotspots}
    items = []
    for raw in result.get("items", [])[:10]:
        ids = [i for i in raw.get("sourceIds", []) if i in by_id]
        title, summary = str(raw.get("title", "")).strip(), str(raw.get("summary", "")).strip()
        if not ids or not title or not summary:
            continue
        items.append({
            "title": title[:58],
            "summary": summary[:380],
            "topics": [t for t in raw.get("topics", []) if t in TOPICS][:3],
            "projectStage": raw.get("projectStage") if raw.get("projectStage") in ("规划核准", "开工建设", "并网投产") else None,
            "region": str(raw.get("region") or ""),
            "hotspot": raw.get("hotspot") if raw.get("hotspot") in hotspot_ids else None,
            "confidence": raw.get("confidence", "medium"),
            "reviewNote": str(raw.get("reviewNote") or ""),
            "lengthWarning": len(title) > 58 or len(summary) > 380,
            "sources": [{k: by_id[i][k] for k in ("title", "publisher", "date", "url", "feed")} for i in ids],
        })
    return items


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--hours", type=int, default=36, help="look-back window for news items")
    parser.add_argument("--model", default="", help="override DeepSeek model name")
    parser.add_argument("--loop-rounds", type=int, default=0, help="number of self-refinement rounds (3-5)")
    parser.add_argument("--dry-run", action="store_true", help="collect candidates without calling the model")
    args = parser.parse_args()

    now = datetime.now(CHINA)
    today = now.strftime("%Y-%m-%d")
    target = REVIEW / f"{today}.json"
    if target.exists() and json.loads(target.read_text(encoding="utf-8")).get("status") != "pending":
        print(f"{target.name} has already been reviewed; leaving it unchanged.")
        return
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key and not args.dry_run:
        print("DEEPSEEK_API_KEY is not set; skipping the daily digest draft.")
        return

    collected, errors = collect(now, args.hours)
    seen = seen_titles(today)
    candidates = [c for c in collected if normal(c["title"]) not in seen][:45]
    resolve_all(candidates)
    with ThreadPoolExecutor(max_workers=8) as pool:
        candidates = list(pool.map(enrich, candidates))
    for n, c in enumerate(candidates, 1):
        c["id"] = f"c{n}"
    notes = data_notes(now)
    hotspots = hotspot_topics()
    resolved = sum(1 for c in candidates if c.get("text"))
    print(f"{len(collected)} news items collected, {len(candidates)} new candidates "
          f"({resolved} with article text), {len(notes)} data notes.")
    for error in errors:
        print("feed warning:", error)
    if args.dry_run:
        print(json.dumps([{k: c.get(k) for k in ("title", "publisher", "url", "enrichError")} | {"text": (c.get("text") or "")[:120]}
                          for c in candidates[:6]], ensure_ascii=False, indent=1))
        return
    if len(candidates) < 3:
        print("Too few new candidates; no draft written.")
        return

    model, rounds, effort = get_scenario_settings("daily_digest", args.model, args.loop_rounds)
    base = os.environ.get("DEEPSEEK_BASE_URL", "").strip() or "https://api.deepseek.com"
    payload = {"date": today, "hotspots": hotspots,
               "candidates": [{k: c.get(k, "") for k in ("id", "title", "publisher", "date", "snippet", "text")} for c in candidates]}
    try:
        result, loop_meta = draft_digest_with_loop(key, model, base, payload, rounds=rounds)
    except (OffPeakWindowGuardError, RuntimeError) as error:
        print(error)
        return
    items = build_items(result, candidates, hotspots)
    REVIEW.mkdir(parents=True, exist_ok=True)
    draft = {
        "schemaVersion": 1,
        "date": today,
        "status": "pending",
        "generatedAt": now.isoformat(timespec="seconds"),
        "model": loop_meta["model"],
        "reasoningEffort": effort,
        "loopRounds": rounds,
        "usage": loop_meta,
        "process": f"DeepSeek（{loop_meta['model']} · effort=max · {rounds}轮专报自审迭代）初选起草，原文核验后发布",
        "reviewChecklist": [
            "逐条打开来源，核对数字、日期、机构名称与原文一致",
            "把聚合链接替换为原始报道链接，publisher 写原发媒体或机构",
            "按 docs/writing-style.md 核对专报提炼性与术语准确性",
            "核对完成后由 auto_publish_verified.py 或 publish_digest.py 发布",
        ],
        "overviewBrief": str(result.get("overviewBrief") or "").strip()[:260],
        "items": items,
        "skipped": result.get("skipped", ""),
        "dataNotes": notes,
        "feedWarnings": errors,
        "candidates": candidates,
    }
    target.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Draft with {len(items)} items ({loop_meta['model']}, {rounds} rounds, score {loop_meta['initialScore45']}->{loop_meta['finalScore45']}) written to {target.relative_to(ROOT)}.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Daily digest draft failed:", error, file=sys.stderr)
