"""Build the self-contained Guangdong scenario sheet from the same code and data as the site."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'docs' / 'branch1-guangdong.html'


def text(path):
    return (ROOT / path).read_text(encoding='utf-8-sig')


def document():
    data = json.loads(text('data/forecast/dual-scale-forecast-benchmarks.json'))
    reg = next(r for r in data['regionsShortTerm'] if r['id'] == 'gd')
    keys = [reg['station'], reg['peakBalance']['primaryBasin']]
    payload = {
        'watch': json.loads(text('data/forecast/guangdong-fuel-watch.json')),
        'bench': {
            'updatedAt': data['updatedAt'],
            'regionsShortTerm': [reg],
            'extremeFits14Stations': {k: data['extremeFits14Stations'][k] for k in keys},
        },
    }
    obj = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':')).replace('<',r'\u003c')
    js = '\n'.join(text(f).replace('</script', r'<\/script') for f in ('batch6-forecast.js', 'gd-fuel.js'))
    return f'''<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>广东气电成本与迎峰平衡 · 供需实验室</title>
<style>
body{{margin:0;padding:clamp(4px,2.5vw,32px);background:#edf3f4}}
main{{max-width:1240px;margin:auto}}
{text("gd-fuel.css")}
</style></head>
<body><main id="gd"><noscript>请在启用 JavaScript 的浏览器中打开本地试算页。</noscript></main>
<script>{js}
window.LabGdFuel.render(document.getElementById('gd'),'offline',{obj});
</script></body></html>
'''


if __name__ == '__main__':
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(document().encode('utf-8'))
    print(OUTPUT.name, OUTPUT.stat().st_size, 'bytes')
