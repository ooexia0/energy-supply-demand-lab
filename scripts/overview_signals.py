"""总览公开动态候选池。只读已公开的站内资料，不联网、不写文件。"""
from __future__ import annotations

from datetime import date, timedelta
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

REGIONS = {"gd": "广东", "gx": "广西", "yn": "云南", "gz": "贵州", "hn": "海南"}
# 主域及其子域。新来源经核对后再添加。只认原文地址，不能凭发布机构名放行。
TRUSTED = frozenset("""
gov.cn csg.cn csg.com.cn sgcc.com.cn cec.org.cn chinapower.org.cn chinapower.com.cn
cpnn.com.cn news.cn xinhuanet.com people.com.cn chinanews.com.cn cnr.cn cnfin.com
ce.cn cs.com.cn cninfo.com.cn sse.com.cn szse.cn cscec.com cscec.com.cn basf.com
nfnews.com fcgtvb.com eyesnews.cn hndaily.cn chinalco.com.cn cgnpc.com.cn cnnc.com.cn
chnenergy.com.cn chng.com.cn china-cdt.com spic.com.cn chd.com.cn ctg.com.cn
eia.gov iea.org irena.org opec.org worldbank.org imf.org
""".split())
OTHER = ("北京|天津|河北|山西|内蒙古|辽宁|吉林|黑龙江|上海|江苏|浙江|安徽|福建|江西|山东|"
         "河南|湖北|湖南|重庆|四川|西藏|陕西|甘肃|青海|宁夏|新疆")
FOCUS = re.compile("用电|负荷|电力|电源|电网|电厂|发电|煤电|水电|核电|风电|光伏|储能|输电|绿电|"
                   "电价|电量|新能源|年度交易|电力市场|充换电|充电|算力|电解铝|工业硅|工业生产|"
                   "工业增加值|原煤|电煤|煤炭|天然气|石油|油价|寒潮|覆冰|降雨|来水|碳排放|能源工作")
ROUTE_ID = re.compile(r"[a-zA-Z0-9_-]{1,96}\Z")
REJECT = re.compile(r"撤稿|撤回公告|内容已删除|待核线索|未经核实|内部资料|内部使用|禁止公开|"
                    r"<[^>]+>|https?://|(?:api[_-]?key|bearer)\s*[=: ]|sk-[a-zA-Z0-9_-]{12,}", re.I)


def _read(root, name):
    path = root / "data" / (name + ".json")
    try:
        obj = json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {}
    if not isinstance(obj, dict):
        raise ValueError(f"{name} 不是有效的公开资料对象")
    return obj


def _rows(value):
    return (v for v in value if isinstance(v, dict)) if isinstance(value, list) else ()


def _clean(value):
    return re.sub(r"\s+", " ", value).strip() if isinstance(value, str) else ""


def _day(value):
    m = re.fullmatch(r"(20\d{2}-\d{2}-\d{2})(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?", _clean(value))
    if m:
        try:
            return date.fromisoformat(m[1]).isoformat()
        except ValueError:
            pass
    return ""


def _period(value):
    s = _clean(value)
    return s if re.fullmatch(r"20\d\d(?:-(?:0[1-9]|1[0-2]))?", s) else _day(s)


def _url(value):
    raw = _clean(value)
    if not raw or len(raw) > 1400 or re.search(r'[\s<>"\\\x00-\x1f]', raw):
        return ""
    try:
        u = urlsplit(raw)
        domain = u.hostname or ""
        if u.scheme != "https" or u.username is not None or u.port not in (None, 443):
            return ""
        if not u.path.strip("/") or not re.fullmatch(r"[a-z0-9.-]+", domain):
            return ""
        if not any(domain == d or domain.endswith("." + d) for d in TRUSTED):
            return ""
        if re.search(r"(?:^|&)(?:token|auth|signature|access_token|api[_-]?key|key)=", u.query, re.I):
            return ""
    except ValueError:
        return ""
    return raw


