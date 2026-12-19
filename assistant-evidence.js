/* 统一研究助手的资料检索。仅按固定相对路径读取公开包，查询和个人材料均不参与请求。 */
(function(g){
'use strict';
const FILES={
  projects:'./data/tracking/projects.json', policies:'./data/chunks/policies.json',
  originals:'./data/policy-text/index.json', corpus:'./assets/public-data/rag-corpus.json',
  brief:'./assets/public-data/overview-brief.json'
};
const REGION={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const arr=x=>Array.isArray(x)?x:[];
const str=x=>typeof x==='string'?x:'';
const norm=x=>str(x).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const valid=s=>typeof s==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const stamp=x=>valid(x)?x:'';
const slug=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_.-]{0,120}$/i.test(x);
const internal=x=>/^#[a-z][a-z0-9/._?&=%~-]*$/i.test(str(x))&&!x.includes('..')?x:'';
function external(link,official=false){
  try{
    if(!/^https:\/\//i.test(str(link))||/[\s\\<>"']/u.test(link))return '';
    const u=new URL(link);
    if(u.username||u.password||u.port||!u.hostname.includes('.'))return '';
    if(official&&!u.hostname.endsWith('.gov.cn'))return '';
    return u.href;
  }catch{return ''}
}
const aborted=()=>Object.assign(new Error('本次检索已取消。'),{name:'AbortError'});
// 共享同一资料的在途请求，取消仅结束当前提问的等待。
const caches=new WeakMap();
function read(key,signal){
  if(signal?.aborted)throw aborted();
  const fetcher=g.fetch;
  if(!fetcher)throw Error();
  let cache=caches.get(fetcher);
  if(!cache){cache=new Map();caches.set(fetcher,cache)}
  let slot=cache.get(key);
  if(!slot||Date.now()-slot.time>300000){
    const promise=(async()=>{
      const response=await fetcher.call(g,FILES[key],{credentials:'omit',mode:'same-origin',redirect:'error',cache:'no-cache'});
      if(!response.ok)throw Error();
      const v=await response.json();
      if(key==='originals'?(!v?.documents||v.schemaVersion!==1):
         !Array.isArray(v?.[key==='projects'?'projects':key==='corpus'?'chunks':'items']))throw Error();
      return v;
    })();
    slot={promise,time:Date.now()};cache.set(key,slot);
    promise.catch(()=>{if(cache.get(key)===slot)cache.delete(key)});
  }
  if(!signal)return slot.promise;
  return new Promise((resolve,reject)=>{
    const stop=()=>reject(aborted());
    signal.addEventListener('abort',stop,{once:true});
    slot.promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
  });
}
function dateFilter(q,asOf){
  const match=q.match(/(?:截至|截止|起报日|资料截止日|到|回看)(?:到|至|为|:)?(20\d\d)(?:[年./-](\d{1,2})(?:[月./-](\d{1,2}))?)?/)||
    q.match(/(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})[日号]?(?:以前|之前|为止|当时|当日|前|时)/);
  const dates=[];
  if(asOf)dates.push(asOf);
  if(match){
    const [,y,m='12',d]=match;
    const last=new Date(Date.UTC(+y,+m,0)).getUTCDate();
    dates.push(y+'-'+m.padStart(2,'0')+'-'+String(d||last).padStart(2,'0'));
  }
  if(dates.some(x=>!valid(x)))return null;
  return dates.sort()[0]||'';
}
function docRefs(q){
  // 只核对文件自身的文号。引用其他文件的正文、相邻文号和日期均不参与匹配。
  const out=[];
  const re=/(发改[\u4e00-\u9fa5]{1,7}?|国能[\u4e00-\u9fa5]{1,7}?|环[\u4e00-\u9fa5]{1,5}?)?(?:[〔\[(【](20\d\d)[〕\])】])?(?:第)?(\d{1,5})号(?:文|令)?/g;
  for(const m of q.matchAll(re)){
    if(m.index&&/[\d月]/.test(q[m.index-1])&&!m[1]&&!m[2])continue;
    out.push({agency:m[1]||'',year:m[2]||'',number:m[3]});
  }
  return out;
}
function words(q){
  const s=q.replace(/(?:20\d\d[年./-])?\d{1,2}[月./-]\d{1,2}[日号]?|[0-9年月日号]+/g,' ')
    .replace(/国家层面|国家(?=政策)|南方五省区|南方区域|五省区?|广东|广西|云南|贵州|海南|全国|中国|截至|截止|相关|最新|近期|请问|关于|如何|怎么|能否|是否|哪些|什么|为何|情况|还有|研究|分析|比较|对比|查询|查看|找到|给出|整理|请|的|了|和|与|及|对|政策|规定|文件|文号|原文|要求|依据|影响|建议|项目|重大|重点|重要|变化|更新|调整|主要|关注|发布|出台|进展|进度|动态|新闻|要闻|快讯|提醒|本周|本月|有哪些|有什么|方法|模型|资料|说明|数据(?!.?中心)/g,' ');
  const terms=new Set();
  for(const part of s.match(/[\u3400-\u9fff]+|[a-z]{2,}/g)||[]){
    if(/^[a-z]/.test(part))terms.add(part);
    else for(let i=1;i<part.length;i++)terms.add(part.slice(i-1,i+1));
  }
  return [...terms].slice(0,48);
}
const hits=(s,terms)=>terms.reduce((n,t)=>n+Number(s.includes(t)),0);
const topic=/数据中心|算力(?:中心)?|智算(?:中心)?|机柜|上架率/;
function describe(q,until,context=q){
  const codes=Object.keys(REGION).filter(k=>q.includes(REGION[k]));
  const refs=docRefs(q);
  const certificate=/零碳(?:电力|电|发电)?证书|核电(?:的)?(?:绿证|证书)|核能发电证书|绿色电力证书|绿证/.test(q);
  const policy=certificate||refs.length>0||/政策|规定|文件|通知|办法|文号|规则|条款|原文|第.{1,5}条|发改|国能|核算指南|非化石能源电力消费|节能审查|上网电价市场化/.test(q);
  const method=/方法|模型|用电量预测|用电预测|需求预测|怎么估|怎样估|选法|如何测算|回测|校正|分解|分析框架|算法|理论|弹性系数|月度用电预测|月度用电量预测|气象修正|春节错期|滚动预测/.test(q);
  const project=/项目|装置|投产|达产|试产|投运|上架|开工|关停|停产|复产|退役|检修|停运|产线|爬坡|延期|复工/.test(q);
  const news=/动态|新闻|要闻|快讯|近期|最近|最新|本周|本月|提醒|有哪些变化/.test(q);
  const scope=/五省|南方区域|南方电网经营区/.test(q);
  const text=refs.reduce((s,r)=>r.agency?s.replace(r.agency,' '):s,q);
  const terms=words(text);
  const localOnly=/地方政策|地方文件|地方细则|地方规定|本省出台|本地政策|本地文件|省内政策|不含国家|仅限本省|只查本省|(?:只查|只看|仅限|仅查|只要|只列).{0,5}(广东|广西|云南|贵州|海南)/.test(q)||
    codes.some(c=>new RegExp(REGION[c]+'(?:省|壮族自治区)?(?:近日|近期|最近|已经|最新|自行|今年|本月)?(?:政府|发改委|发展改革委|能源局|印发|出台|发布|颁布|制定|下发|本地|地方|省级|单独|专门)').test(q));
  const fuel=q.match(/核电|核能发电|风电|水电|光伏|生物质发电/)?.[0]?.replace('核能发电','核电');
  const green=certificate&&fuel!=='核电'&&/绿证|绿色电力证书/.test(q);
  // 词项用于匹配文件，整句用于判断研究目的，避免拆句丢失“减排、认定”等限定。
  const transfer=/划转|归属|归谁|计入谁|分配给|哪个账户|划到|转给|谁领取|领证/.test(context);
  const accounting=/核算|认定|抵扣|减排|降碳|碳排|结算|考核|消纳|统计口径|按月取小/.test(context);
  const detailed=!news&&((certificate&&!refs.length&&
    (transfer||accounting||/如何|怎么|措施|建议|可以做|能做|目标|作用|应用|落实|应对/.test(context)))||
    (fuel==='核电'&&refs.length>0&&(transfer||accounting||refs.length>1)));
  return {q,until,codes,refs,policy,method,project,news,scope,terms,certificate,green,localOnly,fuel,detailed,
    transfer,accounting,context};
}
function clip(text,terms){
  if(text.length<=260)return text;
  // 保持原文连续，优先截取含查询词且完整的句子。
  let best='',score=-1;
  for(const part of text.split(/(?<=[。！？])/u)){
    const value=hits(norm(part),terms);
    if(value>score){best=part;score=value}
  }
  if(best.length<=260)return best;
  const term=terms.find(t=>best.includes(t));
  const start=Math.max(0,Math.min(best.length-260,term?best.indexOf(term)-70:0));
  return best.slice(start,start+260);
}
function rank(a,b){return b.score-a.score||b.item.date.localeCompare(a.item.date)}

function matchNumber(p,refs){
  return docRefs(norm(p.number)).some(actual=>refs.some(want=>
    want.number===actual.number&&(!want.year||want.year===actual.year)&&(!want.agency||want.agency===actual.agency)));
}
function passage(p,doc,a,excerpts){
  const url=external(p.url,true);
  if(!url||doc?.pageVerified!==true||doc.status!=='full'||external(doc.url,true)!==url)return null;
  let best=null;
  const take=(rows,link,label)=>{
    for(const [i,para] of arr(rows).entries()){
      const body=norm(para);
      if(body.length<16||body===norm(p.title)||/^(各省|各市|国家发展改革委.{0,7}国家能源局|国家能源局综合司关于|关于.{2,60}通知$)/.test(body))continue;
      const specific=/原则上|不得|按月取小|上限为|有效期|暂不交易|每个证书|须按照|不得超过/.test(body);
      const rule=/上限/.test(a.q)&&/上限为|最大不超过/.test(body)||/有效期/.test(a.q)&&body.includes('有效期')||
        /能否交易|可以交易|是否交易|可否买卖|能否购买|可以购买|能买/.test(a.q)&&body.includes('暂不交易')||
        /用途|有什么用|做什么|用于什么/.test(a.q)&&body.includes('可用于')||
        a.transfer&&/随.{0,16}电量划转|划转至|归属/.test(body)||
        /核销/.test(a.q)&&/应.{0,8}核销|需.{0,8}核销|核销后/.test(body)||
        /上网电价/.test(a.q)&&body.includes('上网电价通过市场交易形成');
      const dateRule=/何时|什么时候|哪天|实施日期|生效日期|施行日期|何日起/.test(a.q)&&/自.{1,18}起(?:施行|实施|执行)/.test(body);
      const score=hits(body,a.terms)*6+16*Number(rule)+100*Number(dateRule)+3*Number(specific)+Number(/交易形成|上限为|有效期/.test(body))+Number(/应当|不得|参与|原则上|认定|施行|自.*起|采取|按照|核算|进入|上限|由.*负责|交易|计入/.test(body))*2+
        Number(body.length>=40)-Number(/^为(?:深入|全面|进一步|贯彻|落实|完善)/.test(body))*3;
      if(excerpts||!best||score>best.score){
        const part={score,text:clip(para,a.terms),url:link,where:label+'第'+(i+1)+'段'};
        if(excerpts)excerpts.push(part);
        if(!best||score>best.score)best=part;
      }
    }
  };
  take(doc.paragraphs,url,'正文');
  for(const [i,f] of arr(doc.attachments).entries()){
    const link=external(f?.url,true);
    if(link&&/^[a-f0-9]{64}$/i.test(f.sha256||''))take(f.paragraphs,link,'附件'+(i+1)+' · ');
  }
  return best;
}
// 提问中的省区可能是政策应用对象。按发文机关和标题区分文件归属，不从正文提及的地名推断。
const areas=/北京|天津|河北|山西|内蒙古|辽宁|吉林|黑龙江|上海|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|重庆|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆|香港|澳门|台湾/;
function policyScope(p,a){
  const issuer=str(p.issuer)||str(p.sourceName);
  const central=/^(国家|国务院|全国人大|中共中央|生态环境部|财政部|工业和信息化部|住房城乡建设部|交通运输部|市场监管总局)/.test(issuer);
  const local=a.codes.some(c=>(issuer+p.title).includes(REGION[c]));
  const national=central&&!areas.test(issuer+p.title)&&!/复函|批复|派出机构|能源监管办/.test(p.title+issuer);
  if(!a.refs.length&&a.codes.length&&!local){
    if(!national||a.localOnly)return null;
    // 只有省名、时间和泛词时，不拿全国政策填充本地清单。
    if(!/全国|国家层面/.test(a.q)&&!a.terms.length)return null;
  }
  return national?'国家政策':local&&central?'国家部门涉地方文件':'';
}
function policyRow(p,title,scope,quote,summary,score){
  return {score,item:{
    id:p.id,kind:'政策',title,date:p.date,href:'#policy/'+p.id,url:quote?.url||external(p.url,true),
    source:[scope,p.issuer||p.sourceName,quote?.where||'已审摘要',p.dateType||'公开日期'].filter(Boolean).join(' · '),
    text:quote?.text||summary,verified:!!quote
  }};
}
// 同一证书的划转、用途和施行日期可能分散在不同条款。每段单独列出处，不拼接为一段引语。
function selectClauses(parts,patterns){
  const ordered=parts.slice().sort((x,y)=>y.score-x.score);
  const selected=new Set();
  for(const re of patterns){
    const part=ordered.find(x=>re.test(x.text));
    if(part)selected.add(part);
  }
  return [...selected];
}
function policies(catalog,originals,a,warnings){
  const rows=[],accounting=[];
  const cut=valid(catalog?.asOf)&&catalog.asOf<a.until?catalog.asOf:a.until;
  for(const p of arr(catalog?.items)){
    if(!p||p.reviewStatus!=='reviewed'||!slug(p.id)||!valid(p.date)||p.date>a.until||!external(p.url,true))continue;
    if(a.refs.length&&!matchNumber(p,a.refs))continue;
    if(a.news&&!a.refs.length&&Date.parse(cut)-Date.parse(p.date)>=30*86400000)continue;
    const title=p.title+(p.number&&!p.title.includes(p.number)?'（'+p.number+'）':'');
    const scope=policyScope(p,a);
    if(scope===null)continue;
    const relatedGuide=a.detailed&&a.fuel&&/电力消费核算|用电核算/.test(title);
    if(!a.refs.length&&a.certificate&&a.fuel==='核电'&&!relatedGuide&&(!/核电/.test(title)||!/证书|绿证/.test(title)))continue;
    const greenTitle=a.green&&/绿色电力证书|绿证/.test(title);
    const head=hits(norm(title),a.terms)+Number(greenTitle);
    const highlights=arr(p.highlights).filter(s=>typeof s==='string');
    const summary=hits(norm(highlights.join(' ')),a.terms);
    const excerpts=a.detailed?[]:null;
    const quote=passage(p,originals?.documents?.[p.id],a,excerpts);
    const make=x=>policyRow(p,title,scope,x,'',x.score);
    if(relatedGuide){
      // 电源对应的电量认定须查核算文件本身，不能套用其他证书的交易规则。
      const matched=excerpts.filter(x=>x.text.includes(a.fuel)&&/认定|核算/.test(x.text));
      const rules=selectClauses(matched,[/省级行政区域|本省/,/省间.*(?:结算|扣除)/]);
      if(a.refs.length&&rules.length){
        const row=make(rules[0]);
        row.more=rules.slice(1).map(make);
        rows.push(row);
      }else accounting.push(...rules.map(make));
      if(!a.refs.length||rules.length)continue;
    }
    if(!a.refs.length&&/节能审查/.test(a.q)&&!title.includes('节能审查')&&!quote?.text.includes('节能审查'))continue;
    const body=quote?hits(norm(quote.text),a.terms):0;
    const greenRule=a.green&&/绿证/.test(quote?.text)&&/认定|核算|上限|扣除/.test(a.q)&&/认定|上限|扣除/.test(quote.text);
    if(a.green&&!a.refs.length&&!greenTitle&&!greenRule)continue;
    const strength=head*6+summary*2+body*3+(greenRule?15:0);
    if(a.codes.length&&!a.refs.length&&!a.green&&scope==='国家政策'&&a.terms.length>2&&!/全国|国家层面/.test(a.q)){
      // 不允许凭“技术”“领域”等单个泛词把国家文件当作省级查询的答案。
      if(!head||hits(norm([title,...highlights,quote?.text].join(' ')),a.terms)<2)continue;
    }
    if(!a.refs.length&&!greenRule&&a.terms.length&&(!strength||(!head&&body+summary<Math.min(3,a.terms.length+1))))continue;
    if(!quote&&(!highlights.length||(valid(p.reviewedOn)&&p.reviewedOn>a.until)))continue;
    const best=highlights.sort((x,y)=>hits(norm(y),a.terms)-hits(norm(x),a.terms))[0];
    // 定向追问先给直接回答的段落，再补足交易约束、用途与施行日期。
    const priority=[];
    if(/何时生效|何时施行|什么时候生效|实施日期|施行日期|何时实施/.test(a.context))priority.push(/自.{1,18}起(?:施行|实施|执行)/);
    if(/用途|有什么用|可以用来/.test(a.context))priority.push(/可用于/);
    if(/核销/.test(a.context))priority.push(/需.*核销|核销后/);
    if(/有效期/.test(a.context))priority.push(/有效期/);
    if(/核发机构|谁核发|由谁发/.test(a.context))priority.push(/为核发机构|为.{0,12}证书核发机构/);
    const clauses=quote&&excerpts&&/证书|绿证/.test(title)?selectClauses(excerpts,[
      ...priority,
      /暂不交易|不得交易|划转至|转让限制/,/可用于|分开统计|唯一凭证/,/自.{1,18}起(?:施行|实施|执行)/,
      ...(!a.accounting&&!a.transfer?[/有效期/,/需.*核销/]:[])
    ]):[];
    const row=policyRow(p,title,scope,clauses[0]||quote,quote?'':clip(best,a.terms),strength);
    row.more=clauses.slice(1).map(make);
    rows.push(row);
  }
  rows.sort(rank);
  if(a.refs.length){
    if(!rows.length)warnings.push('在指定日期和已审政策中未找到该文号，请核对发文机关、年份及序号。');
    if(rows.length&&a.refs.length>1){
      const missing=a.refs.filter(ref=>!rows.some(r=>matchNumber({number:r.item.title},[ref])));
      if(missing.length)warnings.push('未匹配到指定文件中的'+missing.map(x=>x.number+'号').join('、')+'，未以其他文件代替。');
    }
    if(a.refs.length===1&&rows.length>1){
      if(rows[0].score>rows[1].score*2)return rows.slice(0,1);
      warnings.push('同一序号对应多份文件，请核对发文机关和年份。');
    }
    // 多份指定文件先各取一段，再按轮次补充同一文件中的其他条款。
    if(!a.detailed)return rows;
    const result=rows.slice();
    for(let i=0;i<5;i++)for(const row of rows)if(row.more?.[i])result.push(row.more[i]);
    return result;
  }
  // 询问节能审查时，优先保留直接规定该事项的文件，给具体项目进度留出位置。
  const exactReview=a.q==='节能审查政策'&&rows.some(r=>r.item.verified&&r.item.title.includes('节能审查'));
  const matches=rows.filter(r=>(!exactReview||r.item.title.includes('节能审查'))&&
    (!a.terms.length||r.score>=rows[0].score*.5)).slice(0,a.news?5:3);
  if(!matches.length)return [];
  if(a.codes.length&&matches.some(r=>r.item.source.startsWith('国家政策')))
    warnings.push('国家政策用于核对制度依据，省区执行细则及考核口径需另行核实。');
  if(!a.detailed)return matches;
  const [first,...rest]=matches;
  return [first,...accounting.slice(0,1),...first.more.slice(0,1),...accounting.slice(1,2),
    ...first.more.slice(1),...rest].slice(0,6);
}
const locationWords=/广东|广西|云南|贵州|海南|省区|科技|集团|公司|项目|数据中心|智算中心|算力中心|信息园|生产装置|电解铝|氧化铝|新能源汽车|超充站|低碳|工业硅|化工|建设|工业园|光储充|广州|冶炼|充电|产业|水泥/g;
function names(p,q){
  // 截掉泛化词再比对名称，企业简称和完整项目名优先于行业。
  const words=[p.name,...arr(p.aliases)].flatMap(s=>norm(s).split(locationWords));
  return words.some(t=>t.length>=2&&q.includes(t))||words.some(t=>t.length>=3&&q.includes(t.slice(0,3)));
}
function projects(data,a){
  const rows=[],{q,codes,until}=a;
  const city=arr(data?.projects).map(p=>str(p?.city).replace(/市$/,'')).find(x=>x&&q.includes(x));
  const industry=topic.test(q)?'数据中心':/超充|充电设施|充换电/.test(q)?'充换电':q.match(/电解铝|氧化铝|工业硅|钢铁|水泥|新能源汽车|重卡|化工|铝业|铝产业/)?.[0];
  const named=arr(data?.projects).filter(p=>p&&names(p,q));
  const focus=named.length>0;
  if(!focus&&!a.project&&(!industry||a.policy))return {focus,rows};
  for(const p of focus?named:arr(data?.projects)){
    if(!p||!slug(p.id)||!REGION[p.region]||codes.length&&!codes.includes(p.region))continue;
    if(!focus&&industry&&!norm(p.industry+p.name).includes(industry.replace(/铝业|铝产业/,'铝')))continue;
    if(city&&!str(p.city).includes(city))continue;
    const timeline=[];
    for(const event of arr(p.events)){
      if(!event||!slug(event.id)||!valid(event.published)||event.published>until||!str(event.summary))continue;
      const s=arr(event.sources).find(x=>valid(x?.published)&&x.published<=until&&external(x.url));
      if(!s)continue;
      const distinctive=a.terms.filter(t=>!/^(装置|产业|投产|建设|达产|投运|停产|核实|用电|电量|预测|检修|复产|关停|停运|退役|退出|产线|进度|哪些|重大)$/.test(t));
      const related=hits(norm(p.name+p.industry+event.summary+event.status),distinctive);
      const previous=timeline.find(x=>x.item.date===event.published&&x.item.url===external(s.url));
      if(previous){
        previous.item.text=(previous.item.text+' '+event.summary).slice(0,260);
        previous.item.title+='、'+event.status;
        previous.score=Math.max(previous.score,related);
      }else timeline.push({score:related,item:{id:event.id,kind:'项目',title:p.name+' · '+event.status,
        date:event.published,text:event.summary.slice(0,260),source:REGION[p.region]+' · '+s.title,
        url:external(s.url),href:'#hotspot/projects/'+p.id,verified:false}});
    }
    if(!timeline.length)continue;
    timeline.sort((x,y)=>y.item.date.localeCompare(x.item.date));
    if(!focus){
      const requested=[/检修|停车|延期|复产|复工/,/退役|关停|退出|拆除|停产|停运|停止生产/,/投产|投运|试生产|启用|上架|达产/].filter(re=>re.test(q));
      if(requested.length&&!timeline.some(row=>requested.some(re=>re.test(row.item.title+row.item.text))))continue;
      // 地域和“项目”不能单独证明一个陌生企业就是台账中的项目。
      const subject=q.replace(/(?:20\d\d[年.-]?)?\d{1,2}[月.-]?(?:\d{1,2}[日号]?)?|截至|截止|广东省?|广西|云南省?|贵州省?|海南省?|南方|区域|五省区?|[a-z0-9/.-]/g,'')
        .replace(/重大|重点|工业|产业|新建|项目|装置|企业|用电量?|电力|需求|预测|有什么|有哪些|哪些|情况|动态|近期|最新|跟踪|进度|何时|什么时候|影响|如何|未来|今年|明年|计划|预计|已经|实际/g,'')
        .replace(/投产|投运|试生产|达产|爬坡|供电|上架|计入|测算|核对|核查|进展|时间|变化|延期|退役|关停|退出|拆除|停产|停运|检修|停车|复产|复工|调整|[有的对和与及或、，。？]/g,'');
      if(!industry&&!city&&subject.length>=2&&!timeline.some(r=>r.score))continue;
    }
    // 指名查询显示该项目历史，否则每个项目只取截至提问时已披露的最后进展。
    for(const row of focus?timeline:timeline.slice(0,1))rows.push({...row,region:p.region,score:focus?0:row.score});
  }
  rows.sort(rank);
  if(a.scope&&!focus){
    const regions=new Set(),first=[],more=[];
    for(const row of rows){
      (regions.has(row.region)?more:first).push(row);regions.add(row.region);
    }
    return {focus,rows:first.concat(more)};
  }
  return {focus,rows};
}
function headlines(brief,a){
  const rows=[];
  for(const x of arr(brief?.items)){
    const date=stamp(x.published||x.date),href=internal(x.route);
    if(!date||date>a.until||!href||!external(x.url)||!str(x.fact)||/政策|项目|复核|待核|线索/.test(x.kind))continue;
    if(a.codes.length&&!a.codes.some(k=>[x.title,x.fact,x.region].join(' ').includes(REGION[k])))continue;
    const score=hits(norm(x.title),a.terms)*4+hits(norm(x.fact),a.terms);
    if(a.terms.length&&!score)continue;
    rows.push({score,item:{id:x.id,kind:'动态',title:x.title,date,source:x.source,
      text:clip(x.fact,a.terms),href,url:external(x.url),verified:false}});
  }
  return rows.sort(rank).slice(0,5);
}

function library(corpus,a,warnings){
  const updated=stamp(str(corpus?.updatedAt).slice(0,10)),{q,codes,scope,terms}=a;
  if(!updated)return [];
  if(updated>a.until){
    warnings.push('所问日期早于当前资料索引，已排除无法恢复历史版本的指标和方法资料。');
    return [];
  }
  if(!terms.length&&!codes.length&&!scope&&!a.method)return [];
  const power=/全社会用电|用电量|用电增速|发电量|发用电|用电对比/.test(q);
  const period=q.match(/(20\d{2})(?:[年./-](?:(?:0?1[-至—~])?(\d{1,2})月?))?/);
  const ytd=/累计|前(?:十|\d+)个?月|1[-至—~]\d+月/.test(q);
  const regionTerms=codes.map(k=>REGION[k]);
  const rows=[];
  for(const x of arr(corpus?.chunks)){
    if(!x||!str(x.i)||!str(x.t)||!str(x.b)||!internal(x.r)||x.r==='#overview')continue;
    const module=str(x.m).slice(0,3);
    const annual=x.i.startsWith('annual:');
    const method=!annual&&['M21','M19','M22'].includes(module);
    const data=annual||['M06','M07','M08','M09','M16','M17','M18'].includes(module);
    const info=['M03','M04','M05','M11','M12','M13','M14','M15'].includes(module);
    if(!data&&!method&&!info||a.method&&!method&&module!=='M15')continue;
    const kind=method?'方法':data?'数据':'专题';
    const title=norm(x.t),tags=norm(x.k),body=norm(x.b);
    const isLocal=(regionTerms.length||scope)&&!a.method;
    const regionMatch=regionTerms.some(r=>x.t.includes(r));
    const rowInScope=Object.values(REGION).some(r=>x.t.includes(r));
    const province=x.i.startsWith('prov:');
    const compare=x.i.startsWith('econ:south5');
    const national=x.i.startsWith('econ:period:');
    const basic=power&&!a.method&&!/预测|潜力|影响|场景|情景|价格|弹性|替代|估算|需求侧/.test(q);
    if(basic){
      if(!annual&&!province&&!compare&&!national&&!/互联网|高技术|充换电/.test(q))continue;
      if(annual&&(!isLocal&&!x.i.startsWith('annual:CN:')||scope&&!rowInScope||period?.[2]||period&&x.i.slice(-4)!==period[1]))continue;
      if(province&&/全社会用电|用电量/.test(q)&&!/发电|发用电/.test(q))continue;
      if(annual&&/规上发电|发用电|发电量|工业用电|居民用电/.test(q))continue;
      if(isLocal&&/工业用电|居民用电/.test(q)&&!title.includes('工业用电')&&!title.includes('居民用电'))continue;
    }
    if(annual&&period&&x.i.slice(-4)!==period[1])continue;
    if(a.method&&/月度|春节|气象|滚动预测/.test(q)&&!(/月度|春节|气象|滚动预测|度日/.test(title+tags)))continue;
    if(a.method&&/^forecast:aidc:/.test(x.i)&&(!topic.test(q)||scope||codes.length))continue;
    if(a.method&&module==='M15'&&!/口径|文献|参数|论文|春节|错期|实证/.test(q))continue;
    if(a.method&&module==='M19'&&/项目|算力|数据中心/.test(q)&&!topic.test(title)&&!title.includes('项目'))continue;
    if(province&&!/^prov:\d\d$/.test(x.i))continue;
    if(province&&(!isLocal||scope&&!rowInScope||regionTerms.length&&!regionMatch))continue;
    if(compare&&(!isLocal||ytd!==x.i.endsWith(':ytd')))continue;
    if(national&&(isLocal||ytd!==x.i.includes('_')&&!x.i.endsWith('full')||!period&&!ytd&&!x.i.endsWith('full')))continue;
    if(isLocal&&!regionMatch&&!compare&&!(scope&&(rowInScope||/南方五省区|南方区域/.test(x.t))))continue;
    if(a.method&&regionTerms.length&&rowInScope&&!regionMatch)continue;
    if(/^forecast:(?:short|long):/.test(x.i)&&!regionMatch&&!q.includes('全国'))continue;
    if(power&&period&&data){
      if(province&&(+period[1]!==2025||period[2]))continue;
      if((compare||national)&&!title.includes(period[1]+'年'))continue;
      if(period[2]&&(compare||national)&&!new RegExp('(?:^|[^0-9])'+Number(period[2])+'月').test(title))continue;
      if(period[2]&&!compare&&!national&&!title.includes(period[1]+'年'+Number(period[2])+'月'))continue;
      if(national&&!period[2]&&+period[1]!==2026&&!x.i.endsWith('full'))continue;
    }
    const ht=hits(title,terms),hk=hits(tags,terms),hb=hits(body,terms);
    if(!ht&&!hk&&!hb)continue;
    if(terms.length>=5&&hits(title+' '+tags+' '+body,terms)<2)continue;
    if(!ht&&!hk&&hb<Math.min(terms.length,3)&&!province&&!national&&!compare)continue;
    if(!ht&&!hb&&hk<2)continue;
    if(a.method&&module==='M15'&&!ht)continue;
    let score=ht*6+hk*2+hb+(regionMatch?2:0)+(a.method&&module==='M21'?5:0);
    if(a.method&&/春节|气象|气温/.test(q)&&/春节|度日|气象/.test(title))score+=18;
    if(/用电预测|需求预测|用电量预测/.test(q)&&x.i==='method:forecast')score+=10;
    if(annual&&power&&period&&period[1]===x.i.slice(-4))score+=20;
    if(!period&&annual&&x.i.endsWith('2024'))continue;
    if(power){
      if(compare&&/(?:\d+月|当月|累计|最近|最新|同比)/.test(q))score+=35;
      if(province&&(!period||period[1]==='2025'))score+=25;
      if(national&&!scope&&!codes.length)score+=24;
    }
    if(!terms.length||score<Math.min(terms.length,4))continue;
    // 月表中另附气象中间字段。保留可读的公开说明与分部门数据。
    let text=x.b.replace(/气温耦合：\{[\s\S]*?\}(?=\s*分部门：|$)/g,'').trim();
    if(/^(?:【暂缓正式引用】|【核算】|研究稿|【情景】|【示范】)/.test(text))text=text.slice(0,260);
    else text=clip(text,terms);
    if(!text)continue;
    rows.push({score,item:{id:x.i,kind,title:x.t,date:updated,source:str(x.c)+' · 索引更新',
      text,href:x.r,url:'',verified:false}});
  }
  rows.sort(rank);
  const high=rows[0]?.score||0;
  return rows.filter(x=>x.score>=high*.58).slice(0,scope||codes.length>1?6:4);
}
// 仅引入相应省区、相应电源的公开历史电量，保留统计范围和年份。
function provincialGeneration(corpus,a){
  const date=stamp(str(corpus?.updatedAt).slice(0,10));
  if(!date||date>a.until)return null;
  for(const x of arr(corpus.chunks)){
    if(!/^prov:\d\d$/.test(x?.i)||!internal(x.r)||!str(x.t).includes(REGION[a.codes[0]]))continue;
    const sentences=str(x.b).split(/(?<=。)/);
    const metrics=sentences.find(s=>s.includes(a.fuel)&&/20\d\d年?分品种发电/.test(s));
    if(!metrics||metrics.length>260)continue;
    const context=sentences[0]+metrics;
    const text=sentences[0]!==metrics&&context.length<=260&&sentences[0].includes('规上发电量')?context:metrics;
    return {item:{id:x.i,title:x.t,kind:'数据',text,verified:false,href:x.r,url:'',date,
      source:str(x.c)+' · 历史发电量，非消费认定量 · 索引更新'}};
  }
  return null;
}
// 方法咨询从公开索引取方法原理及使用边界，避免把案例中的具体年份和数值当成用户指定的预测。
function guidesFor(corpus,ids,a,warnings){
  const date=stamp(str(corpus?.updatedAt).slice(0,10));
  if(!date||date>a.until)return [];
  const wanted=new Set(ids.map(id=>id==='projects'?'tracking:index':'method:'+id));
  const byId=new Map(arr(corpus.chunks).filter(x=>wanted.has(x?.i)).map(x=>[x.i,x]));
  const items=[];
  for(const id of wanted){
    const row=byId.get(id);
    if(!row||!internal(row.r)||!str(row.t)||!str(row.b)||/^【暂缓/.test(row.b))continue;
    const project=id==='tracking:index';
    if(row.r!==(project?'#hotspot/projects':'#methods/read/'+id.slice(7)))continue;
    const text=row.b.split(/应用举例[：:]/)[0].trim();
    if(!text||text.length>340)continue;
    items.push({kind:'方法',title:row.t,source:project?'站内项目台账说明':'站内研究方法库',date,
      text,href:row.r,verified:false});
    if(items.length===6)break;
  }
  if(items.length)return items;
  // 其他课题仍可检索目录中的理论方法，未命中时由服务仅讨论研究方法。
  return library(corpus,{...a,method:true},warnings).map(x=>x.item)
    .filter(x=>x.kind==='方法'&&x.href.startsWith('#methods/read/')&&!/^【暂缓/.test(x.text));
}
async function search(query,options={}){
  const {signal}=options;
  if(signal?.aborted)throw aborted();
  const q=norm(str(query).slice(0,1200));
  const context=norm(str(options.context).slice(0,1200))||q,until=dateFilter(context,options.asOf);
  const policyOnly=options.kind==='政策',projectOnly=options.kind==='项目';
  const warnings=[],items=[];
  if(until===null)return {items,asOf:'',warnings:['截止日期无效，请使用准确的年月日。']};
  if(!q)return {items,asOf:until,warnings};
  const a=describe(q,until||'9999-12-31',context),dates=[];
  if(policyOnly&&q!==context){
    const scope=describe(context,a.until);
    a.localOnly=scope.localOnly;
    if(scope.news&&/近期政策|最近政策|最新政策|本周政策|本月政策/.test(context)){
      a.news=true;a.detailed=false;
    }
    if(!a.codes.length)a.codes=scope.codes;
    a.refs=scope.refs;
  }
  const get=async(key,label)=>{
    try{
      const resource=await read(key,signal);
      const date=stamp(resource.asOf||str(resource.updatedAt).slice(0,10));
      if(date)dates.push(date);
      return resource;
    }catch(error){
      if(signal?.aborted||error.name==='AbortError')throw aborted();
      warnings.push(label+'暂不可用。');
    }
  };
  if(options.kind==='方法'){
    const source=await get('corpus','站内研究方法库');
    if(signal?.aborted)throw aborted();
    const items=guidesFor(source,options.guides||[],a,warnings).slice(0,options.limit??6);
    return {items,asOf:dates[0]||'',warnings,label:'研究方法与应用'};
  }
  const groups=[];
  if(!policyOnly&&!a.refs.length){
    const source=await get('projects','重大用电项目台账');
    const found=projects(source,a);
    if(found.rows.length)groups.push(found.rows);
    if(found.focus&&!found.rows.length)warnings.push('截至所选日期，没有符合条件的项目披露。');
    a.named=found.focus;
  }
  if(!projectOnly&&(a.policy||policyOnly)){
    const [catalog,originals]=await Promise.all([get('policies','政策目录'),get('originals','政策原文')]);
    const rows=policies(catalog,originals,a,warnings);
    if(rows.length)groups.unshift(rows);
    if(!policyOnly&&!a.refs.length&&rows.length&&a.detailed&&a.fuel&&a.codes.length===1){
      const history=provincialGeneration(await get('corpus','分省发电资料'),a);
      if(history)rows.splice(4,0,history);
    }
  }
  if(!policyOnly&&!projectOnly&&!a.refs.length&&!a.named){
    if(a.news&&!a.project&&(!a.policy||/政策[和与及、].*(?:动态|新闻|要闻)|(?:动态|新闻|要闻)[和与及、].*政策/.test(q))){
      const rows=headlines(await get('brief','近期动态'),a);
      if(rows.length)groups.push(rows);
    }
    if(a.method||!a.project&&!a.policy&&!a.news&&!groups.length){
      const rows=library(await get('corpus','站内资料索引'),a,warnings);
      if(rows.length)groups.push(rows);
    }
  }
  if(signal?.aborted)throw aborted();
  const limit=Number.isInteger(options.limit)?Math.max(0,Math.min(12,options.limit)):6;
  const used=new Set(),titles=new Set();
  // 混合问题先取各来源最相关的一条，再继续展示其余证据。
  for(let i=0;items.length<limit&&groups.some(rows=>rows[i]);i++){
    for(const rows of groups){
      const x=rows[i]?.item;
      if(!x||!str(x.text)||!str(x.title)||!str(x.id)||!internal(x.href)||items.length>=limit)continue;
      const part=x.verified&&x.kind==='政策'?'\n'+x.text:'';
      const title=norm(x.title)+part,key=(x.url||x.id)+part;
      if(used.has(key)||titles.has(title))continue;
      used.add(key);titles.add(title);items.push(x);
    }
  }
  if(!projectOnly&&a.detailed&&a.fuel==='核电'&&a.certificate&&!a.refs.length&&items.length&&limit>=5){
    const raw=items.filter(x=>x.verified&&x.kind==='政策').map(x=>x.text).join(' ');
    if(a.transfer&&!/划转至/.test(raw))warnings.push('未检索到直接说明证书划转对象的原文，账户归属仍待核对。');
    if(a.accounting&&!/核电电力消费量|省间常规电能量/.test(raw))warnings.push('未检索到核电消费认定条款，不能据证书数量推算可认定电量。');
  }
  const last=dates.sort().at(-1)||'';
  const asOf=until&&(!last||until<last)?until:last;
  if(until&&last&&until>last)warnings.push('所选日期晚于公开资料更新日，仅展示截至 '+last+' 的已披露内容。');
  return {items,asOf,warnings};
}
const api=Object.freeze({search});
if(typeof module==='object'&&module.exports)module.exports=api;
g.LabAssistantEvidence=api;
})(globalThis);
