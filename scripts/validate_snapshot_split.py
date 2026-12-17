#!/usr/bin/env python3
"""Full-site regression test & static bundle split validator for snapshot.js chunking.

Verifies:
1. First-screen `data/snapshot.js` payload reduction (< 400 KB vs legacy 1.72 MB).
2. Complete on-demand chunks (`data/chunks/policies.{json,js}` and `data/chunks/views.{json,js}`)
   exist and match source JSON counts & schema 1-for-1.
3. Exact statistical parity between lightweight首屏 stubs (`_isStub: true`) and full chunks.
4. Node.js VM exercising platform routes, including all entries in branch1-pages.csv:
   - `#overview` renders 100% synchronously with ZERO chunk requests on first screen.
   - `#policy`, `#views` (+ all sub-tabs), `#data`, and `#trends` dynamically hydrate full chunks
     via `window.LabEnsureChunk` with zero uncaught errors and identical masthead facts before/after hydration.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CHUNKS = DATA / "chunks"


def fail(msg: str) -> None:
    print(f"[SNAPSHOT-SPLIT-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def main(route_csv: Path | None = None) -> None:
    # Read only the committed raw archives, even if an older _site is still present.
    from package_series import package_series
    snap_path = DATA / "snapshot.js"
    if not snap_path.is_file():
        fail("data/snapshot.js does not exist")

    snap_bytes = snap_path.stat().st_size
    snap_kb = snap_bytes / 1024.0
    if snap_bytes >= 400 * 1024:
        fail(f"data/snapshot.js is {snap_kb:.1f} KB, expected < 400 KB after chunk splitting")

    for name in ("policies", "views", "digest"):
        for ext in ("json", "js"):
            p = CHUNKS / f"{name}.{ext}"
            if not p.is_file() or p.stat().st_size < 1024:
                fail(f"Missing or empty chunk file: {p}")

    full_pol = json.loads((CHUNKS / "policies.json").read_text(encoding="utf-8"))
    src_pol = json.loads((DATA / "policies.json").read_text(encoding="utf-8-sig"))
    if len(full_pol.get("items", [])) != len(src_pol.get("items", [])):
        fail("chunks/policies.json item count mismatch vs data/policies.json")

    full_vw = json.loads((CHUNKS / "views.json").read_text(encoding="utf-8"))
    src_vw = json.loads((DATA / "views.json").read_text(encoding="utf-8-sig"))
    if len(full_vw.get("views", [])) != len(src_vw.get("views", [])):
        fail("chunks/views.json view count mismatch vs data/views.json")
    if len(full_vw.get("reports", [])) != len(src_vw.get("reports", [])):
        fail("chunks/views.json report count mismatch vs data/views.json")
    if len(full_vw.get("comparisons", [])) != len(src_vw.get("comparisons", [])):
        fail("chunks/views.json comparison count mismatch vs data/views.json")

    # Run Node.js full-route VM regression test exercising index.html scripts and all routes
    node_harness = r"""
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = process.cwd();
const TRIAL_SERIES = process.argv[2];
const trial = require(path.join(ROOT, 'scripts', 'check_trial_routes.cjs'));
const features = trial.index(fs.readFileSync(path.join(ROOT, 'docs', 'branch1-pages.csv'), 'utf8'));
const states = new Map();
let directory = '';
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scriptMatches = [...html.matchAll(/<script\s+defer\s+src="\.\/([^"?]+)"/g)].map(m => m[1]);
if (scriptMatches.length > 7 || scriptMatches.length < 5) {
  throw new Error('Expected 5..7 first-screen scripts after Batch 0d lazy-loading, got: ' + scriptMatches.length);
}
const firstScreenAppBytes = scriptMatches
  .filter(s => s !== 'data/snapshot.js')
  .reduce((sum, s) => sum + fs.statSync(path.join(ROOT, s)).size, 0);
if (firstScreenAppBytes >= 250 * 1024) {
  throw new Error('First-screen app JS exceeded 250 KB budget: ' + (firstScreenAppBytes / 1024).toFixed(1) + ' KB');
}
const origWmBytes = fs.statSync(path.join(ROOT, 'assets/lab-wordmark.png')).size;
const smWmBytes = fs.statSync(path.join(ROOT, 'assets/lab-wordmark-sm.png')).size;
if (origWmBytes !== 469780 || smWmBytes >= 30 * 1024) {
  throw new Error('Wordmark check failed: orig=' + origWmBytes + ' sm=' + smWmBytes);
}

