"""Discover national energy policies on official indexes and preserve curated analyses.

Run with Python 3.10+ from any directory. No API keys or external packages are needed.
"""

import hashlib
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


TARGET = Path(__file__).resolve().parents[1] / "data" / "policies.json"
CHINA = timezone(timedelta(hours=8))
SOURCES = [
    ("ndrc-notices", "国家发展改革委 · 通知", "https://www.ndrc.gov.cn/xxgk/zcfb/tz/index.html"),
    ("ndrc-rules", "国家发展改革委 · 规范性文件", "https://www.ndrc.gov.cn/xxgk/zcfb/ghxwj/index.html"),
    ("nea-index", "国家能源局贵州监管办 · 国家政策索引", "https://gzb.nea.gov.cn/xxgk/zcfg/"),
]
OFFICIAL_HOSTS = {"www.ndrc.gov.cn", "www.nea.gov.cn", "gzb.nea.gov.cn"}
DAY = re.compile(r"(?<!\d)(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})(?:日)?(?!\d)")
NUMBER = re.compile(r"(?:发改[\u4e00-\u9fff]{1,8}|国能[\u4e00-\u9fff]{1,8})[〔\[【](20\d{2})[〕\]】]\s*\d+\s*号")
EXCLUSIONS = ("征求", "征集意见", "答记者问", "政策解读", "举报", "负责人薪酬", "公示", "中标",
              "安全生产费用提取", "许可证注销", "信用评价", "设施许可证")
TOPICS = (
    ("flex", ("虚拟电厂", "需求响应", "需求侧", "储能", "调节能力", "负荷管理", "车网互动", "辅助服务")),
    ("transition", ("绿证", "绿电", "非化石", "可再生能源", "碳排放", "消纳", "水风光", "新能源融合", "绿氢")),
    ("market", ("电力市场", "电力交易", "电价", "电力现货", "容量电价", "电力中长期", "输配电价", "输电价格", "供电企业信息公开")),
    ("supply", ("保供", "煤炭", "煤矿", "煤电", "原油", "石油", "天然气", "油气", "核电", "气电", "燃气轮机")),
    ("planning", ("电力系统", "能源体系", "电力", "电网", "分布式能源", "风电", "光伏", "水电", "电气化")),
)
# Explicit national policy scopes outrank generic title words such as 新能源 or 电力.
MARKET_TITLE = ("上网电价", "输配电价", "中长期市场")
EVIDENCE_WORDS = ("响应", "顶峰", "削峰", "调峰", "调节", "备用", "供应", "保供", "输送", "消纳", "交易", "核算")
DETAIL_HOST = {"ndrc-notices": "www.ndrc.gov.cn", "ndrc-rules": "www.ndrc.gov.cn", "nea-index": "www.nea.gov.cn"}
MAX_BYTES = 3 * 1024 * 1024


def normalized(text):
    return re.sub(r"\s+", " ", text).strip()


def issue_number(text):
    match = NUMBER.search(text)
    return re.sub(r"\s+", "", match.group()) if match else ""


def iso_day(text):
    match = DAY.search(text or "")
    if match:
        try:
            return date(*map(int, match.groups())).isoformat()
        except ValueError:
            pass
    return None


def official_url(raw, base):
    url = urlsplit(urljoin(base, raw))
    if (url.hostname not in OFFICIAL_HOSTS or url.scheme not in {"https", "http"}
            or url.username or url.password or url.port):
        raise ValueError("来源链接不属于已配置的官方站点")
    return urlunsplit(("https", url.hostname, url.path, url.query, ""))


class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        target = official_url(newurl, request.full_url)
        return super().redirect_request(request, fp, code, msg, headers, target)


def fetch(url):
    url = official_url(url, url)
    opener = build_opener(OfficialRedirect())
    request = Request(url, headers={"User-Agent": "EnergySupplyDemandLab/1.0 (+https://github.com/ooexia0/energy-supply-demand-lab)"})
    for attempt in range(2):
        try:
            with opener.open(request, timeout=12) as response:
                raw = response.read(MAX_BYTES + 1)
                charset = response.headers.get_content_charset()
            if len(raw) > MAX_BYTES:
                raise ValueError("网页超过预期大小")
            for encoding in dict.fromkeys([charset, "utf-8-sig", "gb18030"]):
                if not encoding:
                    continue
                try:
                    return raw.decode(encoding)
                except (LookupError, UnicodeError):
                    continue
            raise ValueError("无法识别正文编码")
        except OSError:
            if attempt:
                raise
            time.sleep(1)


