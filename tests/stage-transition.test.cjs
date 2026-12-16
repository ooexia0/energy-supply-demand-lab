/* 第65—67轮。合成的两个完整日只用于核对边界与守恒关系。 */
const test=require('node:test'),{ok}=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const T=require('../stage-transition.js');
function browser(loader){
  const box={};
  box.LabEnsureScripts=async f=>{box.LabStageAdequacy=await loader(f)};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','stage-transition.js'),'utf8'),box);
  return box.LabStageTransition;
}

function fixture(days=1){
  const joint={period:'2027-07',source:'合成核对样本',limits:'仅用于测算核对',teaching:true,rows:[],flows:[]};
  for(let day=24;day<24+days;day++)for(let hour=0;hour<24;hour++){
    const high=hour>=18&&hour<22,sent=high?10:0;
    for(const id of ['gd','gx','yn','gz','hn']){
      const load=id==='gd'&&high?240:100,supply=id==='gd'&&high?196:id==='yn'?195:175,reserve=10;
      joint.rows.push({day,hour,id,load,supply,reserve,coal:70,imports:id==='gd'?sent*.9:0,
        exports:id==='yn'?sent:0,loss:id==='yn'?sent/10:0,gap:Math.max(0,load-supply),surplus:Math.max(0,supply-load-reserve)});
    }
    if(high)joint.flows.push({day,hour,from:'yn',to:'gd',sent,received:9,loss:1});
  }
  return joint;
}
const p65={yn:100,owner:'receiver'},p66={from:'yn',to:'gd',start:18,end:22,line:100,daily:.05,loss:10,floor:50,factor:820};
const p67={id:'gd',power:45,capacity:80,low:10,initial:50,eff:90,contract:15,used:5,realization:80,rebound:100,when:'after'};

const eq=(a,b)=>ok(Number.isFinite(a)&&Math.abs(a-b)<1e-7,a+' ≠ '+b);
const reject=fn=>{let hit=false;try{fn()}catch{hit=true}ok(hit,'应拒绝此项输入')};
test('互济划转在五省区配平，线损承担端只影响归属',()=>{
  const a=T.exchange(fixture(),p65),b=T.exchange(fixture(),{...p65,owner:'sender'});
  eq(a.totals.sent,40);eq(a.totals.received,36);eq(a.totals.loss,4);
  eq(a.totals.generated,.004);eq(a.totals.transfer,.004);eq(b.totals.transfer,.0036);
  eq(a.totals.lossCarbon,a.totals.transfer-b.totals.transfer);
  eq(a.totals.balance,0);eq(b.totals.balance,0);
  eq(a.areas.find(x=>x.id==='gd').net,.004);eq(a.areas.find(x=>x.id==='yn').net,-.004);
});

test('拒绝缺小时、送受量不平、虚构余量、未知省区和越界因子',()=>{
  for(const change of [x=>x.rows.pop(),x=>x.flows[0].loss++,x=>x.rows[1].surplus++,x=>x.flows[0].from='xx',x=>x.flows.splice(0,1)]){
    const f=fixture();change(f);reject(()=>T.exchange(f,p65));
  }
  reject(()=>T.exchange(fixture(),{yn:NaN}));reject(()=>T.settings(66,{from:'gd',to:'gd'}));
  reject(()=>T.settings(67,{contract:10,used:11}));reject(()=>T.settings(67,{stop:20,peak:19}));
});

