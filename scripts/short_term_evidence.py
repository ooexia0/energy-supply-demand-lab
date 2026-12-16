"""Local inputs for the 10 Dec 2026 short-term issue, corrected 13 Dec.

Periods are part of the issue, not the last element of a rolling file. Published
rates, arithmetic comparisons and unavailable cells must remain distinguishable.
No source is fetched, and no historical release or approval is registered here.
"""
from __future__ import annotations

import csv
import io
import json
import math
import zipfile
from datetime import date
from pathlib import Path

if __package__:
    from . import crude_imports, south_monthly
    from .electricity_demand_data import URL_EMBER_MONTHLY, internet_service_observations
else:
    import crude_imports
    import south_monthly
    from electricity_demand_data import URL_EMBER_MONTHLY, internet_service_observations

ROOT = Path(__file__).resolve().parents[1]
ORIGINAL_DATE, CORRECTION_DATE = '2026-12-10', '2026-12-13'
MONTH, PRIOR, CUM = '2026-10', '2025-10', '2026-01_10'
GEN_SOURCE = 'https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_monthly.csv'
PROVINCES = {
    '南方五省区': {'广东':'44', '广西':'45', '云南':'53', '贵州':'52', '海南':'46'},
    '华东五省市': {'上海':'31', '江苏':'32', '浙江':'33', '安徽':'34', '福建':'35'},
    '华北西北七省区': {'内蒙古':'15', '山西':'14', '陕西':'61', '甘肃':'62', '青海':'63', '宁夏':'64', '新疆':'65'},
}


def read_json(path):
    return json.loads((ROOT / path).read_text(encoding='utf8'))


def require(ok, message):
    if not ok:
        raise ValueError('短期专报：' + message)


def one(rows, **fields):
    matches = [row for row in rows if all(row.get(k) == v for k, v in fields.items())]
    require(len(matches) == 1, f'记录缺失或重复：{fields}')
    return matches[0]


def numeric(value, field, minimum=0):
    require(type(value) in (int, float) and math.isfinite(value) and value >= minimum,
            f'{field} 无效，不能以零代替缺报')
    return value


def source(title, url, when, date_type='发布日期'):
    # Do not invent a publication date for an observation, download or local compilation.
    stamp = date.fromisoformat(when + '-01' if len(when) == 7 else when)
    require(stamp <= date.fromisoformat(CORRECTION_DATE) and title and url, f'{title} 来源不全或越期')
    return dict(title=title, url=url, date=when, dateType=date_type)


def at(periods, values, period, field, minimum=0):
    require(periods.count(period) == 1 and len(values) == len(periods), f'{field} 缺期、重复或错列：{period}')
    return numeric(values[periods.index(period)], field, minimum)


def provincial_generation(doc):
    monthly = doc['frequencies']['monthly']
    require(doc['unit'] == '亿千瓦时' and monthly['raw'] == GEN_SOURCE, '分省发电量单位或来源不符')
    periods, metrics = monthly['periods'], monthly['metrics']
    out = {}
    for group, members in PROVINCES.items():
        for name, code in members.items():
            cells = {}
            for key in ('total', 'hydro', 'wind', 'solar', 'coalpower'):
                values = metrics[key].get(code, [])
                cells[key] = at(periods, values, MONTH, name+key)
                cells[key+'Prior'] = at(periods, values, PRIOR, name+key)
            for suffix in ('', 'Prior'):
                total = cells['total'+suffix]
                cells['windSolar'+suffix] = round(cells['wind'+suffix] + cells['solar'+suffix], 2)
                require(total > 0 and all(cells[k+suffix] <= total for k in ('hydro', 'coalpower', 'windSolar')),
                        name+' 发电总量或分项不符')
            out[name] = cells
        # Add the original quantities, not province-level rounded growth rates or netImport2025.
        out[group] = {k: round(math.fsum(out[n][k] for n in members), 2) for k in cells}
    for cells in out.values():
        for key in ('total', 'hydro', 'windSolar', 'coalpower'):
            cells[key+'Delta'] = round(cells[key] - cells[key+'Prior'], 2)
        cells['change'] = round(100 * cells['totalDelta'] / cells['totalPrior'], 2)
    return out


def international_demand(doc):
    out = {}
    # Different release lags: never call the collection a common October or Q4 total.
    for code, name, period in (
        ('USA', '美国', MONTH), ('EU', '欧盟27国', '2026-11'), ('DEU', '德国', '2026-11'),
        ('FRA', '法国', '2026-11'), ('GBR', '英国', MONTH), ('JPN', '日本', MONTH), ('IND', '印度', '2026-09'),
        ('VNM', '越南', MONTH), ('MYS', '马来西亚', MONTH), ('SGP', '新加坡', '2026-08'),
    ):
        ec = one(doc['global']['economies'], id=code)
        require(ec['name'] == name, code+' 经济体不符')
        m = ec['monthly']
        out[code] = dict(name=name, period=period,
                         value=at(m['periods'], m['demand'], period, code+'总需求'),
                         yoy=at(m['periods'], m['yoyPct'], period, code+'需求同比', -100))
    return out


