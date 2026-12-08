"""Refresh world, major-country, and Chinese primary-energy indicators from their published sources."""
import calendar
import csv
import io
import json
import math
import os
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
OWID_NEW = "https://catalog.ourworldindata.org/energy/owid_energy/owid_energy.csv"
OWID_PAGE = "https://catalog.ourworldindata.org/energy/owid_energy/"
OWID_LEGACY = "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"
WB = "https://www.worldbank.org/en/research/commodity-markets"
WB_FALLBACK = ("https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e"
               "-0050012026/related/CMO-Historical-Data-Monthly.xlsx")
NBS = "https://www.stats.gov.cn/sj/zxfb/"
CUSTOMS = "http://english.customs.gov.cn/statics/report/monthly.html"
EIA = {
    "intl-brent": "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=RBRTE&f=M",
    "intl-henry": "https://www.eia.gov/dnav/ng/hist/rngwhhdm.htm",
}
UA = os.environ.get(
    "PUBLIC_DATA_UA",
    "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)",
)
MAX_BYTES = 60 * 1024 * 1024
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

OWID_SUPPLY_TARGETS = [
    ("world-coal-production", "World", None, "coal", "全球", "煤炭", "全球煤炭产量",
     "煤炭生产按热值折算，单位为太瓦时一次能源热值。世界合计取 Energy Institute《世界能源统计年鉴》World 行。"),
    ("world-oil-production", "World", None, "oil", "全球", "石油", "全球石油产量",
     "含原油、凝析油及天然气液体等，上游生产按热值折算，单位为太瓦时一次能源热值。世界合计取数据集 World 行。"),
    ("world-gas-production", "World", None, "gas", "全球", "天然气", "全球天然气产量",
     "天然气上游生产按热值折算，单位为太瓦时一次能源热值。世界合计取数据集 World 行。"),
    ("us-coal-production", "United States", "USA", "coal", "美国", "煤炭", "美国煤炭产量",
     "美国煤炭年度一次能源产量（按热值折算为太瓦时，据 Energy Institute《世界能源统计年鉴》及 EIA）。"),
    ("in-coal-production", "India", "IND", "coal", "印度", "煤炭", "印度煤炭产量",
     "印度煤炭年度一次能源产量（按热值折算为太瓦时，据 Energy Institute《世界能源统计年鉴》）。"),
    ("id-coal-production", "Indonesia", "IDN", "coal", "印度尼西亚", "煤炭", "印度尼西亚煤炭产量",
     "全球最大动力煤出口国印度尼西亚煤炭年度一次能源产量（按热值折算为太瓦时）。"),
    ("au-coal-production", "Australia", "AUS", "coal", "澳大利亚", "煤炭", "澳大利亚煤炭产量",
     "澳大利亚动力煤与炼焦煤合计年度一次能源产量（按热值折算为太瓦时）。"),
    ("ru-coal-production", "Russia", "RUS", "coal", "俄罗斯", "煤炭", "俄罗斯煤炭产量",
     "俄罗斯煤炭年度一次能源产量（按热值折算为太瓦时）。"),
    ("us-oil-production", "United States", "USA", "oil", "美国", "石油", "美国石油产量",
     "含原油、页岩油及天然气液体（NGLs），按热值折算为太瓦时。美国为当前全球第一大产油国。"),
    ("sa-oil-production", "Saudi Arabia", "SAU", "oil", "沙特阿拉伯", "石油", "沙特阿拉伯石油产量",
     "沙特阿拉伯原油及凝析油年度产量（按热值折算为太瓦时，OPEC 核心基准产油国）。"),
    ("ru-oil-production", "Russia", "RUS", "oil", "俄罗斯", "石油", "俄罗斯石油产量",
     "俄罗斯原油及凝析油年度产量（按热值折算为太瓦时）。"),
    ("ca-oil-production", "Canada", "CAN", "oil", "加拿大", "石油", "加拿大石油产量",
     "加拿大原油、油砂及天然气液体年度产量（按热值折算为太瓦时）。"),
    ("br-oil-production", "Brazil", "BRA", "oil", "巴西", "石油", "巴西石油产量",
     "巴西盐下深水原油及凝析油年度产量（按热值折算为太瓦时）。"),
    ("us-gas-production", "United States", "USA", "gas", "美国", "天然气", "美国天然气产量",
     "美国干气年度商品化产量（按热值折算为太瓦时，全球最大天然气生产国与 LNG 出口国）。"),
    ("ru-gas-production", "Russia", "RUS", "gas", "俄罗斯", "天然气", "俄罗斯天然气产量",
     "俄罗斯天然气年度商品化产量（按热值折算为太瓦时）。"),
    ("ir-gas-production", "Iran", "IRN", "gas", "伊朗", "天然气", "伊朗天然气产量",
     "伊朗天然气年度商品化产量（按热值折算为太瓦时，中东第一大产气国）。"),
    ("qa-gas-production", "Qatar", "QAT", "gas", "卡塔尔", "天然气", "卡塔尔天然气产量",
     "卡塔尔北方气田年度天然气产量（按热值折算为太瓦时，亚欧 LNG 长协核心供应国）。"),
    ("no-gas-production", "Norway", "NOR", "gas", "挪威", "天然气", "挪威天然气产量",
     "挪威大陆架管道气与 LNG 年度产量（按热值折算为太瓦时，当前欧盟第一大管道气供应国）。"),
]

