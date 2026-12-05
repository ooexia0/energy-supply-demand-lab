"""Refresh world and Chinese primary-energy indicators from their published sources."""
import calendar
import csv
import io
import json
import math
import re
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

DATA = Path(__file__).resolve().parents[1] / "data" / "energy.json"
OWID = "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"
WB = "https://www.worldbank.org/en/research/commodity-markets"
WB_FALLBACK = ("https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e"
               "-0050012026/related/CMO-Historical-Data-Monthly.xlsx")
NBS = "https://www.stats.gov.cn/sj/zxfb/"
CUSTOMS = "http://english.customs.gov.cn/statics/report/monthly.html"
EIA = {
    "intl-brent": "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=RBRTE&f=M",
    "intl-henry": "https://www.eia.gov/dnav/ng/hist/rngwhhdm.htm",
}
MAX_BYTES = 60 * 1024 * 1024
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def request(url):
    req = Request(url, headers={"User-Agent": "EnergySupplyDemandLab/1.0 (public statistical data)",
                                "Accept": "*/*"})
    for attempt in range(2):
        try:
            with urlopen(req, timeout=18) as response:
                body = response.read(MAX_BYTES + 1)
                if len(body) > MAX_BYTES:
                    raise ValueError("source exceeds size limit")
                return body, response.headers.get_content_charset() or "utf-8"
        except (HTTPError, URLError, TimeoutError, OSError):
            if attempt:
                raise
            time.sleep(1)


def text_page(url):
    body, charset = request(url)
    for encoding in dict.fromkeys([charset, "utf-8-sig", "gb18030"]):
        try:
            return body.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    raise ValueError("unknown page encoding")


class Page(HTMLParser):
    """Collect visible text, links and table cells, preserving empty month columns."""
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.parts, self.links, self.rows = [], [], []
        self.anchor = self.row = self.cell = None
        self.skip = 0
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ("style", "script"):
            self.skip += 1
        if self.skip:
            return
        if tag == "a":
            self.anchor = [attrs.get("href", ""), [attrs.get("title") or ""]]
        if tag == "tr":
            self.row = []
        if self.row is not None and tag in ("td", "th"):
            self.cell = []

    def handle_endtag(self, tag):
        if tag in ("style", "script"):
            self.skip = max(0, self.skip - 1)
        if self.skip:
            return
        if tag == "a" and self.anchor:
            href, parts = self.anchor
            self.links.append((href, "".join(parts).strip()))
            self.anchor = None
        if tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append("".join(self.cell).strip())
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = self.cell = None
        if tag in ("p", "div", "li", "td", "tr", "h1", "title"):
            self.parts.append("\n")

    def handle_data(self, data):
        if self.skip:
            return
        self.parts.append(data)
        if self.anchor:
            self.anchor[1].append(data)
        if self.cell is not None:
            self.cell.append(data)

    @property
    def compact(self):
        return re.sub(r"\s+", "", "".join(self.parts))


def world_production():
    fuels = ("coal", "oil", "gas")
    output = {f"world-{fuel}-production": [] for fuel in fuels}
    try:
        for fuel in fuels:
            query = f"fuel={fuel}&metric=production&per_capita=total"
            source = "https://ourworldindata.org/grapher/fossil-fuels"
            url = f"{source}.csv?v=1&csvType=full&useColumnShortNames=false&{query}"
            reader = csv.DictReader(io.StringIO(text_page(url).lstrip("\ufeff")))
            field = next((c for c in (reader.fieldnames or []) if fuel in c.lower()
                          and "production" in c.lower() and "capita" not in c.lower()), None)
            if not field:
                raise ValueError("OWID 指标名称未识别")
            data = [{"period": r["Year"], "value": round(float(r[field]), 3), "url": f"{source}?{query}"}
                    for r in reader if r["Entity"] == "World" and r["Year"].isdigit()
                    and int(r["Year"]) >= 2010 and r[field]]
            if not data:
                raise ValueError("OWID 缺少世界合计")
            output[f"world-{fuel}-production"] = data
        return output
    except (OSError, ValueError, KeyError):
        # OWID also publishes a consolidated CSV. Use the same three production
        # series, and identify the observation's source even if the editions differ.
        output = {f"world-{fuel}-production": [] for fuel in fuels}
        reader = csv.DictReader(io.StringIO(text_page(OWID).lstrip("\ufeff")))
        for row in reader:
            if row["country"] != "World" or not row["year"].isdigit() or int(row["year"]) < 2010:
                continue
            for fuel in fuels:
                value = row[f"{fuel}_production"]
                if value:
                    output[f"world-{fuel}-production"].append(
                        {"period": row["year"], "value": float(value), "url": OWID})
    return output