def _canonical(url):
    u = urlsplit(url)
    q = sorted((k, v) for k, v in parse_qsl(u.query)
               if not k.lower().startswith("utm_") and k.lower() not in {"from", "spm", "ref", "share_source"})
    return urlunsplit(("https", u.hostname, u.path.rstrip("/"), urlencode(q), ""))


def _brief(text, limit=155):
    """优先按整句或整分句摘取，保留‘预计、拟、截至’等限定，不截断数字。"""
    text = _clean(text).replace("；", "。").replace(";", "。")
    if len(text) <= limit:
        return text
    pos = max(text.rfind(ch, 0, limit) for ch in "。！？")
    if pos >= 34:
        return text[:pos+1]
    pos = text.rfind("，", 0, limit)
    return text[:pos] + "…" if pos > 12 else ""


def _region(title, topics):
    found = [name for name in REGIONS.values() if name in title]
    if len(found) == 1:
        return found[0]
    # 河北南网、海南电网等名称包含“南网”字样，不应据此归为南方五省区。
    if found or re.search("南方电网|南方区域|西电东送|^南网", title):
        return "南方区域"
    if re.search("全国|国家|我国|中国", title):
        return "全国"
    m = re.search(OTHER, title)
    if m:
        return m[0]
    if "南方区域" in topics:
        return "南方区域"
    if re.search("东北区域|西北区域|华北区域|华中区域|跨区域|陇电入浙|疆电送川|皖鄂", title):
        return "跨区"
    return "国际" if "国际" in topics or re.search("全球|国际|美国|欧洲|伊朗|中东|霍尔木兹", title) else "全国"


# 汇总提示只给待核事项。文中引用的装机、交易量、发电量不能直接替代负荷或用电量。
ADVICE = [
    ("冰冻|覆冰|防冰", "供需", "跟踪云贵桂高寒地区覆冰和供电恢复情况，分开核对寒潮增负荷和停电减供。"),
    ("迎峰|寒潮|最大.*负荷|负荷.*新高|冬季负荷", "供需", "对照峰值发生日与气温，复核五省区晚峰负荷和可调资源，区分区域峰值与各省峰值。"),
    ("核电.*证书|零碳电力", "政策", "核对核电证书核发、划转范围及生效时间，分列核电证书和可再生能源绿证。"),
    ("虚拟电厂|需求响应", "市场", "按响应时段、可持续时长和实际履约记录核对可用容量，剔除重复聚合资源。"),
    ("电网公平开放|接网|接入能力|供电企业信息公开", "政策", "比对项目计划投产时间和接网条件，列出负荷可能先于配套工程形成的地区。"),
    ("算力|数据中心|机架", "经济", "区分机楼竣工、送电与实际上架，复核分批投运时间和利用水平。"),
    ("用电量|能源工作会议", "经济", "将年度预计值和已公布实绩分列，核对剩余月份的用电增量与分行业支撑。"),
    ("交易电量|电力交易|批零电量|现货市场", "市场", "核对交易周期及跨省交易范围，区分市场化交易电量与全社会用电量。"),
    ("规上工业|规模以上工业|工业增加值", "经济", "将规上工业生产与分行业用电增速对照，分开核查产量、单位电耗及外购电变化。"),
    ("绿电|绿证|碳排放", "市场", "核对适用主体、计量周期及跨省交易归属，防止同一电量重复认定。"),
    ("分时电价|峰谷电价", "市场", "核对新旧峰谷时段与执行范围，测算午间转入、晚间转出及回补电量。"),
    ("现货|电力市场|市场交易|电价|结算", "市场", "核对规则生效时点和跨省交易范围，区分市场化交易电量与全社会用电量。"),
    ("电解铝|工业硅|钢铁|水泥|化工", "经济", "核对产线停复产、开工率和单位电耗变化，扣除原预测已计入的产能。"),
    ("油价|天然气|石油|霍尔木兹|液化气", "供需", "跟踪沿海气电燃料到货、库存和气价变化，核实迎峰期机组可用出力。"),
    ("煤炭|煤电|电煤|原煤|洗选", "供需", "结合到厂煤质、库存和电煤日耗，核查煤电顶峰出力及可持续天数。"),
    ("水电|水库|来水", "供需", "按来水和蓄能情景核对枯期可发电量、西电东送安排与省内保供需求。"),
    ("储能|抽蓄", "供需", "按充放电时段和可持续时长核对晚峰可用能力，避免将装机直接计作顶峰出力。"),
    ("风电|光伏|新能源", "供需", "按并网进度、同期出力和消纳条件，分开核对午间调峰及晚峰电力平衡。"),
    ("工程|电源|机组|线路|电站", "供需", "跟踪核准、开工和实际投运节点，复核供电能力形成时间与迎峰安排。"),
]