def fuel_prices(doc):
    out = {}
    for code, name, region, unit in (
        ('intl-henry', 'Henry Hub 天然气现货价', '全球', '美元/百万英热单位'),
        ('intl-gas-eu', '欧洲天然气基准价（TTF）', '欧洲', '美元/百万英热单位'),
        ('intl-lng-jp', '日本 LNG 进口到岸均价', '东亚', '美元/百万英热单位'),
        ('intl-coal-au', '澳大利亚动力煤基准价', '全球', '美元/吨'),
    ):
        s = one(doc['series'], id=code)
        require((s['kind'], s['frequency'], s['name'], s['region'], s['unit']) == ('price', '月度', name, region, unit),
                code+' 价格品种、地区、单位或频率不符')
        point = one(s['points'], period='2026-11')
        url = point.get('url') or s['sourceUrl']
        require(url.startswith('https://www.eia.gov/' if code == 'intl-henry' else 'https://thedocs.worldbank.org/'),
                code+' 价格原表不符')
        out[code] = dict(value=numeric(point['value'], code), unit=unit, url=url, name=name)
    return out


def local_fuel():
    """Quote arithmetic means, not the last quote, weighted procurement cost or electricity price."""
    out = {}
    for package, code, name, counts in (
        ('batch-2-03.zip', 'S5122457', '中国:广东:广州:到货价:液化天然气', (16,21)),
        ('batch-1-02.zip', 'S5134474', '中国:广州港:到岸价:进口动力煤(Q5500)', (3,4)),
    ):
        with zipfile.ZipFile(ROOT/'data/lab-series'/package) as z:
            text = z.read(code+'.csv').decode('utf-8-sig')
        groups = {'2026-02': {}, '2026-11': {}}
        for row in csv.DictReader(io.StringIO(text)):
            stamp = row['统计日期']
            quotes = groups.get(stamp[:7])
            if quotes is None:
                continue
            date.fromisoformat(stamp)
            require(stamp not in quotes and (row['指标代码'], row['指标名称'], row['单位']) == (code, name, '元/吨'),
                    code+' 报价重复或品种、单位不符')
            quotes[stamp] = numeric(float(row['数值']), code)
            require(quotes[stamp] > 0, code+' 报价非正')
        require(tuple(map(len, groups.values())) == counts, code+' 期次变化，需重审月均价')
        feb, nov = [math.fsum(q.values()) / len(q) for q in groups.values()]
        out[code] = dict(value=round(nov, 1), change=round(100 * (nov/feb - 1), 1),
                         n=counts[1], baseN=counts[0], last=max(groups['2026-11']))
    return out


def national(monitor, study, sources):
    table = monitor['monthlyMainTable']['periods']
    month = one(table, periodId=MONTH)
    sectors = {}
    for key, name in [('secondary','第二产业合计'), ('tertiary','第三产业合计'), ('residential','城乡居民生活')]:
        s = one(month['sectors'], id=key)
        require((s['status'], s['label']) == ('published', name), name+' 口径错误')
        sectors[key] = numeric(s['yoyPct'], name, -100)
    digital_series = one(monitor['emergingSubsectorsTable']['subsectors'], id='EMERG-05')
    require(digital_series['name'].startswith('互联网数据服务'), '行业代码或名称不符')
    digital = internet_service_observations(monitor, MONTH)
    require([r['periodId'] for r in digital] == [MONTH, CUM] and
            all(r.get('sourceUrl') == sources['nea']['url'] for r in digital), '互联网数据服务单月、累计不可替代')
    with (ROOT/'data/energy-statistics.csv').open(encoding='utf-8-sig') as f:
        rows = [r for r in csv.DictReader(f) if r['统计期'] == MONTH and r['地区'] == '全国']
    gen = one(rows, 指标='规模以上工业发电量')
    require(gen['单位'] == '亿千瓦时' and gen['原始发布机构'] == '国家统计局'
            and float(gen['当月值']) == month['nbsGenYiKWh'] and float(gen['同比(%)']) == month['nbsGenYoYPct'],
            '全国规上工业发电量与监测表不符')
    sources['nbs'] = source('国家统计局｜10月规模以上工业能源生产', gen['原始发布网址'], gen['发布日期'])
    oil = crude_imports.reconcile()
    require(oil['period'] == CUM and oil['delta'] > 0 and oil['yoy'] < 0, '原油进口累计比较需重审')
    topic = one(read_json('data/hotspots.json')['topics'], id='hormuz-2026')
    release = one(topic['sources'], id='customs-oct')
    require(release['url'] == oil['url'], '海关总署10月公报链接不符')
    sources['customs'] = source('海关总署｜'+release['title'], release['url'], release['date'])
    sources['oilSeries'] = source('站内原油进口量月值 S0027235', './assets/lab-series/points/S0027235.csv', MONTH, '统计截止月')
    return dict(**study['national'], sectors=sectors, digital=digital, oil=oil,
                generation=month['nbsGenYiKWh'], generationYoy=month['nbsGenYoYPct'])


