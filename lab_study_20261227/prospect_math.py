"""在核准的公开电量表内执行比较。输入与输出均为 JSON 对象，不读取文件或接受外部数值。"""
from __future__ import annotations

from calendar import isleap, monthrange
from datetime import date
from decimal import Decimal, ROUND_HALF_UP, localcontext
import re


_UNIT = "亿千瓦时"
_POINT = "个百分点"
_POINT_PRECISION = Decimal("0.0001")
_AREA = dict(BJ="北京", TJ="天津", HE="河北", SX="山西", NM="内蒙古", LN="辽宁", JL="吉林", HL="黑龙江",
             SH="上海", JS="江苏", ZJ="浙江", AH="安徽", FJ="福建", JX="江西", SD="山东", HA="河南",
             HB="湖北", HN="湖南", GD="广东", GX="广西", HI="海南", CQ="重庆", SC="四川", GZ="贵州",
             YN="云南", XZ="西藏", SN="陕西", GS="甘肃", QH="青海", NX="宁夏", XJ="新疆",
             CN="全国", CSG5="南方区域", SOUTH5="南方五省区合计")
_ITEM = dict(total="全社会", primary="第一产业", secondary="第二产业", tertiary="第三产业",
             residential="城乡居民生活", charge="充换电服务业", internet="互联网数据服务")
_FIVE = {"GD", "GX", "YN", "GZ", "HI"}
_REGIONS = {"CSG5", "SOUTH5"}
_PROVINCES = set(_AREA) - _REGIONS - {"CN"}
_SECTORS = {"primary", "secondary", "tertiary", "residential"}
_SERVICES = {"charge", "internet"}
_SOUTH_NOTE = ("南方区域按南方电网统计口径，含西电东送超高压输电线路损耗。"
               "南方五省区合计为广东、广西、云南、贵州、海南的行政区域电量之和，未另计这部分损耗。"
               "两种口径不相互补缺，差额不能认定为线损实绩，也不向各省区分摊。")
_OPS = {"trend": (1, 1), "compare": (2, 5), "share": (2, 4), "contribution": (2, 4)}
_FIELDS = {"op", "ids", "start", "end"}
_FREQUENCIES = {"year": "年度", "month": "当月", "ytd": "年内累计"}
_YEAR = r"(?:19|20)[0-9]{2}"
_MONTH = _YEAR + r"-(?:0[1-9]|1[012])"
_META = {"area", "freq", "item", "unit", "kind", "obs", "label"}
_OBS = {"period", "value", "yoy", "refs"}


def _check(condition, message):
    if not condition:
        raise ValueError(message)


def _task(task):
    _check(type(task) is dict and set(task) == _FIELDS,
           "请只指定计算方法、用电指标、起始期和结束期。")
    op, ids = task["op"], task["ids"]
    _check(type(op) is str and op in _OPS, "请选择趋势、对照、占比或增量贡献分析。")
    low, high = _OPS[op]
    _check(type(ids) is list and low <= len(ids) <= high, {
        "trend": "趋势分析请只指定一项用电指标。",
        "compare": "对照分析须指定两至五项可比的用电指标。",
        "share": "占比分析须先指定一至三项分子，最后指定分母。",
        "contribution": "增量比较须先指定一至三项分子，最后指定分母。",
    }[op])
    _check(all(type(k) is str and 1 <= len(k) <= 60 for k in ids), "请从可用的公开用电指标中选择。")
    _check(len(set(ids)) == len(ids), "同一用电指标不能重复计算或同时作为分子与分母。")
    _check(all(type(task[k]) is str for k in ("start", "end")), "请明确起始和结束的年份或年月。")
    return op, ids


def _periods(freq, start, end):
    pattern = _YEAR if freq == "year" else _MONTH
    _check(all(re.fullmatch(pattern, t) for t in (start, end)),
           "年度资料须按四位年份查询。" if freq == "year" else "月报须按完整年月查询，月份使用两位数字。")
    _check(start <= end, "起始期不能晚于结束期。")
    if freq == "year":
        _check(int(end) - int(start) < 12, "一次最多核对连续12个年度，请缩短比较期间。")
        return [str(y) for y in range(int(start), int(end)+1)]
    steps = 12*(int(end[:4])-int(start[:4]))+int(end[5:])-int(start[5:])
    _check(steps < 13, "一次最多核对连续13个月份，请缩短比较期间。")
    result = []
    for j in range(steps+1):
        delta, month = divmod(int(start[5:])-1+j, 12)
        result.append(f"{int(start[:4])+delta:04d}-{month+1:02d}")
    return result


def _prior(t):
    return f"{int(t[:4])-1:04d}" + t[4:]


def _date(t, freq):
    if freq == "year":
        return t+"年"
    y, m = t[:4], int(t[5:])
    if freq == "ytd":
        return f"{y}年1—{m}月" if m > 1 else f"{y}年1月"
    return f"{y}年{m}月"


