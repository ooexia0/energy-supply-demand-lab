"""Refresh five-province supply and local price series without changing statistical scope."""
import csv
import io
import json
import math
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen

from build_snapshot import validate
from local_prices import guangzhou_port_price, guangzhou_price, haikou_price
from sync_energy import Page, text_page

DATA = Path(__file__).resolve().parents[1] / "data" / "provinces.json"
EMBER = "https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_{}.csv"
NBS = "https://data.stats.gov.cn/dg/website/publicrelease/web/external"
CIF = "https://cif.mofcom.gov.cn"
REGIONS = {
    "Guangdong": ("gd", "广东省", "440000000000"), "Guangxi": ("gx", "广西壮族自治区", "450000000000"),
    "Hainan": ("hi", "海南省", "460000000000"), "Guizhou": ("gz", "贵州省", "520000000000"),
    "Yunnan": ("yn", "云南省", "530000000000"),
}
MOFCOM = {
    "yn-thermal-coal": ("yunnan", "云南省重要生产资料", r"动力煤批发均价(?:为|至)?\s*([\d.,]+)元/吨"),
    "gx-bituminous-coal": ("guangxi", "广西壮族自治区重要生产资料", r"(?<!无)烟煤价格(?:为|至)?\s*([\d.,]+)元/吨"),
    "gz-coal": ("guizhou", "贵州省", r"煤炭(?:批发)?(?:均价|平均价格)(?:为|回落至|上涨至|降至|升至)?\s*([\d.,]+)元/吨"),
}
WEEK = re.compile(r"(20\d\d)年(\d{1,2})月(\d{1,2})日?\s*[—–－至~-]\s*(?:(\d{1,2})月)?(\d{1,2})日")


def hydro(frequency):
    body = csv.DictReader(io.StringIO(text_page(EMBER.format(frequency)).lstrip("\ufeff")))
    date_col = "Date" if frequency == "monthly" else "Year"
    must_have = {"Province", "Electricity source", "Generation (TWh)", date_col}
    if not must_have.issubset(body.fieldnames or []):
        raise ValueError("水电CSV表头变化")
    result = {p[0] + "-hydro-" + frequency: [] for p in REGIONS.values()}
    for row in body:
        province = row["Province"]
        if province not in REGIONS or row["Electricity source"] != "Hydro" or not row["Generation (TWh)"]:
            continue
        when = row[date_col][:7 if frequency == "monthly" else 4]
        if not re.fullmatch(r"\d{4}-\d{2}" if frequency == "monthly" else r"\d{4}", when):
            continue
        value = float(row["Generation (TWh)"])
        if math.isfinite(value) and value >= 0:
            result[REGIONS[province][0] + "-hydro-" + frequency].append({"period": when, "value": round(10*value, 3)})
    if min(map(len, result.values())) < 2:
        raise ValueError("水电CSV五省区时序不完整")
    return result