class OfficialHTML(HTMLParser):
    """Extract links and document paragraphs while ignoring scripts, navigation copy and styles."""

    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.meta = {}
        self.paragraphs = []
        self.text = []
        self.anchor = None
        self.paragraph = None
        self.skip = 0
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag in ("script", "style"):
            self.skip += 1
        if self.skip:
            return
        if tag == "meta":
            self.meta[(values.get("name") or "").lower()] = values.get("content") or ""
        if tag == "a":
            self.anchor = [values.get("href") or "", values.get("title") or "", []]
        if tag == "p":
            self.paragraph = []

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1
            return
        if self.skip:
            return
        if tag == "a" and self.anchor is not None:
            href, title, parts = self.anchor
            self.links.append((href, normalized(title), normalized(" ".join(parts))))
            self.anchor = None
        if tag == "p" and self.paragraph is not None:
            self.paragraphs.append(normalized("".join(self.paragraph)))
            self.paragraph = None

    def handle_data(self, value):
        if self.skip:
            return
        self.text.append(value)
        if self.anchor is not None:
            self.anchor[2].append(value)
        if self.paragraph is not None:
            self.paragraph.append(value)


def classification(title):
    if any(word in title for word in EXCLUSIONS):
        return None
    if any(word in title for word in MARKET_TITLE):
        return "market"
    return next((key for key, words in TOPICS if any(word in title for word in words)), None)


def entries(html, source, index_url):
    """Each index has a date-coded document link. NEA's local index also prints its own date."""
    rows = {}
    for href, heading, label in OfficialHTML(html).links:
        try:
            url = official_url(href, index_url)
        except ValueError:
            continue
        target = urlsplit(url)
        if target.hostname != DETAIL_HOST[source]:
            continue
        if source == "nea-index":
            path = re.fullmatch(r"/(20\d{6})/[A-Fa-f\d]{32}/c\.html", target.path)
        else:
            section = "tz" if source == "ndrc-notices" else "ghxwj"
            path = re.fullmatch(rf"/xxgk/zcfb/{section}/\d{{6}}/t(20\d{{6}})_\d+(?:_ext)?\.html", target.path)
        if not path:
            continue
        stamp = path[1]
        try:
            published = datetime.strptime(stamp, "%Y%m%d").date().isoformat()
        except ValueError:
            continue
        if source == "nea-index":
            published = iso_day(label) or published
        title = normalized(re.sub(r"\s*20\d\d-\d\d-\d\d\s*$", "", heading or label))
        if len(title) >= 5:
            rows[url] = (url, title, published)
    if not rows:
        raise ValueError("官方栏目未识别到文档条目，保留既有政策")
    return list(rows.values())


def title_key(text):
    # Strip book-title marks, publishing boilerplate and docket so the same file
    # linked from a second agency is recognized. Keep years and amended-edition text.
    book = re.search(r"《(.+?)》", text)
    if book:
        text = book[1]
    text = re.sub(r"^.*?关于", "", text)
    text = NUMBER.sub("", text)
    return re.sub(r"[\s《》“”()（）\[\]。，、]", "", text)


def select_passages(page):
    # Return short verbatim passages only if found in a substantive clause. A
    # covering notice pointing solely to a PDF must not acquire invented provisions.
    results = []
    for paragraph in page.paragraphs:
        for clause in re.split(r"[。；]", paragraph):
            clause = normalized(clause)
            if not 12 <= len(clause) <= 65:
                continue
            if any(term in clause for term in ("印发给你们", "制定本", "各有关", "附件", "负责人", "研究制定",
                                               ".pdf", ".ofd", "相关解读", "为贯彻", "为深入贯彻", "重要意义")):
                continue
            hits = [clause.index(term) for term in EVIDENCE_WORDS if term in clause]
            if hits:
                start = max(0, min(hits) - 8)
                stop = min(len(clause), start + 22)
                snippet = ("…" if start else "") + clause[start:stop] + ("…" if stop < len(clause) else "")
                results.append(snippet)
            if len(results) == 2:
                return list(dict.fromkeys(results))
    return list(dict.fromkeys(results))