def _span(periods, freq):
    a, b = periods[0], periods[-1]
    if a == b:
        return _date(a, freq)
    if freq == "year":
        return f"{a}—{b}年"
    if freq == "month" and a[:4] == b[:4]:
        return f"{a[:4]}年{int(a[5:])}—{int(b[5:])}月"
    if freq == "ytd" and a[:4] == b[:4]:
        return f"{a[:4]}年{int(a[5:])}—{int(b[5:])}月各期"
    return _date(a, freq) + "至" + _date(b, freq)


def _number(value, rate=False):
    _check(type(value) in (float, int) and (-100 if rate else 0) <= value <= 10**9,
           "公布同比增速不是可核对的有效数值。" if rate else "原报电量缺失或数值异常，不能按零值补齐。")
    v = Decimal(str(value))
    _check(v == round(v, 6), "公布资料的数值精度异常，请先核对原表。")
    return v


def _f(v, digits=6):
    if v is None:
        return "—"
    q = v.quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    return format(q, "f").rstrip("0").rstrip(".") if q else "0"


def _pct(n, d):
    return n*100/d if d > 0 else None


def _cagr(x, y, n):
    if n <= 0 or x <= 0:
        return None
    return ((y / x) ** (Decimal(1)/n)-1)*100


def _delta(v, unit=_UNIT, digits=6):
    if v is None:
        return "缺少可比基数"
    if unit == _POINT and 0 < abs(v) < _POINT_PRECISION:
        return ("提高" if v > 0 else "下降")+"不足0.0001个百分点"
    if _f(v, digits) == "0":
        return "基本持平" if v else "持平"
    words = ("提高", "下降") if unit == _POINT else ("增长", "下降") if unit == "%" else ("增加", "减少")
    return words[int(v < 0)] + _f(abs(v), digits) + unit


def _join(names):
    names = list(names)
    return "、".join(names[:-1])+"和"+names[-1] if len(names) > 1 else names[0]


def _reference(book, sid):
    _check(type(sid) is str and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}", sid),
           "资料出处标记缺失或异常。")
    ref = book["sources"].get(sid)
    _check(type(ref) is dict and type(ref.get("title")) is str and ref["title"].strip()
           and type(ref.get("url")) is str and re.fullmatch(r'https?://[a-zA-Z0-9.-]+(?:/[^\s<>"\\]*)?', ref["url"]),
           "找不到可核对的用电资料出处，暂不采用该项数据。")
    return sid


def _metadata(book, sid):
    meta = book["series"].get(sid)
    _check(type(meta) is dict and set(meta) == _META,
           "未找到对应的公开用电指标，或资料项目不符合核对要求。")
    area, item, freq = (meta[k] for k in ("area", "item", "freq"))
    _check(all(type(x) is str for x in (area, item, freq))
           and area in _AREA and item in _ITEM and freq in _FREQUENCIES
           and sid == f"{area}_{freq}_{item}", "地区、统计期间和用电项目不相符。")
    _check(item == "total" if freq == "year" else area == "CN",
           "现有年度表只列全社会用电量，月报分项只采用全国同口径资料。")
    _check(meta["unit"] == _UNIT and meta["kind"] == ("sum" if area == "SOUTH5" else "published"),
           "请使用以亿千瓦时计的公布电量或已核对的五省区合计，不采用预计值。")
    _check(type(meta["obs"]) is list and type(meta["label"]) is str and bool(meta["label"].strip()),
           "所选指标的原报资料不完整。")
    return area, item, freq


def _scope(op, meta):
    frequencies = {q[2] for q in meta}
    _check(len(frequencies) == 1, "年度、当月和年内累计资料须分开计算，不能混用。")
    freq = meta[0][2]
    annual = freq == "year"
    codes = [q[0] if annual else q[1] for q in meta]
    if op == "compare" and not annual:
        compared = set(codes)
        _check(compared <= _SECTORS | {"total"} or compared <= _SERVICES | {"tertiary"},
               "三次产业和城乡居民生活可与全社会对照，充换电服务业和互联网数据服务可与第三产业对照。请分开比较不同层级。")
    if op in ("share", "contribution"):
        members, parent = set(codes[:-1]), codes[-1]
        if annual:
            if parent == "CSG5":
                raise ValueError("南方区域含西电东送超高压输电线路损耗，不能作为分省占比和增量贡献的分母。省区内部比较须采用五省区合计。")
            if parent == "SOUTH5":
                _check(members <= _FIVE, "五省区合计只包含广东、广西、云南、贵州和海南，不接受其他地区或南方区域公布数作为分子。")
            elif parent == "CN":
                _check(members <= _PROVINCES or len(members) == 1 and members <= _REGIONS,
                       "南方区域和五省区合计只能分别与全国对照，不能与分省电量重复相加或混合计算。")
            else:
                raise ValueError("地区占比和增量比值只接受全国或南方五省区合计作为分母。")
        else:
            _check((parent == "total" and members <= _SECTORS)
                   or (parent == "tertiary" and members <= _SERVICES),
                   "三次产业和城乡居民生活以全社会为分母，两项服务业以第三产业为分母。所属产业与其中的行业不能重复相加。")
    return freq, codes