def _advice(title, topics):
    for pattern, kind, text in ADVICE:
        if re.search(pattern, title):
            return kind, text
    if "电力市场" in topics:
        return "市场", "核对参与主体、交易周期及跨省送受安排，评估电量和价格影响。"
    return "供需", "核查适用地区、执行时点以及对应的用电预测和供需平衡假设。"


def _item(kind, region, when, title, fact, attention, source, url, route, token,
          *, status="", recorded="", event="", planned="", review="", published="", basis="原文披露日"):
    return dict(id="sig-"+hashlib.sha256(token.encode()).hexdigest()[:14], kind=kind, region=region,
                date=when, title=_clean(title), fact=_brief(fact), attention=_brief(attention, 110),
                source=_clean(source), url=url, route=route, published=published or when, status=status,
                recordedOn=recorded, eventDate=event, reviewOn=review, planned=planned, dateBasis=basis)


def _peak_period(fact, published):
    # 只识别与负荷数值直接相邻的统计日，避免把通报日期当成负荷发生日。
    m = re.search(r"(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})(?:[—至-](\d{1,2}))?日全国(?:最大)?(?:用电|电力)?负荷", fact)
    if not m:
        return "", ""
    year = int(m[1] or published[:4])
    def marked(d):
        return _day(f"{year:04}-{int(m[2]):02}-{int(d):02}")
    first, last = marked(m[3]), marked(m[4] or m[3])
    if first and last and first <= last <= published:
        return first, last
    return "", ""


def _digest(data, start, now):
    for day in _rows(data.get("days")):
        recorded = _day(day.get("date"))
        if not start <= recorded <= now:
            continue
        for item in _rows(day.get("items")):
            title = _clean(item.get("title"))
            if not FOCUS.search(title) or re.search("严正声明|客服|招聘|采购公告|中标候选|表彰|挂牌转让|股权转让", title):
                continue
            sources = list(_rows(item.get("sources")))
            if any(_day(s.get("date")) > now for s in sources):
                continue
            valid = [s for s in sources if _url(s.get("url")) and start <= _day(s.get("date")) <= recorded]
            if not valid:
                continue
            src = max(valid, key=lambda s: (".gov.cn/" in s["url"], _day(s["date"])))
            url = _url(src["url"])
            topics = item.get("topics") or []
            kind, note = _advice(title, topics)
            if re.search("印发|征求意见|通知|监管办法|政策解读|实施细则", title):
                kind = "政策"
            stage = _clean(item.get("projectStage"))
            if not stage and re.search("拟建|有望|预计|计划|将于|力争|力求", title):
                stage = "计划或预计"
            published = _day(src["date"])
            fact = _clean(item.get("summary"))
            first, last = _peak_period(fact, published)
            if first:
                period = first[5:].replace("-", "月")+"日"
                if first != last:
                    period = period[:-1]+"—"+last[-2:]+"日"
                title = period+" · "+title
            if stage == "规划核准":
                note = "核实开工和投运计划，项目核准本身不增加可用供电能力。"
            if "市场" in title and re.search("南方区域|南方电网", fact):
                note = "核实南方区域现货市场运行时段和省间互济安排，评估对早晚峰供需的影响。"
            entry = _item(kind, _region(title, topics), published, title, fact, note,
                          src.get("publisher"), url, "#hotspot/daily", "digest:"+_canonical(url),
                          status=stage or "公开报道", recorded=recorded, event=first if first == last else "")
            if first != last:
                entry.update(periodStart=first, periodEnd=last)
            yield entry


