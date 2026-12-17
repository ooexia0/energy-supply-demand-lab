"""Assemble a reproducible, local panel. Never fill a province from a city or from YTD differences."""
import argparse
import csv
import json
import math
from pathlib import Path

from build_batch6_assets import ROOT, OUT_DIR, OUT_JSON, read_zip_series, shift_ym

DEST = OUT_DIR / "industry-study.json"
INFO = {
    "gd": ("M0004462", "gd_ic_10k", "S0080166", "集成电路", "万块"),
    "gx": ("M0004465", "gx_metals_t", "S0077665", "十种有色金属", "吨"),
    "yn": ("M0004480", "yn_metals_t", "S0077669", "十种有色金属", "吨"),
    "gz": ("M0004477", "gz_phosphate_t", "S0076442", "磷矿石", "吨"),
    "hn": ("M0004468", "hn_refining_t", "S0094232", "原油加工量", "吨"),
}
GX_IDS = ["M6314417", "M6314418", "M6314419", "M6314428", "M6314429"]
# Distinct public releases are kept separate from the single-month model.
RELEASES = [
    dict(id="gd", period="2026年1—6月", total=4714.83,
         values=[85.63,2735.42,1148.51,741.23], rates=[9.49,7.69,12.51,6.65],
         source="深圳能源集团2026年半年度报告摘要，第5页",
         url="https://disc.static.szse.cn/disc/disk03/finalpage/2026-08-26/6db14f59-46b1-4ab1-880b-ff264a4b9d5e.PDF#page=5"),
    dict(id="gd", period="2026年1—9月", total=7759.96,
         values=[None,4373.87,None,None], rates=[None,7.41,None,None],
         source="人民日报，广东第二产业用电",
         url="https://paper.people.com.cn/rmrb/pc/content/202610/12/content_30185109.html"),
    dict(id="yn", period="2026年1—10月", total=2539.64,
         values=[None]*4, rates=[15.1,4.4,11.6,1.4],
         source="云南网，云南省经济运行情况",
         url="https://finance.yunnan.cn/system/2026/11/20/034199136.shtml"),
    dict(id="gz", period="2026年1—6月", total=1047.80,
         values=[11.75,594.88,200.29,240.88], rates=[5.87,6.79,.03,2.1],
         source="贵州省能源局引述贵州省电力行业协会",
         url="https://nyj.guizhou.gov.cn/zwgk/xxgkml/zdlyxx/tjsj/202609/t20260904_90821896.html"),
    dict(id="gz", period="2026年6月", total=166.11,
         values=[1.98,100.01,32.61,31.51], rates=[2.87,5.03,6.58,2.24],
         source="贵州省能源局引述贵州省电力行业协会",
         url="https://nyj.guizhou.gov.cn/zwgk/xxgkml/zdlyxx/tjsj/202609/t20260904_90821896.html"),
    dict(id="hn", period="2026年1—6月", total=293.54,
         values=[None]*4, rates=[5.99,8.23,15.71,15.96],
         source="中国能源新闻网，海南上半年用电",
         url="https://cpnn.com.cn/news/dianli2023/202607/t20260717_1902861.html"),
    dict(id="sum", period="2026年1—10月", total=None,
         values=[None]*4, shares=[1.8,59.3,21.6,17.3], rates=[7.4,6.5,9.6,4.3],
         source="南方电网，经营区用电结构（国资委网站）",
         url="https://wap.sasac.gov.cn/n2588025/n2588124/c36281652/content.html"),
]


def read_table(filename, expected):
    with (OUT_DIR/filename).open(encoding="utf-8-sig",newline="") as f:
        raw=list(csv.DictReader(f))
    if [r['period'] for r in raw] != expected:
        raise ValueError(f"缺失、乱序或重复月份 {filename}")
    numbers = {r['period']:{k:float(v) for k,v in r.items() if k!='period'} for r in raw}
    if any(not math.isfinite(v) or v<=0 for r in numbers.values() for v in r.values()):
        raise ValueError(f"非正数或非法数据 {filename}")
    return numbers