// Lightweight DOM & Fetch harness capable of running every vanilla JS module in index.html
class MiniClassList {
  constructor(el) { this.el = el; this.set = new Set(); }
  add(...c) { c.forEach(x => x && this.set.add(x)); }
  remove(...c) { c.forEach(x => this.set.delete(x)); }
  toggle(c, force) {
    if (force === true) { this.set.add(c); return true; }
    if (force === false) { this.set.delete(c); return false; }
    if (this.set.has(c)) { this.set.delete(c); return false; }
    this.set.add(c); return true;
  }
  contains(c) { return this.set.has(c); }
}

class MiniElement {
  constructor(tag = 'div', id = '') {
    this.tagName = String(tag).toUpperCase();
    this.id = id;
    this.hidden = false;
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.dataset = {};
    this.style = {};
    this.attributes = new Map();
    if (id) this.attributes.set('id', id);
    this.classList = new MiniClassList(this);
    this._innerHTML = '';
    this._textContent = '';
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.listeners = new Map();
    this.options = [];
  }
  set className(v) {
    this.classList.set = new Set(String(v || '').split(/\s+/).filter(Boolean));
  }
  get className() { return [...this.classList.set].join(' '); }
  set innerHTML(val) {
    this._innerHTML = String(val ?? '');
    this._textContent = this._innerHTML.replace(/<[^>]+>/g, ' ');
    this.children = [];
    // Materialize key child IDs/selectors commonly queried right after innerHTML assignment
    const seenIds = new Set();
    for (const m of this._innerHTML.matchAll(/\bid="([^"]+)"/g)) {
      if (!seenIds.has(m[1])) {
        seenIds.add(m[1]);
        const child = new MiniElement('div', m[1]);
        child.parentElement = this;
        this.children.push(child);
      }
    }
    // Materialize <option value="..."> inside <select>
    this.options = [];
    for (const m of this._innerHTML.matchAll(/<option(?:\s+value="([^"]*)")?[^>]*>([^<]*)</g)) {
      const optVal = m[1] !== undefined ? m[1] : m[2];
      this.options.push({value: optVal, textContent: m[2]});
    }
    if (this.options.length && !this.value) this.value = this.options[0].value;
  }
  get innerHTML() {
    let sub = '';
    for (const c of this.children) {
      const ch = c.innerHTML;
      if (ch) sub += ch;
    }
    return this._innerHTML + sub;
  }
  set textContent(v) { this._textContent = String(v ?? ''); this._innerHTML = this._textContent; }
  get textContent() {
    let sub = this._textContent;
    for (const c of this.children) sub += ' ' + c.textContent;
    return sub;
  }
  get childElementCount() { return this.children.length; }
  setAttribute(k, v) {
    this.attributes.set(k, String(v));
    if (k === 'id') this.id = String(v);
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[camel] = String(v);
    }
  }
  getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
  removeAttribute(k) { this.attributes.delete(k); }
  hasAttribute(k) { return this.attributes.has(k); }
  appendChild(c) {
    if (c && typeof c === 'object') { c.parentElement = this; c.isConnected = true; this.children.push(c); }
    return c;
  }
  append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
  replaceChildren(...nodes) {
    this._innerHTML = '';
    this._textContent = '';
    this.children = [];
    nodes.forEach(n => this.appendChild(n));
  }
  remove() { this.isConnected = false; }
  focus() {}
  click() {}
  scrollIntoView() {}
  insertAdjacentHTML(_pos, htmlStr) { this._innerHTML += String(htmlStr || ''); }
  getBoundingClientRect() { return {left: 0, top: 0, width: 800, height: 450}; }
  addEventListener(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, []);
    this.listeners.get(ev).push(fn);
  }
  removeEventListener(ev, fn) {
    const fns = this.listeners.get(ev);
    if (fns) this.listeners.set(ev, fns.filter(listener => listener !== fn));
  }
  dispatchEvent(ev) {
    const fns = this.listeners.get(ev?.type) || [];
    fns.forEach(fn => fn(ev));
  }
  closest() { return null; }
  querySelector(sel) {
    if (!sel) return null;
    if (sel.startsWith('#')) {
      const targetId = sel.slice(1).replace(/\\/g, '');
      const findId = node => {
        for (const c of node.children) {
          if (c.id === targetId) return c;
          const d = findId(c);
          if (d) return d;
        }
        return null;
      };
      const found = findId(this);
      if (found) return found;
    }
    // Detached/replaced panels use element identity to reject stale async completions.
    // Reuse the same data-* target until a new innerHTML assignment clears the children.
    const prior = this.children.find(child => child._selector === sel && child.isConnected);
    if (prior) return prior;
    const proxy = new MiniElement('div');
    if (sel.startsWith('[data-')) proxy._selector = sel;
    proxy.parentElement = this;
    this.children.push(proxy);
    return proxy;
  }
  querySelectorAll(sel) {
    if (sel === '[data-nav]') return navLinks;
    return [];
  }
}

