// 工具箱的研究问题、方法和既有模型的对应关系。仅处理静态条目，不检索用户填写的材料。
(function (g) {
  'use strict';
  const sections = {theory:'理论模型',framework:'分析框架',policy:'政策研究',model:'定量模型',design:'方案设计'};
  const routes={t:'theory',f:'framework',p:'policy',d:'design'};
  // 各项为辅助核对路径。模型不一定直接估计对应理论的全部参数。
  const bridges={
    'pe-gap-elasticity':['t33','f17','按可比行业核对用电和实际增加值各自的增长贡献。'],
    'pe-elasticity':['t33','f17','先核对经济增速与基期，区分短期比值和长期关系。'],
    'pe-shift-index':['t18','f18','区分地区产业结构优势和同业增长差异。'],
    'pe-prosperity':['t16','f05','查找更多行业是否同步改善，先核实可比样本。'],
    'pe-anomaly':['t30','f23','标出用电异常的开始时间，与停工、价格和天气记录对照。'],
    'pe-chain-did':['t17','f05','对照产业链各环节的变动顺序，检验需求传导假设。'],
    'pe-dea':['t07','f17','比较相近产出条件下的用电差异，核对技术改造空间。'],
    'pe-did':['t02','f07','设计实施前后的比较方案，检查同期干扰和对照组。'],
    'pe-midas-reconcile':['t06','f17','用高频用电辅助判断季度生产变化，另行开展样本外检验。'],
    'pe-ramp':['t23','f24','分开投产、爬坡与满产，比较新项目用电兑现速度。'],
    'pe-reconcile':['t19','f18','将区域总量与地方预测对账，识别新增项目重复计入。'],
    'econ-coupling':['t17','f18','核对上游间接用电和终端项目直接用电的关系。'],
    'leap-forecast':['t07','f17','分解能源服务量、技术份额及效率变化。'],
    'model-ensemble':['t29','f09','比较不同假设下的预测差异，不用平均值掩盖分歧。'],
    'flex-demand':['t11','f19','检验负荷从哪个时段转出、何时回补，以及最高负荷有无转移。'],
    'green-power-carbon':['t10','f22','对比采购口径与实际发用电结构，分别记录环境权益和排放。'],
    'weather-norm':['t06','f17','核对天气、春节和工作日对需求的影响。'],
    forecast:['t06','f17','将历史月度变化与不同增长和天气假设比较。'],
    'lmdi-econ':['t16','f17','拆分规模、结构和强度贡献，避免将剩余差异归为特定政策。'],
    'midlong-forecast':['t24','f10','由目标年倒推需求路径，检验电气化和新增负荷的边界。'],
    'aidc-forecast':['t22','f24','核查上架率、设备功率、利用率与配套用电。'],
    'load-balance':['t13','f16','检查尖峰持续时间及可用出力，另看爬坡和时序约束。'],
    params:['t14','f21','核对固定成本和利用水平所用单位、年份、地域和适用技术。'],
    fuel:['t27','f23','分开采购价格变化与到货受限，判断气电支出和顶峰能力。'],
    security:['t28','f15','分别复核晚峰可用功率和连续供电所需的能量。'],
    econ:['t16','f17','核对各行业的用电增量、拉动和占比。']
  };
  const alias=[
    ['电价','峰谷','移峰','分时','晚峰','低谷','午间','削峰','调峰'],
    ['算力','数据中心','智算','机架','aidc','pue'],
    ['人工智能','人工智能治理','ai治理','大模型','算法治理'],
    ['国家战略','顶层设计','跨部门','国家治理','治理体系'],
    ['公司','企业','集团','组织能力','国企','协同创新'],
    ['行业竞争','市场结构','五力','议价','竞争格局','行业演进'],
    ['全球价值链','供应链','跨国','国际分工','地缘'],
    ['区域发展','地方试点','因地制宜','禀赋'],
    ['分配公平','民生','公共服务','社会影响','群体差异'],
    ['保供','充裕度','缺电','供需平衡','电力缺口','电力不足'],
    ['新能源','光伏','风电','风光','弃电','消纳'],
    ['电力看经济','gdp','电力经济','增加值','经济增长','脱钩'],
    ['双碳','碳强度','碳排放','碳达峰','减排','降碳'],
    ['需求响应','需求侧','可调负荷','虚拟电厂','聚合商'],
    ['电气化','电能替代','以电代','煤改电','工业电热'],
    ['能源安全','气源','电煤','天然气','燃料','气电','lng'],
    ['丰枯','来水','水电','枯水','降水','特枯'],
    ['产业布局','产业转移','产业集聚','产业链','工业园区'],
    ['节能','能效','回弹','反弹效应','杰文斯'],
    ['政策效果','政策评估','实施效果','双重差分','因果识别','政策影响'],
    ['研究方案','技术路线','课题设计','研究设计','研究选题','立项']
  ];
  const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[\s.,，。？?！!、《》：:；;·“”‘’（）()—\-]/g,'');
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function url(value){
    try {const u=new URL(value);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}
  }
  function csv(rows){
    return '\ufeff'+rows.map(row=>row.map(v=>{
      let s=String(v??'');
      if(typeof v==='string'&&/^[\u0000-\u0020\u00a0\u200b\u3000\ufeff]*[=+\-@＝＋－＠]/.test(s))s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    }).join(',')).join('\r\n');
  }
  function download(name,content,mime='text/plain;charset=utf-8'){
    const blob=content instanceof Blob?content:new Blob([content],{type:mime});
    const a=document.createElement('a'),src=URL.createObjectURL(blob);
    a.href=src;a.download=String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-');
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(src),30000);
  }
  function resolve(id) {
    if(Object.hasOwn(bridges,id))return '#tools/'+id;
    const key=String(id||'');
    if(/^m(0[1-9]|10)$/.test(key))return '#methods/read/'+key;
    return /^[tfpd]\d{2}$/.test(key)?'#methods/'+routes[key[0]]+'/'+key:'#methods';
  }
  function toolsFor(raw){
    return raw.map(x=>({id:x.id,name:x.tab||x.name,href:resolve(x.id),question:bridges[x.id]?.[2]||x.type,
      tags:[x.type,...(x.tags||[])].filter(Boolean),group:x.type||'定量模型'}));
  }
  function index(ctx){
    const groups={theory:ctx.theories,framework:ctx.frameworks,policy:ctx.policies,model:ctx.tools,design:ctx.examples};
    const entries=[];
    for(const [kind,list] of Object.entries(groups)){
      for(const x of list||[]){
        const S=g.RTScope,levels=S?.forRow(x)||[];
        const aliasTag=[x.en,x.group,x.scope?.subject,...levels.map(k=>S?.levelNames[k]),...(x.tags||[])].filter(Boolean);
        entries.push({id:x.id,kind,levels,name:x.name,href:resolve(x.id),question:x.question||x.purpose||'',
          title:norm(x.name),keys:aliasTag.map(norm).filter(Boolean),body:norm([x.question,x.purpose,x.principle,x.hypothesis,x.example,x.origin].filter(Boolean).join(' '))});
      }
    }
    return entries;
  }
  function rank(entries,query,scope){
    const q=norm(query).slice(0,180);
    if(!q)return entries.map(x=>({...x,score:0}));
    const terms=[...new Set(String(query).normalize('NFKC').split(/[\s,，、；：?？]+/).map(norm).filter(Boolean))].slice(0,12);
    const concepts=alias.filter(a=>a.some(s=>q.includes(s)));
    const stop=['研究','理论','模型','分析','哪些','如何','什么','哪种','这个','怎么','什么是','为什么','方面','影响','是否','问题','一下','可以','我们','适合','需要','能否','框架','推荐'];
    let chunks=[];
    for(let i=0;i<q.length-1;i++){const w=q.slice(i,i+2);if(/^[\u3400-\u9fff]{2}$/.test(w)&&!stop.includes(w)&&!chunks.includes(w))chunks.push(w)}
    return entries.map(x=>{
      let score=0;
      const title=x.title, keys=x.keys, body=x.body;
      if(q===title||q===norm(x.id))score=200;
      if(q.length>=2&&q.includes(title))score+=75;
      for(const t of terms){
        if(title.includes(t))score+=35;
        else if(keys.includes(t))score+=26;
        else if(keys.some(k=>k.includes(t)))score+=16;
        else if(t.length>1&&body.includes(t))score+=9;
      }
      for(const k of keys)if(k.length>1&&q.includes(k))score+=Math.min(k.length*2,14);
      const full=title+keys.join('|');
      for(const w of chunks)score+=title.includes(w)?3:full.includes(w)?2:body.includes(w)?0.35:0;
      for(const set of concepts)if(set.some(s=>full.includes(s)))score+=3;
      return {...x,score};
    }).filter(x=>x.score>=Math.min(2.6,Math.max(1,q.length/6))).sort((a,b)=>{
      const boost=x=>scope&&x.score<150&&g.RTScope?g.RTScope.priority(x,scope)*0.55:0;
      return (b.score+boost(b))-(a.score+boost(a))
    });
  }
  // 站内文献按研究主题匹配，图谱只链接现有的实体，不新增未经核验的图谱关系。
  const resources=[
    [/数据中心|智算|算力|机架|智能计算|处理器/,'TECH-DC-INFER','算力集群','数据中心与新型负荷特性'],
    [/分时|峰谷|峰荷定价|移峰|两部制|午间/,'POL-MECH-TOU-TARIFF','分时电价','需求侧灵活性与虚拟电厂'],
    [/容量电价|容量补偿|投资收益不足|固定成本|缺钱|稀缺定价/,'POL-MECH-CAP-PRICE','容量补偿','电力市场机制与能源政策'],
    [/绿电|绿证|消纳责任/,'POL-MECH-RPS-GEC','消纳与绿证','电力市场机制与能源政策'],
    [/碳排|碳锁定|双碳|排放|减排|环境|污染|脱钩|碳价/,'POL-MECH-CARBON-DUAL','碳排放双控','电力经济耦合与行业分解'],
    [/储能|电池|充电/,'TECH-STORAGE-LFP','电化学储能','需求侧灵活性与虚拟电厂'],
    [/需求响应|聚合商|可调负荷|虚拟电厂|需求侧/,'POL-DOC-vpp-814','虚拟电厂','需求侧灵活性与虚拟电厂'],
    [/产业|工业|行业|经济增长|贸易|制造|园区/,'IND-SEC-2-NONFERROUS','有色产业链示例','电力经济耦合与行业分解'],
    [/气温|天气|空调|气象|能效|回弹|水电|来水/,'REG-CN-GD','广东省示例','负荷预测与气象水文耦合'],
    [/保供|冲击|能源安全|供给|电源|供需|韧性|充裕|新能源|风电|可靠性/,'DOC-REP-REP-CEC-SUPPLY-2026','电力供需','电力电量平衡与保供充裕度'],
    [/现货|边际|出清|成本|竞价/,'POL-MECH-SPOT-MKT','电力现货市场','电力市场机制与能源政策']
  ];
  function resource(x){
    if(x.general)return [];
    const match=s=>resources.find(([r])=>r.test(s));
    return (match(x.name)||match([x.question,...(x.tags||[])].join(' '))||[null,'POL-DOC-uniform-market-2026','统一电力市场示例','电力市场机制与能源政策']).slice(1);
  }
  function safeDraft(row,parsed) {
    const legacy=parsed?.format==='energy-framework-v1';
    if(legacy&&row.general&&/^f(0[1-9]|1[0-2])$/.test(row.id))throw Error('这是旧版电力工作表，请勾选能源电力专题后读取。');
    if(!legacy&&parsed?.variant!==(row.general?'general':'power'))throw Error('工作表的应用场景不同，请切换能源电力专题后读取。');
    if(!parsed||(!legacy&&parsed.format!=='research-framework-v2')||parsed.id!==row.id||
       !Array.isArray(parsed.values)||parsed.values.length!==row.dimensions.length||
       typeof parsed.title!=='string'||parsed.title.length>240)throw Error('请核对文件版本和所选框架。');
    const values=parsed.values.map(v=>{
      if(!Array.isArray(v)||v.length!==3||v.some(t=>typeof t!=='string'||t.length>1400)||
      !['未核','有依据','需补证','不适用'].includes(v[2])||v[2]==='有依据'&&(!v[0].trim()||!v[1].trim()||v[0].includes('【教学假设】')))throw Error('记录不完整，请核对分析和依据。');
      return v.slice();
    });
    return {title:parsed.title,values};
  }
  function blanks(row){return {title:'',values:row.dimensions.map(()=>['','','未核'])}}
  function frameRows(row,state){
    return [['框架',row.name,'研究题目',state.title],['维度','核对问题','我的分析','依据或待核事项','证据状态','取证提示'],
      ...row.dimensions.map(([name,q,,e],i)=>[name,q,...state.values[i],e]),['适用边界',row.limit],...row.refs.map(([t,u])=>['方法参考',t,u])];
  }
  function context(raw,active){
    const S=g.RTScope,scope=S?.normalize(active)||active;
    const adapt=x=>S?.adapt(x,scope)||x;
    return {scope,methods:g.RTMethods||[],theories:[...(g.RTTheoryA||[]),...(g.RTTheoryB||[]),...(g.RTTheoryC||[])].map(adapt),
      frameworks:(g.RTFrameworks||[]).map(adapt),policies:g.RTPolicy?.itemsFor?.(scope)||g.RTPolicy?.items||[],
      examples:g.RTDesign?.items||[],tools:toolsFor(raw||[]),esc,csv,download};
  }
  function suggest(question,raw,active){
    const S=g.RTScope,scope=S?.normalize(active)||{};
    const power=S?.isPower(scope)||/电力|用电|负荷|电量|峰荷|分时电价|能源|保供|碳排|调峰|电网供需|风光|电气化|绿证|储能|光伏|峰谷/.test(question);
    if(S&&!S.levels(scope).length)scope.levels.push(...S.suggestedLevels(question));
    if(S&&power&&!S.isPower(scope))scope.levels.push('power');
    const ctx=context(raw,scope),hit=rank(index(ctx),question,scope)
      .filter(x=>power||!S||(!S.specialised(x.id)&&x.kind!=='model')||x.score>=150);
    if(!hit.length)return {text:'没有找到直接对应的方法。可按研究对象或政策工具检索，或从空白研究方案开始。',links:[{label:'研究方案设计',href:'#methods/design'}]};
    const selected=hit.slice(0,1);
    for(const kind of ['theory','framework','policy','model','design']){
      if(!selected.some(x=>x.kind===kind)){const a=hit.find(x=>x.kind===kind);if(a)selected.push(a)}
    }
    const trial=ctx.theories.find(x=>x.id===selected[0].id);
    const text=selected.slice(0,4).map(x=>sections[x.kind]+' · '+x.name+'\n'+x.question).join('\n\n')+
      (trial?'\n\n可检验的假设　'+trial.hypothesis+'\n适用边界　'+trial.limit:'');
    return {text,links:selected.slice(0,4).map(x=>({label:x.name,href:x.href}))};
  }
  const api={sections,bridges,esc,url,resolve,csv,download,index,rank,context,suggest,resource,resources,blanks,frameRows,safeDraft};
  g.RTCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
