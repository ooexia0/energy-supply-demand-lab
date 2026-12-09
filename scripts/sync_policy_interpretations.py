"""Automatically discover and attach official briefings & invited multi-party expert interpretations for policies.

Monitors authoritative interpretation channels every morning:
1. National Energy Administration (NEA) policy interpretation & headline JSON feeds (nea.gov.cn)
2. National Development and Reform Commission (NDRC) policy interpretation & visual-guide indexes (ndrc.gov.cn)
3. China Energy News Network (cpnn.com.cn, supervised by NEA — publishes invited university, think-tank, grid & energy SOE series such as《…》解读之一~八 / 解读①~⑤)

Purely additive and fail-safe: existing curated interpretations are never overwritten or deleted.
"""
import argparse
import json
import re
import time
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "policies.json"
CHINA = timezone(timedelta(hours=8))
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
MAX_BYTES = 2_500_000

NEA_JSON_FEEDS = [
    ("国家能源局", "https://www.nea.gov.cn/policy/", "https://www.nea.gov.cn/policy/ds_694d98bc00ff4b8aa78ee2782c27acba.json"),
    ("国家能源局", "https://www.nea.gov.cn/xwzx/", "https://www.nea.gov.cn/xwzx/ds_8839d76f7cb542ca8cbaab7122cc9b83.json"),
]

HTML_INDEX_FEEDS = [
    ("国家发展改革委", "https://www.ndrc.gov.cn/xxgk/jd/jd/index.html"),
    ("国家发展改革委", "https://www.ndrc.gov.cn/xxgk/jd/jd/index_1.html"),
    ("国家发展改革委", "https://www.ndrc.gov.cn/xxgk/jd/zctj/index.html"),
    ("中国能源新闻网", "https://www.cpnn.com.cn/news/nytt/index.html"),
    ("中国能源新闻网", "https://www.cpnn.com.cn/news/nytt/index_1.html"),
    ("中国能源新闻网", "https://www.cpnn.com.cn/news/zngc/index.html"),
    ("中国能源新闻网", "https://www.cpnn.com.cn/news/baogao2023/index.html"),
    ("中国能源新闻网", "https://www.cpnn.com.cn/news/hy/index.html"),
]

ALLOWED_HOSTS = {"www.nea.gov.cn", "zfxxgk.nea.gov.cn", "www.ndrc.gov.cn", "www.cpnn.com.cn", "cpnn.com.cn", "www.gov.cn"}
DAY_RE = re.compile(r"(20\d{2})[-/年.](\d{1,2})[-/月.](\d{1,2})")
BOOK_RE = re.compile(r"《([^《》]{4,60})》")
EXPERT_TITLE_RE = re.compile(r"专家解读|解读\s*(?:文章)?\s*(?:之[一二三四五六七八九十]+|[一二三四五六七八九十①②③④⑤⑥⑦⑧⑨⑩]+|\d+)|系列解读")
OFFICIAL_TITLE_RE = re.compile(r"答记者问|新闻发布会|一图读懂|图解|政策解读|司局解读|负责人就")


def norm(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def clean_url(raw, base):
    full = urljoin(base, str(raw or "").strip())
    sp = urlsplit(full)
    if sp.scheme not in ("http", "https") or sp.hostname not in ALLOWED_HOSTS:
        return ""
    scheme = "https" if sp.hostname in {"www.nea.gov.cn", "www.ndrc.gov.cn", "www.cpnn.com.cn", "www.gov.cn"} else sp.scheme
    return urlunsplit((scheme, sp.hostname, sp.path, sp.query, ""))


def fetch_text(url, timeout=15):
    for attempt in range(2):
        try:
            req = Request(url, headers={"User-Agent": UA})
            with urlopen(req, timeout=timeout) as resp:
                raw = resp.read(MAX_BYTES + 1)
                charset = resp.headers.get_content_charset()
            if len(raw) > MAX_BYTES:
                return ""
            for enc in dict.fromkeys([charset, "utf-8-sig", "utf-8", "gb18030"]):
                if not enc:
                    continue
                try:
                    return raw.decode(enc)
                except (LookupError, UnicodeError):
                    continue
            return raw.decode("utf-8", errors="ignore")
        except Exception:
            if attempt == 1:
                return ""
            time.sleep(1.0)
    return ""


def parse_iso_date(text, fallback=""):
    m = DAY_RE.search(str(text or ""))
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3))).isoformat()
        except ValueError:
            pass
    m2 = re.search(r"/(20\d{2})(\d{2})(\d{2})/|/t(20\d{2})(\d{2})(\d{2})_", str(text or ""))
    if m2:
        g = [x for x in m2.groups() if x]
        if len(g) == 3:
            try:
                return date(int(g[0]), int(g[1]), int(g[2])).isoformat()
            except ValueError:
                pass
    return fallback