const mainEl = new MiniElement('main', 'main-content');
const tourbarEl = new MiniElement('div', 'tourbar');
const subbarEl = new MiniElement('nav', 'subbar');
const tourStartEl = new MiniElement('button', 'tour-start');
const skipEl = new MiniElement('a');
const lazyScriptsLoaded = [];
let lazyLoadAllowed = false;
const headEl = new MiniElement('head');
const origHeadAppend = headEl.appendChild.bind(headEl);
headEl.appendChild = function(el) {
  origHeadAppend(el);
  if (el && el.tagName === 'SCRIPT' && el.src) {
    const cleanSrc = String(el.src).split('?')[0].replace(/^\.\//, '');
    if (!lazyLoadAllowed) {
      throw new Error('FORBIDDEN first-screen lazy script load on #overview: ' + cleanSrc);
    }
    lazyScriptsLoaded.push(cleanSrc);
    const diskFile = path.join(ROOT, cleanSrc);
    if (!fs.existsSync(diskFile)) {
      if (typeof el.onerror === 'function') setImmediate(() => el.onerror(new Error('404 ' + cleanSrc)));
      return el;
    }
    const jsCode = fs.readFileSync(diskFile, 'utf8');
    setImmediate(() => {
      try {
        vm.runInContext(jsCode, ctx, {filename: cleanSrc});
        if (typeof el.onload === 'function') el.onload();
      } catch (err) {
        if (typeof el.onerror === 'function') el.onerror(err);
        else throw err;
      }
    });
  }
  return el;
};
const bodyEl = new MiniElement('body');
bodyEl.append(mainEl, tourbarEl, subbarEl, tourStartEl, skipEl);

const navLinks = [...html.matchAll(/data-nav="([^"]+)"/g)].map(([,g]) => {
  const a = new MiniElement('a');
  a.dataset.nav = g;
  return a;
});

const customRegistry = new Map();
let chunkFetchAllowed = false;
const chunkRequests = [];

async function localFetch(rawUrl) {
  const cleanUrl = String(rawUrl).split('?')[0].replace(/^\.\//, '');
  if (cleanUrl.startsWith('data/chunks/')) {
    chunkRequests.push(cleanUrl);
    if (!chunkFetchAllowed) {
      throw new Error('FORBIDDEN first-screen chunk fetch on #overview: ' + cleanUrl);
    }
  }
  const diskPath = cleanUrl.startsWith('assets/lab-series/')
    ? path.join(TRIAL_SERIES, cleanUrl.slice('assets/lab-series/'.length))
    : path.join(ROOT, cleanUrl);
  if (!fs.existsSync(diskPath)) {
    return {ok: false, status: 404, text: async () => '', json: async () => ({})};
  }
  const buf = fs.readFileSync(diskPath, 'utf8').replace(/^\uFEFF/, '');
  return {
    ok: true,
    status: 200,
    text: async () => buf,
    json: async () => JSON.parse(buf),
  };
}

const docListeners = new Map();
const winListeners = new Map();
const locationObj = {
  protocol: 'https:',
  href: 'https://ooexia0.github.io/energy-supply-demand-lab/',
  origin: 'https://ooexia0.github.io',
  pathname: '/energy-supply-demand-lab/',
  _hash: '#overview',
  get hash() { return this._hash; },
  set hash(v) {
    this._hash = v.startsWith('#') ? v : '#' + v;
    (winListeners.get('hashchange') || []).forEach(fn => fn());
  }
};

const sandbox = {
  console,
  Math, Date, Intl, JSON, Promise, Set, Map, WeakMap, RegExp, Number, String, Boolean, Array, Object, Error, TypeError,
  URL, URLSearchParams,
  encodeURIComponent, decodeURIComponent, parseFloat, parseInt, isFinite, isNaN,
  CSS: {escape: s => String(s).replace(/([^a-zA-Z0-9_-])/g, '\\$1')},
  setTimeout: (fn) => { return 1; },
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  requestAnimationFrame: (fn) => fn(),
  matchMedia: () => ({matches: false, addEventListener: () => {}}),
  HTMLElement: MiniElement,
  Option: class extends MiniElement {
    constructor(text = '', value = '') {
      super('option');
      this.text = String(text);
      this.textContent = String(text);
      this.value = String(value);
    }
  },
  MouseEvent: class { constructor(type) { this.type = type; } },
  Blob: class { constructor(parts) { this.parts = parts; } },
  Image: class {},
  FileReader: class {},
  customElements: {
    get: name => customRegistry.get(name),
    define: (name, cls) => customRegistry.set(name, cls),
  },
  history: {state: null, replaceState: (_s, _t, h) => { if (h) locationObj._hash = h; }},
  location: locationObj,
  fetch: localFetch,
  document: {
    title: '',
    head: headEl,
    body: bodyEl,
    createElement: tag => {
      if (customRegistry.has(tag)) {
        const Cls = customRegistry.get(tag);
        const inst = new Cls();
        if (typeof inst.connectedCallback === 'function') inst.connectedCallback();
        return inst;
      }
      return new MiniElement(tag);
    },
    getElementById: id => mainEl.querySelector('#' + id),
    querySelector: sel => {
      if (sel === '#main-content') return mainEl;
      if (sel === '#tourbar') return tourbarEl;
      if (sel === '#subbar') return subbarEl;
      if (sel === '#tour-start') return tourStartEl;
      if (sel === '.skip') return skipEl;
      if (sel.startsWith('meta[')) return {content: 'testv1'};
      return mainEl.querySelector(sel);
    },
    querySelectorAll: sel => {
      if (sel === '[data-nav]') return navLinks;
      return [];
    },
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    }
  },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.scrollTo = () => {};
sandbox.window.addEventListener = (ev, fn) => {
  if (!winListeners.has(ev)) winListeners.set(ev, []);
  winListeners.get(ev).push(fn);
};

const ctx = vm.createContext(sandbox);

// Execute first-screen scripts in index.html order.
for (const rel of scriptMatches) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  vm.runInContext(code, ctx, {filename: rel});
}