def _policies(data, start, now):
    for p in _rows(data.get("items")):
        when, url, pid = _day(p.get("date")), _url(p.get("url")), _clean(p.get("id"))
        if p.get("reviewStatus") != "reviewed" or not start <= when <= now or not url or not ROUTE_ID.fullmatch(pid):
            continue
        title = re.sub(r"[（(][^()（）]{1,42}号[）)]$", "", _clean(p.get("title")))
        highlights = [_clean(v) for v in p.get("highlights") or [] if _clean(v)]
        if not highlights:
            continue
        fact = " ".join(highlights[:2])
        if re.search("核电.*证书", title) and len(highlights) > 2:
            fact = highlights[0] + " " + highlights[2]
        issued = _day(p.get("issuedDate"))
        if issued > now:
            continue
        entry = _item("政策", _region(title, []), when, title, fact, _advice(title, [])[1],
                      p.get("issuer") or p.get("sourceName"), url, "#policy/"+pid, "policy:"+pid,
                      status="征求意见" if "征求意见" in title else "政策文件", basis=_clean(p.get("dateType")) or "公开日期")
        if "试点" in title:
            entry["attention"] = ("先核实五省区入选煤矿和试点工艺，区分设备检测指标与电厂实测煤质，避免全省套用。"
                                  if "煤炭" in title else "先核实试点地区、适用主体和起止时间，仅对覆盖范围内的项目开展试算。")
        elif "征求意见" in title:
            entry["attention"] = "跟踪最终发布条款和生效时间，现阶段只作情景分析。"
        entry["issuedDate"] = issued
        yield entry


def _views(data, start, now):
    for v in _rows(data.get("views")):
        src = v.get("source") or {}
        if not isinstance(src, dict):
            continue
        when, url, vid = _day(src.get("date")), _url(src.get("url")), _clean(v.get("id"))
        title = _clean(src.get("title"))
        if not url or not start <= when <= now or not ROUTE_ID.fullmatch(vid) or not FOCUS.search(title):
            continue
        if _day(vid[:10]) > now:
            continue
        by = _clean(v.get("speaker"))
        judgement = _clean(v.get("judgement"))
        if by and judgement:
            yield _item("观点", _region(title, v.get("topics") or []), when, title,
                        ("" if judgement.startswith(by) else by+"认为，")+judgement, _advice(title, [])[1],
                        src.get("publisher"), url, "#views/"+vid, "view:"+vid, status="机构观点")

