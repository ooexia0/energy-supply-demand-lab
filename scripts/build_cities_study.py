"""Join 27 south China weather series with strictly pre-month training inputs."""
import argparse
import calendar
import csv
import json
import math
from pathlib import Path

from build_batch6_assets import (ROOT, OUT_DIR, OUT_JSON, load_era5_monthly, shift_ym,
                                 cny_month_weight)
from build_monthly_study import DEMAND, GROUP, ASOF, read_observations, fixed

WEATHER=ROOT/'data/weather'
DEST=OUT_DIR/'cities-study.json'
MONTHS=[shift_ym('2009-01',i) for i in range(215)]
FWD=[shift_ym(ASOF,i) for i in range(1,15) if i!=3]  # Jan-Feb combined


def read(name):
    with (WEATHER/name).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))


def sites():
    places=read('south-city-weights.csv')
    local=load_era5_monthly(through=MONTHS[-1])
    selected={(r['region'],r['city']) for r in places if not r['station']}
    obs={}
    for r in read('south-city-monthly.csv'):
        k=(r['region'],r['city'])
        if k not in selected or r['ym'] in obs.setdefault(k,{}):
            raise ValueError('城市资料重复或未登记 '+str(k))
        obs[k][r['ym']]=dict(days=int(r['days']),tMean=float(r['temperature']),
                              cdd24=float(r['cdd24']),hdd18=float(r['hdd18']))
    if len(places)!=27 or len({r['city'] for r in places})!=27 or len(selected)!=19:
        raise ValueError('气象站数量异常')
    if set(obs)!=selected or any(list(v)!=MONTHS for v in obs.values()):
        raise ValueError('补录城市存在缺月或乱序')
    result={k:[] for k in GROUP}
    for p in places:
        city,key=p['city'],p['region']
        src=local[p['station']] if p['station'] else obs[key,city]
        values=[]
        for t in MONTHS:
            q=src[t]
            n=calendar.monthrange(int(t[:4]),int(t[5:]))[1]
            a,c,h=q['tMean'],q['cdd24'],q['hdd18']
            if not (q['days']==n and -25<a<45 and 0<=c<=21*n and 0<=h<=43*n and
                    c>=n*(a-24)-.26 and h>=n*(18-a)-.26):
                raise ValueError(f'{city} {t} 温度、日数或度日不一致')
            values.append([a,c,h])
        result[key].append(dict(name=city,area=p['area'],people=int(p['people']),
            lat=float(p['lat']),lon=float(p['lon']),station=p['station'],dd=values))
    for key,items in result.items():
        meta=[r for r in places if r['region']==key]
        if not all(x['people']>0 for x in items) or len({(r['census'],r['source'],r['province_total']) for r in meta})!=1:
            raise ValueError('人口口径不一致 '+key)
    return result,{r['region']:r for r in places}


def records(power,bench):
    # Compute only the non-weather part of each training record. The browser re-estimates
    # all weather slopes when weights change. Years 2020-22 are excluded from fitting.
    keys=sorted(t for t,v in power.items() if v>0)
    rows=[]
    original={r['ym']:r for r in bench['backtestFullSeries']}
    for t in keys:
        if t<'2010' or '2020'<=t<'2023' or shift_ym(t,-12) not in power:
            continue
        recent=[k for k in keys if k<t and shift_ym(k,-12) in power][-6:]
        if len(recent)<3:
            continue
        ref=shift_ym(t,-12)
        g=math.fsum(power[k] for k in recent)/math.fsum(power[shift_ym(k,-12)] for k in recent)
        trend=round(power[ref],2)*g
        row=dict(ym=t,a=round(power[t],2),trend=trend,resid=power[t]/(power[ref]*g)-1,
                 cal=round(cny_month_weight(t)-cny_month_weight(ref),3))
        if t>='2023':
            q=original[t]
            if abs(q['predTrend']-trend)>.000001 or q['actual']!=row['a'] or q['trendMonths']!=recent:
                raise ValueError('趋势与单城回测不一致 '+t)
            row.update(platform=q['predNormal'],replay=q['predWeatherCal'],refs=recent)
        rows.append(row)
    if len(rows)!=bench['fittedParams']['fitSampleMonths'] or len(original)!=38:
        raise ValueError('与平台训练期不一致')
    return rows


def build():
    if ASOF!='2026-10' or MONTHS[-1]!='2026-11':
        raise ValueError('请同步更新滚动检验与已知天气窗口')
    demand=json.loads(DEMAND.read_bytes())['china']
    bench={q['id']:q for q in json.loads(OUT_JSON.read_bytes())['regionsShortTerm']}
    obs=read_observations()
    groups,meta=sites()
    areas=[]
    for key,series in groups.items():
        p=next(r for r in demand['provinces'] if str(r['code'])==GROUP[key][0])
        r=bench[key]
        if r['station']!=series[0]['station'] or r['latestObservedYm']!=ASOF:
            raise ValueError('首站或电量时点有误')
        power={d:v for d,v in zip(demand['monthlyPeriods2006_2023'],p['monthly2006_2023'])
               if v and v>0 and d not in ('2023-01','2023-02')}
        power.update({m:fixed(v) for m,(v,_) in obs[key].items() if v is not None})
        def base(t):
            a,b=obs[key].get(shift_ym(t,-12),(None,None))
            return float(a or b) if b else None
        fwd=[dict(ym=t,base=base(t),cal=round(cny_month_weight(t)-cny_month_weight(shift_ym(t,-12)),3))
             for t in FWD]
        areas.append(dict(id=key,name=r['name'],sites=series,people=int(meta[key]['province_total']),
            source=meta[key]['source'],census=meta[key]['census'],power=GROUP[key][1:3],
            records=records(power,r),future=fwd,ytd=float(obs[key][ASOF][1]),prev=float(obs[key]['2025-12'][1])))
    out=dict(asOf=ASOF,metStart=MONTHS[0],metEnd=MONTHS[-1],regions=areas)
    DEST.write_bytes((json.dumps(out,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n').encode('utf8'))
    print('多城市气温',len(areas),'省区',sum(len(a['sites']) for a in areas),'个代表点，每点',len(MONTHS),'个月。')


def preview():
    css='\n'.join((ROOT/f).read_text('utf8') for f in ['monthly-study.css','cities-study.css'])
    js='\n'.join((ROOT/f).read_text('utf8') for f in ['cities-core.js','cities-study.js'])
    data=DEST.read_text('utf8').replace('<',r'\u003c')
    html="""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>多城市气温加权与用电预测择优 · 能源电力供需实验室</title>
<style>body{background:#f2f6f6;margin:0}main{max-width:1210px;margin:auto;padding:clamp(8px,2.6vw,36px)}
@media print{main{padding:0}}</style><style>"""+css+"</style></head><body><main></main>\n<script>"+js.replace("</script",r"<\/script")+"\nCitiesStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/'docs/branch1-cities.html').write_bytes(html.encode('utf8'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
