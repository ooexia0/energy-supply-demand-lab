#!/usr/bin/env python3
"""Reproduce the fixed short-term issue with dated, unapproved corrections.

This is not a rolling forecast. Rebuild only this JSON; --output permits an
isolated comparison before replacing the local copy. The historical catalogue
and citations are independent of the generated JSON.
"""
from __future__ import annotations

import argparse
import json
from copy import deepcopy
from pathlib import Path

if __package__:
    from .short_term_evidence import CORRECTION_DATE, CUM, MONTH, ORIGINAL_DATE, ROOT, load_anchors, require
else:
    from short_term_evidence import CORRECTION_DATE, CUM, MONTH, ORIGINAL_DATE, ROOT, load_anchors, require

OUT_PATH = ROOT / 'data/short-term/short-term-reports.json'
KWH = '亿千瓦时'
DEMAND = '全社会用电量'
GEN = '规上工业发电量'

# Original titles, dates, routes, graph IDs and citations. Do not infer a new sign-off from them.
CATALOG = {
    'ST-CN-01': {
        'id': 'ST-CN-01',
        'order': 1,
        'track': 'domestic',
        'groupTag': '全国与区域总览',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年迎峰度冬保供期',
        'updatedDate': '2026-12-10',
        'title': '全国总体短期电力供需形势与迎峰度冬保供跟踪专报',
        'kgEntities': ['REG-CN-ALL', 'FUEL-COAL-THERMAL', 'FUEL-GAS-LNG', 'MECH-SPOT-INTERPROV'],
        'linkedRoutes': [
            {'label': '“电力看经济”月度监测底表', 'href': '#econ'},
            {'label': '表1 各省降温采暖负荷占比与弹性', 'href': '#knowledge/tables'},
            {'label': '短期12个月滚动预测与极值校核', 'href': '#tools/forecast'},
        ],
        'sources': [
            {'title': '国家能源局《2026年1-10月份全社会用电量同比增长3.7%》', 'url': 'https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html'},
            {'title': '国家统计局《2026年10月份规模以上工业生产主要数据》', 'url': 'https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965842.html'},
            {'title': '国家发改委、国家能源局《虚拟电厂参与电力市场交易工作指引》', 'url': 'https://www.ndrc.gov.cn/xxgk/zcfb/tz/202612/t20261201_1409184.html'},
        ],
    },
    'ST-CSG-02': {
        'id': 'ST-CSG-02',
        'order': 2,
        'track': 'domestic',
        'groupTag': '全国与区域总览',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年枯水期迎峰度冬',
        'updatedDate': '2026-12-10',
        'title': '南方区域（五省区）总体短期电力供需与西电东送迎峰保供专报',
        'kgEntities': ['REG-CSG', 'MECH-SPOT-CSG', 'BASIN-LANCANG', 'BASIN-HONGSHUI'],
        'linkedRoutes': [
            {'label': '南方区域电力市场机制详解卡', 'href': '#knowledge/mechanisms'},
            {'label': '表8 春节各省负荷回落与复工规律', 'href': '#knowledge/tables-TABLE-08'},
            {'label': '四大水电流域降水与煤气监测', 'href': '#supply/coal-lng'},
        ],
        'sources': [
            {'title': '国家能源局《2026年1-10月份全社会用电量同比增长3.7%》', 'url': 'https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html'},
            {'title': '国家能源局《关于加快推动流域水风光一体化发展的指导意见》', 'url': 'https://www.nea.gov.cn/20261118/86aabd24d92d4eeb93dafb535f819650/c.html'},
        ],
    },
    'ST-GD-03': {
        'id': 'ST-GD-03',
        'order': 3,
        'track': 'domestic',
        'groupTag': '南方五省区分省专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年迎峰度冬及年度交易衔接期',
        'updatedDate': '2026-12-10',
        'title': '广东短期电力供需形势与气煤成本传导保供跟踪专报',
        'kgEntities': ['REG-CN-GD', 'FUEL-GAS-LNG', 'FUEL-COAL-THERMAL', 'MECH-SPOT-CSG'],
        'linkedRoutes': [
            {'label': '广东月度火电与迎峰容量校核器', 'href': '#tools/security'},
            {'label': '气煤燃料成本价差实时测算', 'href': '#tools/fuel'},
            {'label': '表2 煤气价格向发电成本与现货传导', 'href': '#knowledge/tables-TABLE-02'},
        ],
        'sources': [
            {'title': '国家统计局《分省月度发电量与工业运行统计》', 'url': 'https://data.stats.gov.cn/'},
            {'title': '中国电力报《售电公司管理办法解读：从准入规范到履约可靠》', 'url': 'https://www.cpnn.com.cn/news/nytt/202612/t20261209_1932092.html'},
        ],
    },
    'ST-GX-04': {
        'id': 'ST-GX-04',
        'order': 4,
        'track': 'domestic',
        'groupTag': '南方五省区分省专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年红水河枯水迎峰度冬期',
        'updatedDate': '2026-12-10',
        'title': '广西短期电力供需形势与红水河枯水期多能保供跟踪专报',
        'kgEntities': ['REG-CN-GX', 'BASIN-HONGSHUI', 'IND-NONFERROUS'],
        'linkedRoutes': [
            {'label': '“电力看经济”自备电厂大省口径提示', 'href': '#econ'},
            {'label': '广西有色冶炼用电 Wind 历史序列', 'href': '#series'},
        ],
        'sources': [
            {'title': '国家能源局上半年分省用电形势通报（广西增长10.9%）', 'url': 'https://www.nea.gov.cn/20260730/dfc95991857e48379d1c2493dedf5b0a/c.html'},
            {'title': '国家统计局分省发电与工业统计数据库', 'url': 'https://data.stats.gov.cn/'},
        ],
    },
    'ST-YN-05': {
        'id': 'ST-YN-05',
        'order': 5,
        'track': 'domestic',
        'groupTag': '南方五省区分省专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年平枯转换与梯级蓄能控泄期',
        'updatedDate': '2026-12-10',
        'title': '云南短期电力供需形势与澜沧江金沙江枯水蓄能保供专报',
        'kgEntities': ['REG-CN-YN', 'BASIN-LANCANG', 'BASIN-JINSHA', 'IND-NONFERROUS'],
        'linkedRoutes': [
            {'label': '云南“十四五/十五五”规划台账核查', 'href': '#policy/cn-plans'},
            {'label': '澜沧江·金沙江流域36年极值与降水监测', 'href': '#tools/forecast'},
        ],
        'sources': [
            {'title': '《云南省2025年国民经济和社会发展统计公报》', 'url': 'https://www.ynrd.gov.cn/html/2026/szyw2025_0401/4045337.html?show=2025new'},
            {'title': '国家能源局《关于加快推动流域水风光一体化发展的指导意见》', 'url': 'https://www.nea.gov.cn/20261118/86aabd24d92d4eeb93dafb535f819650/c.html'},
        ],
    },
    'ST-GZ-06': {
        'id': 'ST-GZ-06',
        'order': 6,
        'track': 'domestic',
        'groupTag': '南方五省区分省专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年迎峰度冬防冰保供期',
        'updatedDate': '2026-12-10',
        'title': '贵州短期电力供需形势与高寒防冰及煤电兜底保供专报',
        'kgEntities': ['REG-CN-GZ', 'BASIN-WUJIANG', 'TECH-AIDC'],
        'linkedRoutes': [
            {'label': '表1 贵州冬季采暖负荷占比与弹性', 'href': '#knowledge/tables'},
            {'label': '粤琼黔分行业月度用电拉动工具', 'href': '#tools/econ'},
        ],
        'sources': [
            {'title': '国家统计局分省工业与能源生产月报', 'url': 'https://data.stats.gov.cn/'},
            {'title': '国家能源局全国能源电力保供与市场建设动态', 'url': 'https://www.nea.gov.cn/'},
        ],
    },
    'ST-HN-07': {
        'id': 'ST-HN-07',
        'order': 7,
        'track': 'domestic',
        'groupTag': '南方五省区分省专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年冬春避寒旅游旺季与早夏衔接',
        'updatedDate': '2026-12-10',
        'title': '海南短期电力供需形势与自贸港封关冬春旺季保供专报',
        'kgEntities': ['REG-CN-HN', 'TECH-EV-CHARGING', 'TECH-NUCLEAR'],
        'linkedRoutes': [
            {'label': '短期12个月用电预测与海口气温补齐核查', 'href': '#tools/forecast'},
            {'label': '海南“十四五/十五五”规划对标台账', 'href': '#policy/cn-plans'},
        ],
        'sources': [
            {'title': '国家能源局上半年分省用电增速通报（海南增长12.5%）', 'url': 'https://www.nea.gov.cn/20260730/dfc95991857e48379d1c2493dedf5b0a/c.html'},
            {'title': '中华人民共和国2025年国民经济和社会发展统计公报（海南封关运作）', 'url': 'https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html'},
        ],
    },
    'ST-EC-08': {
        'id': 'ST-EC-08',
        'order': 8,
        'track': 'domestic',
        'groupTag': '受端 vs 送端独立对比专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年迎峰度冬晚峰顶峰保供期',
        'updatedDate': '2026-12-10',
        'title': '华东受端代表（沪苏浙皖闽）外来电落地与晚峰顶峰保供独立专报',
        'kgEntities': ['REG-CN-JS', 'REG-CN-ZJ', 'REG-CN-SH', 'REG-CN-AH', 'MECH-SPOT-INTERPROV'],
        'linkedRoutes': [
            {'label': '实测8760h晚峰3小时爬坡与尖峰特征', 'href': '#tools/load-balance'},
            {'label': '对比：华北/西北送端独立保供专报', 'href': '#short-term/ST-NW-09'},
            {'label': '分布式光伏大省表后电量口径提示', 'href': '#econ'},
        ],
        'sources': [
            {'title': '国家能源局《2026年1-10月份全社会用电量同比增长3.7%》', 'url': 'https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html'},
            {'title': '国家发改委《电网公平开放监管办法》', 'url': 'https://www.ndrc.gov.cn/xxgk/zcfb/fzggwl/202612/t20261204_1409265.html'},
        ],
    },
    'ST-NW-09': {
        'id': 'ST-NW-09',
        'order': 9,
        'track': 'domestic',
        'groupTag': '受端 vs 送端独立对比专报',
        'updateCadence': '月度及迎峰关键期周度刷新',
        'seasonPhase': '2026—2027年供暖季外送与新能源消纳协同',
        'updatedDate': '2026-12-10',
        'title': '华北/西北送端代表（蒙晋陕甘青宁新）跨区外送、供热调峰与新能源消纳独立专报',
        'kgEntities': ['REG-CN-NM', 'REG-CN-SX', 'REG-CN-XJ', 'REG-CN-GS', 'REG-CN-NX'],
        'linkedRoutes': [
            {'label': '对比：华东受端外来电与晚峰独立专报', 'href': '#short-term/ST-EC-08'},
            {'label': '北方热电联产“以热定电”与解耦机制卡', 'href': '#knowledge/mechanisms'},
            {'label': '国内19套五年规划送受端目标对标', 'href': '#policy/cn-plans'},
        ],
        'sources': [
            {'title': '国家能源局西北监管局《西北电网发受电与跨区外送运行通报》', 'url': 'https://xbj.nea.gov.cn/dtyw/hyxx/202601/t20260130_295189.html'},
            {'title': '国家发改委、国家能源局《“十五五”新型储能实施方案》', 'url': 'https://www.ndrc.gov.cn/xxgk/zcfb/tz/202611/t20261113_1408810.html'},
        ],
    },
    'ST-INTL-10': {
        'id': 'ST-INTL-10',
        'order': 10,
        'track': 'international_quarterly',
        'groupTag': '国际重点电网季度跟踪',
        'updateCadence': '季度定期更新（贴合欧美官方统计 1—2 个月发布滞后）',
        'seasonPhase': '2026年第四季度（北半球 2026/2027 冬季充裕度评估期）',
        'updatedDate': '2026-12-10',
        'title': '欧美重点电网季度供需与冬季充裕度跟踪专报（2026年四季度）',
        'kgEntities': ['REG-USA', 'REG-EU', 'FUEL-GAS-TTF', 'TECH-AIDC'],
        'linkedRoutes': [
            {'label': '中美日欧算力用电预测与机构对标工作台', 'href': '#tools/aidc-forecast'},
            {'label': '18个国际电网2025—2026逐时负荷曲线', 'href': '#load'},
            {'label': '国外42份能源电力战略规划库', 'href': '#policy/intl-plans'},
        ],
        'sources': [
            {'title': 'U.S. EIA Short-Term Energy Outlook (STEO, Dec 2026)', 'url': 'https://www.eia.gov/outlooks/steo/'},
            {'title': 'ENTSO-E Winter Outlook & Transparency Platform', 'url': 'https://www.entsoe.eu/outlooks/seasonal/'},
            {'title': 'Ember Global Electricity Monthly Data', 'url': 'https://ember-energy.org/data/electricity-data-explorer/'},
        ],
    },
    'ST-INTL-11': {
        'id': 'ST-INTL-11',
        'order': 11,
        'track': 'international_quarterly',
        'groupTag': '国际重点电网季度跟踪',
        'updateCadence': '季度定期更新（贴合亚太各国官方公报 1—2 个月滞后）',
        'seasonPhase': '2026年第四季度（东亚迎峰度冬与南亚东南亚旱季衔接期）',
        'updatedDate': '2026-12-10',
        'title': '日印及东南亚重点电网季度供需跟踪专报（2026年四季度）',
        'kgEntities': ['REG-JPN', 'REG-IND', 'REG-ASEAN', 'FUEL-GAS-LNG'],
        'linkedRoutes': [
            {'label': '中美日欧算力用电预测（含日本OCCTO对标）', 'href': '#tools/aidc-forecast'},
            {'label': '新加坡·柔佛数据中心与曼谷空调实测曲线', 'href': '#load/hvac'},
            {'label': '日韩印与东南亚能源电力战略规划库', 'href': '#policy/intl-plans'},
        ],
        'sources': [
            {'title': '日本广域电力运营推进机关（OCCTO）电力需给检证报告', 'url': 'https://www.occto.or.jp/jukyu/'},
            {'title': '印度中央电力局（CEA）Monthly Executive Summary', 'url': 'https://cea.nic.in/monthly-executive-summary/'},
            {'title': 'Ember Global Electricity Monthly Data', 'url': 'https://ember-energy.org/data/electricity-data-explorer/'},
        ],
    },
}


