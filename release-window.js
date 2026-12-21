/* 全国正式实绩按国家能源局公开日进入月度台账。新闻收录日独立。 */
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
function noticeFor(days,r,publicRows=[]) {
  if(r.edition==='base')return null;
  const story=latestNotice(days,r.edition);
  const cn=r.areas.cn, row=cn.map.get(cn.asOf);
  // 公开日期与动态收录日分别处理。只认归档底表或完整匹配的公开记录。
  const original=row&&(!row.fields||publicRows.some(x=>x.id==='cn'&&x.kind==='用电'&&
    x.ym===cn.asOf&&x.published===row.published&&x.origin===row.origin&&
    x.actual===row.actual&&x.ytd===row.ytd));
  if(original&&dateOf(row.published)&&/^https:\/\/(?:www\.)?nea\.gov\.cn\/\d{8}\/[a-z0-9]+\/c\.html$/i.test(row.origin)&&
     (r.edition==='latest'||row.published<=r.edition)&&(!story||story.period<=cn.asOf)){
    const same=story?.url===row.origin&&story.period===cn.asOf&&story.published===row.published;
    return {period:cn.asOf,published:row.published,url:row.origin,collected:same?story.collected:'',registered:true};
  }
  return story&&{...story,registered:false};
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
    const n=noticeFor(days,r,L.packageContext().publicRows);
    const note=n?'<a target="_blank" rel="noopener noreferrer" href="'+esc(n.url)+'">国家能源局通报 ↗</a>　统计期 '+n.period+
        '　公开日 '+n.published+(n.collected?'　动态收录日 '+n.collected:'')+'。'+
        (n.period>cn.asOf?'本版全国月表尚未收录该期实绩。':
          n.registered?'国家能源局公布值已计入本版全国实绩。':'通报与本版实绩来源可分别核对。'):
        (r.edition==='base'?'原始归档只显示底表，不引入后续通报。':esc(status));
    box.innerHTML='<h3>资料时点与预测版本</h3><p><strong>'+esc(L.nameOf(r))+'</strong>　全国月表 '+esc(cn.asOf)+
      '（资料日期 '+esc(registered?.published||'待核')+'）　五省区共同期 '+esc(r.common)+'</p>'+
      '<p>'+note+'</p><p class="rr-note">全国实绩按国家能源局原文登记，五省区按各自资料期更新。新闻摘要不替代实绩，历史预测保留原版。'+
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
if(typeof module==='object'&&module.exports)module.exports={latestNotice,noticeFor};
else root.LabReleaseWindow={mount};
})(globalThis);
