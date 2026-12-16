"""Selected statistical clauses for the 2026Q4 trend edition, not editorial approval.

Generate short quotations from public tables, never from a card, its anchors or
another country's number pool.  Keep the surrounding analysis free.  A revision
of the reference period or of a bound clause requires a fresh editorial check.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
import json
import math
from pathlib import Path
import re

from demand_comparison import binding_errors as domestic_errors
import planning_evidence

ROOT = Path(__file__).resolve().parents[1]
WORLD = 'assets/public-data/world-energy.json'
DEMAND = 'assets/public-data/electricity-demand.json'
NAMES = {'WRL': '全球总览', 'CHN': '中国（全国与南方五省区）', 'USA': '美国', 'EU': '欧盟（EU-27）',
         'JPN': '日本', 'IND': '印度', 'ASEAN': '东盟十国（ASEAN）'}
SCOPE = {(t, d) for t in NAMES for d in ('generation', 'demand')} | {('CHN', 'energy'), ('JPN', 'energy')}
CARD_IDS = {f'TREND-{t}-{d.upper()}' for t, d in SCOPE}


@lru_cache(maxsize=4)
def _load(path: Path, mtime_ns: int) -> dict:
    # Cache only the source file, not a verdict on a mutable card.
    return json.loads(path.read_text('utf-8'))


def _one(rows, key, expected):
    matches = [r for r in rows if r[key] == expected]
    if len(matches) != 1:
        raise ValueError(f'底表须有唯一记录：{key}={expected}')
    return matches[0]


def _normal(text: str) -> str:
    # Formatting aliases only. No fuzzy number search, signs, rounding or unit
    # conversions here. In particular GW is not a prefix match for GWh.
    text = re.sub(r'\s+', '', text).replace('太瓦时', 'TWh').replace('吉瓦', 'GW').replace('％', '%')
    return re.sub(r'(?<=\d),(?=\d{3}(?:\D|$))', '', text)


@dataclass
class Evidence:
    target: str
    source: str
    snapshot: dict
    clauses: list[str] = field(default_factory=list)
    claims: list[dict] = field(default_factory=list)
    anchors: dict[str, dict] = field(default_factory=dict)

    def number(self, key, unit, digits, *, period='2025', anchor=None, row=None, path='snapshot'):
        value = (self.snapshot if row is None else row)[key]
        if type(value) not in (float, int) or not math.isfinite(value):
            raise ValueError(f'{self.target} {period} {key} 缺少可比数据')
        shown = round(value, digits)
        self.claims.append(dict(targetId=self.target, source=self.source, field=f'{path}.{key}',
                                period=period, unit=unit, value=value, displayValue=shown))
        if anchor:
            suffix, label, *override = anchor
            prefix = 'WE' if self.source == WORLD else 'ED'
            aid = f'{prefix}-{self.target}-{suffix}'
            ref = override[0] if override else ('REG-GLB-WORLD' if self.target == 'WRL' else f'REG-GLB-{self.target}')
            self.anchors[aid] = dict(label=label, value=shown, unit=unit, refEntityId=ref)
        return f'{shown:,.{digits}f}'


def _demand(e: Evidence, data: dict) -> None:
    s, t, n = e.snapshot, e.target, e.number
    ytd = s['ytd2026Period']
    m = re.fullmatch(r'2026-01 至 2026-(0[1-9]|1[0-2])', ytd)
    if s['demandYear'] != 2025 or not m:
        raise ValueError('用电量年度或累计统计期不符')
    month = int(m[1])
    period = f'2026年1—{month}月'
    total = n('demandTWh', 'TWh', 1, anchor=('DEM2025', '2025用电总需求(国际可比口径)'))
    label = ytd + '用电同比' + ('（国际可比口径）' if t == 'CHN' else '')
    rate = n('ytd2026YoYPct', '%', 2, period=ytd, anchor=('YTD2026', label))
    if t == 'CHN':
        # The official domestic series is NOT the international series above.
        periods = data['china']['national']['sectoralPeriods']
        for year in ('2025全年', '2026年1—10月'):
            row = _one(periods, 'period', year)
            if not re.match(r'https://www\.nea\.gov\.cn/', row['sourceUrl']):
                raise ValueError('全社会用电量须核对国家能源局原文')
            args = dict(period=year, row=row, path='china.national.sectoralPeriods')
            amount = n('totalYiKWh', '亿千瓦时', 0, **args)
            growth = n('yoyPct', '%', 1, **args)
            head = ('2025年，全国全社会用电量突破十万亿千瓦时。按国家能源局公布数据，全年用电量'
                    if year == '2025全年' else f'{year}，全国全社会用电量')
            e.clauses.append(f'{head}为{amount}亿千瓦时，同比增长{growth}%')
        pc = n('perCapitaKWh', 'kWh/人', 0, anchor=('PC2025', '2025人均用电量'))
        e.clauses.append(f'国际可比序列中，我国2025年用电量为{total} TWh，人均用电量为{pc} kWh，{period}用电量同比增长{rate}%')
        return
    if t in ('WRL', 'USA', 'EU', 'JPN'):
        yoy = n('demandYoYPct', '%', 2)
        if t == 'WRL':
            e.clauses.append(f'2025年全球用电总需求达{total}太瓦时，同比增长{yoy}%')
        else:
            share = n('worldSharePct', '%', 2)
            subject = {'USA': '美国用电总需求达', 'JPN': '日本用电总需求', 'EU': '欧盟27国电力总需求为'}[t]
            basis = '约占全球电力消费的' if t == 'USA' else '占全球电力需求的'
            e.clauses.append(f'2025年{subject}{total} TWh，同比增长{yoy}%，{basis}{share}%')
    else:
        share = n('worldSharePct', '%', 2)
        cagr = n('cagr2020_2025Pct', '%/年', 2, period='2020—2025', anchor=('CAGR20_25', '2020—2025用电年均复合增速'))
        if t == 'IND':
            e.clauses.append(f'2025年印度用电总需求达{total} TWh，占全球比重约{share}%；2020—2025年年均复合增速{cagr}%')
        else:
            e.clauses.append(f'2025年东盟电力总需求达{total} TWh，约占全球的{share}%；2020—2025年用电年均复合增速为{cagr}%')
    if t in ('WRL', 'JPN'):
        amount = n('ytd2026DemandTWh', 'TWh', 1, period=ytd)
        if t == 'JPN':
            e.clauses.append(f'{period}累计用电{amount}太瓦时，同比{rate}%')
        else:
            e.clauses.append(f'{period}全球累计用电需求{amount}太瓦时，同比增长{rate}%')
    elif t == 'IND':
        if s['latestMonth'] != ytd[-7:]:
            raise ValueError('印度单月与累计统计期不衔接')
        monthly = n('latestMonthYoYPct', '%', 2, period=s['latestMonth'])
        e.clauses.append(f'{period}，印度累计用电同比增长{rate}%，{month}月单月同比增长{monthly}%')
    else:
        subject = '，东盟' if t == 'ASEAN' else ''
        e.clauses.append(f'{period}{subject}累计用电同比增长{rate}%')


def _generation(e: Evidence) -> None:
    s, t, n = e.snapshot, e.target, e.number
    if s['capYear'] != 2025 or s['elecYear'] != 2025:
        raise ValueError('发电量或装机年度不符')
    cap = n('totalCapGW', 'GW', 1, anchor=('CAP2025', '2025发电总装机容量'))
    ws = n('windSolarCapGW', 'GW', 1, anchor=('WSCAP2025', '2025风电与光伏合计装机', 'TECH-GEN-SOLAR'))
    clean = n('cleanElecSharePct', '%', 1, anchor=('CLEANSH2025', '2025清洁电源发电量占比', 'TECH-GEN-WIND'))
    place = {'WRL': '全球', 'CHN': '全国', 'USA': '美国', 'EU': '欧盟', 'JPN': '日本', 'IND': '印度', 'ASEAN': '东盟'}[t]
    verb = {'USA': '为', 'JPN': '', 'CHN': ''}.get(t, '达')
    wind = ('其中' if t in ('IND', 'USA', 'JPN') else '') + '风电与光伏合计' + ('' if t == 'WRL' else '装机')
    basis = {'WRL': '清洁电源发电量占比', 'EU': '全年清洁电源发电量占比达', 'CHN': '全年发电量中清洁电力占',
             'JPN': '全年清洁电源发电量占比'}.get(t, '清洁电源发电量占比为')
    e.clauses.extend([f'2025年{place}发电总装机{verb}{cap} GW', f'{wind}{ws} GW', f'{basis}{clean}%'])
    if t in ('CHN', 'EU', 'WRL', 'JPN', 'IND'):
        pair, hydro = n('windSolarElecSharePct', '%', 1), n('hydroElecSharePct', '%', 1)
        if t == 'CHN':
            detail = f'其中风电光伏占{pair}%、水电占{hydro}%'
        elif t == 'IND':
            detail = f'其中风光{pair}%、水电{hydro}%'
        else:
            nuclear = n('nuclearElecSharePct', '%', 1)
            detail = {'EU': f'其中风电光伏、核电、水电分别贡献{pair}%、{nuclear}%和{hydro}%',
                      'WRL': f'其中风电与光伏合计{pair}%、水电{hydro}%、核电{nuclear}%',
                      'JPN': f'其中风电与光伏{pair}%、核电{nuclear}%、水电{hydro}%'}[t]
        e.clauses[-1] += '，' + detail


def _energy(e: Evidence) -> None:
    s, t, n = e.snapshot, e.target, e.number
    period = s['evSharePeriod']
    m = re.fullmatch(r'2026-(0[1-9]|1[0-2]) 累计', period)
    if s['primaryYear'] != 2025 or s['tfecElecYear'] != 2025 or not m:
        raise ValueError('一次能源、电气化率年度或新车累计统计期不符')
    ev_months = f'2026年1—{int(m[1])}月'
    pe = n('totalEnergyTWh', 'TWh', 1, anchor=('PE2025', '2025一次能源消费总量'))
    yoy = n('totalEnergyYoYPct', '%', 2)
    fossil = n('fossilEnergySharePct', '%', 1, anchor=('FOSSIL2025', '2025化石能源占一次能源比重', 'FUEL-COAL-THERMAL'))
    tfec = n('tfecAltPct' if t == 'CHN' else 'tfecElecPct', '%', 2, anchor=('TFEC2025', '2025终端用能电气化率'))
    ev = n('evSharePct', '%', 1, period=period, anchor=('EV2026', ev_months + '新车电动化渗透率', 'TECH-LOAD-EV-FAST'))
    if t == 'CHN':
        if '中电联' not in str(s['tfecAltLabel']):
            raise ValueError('中国终端用能电气化率须采用中电联口径')
        e.clauses = [f'2025年全国一次能源消费总量折合{pe} TWh，同比增长{yoy}%；化石能源占一次能源消费比重为{fossil}%',
                     f'按中电联口径，全国终端用能电气化率达{tfec.rstrip("0").rstrip(".")}%', f'{ev_months}新车电动化率达{ev}%']
    else:
        change = '下降' + yoy[1:] if yoy.startswith('-') else '增长' + yoy
        e.clauses = [f'2025年日本一次能源消费总量为{pe}太瓦时，同比小幅{change}%，化石能源占一次能源比重仍达{fossil}%',
                     f'按终端用能口径统计，2025年日本电气化率达{tfec}%', f'{ev_months}日本纯电及插混新车渗透率仅{ev}%']


def reference(target, domain) -> Evidence | None:
    if (target, domain) not in SCOPE:
        return None
    source = DEMAND if domain == 'demand' else WORLD
    path = ROOT / source
    data = _load(path, path.stat().st_mtime_ns)
    rows = data['global']['economies'] if domain == 'demand' else data['economies']
    e = Evidence(target, source, _one(rows, 'id', target)['snapshot'])
    if domain == 'demand':
        _demand(e, data)
    elif domain == 'generation':
        _generation(e)
    else:
        _energy(e)
    return e


def check_evidence(card: dict) -> tuple[list[str], list[dict]]:
    """Return blocking errors and source locators for the configured clauses only."""
    errors = domestic_errors(card)
    t, d, cid = card.get('targetId'), card.get('domainId'), card.get('cardId')
    if cid == planning_evidence.CARD or (t, d) == ('CHN', 'planning'):
        return planning_evidence.check(card)
    if (t, d) not in SCOPE and cid not in CARD_IDS:
        return errors, []
    if (t, d) not in SCOPE or cid != f'TREND-{t}-{d.upper()}' or card.get('targetName') != NAMES[t]:
        return errors + ['专报编号、研究对象或领域不一致'], []
    try:
        e = reference(t, d)
    except (OSError, TypeError, KeyError, ValueError) as exc:
        return errors + [f'缺少可用底表：{exc}'], []
    for aid, expected in e.anchors.items():
        matches = [a for a in card.get('computedAnchors') or [] if a.get('anchorId') == aid]
        if len(matches) != 1 or any(matches[0].get(k) != v for k, v in expected.items()):
            errors.append(f'{aid} 的对象、指标、统计期、单位或数值与 {e.source} 不符')
    sections = card.get('sections') or {}
    current = _normal(sections.get('currentStatus', ''))
    for clause in e.clauses:
        # A scope qualifier or different unit cannot be glued onto the matched string.
        quoted = r'(?:^|[。；，：])' + re.escape(_normal(clause)) + r'(?=$|[。；，、（])'
        if len(re.findall(quoted, current)) != 1:
            errors.append(f'{t} currentStatus 应按 {e.source} 核对：{clause}')
    if (t, d) == ('JPN', 'energy'):
        # The local planning and fan tables cover generation and electricity
        # demand, not a primary-energy forecast. No quantitative outlook until
        # a comparable primary-energy projection has been sourced and reviewed.
        if re.search(r'[\d一二三四五六七八九十百千万亿]+\s*(?:[万亿]*千瓦时|[太吉兆]瓦时|[TGMK]Wh|EJ|Mtoe|万吨标煤)',
                     sections.get('outlookTrend', ''), re.I):
            errors.append('日本一次能源展望缺少同口径预测依据，不得引用能量点值或区间')
    return errors, e.claims