def pct(val):
    return ('同比增长' if val > 0 else '同比下降') + f'{abs(val):g}%' if val else '同比持平'


def metric(scope, period, label, amount, unit, sub, refs, *, kind='direct', decimals=2, yoy=None):
    if kind == 'missing':
        require(amount is None and yoy is None, scope+' 缺项不能填数')
        value = '待补'
    else:
        value = f'{amount:,.{decimals}f}' + ('' if unit == '%' else ' ') + unit
    data = dict(label=label, value=value, sub=sub, scope=scope, periodId=period, amount=amount,
                unit=unit, kind=kind, sourceIds=refs.split())
    if yoy is not None:
        data['yoyPct'] = yoy
    return data


def use_metric(row):
    p, m = row['province'], row['monthly']
    if m is None:
        return metric(p, MONTH, '10月'+p+DEMAND, None, KWH, '无单月直接记录；不作零值', 'annex monitor', kind='missing')
    sub = pct(m['yoy']) + (' · 初步数据' if m['kind'] == 'preliminary' else ' · 按月值计算')
    return metric(p, MONTH, '10月'+p+DEMAND, m['value'], KWH, sub, m['source'], kind=m['kind'], yoy=m['yoy'])


def gen_metric(a, scope, key='total'):
    row = a['gen'][scope]
    label = {'total':GEN, 'hydro':'规上水电发电量', 'windSolar':'规上风光发电量', 'coalpower':'规上煤电发电量'}[key]
    delta = row[key+'Delta']
    result = metric(scope, MONTH, '10月'+scope+label, row[key], KWH,
                    f'较上年同月{delta:+,.2f}亿千瓦时 · 按表计算', 'gen',
                    kind='derived' if key == 'windSolar' or scope.endswith(('省区','省市')) else 'direct')
    result['priorAmount'] = row[key+'Prior']
    return result


