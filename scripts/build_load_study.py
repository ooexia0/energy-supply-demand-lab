"""离线生成负荷曲线对比与滚动检验。只聚合本地已收录的公开资料。"""
from pathlib import Path
from collections import defaultdict
from datetime import datetime, timedelta, date, timezone
from zoneinfo import ZoneInfo
from statistics import mean, median
import argparse
import csv
import hashlib
import json
import math

ROOT = Path(__file__).resolve().parents[1]
PUB = ROOT/'assets/public-data'
CN = ROOT/'data/forecast/south-load-shapes.json'
OUT = ROOT/'data/forecast/load-study.json'
DOC = ROOT/'docs/branch1-load.html'
PROVINCES = ['广东','广西','云南','贵州','海南']
CN_SHA = 'eaad91280ed419933c47cae6a6f4bacaa0c5fbcae6e8f8d0302fd62e335e0192'
HOLDOUT = ('caiso','smard')
START = date(2026,1,1)
END = date(2026,11,30)
DAY = timedelta(days=1)


def write(path, obj):
    path.write_bytes((json.dumps(obj, ensure_ascii=False, separators=(',',':'), allow_nan=False)+'\n').encode())


def read(path):
    return json.loads(path.read_text('utf-8-sig'))


def aggregate(days):
    # 先按本地日历识别日型，再逐小时取平均，所有点对应相同的一组完整日。
    groups = defaultdict(list)
    for d, row in days.items():
        if len(row) != 24 or any(not math.isfinite(v) or v<=0 for v in row):
            raise ValueError(f'非完整日 {d}')
        groups[(d.month, int(d.weekday()>=5))].append(row)
    return [[m, k, len(v), [round(mean(z),7) for z in zip(*v)]] for (m,k),v in sorted(groups.items())]


def south(path):
    # 接受原始 31 省文件或保留原值的五列子集。对五列逐字核对，避免情景被无意替换。
    lines = path.read_text('utf-8-sig').splitlines()
    header, *data = csv.reader(lines)
    fields = [0]+[header.index(p) for p in PROVINCES]
    if len(data)!=8760 or any(header.count(p)!=1 for p in PROVINCES):
        raise ValueError('请核实 CEpower 省份和记录数')
    days = [defaultdict(list) for _ in PROVINCES]
    h = hashlib.sha256(('date,'+','.join(PROVINCES)+'\n').encode())
    for i,row in enumerate(data):
        v = [row[j] for j in fields]
        h.update((','.join(v)+'\n').encode())
        dt = datetime.fromisoformat(v[0])
        if dt != datetime(2024,1,1)+timedelta(hours=i):
            raise ValueError(f'时间标签不连续 {dt}')
        for series, value in zip(days,v[1:]):
            series[dt.date()].append(float(value))
    if h.hexdigest()!=CN_SHA:
        raise ValueError('五省区输入与核对版本不一致，请先核实数据版本')
    source = 'https://github.com/Zheng-Energy/CEpower/blob/main/input/profiles/2025/load_shape.csv'
    info = dict(blob='80525c7decede1b275fc43c1c9a88c53f8b8ac47', sha256=CN_SHA,
                credit='Zheng-Energy / CEpower · input/profiles/2025/load_shape.csv · Apache-2.0',
                source=source)
    info['series']=[dict(id=k,name=n,short=n,zone='模型原始时标',kind='model',source=source,
                         first='2024-01-01',last='2024-12-30',step=3600,
                         basis='CEpower 2025 情景归一化形状。原表含 2 月 29 日，止于 12 月 30 日。按表内时钟和日历分组，不推算实际兆瓦数。',
                         profiles=aggregate(a),audit=dict(valid=8760,expected=8760,full=365,dst=[],gaps=[],missing=0))
                    for k,n,a in zip(('gd','gx','yn','gz','hi'),PROVINCES,days)]
    write(CN,info)


def hourly(meta, months):
    # 先按绝对时刻聚合，每小时需凑齐全部原始采样点。夏令时春跳秋重不补点。
    zone=ZoneInfo(meta['zone'])
    step=meta['step']
    if step not in (300,900,1800,3600):
        raise ValueError(meta['id'])
    cnt=3600//step
    groups=defaultdict(list)
    missing=valid=expected=0
    prev=None
    for mo in months:
        ym=mo['id']
        rec=read(PUB/'curves'/meta['id']/(ym+'.json'))
        start=rec['start']
        dt=datetime.fromtimestamp(start,zone)
        data=rec['values']
        if (start!=mo['start'] or step!=rec['step'] or dt.strftime('%Y-%m-%d %H:%M')!=ym+'-01 00:00'
            or len(data)!=mo['expected'] or sum(v is not None for v in data)!=mo['count']
            or (prev is not None and prev!=start) or len(data)%cnt):
            raise ValueError(f"时段或采样数不符 {meta['id']} {ym}")
        prev=start+step*len(data)
        expected+=len(data)//cnt
        for j in range(0,len(data),cnt):
            ts=datetime.fromtimestamp(start+j*step,zone)
            vs=data[j:j+cnt]
            bad=sum(v is None or not math.isfinite(v) or v<=0 for v in vs)
            missing+=bad
            valid+=not bad
            # 先稳定小时内的浮点求和。日型均值无法消除上游舍入误差。
            groups[ts.date()].append((ts.hour,None if bad else math.fsum(vs)/cnt))
    good={}
    dst=[]
    gaps=[]
    for day,vals in groups.items():
        if [h for h,_ in vals]!=list(range(24)):
            dst.append([day.isoformat(),len(vals)])
        if any(v is None for h,v in vals):
            gaps.append(day.isoformat())
        if len(vals)==24 and [h for h,_ in vals]==list(range(24)) and all(v is not None for _,v in vals):
            good[day]=[v for h,v in vals]
    return good,dict(valid=valid,expected=expected,full=len(good),dst=dst,gaps=gaps,missing=missing)