def international_price(key):
    output = []
    try:
        for row in Page(text_page(EIA[key])).rows:
            if len(row) < 13 or not re.fullmatch(r"20\d{2}", row[0]) or int(row[0]) < 2020:
                continue
            for month, cell in enumerate(row[1:13], 1):
                if re.fullmatch(r"\d+(?:\.\d+)?", cell):
                    output.append({"period": f"{row[0]}-{month:02}", "value": float(cell)})
    except (OSError, ValueError):
        pass
    if not output:
        code = {"intl-brent": "MCOILBRENTEU", "intl-henry": "MHHNGSP"}[key]
        url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + code + "&cosd=2020-01-01"
        for row in csv.DictReader(io.StringIO(text_page(url).lstrip("\ufeff"))):
            date = row.get("observation_date", row.get("DATE", ""))
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", date) and re.fullmatch(r"\d+(?:\.\d+)?", row[code]):
                output.append({"period": date[:7], "value": float(row[code]),
                               "url": "https://fred.stlouisfed.org/series/" + code})
    return {key: output}


def workbook_rows(body):
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        sheet = next(s for s in workbook.iter(X + "sheet") if "monthly price" in s.get("name", "").lower())
        rid = next(v for k, v in sheet.attrib.items() if k.endswith("}id"))
        rels = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        target = next(r.attrib["Target"] for r in rels if r.get("Id") == rid)
        target = target.lstrip("/") if target.startswith("/") else "xl/" + target
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            xml = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            shared = ["".join(si.itertext()) for si in xml.iter(X + "si")]
        for _, row in ET.iterparse(archive.open(target), events=("end",)):
            if row.tag != X + "row":
                continue
            cells = {}
            for cell in row.findall(X + "c"):
                column = re.sub(r"\d", "", cell.get("r", ""))
                v = cell.findtext(X + "v", "")
                if cell.get("t") == "s" and v:
                    v = shared[int(v)]
                elif cell.get("t") == "inlineStr":
                    v = "".join(cell.itertext())
                cells[column] = str(v).strip()
            yield cells
            row.clear()


def worldbank_coal():
    url = WB_FALLBACK
    try:
        links = Page(text_page(WB)).links
        candidates = [urljoin(WB, href) for href, _ in links
                      if "cmo-historical-data-monthly.xlsx" in href.lower()
                      and urlparse(urljoin(WB, href)).hostname == "thedocs.worldbank.org"]
        if candidates:
            url = candidates[0]
    except (OSError, ValueError):
        pass
    col = None
    data = []
    for row in workbook_rows(request(url)[0]):
        if col is None:
            for column, label in row.items():
                if re.fullmatch(r"coal[, ]+australia(?:n)?\s*\**", label, re.I):
                    col = column
        date = re.fullmatch(r"(20\d{2})M(\d{2})", row.get("A", ""))
        if date and col and int(date[1]) >= 2020 and re.fullmatch(r"[\d.]+", row.get(col, "")):
            data.append({"period": "-".join(date.groups()), "value": round(float(row[col]), 2),
                         "url": url})
    return {"intl-coal-au": data}


PRICE_TITLE = re.compile(r"(20\d{2})年(\d{1,2})月([上中下])旬流通领域重要生产资料市场价格变动情况")
PROD_TITLE = re.compile(r"(20\d{2})年(\d{1,2})月份?能源生产情况")
FUEL_ROWS = {"cn-price-coal": "山西优混", "cn-price-lng": "液化天然气", "cn-price-lpg": "液化石油气"}
PROD_ROWS = {"cn-coal-production": ("原煤", "亿吨"), "cn-oil-production": ("原油", "万吨"),
             "cn-gas-production": ("天然气", "亿立方米")}