def world_metric(a, code):
    r = a['world'][code]
    return metric(r['name'], r['period'], f"{int(r['period'][-2:])}月{r['name']}电力总需求", r['value'], '太瓦时',
                  pct(r['yoy'])+' · 含厂用电和线损', 'world', yoy=r['yoy'])


def section(heading, body, refs=''):
    return dict(heading=heading, body=body, sourceIds=refs.split(),
                kind='资料与分析' if refs else '条件分析，非实绩或预测值')


def report(a, rid, region, role, watch, headline, boundary, correction, metrics, sections):
    r = deepcopy(CATALOG[rid])
    require(r['updatedDate'] == ORIGINAL_DATE, rid+' 原编日期不符')
    ids = list(dict.fromkeys(ref for entry in metrics + sections for ref in entry['sourceIds']))
    if 'weather' in ids:
        ids.append('weatherApi')
    evidence = {key: dict(a['sources'][key]) for key in ids}
    if 'world' in evidence:
        evidence['world']['date'] = max(m['periodId'] for m in metrics if 'world' in m['sourceIds'])
    if 'weather' in evidence:
        evidence['weather']['title'] = '气象月表｜代表点，降水距平以1991—2020年为基准'
    # Retain each old title and URL verbatim. Only the explicitly bound subset
    # above supports corrected figures; local data links are not public releases.
    original_count = len(r['sources'])
    known = {s['url'] for s in r['sources']}
    for src in evidence.values():
        if src['url'].startswith(('http://','https://')) and src['url'] not in known:
            known.add(src['url'])
            r['sources'].append(dict(src))
    r.update(regionName=region, regionRole=role, tightnessLevel='待核 · '+watch, tightnessTone='tight-watch',
             coreContradiction=headline, headlineJudgment=headline, boundary=boundary,
             correction=dict(date=CORRECTION_DATE, status='待人工复核', scope=correction, originalSourceCount=original_count),
             keyMetrics=metrics, sections=sections, evidenceSources=evidence)
    return r


def national_report(a):
    cn, weather = a['cn'], a['weather']
    m, y, s, oil = cn['monthly'], cn['cumulative'], cn['sectors'], cn['oil']
    d, dy = cn['digital']
    require(0 < m['yoy'] < y['yoy'] and s['residential'] < 0 < s['secondary'] < s['tertiary']
            and cn['generationYoy'] < 0 and d['yoyPct'] > m['yoy'] and weather['prior']['hdd18'] > weather['now']['hdd18'],
            '全国用电结构、气象或发电增速方向变化，需重审')
    return report(a, 'ST-CN-01', '全国', '全国电力供需', '寒潮晚峰保障能力',
        '全国10月用电增速低于前十个月累计增速，第三产业用电增长较快，居民生活用电下降。',
        '月度发用电增速差不是缺电量；尚未剔除气温影响，也未据此评定冬季备用水平。',
        '区分单月与累计、规上发电与全社会用电、互联网数据服务与算力设施；补列原油统计版本，撤下无依据的全年预测和保供定级。', [
            metric('全国', MONTH, '10月'+DEMAND, m['value'], KWH, pct(m['yoy']), 'nea', decimals=0, yoy=m['yoy']),
            metric('全国', CUM, '1—10月'+DEMAND, y['value'], KWH, pct(y['yoy']), 'nea', decimals=0, yoy=y['yoy']),
            metric('全国', MONTH, '10月'+GEN, cn['generation'], KWH, pct(cn['generationYoy']), 'nbs', decimals=1, yoy=cn['generationYoy']),
            metric('全国', MONTH, '10月互联网数据服务用电', d['yiKWh'], KWH, pct(d['yoyPct'])+' · 行业口径', 'nea', decimals=0, yoy=d['yoyPct']),
        ], [
            section('一、第三产业用电增长较快，居民生活用电下降',
                f"全国单月用电增速低于前十个月累计增速。2026年10月全社会用电量{m['value']:,}亿千瓦时，{pct(m['yoy'])}；1—10月累计{y['value']:,}亿千瓦时，{pct(y['yoy'])}。"
                f"10月第二产业用电{pct(s['secondary'])}，第三产业{pct(s['tertiary'])}，城乡居民生活用电{pct(s['residential'])}。", 'nea'),
            section('二、气温与行业用电需分开观察',
                f"居民用电回落与气温变化的关系仍需分地区检验。以18摄氏度为基准，10个代表点10月平均采暖度日数由上年同期{weather['prior']['hdd18']:.1f}降至{weather['now']['hdd18']:.1f}摄氏度日，非全国负荷加权结果。"
                f"互联网数据服务用电10月为{d['yiKWh']}亿千瓦时，{pct(d['yoyPct'])}；1—10月为{dy['yiKWh']}亿千瓦时，{pct(dy['yoyPct'])}。该行业用电不等于全部算力中心用电。", 'weather nea'),
            section('三、发用电和燃料统计差异须按来源辨析',
                f"全社会用电与规上工业发电的统计范围不同。10月规上工业发电量{cn['generation']:,.1f}亿千瓦时，{pct(cn['generationYoy'])}，与全社会用电增速之差不能直接归因于分布式光伏。"
                f"海关公布1—10月原油进口{oil['published']:,.1f}万吨，{pct(oil['yoy'])}；站内月值合计{oil['series']:,.0f}万吨，高出{oil['delta']:g}万吨。修订批次待核，不能据此推断电厂燃料短缺。", 'nbs nea customs oilSeries'),
            section('四、迎峰度冬重点核对同一时段的供需条件',
                '月度电量变化不足以判断寒潮期间的晚峰供需。若采暖需求集中上升且风电出力偏低，需按同一时段核对统调负荷、可用电源及跨区支援能力。对燃气发电还应核对连续供气量和保障时长。核算可调资源时，需剔除已计入基准的需求响应，避免重复计算。'),
        ])


