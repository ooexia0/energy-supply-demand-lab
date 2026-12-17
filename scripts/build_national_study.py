"""Build the national series from dated releases. Sector and total revisions stay visible."""
import argparse
import calendar
import csv
import json
import math
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

from build_batch6_assets import ROOT, OUT_DIR, OUT_JSON, load_era5_monthly, run_rolling_forecast_backtest, shift_ym, weather_adjustment, cny_month_weight
from build_monthly_study import DEMAND, write

SOURCE = OUT_DIR / 'national-electricity.csv'
DEST = OUT_DIR / 'national-study.json'
ASOF = '2026-10'
FIELDS = ['total','primary','secondary','tertiary','resident']
# Same fixed weights as the short-term workbench. They describe a proxy, not national coverage.
STATIONS = {
    'guangzhou':('广州',19), 'nanjing':('南京',17), 'jinan':('济南',16), 'hangzhou':('杭州',14),
    'nanning':('南宁',6), 'kunming':('昆明',6), 'guiyang':('贵阳',5), 'shanghai':('上海',7),
    'beijing':('北京',7), 'haikou':('海口',3)
}


def read_releases(path=SOURCE):
    with path.open(encoding='utf-8-sig',newline='') as f:
        raw=list(csv.DictReader(f))
    months=[shift_ym('2022-01',i) for i in range(58) if i%12]
    if [r['period'] for r in raw]!=months:
        raise ValueError('全国统计期重复、乱序或缺失')
    out=[]
    for r in raw:
        ym=r['period']
        feb,dec=ym.endswith('-02'),ym.endswith('-12')
        day=date.fromisoformat(r['published'])
        if day.strftime('%Y-%m')!=shift_ym(ym,1):
            raise ValueError('资料日期与统计期不匹配 '+ym)
        for url in [r['url'],r['month_url'] or r['url']]:
            if urlparse(url).scheme!='https' or urlparse(url).netloc not in ('www.nea.gov.cn','xbj.nea.gov.cn','economy.neamco.com'):
                raise ValueError('资料地址需复核 '+ym)
        ytd=[int(r['ytd' if k=='total' else 'ytd_'+k]) for k in FIELDS]
        if not feb and any(a<=b for a,b in zip(ytd,out[-1]['ytd'])):
            raise ValueError('年内累计未递增 '+ym)
        if feb or dec:
            if any(r[k] for k in FIELDS+['yoy']):
                raise ValueError('合并期或年末差额与单月同时出现 '+ym)
            vals=ytd[:] if feb else [a-b for a,b in zip(ytd,out[-1]['ytd'])]
        else:
            vals=[int(r[k]) for k in FIELDS]
        def pct(s):
            x=float(s)
            if not -100<x<300:
                raise ValueError('增速无效 '+ym)
            return x
        for values in (ytd,vals):
            if min(values)<=0 or abs(math.fsum(values[1:])-values[0])>2:
                raise ValueError('分项加总待核对 '+ym)
        out.append(dict(ym=ym,kind='pair' if feb else 'residual' if dec else 'month',
                 levels=vals,ytd=ytd,ytdRate=pct(r['ytd_yoy']),
                 rate=None if dec else pct(r['ytd_yoy'] if feb else r['yoy']),
                 gap=None if feb or dec else ytd[0]-out[-1]['ytd'][0]-vals[0],
                 published=r['published'],url=r['url'],monthUrl=r['month_url'] or None))
    return out


def degree_days(era):
    data={}
    for ym in sorted(era['guangzhou']):
        if ym>ASOF or ym<'2012-01':
            continue
        days=calendar.monthrange(*map(int,ym.split('-')))[1]
        if any(era[s][ym]['days']!=days for s in STATIONS):
            raise ValueError('气象日数不完整 '+ym)
        data[ym]={'days':days}
        for field in ['tMean','cdd24','hdd18']:
            data[ym][field]=round(math.fsum(era[s][ym][field]*wt for s,(_,wt) in STATIONS.items())/100,2 if field=='tMean' else 1)
    return data


def old_data(china):
    # Provincial observations are used only for prior calibration and the illustrative split.
    amounts={}
    for i,ym in enumerate(china['monthlyPeriods2006_2023']):
        if not '2015-01'<=ym<='2021-12':
            continue
        x=[r['monthly2006_2023'][i] for r in china['provinces']]
        if len(x)==31 and all(v and v>0 for v in x):
            amounts[ym]=round(math.fsum(x),2)
    examples=[]
    for y in [2016,2019]:
        jan,feb=amounts[str(y)+'-01'],amounts[str(y)+'-02']
        adj=feb*28/calendar.monthrange(y,2)[1]
        examples.append(dict(year=y,jan=jan,feb=feb,days=calendar.monthrange(y,2)[1],janPct=jan/(jan+adj)*100))
    return {k:v for k,v in amounts.items() if k[5:]>'02'},examples


def neutral_trend(power, weather, cutoff, fit):
    """Remove measured prior weather differences from the trend, using only pre-forecast observations."""
    dates=sorted(m for m in power if m<=cutoff and shift_ym(m,-12) in power)[-6:]
    bc,bh,bcny=(fit[k]/100 for k in ('betaCdd24PctPerDegDay','betaHdd18PctPerDegDay','betaCnyPctPerWeight'))
    refs=[]
    for ym in dates:
        b=shift_ym(ym,-12)
        heat=bc*(weather[ym]['cdd24']-weather[b]['cdd24'])
        cold=bh*(weather[ym]['hdd18']-weather[b]['hdd18'])
        cal=bcny*(cny_month_weight(ym)-cny_month_weight(b))
        refs.append(dict(ym=ym,actual=power[ym],base=power[b],
                         adjustment=max(.75,min(1.3,1+heat+cold+cal))))
    return refs


