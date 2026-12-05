"""Discover national energy policies on official indexes and preserve curated analyses.

Run with Python 3.10+ from any directory. No API keys or external packages are needed.
"""

import argparse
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
    ("ndrc-orders", "国家发展改革委 · 部门规章", "https://www.ndrc.gov.cn/xxgk/zcfb/fzggwl/index.html"),
    ("ndrc-plans", "国家发展改革委 · 规划文本", "https://www.ndrc.gov.cn/xxgk/zcfb/ghwb/index.html"),
    ("ndrc-bulletins", "国家发展改革委 · 通知公告", "https://www.ndrc.gov.cn/xwdt/tzgg/index.html"),
    ("nea-home", "国家能源局 · 本部正式文件", "https://www.nea.gov.cn/"),
    ("nea-index", "国家能源局贵州监管办 · 国家政策索引", "https://gzb.nea.gov.cn/xxgk/zcfg/"),
    ("gov-mirror", "生态环境部 · 国务院有关文件", "https://www.mee.gov.cn/zcwj/gwywj/"),
]
OFFICIAL_HOSTS = {"www.ndrc.gov.cn", "www.nea.gov.cn", "gzb.nea.gov.cn", "www.mee.gov.cn"}
# The regulator's index still points to a soft 404 for this item. Both URLs
# are on the original issuing agency's site; the replacement carries its formal notice.
VERIFIED_REPLACEMENTS = {
    "https://www.nea.gov.cn/20260807/d642247193994b779ae516e739fda224/c.html":
    "https://www.nea.gov.cn/20260807/f098081c878044999a75f7ed82688e7f/c.html",
}
ARCHIVE_START = "2021-01-01"
COVERAGE_NOTE = ("收录国家层面的法律、行政法规、部门规章、规划和正式政策文件，保留原发机关和来源日期。"
                 "国家发展改革委、国家能源局及国务院有关文件栏目每日检查；有分页的栏目逐批向前回查至2021年。"
                 "更早的重要法律、基础制度按专题补录。各栏目进度见来源同步记录。")
PAGED_SOURCES = {"ndrc-notices", "ndrc-rules", "ndrc-orders", "ndrc-plans", "ndrc-bulletins", "gov-mirror"}
DAY = re.compile(r"(?<!\d)(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})(?:日)?(?!\d)")
NUMBER = re.compile(r"(?:发改[\u4e00-\u9fff]{1,8}|国能[\u4e00-\u9fff]{1,8})[〔\[【](20\d{2})[〕\]】]\s*\d+\s*号")
EXCLUSIONS = ("征求", "征集意见", "答记者问", "政策解读", "举报", "负责人薪酬", "公示", "中标",
              "安全生产费用提取", "许可证注销", "信用评价", "设施许可证", "项目核准", "项目核准的批复",
              "招标公告", "项目申报", "工程核准", "注册登记", "典型案例", "解读", "图解", "政策问答", "答复", "新闻发布会", "一图读懂")