def nbs_index():
    urls = {}
    ok = 0
    for index in ("", "index_1.html"):
        index_url = NBS + index
        try:
            page = Page(text_page(index_url))
        except (OSError, ValueError):
            if index:
                continue
            raise
        for href, label in page.links:
            label = re.sub(r"\s", "", label)
            match = PRICE_TITLE.search(label) or PROD_TITLE.search(label)
            url = urljoin(index_url, href)
            parts = urlparse(url)
            if match and parts.hostname == "www.stats.gov.cn" and parts.scheme == "https":
                urls[match[0]] = url
                ok += 1
    if not ok:
        raise ValueError("统计局栏目未找到适用的数据发布")
    return urls


def nbs_release(title, url, price):
    page = Page(text_page(url))
    pattern = PRICE_TITLE if price else PROD_TITLE
    header = pattern.search(title)
    if header[0] not in page.compact:
        raise ValueError("数据页与栏目标题不一致")
    year, month = int(header[1]), int(header[2])
    period = f"{year:04}-{month:02}"
    if price:
        day = {"上": 10, "中": 20, "下": calendar.monthrange(year, month)[1]}[header[3]]
        period += f"-{day:02}"
        values = {}
        for row in page.rows:
            if len(row) < 3 or row[1].strip() != "吨" or not re.fullmatch(r"\d+(?:\.\d+)?", row[2]):
                continue
            label = re.sub(r"\s", "", row[0])
            for key, name in FUEL_ROWS.items():
                if label.startswith(name) and (key != "cn-price-coal" or "5500" in label):
                    values[key] = float(row[2])
        expected = FUEL_ROWS
    else:
        values = {}
        expected = PROD_ROWS
        for key, (product, unit) in PROD_ROWS.items():
            unit_factor = {unit: 1}
            if product == "原煤":
                unit_factor["万吨"] = 0.0001
            if product == "原油":
                unit_factor["亿吨"] = 10000
            # A month alone, never a year-to-date total or the mean daily rate.
            expr = (rf"(?<![0-9—–－至\-]){month}月份?，(?:全国)?(?:规上工业|规模以上工业(?:企业)?)?"
                    rf"{product}产量([0-9.]+)({'|'.join(unit_factor)})")
            value = re.search(expr, page.compact)
            if value:
                values[key] = round(float(value[1]) * unit_factor[value[2]], 6)
    if set(values) != set(expected):
        raise ValueError(f"{period} 缺少指标或产品规格发生变化")
    return {k: {"period": period, "value": v, "url": url} for k, v in values.items()}


def national_domain(price, catalog, current):
    bucket = FUEL_ROWS if price else PROD_ROWS
    pattern = PRICE_TITLE if price else PROD_TITLE
    if isinstance(catalog, Exception):
        raise ValueError(str(catalog))
    output = {key: [] for key in bucket}
    releases = [(title, url) for title, url in catalog.items() if pattern.search(title)]
    # Check the most recent publication as well as any previously unseen releases.
    by_period = lambda r: tuple(int(x) if x.isdigit() else "上中下".index(x)
                                for x in pattern.search(r[0]).groups())
    ordered = sorted(releases, key=by_period, reverse=True)
    if not ordered:
        raise ValueError("栏目暂未列出对应报告")
    existing = {p.get("url") for p in current[next(iter(bucket))]["points"]}
    for i, (title, url) in enumerate(ordered):
        if i and url in existing:
            continue
        report = nbs_release(title, url, price)
        for key, p in report.items():
            output[key].append(p)
    return output