def rolling(histories):
    # 按日向前滚动。四周只使用该日之前已经观测到的同一星期几，两个地区采用完全相同的日期。
    samples=[]
    skipped=[]
    for i in range((END-START).days+1):
        d=START+i*DAY
        idx=[d-7*k*DAY for k in range(5)]
        bad=[f"{key} {day}" for key,h in histories.items() for day in idx if day not in h]
        if bad:
            skipped.append([d.isoformat(),bad])
        else:
            samples.append(d)
    records={}
    for key,h in histories.items():
        errors=[]
        for d in samples:
            for k,v in enumerate(h[d]):
                past=[h[d-7*j*DAY][k] for j in range(1,5)]
                errors.append([v,abs(v-past[0]),abs(v-median(past))])
        totals=list(map(math.fsum,zip(*errors)))
        scores=[] if not errors else [[round(err/len(errors),4),round(100*err/totals[0],6)] for err in totals[1:]]
        records[key]=dict(days={d.isoformat():[round(x,5) for x in v] for d,v in h.items() if START-28*DAY<=d<=END},
                          scores=scores)
    return dict(start=START.isoformat(),end=END.isoformat(),train=(START-28*DAY).isoformat(),skipped=skipped,
                dates=[d.isoformat() for d in samples],regions=records)


def build():
    cn=read(CN)
    if cn['sha256']!=CN_SHA or [x['name'] for x in cn['series']]!=PROVINCES:
        raise ValueError('请核对五省区资料')
    m=read(PUB/'manifest.json')['series']
    results=[]
    histories={}
    names=['美国加州','美国 PJM','美国 PJM-DOM','美国得州','美国 MISO','美国新英格兰','美国纽约州','美国 BPA',
           '德国','法国','英国大不列颠','西班牙','意大利','比利时','瑞典','日本东京','澳大利亚新州','澳大利亚维州']
    ids='caiso pjm pjm_dom ercot miso isone nyiso bpa smard rte neso ree terna elia svk tepco aemo aemo_vic'.split()
    named=dict(zip(ids,names))
    if len(m)!=len(named) or set(x['id'] for x in m)!=set(named):
        raise ValueError('请核对电网标识')
    for spec in m:
        key=spec['id']
        months=[v for v in spec['months'] if v['id'][:4]=='2025']
        good,audit=hourly(spec,months)
        if audit['expected']!=8760 or len(months)!=12:
            raise ValueError(f'基准年时数不足 {key}')
        result={k:spec[k] for k in ['id','name','basis','stamp','zone','source','step','operator','credit']}
        result.update(short=named[key],kind='grid',first='2025-01-01',last='2025-12-31',
                      profiles=aggregate(good),audit=audit)
        if key in HOLDOUT:
            val=[v for v in spec['months'] if '2026-01'<=v['id']<='2026-11']
            extra,check=hourly(spec,val)
            histories[key]={**good,**extra}
            result['testAudit']=check
            result['links']=[[f['id'],f.get('raw') or spec['source']] for f in months+val]
        results.append(result)
    hold=rolling(histories)
    payload=dict(series=cn['series']+results,domestic={k:v for k,v in cn.items() if k!='series'},test=hold)
    write(OUT,payload)
    print('曲线',len(results),'组，缺测',sum(bool(v['audit']['missing']) for v in results),
          '组，共同检验',len(hold['dates']),'天，剔除',len(hold['skipped']),'天')
    for k,p in hold['regions'].items():
        print(k,p['scores'])
    return payload


def preview():
    def text(name):
        return (ROOT/name).read_text('utf-8-sig')
    js='\n'.join(text(x).replace('</script',r'<\/script') for x in ['load-metrics.js','load-study.js'])
    data=text(OUT).replace('<',r'\u003c')
    html=f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>国内外典型电力系统负荷对比 · 供需实验室</title>
<style>body{{background:#eef3f5;margin:0;padding:clamp(5px,2vw,26px)}}main{{max-width:1260px;margin:auto}}
{text('load-study.css')}</style></head><body><main id="lab"></main>
<script>{js}
window.LoadStudy.render(document.getElementById('lab'),{data});
</script></body></html>"""
    DOC.write_bytes(html.encode())
    print('离线页',DOC.name,DOC.stat().st_size)


if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--south',type=Path,help='核对 CEpower 2025 情景原表，并更新五省区分组统计')
    a.add_argument('--preview',action='store_true')
    opt=a.parse_args()
    if opt.south:
        south(opt.south)
    if opt.preview:
        preview()
    else:
        build()
