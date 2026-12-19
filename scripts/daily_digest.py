"""Draft the daily energy digest with DeepSeek Max-Thinking iterative executive-briefing loop.

Drafts are written to data/review/digest/YYYY-MM-DD.json with status "pending",
and deterministic verification in `auto_publish_verified.py` promotes verified items.

Resilience guarantees:
1. Direct first-party authoritative portal harvesting (国家能源局、国家统计局、国家发展改革委、中国能源新闻网/中国电力报、
   中国新闻网、U.S. EIA) runs ahead of Google News RSS so rate-limiting (HTTP 429) on `news.google.com` never
   leaves candidates stuck with aggregator URLs that `auto_publish_verified.py` quarantines.
2. Secondary commercial repost portals (新浪、搜狐、网易、东方财富、同花顺、今日头条、百家号、腾讯网、凤凰网、雪球等) are
   filtered out before URL resolution and prompt construction.
3. Supports `--catchup-days N` to automatically backfill recent missed calendar days, plus a deterministic
   verified-article fallback draft if the LLM API encounters a transient outage.
4. Check major electricity users before digest selection; --projects-only runs just that check.

Environment:
  DEEPSEEK_API_KEY      required unless --dry-run or --fallback-only; falls back deterministically on API error.
  DEEPSEEK_MODEL        optional; defaults to empirical winner in active-deepseek-config.json.
  DEEPSEEK_LOOP_ROUNDS  optional; defaults to empirical optimal round count (3–5) in active-deepseek-config.json.
  DEEPSEEK_BASE_URL     optional, defaults to https://api.deepseek.com.
"""

from __future__ import annotations

import argparse
import html
from http.client import IncompleteRead
from itertools import zip_longest
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
import digest_drafts as drafts
from international_sources import AGENT, collect_channel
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
BROWSER = AGENT
TOPICS = ["电力工程", "电力供需", "电力市场", "新能源", "水电", "政策", "南方区域", "煤炭", "天然气", "原油", "航运", "霍尔木兹海峡", "国际"]

AGGREGATOR_HOSTS = {"news.google.com", "news.yahoo.com", "www.msn.com", "finance.yahoo.com"}
SECONDARY_PORTAL_HOSTS = {
    "sohu.com", "sina.com.cn", "sina.cn", "163.com", "eastmoney.com", "10jqka.com.cn",
    "toutiao.com", "ixigua.com", "baijiahao.baidu.com", "mbd.baidu.com", "qq.com",
    "ifeng.com", "hexun.com", "jrj.com.cn", "cnfol.com", "xueqiu.com", "zaker.com", "36kr.com",
}
SECONDARY_PUBLISHER_RE = re.compile(
    r"(?:搜狐|新浪|手机新浪|网易|东方财富|财富号|同花顺|今日头条|百家号|腾讯新闻|腾讯网|企鹅号|凤凰网|凤凰财经|和讯|金融界|中金在线|雪球|Sohu|Sina|36氪)",
    re.I,
)

ENERGY_RELEVANCE_RE = re.compile(
    r"(电力|电网|用电|负荷|发电|水电|水库|核电|风电|光伏|新能源|储能|抽水蓄能|特高压|换流站|输变电|变电|柔直|GIL|管廊|燃机|气电|煤电|"
    r"能源|电煤|原煤|动力煤|煤炭|原油|石油|油轮|霍尔木兹|天然气|LNG|液化天然气|算力|数据中心|虚拟电厂|绿电|绿证|现货|电价|容量补偿|迎峰度冬|迎峰度夏|保供|供暖)"
)
NOISE_TITLE_RE = re.compile(r"(工资总额|薪酬|捐赠|公益|志愿|书画|摄影|竞赛|工会|团委|党风|纪检|招聘|公示|中标候选|羽毛球|演唱会|旅游|房价|住宅销售价格)")

# Direct first-party authoritative HTML listing portals (zero Google News dependency)
DIRECT_HTML_PORTALS = [
    {
        "feed": "中国能源新闻网·要闻",
        "publisher": "中国能源新闻网",
        "url": "https://www.cpnn.com.cn/news/hy/",
        "filter_energy": True,
    },
    {
        "feed": "中国能源新闻网·电力",
        "publisher": "中国能源新闻网",
        "url": "https://www.cpnn.com.cn/news/dianli2023/",
        "filter_energy": False,
    },
    {
        "feed": "中国能源新闻网·能源企业",
        "publisher": "中国能源新闻网",
        "url": "https://www.cpnn.com.cn/news/nyqy/",
        "filter_energy": True,
    },
    {
        "feed": "国家统计局·数据发布",
        "publisher": "国家统计局",
        "url": "https://www.stats.gov.cn/sj/zxfb/",
        "filter_energy": True,
    },
    {
        "feed": "国家能源局·官网发布",
        "publisher": "国家能源局",
        "url": "https://www.nea.gov.cn/",
        "filter_energy": True,
    },
    {
        "feed": "国家发展改革委·新闻发布",
        "publisher": "国家发展改革委",
        "url": "https://www.ndrc.gov.cn/xwdt/xwfb/index.html",
        "filter_energy": True,
    },
    {
        "feed": "国家发展改革委·通知政策",
        "publisher": "国家发展改革委",
        "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/index.html",
        "filter_energy": True,
    },
    {
        "feed": "中国新闻网·财经能源",
        "publisher": "中国新闻网",
        "url": "https://www.chinanews.com.cn/scroll-news/news1.html",
        "filter_energy": True,
    },
]