def south_report(a):
    study, p, g = a['south'], a['provinces'], a['gen']['南方五省区']
    reg, gap = study['region'], study['gap']
    sec, ter = reg['sectors'][1:3]
    gd, gx, hn = [p[k]['monthly'] for k in ('广东','广西','海南')]
    rain = a['weather']['hydro']
    require(g['hydroDelta'] < 0 < g['totalDelta'] and rain['lancang'] < 0 < rain['wujiang'], '南方水电或控制区降水方向变化，需重审')
    return report(a, 'ST-CSG-02', '南方五省区', '南方区域送受端协同', '枯水期跨省互济',
        f"南方电网经营区前十个月用电增速高于全国{gap:g}个百分点。五省区10月单月资料不全，不能据此判断区域当月增速。",
        '经营区累计由南方电网发布，并非五省区相加。云南、贵州缺单月直接记录，不计算五省区单月合计、同比和拉动。',
        '以经营区公报核对累计增速及分产业贡献，分列省区单月资料；撤下由控制区降水推断蓄能、外送及区域平衡的结论。', [
            metric(reg['scope'], CUM, '1—10月经营区用电同比', reg['yoy'], '%', '南方电网发布 · 非五省区加总', 'csg', decimals=1),
            metric('全国', CUM, '1—10月全国用电同比', study['national']['cumulative']['yoy'], '%', '同期累计 · 国家能源局', 'nea', decimals=1),
            metric('南方五省区', MONTH, '10月有单月用电资料', study['coverage'], '省区', '粤桂琼 · 广西为初步数据', 'gd gx hn annex', kind='derived', decimals=0),
            gen_metric(a, '南方五省区'),
        ], [
            section('一、经营区用电增长主要受第二产业拉动',
                f"南方电网经营区累计用电增速高于全国同期。2026年1—10月，经营区全社会用电量{pct(reg['yoy'])}，高于全国{gap:g}个百分点。"
                f"第二产业用电占{sec['share']:g}%，{pct(sec['yoy'])}，按公布的占比和增速估算，拉动经营区用电增长约{sec['pull']:.2f}个百分点。第三产业用电{pct(ter['yoy'])}，对增量的贡献率为{ter['contribution']:g}%。", 'csg nea'),
            section('二、单月用电只列有同期资料的省区',
                f"五省区10月用电尚不具备合计条件。广东全社会用电量{gd['value']:.2f}亿千瓦时，{pct(gd['yoy'])}；广西初步数据为{gx['value']:.2f}亿千瓦时，{pct(gx['yoy'])}；海南{hn['value']:.2f}亿千瓦时，{pct(hn['yoy'])}。"
                '云南、贵州缺单月直接记录。云南累计差分仅作参考，贵州规上工业增加值不能替代用电量。', 'gd gx hn annex monitor'),
            section('三、区域规上发电增加，水电发电量减少',
                f"五省区规上发电量增长与水电减发并存。10月规上工业发电量合计{g['total']:,.2f}亿千瓦时，较上年同月增加{g['totalDelta']:.2f}亿千瓦时，其中水电减少{abs(g['hydroDelta']):.2f}亿千瓦时。"
                f"澜沧江景洪、乌江构皮滩一带代表点降水分别较常年偏少{abs(rain['lancang']):g}%、偏多{rain['wujiang']:g}%。点位降水不代表入库流量或跨省送电量。", 'gen weather'),
            section('四、冬季互济能力取决于送受端高峰是否重叠',
                '跨省互济能够提供多少晚峰支援，取决于同一时段送端可供电力和受端需求。若云贵低温与广东晚峰重叠，应先核对送端本地负荷、水库可用蓄能及既有外送安排，再与受端已计入的受电计划逐项核对。不能把各省最高负荷简单相加，也不能把合同电量当作临时支援能力。'),
        ])


def guangdong(a):
    p, g = a['provinces']['广东'], a['gen']['广东']
    m, y, w = p['monthly'], p['ytd'], p['weather']
    gas, coal = a['local']['S5122457'], a['local']['S5134474']
    require(gas['change'] > coal['change'] > 0 and g['totalDelta'] > 0 and 0 < m['yoy'] < y['yoy']
            and y['contribution'] > 50 and w and w['delta'] > 0, '广东增速、气温或燃料涨幅方向变化，需重审')
    return report(a, 'ST-GD-03', '广东', '南方受端负荷中心', '晚峰气源及受电条件',
        '广东10月用电和规上发电均较上年同期增加。广州两类燃料报价涨幅不同，尚不能据此解释年度交易电价。',
        '发用电差额不代表净受电或供电缺口；未核定到厂成本、连续供气和同期受电条件，不判断气电可用容量。',
        '区分月值与经营区累计、发用电与受电；改用同月报价均值，不以异日单价推断成本传导、年度电价和可顶峰容量。', [
            use_metric(p), gen_metric(a, '广东'),
            metric('广州', '2026-11', '11月液化天然气到货均价', gas['value'], '元/吨', f"{gas['n']}次报价均值 · 比2月上涨{gas['change']:.1f}%", 'S5122457', kind='derived', decimals=1),
            metric('广州港', '2026-11', '11月进口动力煤到岸均价', coal['value'], '元/吨', f"{coal['n']}次报价均值 · 比2月上涨{coal['change']:.1f}%", 'S5134474', kind='derived', decimals=1),
        ], [
            section('一、广东单月用电增速低于累计增速',
                f"广东对经营区累计用电增量的贡献超过一半。南方电网披露，2026年1—10月广东全社会用电量{pct(y['yoy'])}，对经营区增量的贡献率为{y['contribution']:g}%。"
                f"按广东月度序列，10月用电量{m['value']:.2f}亿千瓦时，较上年同月增加{m['increment']:.2f}亿千瓦时，{pct(m['yoy'])}。累计贡献率不代表单月贡献。", 'gd csg'),
            section('二、规上发电增量不能直接折算为受电变化',
                f"广东规上工业发电量较上年同期增加。10月全省规上工业发电量{g['total']:.2f}亿千瓦时，比上年同月增加{g['totalDelta']:.2f}亿千瓦时。该表未涵盖全部分布式发电，用电与规上发电之差并非净受电量或供电缺口。"
                f"广州代表点降温度日数由上年同期{w['prior']:.1f}升至{w['current']:.1f}摄氏度日，不能据此还原全省用电增速。", 'gen gd weather'),
            section('三、液化天然气报价涨幅大于进口动力煤',
                f"按各月报价算术平均，广州液化天然气价格涨幅较大。11月广州液化天然气到货价平均为{gas['value']:,.1f}元/吨，比2月上涨{gas['change']:.1f}%；广州港进口动力煤到岸价平均为{coal['value']:,.1f}元/吨，上涨{coal['change']:.1f}%。"
                '两者热值和发电效率不同，还需核对到厂合同价及单位电量燃耗，不能据此解释年度交易均价。', 'S5122457 S5134474'),
            section('四、气电晚峰保障须同时核对流量和持续时间',
                '晚峰可供电力既取决于机组可用容量，也取决于能否连续供气。可先按拟保障出力和单位发电耗气量反算每小时需气量，再结合持续时长核算总用气量。若只有日供气总量，仍需核实高峰小时可交付气量及其他用户用气安排，不能将装机容量全额计入可用出力。'),
        ])