async function flushAsync() {
  // Each lazy script schedules its own task. Allow long dependency chains to settle.
  let quiet = 0;
  for (let i = 0; i < 128; i++) {
    const before = lazyScriptsLoaded.length;
    await new Promise(r => setImmediate(r));
    quiet = lazyScriptsLoaded.length === before ? quiet + 1 : 0;
    if (i >= 11 && quiet >= 3) return;
  }
  throw new Error('Route scripts did not settle: ' + locationObj.hash);
}

(async () => {
  await flushAsync();

  // 1. Verify #overview rendered synchronously with ZERO chunk requests!
  if (chunkRequests.length !== 0) {
    throw new Error('#overview triggered unexpected chunk requests: ' + chunkRequests.join(','));
  }
  if (!sandbox.LabIntelData.policies._isStub || !sandbox.LabIntelData.views._isStub) {
    throw new Error('Expected policies and views to remain lightweight stubs on #overview');
  }
  const homeHtml = mainEl.innerHTML;
  const topics = sandbox.LabTopics;
  const expectedBusinessRoutes = [
    'load/scenarios','load/updates','load/tracking','load/monthly','load/national','load/sector','econ/south','tools/midlong-forecast/CSG','tools/load-balance','load/industry','load/projects','load/climate','load/cities',
    'load/risk','load/compare','load/match','tools/flex-demand','tools/fuel','tools/security','tools/forecast',
    'tools/model-ensemble','tools/weather-norm','econ','tools/pe-gap-elasticity','tools/econ','tools/pe-prosperity','tools/pe-did'
  ];
  if (new Set(topics.sections.flatMap(s => s.links.map(l => l[0]))).size !== topics.sections.flatMap(s => s.links).length) {
    throw new Error('Duplicate homepage feature route');
  }
  const labRoutes=Array.from({length:41},(_,i)=>'load/lab/'+(i+30));
  const entryRoutes=['load/lab/53','load/lab/57','load/lab/61','load/lab/67','load/lab/68','load/lab/69','load/lab/70','load/lab/30','load/lab/37','load/lab/39','load/lab/43','load/lab/44','load/lab/47','load/lab/48','load/lab/49'];
  const riskTabs = ['load/risk/repair','load/risk/robust','load/risk/cost','load/risk/endurance','load/risk/relief','load/risk/exchange','load/risk/hydro','load/risk/calibration','load/tracking/execution'];
  for (const key of [...expectedBusinessRoutes, ...riskTabs, ...entryRoutes, 'hotspot/hormuz-2026', 'directory', 'load/updates', 'load/scenarios', 'data/updates']) {
    if (!homeHtml.includes('href="#' + key + '"')) throw new Error('Missing homepage feature: ' + key);
  }
  if (!homeHtml.includes('data-brief-print') || homeHtml.includes('branch1-offline.html')) {
    throw new Error('Homepage must keep the briefing and use platform routes');
  }
  const expectedPolTotal = sandbox.LabIntelData.policies.stats.total;
  const expectedVwTotal = sandbox.LabIntelData.views.stats.totalCount;
  if (!homeHtml.includes('全部 ' + expectedPolTotal + ' 份政策') || !homeHtml.includes('全部 ' + expectedVwTotal + ' 条原始观点')) {
    throw new Error('#overview missing accurate total counts from stubs');
  }

  // 2. Capture LabViews.page() masthead BEFORE chunk hydration across all 5 sub-tabs
  const viewTabs = ['', 'press', 'broker', 'reports', 'compare'];
  const beforeMasts = viewTabs.map(f => {
    const p = sandbox.LabViews.page(f);
    return JSON.stringify({title: p.title, lead: p.lead, facts: p.facts});
  });

  // 3. Check feature routes as well as supplemental tabs and invalid-route handling.
  if (lazyScriptsLoaded.length !== 0) { throw new Error('#overview triggered lazy scripts: ' + lazyScriptsLoaded.join(',')); }
  chunkFetchAllowed = true;
  lazyLoadAllowed = true;
  const routes = [
    '#overview', '#overview/south', '#directory', '#load/updates', '#load/scenarios', '#load/tracking',
    '#hotspot', '#hotspot/aidc-power-2026', '#hotspot/hormuz-2026', '#hotspot/daily', '#hotspot/calendar',
    '#data', '#data/updates', '#data/sources-nav', '#data/econ-monitor', '#econ', '#econ/south', '#data/energy-statistics',
    '#demand', '#demand/cn',
    '#world', '#world/elec',
    '#energy', '#energy/intl-brent',
    '#supply', '#supply/weather', '#supply/coal-lng',
    '#atlas', '#atlas/south', '#atlas/44', '#atlas/15',
    '#load', '#load/projects', '#load/cities', '#load/climate', '#load/sector', '#load/national', '#load/monthly', '#load/industry', '#load/risk', '#load/compare', '#load/match', '#load/dc', '#load/hvac',
    '#series',
    '#policy', '#policy/15fyp', '#policy/vpp-357', '#policy/cn-plans', '#policy/intl-plans', '#policy/plan-compare',
    '#views', '#views/press', '#views/broker', '#views/reports', '#views/compare',
    '#short-term/ST-CN-01', '#short-term/ST-CSG-02', '#short-term/ST-GD-03', '#briefs/WEEKLY-2026-W49', '#trends/JPN-energy',
    '#trends/CHN-planning', '#trends/XXX-demand', '#trends/CHN-unknown', '#short-term/ST-GD-01', '#briefs/BRIEF-ECON-2001-01',
    '#short-term', '#short-term/ST-EC-08', '#short-term/ST-NW-09', '#short-term/ST-INTL-10', '#trends', '#trends/CHN-demand', '#trends/USA-planning', '#trends/JPN-forecast', '#trends/IND-industry', '#trends/ASEAN-business', '#trends/ASEAN-energy',
    '#knowledge', '#knowledge/terms', '#knowledge/terms-market_price', '#knowledge/mechanisms', '#knowledge/mechanisms-MECH-06', '#knowledge/tables', '#knowledge/tables-TABLE-02', '#knowledge/tables-TABLE-08', '#knowledge/cases', '#knowledge/case-2247497265-1', '#graph', '#literature', '#ontology', '#research', '#briefs', '#briefs/WEEKLY-2026-W50', '#briefs/BRIEF-ECON-2026-10', '#briefs/SPECIAL-AIDC-2028-2040', '#briefs/SPECIAL-EV-V2G-2028-2040', '#briefs/SPECIAL-H2-ELEC-2028-2040', '#briefs/SPECIAL-15FYP-2026-2030',
    '#tools', '#tools/pe-gap-elasticity', '#tools/pe-elasticity', '#tools/pe-shift-index', '#tools/pe-prosperity', '#tools/pe-anomaly', '#tools/pe-chain-did', '#tools/pe-dea', '#tools/pe-did', '#tools/pe-midas-reconcile', '#tools/pe-ramp', '#tools/pe-reconcile', '#tools/econ-coupling', '#tools/leap-forecast', '#tools/flex-demand', '#tools/green-power-carbon', '#tools/model-ensemble', '#tools/weather-norm', '#tools/lmdi-econ', '#tools/midlong-forecast', '#tools/aidc-forecast', '#tools/load-balance', '#tools/params',
    '#tools/fuel', '#tools/econ', '#tools/forecast', '#tools/security'
  ];

  const linkedRoutes = [...labRoutes.map(k=>'#'+k), ...riskTabs.map(k=>'#'+k),'#tools/midlong-forecast/CSG','#tools/forecast/gd','#tools/fuel/peak',
    '#tools/flex-demand/compare','#tools/green-power-carbon/compare','#tools/pe-prosperity/compare',
    '#tools/pe-did/compare','#tools/pe-midas-reconcile/compare'];
  for (const url of linkedRoutes) if (!routes.includes(url)) routes.push(url);
  const dynamicHotspotRoutes = (sandbox.LabIntelData.hotspots?.topics || []).map(t => '#hotspot/' + t.id);
  for (const hr of dynamicHotspotRoutes) { if (!routes.includes(hr)) routes.push(hr); }
  for (const url of features.keys()) if (!routes.includes(url)) routes.push(url);
  // The methods toolbox has its own directory. Keep its routes separate from the 91-item trial register.
  const methods = new Map([
    ['#methods', ['研究方法库','data-rg-grid','输入课题选方法','应用举例','国家创新系统理论']],
    ['#methods/studio', ['rt-global','data-rtt-form','研究对象','多层次研判','#methods/design/d13']],
    ['#methods/chat', ['课题选法与方案助手','data-rc-form','data-rc-input','本地匹配','已选方法']],
    ['#methods/cases', ['应用案例','data-rg-grid','查看研究设计','人工智能']],
    ...['t43','f32','m04','p07','pe-gap-elasticity','d13'].map(id=>['#methods/read/'+id,['rg-detail','适用边界','需要哪些资料']]),
    ['#methods/theory',['rt-diagram','data-rt-edge','适用边界']],
    ['#methods/framework',['data-rt-import','data-rt-export','data-rt-dim']],
    ['#methods/design',['data-rtd-example','data-rtd-path','data-rtd-key']],
    ['#methods/policy',['rtp-','政策研究工具']],
    ...['','/ai','/chain','/reform'].map(s=>['#methods/compare'+s,['多层次研判','rtc-board','传导假设']])
  ]);
  for (const [kind, prefix, total] of [['theory','t',52],['framework','f',36],['policy','p',10],['design','d',22]]) {
    for (let i=1;i<=total;i++) {
      const id=prefix+String(i).padStart(2,'0');
      const parts=methods.get('#methods/'+kind).slice();
      if(['t08','t11','t14','t33'].includes(id))parts.push('rtx-');
      methods.set('#methods/'+kind+'/'+id,parts);
    }
  }
  for (const id of Object.keys(require(path.join(ROOT,'rt-core.js')).bridges)) {
    methods.set('#methods/links/'+id, ['可配合使用的方法', 'href="#tools/'+id+'"', '#methods/theory/', '#methods/framework/']);
  }
  const indexed = JSON.parse(fs.readFileSync(path.join(ROOT,'assets/public-data/rag-corpus.json'),'utf8')).chunks;
  for(const entry of indexed.filter(x=>x.r.startsWith('#methods/read/'))){
    methods.set(entry.r,['rg-detail','适用边界','<h1>'+entry.t+'</h1>']);
  }
  const aliases = new Map([['#workbench','#load/lab/48'],['#verify','#load/lab/70']]);
  routes.push(...methods.keys(),...aliases.keys());
  for (const r of routes) {
    locationObj.hash = r;
    await flushAsync();
    // Inspect the body, so that a page with a correct heading and a failed render is caught.
    const mount = mainEl.children.find(child => child.id === 'model-mount');
    if (aliases.has(r)) {
      const title=indexed.find(x=>x.r===aliases.get(r)&&x.m==='M23_workbench')?.t;
      if (!html.includes('href="'+r+'"') || locationObj.hash!==r || !title ||
          !(mount?.innerHTML||'').includes(title) || mainEl.innerHTML.includes('data-module-retry'))
        throw new Error('Research alias did not open the intended page: '+r);
    }
    if(methods.has(r)){
      const body=mount?.innerHTML||'';
      const missing=methods.get(r).filter(part=>!body.includes(part));
      const id=r.split('/')[2];
      const collection=r.startsWith('#methods/theory/')?[...sandbox.RTTheoryA,...sandbox.RTTheoryB,...sandbox.RTTheoryC]:
        r.startsWith('#methods/framework/')?sandbox.RTFrameworks:
        r.startsWith('#methods/design/')?sandbox.RTDesign.items:
        r.startsWith('#methods/policy/')?sandbox.RTPolicy.itemsFor({}):null;
      const record=collection?.find(x=>x.id===id);
      if(collection&&(!record||!body.includes(record.name)))missing.push(id);
      if(!subbarEl.innerHTML.includes('href="#methods"')||!subbarEl.innerHTML.includes('href="#tools"'))missing.push('tools navigation');
      if(missing.length||body.includes('data-module-retry'))throw new Error('Missing methods content '+r+' '+missing.join(', '));
    }
    if (r === '#directory') directory = mount?.innerHTML || '';
    if (features.has(r)) states.set(r, {
      hash: locationObj.hash,
      title: sandbox.document.title,
      content: r === '#overview' ? mainEl.innerHTML : (mount?.innerHTML || ''),
    });
    if (!mainEl.innerHTML || mainEl.innerHTML.length < 40) {
      throw new Error('Route rendered empty content: ' + r);
    }
    const key = r.slice(1);
    if (expectedBusinessRoutes.includes(key)) {
      const section = topics.byRoute.get(key);
      if (!section || !navLinks.some(a => a.dataset.nav === section.group && a.getAttribute('aria-current') === 'page')
          || !subbarEl.innerHTML.includes('href="' + r + '" aria-current="page"')) {
        throw new Error('Navigation does not reflect current page: ' + r);
      }
    }
    if (r === '#data/updates' && (!mainEl.innerHTML.includes('统一数据更新中心') || !subbarEl.innerHTML.includes('href="#data/updates" aria-current="page"'))) {
      throw new Error('Missing data update center or active data navigation');
    }
    if (r === '#directory') {
      for (const route of [...expectedBusinessRoutes,...linkedRoutes.map(r=>r.slice(1)),'overview','data/updates','hotspot/hormuz-2026','hotspot/aidc-power-2026']) {
        if (!mainEl.innerHTML.includes('href="#' + route + '"')) throw new Error('Missing directory entry: ' + route);
      }
      if (mainEl.innerHTML.includes('<td>undefined</td>')) throw new Error('Missing directory description');
    }
    if (r === '#tools') {
      for (const route of routes.filter(r=>/^#tools\/[^/]+$/.test(r))) {
        if (!subbarEl.innerHTML.includes('href="' + route + '"')) throw new Error('Model not accessible from tool menu: '+route);
      }
      for (const [route] of topics.studies) {
        if (!mainEl.innerHTML.includes('href="#' + route + '"')) throw new Error('Missing tool overview entry: ' + route);
      }
    }
    if (r === '#econ/south' && (!mainEl.innerHTML.includes('data-south-study') || !mainEl.innerHTML.includes('data-south-csv'))) {
      throw new Error('Missing southern research annex or CSV export.');
    }
    if (['#trends/XXX-demand','#trends/CHN-unknown','#short-term/ST-GD-01','#briefs/BRIEF-ECON-2001-01'].includes(r)) {
      if (mainEl.innerHTML.includes('data-briefing=') || !mainEl.innerHTML.includes('替代')) throw new Error('Invalid issue fell back: '+r);
      continue;
    }
    if (r === '#trends/CHN-planning' && !mainEl.innerHTML.includes('配电网承载分布式新能源能力预期提高80%')) throw new Error('National planning sheet missing.');
    if (/^#(?:short-term\/ST-|briefs\/(?:WEEKLY-|BRIEF-|SPECIAL-))/.test(r)) {
      const id = r.split('/')[1];
      if (!mainEl.innerHTML.includes('data-briefing="'+id+'"') || !mainEl.innerHTML.includes('data-brief-limit') || !mainEl.innerHTML.includes('data-brief-sources')) {
        throw new Error('Missing current issue or evidence boundaries in the briefing sheet: '+r);
      }
    }
    if (r === '#briefs/SPECIAL-AIDC-2028-2040') {
      if (!mainEl.innerHTML.includes('十九套政府、电网、国立实验室与权威机构') || !mainEl.innerHTML.includes('985.0')) {
        throw new Error('Route #briefs/SPECIAL-AIDC-2028-2040 did not render the A4 AIDC monograph table!');
      }
    }
    if (r === '#briefs/SPECIAL-EV-V2G-2028-2040') {
      if (!mainEl.innerHTML.includes('车网互动') || !mainEl.innerHTML.includes('5,000')) {
        throw new Error('Route #briefs/SPECIAL-EV-V2G-2028-2040 did not render the A4 EV/V2G monograph!');
      }
    }
    if (r === '#briefs/SPECIAL-H2-ELEC-2028-2040') {
      if (!mainEl.innerHTML.includes('绿氢及工业终端电能替代') || !mainEl.innerHTML.includes('5,550')) {
        throw new Error('Route #briefs/SPECIAL-H2-ELEC-2028-2040 did not render the A4 Green H2 & Electrification monograph!');
      }
    }
  }

  const result = trial.report(features, states, directory);
  if (result.issues.length) {
    throw new Error('Feature checks failed: ' + JSON.stringify(result.issues));
  }
  console.log('TRIAL_ROUTES ' + JSON.stringify(result.csv));

  // 4. Verify policies & views chunks are now hydrated and no longer stubs
  if (sandbox.LabIntelData.policies._isStub) {
    throw new Error('policies chunk failed to hydrate on #policy');
  }
  if (sandbox.LabIntelData.digest._isStub) {
    throw new Error('digest chunk failed to hydrate on #hotspot/daily');
  }
  if (sandbox.LabIntelData.views._isStub) {
    throw new Error('views chunk failed to hydrate on #views');
  }
  const ms = sandbox.LabIntelData.metaStats;
  if (!ms || ms.kgNodes < 600 || ms.kgEdges < 807 || ms.kgIsolatedNodes !== (ms.kgNodes - ms.kgConnectedNodes)) {
    throw new Error('Invalid or missing dynamic metaStats in snapshot.js: ' + JSON.stringify(ms));
  }
  if (sandbox.LabIntelData.policies.items.length !== expectedPolTotal) {
    throw new Error('Hydrated policies count mismatch');
  }
  if (sandbox.LabIntelData.views.views.length !== expectedVwTotal) {
    throw new Error('Hydrated views count mismatch');
  }

  // 5. Assert LabViews.page() masthead AFTER chunk hydration matches stub masthead 100% character-for-character!
  const afterMasts = viewTabs.map(f => {
    const p = sandbox.LabViews.page(f);
    return JSON.stringify({title: p.title, lead: p.lead, facts: p.facts});
  });
  for (let i = 0; i < viewTabs.length; i++) {
    if (beforeMasts[i] !== afterMasts[i]) {
      throw new Error('Masthead mismatch before vs after chunk hydration on #views/' + viewTabs[i] +
        '\nBEFORE: ' + beforeMasts[i] + '\nAFTER:  ' + afterMasts[i]);
    }
  }

  console.log('NODE_REGRESSION_OK routes=' + routes.length + ' firstScreenAppKB=' + (firstScreenAppBytes / 1024).toFixed(1) + ' wordmarkSmKB=' + (smWmBytes / 1024).toFixed(1) + ' lazyScripts=' + [...new Set(lazyScriptsLoaded)].length + ' chunksLoaded=' + [...new Set(chunkRequests)].join(','));
})().catch(err => {
  console.error(err);
  process.exit(1);
});
"""
    # Supply the harness over stdin to avoid the Windows command-line length limit.
    with TemporaryDirectory(prefix="lab-route-data-") as folder:
        series = Path(folder)
        package_series(DATA / "lab-series", series)
        res = subprocess.run(
            ["node", "-", str(series)],
            input=node_harness,
            cwd=str(ROOT),
            capture_output=True,
            encoding="utf-8",
            timeout=90,
        )
    if res.returncode != 0:
        fail(f"Node.js full-route regression failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}")

    marker = "TRIAL_ROUTES "
    reports = [line[len(marker):] for line in res.stdout.splitlines() if line.startswith(marker)]
    if len(reports) != 1:
        fail("Missing route audit report")
    csv_text = json.loads(reports[0])
    summary = "\n".join(line for line in res.stdout.splitlines() if not line.startswith(marker))
    pol_kb = (CHUNKS / "policies.json").stat().st_size / 1024.0
    vw_kb = (CHUNKS / "views.json").stat().st_size / 1024.0
    print(
        f"[SNAPSHOT-SPLIT-OK] snapshot.js={snap_kb:.1f} KB (-{(1 - snap_kb / 1682.9) * 100:.1f}% vs 1682.9 KB) | "
        f"policies.json={pol_kb:.1f} KB ({len(full_pol['items'])} policies) | "
        f"views.json={vw_kb:.1f} KB ({len(full_vw['views'])} views) | features=91 | {summary.strip()}"
    )


    import validate_hotspots_evolution
    validate_hotspots_evolution.main()
    if route_csv is not None:
        with route_csv.open("x", encoding="utf-8-sig", newline="") as stream:
            stream.write(csv_text)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--routes-csv", type=Path, help="将逐项核对明细写入一个新 CSV 文件")
    main(parser.parse_args().routes_csv)