URL_DATE_PATTERNS = [
    re.compile(r"/t(20\d{2})(\d{2})(\d{2})_\d+\.(?:s?html?|htm)", re.I),
    re.compile(r"/(20\d{2})(\d{2})(\d{2})/[0-9a-zA-Z_-]+(?:/c)?\.(?:s?html?|htm)", re.I),
    re.compile(r"/(20\d{2})/(\d{2})-(\d{2})/\d+\.(?:s?html?|htm)", re.I),
    re.compile(r"/n\d/(20\d{2})/(\d{2})(\d{2})/c\d+-\d+\.(?:s?html?|htm)", re.I),
]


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
    ("官方发布", gnews("国家能源局 OR 国家发展改革委 OR 国家统计局 能源 OR 电力 OR 发电量 when:2d")),
    ("International", gnews("Strait of Hormuz oil OR LNG OR tanker when:2d", english=True)),
    ("International", gnews("IEA OR EIA OR OPEC oil OR gas market when:2d", english=True)),
    ("算力与新型负荷", gnews("算力中心 OR 数据中心用电 OR 算电协同 OR 虚拟电厂 OR 绿电直连 OR 车网互动 when:3d")),
    ("特高压与输变电工程", gnews("(特高压 OR 输变电工程 OR 换流站 OR 跨省通道 OR 柔直工程 OR 电网工程) (纳规 OR 核准 OR 开工 OR 贯通 OR 投产 OR 投运 OR 带电) when:3d")),
    ("电源与储能工程建设投产", gnews("(核电 OR 抽水蓄能 OR 水电站 OR 水风光 OR 燃机 OR 煤电项目 OR 海上风电 OR 独立储能) (核准 OR 开工 OR 并网 OR 投产 OR 商运 OR 倒送电) when:3d")),
    ("统计与规划发布", gnews("全社会用电量 OR 中电联 OR 规上工业发电量 OR 十五五电力规划 OR 新型储能 when:3d")),
    ("International Grid & Power Projects", gnews("(HVDC OR transmission line OR interconnector OR nuclear unit OR pumped storage OR grid-scale battery) (approved OR construction OR commissioned OR grid connection) when:4d", english=True)),
    ("International Grid & Power", gnews("electricity demand OR data center power OR NERC OR Ember OR ENTSO-E when:3d", english=True)),
    ("Frontier AI Power & Water", gnews("(OpenAI OR Google OR Microsoft OR Anthropic OR Meta OR LBNL OR EPRI) (\"electricity\" OR \"energy use\" OR \"watt-hours\" OR \"water and energy\" OR \"data center power\") when:4d", english=True)),
]


def _host_matches(host: str, domain_set: set[str]) -> bool:
    h = (host or "").lower().strip(".")
    if not h:
        return False
    return any(h == d or h.endswith("." + d) for d in domain_set)


def is_clean_primary_source(url: str, publisher: str = "") -> bool:
    info = urlsplit(str(url or "").strip())
    host = (info.hostname or "").lower()
    if info.scheme not in {"http", "https"} or not host:
        return False
    if host != "mp.weixin.qq.com" and (_host_matches(host, AGGREGATOR_HOSTS) or _host_matches(host, SECONDARY_PORTAL_HOSTS)):
        return False
    if publisher and SECONDARY_PUBLISHER_RE.search(publisher):
        return False
    return True


def fetch(url, timeout=22):
    request = Request(url, headers={
        "User-Agent": AGENT,
        "Accept": "text/html, application/rss+xml, application/xml, text/xml, */*",
        "Connection": "close",
    })
    with urlopen(request, timeout=timeout) as response:
        cs = response.headers.get_content_charset() or ""
        try:
            raw = response.read()
        except IncompleteRead as ir:
            if len(ir.partial) >= 4096:
                raw = ir.partial
                if b"<rss" in raw[:400] and b"</rss>" not in raw[-64:]:
                    end_item = raw.rfind(b"</item>")
                    if end_item != -1:
                        raw = raw[: end_item + 7] + b"</channel></rss>"
            else:
                raise
        return raw, cs


def decode_payload(raw: bytes, charset: str = "") -> str:
    if not charset:
        meta = re.search(rb'charset=["\']?([\w-]+)', raw[:4000], re.I)
        charset = meta.group(1).decode("ascii", "ignore") if meta else "utf-8"
    try:
        return raw.decode("gb18030" if charset.lower() in ("gb2312", "gbk") else charset, "replace")
    except LookupError:
        return raw.decode("utf-8", "replace")


def clean(text):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    return re.sub(r"\s+", " ", text).strip()


