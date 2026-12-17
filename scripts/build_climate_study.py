"""Reproducible inputs for the climate study. The published forecast remains a separate reference."""
import argparse
import calendar
import csv
import json
import math
import subprocess
from build_batch6_assets import (ROOT, OUT_DIR, OUT_JSON, load_era5_monthly, run_rolling_forecast_backtest,
                                 shift_ym, cny_month_weight, CNY_DATES)
from build_monthly_study import DEMAND, GROUP, read_observations, fixed
from build_national_study import STATIONS, old_data, ASOF

DEST=OUT_DIR/'climate-study.json'
DATES=[shift_ym('2022-07',i) for i in range(52) if shift_ym('2022-07',i)[5:]>'02']
WEATHER=[shift_ym('1991-01',i) for i in range(431)]  # through Nov 2026 only
# 2021 lower half. December is annual minus Jan-Nov. Never treat an incomplete provincial sum as a national total.
NEA21=[7758,7607,6947,6603,6718,83128-74972]
URL21=["https://www.nea.gov.cn/2021-08/12/c_1310122831.htm","https://www.nea.gov.cn/2021-09/14/c_1310187100.htm","https://www.nea.gov.cn/2021-10/13/c_1310241476.htm","https://www.nea.gov.cn/2021-11/12/c_1310307186.htm","https://www.nea.gov.cn/2021-12/16/c_1310376351.htm","https://www.nea.gov.cn/2022-01/17/c_1310427282.htm"]
PARAMS=['betaCdd24PctPerDegDay','betaHdd18PctPerDegDay','betaCnyPctPerWeight']


def national_iva():
    with (OUT_DIR/'national-industry-growth.csv').open(encoding='utf-8-sig',newline='') as f:
        src=list(csv.DictReader(f))
    if [x['period'] for x in src]!=DATES or len({x['url'] for x in src})!=len(DATES):
        raise ValueError('全国规上工业增加值有缺月或来源重复')
    for x in src:
        if not x['url'].startswith('https://www.stats.gov.cn/') or not -50<float(x['iva'])<80:
            raise ValueError(x['period']+' 工业数据待核')
    return {x['period']:float(x['iva']) for x in src},[x['url'] for x in src]


def climate(era,weights):
    dd={}
    if sum(weights.values())!=100:
        raise ValueError('站点权重之和应为100')
    for ym in WEATHER:
        days=calendar.monthrange(*map(int,ym.split('-')))[1]
        if any(era[s][ym]['days']!=days for s in weights):
            raise ValueError('气象记录缺日 '+ym)
        q=dd[ym]=dict(days=days)
        for k in ['tMean','cdd24','hdd18']:
            q[k]=round(math.fsum(era[s][ym][k]*w for s,w in weights.items())/100,2 if k=='tMean' else 1)
            if not math.isfinite(q[k]) or (k!='tMean' and q[k]<0):
                raise ValueError('气温数据异常 '+ym)
    return dd


def springs(china,prov):
    out=[]
    for y in range(2015,2020):
        def volume(mm):
            i=china['monthlyPeriods2006_2023'].index(str(y)+'-'+mm)
            vals=[p['monthly2006_2023'][i] for p in ([prov] if prov else china['provinces'])]
            assert all(v and v>0 for v in vals) and len(vals)==(1 if prov else 31)
            return round(math.fsum(vals),2)
        out.append(dict(year=y,date=CNY_DATES[y],jan=volume('01'),feb=volume('02')))
    return out