def _projects(data, start, now):
    today = date.fromisoformat(now)
    current = _day(data.get("asOf")) <= now
    for p in _rows(data.get("projects")):
        pid, region = _clean(p.get("id")), REGIONS.get(p.get("region"))
        name = _clean(p.get("name"))
        if not region or not name or not ROUTE_ID.fullmatch(pid) or "线索" in name + _clean(p.get("scope")):
            continue
        route = "#hotspot/projects/"+pid
        visible = []
        for e in _rows(p.get("events")):
            pub, event = _day(e.get("published")), _period(e.get("date"))
            if not pub or pub > now or event > now or (e.get("date") and not event):
                continue
            if re.search("待核线索|县域存量线索", _clean(e.get("status"))):
                continue
            evidence = [s for s in _rows(e.get("sources")) if _url(s.get("url"))
                        and pub <= _day(s.get("published")) <= now]
            if not evidence:
                continue
            src = max(evidence, key=lambda s: _day(s["published"]))
            visible.append((pub, e, src))
        if not visible:
            continue
        # 台账在同一天内按事项进程排列。补充报道不会把旧事件排到后续实际进度之前。
        visible.sort(key=lambda t: t[0])
        for pub, e, src in visible:
            disclosure = _day(src["published"])
            status, summary = _clean(e.get("status")), _clean(e.get("summary"))
            if not status or not summary:
                continue
            source = _clean(src.get("title")).split(" · ")[0]
            event, planned = _period(e.get("date")), _period(e.get("planned"))
            if disclosure < start:
                continue
            extra = disclosure > pub
            title = name+" · "+("补充披露" if extra else status)
            if extra:
                summary = "补充报道涉及"+pub+"已披露的事项。"+summary
            attention = _clean(p.get("forecast")) if current else ""
            token = ("event:"+pid+":"+(_clean(e.get("id")) or pub+status))
            item = _item("项目", region, disclosure, title, summary,
                         attention or "按原文核实投运、停复产与实际用电变化，核对原预测是否已经计入。",
                         source, _url(src["url"]), route, token, event=event, planned=planned,
                         status="补充披露" if extra else status)
            item["firstPublished"] = pub
            yield item
        if not current:
            continue
        pub, latest, src = visible[-1]
        review = _day(p.get("reviewOn"))
        planned = _period(latest.get("planned"))
        if not review and latest.get("type") in ("计划", "建设", "延期", "检修"):
            review = _day(planned+"-01" if len(planned) == 7 else planned)
        if not review:
            continue
        offset = (date.fromisoformat(review)-today).days
        # 逾期超过一周仍在台账留存，不持续挤占首页。
        if not -7 <= offset <= 7 or review < pub:
            continue
        note = _clean(p.get("next"))
        status = "到期待核" if offset <= 0 else "建议复核"
        fact = f"{review}为建议复核日。{pub}已披露的进展为“{_clean(latest.get('status'))}”。实际进度需另行核实。"
        yield _item("复核", region, review, name+" · "+status, fact,
                    "请核对"+note.rstrip("。")+"。" if note else "请核实实际进展和原预测已含量。",
                    _clean(src.get("title")).split(" · ")[0], _url(src["url"]), route, "review:"+pid+":"+review,
                    status=status, published=_day(src["published"]), event=_period(latest.get("date")),
                    planned=planned, review=review, basis="建议复核日")