test('锁定原送电，先补缺口、再留备用、最后替代煤电',()=>{
  const a=T.exchange(fixture(),p65);
  const zero=T.replaceCoal(a,{...p66,daily:.004});eq(zero.totals.sent,0);
  const day=T.replaceCoal(a,{...p66,daily:.005});eq(day.totals.sent,10);eq(day.totals.fill,9);eq(day.totals.swap,0);
  const peak=T.replaceCoal(a,{...p66,line:60});
  eq(peak.totals.fill,176);eq(peak.totals.peakReserve,1);eq(peak.totals.swap,0);
  const b=T.replaceCoal(a,p66);
  eq(b.totals.fill,176);eq(b.totals.swap,90);eq(b.totals.peakReserve,10);eq(b.totals.sent,266/.9);
  eq(b.totals.received,b.totals.swap+b.totals.fill);
  const frozen=T.replaceCoal(a,{...p66,floor:100});eq(frozen.totals.swap,0);
  const reversed=T.replaceCoal(a,{...p66,from:'gd',to:'yn'});eq(reversed.totals.blocked,4);eq(reversed.totals.sent,0);
});

test('计入补缺增发后两端净减排可为负，划转不重复计入',()=>{
  const run=owner=>T.replaceCoal(T.exchange(fixture(),{yn:400,owner}),p66).totals;
  const a=run('sender'),b=run('receiver');
  ok(a.equalEnergy>0&&a.net<0);eq(a.net,b.net);eq(a.senderChange+a.receiverChange,-a.net);
  eq(b.senderChange,0);eq(a.senderChange,a.loss*400/1e6);eq(a.net,a.swap*820/1e6-a.sent*400/1e6);
  const c=T.replaceCoal(T.exchange(fixture(),{yn:a.critical}),p66);eq(c.totals.net,0);
});

test('同一受端跨日核对储能、回补、原有煤电压减量，不借用次日荷电',()=>{
  const b=T.replaceCoal(T.exchange(fixture(2),p65),p66),c=T.coordinate(b,p67);
  eq(c.totals.shift,64);eq(c.totals.restore,64);
  eq(c.totals.charge*.90,c.totals.discharge);eq(c.totals.bothNet,c.totals.sideNet+b.totals.net);
  for(const day of c.daily){eq(day.endEnergy,40);ok(day.lowest>=8-1e-7);eq(day.drop,8)}
  for(const x of c.hourly){
    ok(x.charge+x.restore<=x.room+1e-7&&x.charge*x.discharge===0);
    ok(x.coalDown+x.swap<=x.coalMax+1e-7);ok(x.remainingGap<=x.postGap+1e-7);
  }
});

test('午间提前完成与晚间回补条件分列，禁止在无余量时虚增移峰',()=>{
  const f=fixture();
  for(const x of f.rows)if(x.id==='gd'&&x.hour>=22){x.supply=x.load+x.reserve;x.surplus=0}
  const b=T.replaceCoal(T.exchange(f,p65),p66);
  const later=T.coordinate(b,p67),first=T.coordinate(b,{...p67,when:'before',rebound:110});
  eq(later.totals.shift,0);eq(first.totals.shift,32);eq(first.totals.restore,35.2);
  ok(first.totals.charge<=later.totals.charge+1e-7);
  const no=T.coordinate(b,{...p67,capacity:0});eq(no.totals.discharge,0);
  const full=T.coordinate(b,{...p67,initial:100});eq(full.totals.discharge,0);
});