def infer_date_from_url(url: str) -> date | None:
    for pat in URL_DATE_PATTERNS:
        m = pat.search(url)
        if m:
            try:
                return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            except ValueError:
                continue
    return None


def collect_direct_portals(now: datetime, since: datetime) -> tuple[list[dict], list[str]]:
    """Harvest genuine first-party article links directly from official & industry portals."""
    items: list[dict] = []
    errors: list[str] = []
    since_day = since.date()
    today_day = now.date()
    rows, note, failed = collect_channel("eia_today", since_day.isoformat(), today_day.isoformat(), 14)
    items.extend(rows)
    if failed:
        errors.append(f"EIA Today in Energy {note}")

    for portal in DIRECT_HTML_PORTALS:
        base_url = portal["url"]
        try:
            raw, cs = fetch(base_url, timeout=18)
            page = decode_payload(raw, cs)
        except Exception as err:  # noqa: BLE001
            errors.append(f"{portal['feed']}: {err}")
            continue

        seen_hrefs: set[str] = set()
        for href, raw_title in re.findall(r'<a[^>]+href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', page, re.I | re.S):
            title = clean(raw_title)
            if len(title) < 9 or len(title) > 95 or NOISE_TITLE_RE.search(title):
                continue
            if portal["filter_energy"] and not ENERGY_RELEVANCE_RE.search(title):
                continue
            full_url = urljoin(base_url, href.strip())
            if full_url in seen_hrefs or not is_clean_primary_source(full_url, portal["publisher"]):
                continue
            pub_day = infer_date_from_url(full_url)
            if not pub_day or pub_day < since_day or pub_day > today_day:
                continue
            seen_hrefs.add(full_url)
            hh_mm = f"{min(now.hour, 23):02d}:{now.minute:02d}" if pub_day == today_day else "18:00"
            items.append({
                "title": title,
                "publisher": portal["publisher"],
                "date": f"{pub_day.isoformat()} {hh_mm}",
                "url": full_url,
                "feed": portal["feed"],
                "snippet": f"{portal['publisher']}一手直连发布：{title}",
                "isDirect": True,
            })
    return items, errors