class _Table:
    """只读取本次算式实际涉及的统计期，贡献率另核对上年同期原报。"""

    def __init__(self, book, task):
        self.op, ids = _task(task)
        _check(type(book) is dict and type(book.get("version")) is int and book["version"] == 1
               and type(book.get("series")) is dict and type(book.get("sources")) is dict,
               "用电资料版本或出处不完整，请先核对公开统计表。")
        try:
            as_of = date.fromisoformat(book.get("as_of", ""))
        except (TypeError, ValueError):
            raise ValueError("缺少有效的资料核对日期。") from None
        _check(as_of.isoformat() == book["as_of"], "请核对资料截止日期的年月日。")
        metadata = [_metadata(book, sid) for sid in ids]
        self.freq, self.codes = _scope(self.op, metadata)
        self.annual, self.ytd = self.freq == "year", self.freq == "ytd"
        self.periods = _periods(self.freq, task["start"], task["end"])
        cutoff = as_of.isoformat()[:4 if self.annual else 7]
        _check(self.periods[-1] <= cutoff, "结束期晚于资料核对日期，不能采用尚未公布的电量。")
        self.span = _span(self.periods, self.freq)
        self.labels = [_date(t, self.freq) for t in self.periods]
        self.names = {k: (_AREA if self.annual else _ITEM)[k] for k in self.codes}
        self.data, self.refs = {}, {}
        self.limits = []
        self.findings = []
        needs = list(self.periods)
        if self.op == "contribution":
            needs = sorted(set(needs + [_prior(t) for t in self.periods]))
        for sid, k in zip(ids, self.codes):
            self.data[k] = self._read(book, sid, k, needs)
        self._limits()

    def subject(self, k):
        if self.annual:
            if k == "SOUTH5":
                return "南方五省区全社会用电量合计"
            return self.names[k]+"全社会用电量"
        return "全国"+self.names[k]+("累计" if self.ytd else "当月")+"用电量"

    def heading(self, codes):
        if len(codes) == 1:
            return self.subject(codes[0])
        if set(codes) == _REGIONS:
            return "南方区域与南方五省区全社会用电量合计"
        terms = _join(self.names[k] for k in codes)
        if self.annual:
            return terms+"全社会用电量"
        return "全国"+terms+("累计" if self.ytd else "当月")+"用电量"

    def _read(self, book, sid, k, needs):
        selected, citations = {}, {}
        for row in book["series"][sid]["obs"]:
            _check(type(row) is dict and type(row.get("period")) is str, "用电原报的统计期标记不完整。")
            t = row["period"]
            if t not in needs:
                continue
            _check(t not in selected, f"{_date(t, self.freq)}{self.subject(k)}有多条记录，需先核实采用哪一版。")
            _check(set(row) == _OBS and type(row["refs"]) is list and row["refs"],
                   f"{_date(t, self.freq)}{self.subject(k)}缺少可核对的原报或出处。")
            value = _number(row["value"])
            rate = _number(row["yoy"], True) if row["yoy"] is not None else None
            _check(k != "SOUTH5" or rate is None, "五省区合计没有单独公布的同比增速，不能把按总量复算的增速当成公布值。")
            citations[t] = [_reference(book, ref) for ref in row["refs"]]
            selected[t] = (value, rate)
        for t in needs:
            if t not in selected:
                missing = _date(t, self.freq)+self.subject(k)
                if t not in self.periods:
                    raise ValueError(f"上年同期原报缺少{missing}，无法核算增量比值。不能按已公布的同比增速反推补缺。")
                if self.freq == "month":
                    raise ValueError(f"缺少{missing}实绩，不能用相邻累计数的差额补作当月电量。")
                raise ValueError(f"缺少{missing}实绩，请选择资料连续完整的期间。")
            self.refs.update(dict.fromkeys(citations[t]))
        return selected

    def _limits(self):
        if self.annual:
            if set(self.codes) & _REGIONS:
                self.limits.append(_SOUTH_NOTE)
            if "history" in self.refs:
                self.limits.append("早期分省年值按当年12个月公开电量相加，并与年度表核对。跨来源比较需查年报修订及统计范围。")
            if "CSG5" in self.codes and min(self.data["CSG5"]) <= "2019":
                self.limits.append("2015—2019年南方区域数据取自国家能源局南方监管局汇编，2020年起按南方电网公布数列示。")
            if "2025" in self.periods and ("GD" in self.codes or "SOUTH5" in self.codes):
                self.limits.append("广东2025年用电量为初步统计。")
        elif self.ytd:
            self.limits.append("每期均从当年1月起累计，各期累计电量不相加，也不用累计数相减代替单月实绩。")
        elif self.op in ("trend", "compare"):
            self.limits.append("各月日历天数不同，月度电量变动与公布同比增速的比较基期不同。")
        if self.op in ("trend", "compare") and any(self.data[k][t][1] is None for k in self.codes for t in self.periods):
            self.limits.append("原表未列公布同比增速的项目，不以两期电量之比补作公布同比。")

    def values(self, k):
        return [self.data[k][t][0] for t in self.periods]

    def rates(self, k):
        return [self.data[k][t][1] for t in self.periods]

    def finish(self, title, method, columns, rows, visual):
        return dict(title=title, method=method, columns=columns, rows=rows,
                    findings=list(dict.fromkeys(self.findings))[:6], limits=list(dict.fromkeys(self.limits)),
                    refs=list(self.refs), visual=visual)


