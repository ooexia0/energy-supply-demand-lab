"""Monthly electricity forecasts with separately accounted industrial projects. No network access."""
import argparse
import json
import math
from pathlib import Path
from urllib.parse import urlparse

from build_batch6_assets import OUT_DIR, OUT_JSON, ROOT, shift_ym
from build_monthly_study import ASOF

DEST=OUT_DIR/'project-study.json'
REF=[shift_ym('2025-05',i) for i in range(18) if i!=8]  # The first two months are one period.
NEXT=[shift_ym(ASOF,i) for i in range(1,15) if i!=3]


def read(name):
    return json.loads((OUT_DIR/name).read_bytes())


def build():
    monthly=read('monthly-study.json')
    sectors=read('sector-study.json')
    sources=read('project-register.json')
    if ASOF!='2026-10' or monthly['asOf']!=sectors['asOf'] or monthly['asOf']!=ASOF:
        raise ValueError('请统一更新项目资料、用电月份和回测窗口')
    codes=set()
    for p in sources['plan']:
        if p['id'] in codes or p['start']<=ASOF or not 0<p['cap']<1e6 or not 1<=p['pue']<=2:
            raise ValueError('项目代码、投产日期或用电参数不符')
        codes.add(p['id'])
        if urlparse(p['url']).hostname!='fgw.gz.gov.cn':
            raise ValueError('请核对节能审查原文')
    for p in sources['plan']+sources['track']:
        if any(urlparse(p[k]).scheme!='https' for k in ['url','second'] if k in p):
            raise ValueError('无效项目资料地址')
    regions=[]
    for r in monthly['regions']:
        table={t['ym']:t for t in r['history']}
        a=[t['actual'] for t in r['tests'][-6:]]
        b=[t['base'] for t in r['tests'][-6:]]
        if [t['ym'] for t in r['tests'][-6:]]!=REF[-6:]:
            raise ValueError('趋势窗口偏移')
        def amount(ym):
            t=table[ym]
            return t['ytd'] if ym.endswith('-02') else t['monthly']
        regions.append(dict(id=r['id'],name=r['name'],history=[amount(x) for x in REF],
             start=a,prior=b,ytd=table[ASOF]['ytd'],last=table['2025-12']['ytd'],
             weather=[r['future'][t]['factor'] if t in r['future'] else 1 for t in NEXT]))
    # Real industrial series serve only as a historical proxy. They are not enterprise observations.
    gx=next(t for t in sectors['groups'] if t['id']=='gx')
    original=next(r for r in json.loads(OUT_JSON.read_bytes())['regionsShortTerm'] if r['id']=='gx')
    series={t['ym']:t['values'][:7] for t in gx['history'] if t['ym']>='2022-07' and t['ym'][5:]>'02'}
    tests=original['backtestFullSeries']
    pool={t['ym']:t['actual'] for t in tests}
    pool.update({t['baseYm'] if 'baseYm' in t else shift_ym(t['ym'],-12):t['base'] for t in tests})
    cases=[]
    for t in tests:
        ym=t['ym']
        if ym<'2024-03':
            continue
        refs=t['trendMonths']
        priors=[shift_ym(k,-12) for k in refs]
        a=math.fsum(pool[k] for k in refs)
        b=math.fsum(pool[k] for k in priors)
        if abs(t['base']*a/b*t['normal']['factor']-t['predNormal'])>1e-5:
            raise ValueError('未复现月度模型 '+ym)
        if any(k>=ym for k in refs) or len(refs)!=6 or len(set(refs))!=6:
            raise ValueError('回测引用了当期或缺少资料')
        cases.append(dict(ym=ym,refs=refs,base=t['base'],actual=t['actual'],start=a,prior=b,
                          factor=t['normal']['factor'],platform=t['predNormal']))
    hist={k:dict(total=pool[k],parts=v) for k,v in series.items()}
    if len(cases)!=28 or len(hist)!=44 or any(math.fsum(v['parts'])>=v['total'] for v in hist.values()):
        raise ValueError('广西可比样本不完整')
    data=dict(asOf=ASOF,ref=REF,months=NEXT,regions=regions,**sources,
              gx=dict(names=gx['names'][:7],hist=hist,cases=cases))
    DEST.write_bytes((json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n').encode('utf8'))
    print('项目月度核算',len(sources['plan']),'项条件测算，',len(sources['track']),'项核查资料，广西',len(cases),'个月。')


def preview():
    css='\n'.join((ROOT/f).read_text('utf8') for f in ['monthly-study.css','project-study.css'])
    js='\n'.join((ROOT/f).read_text('utf8') for f in ['project-core.js','project-study.js'])
    data=DEST.read_text('utf8').replace('<',r'\u003c')
    html="""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>产业项目与用电增量核算 · 能源电力供需实验室</title>
<style>body{background:#f2f6f6;margin:0}main{max-width:1230px;margin:auto;padding:clamp(8px,2.6vw,36px)}
@media print{main{padding:0}}</style><style>"""+css+"</style></head><body><main></main>\n<script>"+js.replace("</script",r"<\/script")+"\nProjectStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/'docs/branch1-projects.html').write_bytes(html.encode('utf8'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