TOPICS = (
    ("flex", ("虚拟电厂", "需求响应", "需求侧", "储能", "调节能力", "负荷管理", "车网互动", "辅助服务")),
    ("transition", ("绿证", "绿电", "非化石", "可再生能源", "碳排放", "消纳", "水风光", "新能源融合", "绿氢")),
    ("market", ("电力市场", "电力交易", "电价", "电力现货", "容量电价", "电力中长期", "输配电价", "输电价格", "供电企业信息公开")),
    ("supply", ("保供", "煤炭", "煤矿", "煤电", "原油", "石油", "天然气", "油气", "核电", "气电", "燃气轮机")),
    ("planning", ("电力系统", "能源体系", "电力", "电网", "分布式能源", "风电", "光伏", "水电", "电气化", "能源发展", "能源法")),
)
# Explicit national policy scopes outrank generic title words such as 新能源 or 电力.
MARKET_TITLE = ("上网电价", "输配电价", "中长期市场")
EVIDENCE_WORDS = ("响应", "顶峰", "削峰", "调峰", "调节", "备用", "供应", "保供", "输送", "消纳", "交易", "核算")
DETAIL_PATH = {
    "ndrc-notices": "/xxgk/zcfb/tz/", "ndrc-rules": "/xxgk/zcfb/ghxwj/",
    "ndrc-orders": "/xxgk/zcfb/fzggwl/", "ndrc-plans": "/xxgk/zcfb/ghwb/",
    "ndrc-bulletins": "/xwdt/tzgg/", "gov-mirror": "/zcwj/gwywj/",
}
MAX_BYTES = 3 * 1024 * 1024
DECREE = re.compile(r"(?:中华人民共和国\s*)?(国务院令|国家发展改革委令|国家发展和改革委员会令)\s*第\s*(\d+)\s*号")
ROSTER_NOTICES = (
    re.compile(r"全国新增建档立卡新能源发电.{0,25}项目情况的公告"),
    re.compile(r"煤矿智能化技术升级应用试点项目名单"),
    re.compile(r"(?:春耕.{0,12})?化肥保供稳价"),
)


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
    result = urlunsplit(("https", url.hostname, url.path, url.query, ""))
    return VERIFIED_REPLACEMENTS.get(result, result)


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
        self.article_images = []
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
        if tag == "img" and self.paragraph is not None:
            self.article_images.append((values.get("src") or "", values.get("alt") or ""))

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
    if any(word in title for word in EXCLUSIONS) or any(rule.search(title) for rule in ROSTER_NOTICES):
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
        host = "www.nea.gov.cn" if source.startswith("nea-") else urlsplit(index_url).hostname
        if target.hostname != host:
            continue
        if source.startswith("nea-"):
            path = re.fullmatch(r"/(20\d{6})/[A-Fa-f\d]{32}/c\.html", target.path)
        else:
            prefix = re.escape(DETAIL_PATH[source])
            path = re.fullmatch(rf"{prefix}\d{{6}}/t(20\d{{6}})_\d+(?:_ext)?\.s?html", target.path)
        if not path:
            continue
        stamp = path[1]
        try:
            published = datetime.strptime(stamp, "%Y%m%d").date().isoformat()
        except ValueError:
            continue
        if source.startswith("nea-"):
            published = iso_day(label) or published
        title = normalized(re.sub(r"\s*20\d\d-\d\d-\d\d\s*$", "", heading or label))
        if source == "nea-home" and not re.search(r"关于.+(?:通知|决定|意见|公告|复函|方案)\s*$|^中华人民共和国.+法$|条例》?全文", title):
            continue
        if len(title) >= 5:
            rows[url] = (url, title, published)
    if not rows:
        raise ValueError("官方栏目未识别到文档条目，保留既有政策")
    return list(rows.values())


def title_key(text):
    # Strip book-title marks, publishing boilerplate and docket so the same file
    # linked from a second agency is recognized. Keep years and amended-edition text.
    books = re.findall(r"《([^《》]+?)》", text)
    if books:
        text = "、".join(books)
    text = re.sub(r"^.*?关于", "", text)
    text = NUMBER.sub("", text)
    text = DECREE.sub("", text)
    return re.sub(r"[\s《》“”()（）\[\]。，、]", "", text)


def same_document(known, title, year, number):
    numbers = known.get((title_key(title), year), set())
    return bool(numbers) and (not number or not all(numbers) or number in numbers)


def decree_identity(item):
    # A shared issuing notice can include several separately titled rules.
    # Only collapse an identical formal title with an identical order/version.
    match = DECREE.search(item.get("number", "")) or DECREE.search(item["title"])
    if not match:
        return None
    issuer = "国务院" if match[1] == "国务院令" else "国家发展改革委"
    # Department order numbering can restart. Preserve separately issued editions.
    edition_year = "" if issuer == "国务院" else (item.get("issuedDate") or item["date"])[:4]
    return (issuer, edition_year, match[2], title_key(item["title"]))


def tidy_catalog(catalog):
    items = catalog["items"]
    dropped = set()
    preferred = {}
    def priority(row):
        return (row["id"].startswith("auto-"), row.get("reviewStatus") != "reviewed", row["id"])

    for item in items:
        if any(rule.search(item["title"]) for rule in ROSTER_NOTICES):
            dropped.add(item["id"])
            continue
        signature = decree_identity(item)
        if signature is None:
            continue
        other = preferred.get(signature)
        if other is not None:
            # Stable human-assigned identifiers are linked from existing research pages.
            winner, duplicate = sorted((item, other), key=priority)
            dropped.add(duplicate["id"])
            preferred[signature] = winner
        else:
            preferred[signature] = item
    catalog["items"] = [item for item in items if item["id"] not in dropped]
    return sorted(dropped)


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


def attached_official_document(page, url, title):
    # A short covering page can publish the entire instrument as a linked file or scan.
    # Match the document title. Generic download links and page furniture do not suffice.
    article_title = page.meta.get("articletitle") or ""
    key = title_key(title)
    if not article_title or len(key) < 5 or title_key(article_title) != key:
        return False
    assets = [(href, heading + label, False) for href, heading, label in page.links]
    assets.extend((src, alt, True) for src, alt in page.article_images)
    for href, label, is_image in assets:
        try:
            path = urlsplit(official_url(href, url)).path.lower()
        except ValueError:
            continue
        if key not in title_key(label):
            continue
        suffixes = (".png", ".jpg", ".jpeg", ".webp") if is_image else (".pdf", ".ofd", ".doc", ".docx")
        if path.endswith(suffixes):
            return True
    return False