class SimpleArticleParser(HTMLParser):
    def __init__(self, html_text):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.paragraphs = []
        self.headings = []
        self._skip = 0
        self._a = None
        self._p = None
        self._h = None
        self.feed(html_text)
        self.close()

    def handle_starttag(self, tag, attrs):
        ad = dict(attrs)
        if tag in ("script", "style", "noscript"):
            self._skip += 1
            return
        if self._skip:
            return
        if tag == "a":
            self._a = [ad.get("href") or "", ad.get("title") or "", []]
        elif tag in ("p", "div") and (tag == "p" or "TRS_Editor" in (ad.get("class") or "")):
            if tag == "p":
                self._p = []
        elif tag in ("h1", "h2", "h3"):
            self._h = []

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self._skip:
            self._skip -= 1
            return
        if self._skip:
            return
        if tag == "a" and self._a is not None:
            href, title, buf = self._a
            self.links.append((href, norm(title or " ".join(buf))))
            self._a = None
        elif tag == "p" and self._p is not None:
            txt = norm("".join(self._p))
            if txt:
                self.paragraphs.append(txt)
            self._p = None
        elif tag in ("h1", "h2", "h3") and self._h is not None:
            txt = norm("".join(self._h))
            if txt:
                self.headings.append(txt)
            self._h = None

    def handle_data(self, data):
        if self._skip:
            return
        if self._a is not None:
            self._a[2].append(data)
        if self._p is not None:
            self._p.append(data)
        if self._h is not None:
            self._h.append(data)


def classify_org_type(probe):
    if re.search(r"大学|学院|高校|中国科学院|中国工程院|社科院|社会科学院|怀柔实验室|法学", probe):
        return "高校与科研院所"
    if re.search(r"国家电网|南方电网|内蒙古电力|蒙西电网|电力交易中心|调度控制中心|电网有限公司|供电|郴电国际|交易中心", probe) and not re.search(r"研究院|经研院|能源院", probe):
        return "电网与交易机构"
    if re.search(r"规划设计总院|规划设计研究|电规总院|水电总院|能源研究所|研究院|经研院|能源院|研究中心|宏观经济|发展研究中心|节能中心|工程咨询|价格成本|价格监测|智库", probe):
        return "国家级规划院与智库"
    if re.search(r"联合会|中电联|协会|学会|研究会|联盟|促进会|专委会|监管办|监管局|负荷管理中心", probe):
        return "行业协会与监管机构"
    if re.search(r"国家能源集团|国家能源投资|华能|华电|大唐|国家电投|电力投资|三峡|中核|中广核|中煤|国家管网|中国石油|中石油|中国石化|中石化|中国海油|中海油|协鑫|集团|股份|有限公司|公司|企业", probe):
        return "发电与能源企业"
    return "国家级规划院与智库"


ORG_KEYWORDS = (
    "大学", "学院", "研究院", "研究总院", "规划设计总院", "电规总院", "水电水利规划设计总院",
    "研究所", "研究中心", "国家电网", "南方电网", "电力交易中心", "国家能源", "华能", "华电",
    "大唐", "国家电投", "电力投资", "三峡", "中广核", "中核", "国家管网", "中国石油", "中国石化",
    "中国海油", "联合会", "中电联", "协会", "学会", "联盟", "监管局", "监管办公室", "监管办",
    "工程咨询", "节能中心", "实验室", "有限公司", "集团",
)


def extract_author_and_org(paragraphs):
    """Extract expert author & institution from byline (top paragraphs) or trailing signature （单位 姓名）."""
    clean_ps = [
        p for p in paragraphs
        if len(p) >= 4 and not any(bad in p for bad in ("责任编辑", "返回顶部", "网站地图", "版权所有", "ICP备", "扫一扫"))
    ]
    # 1. Check trailing parenthetical signature on the last 3 paragraphs: （国网经济技术研究院有限公司首席专家吴志力）
    for p in reversed(clean_ps[-3:]):
        m = re.search(r"[（(]([^（）()]{5,56})[）)]\s*$", p)
        if m:
            sig = norm(m.group(1)).lstrip("作者：").lstrip("作者:")
            if any(k in sig for k in ORG_KEYWORDS) and not sig.startswith(("注", "见", "下同", "不含", "含")):
                return split_org_person(sig)
    # 2. Check short standalone byline near the top (lines 1..4)
    for p in clean_ps[:5]:
        if 5 <= len(p) <= 58 and not re.search(r"[。！？；]", p):
            cand = p.lstrip("作者：").lstrip("作者:").strip()
            if any(k in cand for k in ORG_KEYWORDS) and not cand.startswith(("来源", "发布时间", "首页", "您当前")):
                return split_org_person(cand)
    return "", ""