def discover(row, source, today):
    url, title, listed = row
    page = OfficialHTML(fetch(url))
    body = normalized(" ".join(page.text))
    if len(body) < 80 or not any(label in body for label in ("国家发展改革委", "国家能源局", "国家发展和改革委员会")):
        raise ValueError("来源正文未通过完整性校验")
    title = normalized(page.meta.get("articletitle") or title)
    category = classification(title)
    if category is None:
        return None
    if source == "nea-index":
        date_type = "栏目收录日期"
        published = listed
    else:
        date_type = "公开日期"
        match = re.search(r"发布时间\s*[：:]\s*(20[0-9/年日月-]+)", body)
        published = iso_day(match[1]) if match else iso_day(page.meta.get("pubdate"))
        if not published:
            raise ValueError("正文未标示可核实的公开日期")
    if not "2000-01-01" <= published <= today.isoformat():
        raise ValueError("来源日期异常")
    number = issue_number(title)
    if not number:
        # An inline reference often names the superseded rule. Accept only a
        # standalone document number in the issuing block.
        for paragraph in page.paragraphs[:8]:
            compact = re.sub(r"\s+", "", paragraph)
            if NUMBER.fullmatch(compact):
                number = compact
                break
    # A reference to a higher-level policy alone does not prove the issuing
    # agency. Keep the provenance explicit when it has not been editorially reviewed.
    m = re.search(r"制发日期\s*[：:]\s*(20[0-9/年日月-]+)", body)
    issued = iso_day(m[1]) if m else None
    if issued and issued > published:
        issued = None
    if title.startswith("国家能源局综合司关于"):
        issuer = "国家能源局综合司"
    elif title.startswith("国家能源局关于"):
        issuer = "国家能源局"
    else:
        issuer = "发文机关待复核"
    return {
        "id": "auto-" + hashlib.sha256(url.encode()).hexdigest()[:16],
        "title": title, "category": category, "issuer": issuer, "number": number,
        "date": published, "dateType": date_type, "issuedDate": issued, "url": url,
        "sourceName": "国家能源局" if source == "nea-index" else "国家发展改革委",
        "highlights": select_passages(page), "highlightKind": "自动定位原文片段",
        "impact": "条款的适用范围、实施时间及对供需研究的影响待核读。",
        "reviewStatus": "pending", "locator": "官方正文或所附政策文件",
    }


def synchronize(catalog, fetch_index=fetch):
    now = datetime.now(CHINA)
    stamp = now.isoformat(timespec="seconds")
    today = now.date()
    items = list(catalog["items"])
    urls = {item["url"] for item in items}
    numbers = {item["number"] for item in items if item["number"]}
    titles = {title_key(item["title"]) for item in items}
    history = {s["id"]: s for s in catalog["sync"].get("sources", [])}
    reports = []
    for source, name, url in SOURCES:
        old = history.get(source, {})
        last = old.get("lastSuccess")
        cutoff = date.fromisoformat(last[:10]) - timedelta(days=14) if last else today - timedelta(days=90)
        report = {"id": source, "name": name, "url": url, "lastSuccess": last, "checked": 0, "added": 0}
        failures = []
        try:
            rows = entries(fetch_index(url), source, url)
            report["checked"] = len(rows)
            todo = [row for row in rows if row[0] not in urls and row[2] >= cutoff.isoformat()
                    and row[2] <= today.isoformat() and classification(row[1]) and title_key(row[1]) not in titles
                    and (not issue_number(row[1]) or issue_number(row[1]) not in numbers)]
            with ThreadPoolExecutor(max_workers=3) as pool:
                tasks = [(row, pool.submit(discover, row, source, today)) for row in todo]
                for row, task in tasks:
                    try:
                        item = task.result()
                    except (OSError, ValueError) as exc:
                        failures.append(f"{row[1]}：{exc}")
                        continue
                    if item is None:
                        continue
                    key = title_key(item["title"])
                    if key in titles or (item["number"] and item["number"] in numbers):
                        continue
                    items.append(item)
                    titles.add(key)
                    urls.add(item["url"])
                    if item["number"]:
                        numbers.add(item["number"])
                    report["added"] += 1
            if failures:
                report.update(status="partial", message=f"{len(failures)}份正文待重试")
            else:
                report.update(status="ok", message="已检查公开目录", lastSuccess=stamp)
        except (OSError, ValueError) as exc:
            failures.append(str(exc))
            report.update(status="failed", message="目录暂不可用，保留此前记录")
        for failure in failures:
            print(f"{name} | {failure}", file=sys.stderr)
        reports.append(report)
    statuses = [s["status"] for s in reports]
    state = "ok" if all(s == "ok" for s in statuses) else "failed" if all(s == "failed" for s in statuses) else "partial"
    added = sum(s["added"] for s in reports)
    if state != "failed":
        catalog["asOf"] = today.isoformat()
    catalog["items"] = sorted(items, key=lambda item: (item["date"], item["title"]), reverse=True)
    catalog["sync"] = {
        "status": state, "lastAttempt": stamp,
        "lastSuccess": stamp if state == "ok" else catalog["sync"].get("lastSuccess"),
        "message": f"已检查{sum(s['checked'] > 0 for s in reports)}/{len(reports)}个栏目，新增{added}份待研判政策。",
        "sources": reports,
    }
    return state


def main():
    catalog = json.loads(TARGET.read_text(encoding="utf-8"))
    if catalog.get("schemaVersion") != 1 or not catalog.get("items"):
        raise ValueError("既有政策快照不完整，已停止更新")
    state = synchronize(catalog)
    temp = TARGET.with_suffix(".json.tmp")
    temp.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(TARGET)
    print(catalog["sync"]["message"])
    return 1 if state == "failed" else 0


if __name__ == "__main__":
    sys.exit(main())
