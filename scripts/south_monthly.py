"""Dated Southern China research annex. Keep direct, missing and differenced cells separate."""
import csv
import io
import json
import math
import zipfile
from copy import deepcopy
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    from .forecast_replay import read_series
else:
    from forecast_replay import read_series

DATA = Path(__file__).resolve().parents[1] / 'data'
PROVINCES = ('广东', '广西', '云南', '贵州', '海南')
# This is a fixed issue, not a template to relabel with the latest national date.
MONTH, CUM = '2026-10', '2026-01_10'
HOSTS = {'nea':'www.nea.gov.cn', 'gx':'tjj.gxzf.gov.cn', 'csg':'www.csg.cn', 'yn10':'yndrc.yn.gov.cn',
         'yn09':'stats.yn.gov.cn', 'ynPrior09':'stats.yn.gov.cn', 'ynPrior10':'stats.yn.gov.cn'}
EXPECTED = {('广东', CUM):'csg', ('海南', CUM):'csg', ('广西', CUM):'gx', ('广西', MONTH):'gx',
            ('云南', CUM):'yn10', ('云南','2026-01_09'):'yn09', ('云南','2025-01_10'):'ynPrior10',
            ('云南','2025-01_09'):'ynPrior09'}


def load_inputs():
    return json.loads((DATA / 'econ/south-monthly-sources.json').read_text('utf8'))


def num(x):
    return type(x) in (float, int) and math.isfinite(x)


def require(ok, msg):
    if not ok:
        raise ValueError('南方月度研究：' + msg)


def aggregate(rows, period):
    """Only comparable prior-year quantities qualify, not bases inferred from rounded rates."""
    if len(rows) != 5 or {r.get('province') for r in rows} != set(PROVINCES):
        return None
    changes, base = {}, 0
    for row in rows:
        obs = row.get('monthly') or {}
        x, b = obs.get('value'), obs.get('base')
        if (obs.get('periodId') != period or obs.get('kind') != 'direct'
                or not num(x) or not num(b) or b <= 0 or x < 0):
            return None
        changes[row['province']] = x - b
        base += b
    return {'value':base+sum(changes.values()), 'base':base, 'yoy':sum(changes.values())*100/base,
            'pull':{p:v*100/base for p,v in changes.items()}}


def validate_inputs(src):
    require((src['period'],src['unit'],src['indicator']) == (MONTH,'亿千瓦时','全社会用电量'), '指标、单位或统计期不符')
    sources = src['sources']
    for key, host in HOSTS.items():
        item = sources[key]
        u = urlsplit(item['url'])
        require(u.hostname == host and u.scheme in ('http','https') and len(u.path)>12
                and item['title'] and date.fromisoformat(item['date']) <= date.fromisoformat(src['asOf']), key+' 来源或日期不符')
    for k,path in [('gd','assets/lab-series/points/S5108119.csv'),('hn','assets/lab-series/points/M6310014.csv'),
                   ('weather','data/weather/monthly-degree-days.csv'),('monitor','data/econ/power-economy-monitor.json')]:
        require(sources[k]['url']=='./'+path,k+' 序列不符')
    region = src['region']
    require((region['periodId'],region['scope'],region['source'])==(CUM,'南方电网经营区','csg')
            and num(region['yoy']) and region['yoy'] > -100, '经营区不能用单月代替累计')
    sectors = region['sectors']
    require([s['name'] for s in sectors]==['第一产业','第二产业','第三产业','城乡居民']
            and all(num(s['yoy']) and s['yoy']>-100 and num(s['share']) and 0<=s['share']<=100 for s in sectors)
            and abs(sum(s['share'] for s in sectors)-100)<0.21 and num(sectors[2].get('contribution')), '分项统计口径不符')
    obs = {}
    for r in src['observations']:
        key = r['province'], r['periodId']
        require(key not in obs and EXPECTED.get(key)==r['source'] and num(r['yoy']) and r['yoy'] > -100, '省区、期间或同比不符')
        if r['source'] != 'csg':
            require(num(r.get('value')) and r['value'] > 0, '缺少有效电量')
        else:
            require('value' not in r, '经营区报道未给出该省电量')
        require(sources[r['source']]['date'][:7] > r['periodId'].replace('-01_', '-'), '发布日期早于统计期结束')
        obs[key] = r
    require(obs.keys()==EXPECTED.keys(), '缺少本期归档记录')
    gx = obs['广西',MONTH]
    require(all(num(gx.get(k)) and gx[k]>=0 for k in ('industrial','services')) and
            all(num(gx.get(k)) and gx[k]>-100 for k in ('industrialYoy','servicesYoy')) and
            0 < gx['industrial']+gx['services'] <= gx['value'] < obs['广西',CUM]['value'], '广西当月和累计不符')
    gd = obs['广东',CUM]
    require(num(gd.get('contribution')) and num(gd.get('share')) and 0<=gd['share']<=100, '广东占比或增量贡献待核')
    return obs