def coal_price(identifier, previous=None):
    site, province_title, pattern = MOFCOM[identifier]
    home = f"{CIF}/site/html/{site}/"
    links = Page(text_page(home)).links
    if identifier == "gz-coal":
        # Recent bulletins often disclose only percentage changes. The archive
        # lists both household goods and producer prices, with ten rows per page.
        archive = CIF + "/newsite/content/content/front/listPage?current=1&size=36&blockid=916088"
        try:
            links.extend(Page(text_page(archive)).links)
        except (OSError, ValueError):
            pass
    rows, seen = [], set()
    inspected = []
    for href, title in links:
        if "重要生产资料" not in title or province_title not in title:
            continue
        url = urljoin(home, href)
        article_id = urlsplit(url).path.rsplit("/", 1)[-1]
        if (article_id in seen or urlsplit(url).hostname != "cif.mofcom.gov.cn" or
                not re.search(r"/(?:newsite|site)/html/" + site + r"/", url)):
            continue
        seen.add(article_id)
        period = WEEK.search(title)
        if not period:
            continue
        year, month, _, last_month, day = period.groups()
        end_month = int(last_month or month)
        end = date(int(year) + (end_month < int(month)), end_month, int(day))
        try:
            article = Page(text_page(url)).compact
        except (ValueError, OSError):
            continue
        if province_title in article and "煤炭" in article:
            inspected.append(end.isoformat())
        match = re.search(pattern, article)
        if match and province_title in article:
            rows.append({"period": end.isoformat(), "value": float(match[1].replace(",", "")), "url": url})
    if identifier == "gz-coal" and inspected:
        # Re-read the last known price from the original report when newer
        # bulletins omit levels. Keep the original observation date.
        if previous and max((p["period"] for p in rows), default="") < previous["period"]:
            old_article = Page(text_page(previous["url"])).compact
            match = re.search(pattern, old_article)
            dt = WEEK.search(old_article)
            if dt and match and province_title in old_article:
                y, m, _, end_m, day = dt.groups()
                end_m = int(end_m or m)
                period = date(int(y) + (end_m < int(m)), end_m, int(day)).isoformat()
                if period == previous["period"]:
                    rows.append({"period":period, "value":float(match[1].replace(",", "")), "url":previous["url"]})
        if rows:
            observed, reviewed = max(p["period"] for p in rows), max(inspected)
            note = f"已核读至{reviewed}期周报，最新可核实的煤炭均价所属期为{observed}。"
            if reviewed > observed:
                note += "较近的已核读周报仅披露涨跌幅或行情描述，保留原统计期。"
            return {identifier:rows}, {"message":note,"reportPeriod":reviewed,"observationPeriod":observed}
    if not rows:
        raise ValueError("本期未取得同口径的绝对价格，已保留前期报价")
    return {identifier: rows}


def annual_fuel(series):
    # The NBS energy catalog provides crude oil and natural gas. Check an overlapping
    # year against the yearbook before appending values from the statistical database.
    cid = "ade19f093ebe43a5a773087039c5fedc"
    root = "c4d82af16c3d4f0cb4f09d4af7d5888e"
    now = date.today().year
    fields = json.loads(text_page(NBS + "/new/queryIndicatorsByCid?" + urlencode(
        {"cid": cid, "dt": f"2021-{now}", "name": ""})))["data"]["list"]
    products = {"原油产量": ("oil","万吨"), "天然气产量": ("gas","亿立方米"), "原煤产量": ("coal","万吨")}
    indicators = {}
    for field in fields:
        name = field["i_showname"].split("(")[0].strip()
        if name in products and field.get("du_name") == products[name][1]:
            indicators[field["_id"]] = products[name][0]
    if not {"oil", "gas"}.issubset(indicators.values()):
        raise ValueError("国家数据能源指标名称或单位发生变化")
    results = {}
    for alias, province, region_code in REGIONS.values():
        body = {"cid": cid, "indicatorIds": list(indicators), "das": [{"text": province,"value": region_code}],
                "daCatalogId": "", "showType": "1", "dts": [f"2018YY-{now-1}YY"], "rootId": root}
        req = Request(NBS + "/stream/esData", data=json.dumps(body).encode(), headers={
            "Content-Type":"application/json", "Accept":"application/json", "Referer":"https://data.stats.gov.cn/",
            "User-Agent":"EnergySupplyDemandLab/1.0 (public statistical data)"})
        with urlopen(req, timeout=15) as resp:
            blocks = json.load(resp)["data"]
        rows = {}
        for block in blocks:
            period = re.fullmatch(r"(\d{4})YY", str(block.get("code","")))
            if not period:
                continue
            for cell in block.get("values", []):
                slug = indicators.get(cell.get("_id"))
                rid = str(cell.get("da") or "")
                if not slug or (rid and rid != region_code) or cell.get("value") in (None, "", "—", ".."):
                    continue
                key = f"{alias}-{slug}-year"
                try:
                    val = float(cell["value"])
                except (TypeError, ValueError):
                    continue
                if key in series and math.isfinite(val) and val >= 0:
                    rows.setdefault(key, {})[period[1]] = val
        for key, values in rows.items():
            baseline = {p["period"]:p for p in series[key]["points"] if "stats.gov.cn/sj/ndsj/" in p.get("url","")}
            overlap = values.keys() & baseline.keys()
            if overlap and all(abs(values[t] - baseline[t]["value"]) <= 0.11 for t in overlap):
                results[key] = [baseline[t] if t in baseline else
                                {"period":t, "value":v, "url":"https://data.stats.gov.cn/"}
                                for t, v in values.items()]
    if not any(results.values()):
        raise ValueError("尚未获得可与年鉴复核的新资料，沿用原表")
    return {key: points for key, points in results.items() if points}


