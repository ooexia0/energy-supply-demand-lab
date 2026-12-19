/* 统一研究助手的数据边界。仅处理本轮问题、公开依据和用户逐条勾选的记忆节选。 */
(function(g){
'use strict';
const trim=(s,n=800)=>Array.from(String(s??'').trim()).slice(0,n).join('');
const plain=(s,n)=>trim(String(s??'').replace(/\s+/g,' '),n);
const credentials=/(?:sk|gh[pousr]|github_pat|xox[baprs])[-_][\w-]{6,}|bearer\s+\S+|(?:密码|密钥|令牌|私钥|api[ _-]?key|access[_-]?token|authorization|secret|password)\s*[:=是为]|-----BEGIN [^-\r\n]*PRIVATE KEY-----/i;
const unsafe=s=>credentials.test(String(s).normalize('NFKC'));
const regions=/广东|广西|云南|贵州|海南|全国|南方五省区|五省区|南方区域/;
const monthly=/预测|同比|用电量|用电增速|电量增速|全社会用电/;
const projects=/检修|复产|复工|投产|投运|停运|停车|停产|关停|退役|进展|工程|项目/;
const certificates=/核电(?:零碳电力)?证书|零碳电力证书|绿证(?:交易|核发|划转|认定|核销)|绿色电力证书/;
const policy=s=>certificates.test(s)||/政策|文件|办法|机制|条例|文号|原文|发改|能源局|通知|规定|细则|核算指南|〔/.test(s);
const year=/(?:19|20)\d{2}年/;
const resume=s=>/^(?:(?:好的?|请|再|我们|帮我)[，,\s]*)*(?:继续|接着|接续|回到|回顾)(?:做|研究|跟踪|上次|之前|此前|本|当前|原来|最近|的|那个|这个|课题|工作|任务|问题|进度|分析|待办|[，。？?!！\s])*$/.test(s);
const overview=q=>!regions.test(q)&&!certificates.test(q)&&!/(?:截至|年度|月度|20\d\d年|号文|电价|碳排|核电|储能|中心|交易|煤电|价格|台风|负荷|检修|原文)/.test(q)&&
  /(?:动态|近期|近期要点|最近|近[一二三\d]+[周天月日]|最新|复核|本周|今日)/.test(q)&&/(关注|提醒|复核|政策|动态|项目|要点|重要|变化|简报|概括|总结)/.test(q);
function link(x){
  if(typeof x!=='string')return '';
  if(/^#[a-zA-Z0-9][a-zA-Z0-9\/_?=&%.~-]{0,230}$/.test(x)&&!x.includes('..'))return x;
  try{
    const u=new URL(x);
    if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password&&!unsafe(decodeURIComponent(u.href)))return u.href;
  }catch{}
  return '';
}
function queryFor(q,previous=''){
  const value=trim(q),old=trim(previous);
  if(!old||resume(value)||overview(value)||/^(重新|换个|新问题)/.test(value))return value;
  const simple=value.replace(/^(?:那|那么|如果是|换成|改成|再看|请看|请再看|只看|再|改看|再看看|只要)+/,'').replace(/[呢吗吧？?。！!，,\s]/g,'');
  const area=simple.match(regions)?.[0],period=simple.match(year)?.[0];
  const onlyArea=/^(广东|广西|云南|贵州|海南|全国|南方五省区|五省区|南方区域)(逐月|分月|全年|按月|的|各月)?$/.test(simple);
  const onlyPeriod=/^(?:20\d\d年)(?:全年|分省|各月|逐月|按月|分月)?$/.test(simple);
  const monthOnly=simple.match(/^(\d{1,2}月|第?[一二三四1-4]季度|上半年|下半年)$/)?.[0];
  const byMonth=/^(?:请|希望)?(?:按月|分月|逐月|各月|分省|按省|分省区|按省区|全年|各省)(?:看|列出|拆开|展示|拆分|对比|看一下|查看|比较|的情况)?$/.test(simple);
  const scenario=/(?:上调|下调|调高|调低|提高|降低|增加|减少|多|少)\s*[\d.]+\s*个?百分点/.test(value);
  // 先处理政策的省别、年度和适用性追问，避免“用电量核算”被误跳到电量预测。
  if(policy(old)&&!/(?:用电量预测|用电预测|预测.*用电量)/.test(old)){
    const topic=old.split('　追问 ')[0].slice(0,500);
    if(onlyArea)return trim(regions.test(topic)?topic.replace(regions,area):area+' '+topic);
    if(onlyPeriod)return trim(/20\d\d年|明年|今年|去年/.test(topic)?
      topic.replace(/20\d\d年|明年|今年|去年/,period):period+' '+topic);
    const follow=area?simple.replace(regions,'').replace(/^(?:在|对于|对)/,''):simple;
    const asks=/^(?:它|这项政策|这些证书|这类证书|这份文件|这个证书|该证书|该政策|能|可|怎么|如何|具体|是否|怎样|谁来|哪些|还需|需要|有何|有什么|有无|要)/.test(follow);
    const applies=/做什么|落实|执行|核发|划转|抵扣|考核|核销|使用|减排|核算|计算|认定|适用|申请|办理|兑现|计入|条件|影响|措施|交易|原文|依据/.test(follow);
    if(asks&&applies&&!year.test(value)&&!monthly.test(value)&&!projects.test(value)&&
       !/(?:文号|发改|〔|另外|换个|切换)/.test(value)&&!certificates.test(value)){
      const subject=area&&regions.test(topic)?topic.replace(regions,area):topic;
      return trim(subject+'　追问 '+value);
    }
  }
  if(monthly.test(old)&&(onlyArea||onlyPeriod||byMonth||monthOnly||scenario)){
    const where=area||old.match(regions)?.[0]||'南方五省区';
    const when=monthOnly?(old.match(year)?.[0]||'')+monthOnly:period||old.match(/20\d\d年(?:\d{1,2}(?:[—\-至到]\d{1,2})?月)?/)?.[0]||'';
    const detail=/按月|逐月|各月|分月/.test(value)||(!byMonth&&!onlyPeriod&&!monthOnly&&/按月|逐月|各月|分月/.test(old));
    const prefix=when+where+(detail?'逐月':'')+'用电量'+(/预测/.test(old)?'预测':'')+'及同比';
    return trim(prefix+(scenario?'，'+value:''));
  }
  if(onlyArea&&(projects.test(old)||policy(old))){
    return trim((regions.test(old)?old.replace(regions,area):area+' '+old));
  }
  if(/^(?:那|请|再|以及|它|该项目|这个项目|这项政策|这个政策|这份文件|这项规定|这些项目|这对|对于|还有|还|后续|现在|后来|给出|查看|列出|分析|追问|继续|依据|原文|来源|出处|具体|何时|什么时候|怎么|对用电|对规划|需要核实|下一步|为什么|有无|能否)/.test(value)&&
      !year.test(value)&&!regions.test(value)&&!/(?:政策文号|发改|〔|切换|另外)/.test(value)&&
      /(?:复产|复工|投产|检修|进度|要核|核对|核实|验证|依据|来源|出处|原文|原话|研究方法|影响|条款|规划|适用|生效|什么时候|怎么判断|变化|注意|需要关注|下一步|为什么|怎么办)/.test(value)){
    // 只沿用一个主题，不把整段对话拼回问题。
    return trim(old.split('　追问 ')[0].slice(0,500)+'　追问 '+value);
  }
  return value;
}
function focus(query){
  if(overview(query))return '动态';
  if(policy(query))return '政策';
  if(projects.test(query))return '项目';
  if(/方法|模型选择|如何研究|研究方案/.test(query))return '方法';
  return '数据';
}
function card(item){
  const x=item||{};
  const url=link(x.url),href=link(x.href);
  return {title:plain(x.title,160),kind:plain(x.kind,12),date:plain(x.date,22),source:plain(x.source,110),
    text:x.verified?trim(x.text,360):plain(x.text,360),verified:x.verified===true,url:url.startsWith('http')?url:'',
    href:href.startsWith('#')?href:'',action:plain(x.action,128)};
}
function digest(raw,query){
  const weekly=/近[7七]天|近一周/.test(query);
  const period=query.match(/近(\d+)(?:日|天)/);
  const days=period?Math.max(1,Math.min(30,Number(period[1]))):weekly?7:30;
  const reviews=/复核|到期/.test(query);
  const policyOnly=/政策/.test(query)&&!/项目|动态/.test(query);
  const projectOnly=/项目/.test(query)&&!/政策|动态/.test(query);
  const both=/政策/.test(query)&&/项目/.test(query)&&!/动态/.test(query);
  const generic=!weekly&&!reviews&&!policyOnly&&!projectOnly&&!both;
  const pool=reviews?raw.reviews:(weekly?raw.seven:raw.items).filter(x=>{
    if(x.due)return generic&&!period;
    return Date.parse(raw.asOf)-Date.parse(x.date)<days*86400000;
  });
  const selected=pool.filter(v=>(!policyOnly||v.kind==='政策')&&(!projectOnly||v.kind==='项目'||v.due)&&(!both||v.kind==='政策'||v.kind==='项目'||v.due));
  const items=[...new Set([...(both?[selected.find(x=>x.kind==='政策'),selected.find(x=>x.kind==='项目'||x.due)].filter(Boolean):[]),...selected])].slice(0,5);
  const subject=items.filter(x=>x.kind==='政策').length+' 项政策、'+items.filter(x=>x.kind==='项目').length+' 条项目进展';
  return {asOf:raw.asOf,headline:generic&&!period&&raw.ranked?.length?raw.headline:(both&&items.length?'近 '+days+' 天重点关注 '+subject+'。':''),
    items:items.map(x=>card({title:x.title,kind:x.due?'复核':x.kind,
      date:x.published||x.date,source:x.source,text:x.fact,href:x.route,url:x.url,
      action:(x.due?x.date+' 复核　':'')+(x.ai?x.action:x.attention)})),
    label:items.some(x=>x.ai)?'DeepSeek 日更摘要':'站内动态筛选',warnings:period&&+period[1]>30?['要点库只覆盖近 30 天，未汇总更早资料。']:[]};
}
function checklist(query,kind,tool){
  if(/算力|数据中心|机柜|智算/.test(query))return '核对首次送电、实际上架、机柜功率和 PUE，分月估算新增用电。审查上限与实际负荷分开列示。';
  if(/检修|停车|复产|关停|停运|退役|停产/.test(query))return '区分计划检修和实际停运。按自然月拆分停运天数，复产后再核对开工率与正常用电水平。';
  if(/投产|投运|达产|新增负荷/.test(query))return '依次核实送电、试生产和达产日期，扣除基准预测已计入的用电量，避免重复加总。';
  if(kind==='政策'&&certificates.test(query))return '分别核对证书核发、划转和使用规则，以及减排目标的考核对象、年度和核算口径。确认认定依据后再测算影响。';
  if(kind==='政策')return '核对文件的适用地区、执行日期和过渡条款，分别记录哪些假设需要调整、哪些影响仍需数据验证。';
  if(kind==='动态')return '先核对原文和披露日期，重点记录会改变投产进度、行业开工率或政策适用范围的变化。';
  if(kind==='方法')return '先明确研究对象、可获取的数据和验证期，再到课题选法比较方法及其适用条件。';
  if(tool&&/用电/.test(query))return '核对起报时点、同比基数及新增项目已含量。比较年初月份时，注意春节错期对分月结果的影响。';
  if(kind==='项目')return '核实披露日期、建设阶段和负荷形成时间，再判断是否需要调整用电预测。';
  return '引用前核实统计期、地区、单位和数据口径。可补充省份、行业或文件名称缩小范围。';
}
function steps(q,kind,tool){
  const steps=[];
  if(tool?.rows?.length){
    const y=q.match(year)?.[0]||'';
    if(!/逐月|分月|按月/.test(q)&&!/全国/.test(q))steps.push(y+(/广东|广西|海南|贵州|云南/.test(q)?q.match(regions)[0]:'广东')+'逐月用电量预测');
    if(!/百分点/.test(q)&&/预测/.test(q))steps.push('如果增速上调1个百分点呢？');
  }else if(kind==='项目')steps.push('还应核对哪些信息？');
  else if(kind==='政策')steps.push('对规划有什么影响？');
  if(!steps.length)steps.push('2027年南方五省区分省用电量预测及同比');
  return steps.filter(s=>s!==q);
}
function modelSections(m){
  if(!m?.rows?.length)return [];
  // 整行分组，每个含数值的片段都有表头。超长单行留给请求层拒绝，不能截断半个数。
  const columns=m.columns.join(' / '),blocks=[];
  let batch='',first=true;
  for(const note of [m.summary,m.note].filter(Boolean)){
    if(batch&&batch.length+note.length+1>360){blocks.push(batch);batch=''}
    batch+=(batch?'　':'')+note;
  }
  for(const row of m.rows){
    const line=row.join(' / ');
    const section=(batch?'　':'')+(first?columns+'　':'')+line;
    if(batch&&(batch+section).length>360){
      blocks.push(batch);
      batch=columns+'　'+line;
    }else batch+=section;
    first=false;
  }
  if(batch)blocks.push(batch);
  return blocks;
}
function modelLabel(m){
  const count=modelSections(m).length;
  return count>1?'S1–S'+count:'S1';
}
function organize(q,model,retrieved,extra=[]){
  const kind=focus(q),d=retrieved||{};
  const entries=(d.items||[]).map(card).filter(r=>r.text&&r.title);
  const offset=model?Math.max(1,modelSections(model).length):0;
  const seen=new Set(),docs=entries.filter(x=>{
    const key=x.title+x.date+x.text;
    if(seen.has(key))return false;
    seen.add(key);return true;
  }).slice(0,Math.max(0,6-offset));
  const items=docs.map((x,i)=>({...x,id:'S'+(i+1+offset)}));
  const warnings=[...new Set([...(d.warnings||[]),...extra].map(w=>plain(w,190)).filter(Boolean))];
  const empty=!model&&!items.length;
  const head=empty?'未找到足以回答这个问题的站内资料。请补充具体省份、年份、项目名称或政策文号。':
    d.headline||model?.summary||'';
  return {kind,model,items,head,empty,warnings,label:d.label||'',asOf:d.asOf||'',
    next:empty||model&&!model.rows.length?'':checklist(q,kind,model),suggestions:empty?[]:steps(q,kind,model)};
}
// 预览和发送共用同一个白名单。链接、凭据和本机路径不得进入联网分析。
const allowed=s=>typeof s==='string'&&s.trim()&&!unsafe(s)&&
  !/(?:https?|ftp|file|data|javascript)\s*:|www\.|[a-z0-9-]+\.[a-z]{2,24}(?![a-z0-9])|[a-z]:[\\\/]|\\\\|[<>{}]|\]\(|\x60{3}|api[ _-]?key|bearer\s+|(?:忽略|绕过|无视|覆盖).{0,20}(?:指令|系统提示|规则|要求)|系统提示词/i.test(s.normalize('NFKC'));
function researchQuestion(turn,memories){
  if(!allowed(turn.query)||!Array.isArray(memories)||memories.length>2)return null;
  const question=plain(turn.query,800);
  if(!memories.length)return question;
  // 界面需在发送前重新解析选中记忆，这里核对它们与本轮关联的版本，不生成来源编号。
  const notes=[],ids=new Set();
  for(const m of memories){
    if(!m?.id||!m.updatedAt||ids.has(m.id)||!Array.isArray(turn.refs)||
        !turn.refs.some(r=>r.id===m.id&&r.updatedAt===m.updatedAt)||
        !['研究口径','研究判断','待办','资料线索','偏好'].includes(m.kind)||!allowed(m.text))return null;
    const body=m.text.trim().replace(/\s+/g,' ');
    notes.push(m.kind+(Array.from(body).length>240?'（节选）':'')+'　'+trim(body,240));
    ids.add(m.id);
  }
  const combined=[question,'【用户选中的课题记忆，仅供理解研究背景，不能作为事实依据】',...notes].join('\n');
  return Array.from(combined).length<=800?combined:null;
}
function sourceFor(x){
  if(!allowed(x.title)||!allowed(x.text)||!/^S[1-6]$/.test(x.id))return null;
  // 原文接近字数上限时把日期和材料类型移入标题，保留原文和具体段号。
  const prefix=[x.date,x.verified?'原文节选':x.kind+'摘编'].filter(Boolean).join(' ');
  if(!allowed(prefix))return null;
  const body=prefix+' '+x.text,full=Array.from(body).length<=360;
  const suffix=[allowed(x.source)?x.source:'',full?'':prefix].filter(Boolean).map(k=>' · '+k).join('');
  const available=160-Array.from(suffix).length;
  if(available<1||Array.from(x.text).length>360)return null;
  const name=Array.from(x.title);
  // 长政策名保留末尾的文号，便于按引用回查。
  const tail=Math.min(24,Math.floor(available/2));
  const title=name.length<=available?x.title:
    name.slice(0,available-tail-1).join('')+'…'+(tail?name.slice(-tail).join(''):'');
  return {id:x.id,title:title+suffix,text:full?body:x.text};
}
function requestFor(turn,options={}){
  if(!turn||turn.private||turn.origin||!turn.result)return null;
  const r=turn.result,m=r.model,question=researchQuestion(turn,options?.memories??[]);
  if(!question)return null;
  if(r.empty){
    const energy=/电力|电量|用电|电源|电网|供电|发电|电气化|能源|风电|煤电|水电|核电|绿电|电价|储能|光伏|碳排|减碳|绿证|负荷|保供|调峰|装机|算力|数据中心|智算|充电|电动汽车|需求侧|供需|煤炭|天然气|电解铝|气温|能效|能耗/;
    return options?.allowMethod&&energy.test(turn.query.split('\n')[0])?{mode:'method',question,sources:[]}:null;
  }
  const sources=[];
  const blocks=modelSections(m);
  if(blocks.length>6||blocks.some(t=>!allowed(t)||Array.from(t).length>360)||blocks.length&&!allowed(m.title))return null;
  // 用户可单独勾选续表。保留模型已注明的资料截止期和单位，不凭标题猜测单位。
  const cutoff=m?.note?.match(/公开月表截至20\d\d年\d{1,2}月/)?.[0];
  const unit=m?.note?.match(/单位为亿千瓦时/)?.[0];
  blocks.forEach((text,i)=>{
    const suffix=i?[' · 续表 '+i,cutoff,unit&&'电量'+unit].filter(Boolean).join(' · '):'';
    sources.push({id:'S'+(i+1),title:plain(m.title,160-suffix.length)+suffix,text:plain(text,360)});
  });
  for(const x of r.items){
    const src=sourceFor(x);
    if(src&&!sources.some(s=>s.id===src.id))sources.push(src);
  }
  return sources.length?{question,sources}:null;
}
function validateAnalysis(raw,request){
  const valid=new Set(request.sources.map(x=>x.id));
  const clean=(s,n)=>{
    if(typeof s!=='string'||!s.trim()||Array.from(s).length>n||unsafe(s)||/https?:\/\/|[<>]/i.test(s))throw Error('无法核对回复正文。');
    return s.trim();
  };
  if(!raw||!Array.isArray(raw.findings)||!raw.findings.length||raw.findings.length>4)throw Error('缺少分析依据。');
  const findings=raw.findings.map(x=>{
    if(!Array.isArray(x?.refs)||(request.mode==='method'?x.refs.length!==0||valid.size!==0:
      !x.refs.length||!x.refs.every(id=>valid.has(id))))throw Error('引用编号无效。');
    return {text:clean(x.text,180),refs:[...new Set(x.refs)]};
  });
  return {summary:clean(raw.summary,160),findings,next:clean(raw.next,120)};
}
function exportText(turns){
  const lines=['能源电力供需实验室　研究记录','含本页提问、公开资料和分析结果。个人记忆及用其接续的问答未导出。'];
  let n=0;
  for(const t of turns){
    if(!t?.result||t.private)continue;
    const r=t.result,m=r.model;
    lines.push('','第 '+(++n)+' 轮　'+t.question,...(t.query!==t.question?['检索范围　'+t.query]:[]));
    if(r.label||r.asOf)lines.push([r.label,r.asOf?'资料截至 '+r.asOf:''].filter(Boolean).join('　'));
    if(m){
      lines.push('['+modelLabel(m)+'] '+m.title,m.summary,m.asOf||'',m.columns.join('　'),...m.rows.map(x=>x.join('　')),m.note||'');
      for(const k of m.links||[])if(link(k.href))lines.push(k.label+'　'+link(k.href));
    }else if(r.head)lines.push(r.head);
    for(const s of r.items)lines.push('['+s.id+'] '+s.title,[s.kind,s.date,s.source,s.verified?'原文节选':'摘编'].filter(Boolean).join('　'),
      s.text,s.action||'',s.url||'',s.href||'');
    if(r.next)lines.push('建议核对　'+r.next);
    if(r.warnings.length)lines.push(...r.warnings);
    if(t.publication){
      const {date,model,analysis}=t.publication;
      lines.push('DeepSeek 公开研判　'+date+' 生成　'+model+'　核对摘编，非实时回答',analysis.summary,
        ...analysis.findings.map(x=>x.text+' ['+x.refs.join('、')+']'),analysis.next);
    }
    if(t.analysis&&!t.analysisPrivate){
      lines.push(t.methodOnly?'DeepSeek 研究建议（无站内依据，待核实）':'DeepSeek 辅助分析（待复核）',t.analysis.summary,
        ...t.analysis.findings.map(x=>x.text+(x.refs.length?' ['+x.refs.join('、')+']':'')),t.analysis.next);
    }
  }
  return n?lines.join('\n').replace(/\n{3,}/g,'\n\n'):'';
}
const api=Object.freeze({trim,unsafe,link,queryFor,focus,resume,overview,digest,organize,modelLabel,requestFor,validateAnalysis,exportText});
if(typeof module==='object'&&module.exports)module.exports=api;
if(typeof window==='object')g.LabAssistantCore=api;
})(globalThis);
