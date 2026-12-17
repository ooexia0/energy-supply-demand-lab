# -*- coding: utf-8 -*-
"""生成独立单文件试用页，复用平台模块与公开底表，不访问网络。"""
from base64 import b64encode
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"docs/branch1-offline.html"


def text(path):
    return (ROOT/path).read_text(encoding="utf-8-sig")


def build():
    files=["data/forecast/project-study.json","data/forecast/cities-study.json","data/forecast/climate-study.json","data/forecast/sector-study.json","data/forecast/national-study.json","data/forecast/industry-study.json","data/forecast/monthly-study.json","data/econ/annual-review.json","data/ingest/provincial-sector-benchmarks.json",
           "data/forecast/dual-scale-forecast-benchmarks.json","assets/public-data/electricity-demand.json"]
    fixtures={"./"+path:json.loads(text(path)) for path in files}
    # 只打包用电景气和样本核对需要的年月与分省序列。
    demand=fixtures["./"+files[-1]]
    demand.pop("global",None)
    data=json.dumps(fixtures,ensure_ascii=False,separators=(",",":"),allow_nan=False).replace("<","\\u003c")
    src="\n".join(text(p) for p in ["project-core.js","project-study.js","cities-core.js","cities-study.js","climate-core.js","climate-study.js","sector-core.js","sector-study.js","national-core.js","national-study.js","industry-core.js","industry-study.js","monthly-core.js","monthly-study.js","annual-review.js","batch6-forecast.js","batch7-advanced-tools.js","batch8-power-econ-models.js"])
    css=text("monthly-study.css")+"\n"+text("project-study.css")+"\n"+text("cities-study.css")+"\n"+text("climate-study.css")+"\n"+text("sector-study.css")+"\n"+text("national-study.css")+"\n"+text("industry-study.css")+"\n"+text("step2-tools.css")+"\n"+text("governance-ui.css").split("/* 年度用电与实际 GDP 同比核对 */")[-1]
    csv=b64encode((ROOT/"data/econ/annual-review.csv").read_bytes()).decode("ascii")
    html="""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>年度用电核对与供需测算 · 能源电力供需实验室</title>
<style>
*{box-sizing:border-box}body{background:#f2f6f4;margin:0;color:#163632;font:15px/1.65 "Microsoft YaHei",sans-serif}
main,nav,.intro{max-width:1170px;margin:auto;padding:0 20px}main{padding-bottom:48px}
.intro{padding-top:24px;display:flex;align-items:center;justify-content:space-between;color:#46655d}
.intro strong{color:#114d47;font-size:20px;letter-spacing:.03em}
nav{display:flex;flex-wrap:wrap;gap:10px;margin:20px auto;padding-bottom:14px;border-bottom:1px solid #c7d9d0}
button,select,input{font:inherit;max-width:100%}button{cursor:pointer}nav button{background:transparent;color:#215149;font-weight:600;border:0;padding:8px 15px;border-radius:6px}
nav [aria-pressed=true]{background:#0f675b;color:white}
#models input{width:8em;padding:7px;border-radius:6px;border:1px solid #9cbcb3}
#models{padding:24px;background:white;border:1px solid #dbe6e0;border-radius:10px}
#models h2{font-size:22px;margin-top:0}#models output{display:block;background:#eaf5ef;color:#0d5249;padding:16px 22px;margin-top:18px;font-size:17px}
.s2-table-wrap{overflow-x:auto;max-width:100%}.s2-wrap>*{min-width:0}
@media(max-width:640px){nav,.intro,main{padding-inline:10px}.intro{font-size:11px}.intro strong{font-size:16px}nav{gap:4px;margin:10px auto;display:grid;grid-template-columns:repeat(3,1fr)}nav button{font-size:13px;padding:6px 4px}main{font-size:14px}}
@media print{nav,.intro{display:none!important}body,html{background:white}}
"""+css+"""
</style></head><body>
<div class="intro"><strong>能源电力供需实验室</strong><span>本地研究版　/　用电与预测</span></div>
<nav aria-label="切换工具"><button data-v="pe-gap-elasticity">年度核对</button><button data-v="national">全国用电量预测</button><button data-v="monthly">五省区月度用电</button><button data-v="industry">产业用电与预测检验</button><button data-v="sector">分行业预测与偏差</button><button data-v="climate">气温与用电增量</button><button data-v="cities">多城气温与择优</button><button data-v="projects">产业项目与用电增量</button><button data-v="forecast">月度预测与迎峰</button><button data-v="pe-prosperity">分月景气</button><button data-v="pe-did">事件对照</button><button data-v="model-ensemble">组合复算</button></nav>
<main id="work"></main>
<script>
const inputs="""+data+""";
window.fetch=async url=>{if(!Object.hasOwn(inputs,url))throw Error("本地试用页未包含该资料");return {ok:true,json:async()=>inputs[url]};};
</script><script>
"""+src+"""
</script><script>
const host=document.querySelector('#work'), models=window.LabBatch8PowerEcon;
function example(el){
 el.innerHTML='<section id="models"><h2>三组预测结果的极差率是多少</h2><p>填入同一地区、同一年度的用电量预测，单位为亿千瓦时。下表预置验算数据，未接入实际模型运行结果。</p><div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>方法</th><th>预测电量</th><th>相对权重</th></tr></thead><tbody>'+
 ['产电耦合','中长期去重','终端能流'].map((name,i)=>'<tr><td>'+name+'</td><td><input type="number" min="0" step="any" aria-label="'+name+'电量" data-value value="'+[100,120,100][i]+'"></td><td><input type="number" min="0" step="any" aria-label="'+name+'权重" data-weight value="'+[35,35,30][i]+'"></td></tr>').join('')+'</tbody></table></div><output aria-live="polite"></output><p>组合值为各项电量与权重乘积之和除以权重总和。极差率为最大、最小电量之差除以组合值。</p><button type="button" class="s2-btn">恢复算例</button></section>';
 const read=q=>Array.from(el.querySelectorAll(q),x=>x.valueAsNumber);
 const refresh=()=>{const cmp=window.LabBatch7Tools.compareModels(read('[data-value]'),read('[data-weight]'));
 el.querySelector('output').textContent=(cmp.ens===null?'':'组合值 '+cmp.ens.toFixed(2)+' 亿千瓦时。')+cmp.text};
 el.querySelector('button').onclick=()=>example(el);
 el.querySelectorAll('input').forEach(x=>x.oninput=refresh);refresh();
}
const pages={projects:m=>window.ProjectStudy.render(m),cities:m=>window.CitiesStudy.render(m),climate:m=>window.ClimateStudy.render(m),sector:m=>window.SectorStudy.render(m),national:m=>window.NationalStudy.render(m),industry:m=>window.IndustryStudy.render(m),monthly:m=>window.MonthlyStudy.render(m),'pe-gap-elasticity':models.peGapElasticity,'pe-prosperity':models.historicProsperity,'pe-did':models.historicDid,
 'model-ensemble':example,forecast:m=>window.LabBatch6Forecast.renderMonthlyStudy(m,'forecast')};
function show(){
 const key=location.hash.split('/')[1]||'pe-gap-elasticity';
 const mount=document.createElement('div');host.replaceChildren(mount);
 document.querySelectorAll('[data-v]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.v===key)));
 if(Object.hasOwn(pages,key))pages[key](mount);
 else mount.innerHTML='<p>这项工具请在完整本地平台查看。上方菜单可切换各项功能。</p>';
 window.scrollTo(0,0);
}
document.querySelectorAll('[data-v]').forEach(btn=>btn.onclick=()=>{location.hash='#tools/'+btn.dataset.v});
window.addEventListener('hashchange',show);
show();
</script></body></html>"""
    html=html.replace('href="./data/econ/annual-review.csv" download','href="data:text/csv;base64,'+csv+'" download="annual-review.csv"')
    OUT.write_bytes(html.encode("utf-8"))
    print("Offline review",OUT.name,OUT.stat().st_size)


if __name__=="__main__":
    build()