def build():
    monthly=json.loads((OUT_DIR/'monthly-study.json').read_bytes())
    bench={r['id']:r for r in json.loads(OUT_JSON.read_bytes())['regionsShortTerm']}
    if monthly["asOf"]!='2026-10':
        raise ValueError("请同步更新经济指标和模型验证窗口")
    dates=[shift_ym("2021-05",i) for i in range(66) if shift_ym("2021-05",i)[5:]>"02"]
    prod=read_table('south-industry-output.csv',dates)
    gxdates=[shift_ym('2022-02',i) for i in range(57)
             if shift_ym('2022-02',i)[5:]!='01' and shift_ym('2022-02',i)!='2022-04']
    gx=read_table('gx-sector-monthly.csv',gxdates)
    if any(abs(row["total"]*2-math.fsum(row.values()))>.020001 for row in gx.values()):
        raise ValueError("广西分项与总量超出取整核对范围")
    sectors=[dict(ym=d, total=q["total"], values=[q[k] for k in ('primary','secondary','tertiary','household')])
             for d,q in gx.items()]
    result=dict(asOf=monthly["asOf"],outputDate='2026-11-18',gxDate='2026-12-02',
                regions=[],gx=sectors,gxIds=GX_IDS,releases=RELEASES)
    for m in monthly["regions"]:
        key=m["id"]
        va,col,code,name,unit=INFO[key]
        series=read_zip_series(va)
        hist={q["ym"]:q["monthly"] for q in m["history"]}
        facts=[dict(ym=d,output=prod[d][col],iva=series[d]) for d in dates]
        if not all(math.isfinite(q['iva']) for q in facts):
            raise ValueError(f"{key} 工业增加值增速缺失")
        records=[dict(ym=q['ym'],base=q['base'],actual=q['actual'],normal=q['predNormal'])
                 for q in bench[key]['backtestFullSeries']]
        if [q['ym'] for q in records] != [d for d in dates if d>='2023-03']:
            raise ValueError("用电量与经济变量检验日期不一致")
        for q in records:
            if q["ym"] in hist:
                q["reported"] = hist[q["ym"]]
                q["reportedPrior"] = hist.get(shift_ym(q["ym"],-12),q["base"])
            if q['ym'] in hist and abs(q['actual']-hist[q['ym']])>.005001:
                raise ValueError('回测样本与原实绩不一致')
        # Same base and precision as the monthly dashboard for the next unobserved month.
        trend=math.fsum(q['actual'] for q in records[-6:])/math.fsum(q['base'] for q in records[-6:])
        next_base=hist['2025-11']
        forecast=dict(ym='2026-11',base=next_base,normal=next_base*trend*m['future']['2026-11']['factor'])
        result["regions"].append(dict(id=key,name=m["name"],ivaId=va,product=name,unit=unit,
            productId=code,monthlyId=m["monthlyId"],facts=facts,records=records,forecast=forecast))
    raw=(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode('utf8')
    if not DEST.exists() or raw!=DEST.read_bytes():
        DEST.write_bytes(raw)
    print(f"经济对照表 {len(dates)} 期 × 5 省区，广西分项 {len(gx)} 期。")


def preview():
    css = "\n".join((ROOT/f).read_text("utf8") for f in ("monthly-study.css","industry-study.css"))
    js = "\n".join((ROOT/f).read_text("utf8") for f in ("industry-core.js","industry-study.js"))
    data = DEST.read_text("utf8").replace("<",r"\u003c")
    page = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>五省区产业用电与预测检验 · 能源电力供需实验室</title>
<style>body{background:#f1f5f5;margin:0}main{max-width:1210px;margin:auto;padding:clamp(9px,2.6vw,38px)}
@media print{main{padding:0}}</style><style>""" + css + """</style></head><body><main></main>
<script>""" + js.replace("</script",r"<\/script") + "\nIndustryStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/"docs/branch1-industry.html").write_bytes(page.encode("utf8"))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