def split_org_person(sig):
    sig = re.sub(r"^(?:作者|撰稿|文)[：:\s]+", "", sig).strip()
    # Match common organization suffix followed by role/name
    m = re.match(
        r"^(.+?(?:有限公司|有限责任公司|设计总院|研究院|研究所|研究中心|大学|学院|联合会|专委会|委员会|学会|协会|联盟|监管局|监管办公室|监管办|中心|实验室|集团|公司))\s*(.*)$",
        sig,
    )
    if m:
        org = m.group(1).strip()
        person = m.group(2).strip(" ·—-、，,")
        return org, person
    parts = sig.split()
    if len(parts) >= 2 and any(k in parts[0] for k in ORG_KEYWORDS):
        return parts[0], " ".join(parts[1:])
    return sig, ""


def summarize_paragraphs(paragraphs, title):
    body = []
    for p in paragraphs:
        if len(p) < 28:
            continue
        if any(skip in p for skip in ("您当前位置", "返回首页", "责任编辑", "版权所有", "相关链接", "附件：")):
            continue
        cleaned = re.sub(r"[（(][^（）()]{5,56}[）)]\s*$", "", p).strip()
        if cleaned and cleaned != title:
            body.append(cleaned)
        if sum(len(x) for x in body) >= 260:
            break
    joined = " ".join(body)
    if not joined:
        return ""
    if len(joined) <= 142:
        return joined
    cut = joined[:140]
    last_punc = max(cut.rfind("。"), cut.rfind("；"), cut.rfind("，"))
    if last_punc >= 85:
        return cut[:last_punc] + "。"
    return cut.rstrip("，、； ") + "…"


def core_policy_name(policy):
    t = policy.get("title", "")
    books = BOOK_RE.findall(t)
    if books:
        name = max(books, key=len)
    else:
        name = re.sub(r"^.*?关于(?:修订)?(?:印发|发布|公布|做好|推进|加快|深化|加强|完善)?", "", t)
        name = re.sub(r"\([^)]*\)|（[^）]*）", "", name)
        name = re.sub(r"的通知$|的复函$", "", name)
    name = norm(name).strip("《》“”")
    return name


def collect_feed_candidates():
    """Fetch recent candidate articles from NEA JSON feeds and NDRC / CPNN HTML indexes."""
    candidates = {}

    for platform, base_url, json_url in NEA_JSON_FEEDS:
        raw = fetch_text(json_url)
        if not raw:
            continue
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            continue
        for row in payload.get("datasource", [])[:160]:
            title = norm(re.sub(r"<[^>]+>", "", row.get("showTitle") or row.get("title") or ""))
            url = clean_url(row.get("publishUrl") or "", base_url)
            pub_date = parse_iso_date(row.get("publishTime") or url)
            if url and len(title) >= 6:
                candidates[url] = {"title": title, "url": url, "date": pub_date, "source": platform}

    for platform, idx_url in HTML_INDEX_FEEDS:
        html_text = fetch_text(idx_url)
        if not html_text:
            continue
        parsed = SimpleArticleParser(html_text)
        for href, label in parsed.links:
            url = clean_url(href, idx_url)
            title = norm(re.sub(r"\s*20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\s*$", "", label))
            if not url or len(title) < 8:
                continue
            if not re.search(r"/t20\d{6}_\d+\.s?html$|/20\d{6}/[0-9a-f]{32}/c\.html$|/content_\d+\.htm$", url):
                continue
            pub_date = parse_iso_date(url)
            if url not in candidates or len(title) > len(candidates[url]["title"]):
                candidates[url] = {"title": title, "url": url, "date": pub_date, "source": platform}

    return list(candidates.values())