test('第三省调节不抵扣受端缺口，结果仅合并不同环节的排放变化',()=>{
  const f=fixture();
  for(const x of f.rows)if(x.id==='gx'&&x.hour>=18&&x.hour<22){
    x.load=215;x.supply=195;x.surplus=0;x.gap=20;
  }
  const b=T.replaceCoal(T.exchange(f,p65),{...p66,line:0});
  const c=T.coordinate(b,{...p67,id:'gx'});
  eq(c.totals.postGap,80);ok(c.totals.avoided>0);eq(b.totals.postGap,176);
  eq(c.totals.bothNet,c.totals.sideNet);
});
test('三个入口按需读取、归档、校验修改、导出并识别窗口变更',async()=>{
  const joint=fixture(),cache={},reports={},files=[],host={isConnected:true},msg={};
  let input={},loads=0;
  const form={reportValidity:()=>true,get elements(){return Object.entries(input).map(([name,v])=>({name,value:String(v)}))}};
  host.querySelector=k=>k==='[data-lt-form]'?form:msg;
  const api=browser(async names=>{ok(names[0]==='stage-adequacy.js');loads++;return {joint:async()=>joint}});
  const click=lt=>host.onclick({target:{closest:()=>({dataset:{lt}})}});
  for(const round of [65,66,67]){
    const ctx={round,get:k=>cache[k],set:(k,v)=>cache[k]=v,publish:(k,x)=>reports[k]=x,
      csv:(n,rows)=>files.push({n,rows}),link:(n,v)=>v};
    await api.mount(host,ctx);ok(reports[round].metrics.length===4);
    ok(!/NaN|undefined|Infinity/.test(host.innerHTML));
    input={...cache[round]};
    await click('csv');ok(files.at(-1).n.endsWith('.csv')&&files.at(-1).rows.length>10);
    if(round===65){
      input.yn=250;await host.onsubmit({preventDefault(){}});
      eq(cache[65].yn,250);
      input.yn=-1;host.oninput({target:{name:'yn'}});await click('csv');
      eq(cache[65].yn,250);eq(files.length,1);ok(msg.textContent.includes('未生效'));
      joint.key='different';await api.mount(host,ctx);eq(cache[65].yn,410);ok(host.innerHTML.includes('其他窗口'));
    }
  }
  eq(loads,1);
});

test('窗口起日、时长、区域、目标月、功率单位与61轮汇总逐项核对',()=>{
  const j=fixture();j.start=24;j.days=1;
  j.scope={period:j.period,start:24,days:1,step:1,power:'万千瓦',energy:'亿千瓦时',areas:['gd','gx','yn','gz','hn']};
  j.total={gap:.0176,sent:.004,imported:.0036,loss:.0004};
  const out=T.build(65,j);
  eq(out.cross.gaps.base,176);eq(out.cross.net,0);
  ok(out.csv.some(x=>x.includes('跨页核对')));
  for(const change of [v=>v.start++,v=>v.days++,v=>v.scope.areas[1]='gd',v=>v.scope.step=2,v=>v.scope.period='2027-06',
    v=>v.scope.power='千瓦',v=>v.scope.energy='万千瓦时',v=>v.total.imported+=.0001]){
    const other=JSON.parse(JSON.stringify(j));change(other);
    reject(()=>T.build(65,other));
  }
  j.settings={58:{mode:'demand'}};j.demand={period:'2027-06'};reject(()=>T.build(65,j));
});

test('61至67轮同一笔电量与排放只核算一次，跨省调节不改变增送受端缺口',()=>{
  const j=fixture();
  for(const x of j.rows)if(x.id==='gx'&&x.hour>=18&&x.hour<22){
    x.load=215;x.supply=195;x.surplus=0;x.gap=20;
  }
  const report=T.build(67,j,{65:p65,66:{...p66,line:60},67:{...p67,id:'gx'}});
  const a=report.cross;
  eq(a.gaps.base,256);eq(a.gaps.after,80);
  eq(a.region.find(x=>x.id==='gd').final,0);
  eq(a.region.find(x=>x.id==='gx').final,a.gaps.final);
  ok(a.gaps.final<80);
  const v=T.build(67,j,{65:{...p65,owner:'sender'},66:{...p66,line:60},67:{...p67,id:'gx'}});
  eq(v.cross.net,a.net);eq(v.cross.gaps.final,a.gaps.final);
  const trade=T.exchange(j,p65),swap=T.replaceCoal(trade,p66),flex=T.coordinate(swap,p67);
  const b=T.bridge(j,trade,swap,flex);eq(b.net,swap.totals.net+flex.totals.sideNet);
  flex.hourly[0].bothNet+=1;reject(()=>T.bridge(j,trade,swap,flex));
  flex.hourly[0].bothNet-=1;swap.hourly[18].prior+=1;reject(()=>T.bridge(j,trade,swap,flex));
});