def refresh_national(bench,demand,era):
    obs=read_releases()
    old,splits=old_data(demand['china'])
    power={**old,**{q['ym']:q['levels'][0] for q in obs if q['kind']!='pair'}}
    dd=degree_days(era)
    bt=run_rolling_forecast_backtest(power,dd,estimate_normal=True)
    tests=[dict(r) for r in bt['backtestFullSeries'] if r['ym']>='2024-03']
    if [r['ym'] for r in tests]!=[r['ym'] for r in obs if r['ym']>='2024-03' and r['kind']!='pair']:
        raise ValueError('全国回测缺月')
    for r in tests:
        last=r['trendMonths'][-1]
        past={k:v for k,v in power.items() if k<=last}
        weather={k:v for k,v in dd.items() if k<=last}
        fit=run_rolling_forecast_backtest(past,weather)['fittedParams']
        r['refMonths']=neutral_trend(past,weather,last,fit)
    # Do not use retrospectively refitted coefficients for earlier October decisions.
    vintages=[]
    for y in range(2023,2027):
        cutoff=f'{y}-10'
        past={k:v for k,v in power.items() if k<=cutoff}
        weather={k:v for k,v in dd.items() if k<=cutoff}
        fit=run_rolling_forecast_backtest(past,weather)['fittedParams']
        beta=[fit[k]/100 for k in ('betaCdd24PctPerDegDay','betaHdd18PctPerDegDay','betaCnyPctPerWeight')]
        adj={t:weather_adjustment(weather,t,*beta,cutoff=cutoff) for i in range(1,13)
             if (t:=shift_ym(cutoff,i))[5:]>'02'}
        vintages.append(dict(cutoff=cutoff,params=fit,weather=adj,refMonths=neutral_trend(past,weather,cutoff,fit)))
    jan_feb={r['ym'][:4]:r['levels'][0] for r in obs if r['kind']=='pair'}
    reg=next(r for r in bench['regionsShortTerm'] if r['id']=='cn')
    reg.update(bt)
    reg.update(dataFreshnessTier='全国全社会用电量至2026年10月，1—2月合并，12月按全年减前11个月复算。',
       stationName='十城加权气象指标',janFebTotals=jan_feb,
       legacyWapeRangeNote='使用全国月表回测。实况天气只用于回放，跨年预测及误差见全国用电量预测页。',
       structuralErrorNote='十城气象指标不能覆盖全国全部气候区。冬季采暖、夏季制冷及春节错期需分别核查。',
       accuracyGrade='按同一组月份比较各模型误差，分清单月回测与跨年检验。',
       annual2025YiKwh=next(q['ytd'][0] for q in obs if q['ym']=='2025-12'))
    anchors={}
    for i in range(1,13):
        m=f'{i:02d}'
        if i<=2:
            anchors[m]=dict(isActual2026=False,valueYiKwh=jan_feb['2026']/2,
                            est2025BaseYiKwh=jan_feb['2025']/2,pairEstimate=True)
        elif '2026-'+m in power:
            anchors[m]=dict(isActual2026=True,valueYiKwh=power['2026-'+m])
        else:
            b=power['2025-'+m]
            anchors[m]=dict(isActual2026=False,valueYiKwh=round(b*(1+reg['defaultTrailingGrowthPct']/100),2),
                            est2025BaseYiKwh=b)
    reg['seasonalAnchor2026']=anchors
    bench['nationalMonthlyAsOf']=ASOF
    monthly=json.loads((OUT_DIR/'monthly-study.json').read_bytes())
    if monthly['asOf']!=ASOF:
        raise ValueError('全国与五省区用电进度不在同月')
    def south(ym):
        return round(math.fsum(next(x for x in r['history'] if x['ym']==ym)['ytd'] for r in monthly['regions']),6)
    return dict(asOf=ASOF,rows=obs,tests=tests,vintages=vintages,splits=splits,
       south={k:south(k) for k in ('2024-10','2025-10','2026-10')},
       stations={s:w for s,w in STATIONS.values()})


def build():
    demand=json.loads(DEMAND.read_bytes())
    bench=json.loads(OUT_JSON.read_bytes())
    data=refresh_national(bench,demand,load_era5_monthly(through=ASOF))
    write(OUT_JSON,bench)
    write(DEST,data,True)
    print(f"全国用电资料 {len(data['rows'])} 期，单月检验 {len(data['tests'])} 期，分年10月底表 {len(data['vintages'])} 组。")


def preview():
    css='\n'.join((ROOT/f).read_text('utf8') for f in ['monthly-study.css','national-study.css'])
    js='\n'.join((ROOT/f).read_text('utf8') for f in ['national-core.js','national-study.js'])
    data=DEST.read_text('utf8').replace('<',r'\u003c')
    html="""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>全国全社会用电量预测 · 能源电力供需实验室</title>
<style>body{background:#f2f6f6;margin:0}main{max-width:1210px;margin:auto;padding:clamp(8px,2.6vw,36px)}
@media print{main{padding:0}}</style><style>"""+css+"</style></head><body><main></main>\n<script>"+js.replace("</script",r"<\/script")+"\nNationalStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/'docs/branch1-national.html').write_bytes(html.encode('utf8'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
