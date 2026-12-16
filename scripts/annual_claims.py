"""补充核验明确写出地区、年份、统计口径及单位的年度用电数字。"""
from decimal import Decimal
import re
from annual_review import SOURCES, half

NAMES = dict(zip(("全国","广东","广西","云南","贵州","海南","江苏","浙江","山东","四川"),
                 ("CN","GD","GX","YN","GZ","HI","JS","ZJ","SD","SC")))
PLACE = "(?:"+"|".join(NAMES)+r")(?:壮族自治区|省|区)?"
YEAR = r"(?<![\d—–至-])202[45]年(?:全年)?"
NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"
UNIT = r"(?:万亿千瓦时|万亿度|亿千瓦时|亿度|太瓦时|吉瓦时|TWh|GWh|万千瓦|亿千瓦|GW|MW|个百分点|%)"
CLAIM = re.compile(
    rf"(?:(?P<year>{YEAR})[，,\s]*(?P<place>{PLACE})|(?P<place2>{PLACE})[，,\s]*(?P<year2>{YEAR}))"
    rf"[，,\s]*(?:全省|全区)?全社会用电量(?:合计)?(?:为|达|达到)?"
    rf"(?P<change>(?:同比|比上年)?(?:增长|下降|增速|增加))?(?:了|为)?(?:约为|约|近)?\s*"
    rf"(?P<lo>{NUMBER})\s*(?P<first>{UNIT})?(?:\s*[—–至~～-]\s*(?P<hi>{NUMBER})\s*(?P<last>{UNIT})?)?",
    re.I)
# 换算到亿千瓦时
FACTOR = {"万亿千瓦时":"10000","万亿度":"10000","亿千瓦时":"1","亿度":"1","太瓦时":"10",
          "吉瓦时":"0.01","twh":"10","gwh":"0.01"}


def check_annual_claims(text):
    decisions = {}
    for match in CLAIM.finditer(text):
        data=match.groupdict()
        year=int((data["year"] or data["year2"])[:4])
        place=(data["place"] or data["place2"])[:2]
        amount,rate,*_=SOURCES[NAMES[place]][year-2024]
        change=data["change"] or ""
        growth=bool(change)
        expected=rate if growth else amount
        def factor(unit):
            if growth:
                return "1" if unit=="%" else None
            return FACTOR.get((unit or "").lower())
        left=factor(data["first"] or data["last"])
        right=factor(data["last"] or data["first"])
        ok=False
        if left and right and expected is not None:
            ref=Decimal(expected)
            raw=data["lo"].replace(",","")
            lo=Decimal(raw)*Decimal(left)
            if data["hi"]:
                hi=Decimal(data["hi"].replace(",",""))*Decimal(right)
                ok=lo<=ref<=hi
            else:
                ok=abs(lo-ref)<=half(raw)*Decimal(left)
            if "下降" in change:
                ok=False  # 当前年度库只列正增长
        for key in ("lo","hi"):
            if data[key]:
                decisions[match.start(key)] = (ok, "annual_context_match" if ok else "annual_context_review")
    return decisions
