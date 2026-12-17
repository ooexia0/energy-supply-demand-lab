"""Join published subcategories with local benchmark predictions. No provincial allocation by national shares."""
import argparse
import csv
import json
import math
import subprocess
from build_batch6_assets import ROOT, OUT_DIR, read_zip_series
from build_monthly_study import write

DEST=OUT_DIR/'sector-study.json'
GX_ORDER=['M6314421','M6314422','M6314423','M6314424','M6314425','M6314426','M6314427']
GX_NAMES=['农副食品加工','造纸及纸制品','化学原料和化学制品','非金属矿物制品','黑色金属冶炼及压延','有色金属冶炼及压延','电力、热力生产和供应']


def read_csv(name):
    with (OUT_DIR/name).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))


def build():
    national=json.loads((OUT_DIR/'national-study.json').read_bytes())
    industry=json.loads((OUT_DIR/'industry-study.json').read_bytes())
    if national['asOf']!=industry['asOf'] or national['asOf']!='2026-10':
        raise ValueError('全国及各省区统计截止期不一致，请复核')
    result=json.loads(subprocess.check_output(['node',str(ROOT/'scripts/sector_inputs.cjs')],cwd=ROOT))
    cnrows={q['ym']:q for q in national['rows']}
    def group(key,label,source,names,records):
        if any(len(q['values'])!=len(names) or min(q['values'])<=0 or abs(q['total']-math.fsum(q['values']))>2.001 for q in records):
            raise ValueError(label+'分项超出总量或数据无效')
        return dict(id=key,name=label,source=source,names=names,history=records,**result['anchors'][key])
    cn=group('cn','全国','国家能源局等公开资料',['第一产业','第二产业','第三产业','城乡居民'],
             [dict(ym=q['ym'],total=q['levels'][0],values=q['levels'][1:],kind=q['kind'],
                   url=q['monthUrl'] or q['url']) for q in national['rows']])
    series=read_csv('gx-industry-monthly.csv')
    if [r['period'] for r in series]!=[q['ym'] for q in industry['gx']]:
        raise ValueError('广西分产业与行业序列不一致')
    metals=read_zip_series('M6314426')
    gxrows=[]
    for r,q in zip(series,industry['gx']):
        ym=r['period']
        subset=[metals[ym] if col=='M6314426' else float(r[col]) for col in GX_ORDER]
        a,b,c,h=q['values']
        other=round(b-math.fsum(subset),6)
        if not 0<other<b or abs(a+b+c+h-q['total'])>.02001:
            raise ValueError('广西第二产业分项待核对 '+ym)
        gxrows.append(dict(ym=ym,total=q['total'],secondary=b,values=[*subset,other,a,c,h],kind='month'))
    gx=group('gx','广西','广西壮族自治区统计局',GX_NAMES+['其他第二产业','第一产业','第三产业','城乡居民'],gxrows)
    gx['codes']=GX_ORDER+['M6314419 减七项','M6314418','M6314428','M6314429']
    industrial=read_zip_series('M6407518')
    totals=read_zip_series('M6310014')
    hnrows=[]
    for ym in sorted(industrial):
        if not '2022-06'<=ym<='2026-10' or ym.endswith('-01'):
            continue
        total=totals[ym]/10000
        hnrows.append(dict(ym=ym,total=total,values=[industrial[ym]/10000,round(total-industrial[ym]/10000,6)],kind='month'))
    hn=group('hn','海南','海南省统计局',['工业','工业以外用电'],hnrows)
    hn['codes']=['M6407518','M6310014 减 M6407518']
    focus=[]
    for r in read_csv('national-focus-monthly.csv'):
        ym=r['period']
        vals=[float(r[k]) for k in ('industrial','advanced','charge','internet')]
        rates=[float(r[k+'_yoy']) for k in ('industrial','advanced','charge','internet')]
        if not (0<vals[1]<vals[0]<=cnrows[ym]['levels'][2] and 0<math.fsum(vals[2:])<=cnrows[ym]['levels'][3]):
            raise ValueError('行业与所属产业量值不符')
        focus.append(dict(ym=ym,values=vals,rates=rates,advanced=r['adv_name'],url=cnrows[ym]['url']))
    if [q['ym'] for q in focus]!=[f'2026-{m:02d}'for m in range(3,11)]:
        raise ValueError('重点行业月表不完整')
    gd=read_zip_series('M6407512')
    data=dict(asOf=national['asOf'],groups=[cn,gx,hn],regions=result['regions'],focus=focus,
              releases=[r for r in industry['releases'] if r['id'] in ('gd','yn','gz')],gdAudit={k:gd.get(k) for k in ['2026-02','2026-03','2026-04','2026-09']})
    write(DEST,data,True)
    print('全国、广西、海南分项记录', [len(g['history']) for g in data['groups']], '重点行业',len(focus),'个月，分省经济指标',len(result['regions']),'组。')


def preview():
    css='\n'.join((ROOT/f).read_text('utf8') for f in ['monthly-study.css','sector-study.css'])
    js='\n'.join((ROOT/f).read_text('utf8') for f in ['sector-core.js','sector-study.js'])
    data=DEST.read_text('utf8').replace('<',r'\u003c')
    html="""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>分行业用电预测与偏差分解 · 能源电力供需实验室</title>
<style>body{background:#f2f6f6;margin:0}main{max-width:1210px;margin:auto;padding:clamp(8px,2.6vw,36px)}
@media print{main{padding:0}}</style><style>"""+css+"</style></head><body><main></main>\n<script>"+js.replace("</script",r"<\/script")+"\nSectorStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/'docs/branch1-sector.html').write_bytes(html.encode('utf8'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
