/* 多层次研判。示范只描述假设和待查材料，用户判断仅在本页内存中保存。 */
(function(g){
  'use strict';

  const levels={
    world:['国际与全球','国际分工与治理','哪些跨境规则、技术或地缘变化可能重塑分工？','国际组织、跨国研究团队'],
    nation:['国家','国家治理与政策','国家需要协调哪些目标，制度安排将改变谁的权责？','政策制定与执行部门'],
    region:['区域','地方发展与协作','资源条件、地方制度和区际合作会带来哪些差异？','地方主管部门'],
    industry:['行业','行业竞争与分工','哪些环节的进入门槛、成本或议价权会发生变化？','行业主管部门、行业协会'],
    company:['公司','公司经营与决策','具体影响哪项经营决策，谁负责执行和复盘？','公司经营层、业务部门'],
    people:['社会与群体','居民、就业与公共利益','不同群体的机会、成本和风险如何变化？','公共服务部门、社区组织'],
    custom:['自定义','自行填写研究对象','希望解释什么变化，研究边界在哪里？','请写明使用者']
  };
  const aims={open:'综合研判',trend:'形势与趋势',strategy:'战略与定位',rules:'制度与治理',impact:'影响与评价',path:'实施与行动',quant:'定量测算'};
  const fields=[
    ['object','具体对象','研究对象或环节'],
    ['question','研究问题','需要判断的具体问题'],
    ['change','关键变化','写明时间、范围和变化，区分事实与假设。'],
    ['evidence','事实依据','注明来源、日期、条款或访谈记录，缺材料时写明待查内容。'],
    ['status','证据状态',''],
    ['condition','成立条件','在什么条件下，这一变化可能产生影响？'],
    ['exception','反例与限制','哪些情形会使判断不成立？还有什么解释？'],
    ['response','应对建议','谁在什么条件下可采取何种行动？'],
    ['audience','成果使用者','研究将服务谁的哪项决策？']
  ];
  const linkFields=[
    ['mechanism','传导假设','上游变化怎样影响另一个对象的选择？'],
    ['condition','条件与中断点','怎样才会传导？在哪一步可能中断？'],
    ['evidence','支撑材料','需要查证的过程记录、原文或反例。'],
    ['status','证据状态','']
  ];
  const statusNames={empty:'未填依据',pending:'待核实',conflict:'证据有分歧',checked:'已人工核对'};
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const text=v=>typeof v==='string'?v.trim():'';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const row=(object='',question='',change='',evidence='',condition='',exception='',response='',audience='')=>
    ({object,question,change,evidence,condition,exception,response,audience,status:'pending'});
  const edge=(from,to,mechanism='',condition='',evidence='')=>({from,to,mechanism,condition,evidence,status:'pending'});
  const examples={
    ai:{
      title:'人工智能发展',aim:'rules',subject:'人工智能治理与制造业应用',audience:'治理部门、行业组织及企业管理者',
      rows:{
        nation:row('国家治理','如何在鼓励应用的同时明确风险责任？','假设按应用场景区分风险等级，并明确记录与复核要求。','对照监管文件、征求意见稿和适用范围，查核实施日期。','责任划分能转化为执行标准，监管与企业有相应能力。','不同部门口径不一，企业可能只补材料，实际流程未变。','先列明高风险场景，再明确复核责任和纠错渠道。','行业主管与监管部门'),
        industry:row('制造业竞争','质量检验使用人工智能，哪些企业更容易赢得订单？','假设采购方在招标中增加检验可追溯要求。','比较同类产品采购文件、质量索赔记录与供应商访谈。','买方认可可核查的检验过程，供应商具备数据和验证能力。','若买方仍主要按价格采购，新增验证能力未必转化为订单。','试行互认的质量验证流程，评估中小企业参与成本。','制造业协会及采购联盟'),
        company:row('公司应用','应在哪些生产环节试用智能质检，哪些仍需人工复核？','假设本公司拟从外观缺陷识别开始试用。','收集试点工单、人工复检记录及质量责任分工方案。','典型缺陷有可比样本，发现误判后能够复查、纠正。','若缺陷种类变化频繁，试点表现可能无法推广至其他产线。','选一条产线并行试验，约定停用与人工接管条件。','公司管理层与质量部门')
      },
      links:[
        edge('nation','industry','治理要求可能经采购准入条款影响供应商竞争。','观察买方何时修改合同。若相关场景不适用，传导可能中断。','核对规则生效前后同一采购方的准入条款和修订理由。'),
        edge('industry','company','订单验收要求可能改变公司质检与复核流程。','客户认可电子记录且与验收挂钩，才可能影响投资选择。','将客户验收意见、采购决议与产线试点时间对照。')
      ]
    },
    chain:{
      title:'全球产业链重构',aim:'strategy',subject:'关键零部件的跨境布局与采购选择',audience:'产业研究机构、行业协会和制造企业',
      rows:{
        world:row('跨境生产网络','供应来源趋于多元，还是只有转运路径发生变化？','假设核心零部件的出口目的地构成出现变化。','查验原产地、转口贸易、产能投产和跨境投资记录。','当地具备生产、认证和配套能力，新增产线已实际运行。','转口安排改变贸易流向，但生产环节可能仍在原地。','按生产环节绘制来源图，分列生产地与发货地。','全球产业链研究机构'),
        industry:row('零部件行业','关键工序是否具备独立替代能力？','假设行业出现多家符合初步认证要求的供应商。','查验资格清单、关键材料来源、工艺认证和量产记录。','替代供应商能够独立采购关键材料并持续交付。','多个供应商可能共用同一上游，关键工序仍然集中。','识别共享上游及替代周期，联合验证备选工艺。','行业协会与产业主管部门'),
        company:row('公司供应保障','哪些关键部件应配置第二供应来源？','假设公司接到客户关于交付连续性的补充要求。','查订单约束、替代周期、供应商尽调及历史延误记录。','备选来源通过客户认证，切换可在交付窗口内完成。','备用来源的认证周期可能长于库存可维持时间。','按交付影响排序，对关键部件先试单再确定备选安排。','公司采购与运营管理部门')
      },
      links:[
        edge('world','industry','产能转移可能带动配套企业重新布局。','若只改变发货地，配套行业未必跟随迁移。','交叉核对原产地、园区投产和配套厂商客户名单。'),
        edge('industry','company','行业替代能力可能转化为公司可用的第二供应来源。','工艺、认证和切换周期须同时满足订单要求。','查验试单结果和客户验收记录，保留未通过的案例。')
      ]
    },
    reform:{
      title:'能源体制改革',aim:'path',subject:'能源服务准入与公共责任',audience:'改革主管部门、地方执行部门、服务企业',
      rows:{
        nation:row('国家制度设计','放宽服务准入后，如何保障基本服务的连续性？','假设允许更多企业参与某类能源服务，同时保留基本服务义务。','对照制度草案、适用范围、责任条款和退出安排。','明确基本服务的责任主体、费用分担和争议处理。','若只放宽准入，服务商可能回避成本较高的客户。','同步设计基本服务、信息披露和退出衔接规则。','国家改革及行业主管部门'),
        region:row('地方实施机制','不同地区如何承接基本服务义务？','假设地方可以在授权范围内设置差异化执行办法。','比较地方细则、执行记录、投诉处理与偏远地区服务案例。','地方具备监督能力，服务成本和责任范围可以核查。','人口密度与交通条件差异可能造成表面执行差距。','选取条件相近地区对照，明确异地经验可迁移的部分。','地方主管和公共服务部门'),
        company:row('能源服务公司','公司参与新业务须承担哪些持续服务责任？','假设新业务合同要求服务商承担应急接续义务。','核对服务合同、人员排班、客户诉求和退出交接记录。','责任写入合同，人员和协作单位能够按约到位。','外包责任不清时，合同承诺可能无法兑现。','按业务区域梳理履约条件，将接续方案纳入决策。','公司经营管理与合规部门')
      },
      links:[
        edge('nation','region','基本服务义务可能转化为地方准入与退出条件。','须有明确授权，地方已有机制可能承担同一功能。','逐条核对国家授权、地方承接关系和执行记录。'),
        edge('region','company','地方执行细则可能改变企业服务承诺和人员安排。','要求进入合同并有履约检查时，企业才可能调整运营。','比对细则、合同修订及实际服务记录。')
      ]
    }
  };
  const items=Object.entries(examples).map(([id,x])=>({id,name:x.title,question:x.subject,tags:Object.values(x.rows).map(r=>r.object)}));
  const cleanScope=scope=>{
    const s=scope||{};
    const keys=Array.isArray(s.levels)?[...new Set(s.levels.filter(k=>typeof k==='string'&&own(levels,k)))]:[];
    return {levels:keys.length?keys:['nation','industry','company'],power:s.power===true||(Array.isArray(s.levels)&&s.levels.includes('power')),title:text(s.title),subject:text(s.subject),audience:text(s.audience),aim:typeof s.aim==='string'&&own(aims,s.aim)?s.aim:'open'};
  };
  function create(scope={},id='') {
    const demo=typeof id==='string'&&own(examples,id)?examples[id]:null;
    const meta=cleanScope(demo?{...demo,levels:Object.keys(demo.rows)}:scope);
    const rows=Object.fromEntries(Object.keys(levels).map(k=>[k,demo?.rows[k]?{...demo.rows[k]}:row()]));
    return {scope:meta,demo:demo?id:'',rows,links:demo?demo.links.map(r=>({...r})):[],active:meta.levels[0],removed:[]};
  }
  const belongs=(doc,link)=>doc.scope.levels.includes(link.from)&&doc.scope.levels.includes(link.to);
  const label=(doc,k)=>text(doc.rows[k].object)?levels[k][0]+' · '+text(doc.rows[k].object):levels[k][0];
  const status=r=>text(r.evidence)?(own(statusNames,r.status)?statusNames[r.status]:statusNames.pending):statusNames.empty;
  function choose(doc,key) {
    if(typeof key!=='string'||!own(levels,key))return false;
    const list=doc.scope.levels;
    if(list.includes(key)){
      if(list.length===1)return false;
      list.splice(list.indexOf(key),1);
      if(doc.active===key)doc.active=list[0];
    }else{
      list.push(key);doc.active=key;
    }
    return true;
  }
  function addLink(doc,from,to) {
    if(doc.links.length>=20||from===to||!belongs(doc,{from,to}))return false;
    doc.links.push(edge(from,to));
    return true;
  }
  function edit(doc,key,field,value) {
    const layer=typeof key==='string'&&own(levels,key);
    const r=layer?doc.rows[key]:Number.isInteger(key)?doc.links[key]:null;
    if(!r||!own(r,field)||typeof value!=='string')return false;
    if(field==='status'&&(!['pending','checked','conflict'].includes(value)||(!text(r.evidence)&&value!=='pending')))return false;
    if(field==='from'||field==='to'){
      if(!doc.scope.levels.includes(value)||r[field==='from'?'to':'from']===value)return false;
    }
    if(r[field]===value)return true;
    r[field]=value;
    // 内容变动后只撤销原来的核对标志，不将输入视为事实证明。
    if(!['status','audience','response'].includes(field)){
      if(r.status==='checked'||!text(r.evidence))r.status='pending';
      if(layer)for(const item of doc.links)if((item.from===key||item.to===key)&&item.status==='checked')item.status='pending';
    }
    return true;
  }
  function gaps(doc) {
    const list=[];
    function inspect(k,r,fields,name){
      const missing=fields.filter(([key])=>key!=='status'&&!text(r[key]));
      const issues=missing.map(([key,lab])=>key==='evidence'?'缺少'+lab:lab+'未填');
      if(text(r.evidence)&&r.status!=='checked')issues.push(status(r));
      if(issues.length)list.push({key:k,name,field:missing[0]?.[0]||'status',issues});
    }
    for(const k of doc.scope.levels)inspect(k,doc.rows[k],fields,levels[k][0]);
    doc.links.forEach((r,i)=>{if(belongs(doc,r))inspect(i,r,linkFields,levels[r.from][0]+' → '+levels[r.to][0]);});
    return list;
  }
  const mode=doc=>doc.demo?'教学示范（含本页修改） · '+examples[doc.demo].title:'自填课题';
  const path=r=>levels[r.from][0]+' → '+levels[r.to][0];
  const display=(r,f)=>f==='status'?status(r):text(r[f])||'待补';
  const disclaimer='仅核对填写情况与人工标记。传导关系为待检验假设，资料齐全也不能据此认定因果关系。';
  function exportRows(doc) {
    const {title,levels:keys,subject,audience,aim}=doc.scope;
    const rows=[['多层次研判',mode(doc)],['课题',title],['研究重点',subject],['总体使用者',audience],['研究目的',aims[aim]],['附加专题',doc.scope.power?'能源电力':'未选择'],['说明',disclaimer],[]];
    rows.push(['比较维度',...keys.map(k=>levels[k][0])]);
    for(const [f,name] of fields)rows.push([name,...keys.map(k=>display(doc.rows[k],f))]);
    rows.push([],['传导路径',...linkFields.map(([,lab])=>lab)]);
    const links=doc.links.filter(r=>belongs(doc,r));
    for(const r of links)rows.push([path(r),...linkFields.map(([f])=>display(r,f))]);
    if(!links.length)rows.push(['未设置跨层传导假设']);
    rows.push([],['待核对象','需补充或复核的内容']);
    const todo=gaps(doc);
    for(const v of todo)rows.push([v.name,v.issues.join('、')]);
    if(!todo.length)rows.push(['当前已填内容无待核标记']);
    const width=Math.max(...rows.map(r=>r.length));
    return rows.map(r=>r.concat(Array(width-r.length).fill('')));
  }
  function plan(doc){
    const scope=cleanScope(doc.scope);
    const detail=(r,columns)=>columns.map(([k,lab])=>lab+'　'+display(r,k)).join('\n');
    const parts=[mode(doc),disclaimer];
    for(const k of scope.levels)parts.push('【'+levels[k][0]+'】\n'+detail(doc.rows[k],fields));
    for(const r of doc.links.filter(v=>belongs(doc,v)))parts.push('【传导假设　'+path(r)+'】\n'+detail(r,linkFields));
    if(scope.power)scope.levels.push('power');
    delete scope.power;
    return {title:scope.title,notes:parts.join('\n\n'),scope};
  }

  const drafts=new Map(), mounted=new WeakMap();
  const act=(key,title,attrs='')=>`<button type="button" data-rtc-action="${key}" ${attrs}>${esc(title)}</button>`;
  const opts=(options,value,blocked='')=>Object.entries(options).map(([id,name])=>
    `<option value="${esc(id)}"${id===value?' selected':''}${id===blocked?' disabled':''}>${esc(name)}</option>`).join('');
  const elmKey=(k,f)=>k+'-'+f;
  function control(k,r,descr) {
    const [field,lab,tip]=descr, spec=levels[k], who=spec?spec[0]:'传导关系 '+(k+1);
    const hint=(spec&&({object:spec[1],question:spec[2],audience:spec[3]})[field])||tip;
    const attrs=`data-rtc-cell="${elmKey(k,field)}" data-rtc-key="${k}" data-rtc-field="${field}" aria-label="${who} · ${lab}"`;
    if(field==='status')return `<select class="rtc-state" ${attrs}>${opts({pending:'待核实',conflict:'证据有分歧',checked:'已人工核对'},r.status)}</select>`;
    return `<textarea rows="${field==='object'||field==='audience'?1:2}" maxlength="440" placeholder="${esc(hint)}" ${attrs}>${esc(r[field])}</textarea>`;
  }
  function overview(doc){
    const keys=doc.scope.levels;
    return keys.map(k=>`<button type="button" data-rtc-action="focus" data-rtc-level="${k}" aria-pressed="${doc.active===k}">
      <b>${esc(label(doc,k))}</b><span>${esc(text(doc.rows[k].question)||levels[k][2])}</span></button>`).join('');
  }
  function matrix(doc){
    const keys=doc.scope.levels;
    const col=k=>`data-rtc-col="${k}"${doc.active===k?' data-rtc-active':''}`;
    return `<div class="rtc-board-wrap"><table class="rtc-board" style="--rtc-count:${keys.length}" aria-label="分对象研判对照表">
      <thead><tr><th scope="col">比较维度</th>${keys.map(k=>`<th scope="col" ${col(k)}>${levels[k][0]}</th>`).join('')}</tr></thead>
      <tbody>${fields.map(f=>`<tr><th scope="row">${f[1]}</th>${keys.map(k=>
        `<td ${col(k)}>${control(k,doc.rows[k],f)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function linksHTML(doc) {
    const keys=doc.scope.levels;
    const map=Object.fromEntries(keys.map(k=>[k,levels[k][0]]));
    const select=(key,which,chosen,blocked)=>`<select data-rtc-key="${key}" data-rtc-field="${which}" aria-label="传导关系 ${key+1} · ${which==='from'?'起点':'终点'}">${opts(map,chosen,blocked)}</select>`;
    const hidden=doc.links.filter(r=>!belongs(doc,r)).length;
    const visible=doc.links.map((r,i)=>!belongs(doc,r)?'':`<fieldset class="rtc-link"><legend>传导假设 ${i+1}</legend>
      <div class="rtc-line"><div class="rtc-pair">${select(i,'from',r.from,r.to)}<span aria-hidden="true">→</span>${select(i,'to',r.to,r.from)}
      ${act('reverse','互换方向','data-rtc-at="'+i+'"')}</div>${act('remove','移除','data-rtc-at="'+i+'"')}</div>
      <div class="rtc-link-fields">${linkFields.map(f=>`<label><span>${f[1]}</span>${control(i,r,f)}</label>`).join('')}</div></fieldset>`).join('');
    return `<div class="rtc-line"><strong>跨层传导</strong>
      <div class="rtc-buttons">${doc.removed.length?act('restore','撤销移除'):''}${act('add','＋ 添加传导假设',keys.length<2||doc.links.length>=20?'disabled':'')}</div></div>
      <p class="rtc-muted">${keys.length<2?'选中两个以上对象，即可记录它们之间的关联。':doc.links.length>=20?'最多可保留 20 条传导假设。':'按需补充对象之间的影响方向，可双向记录。各对象相互独立时可以留空。'}</p>
      ${hidden?`<p class="rtc-note">另有 ${hidden} 条关系涉及未选对象，重新勾选后可见。它们暂不纳入导出与研究方案。</p>`:''}
      ${visible}`;
  }
  function gapsHTML(doc) {
    const pending=gaps(doc);
    return `<p class="rtc-muted">${disclaimer}</p>${pending.length?
      pending.map(({key,field,name,issues})=>`<div class="rtc-gap"><b>${esc(name)}</b><span>${esc(issues.join('、'))}</span>${act('goto','定位','data-rtc-go="'+elmKey(key,field)+'"')}</div>`).join(''):
      '<p class="rtc-note">各项已填，且所列材料均已标记为人工核对。仍须复查证据的代表性和备选解释。</p>'}`;
  }
  function page(doc){
    const s=doc.scope;
    const toggle=(k,lab,checked)=>`<label class="rtc-toggle"><input type="checkbox" data-rtc-level="${k}"${checked?' checked':''}><span>${esc(lab)}</span></label>`;
    return `<section class="rtc-root" aria-label="按对象比较研究问题和依据">
      <div class="rtc-line rtc-cases">
        ${act('blank','我的课题','aria-pressed="'+(!doc.demo)+'"')}
        <div class="rtc-buttons"><span>教学示范</span>${items.map(x=>act('demo',x.name,'data-rtc-id="'+x.id+'" aria-pressed="'+(doc.demo===x.id)+'"')).join('')}</div>
      </div>
      <p class="rtc-note">${doc.demo?'正在编辑教学示范。变化均为情景假设，所列材料需另行查证。切换到“我的课题”可返回自填稿。':'各对象可以独立研判，也可比较同一变化的不同影响。示范与自填稿分开保留。'}</p>
      <div class="rtc-brief"><label>研究题目<input type="text" data-rtc-meta="title" maxlength="240" value="${esc(s.title)}" placeholder="填写要研究的课题"></label>
      <label>研究目的<select data-rtc-meta="aim">${opts(aims,s.aim)}</select></label></div>
      <details class="rtc-details"${s.subject||s.audience||s.power?' open':''}><summary>研究重点与总体使用者</summary>
        <div class="rtc-extra">
          <label>研究重点<input type="text" data-rtc-meta="subject" maxlength="160" value="${esc(s.subject)}" placeholder="共同关注的议题或范围"></label>
          <label>总体使用者<input type="text" data-rtc-meta="audience" maxlength="160" value="${esc(s.audience)}" placeholder="成果服务的单位或群体"></label>
          ${toggle('power','同时关注能源电力',s.power)}
        </div></details>
      <div class="rtc-levels" role="group" aria-label="选择研究对象"><strong>研究对象</strong>${Object.entries(levels).map(([k,v])=>toggle(k,v[0],s.levels.includes(k))).join('')}</div>
      <p class="rtc-muted">只比较已选对象。取消勾选会隐藏该列，重新勾选可恢复填写内容。</p>
      <div class="rtc-scan" data-rtc-scan data-rtc-many="${s.levels.length>3}">${overview(doc)}</div>
      ${matrix(doc)}
      <details class="rtc-details rtc-review" data-rtc-review>
        <summary data-rtc-summary></summary><div data-rtc-gaps></div>
      </details>
      <div class="rtc-links" data-rtc-links>${linksHTML(doc)}</div>
      <div class="rtc-end rtc-line">
        <span class="rtc-muted">仅在当前页面保留，刷新前请导出明细。</span>
        <div class="rtc-buttons">${act('csv','导出对照表 CSV')}\n${act('plan','带入研究方案')}</div>
      </div><p class="rtc-live" role="status" data-rtc-notice></p>
    </section>`;
  }
  function render(host,id,ctx={}) {
    mounted.get(host)?.();
    const scope=cleanScope(ctx.scope);
    const bucket=JSON.stringify(scope);
    if(!drafts.has(bucket))drafts.set(bucket,{mine:create(scope),examples:{},last:''});
    const store=drafts.get(bucket);
    let root,doc;
    function notice(msg){
      root.querySelector('[data-rtc-notice]').textContent=msg;
      ctx.notify?.(msg);
    }
    function resize(el){
      if(el.tagName!=='TEXTAREA'||!el.clientWidth)return;
      el.style.height='auto';
      el.style.height=Math.min(180,el.scrollHeight+3)+'px';
    }
    function refresh(){
      root.querySelector('[data-rtc-scan]').innerHTML=overview(doc);
      const open=gaps(doc);
      root.querySelector('[data-rtc-summary]').textContent='证据与内容核对　'+(open.length?open.length+' 处待补或待核':'已填并标记核对');
      root.querySelector('[data-rtc-gaps]').innerHTML=gapsHTML(doc);
      root.querySelectorAll('select[data-rtc-field="status"]').forEach(n=>{
        const k=n.dataset.rtcKey, r=own(levels,k)?doc.rows[k]:doc.links[Number(k)];
        n.value=r.status;
        n.disabled=!text(r.evidence);
        n.title=n.disabled?'请先填写依据或列出待查材料。':'由研究人员核对后标记。';
      });
    }
    function draw() {
      const previous=root;
      const checked=previous?.querySelector('[data-rtc-review]')?.open;
      const extra=previous?.querySelector('.rtc-details')?.open;
      host.innerHTML=page(doc);
      root=host.querySelector('.rtc-root');
      if(previous){
        root.querySelector('[data-rtc-review]').open=!!checked;
        root.querySelector('.rtc-details').open=!!extra;
      }
      root.querySelectorAll('textarea').forEach(resize);
      refresh();
    }
    function switchTo(key) {
      const chosen=typeof key==='string'&&own(examples,key)?key:'';
      if(chosen&&!store.examples[chosen])store.examples[chosen]=create({},chosen);
      doc=chosen?store.examples[chosen]:store.mine;
      store.last=chosen;
      root=null;
      draw();
    }
    function go(k,field='question'){
      if(own(levels,k)){
        doc.active=k;
        root.querySelectorAll('[data-rtc-col]').forEach(n=>n.toggleAttribute('data-rtc-active',n.dataset.rtcCol===k));
        root.querySelector('[data-rtc-scan]').innerHTML=overview(doc);
        root.querySelectorAll('textarea').forEach(resize);
      }
      const node=root.querySelector('[data-rtc-cell="'+elmKey(k,field)+'"]');
      if(node){
        node.focus({preventScroll:true});
        node.scrollIntoView({block:'center',inline:'center'});
      }
    }
    function input(e) {
      const n=e.target;
      if(!n.dataset||!root.contains(n))return;
      const isSelection=n.tagName==='SELECT'||n.type==='checkbox';
      if(e.type!==(isSelection?'change':'input'))return;
      if(n.type==='checkbox'){
        if(e.type!=='change')return;
        const k=n.dataset.rtcLevel;
        if(k==='power'){doc.scope.power=n.checked;return;}
        if(!choose(doc,k)){n.checked=true;notice('请至少保留一个研究对象。');return;}
        draw();
        root.querySelector('input[data-rtc-level="'+k+'"]')?.focus({preventScroll:true});
        return;
      }
      const {rtcMeta:meta,rtcField:f,rtcKey:key}=n.dataset;
      if(meta&&['title','subject','audience','aim'].includes(meta)){
        if(meta==='aim'&&!own(aims,n.value))return;
        if(doc.scope[meta]!==n.value&&['title','subject'].includes(meta)){
          for(const r of [...Object.values(doc.rows),...doc.links])if(r.status==='checked')r.status='pending';
        }
        doc.scope[meta]=n.value;refresh();return;
      }
      if(!f||!key)return;
      const k=own(levels,key)?key:Number(key);
      if(!edit(doc,k,f,n.value)){draw();return;}
      if(f==='from'||f==='to'){draw();return;}
      resize(n);refresh();
    }
    function click(e){
      const btn=e.target.closest('button[data-rtc-action]');
      if(!btn||!root.contains(btn)||btn.disabled)return;
      const {rtcAction:action,rtcId,rtcLevel,rtcAt,rtcGo}=btn.dataset;
      if(action==='demo'||action==='blank'){switchTo(action==='demo'?rtcId:'');return;}
      if(action==='focus'){go(rtcLevel);return;}
      if(action==='goto'){
        const [key,f]=rtcGo.split('-');go(own(levels,key)?key:Number(key),f);return;
      }
      if(action==='add'){
        const list=doc.scope.levels;
        const at=doc.links.filter(r=>belongs(doc,r)).length%(list.length-1);
        if(doc.links.length>=20||!addLink(doc,list[at],list[at+1]))return;
        draw();go(doc.links.length-1,'mechanism');return;
      }
      if(action==='reverse'){
        const r=doc.links[Number(rtcAt)];
        if(!r)return;
        [r.from,r.to]=[r.to,r.from];r.status='pending';
        draw();go(Number(rtcAt),'mechanism');notice('方向已互换，原内容保留，请调整传导假设和依据。');return;
      }
      if(action==='remove'){
        const idx=Number(rtcAt);
        if(!doc.links[idx])return;
        doc.removed.push({idx,r:doc.links.splice(idx,1)[0]});draw();return;
      }
      if(action==='restore'){
        if(!doc.removed.length)return;
        if(doc.links.length>=20){notice('已保留 20 条关系，请先移除不需要的假设。');return;}
        const {idx,r}=doc.removed.pop();
        if(r.status==='checked')r.status='pending';
        doc.links.splice(idx,0,r);
        draw();return;
      }
      const title=text(doc.scope.title);
      if(action==='csv'){
        if(!ctx.csv||!ctx.download){notice('当前页面未接入导出功能。');return;}
        const name=(title||'未命名课题').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,42);
        ctx.download((doc.demo?'教学示范_':'')+'多层次研判_'+name+'.csv',ctx.csv(exportRows(doc)),'text/csv;charset=utf-8');
        notice('已生成对照表，含所选对象、传导关系和待核内容。');return;
      }
      if(action==='plan'){
        if(!title){notice('请先填写研究题目。');root.querySelector('[data-rtc-meta="title"]').focus();return;}
        if(!ctx.openPlan){notice('当前页面未接入方案设计。');return;}
        const payload=plan(doc);
        if(payload.notes.length>64000){notice('内容超过方案备注容量，请分组选取研究对象或导出完整对照表。');return;}
        ctx.openPlan(payload);
      }
    }
    function cleanup(){
      host.removeEventListener('input',input);host.removeEventListener('change',input);host.removeEventListener('click',click);
      if(mounted.get(host)===cleanup)mounted.delete(host);
    }
    switchTo(id==='mine'?'':own(examples,id)?id:store.last);
    host.addEventListener('input',input);host.addEventListener('change',input);host.addEventListener('click',click);
    mounted.set(host,cleanup);
    return cleanup;
  }
  const api={items,render,create,choose,addLink,edit,gaps,plan,exportRows};
  g.RTCompare=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
