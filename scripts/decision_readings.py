"""Dated readings of four archived issues and their regional annex, not replacement publications.

The prepared interpretation is valid only for the pinned source vintage. Neither a
later release nor a revised old observation may inherit the same judgement silently.
No writes, approval records, release decisions, model or network access here.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import zipfile
from datetime import date
from pathlib import Path

if __package__:
    from . import generate_monthly_econ_brief as monthly, short_term_evidence as st, south_monthly
else:
    import generate_monthly_econ_brief as monthly
    import short_term_evidence as st
    import south_monthly

ROOT = Path(__file__).resolve().parents[1]
DATE = '2026-12-14'
CN, CSG, GD, MO, SOUTH = ('ST-CN-01', 'ST-CSG-02', 'ST-GD-03', 'BRIEF-ECON-2026-10', 'SOUTH-2026-10')
IDS = (CN, CSG, GD, MO, SOUTH)
PIDS = ('2026-09','2026-10','2026-01_10')
CATEGORIES = ('primary', 'secondary', 'tertiary', 'residential')
NAMES = ('第一产业', '第二产业', '第三产业', '城乡居民')
QUOTE_MONTHS = ('2025-11','2026-10','2026-11')
QUOTES = {
    'S5122457': ('batch-2-03.zip','中国:广东:广州:到货价:液化天然气',(20,18,21)),
    'S5134474': ('batch-1-02.zip','中国:广州港:到岸价:进口动力煤(Q5500)',(4,4,4)),
}
# SHA-256 of the five base texts, and of the evidence actually used (not entire rolling files).
VINTAGE = 'aa440eab5227cb6c3c92cfbb01cf86e821031010d8076fc683e790e7cb02a434'


def require(condition, reason):
    if not condition:
        raise ValueError('重点稿审校：' + reason)


def digest(obj):
    raw = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(raw.encode()).hexdigest()


# Hash the actual evidence handed to the reader as well as the selected observations.
# Re-checking a sealed preview must never consult the live research directory.
FILES = ('data/econ/power-economy-monitor.json', 'data/econ/south-monthly-sources.json',
         'assets/public-data/generation.json', 'data/energy-statistics.csv')
POINTS = {code: spec[0] for code,spec in QUOTES.items()}
POINTS.update(S5108119='batch-3-02.zip', M6310014='batch-3-02.zip')


def input_hashes():
    result = {name:hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in FILES}
    for code, archive in POINTS.items():
        with zipfile.ZipFile(ROOT/'data/lab-series'/archive) as f:
            result[f'assets/lab-series/points/{code}.csv'] = hashlib.sha256(f.read(code+'.csv')).hexdigest()
    return result


def verify_files(hashes, file_digest):
    required = set(FILES) | {f'assets/lab-series/points/{code}.csv' for code in POINTS}
    require(isinstance(hashes,dict) and set(hashes)==required,'审校资料清单不全')
    for name, value in hashes.items():
        require(value == file_digest(name), '审校资料与快照不符：'+name)


def display_key(obj):
    """Synchronous browser cache mismatch hint only. Trust comes from the external build receipt."""
    def numbers(v):
        if isinstance(v, dict):
            return {k: numbers(x) for k, x in v.items()}
        if isinstance(v, (list, tuple)):
            return [numbers(x) for x in v]
        return int(v) if isinstance(v, float) and v.is_integer() else v
    h = 2166136261
    for c in json.dumps(numbers(obj), ensure_ascii=False, separators=(',', ':'), allow_nan=False):
        h = ((h ^ ord(c)) * 16777619) & 0xffffffff
    return h


def originals(short, briefs, south):
    by_id = {uid: st.one(short['reports'], id=uid) for uid in (CN, CSG, GD)}
    by_id[MO] = st.one(briefs['briefs'], briefId=MO)
    by_id[SOUTH] = south
    return by_id


def inputs():
    monitor = st.read_json('data/econ/power-economy-monitor.json')
    study = south_monthly.compile_study(monitor)
    source = originals(st.read_json('data/short-term/short-term-reports.json'),
                       st.read_json('data/briefs/monthly-power-econ-briefs.json'), study)
    quotes = {}
    for code, (package, _, _) in QUOTES.items():
        with zipfile.ZipFile(ROOT/'data/lab-series'/package) as f:
            rows = csv.DictReader(io.StringIO(f.read(code+'.csv').decode('utf-8-sig')))
            quotes[code] = [row for row in rows if row['统计日期'][:7] in QUOTE_MONTHS]
    return dict(monitor=monitor, generation=st.read_json('assets/public-data/generation.json'),
                originals=source, quotes=quotes)


def quote_stats(code, rows):
    _, name, counts = QUOTES[code]
    groups = {m:{} for m in QUOTE_MONTHS}
    for r in rows:
        day = r['统计日期']
        require(date.fromisoformat(day).isoformat() == day and day[:7] in groups, code+' 报价日期异常')
        series = groups[day[:7]]
        require(day not in series and (r['指标代码'],r['指标名称'],r['单位']) == (code,name,'元/吨'),
                code+' 重复或异品种、单位不符')
        x = float(r['数值'])
        require(math.isfinite(x) and x > 0, code+' 报价无效')
        series[day] = x
    require(tuple(map(len,groups.values())) == counts, code+' 报价期次改变')
    prior, last, now = [math.fsum(q.values())/len(q) for q in groups.values()]
    return dict(prior=prior, last=last, now=now, yoy=100*(now/prior-1), mom=100*(now/last-1), counts=counts)


def previous(cell):
    return cell['yiKWh'] / (1 + cell['yoyPct']/100)


def excluding_tech(row):
    sector, tech = row['secondary'], row['sec_high_tech_eq']
    base = previous(sector) - previous(tech)
    require(base>0 and sector['yiKWh']>=tech['yiKWh'], '剔除子行业后缺少可比基数')
    return 100*((sector['yiKWh']-tech['yiKWh'])/base-1)


def pulls(row, cells):
    base = row['totalYiKWh'] / (1 + row['totalYoYPct']/100)
    return [previous(c)/base*c['yoyPct'] for c in cells]


def evidence(data):
    monitor, original = data['monitor'], data['originals']
    periods = [st.one(monitor['monthlyMainTable']['periods'], periodId=k) for k in PIDS]
    for p in periods:
        monthly.check_sector_pulls(p)
        require(p['publishDate'] <= DATE, '数据晚于审校日')
    services = [monthly._services(monitor,p['periodId']) for p in periods[1:]]
    for p,cells in zip(periods[1:],services):
        for c in cells:
            require(c.get('sourceUrl') == p['sourceUrl'] and monthly._number(c.get('yiKWh')) and
                    monthly._number(c.get('yoyPct')) and c['yoyPct'] > -100, '服务业来源、时间或数值不符')
    g = st.provincial_generation(data['generation'])
    gen = {k:g[k] for k in south_monthly.PROVINCES}
    stats = {k:quote_stats(k,data['quotes'][k]) for k in QUOTES}
    # Pin individual quotes as well as their means: offsetting revisions also require review.
    lock = digest([original, periods, services, gen, {k:sorted(rows,key=lambda x:x['统计日期'])
                  for k,rows in data['quotes'].items()}])
    return lock, periods, services, gen, stats


def verify_links(notes, source):
    """Package-level consistency independent of the current working tree's input vintage."""
    require(isinstance(notes,dict) and set(notes)==set(IDS)==set(source), '审校稿缺失或重复')
    for uid, note in notes.items():
        require(isinstance(note,dict) and note.get('id') == uid and note.get('date')==DATE and
                note.get('reviewStatus')=='pending_manual_review' and note.get('base')==digest(source[uid]),
                uid+' 原档、日期或审定状态不符')
        payload = {k:v for k,v in note.items() if k!='stamp'}
        require(note.get('stamp')==display_key([source[uid],payload]), uid+' 附表或正文与原档脱节')