def build():
    cn,mo,ix=[json.loads((OUT_DIR/(p+'-study.json')).read_bytes()) for p in ['national','monthly','industry']]
    if not all(p['asOf']==ASOF=='2026-10' for p in [cn,mo,ix]) or DATES[-1]!=ASOF:
        raise ValueError('请更新气温、经济及用电窗口')
    demand=json.loads(DEMAND.read_bytes())['china']
    obs=read_observations()
    lookup={r['id']:r for r in json.loads(OUT_JSON.read_bytes())['regionsShortTerm']}
    anchors=json.loads(subprocess.check_output(['node',str(ROOT/'scripts/sector_inputs.cjs')],cwd=ROOT))['anchors']
    era=load_era5_monthly(through=WEATHER[-1])
    iva_cn,urls=national_iva()
    groups=[]
    for key in ['cn',*GROUP]:
        master=lookup[key]
        national=key=='cn'
        if national:
            prov=None
            reported={r['ym']:r['levels'][0] for r in cn['rows']}
            ytd={r['ym']:r['ytd'][0] for r in cn['rows']}
            reported.update({f'2021-{i:02d}':n for i,n in enumerate(NEA21,7)})
            power=old_data(demand)[0]
            power.update({k:v for k,v in reported.items() if not k.endswith('-02') and k>='2022-01'})
            weights={s:w for s,(_,w) in STATIONS.items()}
            iva=iva_cn
            label,station,origin,src='全国','十城加权','国家能源局等','https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html'
            econ='国家统计局全国月度发布'
        else:
            prov=next(p for p in demand['provinces'] if str(p['code'])==GROUP[key][0])
            meta=next(r for r in mo['regions'] if r['id']==key)
            industry=next(r for r in ix['regions'] if r['id']==key)
            reported={r['ym']:r['monthly'] if r['monthly'] is not None else r['ytd'] for r in meta['history']}
            ytd={r['ym']:r['ytd'] for r in meta['history']}
            power={d:v for d,v in zip(demand['monthlyPeriods2006_2023'],prov['monthly2006_2023'])
                   if v and v>0 and d not in ('2023-01','2023-02')}
            power.update({m:fixed(v) for m,(v,_) in obs[key].items() if v is not None})
            weights={master['station']:100}
            iva={r['ym']:r['iva'] for r in industry['facts']}
            label,station,origin,src=meta['name'],meta['station'],meta['monthlyId']+' / '+meta['ytdId'],meta['url']
            econ=industry['ivaId']
        # The same pre-month training windows as the platform. No ex-post coefficient for the past.
        dd=climate(era,weights)
        train_dd={k:v for k,v in dd.items() if k>='2012-01' or not national}
        def fit(end):
            past={k:v for k,v in power.items() if k<end}
            pars=run_rolling_forecast_backtest(past,{k:v for k,v in train_dd.items() if k<end})['fittedParams']
            return [pars[k] for k in PARAMS]+[pars['fitSampleMonths'],max(past)]
        beta=fit('2026-11')
        if beta[:3]!=[master['fittedParams'][k] for k in PARAMS]:
            raise ValueError(key+' 参数与原模型不一致')
        pf={q['ym']:q['value'] for q in anchors[key]['tests']}
        records=[]
        for ym in sorted(DATES+['2025-02','2026-02']):
            b=shift_ym(ym,-12)
            pair=ym.endswith('-02')
            def value(t):
                return reported[t] if t in reported else power[t]
            q=dict(ym=ym,a=value(ym),b=value(b),iva=None if pair else iva[ym])
            if ym>='2023-03':
                q['fit']=fit(ym[:4]+'-01' if pair else ym)
                q['platform']=pf.get(ym)
            records.append(q)
        ytdpairs={m:[ytd[m],ytd[shift_ym(m,-12)]] for m in ytd if '2025-02'<=m<=ASOF}
        groups.append(dict(id=key,name=label,station=station,origin=origin,url=src,econ=econ,
            dd=[[v['cdd24'],v['hdd18'],v['tMean']] for v in dd.values()],fit=beta,
            spring=springs(demand,prov),records=records,ytd=ytdpairs,forecast=anchors[key]['future']))
    data=dict(asOf=ASOF,metEnd=WEATHER[-1],start=WEATHER[0],stations=cn['stations'],urls=urls,priorLinks=URL21,
        festivals={y:[d]+[cny_month_weight(f'{y}-{m:02d}') for m in [1,2,3]] for y,d in CNY_DATES.items() if 2021<=y<=2027},
        regions=groups)
    DEST.write_bytes((json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n').encode('utf8'))
    print('气温与用电',len(groups),'组，气象',len(WEATHER),'个月，全国工业',len(urls),'期。')


def preview():
    css='\n'.join((ROOT/f).read_text('utf8') for f in ['monthly-study.css','climate-study.css'])
    js='\n'.join((ROOT/f).read_text('utf8') for f in ['climate-core.js','climate-study.js'])
    data=DEST.read_text('utf8').replace('<',r'\u003c')
    html="""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>气温敏感性与用电增量分解 · 能源电力供需实验室</title>
<style>body{background:#f2f6f6;margin:0}main{max-width:1210px;margin:auto;padding:clamp(8px,2.6vw,36px)}
@media print{main{padding:0}}</style><style>"""+css+"</style></head><body><main></main>\n<script>"+js.replace("</script",r"<\/script")+"\nClimateStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/'docs/branch1-climate.html').write_bytes(html.encode('utf8'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
