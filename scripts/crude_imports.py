"""Reconcile the October oil bulletin with a sum of monthly observations, without splicing vintages."""
import csv
import io
import math
import zipfile
from pathlib import Path

SOURCES = {
    'customs-oct': 'http://english.customs.gov.cn/Statics/85cbe49c-31c8-498b-8394-8528daea0a73.html',
    'customs-sep': 'http://english.customs.gov.cn/Statics/6192bee0-d609-4238-94f9-9f901428b1ef.html',
}


def monthly_rows():
    with zipfile.ZipFile(Path(__file__).resolve().parents[1]/'data/lab-series/batch-1-01.zip') as archive:
        text = archive.read('S0027235.csv').decode('utf-8-sig')
    return list(csv.DictReader(io.StringIO(text)))


def reconcile(rows=None):
    required = {f'{year}-{i:02d}' for year in (2025,2026) for i in range(1,11)}
    values = {}
    for r in monthly_rows() if rows is None else rows:
        m = r['统计日期'][:7]
        if m not in required:
            continue
        if (m in values or r['指标代码']!='S0027235' or r['单位']!='万吨'
                or r['指标名称']!='中国:进口数量:原油:当月值'):
            raise ValueError('原油月序列重复、范围或单位错误：'+m)
        v = float(r['数值'])
        if not math.isfinite(v) or v<0:
            raise ValueError('无效原油月观测：'+m)
        values[m] = v
    if values.keys()!=required:
        raise ValueError('缺少同年同月原油进口值，不能按零处理')
    total = lambda y,n: round(math.fsum(values[f'{y}-{i:02d}'] for i in range(1,n+1)), 4)
    raw, prior = total(2026,10),total(2025,10)
    if prior<=0:
        raise ValueError('上年同期进口基数无效')
    # Crude petroleum oils, Quantity (10,000 Tons), USD editions dated 2026-10-15 and 2026-11-10.
    oct_total, oct_prior, sep_total, current = 39989.5,47094.0,35796.9,4193.8
    return dict(period='2026-01_10',published=oct_total,prior=oct_prior,yoy=round(100*(oct_total/oct_prior-1),1),
                month=current,series=raw,seriesPrior=prior,seriesYoy=round(100*(raw/prior-1),1),
                delta=round(raw-oct_total,4),throughSeptember=round(total(2026,9)-sep_total,4),
                october=round(values['2026-10']-current,4),vintage=round(sep_total+current-oct_total,4),
                priorDelta=round(prior-oct_prior,4),url=SOURCES['customs-oct'])


def explanation(c):
    return (f"2026年1—10月海关总署公布的原油进口量为{c['published']:,.1f}万吨，同比下降{abs(c['yoy']):g}%[customs-oct]。"
            f"站内月值合计{c['series']:,g}万吨，同比{c['seriesYoy']:+g}%，本期和上年同期分别比公报高{c['delta']:g}万和{c['priorDelta']:g}万吨[oil-monthly]。"
            f"本期差额中，前九个月月值之和比9月公报累计数高{c['throughSeptember']:g}万吨[customs-sep]，10月单月相差{c['october']:g}万吨；"
            f"9月公报累计数加10月单月数比10月公报累计数高{c['vintage']:g}万吨。差异并非单月取整就能解释，具体修订批次待核。")


def fuel_price_comparison():
    """Compare two monthly arithmetic means, never a weekly quote with a monthly mean."""
    changes = []
    series = [('batch-2-03.zip','S5122457',16,21),('batch-1-02.zip','S5134474',3,4)]
    for package,code,n_feb,n_nov in series:
        with zipfile.ZipFile(Path(__file__).resolve().parents[1]/'data/lab-series'/package) as archive:
            text = archive.read(code+'.csv').decode('utf-8-sig')
        months = {'2026-02':{},'2026-11':{}}
        for row in csv.DictReader(io.StringIO(text)):
            date = row['统计日期']
            quotes = months.get(date[:7])
            if quotes is None:
                continue
            value = float(row['数值'])
            if (date in quotes or not math.isfinite(value) or value<=0 or
                    row['单位']!='元/吨' or row['指标代码']!=code):
                raise ValueError('燃料报价日期、数值或口径异常：'+code)
            quotes[date] = value
        if tuple(map(len,months.values()))!=(n_feb,n_nov):
            raise ValueError('燃料报价期数发生变化，需复核：'+code)
        feb,nov = [math.fsum(q.values())/len(q) for q in months.values()]
        changes.append(100*(nov/feb-1))
    return (f'按站内各月报价的算术平均值，11月广州LNG到货价、广州港进口动力煤到岸价分别比2月上涨'
            f'{changes[0]:.1f}%和{changes[1]:.1f}%[wind-lng][wind-coal]。下方成本试算另用12月4日气价和11月27日煤价。')


def validate_topic(topic):
    c = reconcile()
    if [s['text'] for s in topic['chain'] if s['stage']=='国内燃料'] != [fuel_price_comparison()]:
        raise ValueError('专题需按同频率复核气、煤价格涨幅')
    links = {r['id']:r.get('url') for r in topic['sources']}
    if (not all(links.get(k)==u for k,u in SOURCES.items()) or
            not any(explanation(c) in section['paras'] for section in topic['sections'])):
        raise ValueError('原油进口同期数据或原发依据已变，请复核月值与累计差异后重编专题')
    return c