def _plot(title, unit, labels, lines, digits=4):
    if len(labels) == 1 and len(lines) == 1:
        return None
    if any(abs(x) > 10**13 for _, values in lines for x in values):
        return None
    series = [dict(name=name, values=[float(_f(v, digits)) for v in values]) for name, values in lines]
    if len(labels) == 1:
        return dict(title=title, unit=unit, labels=[s["name"] for s in series], kind="bar", precision=digits,
                    series=[dict(name=labels[0], values=[s["values"][0] for s in series])])
    return dict(title=title, unit=unit, labels=labels, series=series, kind="line", precision=digits)


def _digits(values):
    return max(2, max(-v.normalize().as_tuple().exponent for v in values))


def _daily_amount(t, freq, amount):
    year = int(t[:4])
    if freq == "year":
        days = 365+int(isleap(year))
    elif freq == "month":
        days = monthrange(year, int(t[5:]))[1]
    else:
        days = sum(monthrange(year, i)[1] for i in range(1, int(t[5:])+1))
    return days, amount/days


def _sign_turn(labels, values, subject):
    """指出最近一次由同比下降转为增长或反向变化。缺项和零值不跨越。"""
    for i in range(len(values)-1, 0, -1):
        a, b = values[i-1:i+1]
        if a is not None and b is not None and a*b < 0:
            return (f"{subject}由{labels[i-1]}同比{_delta(a, '%')}转为{labels[i]}同比{_delta(b, '%')}，"
                    f"增速{_delta(b-a, _POINT, 4)}。")
    return ""


def _turning_point(labels, values, subject, unit=_UNIT):
    if None in values or len(values) < 3:
        return ""
    changes = [b-a for a, b in zip(values, values[1:])]
    if unit == "%":
        changes = [d if abs(d) >= _POINT_PRECISION else 0 for d in changes]
    decimals = 4 if unit == "%" else 6
    for i in range(len(values)-2, 0, -1):
        if changes[i-1]*changes[i] < 0:
            direction = "升至" if changes[i-1] > 0 else "降至"
            after = "回落至" if changes[i] < 0 else "回升至"
            return (f"{subject}从{labels[i-1]}的{_f(values[i-1], decimals)}{unit}"
                    f"{direction}{labels[i]}的{_f(values[i], decimals)}{unit}，"
                    f"{labels[i+1]}{after}{_f(values[i+1], decimals)}{unit}。")
    if all(d > 0 for d in changes) or all(d < 0 for d in changes):
        return (f"从{labels[0]}到{labels[-1]}，{subject}连续{len(changes)}期"
                + ("上升" if changes[0] > 0 else "下降")
                + f"，期末为{_f(values[-1], decimals)}{unit}。")
    if all(v == values[0] for v in values):
        return f"{labels[0]}至{labels[-1]}，{subject}各期均为{_f(values[0], decimals)}{unit}。"
    return ""