def discover(row, source, today):
    url, title, listed = row
    url = official_url(url, url)
    page = OfficialHTML(fetch(url))
    body = normalized(" ".join(page.text))
    title = normalized(page.meta.get("articletitle") or title)
    category = classification(title)
    if category is None:
        return None
    if "找不到页面了" in body or "5秒之后将返回首页" in body:
        raise ValueError("官方链接返回页面不存在，待核实原文")
    authority = any(label in body for label in ("国家发展改革委", "国家能源局", "国家发展和改革委员会", "国务院", "生态环境部"))
    if not ((len(body) >= 80 and authority) or attached_official_document(page, url, title)):
        raise ValueError("来源正文未通过完整性校验")
    if source.startswith("nea-"):
        date_type = "栏目收录日期"
        published = listed
    else:
        date_type = "公开日期"
        match = re.search(r"发布时间\s*[：:]\s*(20[0-9/年日月-]+)", body)
        published = iso_day(match[1]) if match else iso_day(page.meta.get("pubdate"))
        if not published:
            published, date_type = listed, "官方目录日期"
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
    elif title.startswith("国务院办公厅"):
        issuer = "国务院办公厅"
    elif title.startswith("国务院关于"):
        issuer = "国务院"
    elif source == "ndrc-orders":
        issuer = "国家发展改革委"
    else:
        issuer = "发文机关待复核"
    return {
        "id": "auto-" + hashlib.sha256(url.encode()).hexdigest()[:16],
        "title": title, "category": category, "issuer": issuer, "number": number,
        "date": published, "dateType": date_type, "issuedDate": issued, "url": url,
        "sourceName": ("国家能源局" if source.startswith("nea-") else
                       "生态环境部国务院文件栏目" if source == "gov-mirror" else "国家发展改革委"),
        "highlights": select_passages(page), "highlightKind": "自动定位原文片段",
        "impact": "条款的适用范围、实施时间及对供需研究的影响待核读。",
        "reviewStatus": "pending", "locator": "官方正文或所附政策文件",
    }


def index_batch(source, url, old, read, today):
    """Read the newest list every day and continue a bounded backwards scan."""
    current = entries(read(url), source, url)
    selected = {row[0]: row for row in current}
    info = {"pagesChecked": 1, "checked": len(selected)}
    if source not in PAGED_SOURCES:
        return selected.values(), info
    page_number = max(1, int(old.get("nextArchivePage", 1)))
    archived_through = old.get("archiveOldestDate")
    if old.get("archiveComplete") and archived_through and archived_through <= ARCHIVE_START:
        # Restart the sequence periodically to catch index reshuffling and corrections.
        completed_on = iso_day(old.get("archiveCompletedOn", ""))
        if completed_on and (today-date.fromisoformat(completed_on)).days < 90:
            info.update(nextArchivePage=page_number, archiveOldestDate=archived_through,
                        archiveComplete=True, archiveCompletedOn=completed_on)
            return selected.values(), info
        page_number, archived_through = 1, None
    extension = "shtml" if source == "gov-mirror" else "html"
    previous = {row[0] for row in current}
    for _ in range(2):
        if min(row[2] for row in current) < ARCHIVE_START:
            archived_through = min(row[2] for row in current)
            info.update(archiveComplete=True, archiveCompletedOn=today.isoformat())
            break
        archive_url = urljoin(url, f"index_{page_number}.{extension}")
        try:
            more = entries(read(archive_url), source, archive_url)
        except (OSError, ValueError) as exc:
            info["archiveWarning"] = str(exc)
            break
        observed = {row[0] for row in more}
        if observed == previous:
            info["archiveWarning"] = "历史分页返回重复目录，将于下次重试"
            break
        info["pagesChecked"] += 1
        selected.update((row[0], row) for row in more)
        current, previous = more, observed
        oldest = min(row[2] for row in more)
        archived_through = min(oldest, archived_through) if archived_through else oldest
        page_number += 1
    info.update(nextArchivePage=page_number, archiveOldestDate=archived_through,
                checked=len(selected), historyStart=ARCHIVE_START)
    return selected.values(), info