def industrial_reference(province):
    """The value-added rate is not the provincial industrial electricity rate."""
    code = dict(zip(PROVINCES, ('M0004462','M0004465','M0004480','M0004477','M0004468')))[province]
    package = 'batch-3-01.zip' if province=='广东' else 'batch-3-02.zip'
    with zipfile.ZipFile(DATA/'lab-series'/package) as z:
        text = z.read(code+'.csv').decode('utf-8-sig')
    matches = [r for r in csv.DictReader(io.StringIO(text)) if r['统计日期'][:7]==MONTH]
    require(len(matches)==1, province+' 工业增加值缺失或重复')
    r = matches[0]
    require(r['单位']=='%' and r['指标代码']==code and r['指标名称']==province+':工业增加值:可比价:规模以上工业企业:当月同比',
            province+' 规上工业增加值口径不符')
    return code, float(r['数值'])


def weather_pairs():
    with (DATA/'weather/monthly-degree-days.csv').open(encoding='utf-8-sig') as f:
        data = [r for r in csv.DictReader(f) if r['group']=='south_load' and r['year_month'] in ('2025-10', MONTH)]
    pairs = {}
    for p in PROVINCES:
        rows = sorted([r for r in data if r['province']==p],key=lambda r:r['year_month'])
        if (len(rows)!=2 or [r['year_month'] for r in rows]!=['2025-10',MONTH] or rows[0]['station_id'] != rows[1]['station_id']
                or any(r['observed_days']!='31' or not r['cdd24'] for r in rows)):
            continue
        a,b = (float(r['cdd24']) for r in rows)
        if all(num(x) and x>=0 for x in (a,b)):
            pairs[p] = dict(city=rows[0]['station_name'],current=b,prior=a,delta=round(b-a,1))
    return pairs