def _amount_rows(table):
    """相邻期总量、公布同比及复算指标各占一栏。累计量只比较累计同比。"""
    single = len(table.periods) == 1
    rate_column = "公布累计同比（%）" if table.ytd else "公布同比（%）"
    columns = ["统计期", "地区" if table.annual else "用电类别",
               ("累计" if table.ytd else "") + "用电量（亿千瓦时）", rate_column]
    if single:
        columns += ["日历天数", "日均电量（亿千瓦时/日）"]
    elif table.annual:
        columns += ["较上年增减（亿千瓦时）", "按两年电量复算增速（%）",
                    f"比{table.labels[0]}增减（亿千瓦时）", f"自{table.labels[0]}起年均增速（%）"]
    elif table.ytd:
        columns += ["累计同比增速较上期变化（百分点）"]
    else:
        columns += ["较上月增减（亿千瓦时）", "环比增幅（%）", "同比增速较上月变化（百分点）"]
    rows = []
    for i, t in enumerate(table.periods):
        for k in table.codes:
            amount, rate = table.data[k][t]
            line = [table.labels[i], table.names[k], _f(amount), _f(rate)]
            if single:
                days, daily = _daily_amount(t, table.freq, amount)
                line += [str(days), _f(daily, 4)]
            elif i == 0:
                line += ["—"]*(len(columns)-len(line))
            else:
                previous, earlier_rate = table.data[k][table.periods[i-1]]
                if table.annual:
                    first = table.data[k][table.periods[0]][0]
                    line += [_f(amount-previous), _f(_pct(amount-previous, previous), 4),
                             _f(amount-first), _f(_cagr(first, amount, i), 4)]
                else:
                    if not table.ytd:
                        line += [_f(amount-previous), _f(_pct(amount-previous, previous), 4)]
                    line += [_f(rate-earlier_rate, 4) if None not in (rate, earlier_rate) else "—"]
            rows.append(line)
    return columns, rows


def _endpoints(table, k):
    values, rates = table.values(k), table.rates(k)
    subject = table.subject(k)
    a, b = values[0], values[-1]
    first, last = table.labels[0], table.labels[-1]
    if a == b:
        text = f"{first}和{last}，{subject}均为{_f(a)}亿千瓦时"
    else:
        text = (f"{subject}由{first}的{_f(a)}亿千瓦时变为{last}的{_f(b)}亿千瓦时")
    if table.annual:
        if a != b:
            text += "，" + _delta(b-a)
        rate = _cagr(a, b, len(values)-1)
        if rate is not None:
            text += f"，年均增速为{_f(rate, 4)}%"
    elif table.ytd and len(table.codes) > 1:
        if None not in (rates[0], rates[-1]):
            text += f"，公布累计同比增速分别为{_f(rates[0])}%和{_f(rates[-1])}%"
    elif not table.ytd and a != b:
        text += f"，{last}比{first}{_delta(b-a)}"
    return text+"。"


def _published_facts(table, k):
    subject, rates = table.subject(k), table.rates(k)
    a, b = rates[0], rates[-1]
    first, last = table.labels[0], table.labels[-1]
    if None not in (a, b):
        if a == b:
            return f"{first}和{last}，{subject}公布同比增速均为{_f(b)}%。"
        return (f"{subject}公布同比增速从{first}的{_f(a)}%变为{last}的{_f(b)}%，"
                + _delta(b-a, _POINT, 4)+"。")
    if b is not None:
        return f"{last}，{subject}公布同比增速为{_f(b)}%。"
    if a is not None:
        return f"{first}，{subject}公布同比增速为{_f(a)}%。"
    return ""


def _one_period(table):
    t, label = table.periods[0], table.labels[0]
    for k in table.codes:
        amount, rate = table.data[k][t]
        text = f"{label}，{table.subject(k)}为{_f(amount)}亿千瓦时"
        if rate is not None and len(table.codes) > 1:
            text += f"，公布同比增速为{_f(rate)}%"
        table.findings.append(text+"。")
    if len(table.codes) == 1:
        k = table.codes[0]
        amount, rate = table.data[k][t]
        days, avg = _daily_amount(t, table.freq, amount)
        if rate is not None:
            text = "按公布口径同比"+_delta(rate, "%") if rate else "公布同比增速为0%，与上年同期持平"
            table.findings.append(f"{label}，{table.subject(k)}{text}。")
        else:
            table.findings.append(f"{label}，{table.subject(k)}统计期为{days}天，原表未列公布同比增速。")
        table.findings.append(f"{label}，{table.subject(k)}折合日均{_f(avg, 4)}亿千瓦时。")
    elif len(table.codes) == 2:
        x, y = table.codes
        a, b = table.data[x][t], table.data[y][t]
        if None not in (a[1], b[1]):
            table.findings.append(f"{label}，{table.subject(x)}与{table.subject(y)}的公布同比增速相差"
                                  f"{_f(abs(a[1]-b[1]), 4)}个百分点。")
        elif set(table.codes) != _REGIONS:
            table.findings.append(f"{label}，{table.heading(table.codes)}相差{_f(abs(a[0]-b[0]))}亿千瓦时。")
        else:
            days, avg = _daily_amount(t, table.freq, a[0])
            table.findings.append(f"{label}，{table.subject(x)}按{days}天折算，日均为{_f(avg, 4)}亿千瓦时。")