WB_COMMODITY_SPECS = [
    ("intl-coal-au", r"coal[, ]+australia(?:n)?\s*\**", "全球", "煤炭", "澳大利亚动力煤基准价", "美元/吨",
     "澳大利亚纽卡斯尔港高卡动力煤离岸出口月均价（6000 大卡基准），亚太海运电煤核心定价参考。"),
    ("intl-coal-za", r"coal[, ]+south\s+african\s*\**", "全球", "煤炭", "南非理查兹湾动力煤价", "美元/吨",
     "南非理查兹湾港动力煤离岸出口月均价，大西洋与印度洋海运电煤贸易核心基准。"),
    ("intl-wti", r"crude\s+oil[, ]+wti\s*\**", "北美", "石油", "美国 WTI 原油现货价", "美元/桶",
     "美国西得克萨斯中质原油（WTI，库欣交割）现货月均价，北美原油定价基准。"),
    ("intl-dubai", r"crude\s+oil[, ]+dubai\s*\**", "中东与亚太", "石油", "中东迪拜原油现货价", "美元/桶",
     "阿联酋迪拜中质含硫原油离岸现货月均价，中东销往中国及东亚炼厂原油的核心计价基准。"),
    ("intl-gas-eu", r"natural\s+gas[, ]+europe\s*\**", "欧洲", "天然气", "欧洲天然气基准价（TTF）", "美元/百万英热单位",
     "荷兰所有权转让中心（TTF）欧洲大陆基准天然气现货月均价（由世界银行统一折算为美元/百万英热单位）。"),
    ("intl-lng-jp", r"liquefied\s+natural\s+gas[, ]+japan\s*\**", "东亚", "天然气", "日本 LNG 进口到岸均价", "美元/百万英热单位",
     "日本进口液化天然气（LNG）海关到岸月度综合均价（CIF），反映东亚油价挂钩长协与现货综合气价水平。"),
]


def ensure_seeded_series(existing):
    by_id = {s["id"]: s for s in existing["series"]}
    for sid, _, _, _, region, commodity, name, basis in OWID_SUPPLY_TARGETS:
        if sid not in by_id:
            entry = {
                "id": sid,
                "scope": "global",
                "region": region,
                "commodity": commodity,
                "kind": "supply",
                "name": name,
                "unit": "TWh",
                "frequency": "年度",
                "basis": basis,
                "sourceName": "Our World in Data（据 Energy Institute《世界能源统计年鉴 2026》）",
                "sourceUrl": OWID_PAGE,
                "points": [],
            }
            existing["series"].append(entry)
            by_id[sid] = entry
        else:
            by_id[sid]["sourceUrl"] = OWID_PAGE
            by_id[sid]["sourceName"] = "Our World in Data（据 Energy Institute《世界能源统计年鉴 2026》）"

    for sid, _, region, commodity, name, unit, basis in WB_COMMODITY_SPECS:
        if sid not in by_id:
            entry = {
                "id": sid,
                "scope": "global",
                "region": region,
                "commodity": commodity,
                "kind": "price",
                "name": name,
                "unit": unit,
                "frequency": "月度",
                "basis": basis,
                "sourceName": "世界银行大宗商品市场月度数据库（The Pink Sheet）",
                "sourceUrl": WB,
                "points": [],
            }
            existing["series"].append(entry)
            by_id[sid] = entry
    return by_id


