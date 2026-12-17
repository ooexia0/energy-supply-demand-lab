"""Build a single-file edition of the methods toolbox using the same components as the main website."""
import argparse
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://ooexia0.github.io/energy-supply-demand-lab/'
JS = ['core', 'scope', 'theory-a', 'theory-b', 'theory-c', 'applications', 'frameworks', 'general',
      'policy', 'cases', 'design', 'experiments', 'compare', 'topic', 'methods', 'model-notes', 'match', 'gallery', 'dialogue', 'library']
CSS = ['library', 'experiments', 'policy', 'design', 'compare', 'topic', 'gallery']
RESOURCES = ['data/chunks/policies.json', 'data/policy-text/index.json',
             'data/planning/china-15fyp-panorama.json', 'data/literature/catalog.json']


def read(path):
    return (ROOT / path).read_text(encoding='utf-8-sig')


def embed(value):
    return json.dumps(value, separators=(',', ':'), ensure_ascii=False).replace('<', r'\u003c').replace('>', r'\u003e')


def build():
    scripts = [read(f'rt-{name}.js') for name in JS]
    sheets = [read(f'rt-{name}.css') for name in CSS]
    if any('</script' in text.lower() for text in scripts) or any('</style' in text.lower() for text in sheets):
        raise ValueError('Inline script or style contains a terminating tag.')
    models = [dict(id=i, tab=n) for i, n in re.findall(r'\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"', read('app.js'))]
    if len(models) != 26 or len({m['id'] for m in models}) != 26:
        raise ValueError('Please check the quantitative model directory.')
    snap = read('data/snapshot.js')
    usage = json.JSONDecoder().raw_decode(snap[snap.index('{'):])[0]['toolUsage']
    bundle = {name: json.loads(read(name)) for name in RESOURCES}
    # This is a private export of the public reference materials, never a copy of the user's workspace.
    catalog = bundle[RESOURCES[0]]
    keep = {'id', 'title', 'url', 'date', 'dateType', 'number', 'issuer', 'issuedDate', 'reviewStatus'}
    bundle[RESOURCES[0]] = {'items': [{k: v for k, v in row.items() if k in keep} for row in catalog['items']]}
    papers = bundle[RESOURCES[3]]
    fields = {'title', 'journal', 'pubDate', 'year', 'url', 'oaUrl', 'topics'}
    bundle[RESOURCES[3]] = {'updatedAt': papers['updatedAt'],
        'papers': [{k: v for k, v in row.items() if k in fields} for row in papers['papers']]}
    if not all(x['id'] in bundle[RESOURCES[1]]['documents'] for x in catalog['items']):
        raise ValueError('Some policy references cannot be matched to the reading collection.')
    logo = base64.b64encode((ROOT / 'assets/lab-wordmark-sm.png').read_bytes()).decode('ascii')
    stamp = str(catalog['asOf'])[:10]
    header = '''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>研究方法库与课题选法助手</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#152f42;background:#f3f6f7;font:15px/1.65 'Microsoft YaHei UI','PingFang SC',sans-serif}
html{scroll-padding-top:15px}
a{color:inherit}button,input,textarea,select{font:inherit;color:inherit;max-width:100%}button,summary,select{cursor:pointer}
header.offline{background:#fff;border-bottom:1px solid #d9e4e5}
.off-top,.off-menu,.off-bottom{display:flex;align-items:center;flex-wrap:wrap;max-width:1180px;padding:10px 20px;margin:auto;gap:8px 14px}
.off-top{justify-content:space-between}.off-top img{width:180px;display:block}
.off-top small,.off-bottom{font-size:13px;color:#496773}
.off-menu{border-top:1px solid #e1eaeb;gap:5px}
.off-menu a{color:#314c5a;text-decoration:none;padding:7px 15px;border-radius:6px;font-size:14px;font-weight:600}
.off-menu a:hover{background:#f0f6f7}.off-menu a[aria-current]{background:#096a60;color:#fff}
.rt-page{max-width:1180px;padding:24px 20px;margin:0 auto}
.off-bottom{border-top:1px solid #d6e4e5;justify-content:space-between;padding-bottom:30px}
@media(max-width:650px){.off-menu a{padding:6px 8px;font-size:13px}.off-top,.off-menu,.off-bottom{padding-inline:14px}.off-top img{width:150px}.off-top small{font-size:12px}}
@media print{.offline,footer{display:none}.rt-page{padding:0}}
'''
    page = '''</style></head><body data-page="methods">
<header class="offline">
<div class="off-top"><a href="#methods"><img alt="能源电力供需实验室" src="data:image/png;base64,''' + logo + '''"></a>
<small>研究工具箱　·　电力政策目录截至 '''+stamp+'''</small></div>
<nav class="off-menu" aria-label="研究方法">
<a href="#methods">方法库</a><a href="#methods/cases">应用案例</a><a href="#methods/chat">课题选法</a>
<a href="#methods/studio">课题工作台</a><a href="#methods/compare">多层次研判</a><a href="#methods/design">方案设计</a><a href="#tools">定量模型 ↗</a>
</nav></header>
<main class="rt-page" tabindex="-1"><div id="model-mount"></div></main>
<footer class="off-bottom">关闭或刷新前请导出记录。定量模型、知识图谱和文献原文需联网打开。<a href="#overview">供需研究平台 ↗</a></footer>
<noscript>请在支持 JavaScript 的浏览器中打开。</noscript>
'''
    bridge = r'''
(function(){
  const host=document.querySelector('#model-mount');
  const labels={home:'方法库',read:'方法与应用',chat:'课题选法与方案助手',cases:'应用案例',studio:'课题工作台',compare:'多层次研判',theory:'理论模型',framework:'分析框架',policy:'政策研究',design:'方案设计'};
  function external(el){
    for(const a of el.querySelectorAll('a[href^="#"]')){
      const hash=a.getAttribute('href');
      if(/^#methods(?:\/|$)/.test(hash)||!/^#[a-zA-Z0-9_/-]+$/.test(hash))continue;
      a.href=publicSite+hash;
      a.target='_blank';a.rel='noopener noreferrer';
    }
  }
  function render(){
    const hash=/^#methods(?:\/|$)/.test(location.hash)?location.hash:'#methods';
    const section=hash.split('/')[1]||'home';
    document.title=(Object.hasOwn(labels,section)?labels[section]:'研究方法')+' · 综合研究工具箱';
    for(const a of document.querySelectorAll('.off-menu a')){
      if(a.getAttribute('href')==='#methods'+(section==='home'||section==='read'?'':'/'+section))a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    LabResearchTools.render(host,hash,modelDirectory,()=>({toolUsage:usage}));
    external(document);
    scrollTo(0,0);
  }
  const watcher=new MutationObserver(()=>external(host));
  watcher.observe(host,{childList:true,subtree:true});
  window.addEventListener('hashchange',render);
  render();
})();
'''
    return (header + '\n'.join(sheets) + page + '<script>\nwindow.RTEmbedded=' + embed(bundle)
            + ';\nconst modelDirectory=' + embed(models) + ',usage=' + embed(usage)
            + ',publicSite=' + embed(SITE) + ';\n</script>\n'
            + ''.join('<script>\n'+text+'\n</script>\n' for text in scripts)
            + '<script>'+bridge+'</script>\n</body></html>\n')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('destination', type=Path)
    out = cli.parse_args().destination
    if out.suffix.lower()!='.html':
        cli.error('Choose a new HTML file.')
    html = build()
    with out.open('x',encoding='utf-8',newline='\n') as file:
        file.write(html)
    print(out.resolve(),out.stat().st_size)