def customs_crude_price(current):
    # GACC assigns a new URL to each release, including revised issues. Keep
    # month links for table 14 only, then verify the period on the release itself.
    html = text_page(CUSTOMS)
    with_links = unescape(re.sub(r"<(?!/?a\b)[^>]+>", " ", html, flags=re.I))
    section = re.search(r"Major\s+Import\s+Commodities\s+in\s+Quantity\s+and\s+Value"
                        r"(.*?)(?:[（(]\s*15\s*[)）]|$)", with_links, re.I | re.S)
    if not section:
        raise ValueError("海关月报目录中未找到第14表")
    releases = {}
    months = {abbr.lower(): month for month, abbr in enumerate(calendar.month_abbr) if month}
    for href, label in Page(section[1]).links:
        month = months.get(label.strip().rstrip(".").lower())
        url = urljoin(CUSTOMS, href)
        parsed = urlparse(url)
        if (month and parsed.hostname == "english.customs.gov.cn" and
                parsed.scheme in ("http", "https") and parsed.path.lower().startswith("/statics/")):
            releases[month] = url
    if not releases:
        raise ValueError("海关月报尚无可验证的月份链接")
    previous = {p["url"] for p in current["points"]}
    points = []
    for month, url in sorted(releases.items(), reverse=True):
        if points and url in previous:
            continue
        page = Page(text_page(url))
        compact = page.compact.lower()
        title = re.search(r"majorimportcommoditiesinquantityandvalue[,，](\d{1,2})\.(20\d{2})", compact)
        if not title or int(title[1]) != month or "unit:us$1,000" not in compact.replace("：", ":"):
            raise ValueError("海关原油进口表日期或币种不符")
        for row in page.rows:
            cells = [re.sub(r"\s+", "", cell).lower() for cell in row]
            if len(cells) < 4 or cells[:2] != ["crudepetroleumoils", "10000t"]:
                continue
            amounts = [cell.replace(",", "") for cell in cells[2:4]]
            if not all(re.fullmatch(r"\d+(?:\.\d+)?", cell) and float(cell) > 0 for cell in amounts):
                raise ValueError("海关当月金额或数量无效")
            quantity, value = map(float, amounts)
            points.append({"period": f"{title[2]}-{month:02}", "value": round(value / (10 * quantity), 1),
                           "url": url})
            break
        else:
            raise ValueError("海关原油进口表未找到预期商品及计量单位")
    return {"cn-price-crude-import": points}


def sync():
    existing = json.loads(DATA.read_text(encoding="utf-8"))
    series = {s["id"]: s for s in existing["series"]}
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    try:
        catalog = nbs_index()
    except (OSError, ValueError) as exc:
        catalog = exc
    jobs = {"owid": world_production, "brent": lambda: international_price("intl-brent"),
            "henry": lambda: international_price("intl-henry"), "worldbank": worldbank_coal,
            "cn-production": lambda: national_domain(False, catalog, series),
            "cn-prices": lambda: national_domain(True, catalog, series),
            "cn-crude-import": lambda: customs_crude_price(series["cn-price-crude-import"])}
    last = existing["sync"]
    status = {s["id"]: dict(s) for s in last["sources"]}
    n_good = 0
    with ThreadPoolExecutor(max_workers=5) as pool:
        tasks = {pool.submit(job): k for k, job in jobs.items()}
        for task in as_completed(tasks):
            key = tasks[task]
            record = status[key]
            record["lastAttempt"] = today
            try:
                payload = task.result()
                for sid, points in payload.items():
                    if not points or any(not math.isfinite(p["value"]) or p["value"] <= 0
                                         or p["period"] > today for p in points):
                        raise ValueError(f"{sid} 无有效观测")
                    if max(p["period"] for p in points) < max(p["period"] for p in series[sid]["points"]):
                        raise ValueError(f"{sid} 来源版本早于已保存观测")
                for sid, points in payload.items():
                    merged = {p["period"]: p for p in series[sid]["points"]}
                    for p in points:
                        merged[p["period"]] = p
                    series[sid]["points"] = [merged[period] for period in sorted(merged)]
                record.update(status="ok", lastSuccess=today, message="已核对公开来源")
                n_good += 1
            except Exception as exc:
                record.update(status="error", message="来源未完成核对，沿用上次有效序列")
                print(f"[{key}] {type(exc).__name__}: {exc}", file=sys.stderr)
    existing["sync"] = {"lastAttempt": today, "lastSuccess": today if n_good == len(jobs) else last["lastSuccess"],
                        "status": "ok" if n_good == len(jobs) else ("partial" if n_good else "error"),
                        "message": f"已核对 {n_good}/{len(jobs)} 个采集来源，各序列按原发布频率更新。",
                        "sources": list(status.values())}
    if n_good:
        existing["asOf"] = today
    tmp = DATA.with_suffix(".tmp")
    tmp.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(DATA)
    return n_good


if __name__ == "__main__":
    if not sync():
        sys.exit(1)