def sync_interpretations(lookback_days=75, max_fetches=45, dry_run=False):
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    items = catalog.get("items", [])
    today = datetime.now(CHINA).date()
    cutoff = (today - timedelta(days=lookback_days)).isoformat()

    # Target recent policies or any policy needing fuller interpretations
    targets = []
    for item in items:
        interps = item.get("interpretations") or {}
        offs = interps.get("official") or []
        exps = interps.get("expert") or []
        has_fallback_off = (not offs) or all(o.get("url") == item.get("url") for o in offs)
        is_recent = str(item.get("date", "")) >= cutoff
        if is_recent or has_fallback_off or len(exps) < 2:
            cname = core_policy_name(item)
            if len(cname) >= 5:
                targets.append((item, cname))

    if not targets:
        print("All policies within scope already have complete interpretations.")
        return 0

    candidates = collect_feed_candidates()
    print(f"Scanned feeds: {len(candidates)} candidate articles across NEA / NDRC / CPNN; checking {len(targets)} target policies.")

    known_policy_urls = {p.get("url") for p in items if p.get("url")}
    added_off = 0
    added_exp = 0
    fetched = 0

    for cand in candidates:
        if fetched >= max_fetches:
            break
        c_url = cand["url"]
        c_title = cand["title"]
        c_date = cand["date"]
        if c_url in known_policy_urls:
            continue
        # Skip raw policy release notices that are not interpretations
        if re.search(r"^关于(?:修订)?印发.+的通知|^中华人民共和国.+法$", c_title) and not (
            EXPERT_TITLE_RE.search(c_title) or OFFICIAL_TITLE_RE.search(c_title)
        ):
            continue

        # 1. Direct title match against target policies
        matched_item = None
        for item, cname in targets:
            if cname in c_title:
                matched_item = item
                break

        # 2. For NEA thematic expert articles published within [-2, +14] days of a recent policy without policy name in title
        need_body_match = False
        if matched_item is None and cand["source"] == "国家能源局" and c_date and c_date >= cutoff:
            if not re.search(r"统计数据|用电量|招标|公示|任免|举报|许可证", c_title):
                need_body_match = True

        if matched_item is None and not need_body_match:
            continue

        # Check if URL already recorded on matched_item
        if matched_item is not None:
            interps = matched_item.setdefault("interpretations", {"official": [], "expert": []})
            existing_urls = {x.get("url") for x in interps.get("official", [])} | {x.get("url") for x in interps.get("expert", [])}
            if c_url in existing_urls:
                continue

        html_text = fetch_text(c_url)
        fetched += 1
        if not html_text:
            continue
        art = SimpleArticleParser(html_text)
        lead_text = " ".join(art.paragraphs[:4])

        if matched_item is None:
            for item, cname in targets:
                p_date = item.get("date", "")
                if p_date and c_date:
                    try:
                        delta = (date.fromisoformat(c_date) - date.fromisoformat(p_date)).days
                        if not (-3 <= delta <= 16):
                            continue
                    except ValueError:
                        continue
                num = item.get("number", "")
                if f"《{cname}》" in lead_text or (num and len(num) >= 6 and num in lead_text):
                    interps = item.setdefault("interpretations", {"official": [], "expert": []})
                    existing_urls = {x.get("url") for x in interps.get("official", [])} | {x.get("url") for x in interps.get("expert", [])}
                    if c_url not in existing_urls:
                        matched_item = item
                    break

        if matched_item is None:
            continue

        full_title = c_title
        for h in art.headings:
            if len(h) > len(full_title) and len(h) <= 75 and "网站" not in h:
                full_title = h
                break

        summary = summarize_paragraphs(art.paragraphs, full_title)
        if len(summary) < 35:
            continue

        org, author = extract_author_and_org(art.paragraphs)
        is_official = bool(OFFICIAL_TITLE_RE.search(full_title)) and not bool(EXPERT_TITLE_RE.search(full_title)) and not org
        interps = matched_item.setdefault("interpretations", {"official": [], "expert": []})

        if is_official:
            kind = (
                "答记者问" if "答记者问" in full_title
                else "新闻发布会" if "发布会" in full_title
                else "一图读懂" if ("一图读懂" in full_title or "图解" in full_title)
                else "司局解读"
            )
            # Remove fallback same-as-policy entry if we found a real standalone official interpretation
            interps["official"] = [
                o for o in interps.get("official", [])
                if o.get("url") != matched_item.get("url")
            ]
            interps["official"].append({
                "kind": kind,
                "type": kind,
                "title": full_title,
                "source": cand["source"],
                "date": c_date or matched_item.get("date", ""),
                "summary": summary,
                "url": c_url,
            })
            added_off += 1
            print(f"  [+OFF] {matched_item['id']} <- {full_title} ({c_url})")
        else:
            org_clean = org or (cand["source"] + "特邀专家")
            org_type = classify_org_type(f"{org_clean} {author}")
            speaker = f"{org_clean} · {author}" if (org_clean and author and org_clean not in author) else (author or org_clean)
            interps.setdefault("expert", []).append({
                "speaker": speaker,
                "org": org_clean,
                "author": author,
                "role": author,
                "orgType": org_type,
                "source": cand["source"],
                "date": c_date or matched_item.get("date", ""),
                "title": full_title,
                "summary": summary,
                "url": c_url,
            })
            added_exp += 1
            print(f"  [+EXP] {matched_item['id']} <- [{org_type}] {speaker}: {full_title} ({c_url})")

    if (added_off or added_exp) and not dry_run:
        CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Policy interpretation sync complete: +{added_off} official, +{added_exp} expert (fetched {fetched} pages).")
    return added_off + added_exp


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--lookback-days", type=int, default=75)
    parser.add_argument("--max-fetches", type=int, default=45)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    try:
        sync_interpretations(args.lookback_days, args.max_fetches, args.dry_run)
    except Exception as exc:
        print(f"::warning::sync_policy_interpretations skipped gracefully ({exc})")


if __name__ == "__main__":
    main()
