/* 研究情景内的文件操作及复算结果。所有文件均由使用者主动选取或下载。 */
(function(root){
'use strict';
const P=root.LabStudyPackage,roll=root.LabRolling,R=root.MonthlyRegister;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=x=>typeof x==='number'?x.toLocaleString('zh-CN',{maximumFractionDigits:6}):String(x);
function display(x){
  if(typeof x==='boolean')return x?'是':'否';
  if(typeof x==='string'&&/^[a-f0-9]{64}$/.test(x))return x.slice(0,10)+'…';
  if(typeof x==='string'&&x.length>96)return x.slice(0,96)+'…';
  return number(x);
}
let last=null,expanded=false,view=null;
function env(b){
  const {source,publicRows}=roll.packageContext();
  return {source,publicRows,bench:b,api:root.LabBatch6Forecast,manifest:root.LabScriptManifest};
}
function download(text,name,type){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function filename(study,kind,ext){
  const t=new Date(),pad=n=>String(n).padStart(2,'0');
  const stamp=t.getFullYear()+pad(t.getMonth()+1)+pad(t.getDate())+'_'+pad(t.getHours())+pad(t.getMinutes())+pad(t.getSeconds());
  return [kind,study.name.trim(),study.version.trim(),stamp].join('_').replace(/[\\/:*?"<>|\s]/g,'_')+'.'+ext;
}
function info(s){
  const n=s.book.items.length,m=s.local.length+(s.observations?.length||0)+(s.deliveries?.length||0);
  return n+' 个方案，'+m+' 条本地补录（含送受电 '+(s.deliveries?.length||0)+' 条），'+(s.forecasts?.length||0)+' 个预测版本，'+(s.risks?.length||0)+' 套迎峰风险设置，'+(s.endurance?.length||0)+' 套连续保供条件。'+(s.cost?'含统一保供价格和筛选目标。':'')+(s.robust?'含稳健性与临界价格试算。':'')+(s.repair?'含分省补强试算。':'')+(s.lab?'研究工作台含 '+Object.keys(s.lab.inputs).length+' 项设置和 '+Object.keys(s.lab.results).length+' 份结果快照。':'')+'当前“'+P.title(s,s.book.active)+'”，对照“'+P.title(s,s.reference)+'”。';
}
function edition(s,local){
  const r=root.IndicatorRegister.versions(R.load(roll.packageContext().source,roll.packageContext().publicRows.concat(local),s.edition),
    root.IndicatorRegister.parse(s.observations||[]).concat(s.deliveries?.length?root.ExchangeReview.parse(s.deliveries):[]));
  const o=s.book.items.find(v=>v.id===s.book.active).settings;
  const scope=o.region==='sum'?'五省区合计':R.names[o.region];
  return '资料版本 '+roll.nameOf(r)+'　全国 '+r.areas.cn.asOf+'　五省区共同期 '+r.common+
    '　对比范围 '+scope+'　迎峰 '+R.names[o.supply]+' '+r.areas[o.supply].asOf;
}
function button(name,title,primary=false){
  return '<button type="button" data-study-action="'+name+'"'+(primary?' class="sc-primary"':'')+'>'+title+'</button>';
}
function file(name,title){
  return '<label class="sc-file">'+title+'<input type="file" aria-label="'+title+'" data-study-file="'+name+'" accept=".json,application/json"></label>';
}
function meta(values,key,title,multi=false){
  const field=' data-study-meta="'+key+'" maxlength="'+P.maxChars[key]+'" autocomplete="off"';
  return '<label>'+title+(multi?'<textarea rows="2"'+field+'>'+esc(values[key])+'</textarea>':
    '<input type="text"'+field+' value="'+esc(values[key])+'">')+'</label>';
}
function panel(ws){
  const s=ws.study,ctx=roll.packageContext();
  return '<section class="sc-pack" aria-label="研究包">'+
    '<div class="sp-top"><h3>研究包</h3><span class="sc-study-status" data-study-status></span>'+
    '<span class="sp-count">'+roll.book.list().length+' 个方案　'+(ctx.local.length+ctx.observations.length+(ctx.deliveries?.length||0))+' 条补录　'+(ctx.forecasts?.length||0)+' 个预测版本</span>'+
    '<div class="sp-actions">'+button('save','保存研究包',true)+file('restore','恢复研究包')+file('check','核对研究包')+'</div></div>'+
    '<details data-study-editor'+(expanded?' open':'')+'><summary>研究信息　<span data-study-name>'+esc(s.name)+'　'+esc(s.version)+'</span></summary>'+
    '<div class="sp-fields">'+meta(s,'name','研究名称')+meta(s,'version','版本号')+
    meta(s,'purpose','研究目的（选填）',true)+meta(s,'notes','调整说明（选填）',true)+'</div></details>'+
    '<p class="sc-small">保存全部方案、对照、已应用的本地补录、预测台账、供需留档、已补录实绩、迎峰设置和已确认的校准资料、来源及计算结果。文件未加密，请妥善保管。工作台仅保存已纳入的参数和结果快照，回读核对文件与程序版本。复算专题请打开相应栏目。待核对的补录不随包保存。</p>'+
    (root.LabRoundRecords?.changed()?'<div class="sp-warning" data-study-draft>工作台有尚未纳入的改动。直接保存只会保留此前已纳入的内容，恢复文件会替换当前草稿。 '+button('pin-lab','纳入工作台改动')+'</div>':'')+
    '<p class="sc-small"><a href="#load/lab/48">全部功能</a>　<a href="#load/lab/68">任务与进度</a>　<a href="#load/lab/49">整理研究简报</a>　<a href="#load/lab/69">情景研究专报</a></p>'+
    (ctx.pending?'<p class="sp-warning">有待核对的补录，请先到 <a href="#data/updates">统一数据更新中心</a> 应用或取消。</p>':'')+
    '<p class="sc-small" data-study-wait hidden></p>'+
    '<div role="status" aria-live="polite" data-study-notice></div><div data-study-result></div></section>';
}
function renderReport(item,stale){
  const {body,mode,result,stage}=item;
  const s=body.session,t=s.study,created=new Date(body.created).toLocaleString('zh-CN',{hour12:false});
  const status=result.ok?'全部一致':result.failed.length+' 项差异';
  // 优先显示具体的站点、月份和参数，全长摘要留在导出表中。
  const dig=x=>['版本及内容','归档内容'].includes(x.group);
  const sample=[...result.failed.filter(x=>!dig(x)),...result.failed.filter(dig)].slice(0,8);
  const resultList=sample.length?'<div class="sc-scroll" tabindex="0"><table><thead><tr><th>分组</th><th>核对项</th><th>包内记录</th><th>'+
    (mode==='当前会话核对'?'当前值':'复算值')+'</th><th>差额</th></tr></thead><tbody>'+
    sample.map(x=>'<tr>'+[x.group,x.label,display(x.a),display(x.b),x.diff===''?'—':number(x.diff)].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'';
  let actions='';
  if(stage&&!stale&&result.ok)actions='<p class="sp-warning">确认后将替换本标签页的工作方案、补录、预测台账和工作台草稿。需要保留原内容时，请先取消并保存现有研究包。</p>'+
    '<div class="sp-actions">'+button('apply','确认恢复',true)+button('cancel','取消')+'</div>';
  if(result.migration)actions='<p class="sp-warning">'+
    (result.ledgerPin?'全国用电实绩已更新。恢复时锁定原资料版本（'+(result.ledgerPin==='base'?'原始归档':esc(result.ledgerPin))+'），保留包内用电实绩、研究假设和预测结果。如需采用新增实绩，请在恢复后切换到最新资料。':'')+
    (result.weatherUpgrade?'2026 年 11 月的分省和城市气象资料有修订。已用原版和新版资料分别复算，均与包内核对值一致。恢复后使用新版气象资料。':'')+
    (result.labUpgrade?
    '已核对第 '+result.labVersion+' 轮工作台的原始程序和记录。可恢复方案、专题参数和草稿。程序或资料变化涉及的旧成果须返回专题重算，再核对简报文字。':
    '方案参数和包内核对值均已复核。')+
    (mode.startsWith('已迁移')?'请另存新版研究包，原文件保持不变。':stage?'确认迁移后将替换本页方案、补录、预测台账和工作台草稿。请先保存现有内容，迁移后另存新版研究包。':'如需迁移，请选择“恢复研究包”。')+'</p>'+
    (stage&&!stale?'<div class="sp-actions">'+button('apply','确认迁移旧版方案',true)+button('cancel','取消')+'</div>':'');
  else if(!result.ok)actions='<p class="sp-warning">'+(stage?'未恢复，原会话保留。请检查原平台版本、底表和模型参数。':'原会话未改动。请核对资料版本、补录及方案设置。')+
    (result.failed.length>8?' 已显示前 8 项，完整差异见核对报告。':'')+'</p>';
  if(item.scopeIssue)actions='<p class="sp-warning">'+esc(item.scopeIssue)+' 仅提供历史复算与报告导出，当前方案保持不变。</p>'+
    (stage?button('cancel','关闭核对'):'');
  return '<div class="sp-review'+(!result.ok?' sp-problem':'')+'"><div class="sp-top"><strong>'+mode+'　'+result.rows.length+' 项，'+status+'</strong>'+
    button('report','导出核对报告')+'</div>'+
    '<p>'+esc(t.name)+'　'+esc(t.version)+'　'+esc(created)+' 保存</p><p>'+esc(info(s))+'</p>'+
    '<p class="sc-small">'+esc(item.periods)+'</p>'+
    (t.purpose||t.notes?'<details><summary>查看研究目的和调整说明</summary><p>'+esc(t.purpose)+'</p><p>'+esc(t.notes)+'</p></details>':'')+
    (stage&&roll.packageContext().forecasts?.length?'<p class="sp-warning">当前有 '+roll.packageContext().forecasts.length+' 个预测版本。恢复后台账将变为包内的 '+(s.forecasts?.length||0)+' 个版本。如需合并，请先导出当前台账再恢复。</p>':'')+
    resultList+(stale?'<p class="sp-warning">此后会话已更改，上次核对结果仅供回看，请重新选择文件核对。</p>':'')+actions+'</div>';
}
function sync(){
  if(last&&last.revision!==roll.packageContext().revision)last=null;
  if(!view?.host.isConnected){view=null;return}
  const {host,ws}=view,s=ws.study;
  host.querySelector('[data-study-name]').textContent=s.name+'　'+s.version;
  const waiting=ws.unverified?.(),mark=host.querySelector('[data-study-wait]');
  if(mark){
    mark.hidden=!waiting;
    mark.textContent=waiting?'待核对文件　'+waiting.name+'。确认已下载，点击“核对研究包”选回本次文件。若此后修改过内容，请重新保存后再核对。':'';
  }
  const stale=last&&last.stamp!==ws.stamp();
  if(view.shown===last&&stale===view.stale)return;
  view.shown=last;view.stale=stale;
  if(stale)host.querySelector('[data-study-notice]').textContent='';
  host.querySelector('[data-study-result]').innerHTML=last?renderReport(last,stale):'';
}
function mount(host,ws,b,draw){
  if(!host)return;
  view={host,ws};
  host.innerHTML=panel(ws);
  let busy=false;
  const notice=host.querySelector('[data-study-notice]');
  function say(text,warn=false){
    notice.classList.toggle('sp-warning',warn);notice.textContent=text;
  }
  const editor=host.querySelector('[data-study-editor]');
  editor.addEventListener('toggle',()=>{if(host.isConnected)expanded=editor.open});
  host.addEventListener('input',e=>{
    const k=e.target.dataset.studyMeta;
    if(!Object.hasOwn(P.maxChars,k))return;
    ws.study[k]=e.target.value;ws.refresh();
  });
  const valid=key=>host.isConnected&&key===ws.stamp();
  async function work(fn){
    if(busy)return;
    busy=true;host.setAttribute('aria-busy','true');
    try{await fn()}catch(e){
      if(host.isConnected)say(e.message||'操作未完成，请重新选择文件。',true);
    }finally{
      busy=false;host.removeAttribute('aria-busy');ws.refresh();
    }
  }
  function unchanged(key){
    if(!valid(key))throw Error('核对期间会话有变动，请重新操作。');
  }
  host.addEventListener('change',async e=>{
    const pick=e.target.dataset.studyFile;
    if(!pick)return;
    const f=e.target.files?.[0];e.target.value='';
    if(!f)return;
    await work(async()=>{
      last=null;sync();
      const current=ws.capture(),key=ws.stamp();
      if(f.size>P.limit)throw Error('文件超过 16 MB，请选择原始研究包。');
      say('正在检查文件、资料和模型，并逐项复算…');
      const raw=await f.text(),body=await P.read(raw);
      const pending=ws.unverified?.(),other=pending&&JSON.parse(raw.replace(/^\uFEFF/,'')).sha256!==pending.sha256;
      unchanged(key);
      const stage=pick==='restore';
      const replay=await P.verify(body,env(b));
      unchanged(key);
      const result=stage||!replay.ok?replay:await P.verify(body,env(b),current);
      unchanged(key);
      const scopeIssue=await ws.importIssue(body.session.book.items);
      unchanged(key);
      result.time=new Date().toISOString();
      last={body,result,scopeIssue,stage,mode:stage?'恢复前核对':replay.ok?'当前会话核对':'文件复算核对',
        periods:edition(replay.ledgerPin?{...body.session,edition:replay.ledgerPin}:body.session,replay.local),stamp:key,revision:roll.packageContext().revision};
      if(last.scopeIssue){say(last.scopeIssue,true);return}
      if(!stage&&result.ok&&other){
        say('所选文件与当前已纳入的内容一致，但并非最近生成的研究包。请选回“'+pending.name+'”核对。',true);
        return;
      }
      if(!stage&&result.ok)ws.saved('已回读核对');
      say(result.migration?'已核实可迁移的版本差异。请核对下方说明和原始记录。':
        stage&&result.ok?'已完成预检，请核对方案和资料后确认恢复。':
        result.ok?(root.LabRoundRecords?.changed()?'已纳入的内容核对一致。工作台尚有未纳入的内容，文件不包含这些改动。':'已纳入的研究内容与文件核对一致。'):'发现差异，请查看下方核对结果。',!result.ok||!!root.LabRoundRecords?.pending());
    });
  });
  host.addEventListener('click',async e=>{
    const a=e.target.closest?.('[data-study-action]')?.dataset.studyAction;
    if(!a||busy)return;
    await work(async()=>{
      if(a==='pin-lab'){
        ws.capture();root.LabRoundRecords.pin();last=null;
        host.querySelector('[data-study-draft]')?.remove();ws.refresh();
        say('工作台改动已纳入。请保存研究包并回读核对。');
      }else if(a==='save'){
        const snapshot=ws.capture(),key=ws.stamp();
        say('正在整理全部方案并计算核对值…');
        const text=await P.save(snapshot,env(b));
        unchanged(key);
        const name=filename(snapshot.study,'研究包','json');
        download(text,name,'application/json');
        last=null;ws.downloaded(name,JSON.parse(text).sha256);
        say('请确认“'+name+'”已下载，并用“核对研究包”选回该文件。'+(root.LabRoundRecords?.changed()?'此次文件不含尚未纳入的工作台改动。':''),!!root.LabRoundRecords?.pending());
      }else if(a==='report'&&last){
        download(P.report(last.body,last.result,last.mode,last.stamp!==ws.stamp()),
          filename(last.body.session.study,'研究包核对报告','csv'),'text/csv');
      }else if(a==='cancel'){
        last=null;say('已取消恢复，原会话保留。');
      }else if(a==='apply'&&last?.stage&&!last.scopeIssue&&(last.result.ok||last.result.migration)){
        unchanged(last.stamp);
        // 预检结果只对应已读取的那个文件。此后重新选择文件或改参数都需重新预检。
        const old=ws.capture(),items=roll.packageContext().local;
        const {body,result}=last;
        const prev=ws.dirty(),draft=root.LabRoundRecords?.draft();
        host.closest('.sc-hub').inert=true;
        try{
          ws.restore(result.ledgerPin?{...body.session,edition:result.ledgerPin}:body.session,result.local);
          const precheck=last;
          const key=ws.stamp();
          const post=await P.verify(body,env(b),ws.installed());
          // 恢复后的允许差异必须与用户确认的预检逐项相符。
          if(post.ok!==result.ok||post.migration!==result.migration||post.labVersion!==result.labVersion||
             post.ledgerPin!==result.ledgerPin||
             post.weatherUpgrade!==result.weatherUpgrade||JSON.stringify(post.failed)!==JSON.stringify(result.failed)||
             key!==ws.stamp())throw Error('恢复复核不一致，本次未生效。');
          post.time=new Date().toISOString();
          last={...precheck,stage:false,result:post,mode:'恢复后核对',stamp:key,revision:roll.packageContext().revision};
          if(result.migration){
            last.mode='已迁移，请另存新版研究包';ws.migrated();
            ws.refresh();
          }else ws.saved('已恢复并核对');
          draw();
        }catch(err){
          ws.restore(old,items,draft);last=null;
          if(!prev)ws.saved('已保留原会话');
          throw err;
        }finally{
          const hub=host.closest('.sc-hub');if(hub)hub.inert=false;
        }
      }
    });
  });
  ws.refresh();
}
root.LabStudyDock={mount,sync};
root.addEventListener?.('hashchange',()=>{if(!view?.host.isConnected)view=null});
})(globalThis);