def _score(item, days):
    kind, region, title = item["kind"], item["region"], item["title"]
    if kind == "复核":
        return 78 - min(10, abs(days)) + (3 if days >= 0 else 0)
    score = 20 + max(0, 28 - 2*days) + max(0, 10 - days//3)
    if item.get("periodEnd") and region == "全国" and "负荷" in title:
        score += 8
    if kind == "观点":
        score -= 15
    if item["route"].startswith("#policy/"):
        score += 12
    if kind == "项目":
        score += 17 if item["status"] != "补充披露" else 9
    if region in REGIONS.values() or region == "南方区域":
        score += 19
    elif region == "全国":
        score += 8
    else:
        score -= 6
    if ".gov.cn/" in item["url"]:
        score += 8
    if re.search("负荷|用电量|核电.*证书|冰冻|停产|检修|退役|复产|停运|算力|供电能力|电力市场|现货", title):
        score += 9
    if re.search("应急响应|重大预警|电力保供", title):
        score += 5
    return min(99, max(1, score))


def _metric(item):
    # 对常见通报按对象、指标、统计区间与数值合并。跨省、跨期、数值变化均保留。
    if item["region"] != "全国":
        return ""
    text = (item["title"]+" "+item["fact"]).replace(",", "")
    for label, pattern, unit in (
        ("市场交易", r"(?:前|1[—至-])(\d+)月.*?市场交易.*?(\d{4,})亿(?:千瓦时|度)", "亿千瓦时"),
        ("海上风电", r"海上风电累计.{1,8}?(\d{3,})万千瓦", "万千瓦"),
        ("全国负荷", r"全国(?:最大)?(?:电力|用电)?负荷.{0,12}?(\d+(?:\.\d+)?)亿千瓦", "亿千瓦"),
    ):
        m = re.search(pattern, text)
        if m:
            return (label, item["published"][:7 if label == "全国负荷" else 4], *m.groups(), unit)
    return ""


def _unique(candidates):
    # 同一公告优先政策原文或项目详情。不同项目可共用一份文件，复核日也单独保留。
    links, titles, signals, metrics = set(), set(), set(), set()
    def order(x):
        level = 0 if x["kind"] == "项目" or x["route"].startswith("#policy/") else 2 if x["kind"] == "观点" else 1
        return level, -x["priority"], x["id"]
    for item in sorted(candidates, key=order):
        link = _canonical(item["url"])
        title = re.sub(r"[\W_]", "", item["title"]).lower()
        project = item["kind"] in {"复核", "项目"}
        metric = _metric(item)
        if item["id"] in signals or (not project and (link in links or title in titles or metric in metrics)):
            continue
        signals.add(item["id"])
        if item["kind"] != "复核":
            if metric:
                metrics.add(metric)
            titles.add(title)
            links.add(link)
        yield item


def build_pool(root: Path, as_of: str) -> dict:
    """按北京时间自然日筛选含当日的7日、30日窗口，复核另列。"""
    if not _day(as_of) or _day(as_of) != as_of:
        raise ValueError("资料截止日需为有效的 YYYY-MM-DD 日期")
    today = date.fromisoformat(as_of)
    start = (today-timedelta(days=29)).isoformat()
    candidates = []
    for name, extract in (("digest", _digest), ("policies", _policies),
                          ("tracking/projects", _projects), ("views", _views)):
        for t in extract(_read(Path(root), name), start, as_of):
            if not all(t[k] and not REJECT.search(t[k]) for k in ("title", "source", "fact", "attention")):
                continue
            if len(t["source"]) > 100 or len(t["title"]) > 100:
                continue
            days = (today-date.fromisoformat(t["date"])).days
            t.update(daysAgo=days, window="review" if t["kind"] == "复核" else "7d" if days < 7 else "30d",
                     priority=_score(t, days))
            candidates.append(t)
    unique = sorted(_unique(candidates), key=lambda t: (-t["priority"], abs(t["daysAgo"]), t["id"]))
    counts = {"7d": 0, "30d": 0, "review": 0}
    for t in unique:
        counts[t["window"]] += 1
    # 预留一条近期公告或补充披露，避免全国新闻淹没五省区项目。复核提示只优先一项。
    first_project = first_review = False
    for t in unique:
        if t["kind"] == "项目" and not first_project:
            t["priority"] = max(77, t["priority"])
            first_project = True
        elif t["kind"] == "复核":
            if first_review:
                t["priority"] = min(26, t["priority"])
            first_review = True
    unique.sort(key=lambda t: (-t["priority"], abs(t["daysAgo"]), t["id"]))
    reviews = [t for t in unique if t["kind"] == "复核"]
    # 新闻激增时也留一份正式政策、一项产业进展；不以重复报道凑足条目。
    keep = {t["id"] for t in reviews}
    for kind in ("项目", "政策"):
        for t in unique:
            if t["kind"] == kind and (kind != "政策" or t["route"].startswith("#policy/")):
                keep.add(t["id"])
                break
    for t in unique:
        if len(keep) >= 45:
            break
        keep.add(t["id"])
    items = [t for t in unique if t["id"] in keep][:45]
    return {"asOf": as_of, "items": items, "stats": {
        "latest7": counts["7d"], "latest30": counts["7d"]+counts["30d"],
        "reviews": counts["review"], "selected": len(items),
    }}