def guangxi(a):
    p, g = a['provinces']['广西'], a['gen']['广西']
    m, y = p['monthly'], p['ytd']
    rain = a['weather']['hydro']['hongshui']
    require(rain < 0 and g['hydroDelta'] < g['totalDelta'] < 0 < g['coalpowerDelta'] and 0 < m['yoy'] < y['yoy']
            and m['servicesYoy'] > m['industrialYoy'], '广西用电或水电方向变化，需重审')
    return report(a, 'ST-GX-04', '广西', '南方区域多电源受端', '枯水期可用出力',
        '广西10月工业用电增加，规上工业增加值下降。水电发电量低于上年同期，核对迎峰能力还需掌握水库蓄能。',
        '用电为广西电网初步数据。规上发电量与全社会用电量不能相减推定净受电，单点降水不能替代入库流量。',
        '补列全社会单月和累计，区分工业用电与规上工业增加值；撤下用规上发电推算自给率、降水推算蓄能的判断。', [
            use_metric(p), metric('广西', CUM, '1—10月'+DEMAND, y['value'], KWH, pct(y['yoy'])+' · 初步数据', 'gx', kind='preliminary', yoy=y['yoy']),
            gen_metric(a, '广西'), gen_metric(a, '广西', 'hydro'),
        ], [
            section('一、第三产业用电增速高于工业',
                f"广西单月用电增速低于前十个月累计增速。据广西电网初步数据，2026年10月全社会用电量{m['value']:.2f}亿千瓦时，{pct(m['yoy'])}；1—10月累计{y['value']:,.2f}亿千瓦时，{pct(y['yoy'])}。"
                f"10月工业用电{m['industrial']:.2f}亿千瓦时，{pct(m['industrialYoy'])}；第三产业用电{m['services']:.2f}亿千瓦时，{pct(m['servicesYoy'])}。", 'gx'),
            section('二、工业生产与用电变化方向不同',
                f"工业用电增加不等于规上工业增加值同步增长。10月广西规上工业增加值{pct(p['ind'])}，与工业用电变化方向相反。前者反映规模以上企业可比价增加值，后者统计工业用电实物量。"
                '分辨行业结构和用电强度的作用，需要对照有色金属、建材等行业的同口径产量及用电量。', 'gx '+p['indSource']),
            section('三、水电减发与煤电增发同时出现',
                f"广西规上发电量变动小于水电发电量变动。10月规上工业发电量{g['total']:.2f}亿千瓦时，较上年同月减少{abs(g['totalDelta']):.2f}亿千瓦时，其中水电减少{abs(g['hydroDelta']):.2f}亿千瓦时、煤电增加{g['coalpowerDelta']:.2f}亿千瓦时。"
                f"红水河天生桥、百色一带代表点降水较常年同期偏少{abs(rain):g}%，不能据此判断水库蓄能或水电减发原因。", 'gen weather'),
            section('四、分别核对工业用电和公用电网负荷',
                '工业企业自备电源运行方式变化，可能改变公用电网承担的负荷。若自备机组检修而生产负荷不变，企业向电网购电可能增加，全社会用电量却未必同步上升。迎峰期间需把大用户购电变化与水电可用出力、跨省受电安排放在同一时段核对，再判断公用电网供需变化。'),
        ])


def yunnan(a):
    p, g = a['provinces']['云南'], a['gen']['云南']
    y, d = p['ytd'], a['south']['delta']
    rain = a['weather']['hydro']
    require(d['kind'] == 'derived' and d['yoy'] > 0 and y['yoy'] > 0 and max(rain['lancang'], rain['jinsha']) < 0
            and g['hydroDelta'] < g['totalDelta'] < 0 < g['windSolarDelta'], '云南差分或水电方向变化，需重审')
    return report(a, 'ST-YN-05', '云南', '水电送端', '枯水期蓄能与外送',
        '云南前十个月用电增长，10月缺单月直接记录。同期规上水电减发，风电和太阳能发电合计增加。',
        '云南10月累计差分仅作旁证，不能作为单月直接发布值或纳入五省区合计。代表点降水不能判定水库蓄能。',
        '标明两年同期累计数的差分及其限制；撤下铝硅负荷率、出汛时点与枯水期紧平衡等无直接依据的判断。', [
            metric('云南', CUM, '1—10月'+DEMAND, y['value'], KWH, pct(y['yoy']), 'yn10', yoy=y['yoy']),
            metric('云南', MONTH, '10月用电累计差分', d['value'], KWH, '推算 · 非单月发布值', 'yn10 yn09 ynPrior10 ynPrior09', kind='derived', yoy=d['yoy']),
            gen_metric(a, '云南'), gen_metric(a, '云南', 'hydro'),
        ], [
            section('一、用电增长以累计公布数为准',
                f"云南全社会用电累计增长，单月直接记录仍待补充。2026年1—10月全省用电量{y['value']:,.2f}亿千瓦时，{pct(y['yoy'])}。10月规上工业增加值{pct(p['ind'])}，反映工业生产变化，并非工业用电增速。"
                '在取得分行业用电资料前，尚不能判断电解铝和工业硅对当月用电增量的贡献。', 'yn10 monitor '+p['indSource']),
            section('二、累计差分只作单月用电旁证',
                f"相邻两期累计电量之差可能包含前期修订。以当年1—10月累计减去1—9月累计，推算10月用电量为{d['value']:.2f}亿千瓦时。上年按相同方法计算为{d['base']:.2f}亿千瓦时，两者相比约增长{d['yoy']:.2f}%。"
                '这一结果不是统计部门直接公布的单月值，不纳入五省区单月合计。', 'yn10 yn09 ynPrior10 ynPrior09'),
            section('三、水电减发幅度大于规上发电总量降幅',
                f"云南规上水电减发与风光增发同时出现。10月规上工业发电量{g['total']:.2f}亿千瓦时，较上年同月减少{abs(g['totalDelta']):.2f}亿千瓦时。其中水电减少{abs(g['hydroDelta']):.2f}亿千瓦时，风电和太阳能发电合计增加{g['windSolarDelta']:.2f}亿千瓦时。"
                f"景洪、攀枝花代表点降水分别较常年偏少{abs(rain['lancang']):g}%和{abs(rain['jinsha']):g}%，不能据此判定流域转枯日期。", 'gen weather'),
            section('四、枯水期持续供电与高峰出力分开校核',
                '枯水期可供电量取决于期初蓄能和后续来水，晚峰可用出力还受当日水位和供电时长制约。应对照澜沧江、金沙江主要水库的入库流量和蓄能变化，分别核对省内用电与既定外送安排。若来水持续偏少，应先测算汛前可供电量，再评估临时外送余力。'),
        ])