def synchronize(catalog, fetch_index=fetch):
    now = datetime.now(CHINA)
    stamp = now.isoformat(timespec="seconds")
    today = now.date()
    tidy_catalog(catalog)
    items = list(catalog["items"])
    urls = {item["url"] for item in items}
    titles = {}
    for item in items:
        titles.setdefault((title_key(item["title"]), item["date"][:4]), set()).add(item["number"])
    history = {s["id"]: s for s in catalog["sync"].get("sources", [])}
    reports = []
    for source, name, url in SOURCES:
        old = history.get(source, {})
        last = old.get("lastSuccess")
        report = {"id": source, "name": name, "url": url, "lastSuccess": last, "checked": 0, "added": 0}
        failures = []
        try:
            rows, details = index_batch(source, url, old, fetch_index, today)
            report.update(details)
            todo = [row for row in rows if row[0] not in urls and ARCHIVE_START <= row[2] <= today.isoformat()
                    and classification(row[1]) and not same_document(titles, row[1], row[2][:4], issue_number(row[1]))]
            with ThreadPoolExecutor(max_workers=5) as pool:
                tasks = [(row, pool.submit(discover, row, source, today)) for row in todo]
                for row, task in tasks:
                    try:
                        item = task.result()
                    except (OSError, ValueError) as exc:
                        failures.append(f"{row[1]}：{exc}")
                        continue
                    if item is None:
                        continue
                    key = (title_key(item["title"]), item["date"][:4])
                    if same_document(titles, item["title"], item["date"][:4], item["number"]):
                        continue
                    items.append(item)
                    titles.setdefault(key, set()).add(item["number"])
                    urls.add(item["url"])
                    report["added"] += 1
            if failures:
                report.update(status="partial", message=f"{len(failures)}份正文待重试")
                for field in ("nextArchivePage", "archiveOldestDate", "archiveComplete", "archiveCompletedOn"):
                    report[field] = old.get(field) if field != "nextArchivePage" else old.get(field, 1)
            elif report.get("archiveWarning"):
                report.update(status="partial", message="已检查最新目录，历史分页待重试")
            else:
                report.update(status="ok", message=f"已检查{report['pagesChecked']}页官方目录", lastSuccess=stamp)
        except (OSError, ValueError) as exc:
            failures.append(str(exc))
            report.update(status="failed", message="目录暂不可用，保留此前记录")
            for field in ("nextArchivePage", "archiveOldestDate", "archiveComplete", "archiveCompletedOn"):
                if field in old:
                    report[field] = old[field]
        for failure in failures:
            print(f"{name} | {failure}", file=sys.stderr)
        reports.append(report)
    statuses = [s["status"] for s in reports]
    state = "ok" if all(s == "ok" for s in statuses) else "failed" if all(s == "failed" for s in statuses) else "partial"
    added = sum(s["added"] for s in reports)
    if state != "failed":
        catalog["asOf"] = today.isoformat()
    catalog["coverageNote"] = COVERAGE_NOTE
    catalog["items"] = sorted(items, key=lambda item: (item["date"], item["title"]), reverse=True)
    tidy_catalog(catalog)
    catalog["sync"] = {
        "status": state, "lastAttempt": stamp,
        "lastSuccess": stamp if state == "ok" else catalog["sync"].get("lastSuccess"),
        "message": f"已检查{sum(s['checked'] > 0 for s in reports)}/{len(reports)}个栏目，新增{added}份待研判政策。",
        "sources": reports,
    }
    return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--tidy-only", action="store_true", help="清理现有目录同版法规和专题外清单，不访问网络")
    mode.add_argument("--retry-document", nargs=2, metavar=("SOURCE_ID", "URL"),
                      help="仅复核一个官方目录中的指定文件，不推进分页游标")
    args = parser.parse_args()
    catalog = json.loads(TARGET.read_text(encoding="utf-8"))
    if catalog.get("schemaVersion") != 1 or not catalog.get("items"):
        raise ValueError("既有政策快照不完整，已停止更新")
    if args.tidy_only:
        dropped = tidy_catalog(catalog)
        print(f"政策库整理：移除{len(dropped)}项，保留{len(catalog['items'])}份")
        if not dropped:
            return 0
        state = "tidied"
    elif args.retry_document:
        source, raw_url = args.retry_document
        indexes = {key: url for key, _, url in SOURCES}
        if source not in indexes:
            parser.error("未知官方栏目")
        index = indexes[source]
        url = official_url(raw_url, index)
        row = next((r for r in entries(fetch(index), source, index) if r[0] == url), None)
        if row is None:
            parser.error("本期指定栏目未列出该正式文件")
        now = datetime.now(CHINA)
        item = discover(row, source, now.date())
        if item is None:
            parser.error("此条不是收录范围内的正式政策")
        if any(p["url"] == item["url"] or p["id"] == item["id"] for p in catalog["items"]):
            print("已核实，目录已有该原文")
            return 0
        catalog["items"].append(item)
        catalog["items"].sort(key=lambda p: (p["date"], p["title"]), reverse=True)
        catalog["asOf"] = now.date().isoformat()
        print("已补录：" + item["title"])
        state = "retried"
    else:
        state = synchronize(catalog)
    temp = TARGET.with_suffix(".json.tmp")
    temp.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(TARGET)
    if not args.tidy_only and not args.retry_document:
        print(catalog["sync"]["message"])
    return 1 if state == "failed" else 0


if __name__ == "__main__":
    sys.exit(main())
