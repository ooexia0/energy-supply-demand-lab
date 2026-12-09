"""Draft the daily energy digest with DeepSeek and park it in the review queue.

Drafts are written to data/review/digest/YYYY-MM-DD.json with status "pending".
Nothing here is published: a reviewer checks each item against the original
article, edits the wording, sets status to "approved" and runs
scripts/publish_digest.py. Only that step changes data/digest.json.

Environment:
  DEEPSEEK_API_KEY   required; without it the script exits quietly.
  DEEPSEEK_MODEL     optional, defaults to deepseek-flash.
  DEEPSEEK_BASE_URL  optional, defaults to https://api.deepseek.com.
Python 3.10+, standard library only.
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

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW = DATA / "review" / "digest"
STYLE = ROOT / "docs" / "writing-style.md"
CHINA = timezone(timedelta(hours=8))
AGENT = "Mozilla/5.0 (compatible; EnergyObservatory/1.0; +https://ooexia0.github.io/energy-supply-demand-lab/)"
TOPICS = ["原油", "天然气", "煤炭", "电力供需", "电力市场", "新能源", "水电", "政策", "航运", "霍尔木兹海峡", "南方区域", "国际"]


def gnews(query, english=False):
    locale = "hl=en-US&gl=US&ceid=US:en" if english else "hl=zh-CN&gl=CN&ceid=CN:zh-Hans"
    return "https://news.google.com/rss/search?q=" + quote(query) + "&" + locale


FEEDS = [
    ("中东局势与油气", gnews("霍尔木兹 OR 中东 原油 OR LNG OR 天然气 when:2d")),
    ("电力供需", gnews("电力供需 OR 用电量 OR 迎峰度冬 OR 电力保供 OR 最高负荷 when:2d")),
    ("电力市场", gnews("电力现货 OR 电力交易 OR 上网电价 OR 容量电价 when:2d")),
    ("燃料价格", gnews("电煤 OR 动力煤 OR LNG价格 OR 天然气价格 OR 煤价 when:2d")),
    ("南方区域", gnews("南方电网 OR 广东电力 OR 云南水电 OR 广西电力 OR 贵州电力 OR 海南电力 when:2d")),
    ("官方发布", gnews("国家能源局 OR 国家发展改革委 能源 OR 电力 when:2d")),
    ("International", gnews("Strait of Hormuz oil OR LNG OR tanker when:2d", english=True)),
    ("International", gnews("IEA OR EIA OR OPEC oil OR gas market when:2d", english=True)),
    ("算力与新型负荷", gnews("算力中心 OR 数据中心用电 OR 算电协同 OR 虚拟电厂 OR 绿电直连 OR 车网互动 when:3d")),
    ("统计与规划发布", gnews("全社会用电量 OR 中电联 OR 规上工业发电量 OR 十五五电力规划 OR 新型储能 when:3d")),
    ("International Grid & Power", gnews("electricity demand OR data center power OR NERC OR Ember OR ENTSO-E when:3d", english=True)),
    ("EIA Today in Energy", "https://www.eia.gov/rss/todayinenergy.xml"),
]


def fetch(url, timeout=25):
    request = Request(url, headers={"User-Agent": AGENT, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with urlopen(request, timeout=timeout) as response:
        return response.read()


BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"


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


def article_text(url, limit=900):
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
    except Exception as error:  # noqa: BLE001 - one unreadable site must not stop the digest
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


def system_prompt():
    style = STYLE.read_text(encoding="utf-8") if STYLE.exists() else ""
    return (
        "你是能源电力供需研究平台的资料编辑，为研究人员整理当天的公开动态。读者是电网企业智库的研究人员，"
        "需要的是能直接用于供需形势分析的事实，而不是新闻导读。\n\n"
        "工作要求：\n"
        "1. 只使用候选材料中给出的标题、摘要和正文摘录（text）里的事实，不补充材料之外的数字、日期、机构或观点。材料信息不足时宁可不写。\n"
        "2. 从候选材料中选出 6 至 12 条与能源电力供需关系最密切的动态。同一事件合并为一条并列出全部来源编号。\n"
        "3. 优先选择：官方机构发布、重要数据、能源价格与供应变化、电力供需与市场、南方区域（广东、广西、云南、贵州、海南）相关内容。\n"
        "4. 不收录：股价涨跌、企业宣传、人事任免、与供需无关的社会新闻。\n"
        "5. reviewNote 写给复核人员：指出需要回到原文核对的数字或表述，以及你没有把握的地方。\n"
        "6. 只输出一个 JSON 对象，不要输出任何解释。\n\n"
        "输出格式：\n"
        '{"items":[{"title":"不超过30字的陈述句","summary":"120至280字，完整交代核心统计数字、同比变化、机制规则与供需影响","topics":["从给定主题中选1至3个"],'
        '"region":"全球/全国/南方区域/具体省区","sourceIds":["c1"],"hotspot":"相关热点专题id或null",'
        '"confidence":"high/medium/low","reviewNote":"复核提示"}],"skipped":"简述未收录的主要原因"}\n\n'
        f"可用主题：{'、'.join(TOPICS)}\n\n以下是平台的写作规范，必须遵守：\n\n{style}"
    )


def call_deepseek(key, model, base, messages):
    body = {"model": model, "messages": messages, "max_tokens": 32768,
            "response_format": {"type": "json_object"}, "thinking": {"type": "enabled"}, "reasoning_effort": "high"}
    last = ""
    for attempt in range(3):
        request = Request(base.rstrip("/") + "/chat/completions", data=json.dumps(body).encode("utf-8"),
                          headers={"Content-Type": "application/json", "Authorization": "Bearer " + key})
        try:
            with urlopen(request, timeout=180) as response:
                reply = json.loads(response.read())
            text = reply["choices"][0]["message"]["content"]
            match = re.search(r"\{.*\}", text, re.S)
            return json.loads(match.group(0) if match else text), reply.get("usage", {})
        except HTTPError as error:
            detail = error.read().decode("utf-8", "replace")[:300]
            if error.code == 400 and ("thinking" in body or "reasoning_effort" in body):
                body.pop("thinking", None)
                body.pop("reasoning_effort", None)
                continue
            if error.code in (401, 402, 403):
                raise RuntimeError(f"DeepSeek API refused the request ({error.code}): {detail}")
            last = f"HTTP {error.code}: {detail}"
        except (URLError, TimeoutError, json.JSONDecodeError, KeyError) as error:
            last = str(error)
        time.sleep(5 * (attempt + 1))
    raise RuntimeError("DeepSeek API failed: " + last)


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
            "title": title,
            "summary": summary,
            "topics": [t for t in raw.get("topics", []) if t in TOPICS][:3],
            "region": str(raw.get("region") or ""),
            "hotspot": raw.get("hotspot") if raw.get("hotspot") in hotspot_ids else None,
            "confidence": raw.get("confidence", "medium"),
            "reviewNote": str(raw.get("reviewNote") or ""),
            "lengthWarning": len(title) > 30 or len(summary) > 150,
            "sources": [{k: by_id[i][k] for k in ("title", "publisher", "date", "url", "feed")} for i in ids],
        })
    return items


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--hours", type=int, default=36, help="look-back window for news items")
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

    model = os.environ.get("DEEPSEEK_MODEL", "").strip() or "deepseek-flash"
    base = os.environ.get("DEEPSEEK_BASE_URL", "").strip() or "https://api.deepseek.com"
    payload = {"date": today, "hotspots": hotspots,
               "candidates": [{k: c.get(k, "") for k in ("id", "title", "publisher", "date", "snippet", "text")} for c in candidates]}
    messages = [{"role": "system", "content": system_prompt()},
                {"role": "user", "content": "请根据以下候选材料整理今天的动态：\n" + json.dumps(payload, ensure_ascii=False)}]
    try:
        result, usage = call_deepseek(key, model, base, messages)
    except RuntimeError as error:
        print(error)
        return
    items = build_items(result, candidates, hotspots)
    REVIEW.mkdir(parents=True, exist_ok=True)
    draft = {
        "schemaVersion": 1,
        "date": today,
        "status": "pending",
        "generatedAt": now.isoformat(timespec="seconds"),
        "model": model,
        "usage": usage,
        "process": "大模型初选起草，核对原文后发布",
        "reviewChecklist": [
            "逐条打开来源，核对数字、日期、机构名称与原文一致",
            "把聚合链接替换为原始报道链接，publisher 写原发媒体或机构",
            "按 docs/writing-style.md 修改措辞，删除无关或重复条目",
            "核对完成后将 status 改为 approved，再运行 python scripts/publish_digest.py",
        ],
        "items": items,
        "skipped": result.get("skipped", ""),
        "dataNotes": notes,
        "feedWarnings": errors,
        "candidates": candidates,
    }
    target.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Draft with {len(items)} items written to {target.relative_to(ROOT)} for review.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # A failed draft must never block the data refresh or the deployment.
        print("Daily digest draft failed:", error, file=sys.stderr)