def compile_study(monitor, src=None):
    src = load_inputs() if src is None else src
    obs = validate_inputs(src)
    t = monitor['monthlyMainTable']
    national = {}
    for pid, freq in [(MONTH,'monthly'),(CUM,'cumulative')]:
        matches = [r for r in t['periods'] if r['periodId']==pid]
        require(len(matches)==1 and matches[0]['periodType']==freq, pid+' 全国记录缺失或重复')
        n = matches[0]
        require(n['sourceUrl']==src['sources']['nea']['url'] and n['publishDate']==src['sources']['nea']['date']
                and num(n['totalYiKWh']) and num(n['totalYoYPct']), pid+' 国家能源局原发记录不符')
        national[freq] = dict(value=n['totalYiKWh'],yoy=n['totalYoYPct'])
    region = deepcopy(src['region'])
    # Reported shares are current-period shares. Convert to previous-year weights before multiplication.
    for s in region['sectors']:
        s['pull'] = round(s['share']*(1+region['yoy']/100)*s['yoy']/(100+s['yoy']), 4)
    residual = round(region['yoy']-sum(s['pull'] for s in region['sectors']),4)
    require(abs(residual)<0.15, '分项与总量差异需复核')
    sectors = region['sectors']
    require(region['yoy']>national['cumulative']['yoy'] and region['yoy']>0 and
            sectors[1]['pull']>region['yoy']/2 and sectors[2]['yoy']>region['yoy'] and
            all(sectors[1]['pull']>s['pull'] for i,s in enumerate(sectors) if i!=1) and
            all(sectors[2]['yoy']>s['yoy'] for i,s in enumerate(sectors) if i!=2),
            '经营区增速、分项增速排序或行业拉动方向改变，需重审本期判断')
    current = round(obs['云南',CUM]['value']-obs['云南','2026-01_09']['value'],2)
    prior = round(obs['云南','2025-01_10']['value']-obs['云南','2025-01_09']['value'],2)
    require(current>=0 and prior>0, '云南累计差分无有效基数')
    delta = dict(kind='derived',value=current,base=prior,yoy=round((current/prior-1)*100,2),
                 inputs=[obs['云南',pid] for pid in (CUM,'2026-01_09','2025-01_10','2025-01_09')])
    weather, rows = weather_pairs(), []
    sources = deepcopy(src['sources'])
    for p in PROVINCES:
        hits = [r for r in t['southernProvincesLatest'] if r['province']==p and r['period']==MONTH]
        require(len(hits)==1, p+' 主表同月记录缺失或重复')
        row = hits[0]
        month = None
        if p in ('广东','海南'):
            code = 'S5108119' if p=='广东' else 'M6310014'
            series = read_series(code)
            x,b = series.get(MONTH),series.get('2025-10')
            require(num(x) and x>=0 and num(b) and b>0, p+' 月度原始序列无可比基数')
            month = dict(kind='direct',source='gd' if p=='广东' else 'hn',periodId=MONTH,
                         value=round(x,2),base=round(b,2),increment=round(x-b,2),yoy=round(100*(x/b-1),2))
        elif p=='广西':
            month = dict(obs[p,MONTH],kind='preliminary')
        values = row['wholeSocietyYiKWh'],row['wholeSocietyYoYPct']
        require(values == ((month['value'],month['yoy']) if month else ('未发布','未发布')),p+' 主表与来源不符')
        ind_code, ind = industrial_reference(p)
        require(num(row['indVaYoYPct']) and ind==row['indVaYoYPct'] and ind_code in row['seriesCode'].split(' / '),
                p+' 规上工业增加值与当月同比序列不符')
        if p=='广西':
            require(ind<0<month['industrialYoy'] and month['servicesYoy']>0, '广西用电与工业对照需重审')
        sources[ind_code] = dict(title=p+'规上工业增加值当月同比 · '+ind_code, url='./assets/lab-series/points/'+ind_code+'.csv')
        rows.append(dict(province=p,monthly=month,ytd=obs.get((p,CUM)),ind=ind,indSource=ind_code,
                         weather=weather.get(p),codes=row['seriesCode'],tool=row['toolHref']))
    gap = round(region['yoy']-national['cumulative']['yoy'],2)
    coverage = sum(bool(r['monthly']) for r in rows)
    return dict(period=MONTH,asOf=src['asOf'],national=national,region=region,rows=rows,coverage=coverage,
                delta=delta,gap=gap,aggregate=aggregate(rows,MONTH),residual=residual,sources=sources)


def excerpts(study):
    region = study['region']
    cn = study['national']['cumulative']
    m = [f"{r['province']}{r['monthly']['value']:g}亿千瓦时（同比{r['monthly']['yoy']:+g}%）" for r in study['rows'] if r['monthly']]
    y = [f"{r['province']}{r['ytd']['yoy']:+g}%" for r in study['rows'] if r['ytd']]
    return (f"{study['period']}当月全社会用电量及同比：本表有{study['coverage']}/5省区同期数据。云南、贵州缺单月直接记录，不能计算五省区整体同比。"
            + '；'.join(m) + '。广西为初步数据，云南累计差分不纳入。',
            f"{region['periodId']}累计：南方电网经营区全社会用电同比增长{region['yoy']:g}%，全国增长{cn['yoy']:g}%，相差{study['gap']:+g}个百分点。"
            '经营区直接发布，不是五省区加总，未列区域累计电量。'+ '；'.join(y) + '；贵州待补。来源：南方电网报、国家能源局及桂滇统计部门。')