def weather(monitor):
    require(read_json('data/weather/latest.json')['climatologyBaseline'].startswith('1991-2020'), '气象距平基期变化，需重审')
    with (ROOT/'data/weather/monthly-degree-days.csv').open(encoding='utf-8-sig') as f:
        rows = [r for r in csv.DictReader(f) if r['year_month'] in (PRIOR, MONTH)]
    climate = one(monitor['monthlyMainTable']['periods'], periodId=MONTH)['climateCoupling']
    hydro = {}
    for sid, name in [('lancang','景洪'), ('jinsha','攀枝花'), ('hongshui','天生桥/百色'), ('wujiang','构皮滩/遵义')]:
        station = 'basin_'+sid
        r = one(rows, station_id=station, year_month=MONTH)
        reference = one(climate['hydroBasins'], stationId=station)
        anom = numeric(float(r['precip_anom_pct']), station, -100)
        require(r['group'] == 'hydro_basin' and name in r['station_name'] and r['observed_days'] == '31'
                and anom == reference['precipAnomPct'] and float(r['precip_mm']) == reference['precipMm'],
                station+' 控制区、降水或距平与月表不符')
        hydro[sid] = anom
    stations = None
    for period, key in ((PRIOR, 'priorYear'), (MONTH, 'current')):
        points = [r for r in rows if r['year_month'] == period and r['group'] in ('south_load', 'national_load')]
        ids = {r['station_id'] for r in points}
        require(len(ids) == len(points) == climate[key]['stations'] == 10 and (stations is None or stations == ids)
                and all(r['observed_days'] == '31' for r in points), period+' 气象样本缺日、缺站或重复')
        stations = ids
        for metric in ('cdd24', 'hdd18'):
            avg = round(sum(numeric(float(r[metric]), metric) for r in points)/len(points), 1)
            require(avg == climate[key][metric], period+metric+' 与月表不符')
    return dict(hydro=hydro, now=climate['current'], prior=climate['priorYear'])


def load_anchors():
    monitor = read_json('data/econ/power-economy-monitor.json')
    study = south_monthly.compile_study(monitor)
    provinces = {r['province']:r for r in study['rows']}
    require(study['asOf'] == CORRECTION_DATE and study['period'] == MONTH and study['coverage'] == 3
            and study['aggregate'] is None and provinces['云南']['monthly'] is None
            and provinces['贵州']['monthly'] is None and provinces['贵州']['ytd'] is None,
            '单月覆盖或经营区范围发生变化，请按期重审')
    sources = {}
    for key, r in study['sources'].items():
        sources[key] = source(r['title'], r['url'], r.get('date', MONTH), '发布日期' if r.get('date') else '统计月（非发布日期）')
    sources['weatherApi'] = source('Open-Meteo｜历史气象再分析资料（代表点）',
                                   'https://open-meteo.com/en/docs/historical-weather-api', MONTH, '统计月（非发布日期）')
    sources['gen'] = source('Ember｜中国分省月度发电量原表', GEN_SOURCE, MONTH, '统计月（非发布日期）')
    # An unrelated update to the live file must not redate an old issue.
    world = international_demand(read_json('assets/public-data/electricity-demand.json'))
    sources['world'] = source('Ember｜全球月度电力需求原表', URL_EMBER_MONTHLY,
                              max(r['period'] for r in world.values()), '所引统计截止月（各经济体不同，非原发日）')
    sources['annex'] = source('南方五省区月度资料及缺项说明', './data/econ/south-monthly-sources.json', study['asOf'], '站内整理日')
    cn = national(monitor, study, sources)
    gen = provincial_generation(read_json('assets/public-data/generation.json'))
    prices = fuel_prices(read_json('data/energy.json'))
    for key, p in prices.items():
        sources[key] = source(p['name']+'｜'+('美国能源信息署' if key == 'intl-henry' else '世界银行'),
                              p['url'], '2026-11', '月均价统计月（非发布日期）')
    local = local_fuel()
    for key, name in [('S5122457','广州液化天然气到货价'), ('S5134474','广州港进口动力煤到岸价')]:
        sources[key] = source(name+' '+key, './assets/lab-series/points/'+key+'.csv', local[key]['last'], '11月最后报价日（非月均价）')
    return dict(cn=cn, south=study, provinces=provinces, gen=gen, weather=weather(monitor),
                world=world, prices=prices, local=local, sources=sources)
