/* 需求响应试算。功率为万千瓦，每行一小时，电量为万千瓦时。 */
(function(root){
  'use strict';
  const names=['私家车慢充','公用快充','算力批处理','楼宇空调','工业负荷'];
  const ids=['evh','evf','aidc','hvac','ind'];
  // 各列从18时起。容量是同一资源可调功率上限，不保证每个小时均能达到。
  const shapes=[[.65,1,.85,.5],[.9,1,.7,.4],[1,1,1,1],[1,.8,.5,.2],[1,1,.8,.6]];
  const windows={mix:'午间与当日凌晨',noon:'仅当日午间',early:'仅当日凌晨',next:'延后至次日凌晨'};
  const EPS=1e-7;
  const sum=a=>a.reduce((v,x)=>v+x,0);
  const blank=()=>({out:0,back:0,loss:0,cut:0,cross:0,overlap:0,blocked:0});
  const fields=Object.keys(blank());
  const base=()=>({window:'mix',noon:70,extra:0,cut:0,cap:5,priority:true});
  function range(n,label,hi=1e7,lo=0){
    if(!Number.isFinite(n)||n<lo||n>hi)throw Error(label+'须在 '+lo+' 至 '+hi+' 之间。');
    return n;
  }
  const peak=(arr,night=false)=>{
    let value=-Infinity,when=0;
    for(let i=0;i<arr.length;i++){
      if(night&&(i%24<18||i%24>=22))continue;
      if(arr[i]>value){value=arr[i];when=i}
    }
    return {value,when};
  };
  function split(load,caps,cfg,spare=[],reserve=[]){
    if(!load.length||load.length%24||load.length>8784||caps.length!==5||
       [spare,reserve].some(z=>z.length&&z.length!==load.length))throw Error('逐时资料须对应相同的连续整日。');
    if(!Object.hasOwn(windows,cfg.window))throw Error('回补窗口无效。');
    caps.forEach((n,i)=>range(n,names[i]));
    for(const [k,title] of [['noon','午间比例'],['extra','回补附加比例'],['cut','工业中断比例'],['cap','回补上限']])range(cfg[k],title,100);
    const before=peak(load),bound=before.value*cfg.cap/100;
    const rows=load.map((v,i)=>{
      range(v,'负荷'); range(spare[i]??0,'剩余风光',2e7);range(reserve[i]??0,'预留负荷',v+EPS);
      return {...blank(),load:v,after:v,h:i%24,parts:names.map(blank)};
    });
    const totals=names.map(blank),daily=Array.from({length:load.length/24},blank),total=blank();
    const noonShare=cfg.window==='mix'?cfg.noon/100:cfg.window==='noon'?1:0;
    const extra=cfg.extra/100;
    for(let day=0;day<daily.length;day++){
      const j=day*24;
      const move=names.map(()=>0);
      // 限制源时段总调节量。同小时没有足够可移负荷时，按可调功率比例缩减。
      for(let h=18;h<22;h++){
        const i=j+h,r=rows[i],ask=caps.map((n,k)=>n*shapes[k][h-18]);
        const need=sum(ask),factor=need?Math.min(1,Math.max(0,r.load-(reserve[i]||0))/need):0;
        ask.forEach((n,k)=>{
          const p=r.parts[k],v=n*factor;
          p.cut=k===4?v*cfg.cut/100:0;
          p.out=v-p.cut;p.blocked=n-v;move[k]+=p.out;
        });
      }
      // 固定比例分配到两个互不重合的六小时窗口。不能回补的部分留在原晚峰。
      const groups=[[10,16,noonShare],[cfg.window==='next'?24:0,cfg.window==='next'?30:6,1-noonShare]];
      const totalMove=sum(move),target=totalMove*(1+extra);
      // 各资源按移出量同比例分配回补。总回补还须满足每一类的功率上限。
      const maxBack=move.reduce((max,n,k)=>n>0?Math.min(max,caps[k]*totalMove/n):max,bound);
      const ratio=groups.reduce((r,[lo,hi,w])=>!w||!target?r:Math.min(r,j+hi>rows.length?0:(hi-lo)*maxBack/(target*w)),1);
      const plan=move.map(n=>n*ratio),shifted=sum(plan);
      for(let h=18;h<22;h++)for(const p of rows[j+h].parts){
        p.blocked+=p.out*(1-ratio);p.out*=ratio;
      }
      if(!shifted)continue;
      for(const [lo,hi,w] of groups){
        if(!w)continue;
        const indices=Array.from({length:hi-lo},(_,h)=>j+lo+h);
        const energy=shifted*w*(1+extra);
        const clean=indices.map(i=>Math.min(maxBack,spare[i]||0));
        const room=sum(clean);
        const green=cfg.priority?Math.min(energy,room):0;
        const head=clean.map(v=>maxBack-(room?v*green/room:0)),left=sum(head);
        indices.forEach((i,h)=>{
          const amount=(room?clean[h]*green/room:0)+(left?head[h]*(energy-green)/left:0);
          const r=rows[i];
          const overlap=Math.min(amount,spare[i]||0);
          r.parts.forEach((p,k)=>{
            const share=plan[k]/shifted;
            p.back+=amount*share;
            p.loss+=amount*share*extra/(1+extra);
            p.overlap+=overlap*share;
            if(lo===24)p.cross+=amount*share;
          });
        });
      }
    }
    let error=0;
    function check(v){error=Math.max(error,Math.abs(v));if(!Number.isFinite(v)||Math.abs(v)>1e-5)throw Error('电量核对未通过，已停止输出。')}
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      for(const k of fields){
        r[k]=sum(r.parts.map((p,b)=>{totals[b][k]+=p[k];return p[k]}));
        daily[Math.floor(i/24)][k]+=r[k];total[k]+=r[k];
      }
      r.after=r.load-r.out-r.cut+r.back;
      if(r.after< -EPS||r.back>bound+EPS||r.after+EPS<(reserve[i]||0)||r.out*r.back>EPS||r.parts.some((p,k)=>p.back>caps[k]+EPS))
        throw Error('逐时移峰超过负荷或回补上限。');
      r.after=Math.max(0,r.after);
      check(r.load+r.back-r.out-r.cut-r.after);
    }
    for(const v of [...totals,total])check(v.back-v.loss-v.out);
    check(sum(rows.map(r=>r.after-r.load))+total.cut-total.loss);
    const newLoad=rows.map(v=>v.after),after=peak(newLoad),oldNight=peak(load,true),newNight=peak(newLoad,true);
    return {rows,total,totals,daily,before,after,oldNight,newNight,delta:before.value-after.value,
      night:oldNight.value-newNight.value,bound,error};
  }

  // 固定移峰前的刚性供电功率，避免把移峰误当作其他电源随动。
  function joint(input,x,original,side,caps,cfg){
    if(!['a','b'].includes(side)||side==='b'&&input.single)throw Error('请先选择响应地区。');
    const orig=original.rows.map(r=>r[side]);
    const shifted=split(orig.map(r=>r.load),caps,cfg,orig.map(r=>r.spill),orig.map(r=>r.floor));
    const ip={...input,[side]:input[side].map((v,i)=>({...v,load:shifted.rows[i].after,originalLoad:v.load}))};
    const run=root.MatchCore.run;
    const direct=run(ip,x,'none',false),withFlex=run(ip,x);
    const diff=k=>original.total[k]-withFlex.total[k];
    const combined=(s,key)=>s.rows.map(r=>r.a[key]+r.b[key]);
    const residual=s=>peak(combined(s,'rest'),true).value;
    const netPeak=s=>peak(combined(s,'load')).value;
    const balance={spill:diff('spill'),line:diff('lineLoss'),storage:diff('batLoss'),
      inventory:original.final-withFlex.final,initial:diff('initialOut')};
    const residualError=Math.abs(sum(Object.values(balance))+diff('matched'));
    if(!Number.isFinite(residualError)||residualError>2e-5)throw Error('新增风光供电量复核未通过。');
    return {side,caps,cfg,shifted,direct,withFlex,balance,residualError,avoided:diff('spill'),supply:-diff('matched'),
      late:residual(original)-residual(withFlex),peakBefore:netPeak(original),peakAfter:netPeak(withFlex),peak:netPeak(original)-netPeak(withFlex),
      discharge:-diff('lateOut'),noon:diff('noon')};
  }
  function coverage(s,target,key='all'){
    range(target,'支撑功率',1e5,.0001);
    const v={any:0,reach:0,full:0,streak:0,days:[]};let chain=0;
    for(let j=0;j<s.days.length;j++){
      const points=s.rows.slice(j*24,j*24+24);
      const get=(row,k)=>key==='all'?row.a[k]+row.b[k]:row[key][k];
      const out=points.slice(18,22).map(row=>get(row,'release'));
      const top=Math.max(...out),low=Math.min(...out),hits=out.filter(n=>n+EPS>=target).length;
      const charge=sum(points.map(row=>get(row,'charge')));
      const start=get(points[0],'begin'),lateStock=get(points[18],'begin');
      const available=points.slice(0,22).some(r=>get(r,'renew')-get(r,'direct')>EPS);
      let why=hits===4?'四小时均达到':hits?'部分小时达到':top>EPS?'有放电，未达到目标':
        lateStock>EPS?'有库存，晚峰无放电空间':!available?'晚峰结束前无本地余电':
        charge>EPS?'回充与用电时段错开':'有余电，核对送出、时窗及储能容量';
      if(top>EPS)v.any++;
      if(hits)v.reach++;
      if(hits===4){v.full++;chain++}else chain=0;
      v.streak=Math.max(v.streak,chain);
      v.days.push({day:s.days[j].day,start,charge,lateStock,out,top,low,hits,why});
    }
    return v;
  }
  // 比较当前参数及相邻两个占比。目标与统计范围在三行中保持一致。
  function sensitivity(input,x,original,target,key='all'){
    const cap=v=>Math.min(100,Math.max(0,v));
    return [-5,0,5].map(delta=>{
      const y={...x,a:{...x.a,floor:cap(x.a.floor+delta)},b:{...x.b,floor:cap(x.b.floor+delta)}};
      const s=delta?root.MatchCore.run(input,y):original;
      const c=coverage(s,target,key);
      return {a:y.a.floor,b:y.b.floor,charge:s.total.charge,spill:s.total.spill,late:s.total.lateOut,
        any:c.any,reach:c.reach,full:c.full,streak:c.streak};
    });
  }
  const SUMMER_GROSS = [0.66,0.62,0.60,0.59,0.59,0.62,0.68,0.77,0.85,0.91,0.94,0.96,0.93,0.95,0.98,0.99,0.97,0.96,0.99,1.00,0.98,0.93,0.83,0.73];
  const WINTER_GROSS = [0.64,0.61,0.59,0.58,0.60,0.65,0.74,0.84,0.89,0.90,0.89,0.87,0.84,0.83,0.85,0.88,0.93,0.98,1.00,0.99,0.95,0.88,0.78,0.70];
  const SOLAR_UNIT   = [0,0,0,0,0,0.01,0.06,0.18,0.38,0.60,0.78,0.91,0.96,0.92,0.79,0.58,0.33,0.12,0.025,0,0,0,0,0];

  function benchmark(reg,state,verified,mlBus=null) {
    const b25 = reg.base2025;
    const sc = reg.scenarios.baseline;
    const yr = state.horizonYear;

    // Pull live dispatch peak if available from midlong-forecast for same region
    let dispatchPeakWanKw = b25.dispatchPeakLoad2025WanKw * (yr === 2026 ? 1.048 : yr === 2030 ? 1.255 : 1.44);
    if (mlBus && mlBus.regionId === reg.id) {
      if (yr === 2030 && mlBus.dispatchPeak2030) dispatchPeakWanKw = mlBus.dispatchPeak2030;
      if (yr === 2035 && mlBus.dispatchPeak2035) dispatchPeakWanKw = mlBus.dispatchPeak2035;
    }

    const evEnergyYiKwh = yr === 2026 ? b25.stock2025EvTotalYiKwh * 1.22 : yr === 2030 ? sc.ev2030YiKwh : sc.ev2035YiKwh;
    const aidcEnergyYiKwh = yr === 2026 ? b25.stock2025AidcYiKwh * 1.24 : yr === 2030 ? sc.aidc2030YiKwh : sc.aidc2035YiKwh;
    const dpvCapWanKw = yr === 2026 ? b25.btmDpvCap2025WanKw * 1.15 : yr === 2030 ? sc.btmDpvCap2030WanKw : sc.btmDpvCap2035WanKw;

    const x=dispatchPeakWanKw;
    range(x,'统调峰值',1e7,.001);
    const avail=[evEnergyYiKwh*.45*10000/1150*verified.evHomeCoinc/100*.72,
      evEnergyYiKwh*.55*10000/1650*verified.evFastCoinc/100*.58,
      aidcEnergyYiKwh*10000/7400*.38*.85,
      x*(state.season==='summer'?verified.hvacPeakShare/100:.24)*.32*.24,
      x*b25.secondaryTotalYiKwh/b25.totalDemandYiKwh*.16*(verified.aluSafeMod/12)*.42];
    const factors=[.90,.85,.92,.84,.90];
    const raw=avail.map((v,i)=>v*range(state.rates[i],names[i],100)/100);
    const caps=raw.map((v,i)=>v*factors[i]);
    const gross=(state.season==='summer'?SUMMER_GROSS:WINTER_GROSS).map(v=>x*v);
    const solar=SOLAR_UNIT.map(v=>v*Math.min(x*.26,dpvCapWanKw*.52));
    const net=gross.map((n,i)=>Math.max(x*.38,n-solar[i]));
    const shift=split(net,caps,state.cfg);
    const ramp=arr=>Math.max(0,...[16,17,18,19,20,21,22].map(h=>arr[h]-arr[h-3]));
    const days=range(state.days,'折算天数',365);
    const hours=range(state.hours,'调用小时',8760);
    const annual=shift.total.back*days/10000;
    const cost=[48+verified.vppSubsidyKwh*hours,2240/(verified.bess4hElcc/100)*.108,3200*.092+hours*.62];
    return {raw,caps,factors,gross,net,shift,dispatch:x,annual,cost,total:sum(caps),
      share:100*sum(caps)/x,beforeRamp:ramp(net),afterRamp:ramp(shift.rows.map(r=>r.after))};
  }
  function params(vp){
    const read=(id,def)=>vp.entries.find(p=>p.paramId===id)?.recommendedBase??def;
    return {evHomeCoinc:read('PARAM-EV-HOME-COINCIDENCE',22),evFastCoinc:read('PARAM-EV-FAST-COINCIDENCE',36),
      hvacPeakShare:read('PARAM-HVAC-SUMMER-PEAK-SHARE',40),aluSafeMod:read('PARAM-IND-DR-ALUMINUM',12),
      vppSubsidyKwh:read('PARAM-VPP-PEAK-SUBSIDY',2.8),bess4hElcc:read('PARAM-BESS-4H-ELCC',78)};
  }
  function defaults(){
    return {regionId:'GD',horizonYear:2030,season:'summer',rates:[55,30,22,28,35],days:145,hours:40,cfg:base()};
  }
  root.FlexCore={names,ids,shapes,windows,base,defaults,params,peak,split,joint,coverage,sensitivity,benchmark};
})(window);