def guizhou(a):
    p, g = a['provinces']['贵州'], a['gen']['贵州']
    rain = a['weather']['hydro']['wujiang']
    require(g['hydroDelta'] < 0 < rain and p['ind'] > 0 and g['coalpowerDelta'] > 0, '贵州工业、降水或水电方向变化，需重审')
    return report(a, 'ST-GZ-06', '贵州', '水火互济送端', '低温时段供需',
        '贵州本期缺少全社会用电量直接记录。乌江代表点降水偏多与全省规上水电减发并存，不能据此判定蓄能充足。',
        '贵州10月单月和1—10月累计用电均待补，规上工业增加值及发电量均不代替用电，不以项目容量推算算力贡献。',
        '取消由工业增加值推断用电排名、算力贡献和煤电库存的判断；区分点位降水、发电量与入库流量。', [
            use_metric(p), metric('贵州', MONTH, '10月规上工业增加值同比', p['ind'], '%', '可比价 · 非用电增速', p['indSource'], decimals=1),
            gen_metric(a, '贵州'), gen_metric(a, '贵州', 'hydro'),
        ], [
            section('一、工业增加值增长，电量资料有待补齐',
                f"贵州工业生产增速不能代替全社会用电增速。2026年10月，全省规模以上工业增加值{pct(p['ind'])}。本期资料未收录贵州10月单月及1—10月累计全社会用电量和同比，暂不判断其在五省区中的增速位次。"
                '电力市场交易电量也不能代替同期全社会用电量。', 'annex monitor '+p['indSource']),
            section('二、算力项目用电须区分投运和规划规模',
                '算力项目对当期用电增长的贡献取决于投产进度和实际利用水平。核算贵安数据中心新增用电，应先区分信息设备容量和园区进线容量，再按投运月份核对计量电量，扣除基期已有负荷。项目自用发电与电网购电应分别列示，不能把规划容量直接折为当期新增用电。'),
            section('三、乌江代表点降水与全省水电变化方向不同',
                f"代表点降水偏多并不意味着水电同步增发。10月乌江构皮滩、遵义一带代表点降水较常年同期偏多{rain:g}%。全省规上工业发电量{g['total']:.2f}亿千瓦时，水电较上年同月减少{abs(g['hydroDelta']):.2f}亿千瓦时，煤电增加{g['coalpowerDelta']:.2f}亿千瓦时。"
                '两项比较的地域和基期均不同，入库流量和水库蓄能需另核。', 'gen weather'),
            section('四、低温时段重点校核居民采暖与外送安排',
                '低温持续时间和居民采暖负荷同时率会影响冬季晚峰需求。若寒潮与风电出力下降重叠，应结合本地实测负荷、煤电可用容量、水库可用蓄能和同期外送安排，分时段核算供需余量。缺少同期实测资料时，不能以经验表中的采暖占比直接判定电力偏紧。'),
        ])


def hainan(a):
    p, g = a['provinces']['海南'], a['gen']['海南']
    m, y, w = p['monthly'], p['ytd'], p['weather']
    require(m['yoy'] > y['yoy'] > 0 and g['totalDelta'] > 0 and w and w['delta'] > 0, '海南用电、发电或气温方向变化，需重审')
    return report(a, 'ST-HN-07', '海南', '海岛电力供需', '假日负荷与跨海受电',
        '海南10月全社会用电增速高于前十个月累计增速，海口降温度日数增加。现有资料不能分解旅游和充电用电贡献。',
        '经营区报道仅列海南累计增速，不能用不完整月份之和补列累计电量。海口代表点不能代表全省气温。',
        '分开直接月值与累计增速，不再以不完整月份之和代替累计；撤下封关、检修及旅游对用电的未经核实归因。', [
            use_metric(p), metric('海南', CUM, '1—10月全社会用电同比', y['yoy'], '%', '经营区报道未列累计电量', 'csg', decimals=1),
            gen_metric(a, '海南'), metric('海口', MONTH, '10月海口降温度日数', w['current'], '摄氏度日', f"上年同月{w['prior']:.1f} · 基准温度24℃", 'weather', decimals=1),
        ], [
            section('一、单月用电增速高于累计增速',
                f"海南单月用电增量需结合上年基数观察。2026年10月全社会用电量{m['value']:.2f}亿千瓦时，较上年同月增加{m['increment']:.2f}亿千瓦时，{pct(m['yoy'])}。南方电网披露海南1—10月用电{pct(y['yoy'])}，未列累计电量。"
                '不同月份披露范围不一，不以部分月份合计代替前十个月累计数。', 'hn csg'),
            section('二、气温与服务业用电的作用尚需分辨',
                f"海口降温需求的气象指标高于上年同期。以日均温24摄氏度为基准，海口代表点10月降温度日数为{w['current']:.1f}摄氏度日，上年同月为{w['prior']:.1f}摄氏度日。"
                '这一变化不能直接折为全省空调用电增量。辨别旅游和充换电的贡献，还需核对住宿餐饮、交通服务等行业的月度用电量。', 'weather'),
            section('三、省内发电和跨海受电需分别核实',
                f"海南省内规上发电量较上年同期增加。10月全省规上工业发电量{g['total']:.2f}亿千瓦时，较上年同月增加{g['totalDelta']:.2f}亿千瓦时。全社会用电还涉及规上统计未覆盖的电源，不能把两者差额视为跨海净受电量。"
                '评估高峰时段对岛外供电的依赖，应核对同期实际受电功率。', 'gen hn'),
            section('四、节假日重点跟踪充电与商业负荷是否重叠',
                '节假日用电增长对晚峰的影响取决于负荷出现时间。可对照普通周末和节假日的分时负荷，分别观察交通枢纽充电、酒店空调和商业照明的高峰时刻。若高峰重叠，再结合省内可用电源和同期跨海受电能力评估保供压力，不以充电设施额定功率之和代替同时负荷。'),
        ])