def request(url):
    req = Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    for attempt in range(2):
        try:
            with urlopen(req, timeout=25) as response:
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
    output = {sid: [] for sid, *_ in OWID_SUPPLY_TARGETS}
    cache_path = os.environ.get("OWID_CACHE_FILE")
    if cache_path and Path(cache_path).is_file():
        csv_text = Path(cache_path).read_text(encoding="utf-8-sig")
        src_url = OWID_NEW
    else:
        try:
            csv_text = text_page(OWID_NEW).lstrip("\ufeff")
            src_url = OWID_NEW
        except (OSError, ValueError):
            csv_text = text_page(OWID_LEGACY).lstrip("\ufeff")
            src_url = OWID_LEGACY

    reader = csv.DictReader(io.StringIO(csv_text))
    fields = set(reader.fieldnames or [])
    col_map = {
        fuel: (f"{fuel}_production_twh" if f"{fuel}_production_twh" in fields else f"{fuel}_production")
        for fuel in ("coal", "oil", "gas")
    }
    lookup = {}
    for sid, entity_name, iso_code, fuel, *_ in OWID_SUPPLY_TARGETS:
        lookup.setdefault((entity_name, iso_code), []).append((sid, col_map[fuel]))

    for row in reader:
        yr = row.get("year", "")
        if not yr.isdigit() or int(yr) < 2010:
            continue
        c_name = row.get("country", "")
        iso = row.get("iso_code") or None
        matched = lookup.get((c_name, iso)) or (lookup.get((c_name, None)) if c_name == "World" else None)
        if not matched:
            continue
        for sid, col in matched:
            raw_val = row.get(col, "")
            if raw_val:
                val = round(float(raw_val), 3)
                if val > 0:
                    output[sid].append({"period": yr, "value": val, "url": src_url})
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


def worldbank_commodities():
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

    cols = {}
    output = {sid: [] for sid, *_ in WB_COMMODITY_SPECS}
    for row in workbook_rows(request(url)[0]):
        if len(cols) < len(WB_COMMODITY_SPECS):
            for column, label in row.items():
                for sid, pattern, *_ in WB_COMMODITY_SPECS:
                    if sid not in cols and re.fullmatch(pattern, label, re.I):
                        cols[sid] = column
        date = re.fullmatch(r"(20\d{2})M(\d{2})", row.get("A", ""))
        if date and int(date[1]) >= 2020:
            period = "-".join(date.groups())
            for sid, col in cols.items():
                raw = row.get(col, "")
                if re.fullmatch(r"[\d.]+", raw):
                    val = round(float(raw), 2)
                    if val > 0:
                        output[sid].append({"period": period, "value": val, "url": url})
    return output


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
    series = ensure_seeded_series(existing)
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    try:
        catalog = nbs_index()
    except (OSError, ValueError) as exc:
        catalog = exc
    jobs = {
        "owid": world_production,
        "brent": lambda: international_price("intl-brent"),
        "henry": lambda: international_price("intl-henry"),
        "worldbank": worldbank_commodities,
        "cn-production": lambda: national_domain(False, catalog, series),
        "cn-prices": lambda: national_domain(True, catalog, series),
        "cn-crude-import": lambda: customs_crude_price(series["cn-price-crude-import"]),
    }
    last = existing["sync"]
    status = {s["id"]: dict(s) for s in last["sources"]}
    if "worldbank" in status:
        status["worldbank"]["name"] = "国际大宗煤油气基准价（World Bank Pink Sheet）"
    if "owid" in status:
        status["owid"]["name"] = "全球及主要资源国煤油气一次产量（EI/OWID 2026）"
    n_good = 0
    full_replace_keys = {"owid", "worldbank"}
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
                    prev_pts = series[sid]["points"]
                    if prev_pts and max(p["period"] for p in points) < max(p["period"] for p in prev_pts):
                        raise ValueError(f"{sid} 来源版本早于已保存观测")
                for sid, points in payload.items():
                    if key in full_replace_keys:
                        dedup = {p["period"]: p for p in points}
                        series[sid]["points"] = [dedup[period] for period in sorted(dedup)]
                    else:
                        merged = {p["period"]: p for p in series[sid]["points"]}
                        for p in points:
                            merged[p["period"]] = p
                        series[sid]["points"] = [merged[period] for period in sorted(merged)]
                record.update(status="ok", lastSuccess=today, message="已核对公开来源")
                n_good += 1
            except Exception as exc:
                record.update(status="error", message="来源未完成核对，沿用上次有效序列")
                print(f"[{key}] {type(exc).__name__}: {exc}", file=sys.stderr)
    existing["sync"] = {
        "lastAttempt": today,
        "lastSuccess": today if n_good == len(jobs) else last["lastSuccess"],
        "status": "ok" if n_good == len(jobs) else ("partial" if n_good else "error"),
        "message": f"已核对 {n_good}/{len(jobs)} 个采集来源，各序列按原发布频率更新。",
        "sources": list(status.values()),
    }
    if n_good:
        existing["asOf"] = today
    tmp = DATA.with_suffix(".tmp")
    tmp.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(DATA)
    return n_good


if __name__ == "__main__":
    if not sync():
        sys.exit(1)
