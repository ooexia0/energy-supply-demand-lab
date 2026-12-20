"""按仓库当前公开资料生成动态跟踪的单文件预览。只写入本地 backups 目录。"""
from base64 import b64encode
import sys
import json
from pathlib import Path
import re
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "backups" / "总览动态与AI规划工作台_本地预览.html"


def read(name):
    return (ROOT / name).read_text(encoding="utf-8-sig")


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("<", "\\u003c")


def build(assistant=False):
    # 仅传递跟踪页和原专题用到的文件。处置依据、历史归档和个人输入不在预览内。
    files = {}
    for path in ["assets/public-data/overview-brief.json", "data/tracking/projects.json", "data/tracking/candidates.json",
                 "data/tracking/planning.json", "data/forecast/project-study.json",
                 "data/calendar/release-calendar.json", "assets/public-data/generation.json",
                 "assets/public-data/datacenter-load.json", "data/forecast/guangdong-fuel-watch.json",
                 "data/forecast/dual-scale-forecast-benchmarks.json", "data/chunks/policies.json",
                 "assets/public-data/rag-corpus.json", "data/policy-text/index.json"]:
        obj = json.loads(read(path))
        if path.endswith("/candidates.json"):
            obj = {k: obj[k] for k in ("version", "asOf", "candidates", "reviews")}
        files[path] = obj
    for tag in ("monthly", "national", "industry", "cities", "sector", "climate"):
        path = "data/forecast/" + tag + "-study.json"
        files[path] = json.loads(read(path))
    csv = "data/forecast/monthly-updates.csv"
    files[csv] = read(csv)

    required = set(re.findall(r'lab:([A-Z]\d{7})', read("data/hotspots.json")))
    for archive in sorted((ROOT / "data/lab-series").glob("batch-*.zip")):
        with ZipFile(archive) as z:
            for name in z.namelist():
                code = name.removesuffix(".csv")
                if code in required:
                    files["assets/lab-series/points/" + name] = z.read(name).decode("utf-8-sig")
                    required.remove(code)
    if required:
        raise ValueError(f"缺少专题引用的能源序列 {required}")

    styles = ["style", "dashboard", "hotspot", "dynamic-tracking", "tracking-projects", "project-review",
              "overview-ticker", "overview-brief", "planning-desk", "research-memory", "fuel-security", "park-schedule", "layout",
              "step1-workbench", "step2-tools", "governance-ui", "gd-fuel", "rolling-study", "scenario-workbench",
              "navigation", "briefing", "lab-workbench", "research-assistant", "business-layout"]
    modules = ["batch1-hub", "park-schedule", "batch6-forecast", "gd-fuel", "fuel-security",
               "hotspot", "digest-browser", "dynamic-tracking", "tracking-projects", "tracking-impact", "tracking-worksheet",
               "project-core", "project-revisions", "monthly-register", "indicator-register", "rolling-forecast",
               "adaptive-forecast", "research-scenarios", "forecast-review", "rolling-study", "scenario-workbench",
               "project-review", "dashboard", "overview-ticker", "overview-brief", "planning-desk",
               "research-memory", "memory-ui", "assistant-core", "assistant-forecast",
               "assistant-evidence", "research-assistant"]
    css = "\n".join(read(name + ".css") for name in styles)
    js = "\n;\n".join(read(name + ".js") for name in modules)
    for image in ("claude_panorama.jpg", "claude_framework.jpg"):
        src = "assets/diorama/" + image
        uri = "data:image/jpeg;base64," + b64encode((ROOT / src).read_bytes()).decode("ascii")
        css = css.replace("./" + src, uri)
        js = js.replace("./" + src, uri)
    logo = b64encode((ROOT / "assets/lab-wordmark-sm.png").read_bytes()).decode("ascii")
    snapshot = read("data/snapshot.js")
    if "</script" in (snapshot + js).lower():
        raise ValueError("脚本有结束标记，请检查来源。")
    menu = [("overview", "总览"), ("hotspot", "动态跟踪"), ("hotspot/projects", "重大用电项目"),
            ("hotspot/changes", "项目新披露"), ("hotspot/planning", "规划研究工作台"), ("hotspot/assessment", "项目复核"),
            ("load/monthly", "月度预测"), ("hotspot/calendar", "复核日历"), ("data/calendar", "数据发布日历")]
    links = "".join('<a href="#' + route + '">' + label + '</a>' for route, label in menu)
    header = """<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>动态跟踪 · 能源电力供需实验室</title>
<style>""" + css + """
body{background:#f4f7f6}.dt-offline{background:white;border-bottom:1px solid #d7e6e1}
.dt-offline>.db-wrap{display:flex;align-items:center;justify-content:space-between;gap:8px 26px;flex-wrap:wrap;padding-block:5px}
.dt-offline .dt-banner-links{gap:4px 18px}.dt-offline .dt-banner-links a{font-weight:600}
#preview.bodywrap{padding-top:20px}
.dt-offline .dt-banner{padding:0}
@media(max-width:760px){.dt-offline .dt-banner-links{flex-wrap:nowrap;overflow:auto;padding-bottom:1px}.dt-offline .dt-banner-links a{white-space:nowrap;font-size:13px}.dt-offline>.db-wrap{gap:2px}.dt-offline .dt-banner span{width:auto}}
.dt-banner{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:8px}
.dt-banner img{width:175px;max-width:54%}.dt-banner strong{font-size:18px;border-left:1px solid #c4d8d1;padding-left:16px}
.dt-banner span{color:#57716a;font-size:13px;margin-left:auto}
.dt-banner-links{display:flex;gap:5px 22px;flex-wrap:wrap;margin-top:6px}
.dt-banner-links a{padding:8px 0 10px;text-decoration:none;color:#315750;font-size:15px;border-bottom:3px solid transparent}
.dt-banner-links a[aria-current],.dt-banner-links a:hover{color:#006a60;border-color:#007f72;font-weight:650}
#preview{padding-bottom:52px}#preview>.rr{padding-top:20px}#preview-note{border:1px solid #aacbc3;border-radius:10px;max-width:min(420px,90%);color:#193d37}
#preview-note button{font:inherit;background:#006a60;color:white;border:0;border-radius:6px;padding:6px 14px}
@media(max-width:620px){.dt-banner{gap:10px}.dt-banner span{width:100%;margin:0}.dt-banner-links{gap:0 14px}.dt-banner-links a{font-size:14px}}
</style></head><body><div class="dt-offline"><div class="db-wrap">
<div class="dt-banner"><img alt="能源电力供需实验室" src="data:image/png;base64,""" + logo + """">
<span>本地预览 · 资料截至 """ + files["assets/public-data/overview-brief.json"]["asOf"] + """</span><button class="ra-offline" type="button" id="ra-launch">AI 研究助手</button></div>
<nav class="dt-banner-links" aria-label="本地预览导航">""" + links + """</nav></div></div>
<main id="preview"></main>
<dialog id="preview-note"><b>查看其他栏目</b><p>单文件可用研究助手检索公开资料与测算用电量。查看全部栏目或跨次保存研究记忆，请在本地项目目录双击 start-memory.cmd。</p><form method="dialog"><button type="submit">返回</button></form></dialog>
<script>""" + snapshot + "\nwindow.LabIntelData.digest=" + encode(json.loads(read("data/digest.json"))) + ";\n"
    fetcher = """(function(){
const files=""" + encode(files) + """;
window.fetch=async path=>{
  const key=String(path).replace(/^\\.\\//,'').split('?')[0];
  if(!Object.hasOwn(files,key))return {ok:false,status:404};
  return {ok:true,status:200,json:async()=>files[key],text:async()=>files[key]};
};
})();"""
    router = """
document.querySelector('#ra-launch').onclick=()=>window.LabOpenAssistant();
const box=document.querySelector('#preview');
function draw(){
  if(window.LabPlanningDesk?.allowNavigation?.()===false)return;
  const [area,focus,detail]=location.hash.slice(1).split('/');
  const target=area==='hotspot'?focus:'';
  const overview=!area||area==='overview';
  const name=overview?'#overview':area==='data'?'#data/calendar':area==='load'?'#load/monthly':target==='review'?'#hotspot/projects':
    ['projects','planning','assessment','calendar','changes'].includes(target)?'#hotspot/'+target:'#hotspot';
  for(const a of document.querySelectorAll('.dt-banner-links a')){
    if(a.hash===name)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  const mount=document.createElement('div');
  box.replaceChildren(mount);
  box.className=overview?'':'bodywrap';
  document.body.dataset.page=overview?'overview':area;
  if(overview){
    document.title='总览 · 能源电力供需实验室';
    LabDashboard.render(mount,[],null,null,'',true);
    LabOverviewBrief.mount(mount.querySelector('[data-home-alerts]'),mount.querySelector('[data-home-brief]'));
    window.scrollTo(0,0);
    return;
  }
  if(area==='load'&&['monthly','projects'].includes(focus)){
    document.title='月度预测 · 本地预览';
    LabRolling.mount(mount,focus,node=>node.textContent='历史归档请使用完整本地版。');
    window.scrollTo(0,0);
    return;
  }
  if(area==='data'&&focus==='calendar'){
    LabBatch1Hub.renderReleaseCalendar(mount);
    document.title='数据发布日历 · 本地预览';
    window.scrollTo(0,0);
    return;
  }
  LabHotspot.render(mount,target,detail);
  document.title=LabHotspot.title(target)+' · 本地预览';
  window.scrollTo(0,0);
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a[href^="#"]');
  if(!link||link.hash.startsWith('#hotspot')||['#overview','#load/monthly','#load/projects','#data/calendar'].includes(link.hash)||document.getElementById(link.hash.slice(1)))return;
  event.preventDefault();document.querySelector('#preview-note').showModal();
});
document.addEventListener('submit',event=>{
  if(event.target.id==='lr-lookup'){event.stopImmediatePropagation();event.preventDefault();document.querySelector('#preview-note').showModal()}
},true);
window.addEventListener('hashchange',draw);
draw();
</script></body></html>"""
    output = OUT.with_name("统一AI研究助手_本地预览.html") if assistant else OUT
    if assistant:
        router = router.replace("draw();\n</script>", "draw();\nwindow.LabOpenAssistant();\n</script>")
    output.parent.mkdir(exist_ok=True)
    output.write_bytes((header + fetcher + "\n" + js + "\n;" + router).encode("utf-8"))
    print(output, output.stat().st_size)


if __name__ == "__main__":
    build("--assistant" in sys.argv)
