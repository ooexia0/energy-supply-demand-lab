"""南方五省区风光与负荷同小时样本。由原表生成一次，其余校验及离线重建不联网。"""
import argparse
import csv
import hashlib
import json
from datetime import datetime,timedelta
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'data/forecast'
DATA = BASE / 'source-hourly.json'
PREVIEW = ROOT / 'docs/branch1-match.html'
NAMES = ('广东','广西','云南','贵州','海南')
IDS = ('gd','gx','yn','gz','hn')
FIRST = datetime(2024,1,1)
FIELDS = ('load','onshore','solar','offshore')
BLOBS = dict(load_shape='80525c7decede1b275fc43c1c9a88c53f8b8ac47',
             wind_onshore_cf='ec9afe3048d2ce2c6d9ee6ea42df51f509a4096e',
             solar_cf='9f06db048b1549dbd0053acf30ab711229216663',
             wind_offshore_cf='2a4025900b418ce3aa9c1733ef99b1519cc5d3da')
CHECKSUM='9bd63b1eef6f04d7438446178cde8e20143664f6fd1daf1bad2f5d8b4ba7adb3'
LICENSE = BASE / 'CEpower-LICENSE.txt'
URL='https://github.com/Zheng-Energy/CEpower/tree/main/input/profiles/2025'


def header():
    return ['time']+[n+'_'+k for n in NAMES for k in BLOBS]


def extract(folder):
    # 只截取五个省区，按源值乘 10000 整数化。不对日期重新编号。
    dest=[[str(FIRST+timedelta(hours=i))] for i in range(8760)]
    tables={}
    for stem in BLOBS:
        with (folder/(stem+'.csv')).open(encoding='utf-8-sig') as f:
            cols,*rows=csv.reader(f)
        if len(rows)!=8760 or any(cols.count(n)!=1 for n in NAMES):
            raise ValueError(f'{stem} 样本长度或省份列有误')
        for n in NAMES:
            idx=cols.index(n)
            tables[n,stem]=[]
            for j,row in enumerate(rows):
                d=Decimal(row[idx])*10000
                if row[0]!=dest[j][0] or d!=int(d):
                    raise ValueError(f'{stem} 时间或精度发生变化 {j}')
                tables[n,stem].append(int(d))
    for n in NAMES:
        for stem in BLOBS:
            for r,v in zip(dest,tables[n,stem]):
                r.append(v)
    return dest


def checksum(rows):
    h=hashlib.sha256()
    for row in [header(),*rows]:
        h.update((','.join(map(str,row))+'\n').encode())
    if h.hexdigest()!=CHECKSUM:
        raise ValueError('风光与负荷样本版本、时段或排序不一致，请重新核对四张原表。')


def read(path):
    return json.loads(path.read_text('utf-8-sig'))


def write(data):
    txt=json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n'
    if not DATA.exists() or DATA.read_text('utf-8-sig')!=txt:
        DATA.write_bytes(txt.encode('utf-8'))


def build(rows=None):
    if rows is None:
        curves=read(DATA)['curves']
        if set(curves)!=set(IDS) or any(len(curves[i][k])!=8760 for i in IDS for k in FIELDS):
            raise ValueError('缺少五省区同版逐时资料')
        rows=[[str(FIRST+timedelta(hours=j))]+[curves[i][k][j] for i in IDS for k in FIELDS] for j in range(8760)]
    checksum(rows)
    curves={n:{f:[int(x[1+idx*4+t]) for x in rows] for t,f in enumerate(FIELDS)} for idx,n in enumerate(IDS)}
    regs={r['id']:r for r in read(BASE/'dual-scale-forecast-benchmarks.json')['regionsShortTerm']}
    params={}
    for idx,key in enumerate(IDS):
        x=curves[key]
        if min(x['load'])<=0 or any(min(x[k])<0 or max(x[k])>10000 for k in FIELDS[1:]):
            raise ValueError('无效负荷或风光容量因子')
        r=regs[key]
        a=r['peakBalance']
        if r['name']!=NAMES[idx]:
            raise ValueError('地区与参数不符')
        params[key]=dict(name=NAMES[idx],annual=r['annual2025YiKwh'],wind=a['windCapWanKw'],
                         pv=a['solarCapWanKw'],power=a['bess4hCapWanKw'],sea=bool(max(x['offshore'])))
    data=dict(source=URL,blobs=BLOBS,sha256=CHECKSUM,first='2024-01-01',last='2024-12-30',
              note='CEpower V2.87, Copyright 2026 CEpower Development Team, Apache-2.0. 本地加工仅保留五省区 2025 情景，按原时标对齐，乘以 10000 转为整数。容量及电量取平台情景参数。',
              license=LICENSE.read_text('utf8'),scale=10000,regions=params,curves=curves)
    write(data)
    print('风光负荷同步校验通过 · 5 省区 × 8760 小时 × 4 序列',CHECKSUM[:10])