def compose(data=None):
    if data is None:
        data = inputs()
    lock, periods, services, gen, prices = evidence(data)
    require(lock == VINTAGE, '所引原稿、点位或来源版本已变化，须重新审校，不沿用原判断')
    source = data['originals']
    study = source[SOUTH]
    region = study['region']
    pre, mon, cum = periods
    by_sector = [{x['id']:x for x in p['sectors']} for p in periods]
    sep, octo, ytd = [pulls(p, [r[k] for k in CATEGORIES]) for p,r in zip(periods, by_sector)]
    chg = [o-s for o,s in zip(octo,sep)]
    lift = mon['totalYoYPct'] - pre['totalYoYPct']
    other = lift - sum(chg)
    shares = [100*previous(r['residential'])/previous(r['total']) for r in by_sector[:2]]
    notes = {}
    def add(uid,title,lead,limit,sections,action,caption,rows,method,sources):
        n = dict(id=uid,date=DATE,reviewStatus='pending_manual_review',base=digest(source[uid]),
                 title=title,lead=lead,limit=limit,sections=sections,action=action,caption=caption,
                 rows=rows,method=method,sources=sources)
        notes[uid] = n
    nea = ['国家能源局 · 10月',mon['sourceUrl']]
    prior = ['国家能源局 · 9月',pre['sourceUrl']]
    csg = ['南方电网报 · 12月4日',study['sources']['csg']['url']]
    monitor = ['用电监测底表','./data/econ/power-economy-monitor.json']
    add(CN,'全国用电同比增速回升，第三产业拉动增强最为明显',
        f'10月全社会用电量同比增长{mon["totalYoYPct"]}%，增速较9月提高{lift:.1f}个百分点。第三产业拉动较9月增加约{chg[2]:.2f}个百分点，居民用电仍下拉约{-octo[3]:.2f}个百分点。',
        '比较两个月各自的同比增速，不是电量环比。不能据此下调寒潮晚峰负荷预期。',
        [['第二、第三产业当月拉动相近，增势有所不同',
          f'第二产业用电规模较大，10月同比增长1.8%，与增长6.3%的第三产业各拉动全社会用电增长约{octo[1]:.2f}个百分点。与9月相比，第二产业拉动增加约{chg[1]:.2f}个百分点，增幅小于第三产业。两个月的变化尚不足以判断产业趋势反转。'],
         ['居民用电仍是主要减项，不能据此下调冬季高峰预期',
          f'居民用电同比降幅扩大，对全社会用电增速的下拉幅度却基本持平。9月和10月居民用电同比分别下降6.0%和6.4%，上年同期居民用电占比分别约为{shares[0]:.2f}%和{shares[1]:.2f}%。10月所占比重较低，抵消了降幅扩大的影响。进入采暖期后，低温持续时间和电采暖负荷同时率对晚峰的影响更为直接。']],
        '寒潮前先比较同类工作日晚峰负荷和气温。若低温持续且晚峰风电出力偏低，再按同一时段核对可用电源、跨区支援和已落实的需求响应，避免重复计入。',
        '各类用电对全国同比增速的拉动（估算，百分点）',
        [['类别','9月','10月','拉动变化']]+[[k,f'{s:.2f}',f'{o:.2f}',f'{d:+.2f}']for k,s,o,d in zip(NAMES,sep,octo,chg)],
        f'按上年同月用电比重乘分项同比，先求差再取整。两月分项变化合计与公布增速变化相差约{other:.2f}个百分点，原数有取整，不作分摊。', [prior,nea,monitor])

    total = sum(r['totalDelta'] for r in gen.values())
    rest = total-gen['广东']['totalDelta']
    hydro3 = -sum(gen[k]['hydroDelta'] for k in ('广西','云南','贵州'))
    delta3 = sum(gen[k]['totalDelta'] for k in ('广西','云南','贵州'))
    gd = st.one(study['rows'], province='广东')
    add(CSG,'南方五省区规上发电增量集中在广东',
        f'10月五省区规上工业发电量同比增加{total:.2f}亿千瓦时，其中广东增加{gen["广东"]["totalDelta"]:.2f}亿千瓦时，其余四省区合计减少{-rest:.2f}亿千瓦时。',
        '不能据此上调西电支援预期。滇黔缺单月用电直接记录，广西为初步数据，不报五省区当月用电增速。',
        [['桂滇黔其他电源增发抵消了大部分水电减量',
          f'广西、云南、贵州水电合计较上年同月减少{hydro3:.2f}亿千瓦时，按规上发电总量扣除水电测算，其他电源合计增发{hydro3+delta3:.2f}亿千瓦时，三地规上发电量合计减少{-delta3:.2f}亿千瓦时。这反映的是当月发电结构的变化，不能据此判断晚峰时段还可增加多少支援。'],
         ['经营区累计用电较快增长，不表明当月受电需求同步增加',
          f'前十个月南方电网经营区用电增长{region["yoy"]:.1f}%，广东对经营区用电增量的贡献率为{gd["ytd"]["contribution"]:.1f}%。云南、贵州缺少当月用电直接记录，经营区累计用电与行政区当月规上发电的范围和统计期均不同，判断受电需求还需同口径负荷及实际交换资料。']],
        '若云贵低温与广东晚峰重叠，先核实送端满足本地负荷和既有合同后的可增送电力及持续时间，再与受端已计入的受电计划核对。常规受电与临时支援分列。',
        '10月规上工业发电量较上年同月增减（亿千瓦时）',
        [['省区','全部电源','其中水电']]+[[k,f'{r["totalDelta"]:+.2f}',f'{r["hydroDelta"]:+.2f}']for k,r in gen.items()]+[['合计',f'{total:+.2f}',f'{sum(r["hydroDelta"] for r in gen.values()):+.2f}']],
        '按分省原表同月电量相减后汇总。水电为其中项，不与全部电源相加。未据降水量推算可调水量。',
        [['分省发电原表',st.GEN_SOURCE],csg,['省区资料','./data/econ/south-monthly-sources.json']])

    gas,coal = (prices[k] for k in QUOTES)
    add(GD,'广州气价涨幅高于煤价，广东气电顶峰需核实小时供气量',
        f'11月广州液化天然气到货报价均值环比上涨{gas["mom"]:.2f}%，广州港进口动力煤到岸报价均值上涨{coal["mom"]:.2f}%。应分开评估燃料采购支出和高峰小时可供气量。',
        '报价不是电厂到厂合同价。11月报价不能解释10月发电变化，发用电差额也不是净受电量。',
        [['气价同比和环比涨幅均高于煤价',
          f'与上年11月相比，两类报价均值分别上涨{gas["yoy"]:.2f}%和{coal["yoy"]:.2f}%。长期合同与临时采购占比不同，电厂实际成本变化也会不同。比较单位发电成本，应分别核对合同结算价、运输费用和单位电量燃耗，而非直接比较每吨价格。'],
         ['受电安排与气电保障应按同一晚峰核实',
          f'广东10月全社会用电量较上年同月增加{gd["monthly"]["increment"]:.2f}亿千瓦时，规上工业发电量增加{gen["广东"]["totalDelta"]:.2f}亿千瓦时。两项统计范围不同，不能据此调减受电需求。气电能否在晚峰持续顶峰，既取决于全天供气总量，也取决于高峰小时供气流量。']],
        '先按拟保障出力和单位发电耗气量核算每小时需气量，再核连续供气时长。若小时流量不足，应将未落实气源的出力单列，并核实同一时段可增受电力。',
        '广州两类燃料报价均值（元/吨）',
        [['品种','上年11月','本年10月','本年11月']]+[[name]+[f'{p[k]:,.2f}'for k in ('prior','last','now')] for name,p in [('液化天然气',gas),('进口动力煤',coal)]],
        '三期液化天然气报价分别为20、18、21次，煤炭报价各4次，按各期报价等权平均，先算涨幅再取整。煤价为广州港进口动力煤（Q5500）到岸价。',
        [['广州气价','./assets/lab-series/points/S5122457.csv'],['广州港煤价','./assets/lab-series/points/S5134474.csv'],['广东用电',study['sources']['gd']['url']],['分省发电',st.GEN_SOURCE]])

    tech = [pulls(p,[r['sec_high_tech_eq']])[0] for p,r in zip(periods[1:],by_sector[1:])]
    sub = [pulls(p,cells) for p,cells in zip(periods[1:],services)]
    fractions = [100*t/r[1] for t,r in zip(tech,(octo,ytd))]
    industry, equipment = by_sector[1]['secondary'], by_sector[1]['sec_high_tech_eq']
    deltas = [x['yiKWh']-previous(x) for x in (industry,equipment)]
    rest_mon, rest_ytd = map(excluding_tech,by_sector[1:])
    add(MO,'高技术及装备制造业贡献了10月第二产业用电增量的约三分之二',
        f'按公布电量和同比估算，该行业占第二产业用电增量的比重，10月约为{fractions[0]:.1f}%，前十个月约为{fractions[1]:.1f}%。当月用电增长较集中，不能据此判断制造业普遍回升。',
        '增量占比不是用电量占比。子行业已计入相应产业，不重复加总；用电不能直接折算工业增加值。',
        [['剔除高技术及装备制造业后，第二产业当月用电增速不足1%',
          f'高技术及装备制造业10月用电增长6.5%，低于前十个月的8.5%。其增量占比反而较高，主要是第二产业其他行业用电增长较慢。按公布值倒算，10月第二产业用电同比增加约{deltas[0]:.2f}亿千瓦时，其中高技术及装备制造业增加约{deltas[1]:.2f}亿千瓦时。将该行业从本期和上年同期同时扣除，其余行业10月用电合计增长约{rest_mon:.2f}%，低于前十个月的{rest_ytd:.2f}%。'],
         ['充换电和互联网数据服务是第三产业用电增长的重要来源',
          f'充换电服务业和互联网数据服务用电增长较快。10月两者用电量分别为186亿和99亿千瓦时，同比分别增长59.4%和34.7%，合计拉动全社会用电增长约{sum(sub[0]):.2f}个百分点，接近第三产业的{octo[2]:.2f}个百分点。充换电服务业用电不代表全部车辆充电量，互联网数据服务用电也不等同于全部算力设施用电。']],
        '下一期将高技术及装备制造业与二产其他行业的用电增量分列，再对照同口径产量。若增量仍集中于少数行业，应分行业修订需求假设，避免同步上调传统行业预期。',
        '对全国用电同比增速的拉动（估算，百分点）',
        [['产业及其中项','10月','1—10月']]+[[name,f'{a:.2f}',f'{b:.2f}']for name,a,b in [('第二产业',octo[1],ytd[1]),('其中：高技术及装备制造',*tech),('第三产业',octo[2],ytd[2]),('其中：充换电服务',sub[0][0],sub[1][0]),('其中：互联网数据服务',sub[0][1],sub[1][1])]],
        '上年同期电量按本期电量和同比增速倒算。增量占比用子行业增量除以所属产业增量，不用表内取整后的拉动值相除。', [nea,monitor])

    regional = [x['share']*(1+region['yoy']/100)*x['yoy']/(100+x['yoy']) for x in region['sectors']]
    gap = [r-n for r,n in zip(regional,ytd)]
    # Use national growth as the reference: (wr−wn)gn + wr(gr−gn) = wrgr−wngn.
    sec = region['sectors'][1]
    wr = sec['share']*(1+region['yoy']/100)/(100+sec['yoy'])
    wn = previous(by_sector[2]['secondary']) / previous(by_sector[2]['total'])
    expansion = wr*(sec['yoy']-by_sector[2]['secondary']['yoyPct'])
    structure = (wr-wn)*by_sector[2]['secondary']['yoyPct']
    require(abs(expansion+structure-gap[1]) < 1e-8,'第二产业拉动差未能还原')
    add(SOUTH,'南方电网经营区用电增速高于全国，第二产业拉动差最大',
        f'前十个月经营区用电增速高于全国{study["gap"]:.1f}个百分点。第二产业拉动差约{gap[1]:.2f}个百分点，城乡居民约{gap[3]:.2f}个百分点，后者高于第三产业的{gap[2]:.2f}个百分点。',
        '比较的是各自累计增速的构成，不是五省区单月增速，也不是对气温或产业政策的因果估计。',
        [['第二产业拉动较大，主要是用电增长较快，并非用电占比更高',
          f'经营区第二产业用电增长6.5%，快于全国的3.9%；按上年同期用电量估算，其占比约为{wr*100:.2f}%，低于全国的{wn*100:.2f}%。按经营区上年同期占比计算，两者增速不同使经营区拉动高出约{expansion:.2f}个百分点；按全国增速计算，占比较低使拉动减少约{-structure:.2f}个百分点。两项相抵，净差约{gap[1]:.2f}个百分点。'],
         ['产业增速排序与地区拉动差排序并不一致',
          '第三产业在经营区内用电增长最快。但经营区居民用电增长4.3%，全国下降0.8%，增长方向相反。比较两地增速差时，若只关注服务业，就会低估居民用电的影响。']],
        '分地区核对居民用电时，应同时比较上年同期基数、气温和用电户数。判断工业需求持续性，再按行业核对用电规模及产量，不能把全部增速差归因于产业结构。',
        '1—10月累计用电增速的拉动差（估算，百分点）',
        [['类别','经营区','全国','两者之差']]+[[k,f'{r:.2f}',f'{n:.2f}',f'{d:+.2f}'] for k,r,n,d in zip(NAMES,regional,ytd,gap)],
        f'分别以上年同期比重乘各自分项同比，先求差再取整。公布增速差与分项差之和相差约{study["gap"]-sum(gap):.2f}个百分点，不作分摊。',[csg,nea,monitor])
    # Supply chart numbers before rounding; never parse a formatted percentage back into a value.
    plots = {
        CN: ['10月较9月分项拉动变化（百分点）','pp',list(zip(NAMES,chg))],
        CSG: ['10月规上发电量同比增减（亿千瓦时）','signed',[[k,r['totalDelta']] for k,r in gen.items()]],
        GD: ['11月报价均值环比涨幅','%',[['液化天然气',gas['mom']],['进口动力煤',coal['mom']]]],
        MO: ['高技术及装备制造业占二产用电增量的比重（估算）','%',list(zip(['10月','1—10月'],fractions))],
        SOUTH: ['经营区与全国累计拉动差（百分点）','pp',list(zip(NAMES,gap))],
    }
    takeaway = {
        CN: '迎峰度冬先核低温晚峰负荷，再核同时段可用电力。',
        CSG: '送受端高峰重叠时，既定受电计划与可增送电力分列。',
        GD: '按高峰小时需气量和连续供气时长核实可用出力。',
        MO: f'剔除该行业后，其余二产用电当月仅增长约{rest_mon:.2f}%，不宜普遍上调需求预期。',
        SOUTH: '第二产业用电增速较快而占比较低，不能把增速差归因于产业占比优势。',
    }
    for uid,n in notes.items():
        n['takeaway'] = takeaway[uid]
        label, unit, series = plots[uid]
        n['plot'] = [label,unit,[[name,round(v,1 if uid==MO else 2)]for name,v in series]]
        n['stamp'] = display_key([source[uid],n])
    verify_links(notes,source)
    return notes