def resolve_google(url, timeout=18):
    """Return the publisher URL behind a Google News RSS link, or None."""
    article = urlsplit(url).path.rstrip("/").split("/")[-1]
    page = urlopen(Request("https://news.google.com/articles/" + article, headers={"User-Agent": BROWSER}), timeout=timeout)
    text = page.read().decode("utf-8", "replace")
    signature = re.search(r'data-n-a-sg="([^"]+)"', text)
    stamp = re.search(r'data-n-a-ts="([^"]+)"', text)
    if not signature or not stamp:
        return None
    inner = json.dumps(["garturlreq", [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None, None, 0, 1],
                        "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0], article, int(stamp.group(1)), signature.group(1)])
    form = urlencode({"f.req": json.dumps([[["Fbv4je", inner, None, "generic"]]])}).encode()
    reply = urlopen(Request("https://news.google.com/_/DotsSplashUi/data/batchexecute", data=form, headers={
        "User-Agent": BROWSER, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"}), timeout=timeout)
    body = reply.read().decode("utf-8", "replace").split("\n\n", 1)[1]
    found = json.loads(json.loads(body)[0][2])[1]
    return found if isinstance(found, str) and found.startswith("http") else None


def article_text(url, limit=1200):
    """Fetch the paragraphs of an article (plus exact timestamp if visible) so the model works from full text."""
    response = urlopen(Request(url, headers={"User-Agent": BROWSER, "Connection": "close"}), timeout=18)
    try:
        raw = response.read(1_500_000)
    except IncompleteRead as ir:
        raw = ir.partial
    page = decode_payload(raw, response.headers.get_content_charset() or "")
    ts_match = re.search(r"(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})[日\s]+(\d{1,2}:\d{2})", page)
    exact_ts = None
    if ts_match:
        try:
            exact_ts = f"{int(ts_match.group(1)):04d}-{int(ts_match.group(2)):02d}-{int(ts_match.group(3)):02d} {ts_match.group(4).zfill(5)}"
        except ValueError:
            exact_ts = None
    page_clean = re.sub(r"(?is)<(script|style|nav|footer|header)[^>]*>.*?</\1>", " ", page)
    paragraphs = [clean(p) for p in re.findall(r"(?is)<p[^>]*>(.*?)</p>", page_clean)]
    paragraphs = [
        p for p in paragraphs
        if len(p) >= 18 and not re.search(r"版权所有|责任编辑|免责声明|京ICP备|互联网新闻信息服务许可证|Copyright|cookie", p, re.I)
    ]
    return " ".join(paragraphs)[:limit], exact_ts


def enrich(candidate):
    """Attach an article excerpt and refine publication timestamp when available."""
    if candidate.get("officialChannel") and candidate.get("text"):
        return candidate
    try:
        if urlsplit(candidate["url"]).hostname != "news.google.com":
            txt, exact_ts = article_text(candidate["url"])
            if txt:
                candidate["text"] = txt
            if exact_ts:
                candidate["date"] = exact_ts
    except Exception as error:  # noqa: BLE001
        candidate["enrichError"] = str(error)[:120]
    return candidate


def resolve_all(candidates):
    """Decode Google News links sequentially with rate-limit backoff."""
    direct_cnt = sum(1 for c in candidates if urlsplit(c["url"]).hostname != "news.google.com")
    max_gnews_attempts = 14 if direct_cnt >= 8 else 32
    attempted = 0
    refused = 0
    for candidate in candidates:
        if urlsplit(candidate["url"]).hostname != "news.google.com":
            continue
        if attempted >= max_gnews_attempts:
            candidate["enrichError"] = "skipped (sufficient direct primary candidates)"
            continue
        attempted += 1
        if refused >= 5:
            candidate["enrichError"] = "link not resolved (rate limited)"
            continue
        try:
            original = resolve_google(candidate["url"])
            if original:
                candidate["aggregatorUrl"], candidate["url"] = candidate["url"], original
                refused = 0
        except HTTPError as error:
            if error.code == 429:
                refused += 1
                time.sleep(4 + refused * 2)
            else:
                time.sleep(0.8)
            candidate["enrichError"] = f"link not resolved ({error.code})"
        except Exception as error:  # noqa: BLE001
            candidate["enrichError"] = f"link not resolved ({str(error)[:80]})"
        time.sleep(0.7)


def parse_feed(label, payload, since):
    items = []
    root = ET.fromstring(payload)
    for node in root.iter("item"):
        title = clean(node.findtext("title"))
        link = (node.findtext("link") or "").strip()
        source = node.find("source")
        default_pub = "U.S. EIA" if "eia.gov" in link else label
        publisher = clean(source.text) if source is not None and source.text else default_pub
        if publisher and title.endswith(" - " + publisher):
            title = title[: -len(publisher) - 3].strip()
        if SECONDARY_PUBLISHER_RE.search(publisher):
            continue
        try:
            published = parsedate_to_datetime(node.findtext("pubDate") or "").astimezone(CHINA)
        except (TypeError, ValueError):
            continue
        if not title or not link or published < since:
            continue
        snippet = clean(node.findtext("description"))
        if snippet.startswith(title):
            snippet = snippet[len(title):].strip(" -")
        is_direct = urlsplit(link).hostname != "news.google.com" and is_clean_primary_source(link, publisher)
        items.append({
            "title": title,
            "publisher": publisher,
            "date": published.strftime("%Y-%m-%d %H:%M"),
            "url": link,
            "feed": label,
            "snippet": snippet[:280],
            "isDirect": is_direct,
        })
    return items


def normal(title):
    return re.sub(r"[\W_]+", "", (title or "").lower())[:40]


def seen_titles(target_day: str):
    titles = set()
    digest = DATA / "digest.json"
    if digest.exists():
        for day in json.loads(digest.read_text(encoding="utf-8"))["days"][:10]:
            if day.get("date") == target_day:
                continue
            titles.update(normal(i["title"]) for i in day.get("items", []))
            titles.update(normal(s["title"]) for i in day.get("items", []) for s in i.get("sources", []))
    for path in sorted(REVIEW.glob("*.json"))[-5:]:
        if path.stem == target_day:
            continue
        draft = json.loads(path.read_text(encoding="utf-8"))
        for it in draft.get("items", []):
            if not it.get("drop"):
                titles.update(normal(it.get("title", "")))
    return titles


def collect(now, hours):
    since = now - timedelta(hours=hours)
    direct_items, errors = collect_direct_portals(now, since)
    rss_items = []
    def _pull_feed(entry):
        label, url = entry
        last_err = None
        for attempt in range(2):
            try:
                raw, _ = fetch(url, timeout=18)
                return parse_feed(label, raw, since)[:14], None
            except Exception as error:  # noqa: BLE001
                last_err = f"{label}: {error}"
                if not attempt:
                    time.sleep(1.0)
        return [], last_err

    with ThreadPoolExecutor(max_workers=5) as pool:
        for batch_items, err in pool.map(_pull_feed, FEEDS):
            rss_items += batch_items
            if err:
                errors.append(err)
    # Deduplicate keeping direct first-party URLs ahead of Google News RSS duplicates
    combined = sorted(direct_items, key=lambda i: i["date"], reverse=True) + sorted(rss_items, key=lambda i: i["date"], reverse=True)
    unique, keys = [], set()
    for item in combined:
        key = normal(item["title"])
        if key and key not in keys:
            keys.add(key)
            unique.append(item)
    return unique, errors


# 专项检索只使用预设公开词，不将台账内容、核查记录或用户输入作为网络查询。
PROJECT_FEEDS = [
    ("广东用电项目", "广东 (石化 OR 芯片 OR 数据中心 OR 汽车 OR 水泥)"),
    ("广西用电项目", "广西 (氧化铝 OR 电解铝 OR 钢铁 OR 化工 OR 电池)"),
    ("云南用电项目", "云南 (电解铝 OR 工业硅 OR 钢铁 OR 硅片)"),
    ("贵州用电项目", "贵州 (数据中心 OR 智算 OR 磷化工 OR 电解铝)"),
    ("海南用电项目", "海南 (炼化 OR 化工 OR 乙烯 OR 超充站 OR 数据中心)"),
    ("五省区重点产线", "(湛江巴斯夫 OR 鑫达旋窑 OR 中丝路氧化铝 OR 云南宏合 OR 永昌硅业 OR 穆光工贸)"),
    ("算力与装置进度", "(图灵新智运 OR 贵州信息园 OR 桐梓化工 OR 海南凯美特 OR 海南炼化)"),
]
PROJECT_STAGES = ("(节能审查 OR 开工 OR 封顶 OR 竣工 OR 上架 OR 试产 OR 投产 OR 达产 OR 检修 OR 延期 "
                  "OR 减产 OR 停运 OR 停产 OR 复产 OR 关停 OR 退出 OR 退役 OR 置换) when:7d")
PROJECT_PORTALS = [
    ("广州市发展改革委", "https://fgw.gz.gov.cn/tzgg/xmgg/"),
    ("云南省能源局", "https://nyj.yn.gov.cn/xwzx/nyxw/"),
    ("贵州省能源局", "https://nyj.guizhou.gov.cn/xwzx/gsgg/"),
    ("贵阳铝镁设计研究院", "https://gami.chinalco.com.cn/xwzx/gsyw/"),
    ("中建五局", "https://5bur.cscec.com/5bur/oa/dtxw/"),
]


def _project_listing(publisher, base, page, since, today):
    """保留同站原文和明确的发布日期。项目公示也可能提供重要进度。"""
    for item in re.findall(r"(?is)<li\b[^>]*>(.*?)</li>", page):
        link = re.search(r"""(?is)<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>(.*?)</a>""", item)
        if not link:
            continue
        title = clean(link[2])
        url = urljoin(base, html.unescape(link[1]).strip())
        if not title or urlsplit(url).hostname != urlsplit(base).hostname:
            continue
        stamp = infer_date_from_url(url)
        if not stamp:
            # 只读链接外侧的发布时间，不将标题中的计划投产日误作披露日。
            dates = re.findall(r"20\d{2}-\d{2}-\d{2}", clean(item[:link.start()] + item[link.end():]))
            if len(dates) != 1:
                continue
            try:
                stamp = date.fromisoformat(dates[0])
            except ValueError:
                continue
        if since <= stamp <= today:
            yield {"title": title, "date": stamp.isoformat(), "publisher": publisher,
                   "feed": publisher, "url": url, "isDirect": True}


def collect_project_leads(now, collected, projects):
    """先查直达目录，再补充五省区专项检索。候选仅送待核区，不回填每日要闻。"""
    from editorial_gate import current
    from track_demand_projects import is_project_lead, key

    since = now - timedelta(days=7)
    sources = PROJECT_PORTALS + [(name, gnews(query + " " + PROJECT_STAGES)) for name, query in PROJECT_FEEDS]

    def pull(source):
        name, url = source
        try:
            raw, encoding = fetch(url, timeout=8)
            if urlsplit(url).hostname == "news.google.com":
                # 无来源时 parse_feed 会以栏目名兜底，栏目名不能作为公开出版方。
                return [r for r in parse_feed(name, raw, since) if r["publisher"] != name][:20]
            page = decode_payload(raw, encoding)
            return list(_project_listing(name, url, page, since.date(), now.date()))[:60]
        except Exception as error:
            print(f"项目跟踪：{name} 取数失败（{type(error).__name__}）", file=sys.stderr)
            return None

    with ThreadPoolExecutor(max_workers=5) as pool:
        batches = list(pool.map(pull, sources))
    if not collected and all(batch is None for batch in batches):
        raise RuntimeError("项目专项源均不可用，保留原记录")
    # 同一原文只需还原一次。每轮限制还原次数，遇限流即停止，保留所有可用直达来源。
    leads, google = [], {}
    # 分来源轮流还原，避免第一省区占用全部配额。
    ordered = zip_longest(*(batch for batch in [collected, *batches] if batch))
    for row in (item for group in ordered for item in group if item):
        if not current(row, now.date(), now) or not is_project_lead(row, projects):
            continue
        url, publisher = row.get("url"), row.get("publisher")
        if not isinstance(url, str) or not publisher:
            continue
        if key(url, publisher):
            leads.append(dict(row))
        elif url.startswith(("https://news.google.com/rss/articles/", "https://news.google.com/articles/")):
            google.setdefault(url, row)
    for url, row in list(google.items())[:8]:
        try:
            original = resolve_google(url, timeout=5)
            if original and key(original, row["publisher"]):
                leads.append(dict(row, url=original, isDirect=True))
        except HTTPError as error:
            if error.code == 429:
                print("项目跟踪：链接还原遇到限流，保留可核对来源。", file=sys.stderr)
                break
        except Exception:
            continue  # 未取得原始链接的聚合报道不得进入待核列表。
    return leads


def refresh_project_tracking(now, collected, *, dry_run=False):
    from track_demand_projects import update_candidates
    path = DATA / "tracking" / "projects.json"
    if not path.is_file():
        return
    registry = json.loads(path.read_text(encoding="utf-8-sig"))
    if not registry.get("projects") or date.fromisoformat(registry["asOf"]) > now.date():
        return
    leads = collect_project_leads(now, collected, registry["projects"])
    result = update_candidates(leads, as_of=now.date().isoformat(), data_dir=DATA, dry_run=dry_run)
    print(f"项目跟踪：本次匹配 {len(leads)} 条，累计待核 {len(result['candidates'])} 条，"
          f"到期复核 {sum(r['due'] for r in result['reviews'])} 项。")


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
        "2. 从候选材料中精选 5 至 9 条与能源电力供需平衡、重大电力工程（特高压与输变电通道、核电、水风光、抽水蓄能、支撑煤气电、海上风电、独立储能的规划核准、开工建设与并网投产）、负荷特性、燃料量价、电力现货/容量市场及南方五省区关系最紧密的高价值动态；优先选用带有完整正文（text）与一手原发链接（directPrimary=true）的材料，同一事件多源报道合并为一条并完整列出全部 sourceIds。\n"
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
    user_prompt = "请按专报要闻标准筛选并提炼当日能源电力供需动态：\n" + json.dumps(payload, ensure_ascii=False)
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


def _infer_topics_and_stage(title: str, text: str) -> tuple[list[str], str | None, str | None]:
    blob = f"{title} {text}"
    topics: list[str] = []
    stage = None
    if re.search(r"(特高压|输变电|换流站|变电站|柔直|GIL|管廊|抽水蓄能|核电|水电站|燃机|气电|煤电项目|海上风电|独立储能)", blob):
        if re.search(r"(投产|投运|并网|商运|倒送电)", title):
            stage = "并网投产"
            topics.append("电力工程")
        elif re.search(r"(开工|贯通|穿越|建设|浇筑|吊装)", title):
            stage = "开工建设"
            topics.append("电力工程")
        elif re.search(r"(核准|批复|纳规)", title):
            stage = "规划核准"
            topics.append("电力工程")
    if re.search(r"(现货|市场化交易|电价|绿电交易|容量补偿)", blob):
        topics.append("电力市场")
    if re.search(r"(霍尔木兹|油轮|原油)", blob):
        topics.extend(["原油", "霍尔木兹海峡"])
    if re.search(r"(原煤|电煤|动力煤|煤炭)", blob):
        topics.append("煤炭")
    if re.search(r"(天然气|LNG)", blob):
        topics.append("天然气")
    if re.search(r"(水电|水库)", blob):
        topics.append("水电")
    if re.search(r"(风电|光伏|新能源|储能)", blob):
        topics.append("新能源")
    if re.search(r"(南方电网|广东|广西|云南|贵州|海南)", blob):
        topics.append("南方区域")
    if "电力供需" not in topics:
        topics.append("电力供需")
    dedup_topics = [t for i, t in enumerate(topics) if t in TOPICS and t not in topics[:i]][:3]
    hotspot = None
    if "霍尔木兹" in blob:
        hotspot = "hormuz-2026"
    elif re.search(r"(算力|数据中心|智算)", blob):
        hotspot = "aidc-power-2026"
    elif re.search(r"(迎峰度冬|寒潮|除冰|覆冰|供暖|度冬极值|最大电力负荷)", blob):
        hotspot = "winter-supply-2026"
    elif re.search(r"(十五五|现货|新型储能|市场化)", blob):
        hotspot = "grid-storage-15fyp-2026"
    return dedup_topics, stage, hotspot


def build_deterministic_fallback(candidates: list[dict], hotspots: list[dict]) -> tuple[dict, dict]:
    """Build a strictly factual, verbatim-excerpt fallback draft from verified direct-URL articles if DeepSeek fails."""
    direct_with_text = [
        c for c in candidates
        if is_clean_primary_source(c.get("url", ""), c.get("publisher", "")) and len(c.get("text") or "") >= 60
    ]
    chosen = direct_with_text[:6]
    items = []
    for c in chosen:
        sentences = [s.strip() for s in re.split(r"(?<=[。！？])", c["text"]) if len(s.strip()) >= 14]
        summary = "".join(sentences[:3])[:320] or c["text"][:260]
        topics, stage, hs = _infer_topics_and_stage(c["title"], summary)
        items.append({
            "title": c["title"][:48],
            "summary": summary,
            "topics": topics,
            "projectStage": stage,
            "region": "全国",
            "sourceIds": [c["id"]],
            "hotspot": hs,
            "confidence": "high",
            "reviewNote": "一手直连原文确定性兜底摘编（数字与表述均取自原发正文首段）。",
        })
    brief = "；".join(it["title"].rstrip("。；") for it in items[:4]) + "。" if items else ""
    result = {
        "overviewBrief": brief[:240],
        "items": items,
        "skipped": "DeepSeek接口不可用或超时，已自动切换为一手权威直连信源确定性摘编兜底。",
    }
    meta = {
        "engine": "deterministic-direct-portal-fallback",
        "model": "deterministic-fallback",
        "initialScore45": 0.0,
        "finalScore45": 0.0,
    }
    return result, meta


def build_items(result, candidates, hotspots):
    by_id = {c["id"]: c for c in candidates}
    hotspot_ids = {t["id"] for t in hotspots}
    items = []
    for raw in result.get("items", [])[:10]:
        ids = [i for i in raw.get("sourceIds", []) if i in by_id]
        # Prefer verified primary URLs; drop unresolved aggregator/repost sources when clean sources exist
        clean_ids = [i for i in ids if is_clean_primary_source(by_id[i]["url"], by_id[i]["publisher"])]
        use_ids = clean_ids or ids
        title, summary = str(raw.get("title", "")).strip(), str(raw.get("summary", "")).strip()
        if not use_ids or not title or not summary:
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
            "sources": [{k: by_id[i][k] for k in ("title", "publisher", "date", "url", "feed")} for i in use_ids],
        })
    return items


def select_candidates_for_day(collected: list[dict], target_day: str, is_today: bool, limit: int = 45) -> list[dict]:
    seen = seen_titles(target_day)
    target_dt = date.fromisoformat(target_day)
    min_day = (target_dt - timedelta(days=1)).isoformat()
    pool = []
    for c in collected:
        c_day = c["date"][:10]
        if c_day > target_day:
            continue
        if c_day < min_day:
            continue
        if normal(c["title"]) in seen:
            continue
        pool.append(dict(c))
    # Guarantee priority slots for direct first-party URLs before Google News RSS items
    direct = [c for c in pool if c.get("isDirect")]
    rss = [c for c in pool if not c.get("isDirect")]
    primary = direct[:min(28, limit)]
    return primary + rss[:limit - len(primary)]


def draft_single_day(
    target_day: str,
    now: datetime,
    collected: list[dict],
    errors: list[str],
    args,
    key: str,
) -> None:
    target = REVIEW / f"{target_day}.json"
    previous = drafts.open_draft(REVIEW, target_day, now, drafts.published_days(DATA))
    if previous is None:
        print(f"{target.name}: published, held or reviewed; no changes.")
        return
    existing_items = previous.get("items", [])
    if not args.force and len(existing_items) >= 4 and previous.get("overviewBrief"):
        print(f"{target.name}: complete draft already available.")
        return

    is_today = target_day == now.strftime("%Y-%m-%d")
    candidates = select_candidates_for_day(collected, target_day, is_today=is_today, limit=45)
    resolve_all(candidates)
    with ThreadPoolExecutor(max_workers=8) as pool:
        candidates = list(pool.map(enrich, candidates))
    from editorial_gate import current
    cutoff = date.fromisoformat(target_day)
    # Recheck the article's own timestamp after following links, before any model call.
    candidates = [c for c in candidates if current(c, cutoff, now)]
    for n, c in enumerate(candidates, 1):
        c["id"] = f"c{n}"
        c["directPrimary"] = is_clean_primary_source(c.get("url", ""), c.get("publisher", ""))

    notes = data_notes(now) if is_today else []
    hotspots = hotspot_topics()
    resolved_text = sum(1 for c in candidates if c.get("text"))
    clean_primary = [c for c in candidates if c["directPrimary"]]
    print(
        f"[{target_day}] {len(collected)} total collected -> {len(candidates)} day candidates "
        f"({len(clean_primary)} verified primary URLs, {resolved_text} with article text), {len(notes)} data notes."
    )
    for error in errors:
        print("feed warning:", error)

    if args.dry_run:
        print(json.dumps([
            {k: c.get(k) for k in ("id", "title", "publisher", "date", "url", "directPrimary", "enrichError")}
            | {"text": (c.get("text") or "")[:120]}
            for c in candidates[:10]
        ], ensure_ascii=False, indent=1))
        return

    if len(candidates) < 3:
        print(f"[{target_day}] Too few new candidates ({len(candidates)}); no draft written.")
        return

    # Feed strictly clean primary-URL candidates to DeepSeek whenever >= 6 exist so zero items get quarantined
    prompt_cands = clean_primary if len(clean_primary) >= 6 else candidates
    model, rounds, effort = get_scenario_settings("daily_digest", args.model, args.loop_rounds)
    base = os.environ.get("DEEPSEEK_BASE_URL", "").strip() or "https://api.deepseek.com"
    payload = {
        "date": target_day,
        "hotspots": hotspots,
        "candidates": [
            {k: c.get(k, "") for k in ("id", "title", "publisher", "date", "directPrimary", "snippet", "text")}
            for c in prompt_cands
        ],
    }

    result, loop_meta = None, None
    if key and not args.fallback_only:
        try:
            result, loop_meta = draft_digest_with_loop(key, model, base, payload, rounds=rounds)
        except (OffPeakWindowGuardError, RuntimeError, OSError, ValueError) as error:
            print(f"[{target_day}] DeepSeek loop failed ({error}); activating deterministic primary-portal fallback.")
    if not result:
        result, loop_meta = build_deterministic_fallback(candidates, hotspots)
        rounds, effort = 0, None

    items = build_items(result, candidates, hotspots)
    # Existing material wins over repeated titles and source URLs on a retry.
    titles = {normal(it["title"]) for it in existing_items}
    urls = {src.get("url") for it in existing_items for src in it.get("sources", [])}
    items = [it for it in items if normal(it["title"]) not in titles
             and not any(src.get("url") in urls for src in it["sources"])]
    if not items:
        print(f"[{target_day}] No publishable items built; skipping write.")
        return

    REVIEW.mkdir(parents=True, exist_ok=True)
    process_desc = (
        f"DeepSeek（{loop_meta['model']} · effort={effort} · {rounds}轮专报自审迭代）初选起草，原文核验后发布"
        if loop_meta.get("model") != "deterministic-fallback"
        else "权威直连一手信源确定性自动摘编（原文首段核验兜底）"
    )
    draft = {
        **previous,
        "schemaVersion": 1,
        "date": target_day,
        "status": "pending",
        "generatedAt": now.isoformat(timespec="seconds"),
        "model": loop_meta["model"],
        "reasoningEffort": effort,
        "loopRounds": rounds,
        "usage": loop_meta,
        "process": process_desc,
        "reviewChecklist": [
            "逐条打开来源，核对数字、日期、机构名称与原文一致",
            "把聚合链接替换为原始报道链接，publisher 写原发媒体或机构",
            "按 docs/writing-style.md 核对专报提炼性与术语准确性",
            "核对完成后由 auto_publish_verified.py 或 publish_digest.py 发布",
        ],
        "overviewBrief": str(result.get("overviewBrief") or "").strip()[:260],
        "items": existing_items + items,
        "skipped": result.get("skipped", ""),
        "dataNotes": notes,
        "feedWarnings": errors,
        "candidates": candidates,
    }
    for key_name in ("dataNotes", "feedWarnings", "candidates"):
        prior = previous.get(key_name, [])
        draft[key_name] = prior + [v for v in draft[key_name] if v not in prior]
    if previous.get("overviewBrief"):
        draft["overviewBrief"] = previous["overviewBrief"]
    if target_day in drafts.published_days(DATA):
        return
    drafts.save_draft(target, previous, draft)
    print(
        f"[{target_day}] Draft with {len(items)} items ({loop_meta['model']}, "
        f"score {loop_meta.get('initialScore45')}->{loop_meta.get('finalScore45')}) written to {target.relative_to(ROOT)}."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--hours", type=int, default=42, help="look-back window for news items")
    parser.add_argument("--date", default="", help="draft a specific YYYY-MM-DD date")
    parser.add_argument("--catchup-days", type=int, default=1, help="automatically backfill up to N missed previous days")
    parser.add_argument("--force", action="store_true", help="supplement an unreviewed pending draft only")
    parser.add_argument("--model", default="", help="override DeepSeek model name")
    parser.add_argument("--loop-rounds", type=int, default=0, help="number of self-refinement rounds (3-5)")
    parser.add_argument("--dry-run", action="store_true", help="collect candidates without calling the model")
    parser.add_argument("--fallback-only", action="store_true", help="use deterministic direct-portal fallback without LLM")
    parser.add_argument("--projects-only", action="store_true", help="只更新重大用电项目待核线索，不生成要闻，不调用模型")
    args = parser.parse_args()

    now = datetime.now(CHINA)
    today = now.strftime("%Y-%m-%d")
    if args.projects_only:
        if args.date and args.date != today:
            parser.error("专项采集仅限当日，历史复演请使用对应起报记录")
        refresh_project_tracking(now, [], dry_run=args.dry_run)
        return
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key and not args.dry_run and not args.fallback_only:
        print("DEEPSEEK_API_KEY is not set; using deterministic primary-portal fallback mode.")
        args.fallback_only = True

    if args.date:
        try:
            requested = date.fromisoformat(args.date)
        except ValueError:
            parser.error("--date must be YYYY-MM-DD")
        if requested.isoformat() != args.date or requested > now.date():
            parser.error("--date must be YYYY-MM-DD and cannot be in the future")
        days = [requested]
    else:
        days = [now.date() - timedelta(days=offset)
                for offset in range(max(0, args.catchup_days), -1, -1)]
    published = drafts.published_days(DATA)
    target_days = [d.isoformat() for d in days
                   if drafts.open_draft(REVIEW, d.isoformat(), now, published) is not None]
    collected, errors = [], []
    if target_days:
        age = (now.date() - date.fromisoformat(target_days[0])).days
        lookback_hours = max(args.hours, (age + 2) * 24)
        collected, errors = collect(now, lookback_hours)

    # 当日要闻已发布时，后续调度仍可检查项目进度。补录历史要闻不改变当前项目版本。
    if (not args.date or args.date == today) and (DATA / "tracking" / "projects.json").is_file():
        try:
            refresh_project_tracking(now, collected, dry_run=args.dry_run)
        except Exception as error:
            print(f"项目跟踪未更新，原有要闻流程继续：{error}", file=sys.stderr)

    for d_str in target_days:
        draft_single_day(d_str, now, collected, errors, args, key)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Daily digest draft failed:", error, file=sys.stderr)
        sys.exit(1)