def preview():
    js='\n'.join((ROOT/f).read_text('utf-8-sig').replace('</script',r'<\/script') for f in ('match-core.js','flex-core.js','match-study.js','flex-study.js'))
    css=(ROOT/'match-study.css').read_text('utf8')
    data=DATA.read_text('utf8').replace('<',r'\u003c')
    html=f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>新能源消纳与源荷时序匹配 · 能源电力供需实验室</title>
<style>body{{margin:0;padding:clamp(5px,2vw,28px);background:#edf3f4}} main{{max-width:1296px;margin:auto}}{css}</style></head>
<body><main id="study"><noscript>请在启用 JavaScript 的浏览器中打开。</noscript></main>
<script>{js}
window.MatchStudy.render(document.getElementById('study'),{data});
</script></body></html>"""
    PREVIEW.write_bytes(html.encode('utf8'))
    print('离线页',PREVIEW.name,PREVIEW.stat().st_size)
    # 典型日入口与逐时入口使用同一组计算函数，参数表只嵌入被引用的公开字段。
    bench=read(BASE/'dual-scale-forecast-benchmarks.json')
    vp=read(ROOT/'data/literature/verified-parameters.json')
    params=dict(entries=[dict(paramId=r['paramId'],recommendedBase=r['recommendedBase'])
                         for r in vp['entries'] if r['paramId'].startswith(('PARAM-EV-','PARAM-IND-','PARAM-BESS-','PARAM-HVAC-','PARAM-VPP-'))])
    fields=['totalDemandYiKwh','secondaryTotalYiKwh','dispatchPeakLoad2025WanKw','stock2025EvTotalYiKwh',
            'stock2025AidcYiKwh','btmDpvCap2025WanKw']
    scenarios=['ev2030YiKwh','ev2035YiKwh','aidc2030YiKwh','aidc2035YiKwh','btmDpvCap2030WanKw','btmDpvCap2035WanKw']
    regions=dict(regionsMidLong=[dict(name=r['name'],id=r['id'],base2025={k:r['base2025'][k] for k in fields},
             scenarios=dict(baseline={k:r['scenarios']['baseline'][k] for k in scenarios})) for r in bench['regionsMidLong']])
    init=json.dumps([regions,params],ensure_ascii=False,separators=(',',':'),allow_nan=False).replace('<',r'\u003c')
    both=html.split("window.MatchStudy.render(document.getElementById('study'),")[0]
    both=both.replace('<title>新能源消纳与源荷时序匹配','<title>需求响应与风光消纳')
    both+=f'''
const [regions,params]={init};
const source={data};
const host=document.getElementById('study');
function typical(){{
 const meter=document.createElement('div');
 host.replaceChildren(meter);
 window.FlexStudy.render(meter,regions,params,null,(offer)=>{{
   const target=document.createElement('div');
   host.replaceChildren(target);
   window.MatchStudy.render(target,source,{{offer,joint:true,back:()=>{{host.replaceChildren(meter);window.scrollTo(0,0)}}}});
   window.scrollTo(0,0);
 }});
}}
typical();
</script></body></html>'''
    out=ROOT/'docs/branch1-flex.html'
    out.write_bytes(both.encode('utf8'))
    print('协同试算',out.name,out.stat().st_size)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--profiles',type=Path,help='CEpower 2025 情景 CSV 所在目录')
    group.add_argument('--subset',type=Path,help='按约定顺序整理的五省区万分数序列')
    group.add_argument('--preview',action='store_true')
    opt=parser.parse_args()
    if opt.preview:
        preview()
    elif opt.profiles:
        build(extract(opt.profiles))
    elif opt.subset:
        with opt.subset.open(encoding='utf-8-sig') as f:
            head,*records=csv.reader(f)
        if head!=header():
            raise ValueError('列名不符')
        build(records)
    else:
        build()