def east(a):
    region = '华东五省市'
    g = a['gen'][region]
    require(g['totalDelta'] < 0 < g['windSolarDelta'] and g['coalpowerDelta'] < 0, '华东发电结构变化，需重审')
    return report(a, 'ST-EC-08', '华东（沪苏浙皖闽）', '华东受端样本', '晚峰外来电落实情况',
        '华东五省市10月规上发电量低于上年同期，风电和太阳能发电合计增加。外来电在晚峰的保障作用须按同期受电功率核实。',
        '沪苏浙皖闽为本期样本，不等同于全部受端。全社会用电与规上发电差额不能认定为实际净受电。',
        '改列五省市同期规上发电，撤回按发用电差额标注的年度净受电量及未核实的晚峰爬坡、跨区交易规模。', [
            gen_metric(a, region), gen_metric(a, region, 'windSolar'), gen_metric(a, '江苏'), gen_metric(a, '浙江'),
        ], [
            section('一、五省市规上发电量低于上年同期',
                f"华东受端样本的规上发电量有所减少。按上海、江苏、浙江、安徽、福建分省月表合计，2026年10月规上工业发电量{g['total']:,.2f}亿千瓦时，比上年同月减少{abs(g['totalDelta']):.2f}亿千瓦时。"
                f"其中江苏、浙江分别为{a['gen']['江苏']['total']:.2f}亿和{a['gen']['浙江']['total']:.2f}亿千瓦时。上述数据反映本地发电，不代表同期用电变化。", 'gen'),
            section('二、风光增发与煤电减发不能直接解释受电变化',
                f"本地不同电源发电量变化方向不一。10月五省市规上风电和太阳能合计发电{g['windSolar']:.2f}亿千瓦时，比上年同月增加{g['windSolarDelta']:.2f}亿千瓦时；煤电减少{abs(g['coalpowerDelta']):.2f}亿千瓦时。"
                '还需掌握未纳入规上统计的分布式发电和跨省交换电量，不能将全社会用电与规上发电之差作为净受电量。', 'gen'),
            section('三、寒潮晚峰应核对外来电同时可用水平',
                '受端最需关注的是采暖负荷上升时外来电能否同步增加。若送受端同时遭遇寒潮，月度购电计划不变，晚峰可追加的受电功率仍可能收窄。评估这一风险，应将跨区计划、实际受电和送端同期可用余量对照，避免把已列入基准的合同受电再次计为临时支援。'),
            section('四、区分日落前后负荷变化和本地调节能力',
                '评估日落前后净负荷变化，既要看居民和商业用电，也要看分布式光伏出力。应先区分电网供电负荷和全社会负荷，再对照同日光伏出力、区外受电功率及抽水蓄能可持续发电时长。若仅有月度发电量，不宜给出晚峰爬坡幅度或本地调节资源不足的具体规模。'),
        ])


def northwest(a):
    region = '华北西北七省区'
    g = a['gen'][region]
    require(g['windSolarDelta'] > g['totalDelta'] > 0 > g['coalpowerDelta'], '七省区发电结构变化，需重审')
    return report(a, 'ST-NW-09', '华北和西北（蒙晋陕甘青宁新）', '华北和西北送端样本', '供热期外送余力',
        '七省区10月规上风光发电增量超过规上发电总增量。供热期需分别核对午间消纳空间与晚峰外送余力。',
        '七省区为送端样本。规上发电量、跨省结算电量和高峰可外送功率不能相互替代。',
        '取消以发用电差额加总净外送、由装机推断消纳受阻的结论；分开供热约束与晚峰外送条件。', [
            gen_metric(a, region), gen_metric(a, region, 'windSolar'), gen_metric(a, '内蒙古', 'windSolar'), gen_metric(a, '新疆', 'windSolar'),
        ], [
            section('一、七省区风光发电增量超过发电总增量',
                f"送端样本规上发电量增加，电源结构发生变化。内蒙古、山西、陕西、甘肃、青海、宁夏、新疆七省区2026年10月规上工业发电量合计{g['total']:,.2f}亿千瓦时，比上年同月增加{g['totalDelta']:.2f}亿千瓦时。"
                f"其中风电和太阳能合计增加{g['windSolarDelta']:.2f}亿千瓦时，煤电减少{abs(g['coalpowerDelta']):.2f}亿千瓦时。", 'gen'),
            section('二、风光发电增加不等于跨区外送增加',
                f"七省区风光发电的消纳去向仍需核对。10月规上风电和太阳能发电量合计{g['windSolar']:.2f}亿千瓦时，其中内蒙古{a['gen']['内蒙古']['windSolar']:.2f}亿千瓦时、新疆{a['gen']['新疆']['windSolar']:.2f}亿千瓦时。"
                '本地用电和省际交换均会影响外送。汇总跨区电量应剔除样本内部交换，不能把各省规上发电与用电差额之和当作净外送。', 'gen'),
            section('三、供暖期需单独核对午间消纳条件',
                '供暖期午间调节空间受供热需求和风光出力共同影响。若供热负荷较高而本地用电较低，需核对供热电源可调范围、储热和储能可用空间以及受端增购条件。只有取得同期可发电量和实际消纳量，才能判断是否存在弃电，不能从风光月度增发直接推断。'),
            section('四、晚峰外送以保障本地需求后的余量为准',
                '送端外送能力应与本地用电按同一时段核算。若晚峰采暖需求上升且风电出力下降，需对照本地高峰需求、可用电源和已经承诺的外送功率，再评估追加支援的规模及持续时长。算力园区拟建容量不能计作当期负荷，未投运的储能也不能计入可用余量。'),
        ])