def _single_trend(table):
    k = table.codes[0]
    subject, labels = table.subject(k), table.labels
    amounts, rates = table.values(k), table.rates(k)
    first, last = labels[0], labels[-1]
    table.findings.append(_endpoints(table, k))
    sign = _sign_turn(labels, rates, subject)
    turn = _turning_point(labels, rates if table.ytd else amounts,
                          subject+"公布同比增速" if table.ytd else subject, "%" if table.ytd else _UNIT)
    if sign:
        table.findings.append(sign)
    if turn and (not table.ytd or not sign):
        table.findings.append(turn)
    published = _published_facts(table, k)
    if published and not (sign and len(labels) == 2):
        table.findings.append(published)
    if table.annual:
        n = len(amounts)-1
        total = _pct(amounts[-1]-amounts[0], amounts[0])
        if total is not None and n > 1:
            table.findings.append(f"{first}至{last}，{subject}按两个端点复算的累计增幅为{_f(total, 4)}%。")
        if n == 1 and rates[-1] is not None and total is not None and rates[-1] != total:
            table.findings.append(f"{last}，{subject}按两年电量复算的增速为{_f(total, 4)}%，"
                                  f"与公布同比增速{_f(rates[-1])}%相差{_f(abs(total-rates[-1]), 4)}个百分点。")
        if n > 1:
            changes = [b-a for a, b in zip(amounts, amounts[1:])]
            if max(changes) != min(changes):
                high, low = changes.index(max(changes)), changes.index(min(changes))
                table.findings.append(f"{subject}在{labels[high+1]}的增量最大，为{_f(changes[high])}亿千瓦时，"
                                      f"{labels[low+1]}最小，为{_f(changes[low])}亿千瓦时。")
            if amounts[0] > 0 and amounts[1] > 0:
                rate0, rate1 = _cagr(amounts[0], amounts[-1], n), _cagr(amounts[1], amounts[-1], n-1)
                table.findings.append(f"将起点从{first}改为{labels[1]}，截至{last}，{subject}年均增速变为"
                                      f"{_f(rate1, 4)}%，较原区间{_delta(rate1-rate0, _POINT, 4)}。")
    elif not table.ytd:
        current = _pct(amounts[-1]-amounts[-2], amounts[-2])
        if current:
            table.findings.append(f"{last}，{subject}比{labels[-2]}{_delta(current, '%', 4)}。")
        elif current == 0 and len(labels) > 2:
            table.findings.append(f"{labels[-2]}和{last}，{subject}均为{_f(amounts[-1])}亿千瓦时。")
    # 同比缺项或区间过短时，按实际日历天数提供可复核的口径，不引入选定期间之外的资料。
    for i in (-1, 0):
        if len(set(table.findings)) >= 3:
            break
        days, avg = _daily_amount(table.periods[i], table.freq, amounts[i])
        table.findings.append(f"{labels[i]}，{subject}按{days}天折算，日均为{_f(avg, 4)}亿千瓦时。")


def _rankable(table):
    if table.annual:
        if set(table.codes) & _REGIONS:
            return []
        return [k for k in table.codes if k != "CN"]
    if set(table.codes) & _SERVICES:
        return [k for k in table.codes if k in _SERVICES]
    return [k for k in table.codes if k in _SECTORS]


def _contrast(table):
    codes, labels = table.codes, table.labels
    for k in codes:
        table.findings.append(_endpoints(table, k))
    ranked = _rankable(table)
    if len(ranked) >= 2:
        if table.annual:
            ordered = {k: table.values(k) for k in ranked}
            increments = {k: x[-1]-x[0] for k, x in ordered.items()}
            if all(x[0] > 0 for x in ordered.values()):
                quotients = {k: x[-1]/x[0] for k, x in ordered.items()}
                fast = [k for k in ranked if quotients[k] == max(quotients.values())]
                large = [k for k in ranked if increments[k] == max(increments.values())]
                rate = _cagr(ordered[fast[0]][0], ordered[fast[0]][-1], len(labels)-1)
                table.findings.append(f"{table.span}，所列省区市中，{_join(table.names[k] for k in fast)}全社会用电量"
                                      f"年均增速{'并列' if len(fast)>1 else ''}最高，为{_f(rate, 4)}%，"
                                      f"{_join(table.names[k] for k in large)}增量{'并列' if len(large)>1 else ''}最大，"
                                      f"为{_f(increments[large[0]])}亿千瓦时。")
        else:
            latest = {k: table.rates(k)[-1] for k in ranked}
            if None not in latest.values() and min(latest.values()) != max(latest.values()):
                high, low = max(latest, key=latest.get), min(latest, key=latest.get)
                table.findings.append(f"{labels[-1]}，{table.subject(high)}公布同比增速为{_f(latest[high])}%，"
                                      f"比{table.names[low]}高{_f(latest[high]-latest[low], 4)}个百分点。")
    if len(codes) == 2:
        a, b = codes
        x, y = table.values(a), table.values(b)
        if set(codes) != _REGIONS:
            first, last = abs(x[0]-y[0]), abs(x[-1]-y[-1])
            table.findings.append(f"{table.heading(codes)}的差距从{labels[0]}的{_f(first)}亿千瓦时"
                                  f"变为{labels[-1]}的{_f(last)}亿千瓦时，"
                                  + (f"{'扩大' if last > first else '缩小'}{_f(abs(last-first))}亿千瓦时。" if last != first else "差距不变。"))
            if (x[0]-y[0])*(x[-1]-y[-1]) < 0:
                table.findings.append(f"{table.subject(a)}从{labels[0]}比{table.names[b]}{'多' if x[0]>y[0] else '少'}"
                                      f"{_f(first)}亿千瓦时，变为{labels[-1]}比{table.names[b]}"
                                      f"{'多' if x[-1]>y[-1] else '少'}{_f(last)}亿千瓦时。")
        else:
            for k in codes:
                extra = _published_facts(table, k)
                if extra:
                    table.findings.append(extra)
        if len(table.findings) < 3:
            days, avg = _daily_amount(table.periods[-1], table.freq, x[-1])
            table.findings.append(f"{labels[-1]}，{table.subject(a)}按{days}天折算，日均为{_f(avg, 4)}亿千瓦时。")
    if len(table.findings) < 6:
        for k in codes:
            text = (_sign_turn(labels, table.rates(k), table.subject(k))
                    or _turning_point(labels, table.rates(k) if table.ytd else table.values(k),
                                      table.subject(k)+("公布同比增速" if table.ytd else ""), "%" if table.ytd else _UNIT))
            if text:
                table.findings.append(text)


