// Offline renderer tests: no browser, network, or writes to the source archives.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const js = read('batch4-econ.js');

async function render(mode, monthly, special = {}, econ = {}) {
  const docs = {
    './data/briefs/weekly-reference-briefs.json': {briefs: []},
    './data/briefs/monthly-power-econ-briefs.json': monthly,
    './data/briefs/special-research-reports.json': {briefs: [special]},
    './data/econ/power-economy-monitor.json': econ
  };
  const window = {};
  const fetch = async url => ({ok: Object.hasOwn(docs, url), json: async () => docs[url]});
  vm.runInNewContext(js, {window, fetch});
  const mount = {isConnected: true, querySelector: () => null, addEventListener() {}};
  if (mode === 'econ') window.LabBatch4Econ.renderEconMonitor(mount);
  else window.LabBatch4Econ.renderMonthlyBriefs(mount, mode);
  await new Promise(resolve => setImmediate(resolve));
  assert.doesNotMatch(mount.innerHTML, /加载失败|正在加载|核验通过/);
  // A total can legitimately occupy 100% of the table. Status claims cannot.
  const status = mount.innerHTML.match(/<div class="b4-trigger-badge">.*?<\/div>|<header .*?<\/header>|<footer .*?<\/footer>/g) || [];
  assert.doesNotMatch(status.join(''), /100%/);
  return mount.innerHTML;
}

test('monthly check rows and counts follow the selected archived issue', async () => {
  const archive = JSON.parse(read('data/briefs/monthly-power-econ-briefs.json'));
  for (const issue of archive.briefs) {
    const html = await render(issue.briefId, archive);
    const rows = issue.numericAudit.checks;
    if (!rows.length) {
      assert.match(html, /待核/);
      continue;
    }
    assert.ok(html.includes(`本地底表比对 ${rows.length} 项，全文待核`));
    assert.match(html, /未回查原发网页/);
    for (const row of rows) assert.ok(html.includes(row.location) && html.includes(row.source));
  }
});

test('legacy counts, injected approval text and missing checks give no green light', async () => {
  const legacy = {briefId: 'SPECIAL-FIXTURE', toolbarStatusText: '100% 核验通过',
    numericAudit: {matchedAnchors: 40, verifiedAnchors: 40, matchRatePct: 100, auditRule: '100% 核验通过'}};
  for (const mode of ['monthly', 'special']) {
    const html = await render(mode, {briefs: [legacy]}, legacy);
    assert.match(html, /未提供可复核明细，待核/);
    assert.doesNotMatch(html, /b4-dot-ok|40\/40|32\/32|2026-10/);
  }
});

test('newly populated monitor period does not inherit October KPI or YTD figures', async () => {
  const econ = JSON.parse(read('data/econ/power-economy-monitor.json'));
  econ.monthlyMainTable.periods.push({periodId: '2099-11', periodType: 'monthly', totalYiKWh: 9123,
    totalYoYPct: 2.3, nbsGenYiKWh: 8210, nbsGenYoYPct: 0.2, sectors: []});
  const html = await render('econ', {}, {}, econ);
  const cards = html.split('b4-boundary-banner')[0];
  assert.match(cards, /2099年11月/);
  assert.match(cards, /9,123/);
  assert.doesNotMatch(cards, /8,709|89,442|55\.9%|2026年10月|undefined|NaN/);
});

test('第50周残句仅在原刊、日期与版本完全吻合时展示独立校读附注；保留旧档，不冒充审定',async()=>{
  const wk=JSON.parse(read('data/briefs/weekly-reference-briefs.json'));
  const note=JSON.parse(read('data/briefs/weekly-reading-notes.json'))[0];
  const window={LabIntelData:{weeklyReadingNotes:[note]}};
  const fetch=async url=>({ok:true,json:async()=>url.includes('weekly-')?wk:{briefs:[]}});
  vm.runInNewContext(js,{window,fetch});
  async function show(id){const mount={isConnected:true,querySelector:()=>null,addEventListener(){}};window.LabBatch4Econ.renderMonthlyBriefs(mount,id);await new Promise(r=>setImmediate(r));return mount.innerHTML}
  const h=await show(note.briefId);assert.match(h,/校读附注.*待复核/);assert.match(h,/average of \$85\/bbl in 2027 from \$96\/bbl in 2026/);
  assert.doesNotMatch(h,/an aver。/);assert.match(wk.briefs[0].pressAndAgencyViews[3].claim,/an aver。/);
  assert.doesNotMatch(await show('WEEKLY-2026-W49'),/校读附注|\$85\/bbl/);
  for(const a of [[],[{...note,sourceVersion:'0'.repeat(40)}],[note,note],[{...note,url:'https://example.org/'}]]){
    window.LabIntelData.weeklyReadingNotes=a;const x=await show(note.briefId);assert.match(x,/原刊摘录不完整/);assert.doesNotMatch(x,/an aver。|\$85\/bbl/);
  }
});

test('高技术及装备制造业累计拉动按复算字段展示，保留仅发布增速期的原注',async()=>{
 const econ=JSON.parse(read('data/econ/power-economy-monitor.json'));
 const p=econ.monthlyMainTable.periods.find(x=>x.periodId==='2026-01_10');
 const row=p.sectors.find(r=>r.id==='sec_high_tech_eq');
 const window={};vm.runInNewContext(js.replace('  function renderPullBar','  window.sectorNote=sectorNote; function renderPullBar'),{window});
 assert.match(window.sectorNote(row,p.periodId),/0\.97个百分点/);assert.doesNotMatch(window.sectorNote(row,p.periodId),/0\.98/);
 const old=econ.monthlyMainTable.periods.find(x=>x.periodId==='2026-01_02').sectors.find(r=>r.id===row.id);
 assert.equal(window.sectorNote(old,'2026-01_02'),old.note);
 const prior=econ.monthlyMainTable.periods.find(x=>x.periodId==='2026-09').sectors.find(r=>r.id===row.id);
 assert.equal(window.sectorNote(prior,'2026-09'),prior.note);
});
