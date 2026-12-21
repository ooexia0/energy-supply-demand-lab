"""国家能源局全社会用电量原发通报。单月和累计各自取数，不按月报交集截断。"""
from datetime import date, datetime, timedelta, timezone
from html import unescape
import json
import math
from pathlib import Path
import re
from urllib.parse import urlsplit

SOURCE = Path(__file__).resolve().parents[1] / "data/econ/nea-actuals.json"
PARTS = ("primary", "secondary", "tertiary", "residential")
NAMES = dict(total="全社会", primary="第一产业", secondary="第二产业",
             tertiary="第三产业", residential="城乡居民生活",
             industrial="工业", advanced="高技术及装备制造业")
NUMBER = r"(\d+(?:\.\d+)?)"


def check_origin(url, published):
    p = urlsplit(url)
    if (p.scheme != "https" or p.netloc not in ("www.nea.gov.cn", "nea.gov.cn")
            or p.query or p.fragment or not re.fullmatch(r"/\d{8}/[a-z0-9]+/c\.html", p.path)
            or p.path[1:9] != published.replace("-", "")):
        raise ValueError("国家能源局原发链接或日期不符")


def validate(item):
    check_origin(item["url"], item["published"])
    ym = item["month"]
    if (not re.fullmatch(r"20\d\d-(?:0[3-9]|1[012])", ym)
            or ym >= item["published"][:7]
            or date.fromisoformat(item["published"]) > datetime.now(timezone(timedelta(hours=8))).date()):
        raise ValueError("统计月份与公开日期不符")
    for kind in ("monthly", "cumulative"):
        row = item[kind]
        if not all(k in row for k in ("total", *PARTS)):
            raise ValueError("缺少总量或四分项")
        for key, (v, rate) in row.items():
            if (not all(type(n) in (int, float) and math.isfinite(n) for n in (v, rate))
                    or v <= 0 or v > row["total"][0] or rate <= -100):
                raise ValueError(f"{ym} {key} 电量或增速无效")
        if abs(row["total"][0] - sum(row[k][0] for k in PARTS)) > 2:
            raise ValueError(f"{ym} {kind} 四分项加总不符")
    if item["monthly"]["total"][0] >= item["cumulative"]["total"][0]:
        raise ValueError("当月与累计倒置")
    return item


def number(v):
    x = float(v)
    return int(x) if x.is_integer() else x


def extract_block(text):
    row = {}
    for key, name in NAMES.items():
        found = re.findall(name + r"用电量(?:累计|达到|为)?" + NUMBER +
                           r"亿千瓦时[,，]同比(增长|下降)" + NUMBER + "%", text)
        if len(found) > 1:
            raise ValueError(f"{name}同段重复")
        if found:
            v, sign, rate = found[0]
            row[key] = [number(v), number(rate) * (-1 if sign == "下降" else 1)]
    services = re.search(r"充换电服务业、互联网数据服务用电量分别为" + NUMBER + r"亿(?:千瓦时)?、" +
                         NUMBER + r"亿千瓦时[,，](?:增速分别达到|分别同比增长|同比分别增长)" +
                         NUMBER + r"%、" + NUMBER + "%", text)
    if services:
        charge, internet, a, b = services.groups()
        row.update(charge=[number(charge), number(a)], internet=[number(internet), number(b)])
    return row


def parse_release(html, url):
    """只解析可独立定位两段的正式月度实绩，不能从摘要或预测推断。"""
    html = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S | re.I)
    text = re.sub(r"\s+", "", unescape(re.sub(r"<[^>]+>", "", html)))
    head = re.search(r"(20\d\d)年(1[0-2]|0?[1-9])月份?全社会用电量同比(?:增长|下降)\d+(?:\.\d+)?%"
                     r"(?=发布时间[：:])", text)
    stamp = re.search(r"发布时间[：:](\d{4}-\d\d-\d\d)来源[：:]国家能源局", text)
    if not head or not stamp:
        raise ValueError("未找到国家能源局实绩标题或发布日期")
    body = text[stamp.end():]
    yy, m = head.groups()
    marks = list(re.finditer(r"(?<![\d—\-至～])(?P<ytd>1[—–\-至～])?0?" + str(int(m)) +
                             r"月份?[,，]?全社会用电量", body))
    if len(marks) != 2 or bool(marks[0]["ytd"]) == bool(marks[1]["ytd"]):
        raise ValueError("当月和累计统计段无法区分")
    item = dict(month=f"{yy}-{int(m):02}", published=stamp[1], url=url, title=head[0])
    for i, match in enumerate(marks):
        item["cumulative" if match["ytd"] else "monthly"] = extract_block(
            body[match.start():marks[1].start() if not i else len(body)])
    validate(item)
    if float(re.search(NUMBER + "%$", head[0])[1]) * (-1 if "下降" in head[0] else 1) != item["monthly"]["total"][1]:
        raise ValueError("标题与当月增速不符")
    return item


def read():
    rows = json.loads(SOURCE.read_text(encoding="utf-8"))
    if len({r["month"] for r in rows}) != len(rows):
        raise ValueError("同一统计月有多份有效实绩")
    return sorted((validate(r) for r in rows), key=lambda x: x["month"])


def ledger_rows(item):
    m, y = item["monthly"], item["cumulative"]
    key = ["全国", item["month"]]
    source = [item["published"], item["url"]]
    return [
        ["用电", *key, str(m["total"][0]), str(y["total"][0]), *([""] * 6), *source],
        ["分项", *key, *([""] * 7), "|".join(str(m[k][0]) for k in PARTS), *source],
    ]


def sector_period(item):
    y, mm = item["month"].split("-")
    row, monthly = item["cumulative"], item["monthly"]
    period = f"{y}年1—{int(mm)}月" if mm != "12" else y + "全年"
    out = dict(period=period, totalYiKWh=row["total"][0], yoyPct=row["total"][1])
    for k in PARTS:
        out[k + "YiKWh"], out[k + "YoYPct"] = row[k]
    rate = monthly["total"][1]
    growth = "同比持平" if not rate else f'同比{"增长" if rate > 0 else "下降"}{abs(rate)}%'
    out.update(highlights=f'{int(mm)}月当月全社会用电量{monthly["total"][0]}亿千瓦时，{growth}。',
               sourceUrl=item["url"])
    if "internet" in row and "internet" in monthly:
        v, g = monthly["internet"]
        total, ytd_rate = row["internet"]
        out["highlights"] += (f'互联网数据服务按行业统计，不能代表全部算力中心用电。'
                              f'{int(mm)}月当月{v}亿千瓦时（同比{g:+g}%），'
                              f'{period}累计{total}亿千瓦时（同比{ytd_rate:+g}%）。')
    return out