def _amounts(table):
    columns, rows = _amount_rows(table)
    single = len(table.periods) == 1
    if single:
        _one_period(table)
        method = "按原表列示当期用电量和公布同比增速。用电量除以该期实际日历天数，折算日均用电量。"
    else:
        if len(table.codes) == 1:
            _single_trend(table)
        else:
            _contrast(table)
        if table.annual:
            method = ("相邻年电量相减得到当年增量。末年电量减首年电量得到期间增量，"
                      "以末年与首年用电量之比按相隔年数计算复合年均增速。")
            table.limits.append("按两年电量复算的增速与公布同比可能不同。正式同比采用公布值，可比基数及修订情况需另核。")
        elif table.ytd:
            method = "列出各期年内累计用电量及其公布同比增速。相邻期累计同比增速之差用百分点表示。"
        else:
            method = "各月采用当月公布值。环比增幅按相邻月用电增减量除以上月用电量计算，公布同比与上年同月比较。"
        if any(0 in table.values(k)[:-1] for k in table.codes):
            table.limits.append("基期电量为零时，不计算以该期为基数的增速。")
    if not single and any("日均" in text for text in table.findings):
        method += "日均用电量按该期实际日历天数折算。"
    title = table.span + table.heading(table.codes)
    if len(table.codes) > 1:
        title += "比较"
    elif not single:
        title += "变化"
    lines = [(table.names[k], table.values(k)) for k in table.codes]
    digits = _digits([v for _, values in lines for v in values])
    return table.finish(title, method, columns, rows, _plot(title, _UNIT, table.labels, lines, digits))


def _levels(table, t):
    values = [table.data[k][t][0] for k in table.codes]
    label = _date(t, table.freq)
    _check(values[-1] > 0, f"{label}{table.subject(table.codes[-1])}不大于零，请先核对分母电量。")
    _check(sum(values[:-1]) <= values[-1],
           f"{label}所选分项电量之和超过相应总量，请核对统计范围和原报版本。")
    return values


def _ratio_rows(table, metric, contribution):
    """各期分别取同一组分子和分母。保留增量两端的原数，便于逐项复核。"""
    columns = ["统计期"]
    if contribution:
        columns.append("上年同期")
    for k in table.codes:
        name = table.names[k]
        if contribution:
            columns.extend(f"{name}{kind}（亿千瓦时）" for kind in ("上年同期电量", "本期电量", "同比增量"))
        else:
            columns.append(name+("累计" if table.ytd else "")+"用电量（亿千瓦时）")
    if len(table.codes) > 2:
        columns.append(("所选分项增量" if contribution else "所选分项电量")+"合计（亿千瓦时）")
    columns.append(metric+"（%）")
    if len(table.periods) > 1:
        columns.append("比上期变化（百分点）")
    rows, ratios = [], []
    for label, t in zip(table.labels, table.periods):
        line = [label]
        levels = _levels(table, t)
        if contribution:
            base = _levels(table, _prior(t))
            line.append(_date(_prior(t), table.freq))
            parts = [x-y for x, y in zip(levels, base)]
            _check(parts[-1] > 0, f"{label}{table.subject(table.codes[-1])}同比增量为{_f(parts[-1])}亿千瓦时，"
                                  "分母不大于零，不能据此计算各项增量占比。")
            for previous, current, difference in zip(base, levels, parts):
                line.extend((_f(previous), _f(current), _f(difference)))
        else:
            parts = levels
            line.extend(_f(v) for v in parts)
        combined = sum(parts[:-1])
        if len(parts) > 2:
            line.append(_f(combined))
        ratio = _pct(combined, parts[-1])
        line.append(_f(ratio, 4))
        if len(table.periods) > 1:
            movement = ratio-ratios[-1] if ratios else None
            if movement and abs(movement) < _POINT_PRECISION:
                line.append(("提高" if movement > 0 else "下降")+"不足0.0001")
                table.limits.append("变动幅度按未舍入的比值计算。绝对值不足0.0001个百分点时，表中注明变动方向。")
            else:
                line.append(_f(movement, 4))
        rows.append(line)
        ratios.append(ratio)
    return columns, rows, ratios


