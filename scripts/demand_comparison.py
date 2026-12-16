"""Bind one domestic comparison to four public endpoints, not a bag of numbers.

The international series is still available to the chart, but is never the
national comparator for the Southern five provinces. A change of reference
period or a large revision requires a fresh editorial decision.
"""
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

SOURCE = Path(__file__).resolve().parents[1] / 'data/ingest/demand-comparison-2020-2025.json'
CARD_ID = 'TREND-CHN-DEMAND'
PUBLISHERS = {('CSG5', 2020): 'www.sasac.gov.cn', ('CSG5', 2025): 'www.csg.cn',
              ('CHN', 2020): 'www.nea.gov.cn', ('CHN', 2025): 'www.nea.gov.cn'}


def comparison(payload=None):
    ref = dict(payload) if payload is not None else json.loads(SOURCE.read_text('utf-8'))
    if (ref['indicator'], ref['unit']) != ('全社会用电量', '亿千瓦时'):
        raise ValueError('区域比较的指标或单位口径错误')
    series = {}
    for item in ref['observations']:
        key = (item['region'], item['year'])
        url = urlsplit(item['url'])
        if (key in series or key not in PUBLISHERS or url.hostname != PUBLISHERS[key]
                or url.scheme not in ('http', 'https') or not url.path.endswith(('.htm', '.html'))
                or type(item['yiKWh']) is not int or item['yiKWh'] <= 0):
            raise ValueError(f'年度全社会用电量口径或来源不符：{key}')
        series[key] = item['yiKWh']
    if series.keys() != PUBLISHERS.keys():
        raise ValueError('缺少区域或全国年度用电量，不作跨地区比较')
    rows = {}
    for reg in ('CSG5', 'CHN'):
        start, end = series[reg, 2020], series[reg, 2025]
        rows[reg] = (start, end, ((end / start)**(1 / 5) - 1) * 100)
    a, b, south = rows['CSG5']
    c, d, national = rows['CHN']
    if abs(south - national) >= 0.05:
        raise ValueError('年度用电量修订改变比较依据，须人工复核原判断')
    ref['ratesPct'] = {reg: round(row[2], 2) for reg, row in rows.items()}
    ref['gapPp'] = round(south - national, 3)
    ref['statement'] = (
        f'“十四五”期间，南方五省区全社会用电量增长与全国基本同步。2020—2025年，'
        f'按南方电网公布数据，南方五省区全社会用电量由{a:,}亿千瓦时增至{b:,}亿千瓦时，年均增长{south:.2f}%；'
        f'按国家能源局公布数据，全国全社会用电量由{c:,}亿千瓦时增至{d:,}亿千瓦时，年均增长{national:.2f}%。'
    )
    return ref


def binding_errors(card):
    # Only apply this rule to the named case. Other cards still need human
    # review: matching strings, even with correct dimensions, is not sign-off.
    if card.get('cardId') != CARD_ID and (card.get('targetId'), card.get('domainId')) != ('CHN', 'demand'):
        return []
    expected = comparison()
    problems = []
    if card.get('regionalComparison') != expected:
        problems.append('地区、统计期、指标、单位及原文须与全社会用电量年度底表一致')
    sections = card.get('sections') or {}
    if sections.get('historicalTrend', '').count(expected['statement']) != 1:
        problems.append('区域比较须完整引用按国内公布值复算的判断和数据')
    prose = '。'.join(sections.values()).replace(expected['statement'], '').replace(',', '')
    if re.search(r'南方五省区[^。；]{0,85}(?:7\.31%|1839\.7\s*TWh|18397亿|高于全国约?1个|领先全国)', prose):
        problems.append('混用分省整编值或保留原先的领先判断')
    if re.search(r'全国[^。；]{0,25}(?:年均|复合增速)[^。；]{0,10}6\.29%', prose):
        problems.append('不得用国际序列增速替代国内公布口径')
    return problems
