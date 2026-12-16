/* 同一套移峰账用于典型日估算与两地逐时复算。 */
(function(root){
  'use strict';
  const F=root.FlexCore;
  const {table,cards,plot,f,esc,hour,download}=root.MatchStudy.ui;
  const mw='万千瓦',energy='万千瓦时';
  const fmt=(n,d=1)=>Number.isFinite(n)?f(n,d):'—';
  const row=(label,tag)=>'<label>'+label+tag+'</label>';
  const select=(id,label,values,val)=>row(label,'<select id="b7-fd-'+id+'" data-fd="'+id+'">'+
    Object.entries(values).map(([k,v])=>'<option value="'+esc(k)+'"'+(String(k)===String(val)?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select>');
  const num=(id,label,n,max=100,lo=0)=>row(label,'<input id="b7-fd-'+id+'" type="number" data-fd="'+id+'" min="'+lo+'" max="'+max+'" step="any" required value="'+(Number.isFinite(n)?n:'')+'">');
  const btn=(key,label,main=false)=>'<button type="button" id="b7-fd-'+key+'" data-fx="'+key+'"'+(main?' class="major"':'')+'>'+label+'</button>';
  const dailyHead=['时段起点','响应前','移出','中断','回补','其中附加','跨日回补','响应后'];
  const itemHead=['资源','上限','移出','回补','其中附加','中断','跨日回补','受限未执行'];
  const itemData=(z,caps)=>z.totals.map((r,i)=>[F.names[i],caps[i],r.out,r.back,r.loss,r.cut,r.cross,r.blocked]);
  const slots=z=>z.rows.map(r=>[hour(r.h),r.load,r.out,r.cut,r.back,r.loss,r.cross,r.after]);
  const disp=rows=>rows.map(r=>r.map(v=>typeof v==='number'?f(v,2):v));
  const sig=(v,label)=>Math.abs(v)<.005?label+'持平':label+(v>0?'下降 ':'上升 ')+f(Math.abs(v),2)+' 万千瓦';
  const changed=(v,label)=>Math.abs(v)<.005?label+'持平':label+(v>0?'增加 ':'减少 ')+f(Math.abs(v),2)+' 万千瓦时';
  const configRows=(cfg,z)=>[
    ['回补时段',F.windows[cfg.window]],['午间回补比重（%）',cfg.window==='noon'?100:cfg.window==='mix'?cfg.noon:0],
    ['优先匹配原有余电',cfg.priority?'是':'否'],['工业中断占比（%）',cfg.cut],['回补附加比例（%）',cfg.extra],
    ['回补功率占原峰上限（%）',cfg.cap],['回补上限（万千瓦）',z.bound],
    ['电量平衡残差',z.error],['移出','回补','其中附加','中断','跨日回补','受限未执行'],
    [z.total.out,z.total.back,z.total.loss,z.total.cut,z.total.cross,z.total.blocked],
    ['调节系数','18时','19时','20时','21时'],...F.names.map((n,j)=>[n,...F.shapes[j]])];
  function config(cfg,next,joint){
    const periods={...F.windows};if(!next)delete periods.next;
    return '<div class="fx-grid">'+select('window','回补时段',periods,cfg.window)+
      (cfg.window==='mix'?num('noon','午间回补比例（%）',cfg.noon):'')+
      num('cap','回补上限占原峰（%）',cfg.cap)+num('extra','回补附加比例（%）',cfg.extra)+
      num('cut','工业中断占比（%）',cfg.cut)+
      (joint?select('priority','回补分配',{yes:'余电优先',no:'时段均分'},cfg.priority?'yes':'no'):'')+'</div>'+
      '<p class="ms-mini">从 18—22 时移出。午间回补窗口为 10—16 时，凌晨为 0—6 时，均不含终点。当日回补表示提前安排。'+
      (next?'延至次日时，末日无法回补的电量保留在原时段。':'')+'回补附加量按移出电量计算。工业中断量单列，不回补。</p>';
  }
  function explain(z){
    const t=z.total;
    return '移出 '+f(t.out,2)+' 万千瓦时，回补 '+f(t.back,2)+' 万千瓦时，其中附加用电 '+f(t.loss,2)+' 万千瓦时。'+
      '中断 '+f(t.cut,2)+' 万千瓦时。'+(t.cross>1e-7?'跨日回补 '+f(t.cross,2)+' 万千瓦时。':'')+
      (t.blocked>.00001?'受源时段可调空间、回补时段或功率上限限制，有 '+f(t.blocked,2)+' 万千瓦时保留在原时段。':'');
  }
  function hoursPlot(rows,title,compact,other=[]){
    const make=(name,fn,opts={})=>({name,values:rows.map(fn),...opts});
    return plot(title,[make('响应前',r=>r.load,{dash:true}),make('响应后',r=>r.after),...other],mw,compact);
  }
  function actionPlot(rows,compact,other=[]){
    return plot('移出与回补',[{name:'回补为正，移出为负',values:rows.map(r=>r.back-r.out),bar:true},
      {name:'工业中断（负）',values:rows.map(r=>-r.cut)},...other],mw,compact);
  }
  const formula=()=>'<details class="fx-explain"><summary>查看分资源时段假设和电量核对方法</summary>'+
    '<p>下表为各小时占本类可调功率上限的比例，仅用于情景比较。受限时各类资源按比例缩减。快充只计错峰，未假设车辆向电网反送。算力只计可迁移的批处理任务。热舒适、车位停留时间及工业工艺条件仍需实际资料校准。</p>'+
    table(['资源','18 时','19 时','20 时','21 时'],F.names.map((n,i)=>[n,...F.shapes[i].map(v=>f(v*100,0)+'%')]))+
    '<p>回补量等于移出量加附加用电。全期响应后用电量等于原用电量加附加用电、减中断量。每类资源的回补功率不超过该类可调上限，各类按移出比例分配回补。回补窗口容纳不下的部分不执行移峰。纯移峰时前后总电量相等。日内峰值分别在响应前后寻找，可能发生新的尖峰。</p></details>';
  function change(cfg,id,v){
    if(!Object.hasOwn(cfg,id))return false;
    cfg[id]=id==='window'?v:id==='priority'?v==='yes':v;return true;
  }
  function regionCode(id){return ({GD:'gd',GX:'gx',YN:'yn',GZ:'gz',HI:'hn'})[id]}
  function fdStats(v){
    const s=v.shift,t=s.total;
    return cards([
      ['全天净峰降幅',f(s.delta,2),hour(s.before.when)+' → '+hour(s.after.when)+'，负值表示峰值升高',mw],
      ['晚峰净负荷降幅',f(s.night,2),'18—22 时内分别取最大值',mw],
      ['典型日移出',f(t.out,2),'回补 '+f(t.back,2)+' 万千瓦时',energy],
      ['年回补电量情景',f(v.annual,2),'按典型日折算，另算新增消纳','亿千瓦时']
    ]);
  }
  function estimates(v,rates){
    return table(['资源','参与比例','折减前功率','折减率¹','可调上限','上限占比','移出','回补','中断'],
      [...F.names.map((n,i)=>[n,rates[i]+'%',f(v.raw[i],2),f((1-v.factors[i])*100,0)+'%',f(v.caps[i],2),
        v.total>1e-7?f(100*v.caps[i]/v.total,1)+'%':'—',...[v.shift.totals[i].out,v.shift.totals[i].back,v.shift.totals[i].cut].map(z=>f(z,2))]),
        ['合计','—',f(v.raw.reduce((a,b)=>a+b,0),2),'—',f(v.total,2),v.total>1e-7?'100%':'—',...[v.shift.total.out,v.shift.total.back,v.shift.total.cut].map(z=>f(z,2))]],5);
  }
  function fdTitle(s,r){return r.name+' · '+s.horizonYear+' 年'+(s.season==='summer'?'度夏':'度冬')+'典型日'}
  function fdNotice(v){
    const s=v.shift;
    return v.total<=1e-7?'未安排需求响应。移出、回补和削峰量均为零。':
      '五类可调功率上限合计 '+f(v.total,2)+' 万千瓦，占参考统调峰值 '+f(v.dispatch,1)+' 万千瓦的 '+f(v.share,2)+'%。'+
      sig(s.delta,'全天净峰')+'。'+(s.delta<=0?'回补可能形成新峰，组合预测不扣减。':'组合预测仅在地区和年份匹配、上游结果齐全并勾选时扣减。');
  }
  function costs(v,s){
    return '指定调用 '+s.hours+' 小时时，需求响应、四小时储能和调峰气电的单位成本情景分别为 '+
      v.cost.map(a=>f(a,1)).join('、')+' 元/千瓦·年。成本参数不决定移峰天数。';
  }
  function typicalPaper(s,r,v){
    const z=v.shift;
    return '<section class="ms-report"><header>能源电力供需实验室　/　需求侧响应<span>典型日试算</span></header>'+
      '<h2>'+esc(fdTitle(s,r))+'需求侧响应</h2><p>'+fdNotice(v)+'</p>'+fdStats(v)+
      '<h4>分资源核对　功率为万千瓦，电量为万千瓦时</h4>'+estimates(v,s.rates)+
      '<p>¹ 折减率为情景参数。'+explain(z)+'</p><div class="ms-plots">'+hoursPlot(z.rows,'净负荷',true)+actionPlot(z.rows,true)+'</div>'+
      '<p><b>回补假设　</b>'+F.windows[s.cfg.window]+(s.cfg.window==='mix'?'，午间占 '+s.cfg.noon+'%':'')+'，每小时回补上限 '+f(z.bound,1)+' 万千瓦。附加用电 '+s.cfg.extra+'%，工业中断 '+s.cfg.cut+'%。全年按 '+s.days+' 个同类日折算。</p>'+
      '<p><b>峰值与爬坡　</b>全天净峰由 '+f(z.before.value,1)+' 变为 '+f(z.after.value,1)+' 万千瓦。傍晚三小时最大向上爬坡由 '+f(v.beforeRamp,1)+' 变为 '+f(v.afterRamp,1)+' 万千瓦。</p>'+
      '<p>'+costs(v,s)+'</p><footer>资料取自平台中长期情景与技术经济参数表。18—22 时移出，10—16 时或 0—6 时提前用电。典型日回补量不可直接计为风光新增消纳。未核定政策达标情况。</footer></section>';
  }
  function fdCSV(s,r,v){
    return [['地区','水平年','季节','响应天数','调用小时','参考统调峰值'],[r.name,s.horizonYear,s.season,s.days,s.hours,v.dispatch],
      ['功率用万千瓦，电量用万千瓦时。凌晨0—6时、午间回补10—16时、晚峰18—22时。'],
      ['可调上限合计','占参考峰值（%）','全天净峰降幅','晚峰净峰降幅','年回补（亿千瓦时）','原三小时爬坡','响应后三小时爬坡'],
      [v.total,v.share,v.shift.delta,v.shift.night,v.annual,v.beforeRamp,v.afterRamp],
      ['单位成本（元/千瓦·年）','需求响应','四小时储能','调峰气电'],['成本情景',...v.cost],
      ...configRows(s.cfg,v.shift),[...itemHead,'参与比例（%）','折减前','折减后比例（%）','上限占比（%）'],
      ...itemData(v.shift,v.caps).map((row,i)=>[...row,s.rates[i],v.raw[i],v.factors[i]*100,v.total>1e-7?v.caps[i]*100/v.total:'']),
      [...dailyHead,'原始负荷',...F.names.map(n=>n+'移出'),...F.names.map(n=>n+'回补')],
      ...slots(v.shift).map((a,i)=>[...a,v.gross[i],...v.shift.rows[i].parts.map(p=>p.out),...v.shift.rows[i].parts.map(p=>p.back)]),
      ['说明','可调上限为情景假设，年回补量未认定为新增风光消纳。基准来自平台中长期模型及技术经济参数表。']];
  }
  function compact(host){
    if(!host.closest?.('#main-content'))return;
    const nav=document.getElementById('subbar');
    if(!nav||!nav.prepend||nav.querySelector('.fx-directory'))return;
    const btn=document.createElement('button');
    btn.type='button';btn.className='fx-directory';
    const toggle=show=>{
      btn.setAttribute('aria-expanded',String(show));
      btn.textContent=show?'收起栏目目录  −':'展开栏目目录  ＋';
    };
    toggle(false);btn.onclick=()=>toggle(btn.getAttribute('aria-expanded')!=='true');
    nav.prepend(btn);
  }
  function render(host,ds,vp,bus,openJoint){
    compact(host);
    const regions=ds.regionsMidLong,V=F.params(vp);
    let s=F.defaults(),r,v;
    s.cfg.priority=false;
    const options=Object.fromEntries(regions.map(x=>[x.id,x.name]));
    host.innerHTML='<div class="ms fx"><header class="ms-head"><h2>典型日移峰与回补</h2><div class="ms-tools">'+
      btn('reset','恢复默认')+btn('csv','导出逐时测算表',true)+btn('print','打印简报')+'</div></header>'+
      '<div class="fx-main"></div><div class="fx-kpis" aria-live="polite"></div><div class="fx-form"></div>'+
      '<p role="alert" hidden></p><div class="fx-body"></div><div class="ms-paper"></div></div>';
    const box=host.querySelector('.fx'),q=k=>box.querySelector(k);
    function form(){
      q('.fx-main').innerHTML='<div class="fx-mainrow">'+select('reg','地区',options,s.regionId)+
        select('yr','水平年',{2026:'2026 年',2030:'2030 年',2035:'2035 年'},s.horizonYear)+
        select('sea','典型日',{summer:'度夏',winter:'度冬'},s.season)+num('days','年折算天数',s.days,365)+'</div>';
      q('.fx-form').innerHTML='<div class="ms-row"><h3>五类资源的参与比例</h3><div class="ms-presets">'+
        btn('zero','全部关闭')+btn('home','仅私家慢充')+btn('sync','组合示例')+'</div></div>'+
        '<div class="fx-levels">'+F.names.map((n,i)=>'<label><span>'+n+'<output>'+s.rates[i]+'%</output></span>'+
          '<input type="range" id="b7-fd-'+F.ids[i]+'" data-fd="'+F.ids[i]+'" min="0" max="100" step="1" value="'+s.rates[i]+'"></label>').join('')+'</div>'+
        config(s.cfg,false,false);
    }
    function paint(){
      const alert=q('[role=alert]');
      try{
        r=regions.find(a=>a.id===s.regionId);
        if(!Number.isInteger(s.days))throw Error('请填写 0 至 365 之间的整数天数。');
        v=F.benchmark(r,s,V,bus?.get('midlongForecast'));
        alert.hidden=true;
      }catch(e){
        v=null;alert.hidden=false;alert.textContent=e.message;
        for(const id of ['.fx-kpis','.fx-body','.ms-paper'])q(id).replaceChildren();
        for(const id of ['csv','print'])q('#b7-fd-'+id).disabled=true;
        bus?.publish('flexDemand',{});return;
      }
      for(const id of ['csv','print'])q('#b7-fd-'+id).disabled=false;
      const z=v.shift,code=regionCode(r.id),transfer=Math.max(0,z.delta);
      bus?.publish('flexDemand',{toolId:'flex-demand',regionId:r.id,regionName:r.name,horizonYear:s.horizonYear,
        label:fdTitle(s,r)+' · 全天净峰降幅 '+f(z.delta)+' 万千瓦',firmShaveWanKw:transfer,shavePctOfPeak:100*transfer/v.dispatch});
      q('.fx-kpis').innerHTML=fdStats(v);
      q('.fx-body').innerHTML='<div class="ms-note fx-conclusion"><b>'+fdNotice(v)+'</b><p>'+explain(z)+'</p></div>'+
        '<div class="ms-row"><h3>回补电量有多少能用上风光</h3>'+
        (code?btn('link','带入'+esc(r.name)+'可调功率，复算风光消纳 →',true):btn('example','打开滇粤示例 →'))+'</div>'+
        '<p class="ms-mini">'+(code?'仅带入五类功率上限和回补条件。逐时页使用所选省区的模型曲线，另算风光余电变化。':'逐时风光样本覆盖南方五省区。其他地区可在逐时页导入本地曲线，不自动沿用当前功率。')+
        ' 年回补量按典型日回补 × '+s.days+' 天计算，不能直接认定为新增消纳。</p>'+
        '<div class="ms-plots">'+hoursPlot(z.rows,'净负荷',true,[{name:'扣光伏前',values:v.gross,dash:true}])+actionPlot(z.rows,true)+'</div>'+
        '<p>全天峰值由 '+f(z.before.value)+' 变为 '+f(z.after.value)+' 万千瓦，晚峰峰值由 '+f(z.oldNight.value)+' 变为 '+f(z.newNight.value)+' 万千瓦。以 16—22 时为终点，三小时最大向上爬坡由 '+f(v.beforeRamp)+' 变为 '+f(v.afterRamp)+' 万千瓦。</p>'+
        '<h3>分资源核对</h3><p class="ms-mini">功率为万千瓦，电量为万千瓦时。¹ 折减率为情景值，不作履约能力或政策达标认定。</p>'+estimates(v,s.rates)+
        '<details><summary>每小时的移出、回补和中断</summary>'+table(dailyHead,disp(slots(z)))+'</details>'+formula()+
        '<details><summary>功率基准、参数来源与成本假设</summary>'+
        '<p>参考平台中长期情景的年用电量和装机，统调峰值优先用同省同年中长期结果，缺少时用 2025 年峰值乘 1.048、1.255 或 1.44 作为 2026、2030、2035 年情景。标准负荷形状扣除分布式光伏后估算典型日净负荷。</p>'+
        '<p>慢充、快充分配充电量的 45%、55%，分别按 1,150 和 1,650 小时折成功率，同时率取 '+V.evHomeCoinc+'%、'+V.evFastCoinc+'%，可调系数为 72%、58%。算力电量按 7,400 小时换算，批处理比例 38%，可调系数 85%。</p>'+
        '<p>度夏、度冬空调占峰取 '+V.hvacPeakShare+'%、24%，其中 32% 按公建计，可调系数 24%。工业按第二产业电量比重估算，资源池比例 16%，可调系数 42%，另乘参数库调节幅度 '+V.aluSafeMod+'% 与 12% 的比值。各类再乘参与比例及表中折减后的可用比例。</p>'+
        '<p>需求响应成本按 48 元/千瓦·年加每千瓦时 '+V.vppSubsidyKwh+' 元乘调用小时。储能按 2,240 元/千瓦除以有效系数 '+V.bess4hElcc+'% 再乘 10.8%。气电按 3,200 元/千瓦乘 9.2% 加每千瓦时 0.62 元乘调用小时。仅比较量级。</p></details>'+
        '<div class="ms-row"><h3>尖峰成本参考</h3><label>年调用小时 <input id="b7-fd-hrs" type="range" min="0" max="120" step="5" value="'+s.hours+'"></label></div><p class="fx-cost">'+costs(v,s)+'</p>'+
        (openJoint?'':'<div class="ms-links"><a href="#tools/params">技术经济参数 →</a><a href="#tools/midlong-forecast">中长期峰值 →</a>'+(r.id!=='CSG'&&s.horizonYear!==2026?btn('push','查看同地区组合预测 →'):'<span>该地区或年份暂无匹配的组合预测。</span>')+'</div>');
      q('.ms-paper').innerHTML=typicalPaper(s,r,v);
      const hr=q('#b7-fd-hrs');
      hr.oninput=()=>{s.hours=hr.valueAsNumber;v=F.benchmark(r,s,V,bus?.get('midlongForecast'));
        q('.fx-cost').textContent=costs(v,s);q('.ms-paper').innerHTML=typicalPaper(s,r,v)};
    }
    function update(el){
      const k=el.dataset.fd;
      if(!k)return;
      const n=el.type==='number'||el.type==='range'?el.valueAsNumber:el.value;
      if(F.ids.includes(k)){s.rates[F.ids.indexOf(k)]=n;el.closest('label').querySelector('output').textContent=n+'%'}
      else if(k==='reg')s.regionId=n;
      else if(k==='yr')s.horizonYear=+n;
      else if(k==='sea')s.season=n;
      else if(k==='days')s.days=n;
      else if(change(s.cfg,k,n)&&k==='window')form();
      paint();
    }
    box.addEventListener('input',e=>{if(e.target.tagName==='INPUT')update(e.target)});
    box.addEventListener('change',e=>{if(e.target.tagName==='SELECT')update(e.target)});
    box.addEventListener('click',e=>{
      const k=e.target.closest('[data-fx]')?.dataset.fx;if(!k)return;
      if(k==='csv'&&v)return download('需求侧响应_'+r.name+'_'+s.horizonYear,fdCSV(s,r,v));
      if(k==='print'&&v)return root.print();
      if(k==='push'){bus?.publish('flexDestination',{regionId:r.id});root.location.hash='#tools/model-ensemble';return}
      if((k==='link'||k==='example')&&v){
        const id=regionCode(r.id);
        const offer=id?{id,caps:[...v.caps],cfg:{...s.cfg,priority:true},label:fdTitle(s,r)}:null;
        if(openJoint)return openJoint(offer);
        root.FlexStudy.pending=offer;
        root.location.hash='#load/match/'+(id||'yn')+'-'+(id==='gd'?'yn':'gd');return;
      }
      if(k==='reset'){s=F.defaults();s.cfg.priority=false}
      else if(k==='zero')s.rates=F.ids.map(()=>0);
      else if(k==='home')s.rates=[55,0,0,0,0];
      else if(k==='sync')s.rates=[60,35,25,30,40];
      else return;
      form();paint();
    });
    form();paint();
  }
  const powerHeader=['刚性比例','充电量','剩余风光','晚峰放电','有放电','至少一小时达到','四小时均达到','最长连续达标晚数'];
  const supportHeader=['日期','18时库存','18时','19时','20时','21时','达到小时数','原因或结果'];
  function reliability(ip,x,y,target){
    const base=y.set.both;
    const c=F.coverage(base,target);
    const rows=F.sensitivity(ip,x,base,target).map(r=>[f(r.a,1)+'%'+(ip.single?'':' / '+f(r.b,1)+'%'),r.charge,r.spill,r.late,r.any,r.reach,r.full,r.streak]);
    const detail=c.days.map(d=>[d.day,d.lateStock,...d.out,d.hits,d.why]);
    const overflow=base.rows.filter(r=>r.a.excess>1e-7||r.b.excess>1e-7).length;
    const message='支撑目标为 '+f(target,2)+' 万千瓦。共 '+ip.days+' 晚，其中 '+c.any+' 晚有放电。'+
      (!c.reach?'所有晚峰均未达到目标功率。':c.reach+' 晚至少有一小时达到目标。'+(c.full?'其中 '+c.full+' 晚连续四小时达到目标，最长连续 '+c.streak+' 晚。':'没有一晚能持续四小时达到目标。'));
    return {c,rows,detail,message,overflow};
  }
  function sensitivityView(ip,x,y,target,stats){
    const render=r=>r.map((v,i)=>i>0&&i<=3?f(v,1):v);
    return '<div class="ms-row"><h3>刚性供电与连续晚峰</h3>'+num('target','储能支撑目标（万千瓦）',target,100000,.0001)+'</div>'+
      '<p class="ms-note">'+stats.message+(stats.overflow?'其中 '+stats.overflow+' 小时设定的其他电源最低出力超过本地负荷，已按负荷封顶，超出部分不计入风光余电。':'')+'</p>'+
      '<p class="ms-mini">'+(ip.single?'本地统计。':'两地按同小时合计放电，不代表跨区可送达能力。比例依甲地、乙地顺序列示。')+
      '不叠加需求响应。其他刚性供电占比同时下调、上调 5 个百分点，限于 0—100%。电量为万千瓦时，次数以晚计。</p>'+
      table(powerHeader,stats.rows.map(render),1)+
      '<details><summary>逐晚查看四小时放电和受限原因</summary><p>库存为万千瓦时，放电功率为万千瓦。按每小时起点列示。含期初库存放电。</p>'+
      table(supportHeader,stats.detail.map(r=>r.map((v,i)=>i>=1&&i<=5?f(v,2):v)))+'</details>';
  }
  const jointHeader=['方案','全天负荷峰值','风光余电','风光供电量','充电','晚峰放电','跨区送出','输送损耗','期末库存'];
  function comparison(y,J){
    return [y.set.none,J.direct,y.set.both,J.withFlex].map((v,i)=>[
      [ '本地直供','仅需求响应',y.single?'仅储能':'储能与互济',y.single?'响应与储能':'响应、储能与互济'][i],
      i%2?J.peakAfter:J.peakBefore,v.total.spill,v.total.matched,v.total.charge,v.total.lateOut,v.total.send,v.total.lineLoss,v.final]);
  }
  function jointStats(J){
    const z=J.shifted;
    return cards([
      ['晚峰负荷降幅',f(z.night,2),'只看响应地区，18—22 时',mw],
      ['移出电量',f(z.total.out,2),'回补 '+f(z.total.back,2)+' 万千瓦时',energy],
      ['减少风光余电',f(J.avoided,2),'全样本净变化，负数表示余电增加',energy],
      ['新增风光供电量',f(J.supply,2),'扣除损耗及未放出的库存',energy]
    ]);
  }
  function init(offer=null,custom=false){
    return {side:'a',caps:offer?[...offer.caps]:custom?[0,0,0,0,0]:[30,15,20,10,25],
      source:offer?offer.label+'功率假设':custom?'本地输入，功率初始为零':'示例功率假设',cfg:offer?{...offer.cfg}:F.base()};
  }
  function form(ip,x,plan){
    return '<div class="fx-joint"><div class="ms-row"><h3>安排哪些负荷移峰</h3><div class="ms-tools">'+
      (ip.single?'':select('side','响应地区',{a:x.a.label,b:x.b.label},plan.side))+btn('example','五类示例')+btn('zero','全部关闭')+'</div></div>'+
      '<p class="ms-mini">'+esc(plan.source)+'。以下为晚峰可调功率上限，单位为万千瓦。仅改变指定地区负荷，风光可发出力、其他刚性供电功率、储能和送电条件保持一致。</p>'+
      '<div class="fx-levels">'+F.names.map((n,j)=>num('kw'+j,n,plan.caps[j],1e7)).join('')+'</div>'+
      config(plan.cfg,true,true)+'</div>';
  }
  function jointChange(plan,k,val,ip,x,local){
    if(k==='side'||k==='zero'||k==='example'){
      const side=k==='side'?val:plan.side;
      const kw=k==='zero'||(k==='side'&&local)?[0,0,0,0,0]:[30,15,20,10,25];
      plan.side=side;plan.caps=kw;plan.source=k==='zero'?'无需求响应':k==='side'&&local?'本地输入，功率初始为零':'示例功率假设';
      return;
    }
    if(/^kw[0-4]$/.test(k)){plan.caps[+k[2]]=val;plan.source='手动功率假设';return}
    change(plan.cfg,k,val);
  }
  function jointPlots(y,J,idx,caption){
    const start=idx*24;
    const s=J.shifted.rows.slice(start,start+24),base=y.set.both.rows.slice(start,start+24),adj=J.withFlex.rows.slice(start,start+24);
    return '<div class="ms-plots">'+hoursPlot(s,caption+' · 负荷及风光出力',true,[{name:'可发风光',values:base.map(r=>r[J.side].renew)},{name:'调整后余电',values:adj.map(r=>r[J.side].spill)}])+
      actionPlot(s,true,[{name:'原风光余电',values:base.map(r=>r[J.side].spill),dash:true},
        {name:'调整后余电',values:adj.map(r=>r[J.side].spill)}])+'</div>';
  }
  const reconHead=['余电减少','输送损耗减少','储能损耗减少','期末库存减少','期初库存放电减少','新增风光供电'];
  function breakdown(J){
    const v=J.balance;
    return [v.spill,v.line,v.storage,v.inventory,v.initial,J.supply];
  }
  function reason(J){
    const v=J.balance;
    const changes=[['余电',v.spill],['输送损耗',v.line],['储能损耗',v.storage],['期末库存',v.inventory],['期初库存放电',v.initial]]
      .filter(([,n])=>Math.abs(n)>=.005).map(([t,n])=>t+(n>0?'减少 ':'增加 ')+f(Math.abs(n),2));
    return changes.length?changes.join('、')+'，合计使风光供电量'+(Math.abs(J.supply)<.005?'基本持平':(J.supply>0?'增加 ':'减少 ')+f(Math.abs(J.supply),2))+'（万千瓦时）。':'风光供电量基本持平。';
  }
  function jointText(J){
    const t=J.shifted.total;
    return '回补中有 '+f(t.overlap,2)+' 万千瓦时与当地原有风光余电在同一小时重合。重新计算储能和互济后，'+
      changed(-J.avoided,'全期风光余电')+'，'+changed(J.discharge,'晚峰储能放电')+'。';
  }
  const detailHead=['日期',...dailyHead,'原余电','新余电','原充电','新充电','原放电','新放电','原送出','新送出','原受入','新受入','新库存','原风光供电','新风光供电'];
  function detailRows(y,J,idx=null){
    const from=idx===null?0:idx*24,to=idx===null?J.shifted.rows.length:from+24;
    return J.shifted.rows.slice(from,to).map((r,j)=>{
      const v=y.set.both.rows[from+j],a=v[J.side],b=J.withFlex.rows[from+j][J.side];
      return [v.day,hour(r.h),r.load,r.out,r.cut,r.back,r.loss,r.cross,r.after,a.spill,b.spill,a.charge,b.charge,a.release,b.release,
        a.send,b.send,a.receive,b.receive,b.end,a.matched,b.matched];
    });
  }
  function jointView(y,x,J,idx,datePicker,target){
    const z=J.shifted,r=esc(x[J.side].label);
    return '<div class="ms-row"><h3>'+r+'响应后，'+(y.single?'本地':'两地合计')+'的变化</h3>'+datePicker+'</div>'+
      '<div class="ms-note"><b>'+jointText(J)+'</b><p>'+sig(J.peak,'全天负荷峰值')+'，'+sig(J.late,'晚峰其余供电峰值')+'。其余供电含刚性电源，不能据此判断缺电。</p></div>'+
      jointPlots(y,J,idx,r)+'<h3>相同风光出力下的四种安排</h3>'+
      table(jointHeader,disp(comparison(y,J)),3)+'<p class="ms-mini">峰值单位为万千瓦，其余为万千瓦时。峰值取各小时'+(y.single?'本地负荷':'两地负荷相加')+'后的最大值。前两行不使用储能和互济。响应增量比较后两行，防止一份余电同时计入移峰和充电。</p>'+
      '<h3>风光供电量为什么变化</h3><p>'+reason(J)+'</p>'+table(reconHead,[breakdown(J).map(v=>f(v,2))])+
      '<p class="ms-mini">前五项相加得到最后一项。负数表示该项增加，计算使用未舍入值。初始库存放电从本期风光供电量中扣除。</p>'+
      '<details><summary>储能在晚峰的支撑变化 · 目标 '+f(target,2)+' 万千瓦</summary>'+
      table(['方案','有放电的晚数','至少一小时达到','连续四小时达到','最长连续达到四小时的晚数'],[y.set.both,J.withFlex].map((s,i)=>{
        const c=F.coverage(s,target);return [i?'需求响应后':'需求响应前',c.any,c.reach,c.full,c.streak];
      }))+'<p>统计 18—22 时储能放电，两地按同一小时加总。在“连续晚峰”页调整功率目标。</p></details>'+
      '<h3>分资源电量核对</h3>'+table(itemHead,disp(itemData(z,J.caps)))+'<p>'+explain(z)+'</p>'+
      '<details><summary>查看 '+r+' 当天 24 小时的响应、储能及送受明细</summary>'+table(detailHead,disp(detailRows(y,J,idx)))+'</details>'+
      formula()+'<p class="ms-mini">余电优先时，先在指定回补窗口内按原有本地余电比例安排，剩余电量按剩余回补空间分配。移峰后完整重算，不强制储能期末清零。选择其他标签可查看不含需求响应的原始方案。</p>';
  }
  function jointPaper(ip,x,y,J,idx,source,local){
    const caption=esc(x[J.side].label),z=J.shifted,t=J.cfg;
    return '<section class="ms-report"><header>能源电力供需实验室　/　源荷协同<span>'+ip.start+' 至 '+y.set.both.days.at(-1).day+'　'+ip.days+' 天</span></header>'+
      '<h2>'+esc(x.a.label)+(ip.single?'':'、'+esc(x.b.label))+'需求响应与风光消纳</h2>'+
      '<p>'+caption+'调整负荷，'+sig(J.peak,(ip.single?'本地':'两地合计')+'全天峰值')+'。'+jointText(J)+'</p>'+jointStats(J)+
      '<h4>全期比较　功率为万千瓦，电量为万千瓦时</h4>'+table(jointHeader,disp(comparison(y,J)),3)+
      '<p><b>变化来源　</b>'+reason(J)+'</p>'+
      '<h4>'+y.set.both.days[idx].day+'　逐时对照</h4>'+jointPlots(y,J,idx,caption)+
      '<h4>分资源移峰核对</h4>'+table(itemHead,disp(itemData(z,J.caps)))+
      '<p><b>响应假设　</b>'+esc(source)+'。'+F.windows[t.window]+(t.window==='mix'?'，午间占 '+t.noon+'%':'')+'，'+(t.priority?'余电优先':'时段均分')+'，回补上限 '+f(z.bound)+' 万千瓦，附加 '+t.extra+'%，工业中断 '+t.cut+'%。</p>'+
      '<p><b>储能与互济　</b>'+(ip.single?['a']:['a','b']).map(k=>esc(x[k].label)+'刚性供电 '+x[k].floor+'%，最低 '+x[k].minGen+' 万千瓦，储能 '+x[k].power+' 万千瓦 × '+x[k].hours+' 小时，期初 '+x[k].initial+'%').join('。')+'。往返效率 '+x.eff+'%。'+
      (ip.single?'':(x.strategy==='store'?'先储后送':'先送后储')+'，送端上限 '+x.limit+' 万千瓦，输电损耗 '+x.loss+'%。')+'</p>'+
      '<footer>'+(local?'采用本地导入的逐时曲线。':'采用 CEpower 2025 情景，保留原表 2024 年时标。')+'移出时段为 18—22 时，午间回补 10—16 时，凌晨回补 0—6 时。余电减少和新增风光供电比较表中后两行。仅作情景分析。</footer></section>';
  }
  function jointCSV(y,x,J,source,target=100){
    const z=J.shifted;
    const rows=[['需求响应与风光消纳',x[J.side].label,source],['移出18—22时，凌晨0—6时、午间10—16时回补。对照表后两行计算增量。'],
      ['全天峰值下降','当地晚峰下降','原余电重合','净减少风光余电','新增风光供电','晚峰其余供电峰值下降','储能放电变化'],
      [J.peak,z.night,z.total.overlap,J.avoided,J.supply,J.late,J.discharge],
      reconHead,breakdown(J),['新增供电核对误差',J.residualError],
      ['晚峰目标（万千瓦）',target],['方案','有放电晚数','至少一小时达到','连续四小时达到','最长连续达到四小时的晚数'],
      ...[y.set.both,J.withFlex].map((s,i)=>{const c=F.coverage(s,target);return [i?'响应后':'响应前',c.any,c.reach,c.full,c.streak]}),
      ...configRows(J.cfg,z),jointHeader,...comparison(y,J),itemHead,...itemData(z,J.caps),
      [...detailHead,...F.names.map(n=>n+'移出'),...F.names.map(n=>n+'回补')],
      ...detailRows(y,J).map((r,i)=>[...r,...z.rows[i].parts.map(p=>p.out),...z.rows[i].parts.map(p=>p.back)]),
      ['需求响应后逐时平衡','小时起点','地区','负荷','可发风光','刚性供电','直供','充电','放电','期初库存放电','送出','受入','输电损耗','储能损耗','余电','期初库存','期末库存','风光供电','其余供电']];
    for(const row of J.withFlex.rows)for(const k of y.single?['a']:['a','b']){
      const v=row[k];
      rows.push([row.day,hour(row.h),x[k].label,v.load,v.renew,v.floor,v.direct,v.charge,v.release,v.initialOut,v.send,v.receive,v.lineLoss,v.batLoss,v.spill,v.begin,v.end,v.matched,v.rest]);
    }
    return rows;
  }
  function supportPaper(ip,x,y,target,stats,local){
    const label=esc(x.a.label)+(ip.single?'':'、'+esc(x.b.label));
    const nums=stats.detail.map((r,i)=>[i,r]);
    // 先展示最难支撑的几个晚峰，再按日期排列，避免全年表挤入一页。
    if(nums.length>7)nums.sort((a,b)=>a[1][6]-b[1][6]||Math.min(...a[1].slice(2,6))-Math.min(...b[1].slice(2,6))||a[0]-b[0]);
    const sample=nums.slice(0,7).sort((a,b)=>a[0]-b[0]).map(([,r])=>r.map((v,i)=>i>0&&i<6?f(v,2):v));
    const z=y.set.both;
    return '<section class="ms-report"><header>能源电力供需实验室　/　晚峰复核<span>'+ip.start+' 至 '+z.days.at(-1).day+'　'+ip.days+' 天</span></header>'+
      '<h2>'+label+'储能连续晚峰支撑</h2><p>'+stats.message+'</p>'+
      cards([['晚峰放电',f(z.total.release),'含期初库存放电',energy],['单晚支撑目标',f(target,2),'每小时分别考察',mw],
        ['达到四小时的晚数',stats.c.full,'每小时都达到目标','晚'],['最长连续支撑',stats.c.streak,'逐晚均达到四小时','晚']])+
      '<h4>刚性供电变化对晚峰的影响　电量为万千瓦时，晚数按全期统计</h4>'+
      table(powerHeader,stats.rows.map(r=>r.map((v,i)=>i>0&&i<=3?f(v,1):v)),1)+
      '<p>第一行和第三行分别将刚性供电比例下调、上调 5 个百分点，其他参数不变。'+(ip.single?'':'两地功率按同一时刻合计，不能直接当作受端可调用功率。')+'</p>'+
      '<h4>逐晚放电　'+(ip.days>7?'按达标小时数、最低放电功率选取最弱七晚，按日期列示':'列出全期各晚')+'</h4>'+
      table(supportHeader,sample)+'<p>库存为万千瓦时，放电功率为万千瓦。每天 18—22 时选取四个小时，按起点记录。</p>'+
      '<p><b>假设　</b>'+(ip.single?['a']:['a','b']).map(k=>esc(x[k].label)+'其他电源最低出力 '+x[k].minGen+' 万千瓦，储能 '+x[k].power+' 万千瓦 × '+x[k].hours+' 小时，期初 '+x[k].initial+'%').join('。')+
      '。往返效率 '+x.eff+'%，'+(x.fill==='all'?'全天回充':x.fill==='solar'?'10—16 时回充':'12—14 时回充')+'，'+(x.release==='even'?'按剩余时长均分':'前段优先放电')+'。'+
      (ip.single?'':(x.strategy==='store'?'先储后送':'先送后储')+'，送端上限 '+x.limit+' 万千瓦，输电损耗 '+x.loss+'%。')+'</p>'+
      '<footer>'+(local?'采用本地逐时输入。':'采用 CEpower 2025 模型情景，保留原始 2024 年标签。')+'仅以本地剩余风光回充，不叠加负荷移峰。放电为零不代表设备故障。完整的逐日和逐时明细见导出测算表。</footer></section>';
  }
  root.FlexStudy={compact,supportPaper,render,fdCSV,init,form,jointChange,jointStats,jointView,jointPaper,jointCSV,
    reliability,sensitivityView,powerHeader,supportHeader,pending:null};
})(window);