def _ratio_facts(table, subject, ratios, contribution):
    labels = table.labels
    t = table.periods[-1]
    keys, den = table.codes[:-1], table.codes[-1]
    latest = _levels(table, t)
    label = labels[-1]
    table.findings.append(f"{label}，{subject}为{_f(ratios[-1], 4)}%。")
    if len(labels) > 1:
        table.findings.append(f"{subject}从{labels[0]}的{_f(ratios[0], 4)}%变为{label}的{_f(ratios[-1], 4)}%，"
                              + _delta(ratios[-1]-ratios[0], _POINT, 4)+"。")
        turn = _turning_point(labels, ratios, subject, "%")
        if turn:
            table.findings.append(turn)
        if len(labels) >= 3 and ratios[0] != ratios[1]:
            table.findings.append(f"若改以{labels[1]}的{_f(ratios[1], 4)}%为基准，{label}{subject}"
                                  + _delta(ratios[-1]-ratios[1], _POINT, 4)+"。")
    if contribution:
        previous = _levels(table, _prior(t))
        changes = [b-a for a, b in zip(previous, latest)]
        inc = sum(changes[:-1])
        table.findings.append(f"{label}，{table.subject(den)}从上年同期的{_f(previous[-1])}亿千瓦时"
                              f"增加到{_f(latest[-1])}亿千瓦时，净增{_f(changes[-1])}亿千瓦时。")
        if len(keys) == 1:
            table.findings.append(f"{label}，{table.subject(keys[0])}从上年同期的{_f(previous[0])}亿千瓦时"
                                  f"变为{_f(latest[0])}亿千瓦时，同比{_delta(inc)}。")
        else:
            detail = "，".join(f"{table.names[k]}{_delta(d)}" for k, d in zip(keys, changes))
            table.findings.append(f"{label}，{table.heading(keys)}合计同比{_delta(inc)}，其中{detail}。")
    else:
        table.findings.append(f"{label}，{table.subject(den)}为{_f(latest[-1])}亿千瓦时。")
        detail = ""
        if len(keys) > 1:
            detail = "，其中" + "，".join(f"{table.names[k]}为{_f(v)}亿千瓦时" for k, v in zip(keys, latest))
        table.findings.append(f"{label}，{table.heading(keys)}{'合计' if len(keys) > 1 else ''}为"
                              f"{_f(sum(latest[:-1]))}亿千瓦时{detail}。")


def _ratios(table):
    contribution = table.op == "contribution"
    keys, den = table.codes[:-1], table.codes[-1]
    numerator = table.heading(keys)+("合计" if len(keys) > 1 else "")
    parent = table.names[den]
    if contribution:
        reference = table.annual and den == "CN"
        metric = "增量参考比值" if reference else "增量贡献率"
        if reference:
            subject = f"{numerator}同比增量与全国增量的参考比值"
            table.limits.append("地区对全国的增量占比仅为按两年公布量相减得出的参考比值。年报或可比基数不一致时，不能作为正式贡献率。")
        else:
            subject = f"{numerator}同比增量占{parent}增量的比重"
        method = ("各项均用本期电量减去上年同期电量。将所选分项同比增量合计除以"
                  f"{parent}同期增量，结果用百分数表示。")
        table.limits.append("增量采用两期实绩之差，不按公布同比反推基数。负值表示该项用电同比减少，其他项减少时增量占比可能超过100%。")
    else:
        metric = "用电量占比"
        subject = f"{numerator}占{parent}的比重"
        method = f"用{numerator}除以同期{table.subject(den)}，结果用百分数表示。"
    columns, rows, ratios = _ratio_rows(table, metric, contribution)
    if len(ratios) > 1:
        method += "各期比重按原数计算，前后变化以百分点表示。"
    _ratio_facts(table, subject, ratios, contribution)
    title = table.span + subject
    return table.finish(title, method, columns, rows, _plot(title, "%", table.labels, [(metric, ratios)]))


def run(book, task):
    """仅在指定的连续期间内计算。增量比值还需逐期取得上年同期电量。"""
    with localcontext() as context:
        context.prec = 40
        table = _Table(book, task)
        if table.op in ("share", "contribution"):
            return _ratios(table)
        return _amounts(table)