def europe_america(a):
    world, prices = a['world'], a['prices']
    us, eu, de, fr, uk = (world[k] for k in ('USA','EU','DEU','FRA','GBR'))
    hh, ttf = prices['intl-henry'], prices['intl-gas-eu']
    require(min(us['yoy'], eu['yoy']) > 0 and ttf['value'] > hh['value'], '欧美电力需求或基准气价方向变化，需重审')
    return report(a, 'ST-INTL-10', '美国、欧盟与英国', '北美（PJM/ERCOT/CAISO）与欧洲（ENTSO-E/德法英）电网', '寒潮期间气电保障',
        '美国10月、欧盟11月电力总需求均比上年同月增加。两地统计月份不同，不能据此比较同月增速或判断冬季供需。',
        '国际总需求含厂用电和线损。本期不是四季度完整实绩，枢纽气价不等于电厂到厂价或批发电价。',
        '固定美国与欧盟各自统计月、气价品种和单位，删除未经核实的年度预测、算力负荷率、极端天气出力及备用判断。', [
            world_metric(a, 'USA'), world_metric(a, 'EU'),
            metric('美国', '2026-11', '11月亨利枢纽天然气', hh['value'], hh['unit'], '现货月均价', 'intl-henry'),
            metric('欧洲', '2026-11', '11月欧洲天然气基准价', ttf['value'], ttf['unit'], '荷兰交易枢纽月均价', 'intl-gas-eu'),
        ], [
            section('一、两地电力需求按各自统计月观察',
                f"美国和欧盟电力总需求均高于各自上年同月。2026年10月美国电力总需求{us['value']:.2f}太瓦时，{pct(us['yoy'])}；11月欧盟27国为{eu['value']:.2f}太瓦时，{pct(eu['yoy'])}。"
                f"其中德国、法国11月分别{pct(de['yoy'])}、{pct(fr['yoy'])}。英国另列，10月{uk['value']:.2f}太瓦时，{pct(uk['yoy'])}。总需求包括厂用电和线损，以上并非四季度累计数。", 'world'),
            section('二、基准气价差异不等于发电成本差异',
                f"欧洲天然气基准价格高于美国亨利枢纽价格。11月欧洲荷兰交易枢纽天然气现货月均价为每百万英热单位{ttf['value']:.2f}美元，美国亨利枢纽为{hh['value']:.2f}美元。"
                '电厂采购还涉及合同定价、运输和储气费用，单位发电燃耗也有差异，不能按两地气价之比推算批发电价。', 'intl-gas-eu intl-henry'),
            section('三、大用户并网规模不能替代同期实测负荷',
                '美国部分地区算力项目集中接入可能改变负荷形态，但全国月度电力需求不能说明具体地区冬季峰值变化。应按供电区域核实项目并网、实际投运和负荷爬升情况，区分信息设备功率与园区总进线功率，并核对高峰时段的实测负荷，避免把排队容量算作当期新增需求。'),
            section('四、严寒情景需联合核对燃料和跨境支援',
                '持续严寒期间，采暖用气与发电用气可能在同一时段增加。评估气电保障水平，需核对储气设施可提取量、管道输送条件和电厂合同供气量。欧洲跨境支援还取决于相邻地区同期供需和既有送电安排，不能把平时净进口电量折作寒潮时可获得的额外支援功率。'),
        ])


def asia(a):
    world, prices = a['world'], a['prices']
    jp, ind, vn, my, sg = (world[k] for k in ('JPN','IND','VNM','MYS','SGP'))
    lng, coal = prices['intl-lng-jp'], prices['intl-coal-au']
    require(jp['yoy'] < 0 < min(ind['yoy'], vn['yoy'], my['yoy']), '亚太电力需求方向变化，需重审')
    return report(a, 'ST-INTL-11', '日本、印度与东南亚', '日本（OCCTO/TEPCO）、印度（CEA）及东盟重点电网', '严寒与旱季供需条件',
        '日本10月电力总需求低于上年同月，越南和马来西亚同期增长。印度和新加坡按各自资料期次单列。',
        '月度总需求不代表地区最高负荷。日本液化天然气进口均价不是现货报价，不能据此判断严寒天气备用率。',
        '分列各经济体的统计月，区分进口到岸均价与现货价格；撤下未经核实的日本备用率、东南亚算力负荷及增长预测。', [
            world_metric(a, 'JPN'), world_metric(a, 'IND'), world_metric(a, 'VNM'),
            metric('日本', '2026-11', '11月进口液化天然气', lng['value'], lng['unit'], '到岸月均价 · 非现货报价', 'intl-lng-jp'),
        ], [
            section('一、同月可比经济体的用电走势分化',
                f"日本与东南亚部分经济体电力需求变化方向不同。2026年10月日本电力总需求{jp['value']:.2f}太瓦时，{pct(jp['yoy'])}；越南{vn['value']:.2f}太瓦时，{pct(vn['yoy'])}；马来西亚{my['value']:.2f}太瓦时，{pct(my['yoy'])}。"
                f"印度9月为{ind['value']:.2f}太瓦时，{pct(ind['yoy'])}；新加坡8月为{sg['value']:.2f}太瓦时，{pct(sg['yoy'])}。不同月份不作同期排名。", 'world'),
            section('二、进口燃料价格应区分合同和交货条件',
                f"日本液化天然气进口均价反映当月到岸的合同组合。11月到岸均价为每百万英热单位{lng['value']:.2f}美元，不能作为现货报价。同期澳大利亚动力煤基准价为每吨{coal['value']:.1f}美元，采用离岸口径。"
                '两者计量单位和交货条件不同，比较发电成本还须统一到厂热值和单位电量燃耗。', 'intl-lng-jp intl-coal-au'),
            section('三、日本严寒时段供需须按地区核实',
                '全国月度电力需求下降不意味着各地区冬季备用增加。若东京等地寒潮期间采暖需求集中上升，需核实同一时段的可用电源、进口液化天然气库存及其他地区可提供的支援。缺少对应气温情景和可用容量资料，不宜给出具体备用率或判断已经达到保障要求。'),
            section('四、南亚和东南亚重点核对旱季供需',
                '旱季保供压力取决于降水、蓄能和降温负荷是否同时变化。印度和越南宜分别对照水库蓄能、气温与日落后负荷，核实晚峰可持续出力。马来西亚和新加坡算力项目还需核对投产月份、计量边界和跨境购电安排，不以园区规划规模解释全国用电增长。'),
        ])


def build_reports(anchors):
    return [fn(anchors) for fn in (national_report, south_report, guangdong, guangxi, yunnan, guizhou,
                                   hainan, east, northwest, europe_america, asia)]


def build_document(anchors=None):
    reports = build_reports(load_anchors() if anchors is None else anchors)
    domestic = sum(r['track'] == 'domestic' for r in reports)
    return {
        'schemaVersion': 1,
        'moduleId': 'batch5-short-term-reliability-reports',
        'title': '《短期电力供需形势与迎峰保供跟踪专报》（9篇国内高频 + 2篇国际季度）',
        'updatedAt': ORIGINAL_DATE,
        'correctionDate': CORRECTION_DATE,
        'currentSeason': '2026—2027年迎峰度冬保供周期',
        'editorialStandard': 'docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)',
        'layeringPrinciple': '按原编期保留近月实绩和迎峰跟踪。国内以2026年10月及1—10月为主，燃料报价和国际资料逐项列明统计月。华东受端和华北西北送端分开研判。',
        'scopeBoundary': '原编日期不变。2026年12月13日勘误，待人工复核。原引文保留备查，数据依据按指标列示；条件分析不代表供需定级。',
        'stats': {'totalReports':len(reports), 'domesticReports':domestic, 'internationalQuarterlyReports':len(reports)-domestic},
        'reports': reports,
    }


def write_document(doc, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(doc, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf8', newline='\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scope', choices=['all','domestic','international'], default='all')
    parser.add_argument('--output', type=Path, default=OUT_PATH, help='Separate output path for offline comparison')
    args = parser.parse_args()
    doc = build_document()
    if args.scope != 'all':
        previous = args.output if args.output.is_file() else OUT_PATH
        if previous.is_file():
            old = {r['id']:r for r in json.loads(previous.read_text(encoding='utf8'))['reports']}
            track = 'domestic' if args.scope == 'domestic' else 'international_quarterly'
            doc['reports'] = [r if r['track'] == track else old[r['id']] for r in doc['reports']]
    write_document(doc, args.output)
    print(f"[BATCH5-SHORT-TERM-OK] {args.output} | total={len(doc['reports'])} | correction={CORRECTION_DATE} pending review")


if __name__ == '__main__':
    main()