def source_jobs(by_id):
    jobs = [
        ("ember-monthly", "五省区水电月度", lambda: hydro("monthly")),
        ("ember-yearly", "五省区水电年度", lambda: hydro("yearly")),
        ("nbs-annual", "国家统计局分省一次能源年产量", lambda: annual_fuel(by_id)),
    ]
    for key in MOFCOM:
        jobs.append((key, by_id[key]["region"]+" · "+by_id[key]["name"],
                     lambda k=key: coal_price(k, by_id[k]["points"][-1])))
    for key, routine in [("gd-guangzhou-port-coal", guangzhou_port_price),
                         ("gd-guangzhou-gas-cap", guangzhou_price), ("hn-haikou-industrial-gas", haikou_price)]:
        jobs.append((key, by_id[key]["name"], lambda k=key, f=routine: {k:f()}))
    return jobs


def refresh():
    data = json.loads(DATA.read_text("utf-8"))
    by_id = {s["id"]:s for s in data["series"]}
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    old = {s["id"]:s for s in data["sync"].get("sources", [])}
    jobs = source_jobs(by_id)
    records, count = {}, 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        running = {pool.submit(fn):(key,name) for key,name,fn in jobs}
        for future in as_completed(running):
            key, name = running[future]
            record = dict(old.get(key, {}), id=key, name=name, lastAttempt=today)
            try:
                incoming = future.result()
                details = {}
                if isinstance(incoming, tuple):
                    incoming, details = incoming
                updates = {}
                for sid, rows in incoming.items():
                    if not rows:
                        raise ValueError("来源没有可用观测值")
                    joined = {p["period"]:p for p in by_id[sid]["points"]}
                    for p in rows:
                        if not math.isfinite(p["value"]) or p["period"] > today:
                            raise ValueError("数值或统计期异常")
                        joined[p["period"]] = {k:v for k,v in p.items() if k in {"period","value","url"}}
                    updates[sid] = [joined[t] for t in sorted(joined)]
                for sid, points in updates.items():
                    by_id[sid]["points"] = points
                    by_id[sid]["updatedAt"] = today
                record.update(status="ok", lastSuccess=today, message="已核对可解析的公开数据")
                record.update(details)
                count += 1
            except Exception as exc:
                record.update(status="error", message="本次未取到可复核数据，保留先前观测")
                print(f"{key}: {type(exc).__name__}: {exc}")
            records[key] = record
    ordered = [records[k] for k,_,_ in jobs]
    ordered.append({"id":"gd-dapeng-gas-purchase","name":"深圳燃气向广东大鹏年度采购价","status":"archive",
                    "message":"按企业公开披露归档，当前保留2020—2025年已复核观测"})
    ordered.append({"id":"nbs-coal-yearbook","name":"国家统计局年鉴分省原煤产量","status":"archive",
                    "message":"2023和2024年按年鉴表逐项复核。国家数据仅在返回同指标且与年鉴重叠期吻合时续接。"})
    data["sync"].update(lastAttempt=today, lastSuccess=today if count==len(jobs) else data["sync"].get("lastSuccess"),
                        status="ok" if count==len(jobs) else "partial" if count else "error",
                        message=f"已核对{count}/{len(jobs)}项自动来源。各序列按原发布频率更新。", sources=ordered)
    if count:
        data["asOf"] = today
    validate("provinces", data)
    tmp = DATA.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=1,allow_nan=False)+"\n",encoding="utf-8")
    tmp.replace(DATA)


if __name__ == "__main__":
    refresh()
