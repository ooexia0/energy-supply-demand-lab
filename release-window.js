/* 发布通报只作核对线索。预测仍由月度台账按所选版本计算。 */
(function(root) {
'use strict';
function dateOf(raw) {
  const date=String(raw || '').slice(0,10);
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10)===date ? date : '';
}
function latestNotice(days,edition) {
  if(edition==='base')return null;
  const until=edition==='latest'?'9999-12-31':dateOf(edition);
  let best=null;
  for(const day of days || []) {
    const collected=dateOf(day.date);
    if(!collected||collected>until)continue;
    for(const item of day.items || [])for(const source of item.sources || []) {
      const published=dateOf(source.date), title=String(source.title||'').trim();
      const m=title.match(/^(\d{4})年(1[0-2]|0?[1-9])月份?全社会用电量/);
      if(!m||/预[计测]|展望|累计/.test(title)||source.publisher!=='国家能源局'||
        !published||published>until||published>collected||
        !/^https?:\/\/(?:www\.)?nea\.gov\.cn\//i.test(source.url))continue;
      const period=m[1]+'-'+m[2].padStart(2,'0');
      if(period>=published.slice(0,7))continue;
      if(!best||period>best.period||period===best.period&&published>best.published)
        best={period,published,collected,url:source.url};
    }
  }
  return best;
}
function mount(host) {
  const L=root.LabRolling;
  if(!host.isConnected||!host.querySelector('.rr-cards'))return;
  const box=document.createElement('section');
  box.className='rr-section';
  box.setAttribute('data-release-window','');
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let status='正在读取公开通报…',days=null;
  function show(){
    if(!host.isConnected)return;
    const cards=host.querySelector('.rr-cards');
    if(!cards)return;
    const r=L.current(), cn=r.areas.cn, registered=cn.map.get(cn.asOf);
    const n=latestNotice(days,r.edition);
    const note=n?'<a target="_blank" rel="noopener noreferrer" href="'+esc(n.url)+'">国家能源局通报 ↗</a>　统计期 '+n.period+
        '　公开日 '+n.published+'　动态收录日 '+n.collected+'。'+
        (n.period>cn.asOf?'通报晚于全国月表，核对后方可补录。':'通报仅供对照。'):
        (r.edition==='base'?'原始归档只显示底表，不引入后续通报。':esc(status));
    box.innerHTML='<h3>资料时点与预测版本</h3><p><strong>'+esc(L.nameOf(r))+'</strong>　全国月表 '+esc(cn.asOf)+
      '（资料日期 '+esc(registered?.published||'待核')+'）　五省区共同期 '+esc(r.common)+'</p>'+
      '<p>'+note+'</p><p class="rr-note">预测采用所选版本的月表。动态不写入实绩或历史预测。'+
      '<a href="#hotspot/daily">查看收录动态 →</a>　<a href="#load/lab/52">核对逐期出处 →</a></p>';
    if(cards.after)cards.after(box);
    else cards.parentElement.appendChild(box);
  }
  show();
  // 月表组件在应用补录、恢复方案或切换资料版本时整体重绘，沿用其版本选择。
  if(root.MutationObserver)new root.MutationObserver(show).observe(host,{childList:true});
  Promise.resolve().then(()=>root.LabEnsureChunk?.('digest')).then(()=>{
    days=root.LabIntelData?.digest?.days;
    status=days?'当前版本没有可核对的全国用电通报。':'公开通报暂未载入。';
  }).catch(()=>{status='公开通报暂未载入。'}).then(show);
}
if(typeof module==='object'&&module.exports)module.exports={latestNotice};
else root.LabReleaseWindow={mount};
})(globalThis);
