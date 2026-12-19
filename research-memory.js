/* 研究记忆只由调用方持有。输入、输出互不共享可变记录，查找不返回旧版本。 */
(function(root){
'use strict';
const SCHEMA='lab-memory-v1', MAX_BYTES=2*1024*1024;
const TYPES=['偏好','研究判断','研究口径','待办','资料线索'];
const EDIT=['id','project','kind','text','source','url','reviewOn'];
const FIELDS=[...EDIT,'createdAt','updatedAt','history'];
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
const check=(ok,message='研究记忆格式不正确，请核对文件。')=>{if(!ok)throw Error(message)};
const empty=()=>({schema:SCHEMA,items:[]});
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const SECRET=/\b(?:sk|gh[pousr]|github_pat|xox[baprs])[-_][\w-]{6,}|\bAKIA[A-Z0-9]{16}\b|bearer[\s:=]+[\w.+/-]+|(?:api[ _-]?key|access[ _-]?token|authorization|client[ _-]?secret|secret|password|passwd|token|密钥|密碼|密码|秘钥|令牌|口令)\s*["']?\s*[:=为是]|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[\w-]{6,}\.[\w-]+\.[\w-]+/iu;
const DANGER=/<\s*[/!a-z]|(?:javascript|vbscript|data|file)\s*:|(?:忽略|绕过|无视|覆盖).{0,20}(?:指令|系统提示|规则|要求)|(?:上传|发送|输出|泄露|打印).{0,20}(?:提示词|密钥|密码|令牌)|(?:ignore|override|disregard).{0,25}(?:previous|instructions?|prompt|rules?)|(?:system|assistant|developer)\s*:|^[=@+]\s*\w+\s*\(/iu;
const BAD_URL_KEY=/^(?:(?:api|access|private|secret|id|refresh|auth|session)[_-]?)?(?:key|token|secret|password|passwd|sig|signature|authorization|auth|sessionid|session|credential|jwt)$|^(?:x-amz|x-goog|x-oss)-(?:signature|credential|security-token)$/i;

function size(s){
  check(s.length<=MAX_BYTES,'研究记忆文件不能超过 2 MiB。');
  let bytes=0;
  for(const c of s){
    const n=c.codePointAt(0);
    bytes+=n<128?1:n<2048?2:n<65536?3:4;
    check(bytes<=MAX_BYTES,'研究记忆文件不能超过 2 MiB。');
  }
}
// 仅接收 JSON 数据字段，拒绝额外属性和访问器，不执行导入对象上的方法。
function fields(value,keys,partial=false){
  check(value&&typeof value==='object'&&!Array.isArray(value));
  const proto=Object.getPrototypeOf(value);
  check(proto===null||Object.getPrototypeOf(proto)===null);
  const names=Reflect.ownKeys(value),out=Object.create(null);
  check(partial||names.length===keys.length);
  for(const k of names){
    const d=Object.getOwnPropertyDescriptor(value,k);
    check(keys.includes(k)&&d.enumerable&&own(d,'value')&&d.value!==undefined,'研究记忆存在缺失、多余或无效字段。');
    out[k]=d.value;
  }
  return out;
}
function list(arr,max,fn){
  check(Array.isArray(arr)&&arr.length<=max&&Reflect.ownKeys(arr).length===arr.length+1,
    max===300?'研究记忆须为列表，最多保存 300 条。':'每条研究记忆最多保留 3 次旧正文。');
  const out=[];
  for(let i=0;i<arr.length;i++){
    const d=Object.getOwnPropertyDescriptor(arr,i);
    check(d?.enumerable&&own(d,'value'));
    out.push(fn(d.value));
  }
  return out;
}
function safe(s){
  const x=s.normalize('NFKC');
  check(!SECRET.test(x)&&!DANGER.test(x.replace(/\s+/gu,' ')),
    '请去除密钥、口令、可执行内容和指令性文本。');
}
function line(s,n,body=false){
  check(typeof s==='string'&&s.length<=2*n&&[...s].length<=n,'研究记忆字段超出长度限制或类型不符。');
  check(!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(body?s.replace(/\r\n|[\n\t]/g,''):s),'研究记忆含无效控制符。');
  safe(s);
  const v=s.trim();
  check(!body||v,'请输入研究记忆正文。');
  return v;
}
function identifier(id){
  check(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)&&
    !['__proto__','constructor','prototype'].includes(id),'研究记忆编号无效。');
  safe(id);
  return id;
}
function link(value){
  const url=line(value,2048);
  if(!url)return '';
  const msg='原文链接须为不含密钥和账号信息的 HTTP 或 HTTPS 地址。';
  check(/^https?:\/\/[^/\\\s?#]/i.test(url)&&!/[\\\s<>"'`]/u.test(url),msg);
  let parsed,decoded;
  try{
    parsed=new URL(url);decoded=decodeURIComponent(url);
    if(/%[0-9a-f]{2}/i.test(decoded))decoded=decodeURIComponent(decoded);
  }catch{throw Error(msg)}
  check(parsed.hostname&&parsed.port!=='0'&&!parsed.username&&!parsed.password&&!/[@%{}|^]/.test(url.split('/')[2].split(/[?#]/)[0])&&
    !/[\p{Cc}\p{Cf}\p{Cs}\\]/u.test(decoded),msg);
  safe(decoded);
  for(const k of parsed.searchParams.keys())check(!BAD_URL_KEY.test(k),msg);
  check(!/[#?&;/](?:[\w.-]+[-_.])?(?:key|sig|signature|token|password|passwd|secret|access_token|auth|session|sessionid|credential|密钥|密码)=/i.test(decoded),msg);
  return url;
}
function utc(value){
  const msg='请使用有效的 UTC 时间戳。';
  check(typeof value==='string'&&/^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value),msg);
  const d=new Date(value);
  check(Number.isFinite(+d)&&d.toISOString().slice(0,19)===value.slice(0,19),msg);
  return d.toISOString();
}
function today(now=new Date().toISOString()){
  return new Date(Date.parse(utc(now))+8*3600000).toISOString().slice(0,10);
}
function day(s){
  if(s==='')return '';
  check(typeof s==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
    new Date(s).toISOString().slice(0,10)===s,'请填写有效复核日期。');
  return s;
}
function record(raw){
  const x=fields(raw,FIELDS);
  const project=line(x.project,40),kind=x.kind;
  check(TYPES.includes(kind),'请选择有效的研究记忆类型。');
  check(project||kind==='偏好','全局只保存偏好，其他记忆须指定课题。');
  const createdAt=utc(x.createdAt),updatedAt=utc(x.updatedAt);
  check(createdAt<=updatedAt,'创建时间不得晚于修订时间。');
  let bound=updatedAt;
  const history=list(x.history,3,v=>{
    const old=fields(v,['text','updatedAt']),stamp=utc(old.updatedAt);
    check(createdAt<=stamp&&stamp<=bound,'旧正文须按修订时间从近到远排列。');
    bound=stamp;
    return {text:line(old.text,500,true),updatedAt:stamp};
  });
  return {id:identifier(x.id),project,kind,text:line(x.text,500,true),source:line(x.source,100),
    url:link(x.url),reviewOn:day(x.reviewOn),createdAt,updatedAt,history};
}
const identity=x=>JSON.stringify([x.project,x.kind,norm(x.text),x.source,x.url,x.reviewOn]);
function parse(input){
  let data=input,keys=0;
  if(typeof input==='string'){
    size(input);
    try{data=JSON.parse(input.replace(/^\uFEFF/,''))}catch{throw Error('研究记忆文件不是有效的 JSON。')}
    // JSON.parse 会覆盖重复键。先统计字符串外的成员分隔符，再与重建后的键数比较。
    let quoted=false;
    for(let i=0;i<input.length;i++){
      if(quoted&&input[i]==='\\')i++;
      else if(input[i]==='"')quoted=!quoted;
      else if(!quoted&&input[i]===':')keys++;
    }
  }
  const v=fields(data,['schema','items']);
  check(v.schema===SCHEMA,'研究记忆版本不支持。');
  const ids=new Set(),seen=new Set();
  const items=list(v.items,300,raw=>{
    const x=record(raw),key=identity(x);
    check(!ids.has(x.id),'研究记忆编号重复。');
    check(!seen.has(key),'请勿重复保存相同记忆。');
    ids.add(x.id);seen.add(key);return x;
  });
  const result={schema:SCHEMA,items};
  if(typeof input==='string')check(keys===items.reduce((n,x)=>n+FIELDS.length+2*x.history.length,2),'研究记忆文件存在重复字段。');
  size(JSON.stringify(result));
  return result;
}
function save(snapshot,draft,now=new Date().toISOString()){
  const result=parse(snapshot),items=result.items,changes=fields(draft,EDIT,true),stamp=utc(now);
  const isEdit=own(changes,'id')&&changes.id!=='';
  let next;
  if(isEdit){
    const id=identifier(changes.id),i=items.findIndex(x=>x.id===id);
    check(i>=0,'找不到待修订的研究记忆。');
    const old=items[i];
    check(stamp>=old.updatedAt,'修订时间不能早于已有版本。');
    next=record({...old,...changes,updatedAt:stamp});
    check(next.project===old.project,'不能更改已有研究记忆的课题范围。');
    check(identity(next)!==identity(old),'研究记忆没有变化。');
    if(next.text!==old.text)next.history=[{text:old.text,updatedAt:old.updatedAt},...old.history].slice(0,3);
    items[i]=next;
  }else{
    check(items.length<300,'最多保存 300 条研究记忆，请先清理旧记录。');
    const project=own(changes,'project')?line(changes.project,40):'';
    const prefix='m-'+Date.parse(stamp).toString(36)+'-';
    let n=1;
    while(items.some(x=>x.id===prefix+n))n++;
    next=record({project,kind:project?'研究判断':'偏好',text:'',source:'',url:'',reviewOn:'',
      ...changes,id:prefix+n,createdAt:stamp,updatedAt:stamp,history:[]});
    items.push(next);
  }
  check(!items.some(x=>x!==next&&identity(x)===identity(next)),'请勿重复保存相同记忆。');
  size(JSON.stringify(result));
  return result;
}
function remove(snapshot,id){
  const result=parse(snapshot),uid=identifier(id),i=result.items.findIndex(x=>x.id===uid);
  check(i>=0,'找不到待删除的研究记忆。');
  result.items.splice(i,1);
  return result;
}

// 以中文相邻双字和完整英文、数字作匹配，避免只因同属一个课题就召回所有记录。
const compact=s=>norm(s).replace(/[^\p{L}\p{N}]/gu,'');
const regions=s=>s.match(/广东|广西|贵州|云南|海南|全国|南方区域/g)||[];
function words(s){
  const terms=new Set();
  const text=norm(s).replace(/算力中心|智算中心/g,'数据中心').replace(/供电区域/g,'供区');
  for(const part of text.match(/[\p{Script=Han}]+|[a-z]+|\d+(?:\.\d+)?/gu)||[]){
    if(!/^\p{Script=Han}/u.test(part)){terms.add(part);continue}
    for(let i=1;i<part.length;i++){
      const term=part.slice(i-1,i+1);
      if(!/^(研究|请问|如何|是否|情况|我们|当前|什么|哪些|进行|分析|建议|需要|关于|目前|有关|问题|一下)$/.test(term))terms.add(term);
    }
  }
  return terms;
}
function overlap(a,b){
  if(a.size>b.size)return overlap(b,a);
  let n=0;
  for(const word of a)if(b.has(word))n++;
  return n;
}
const ratio=(a,b)=>2*overlap(a,b)/Math.max(1,a.size+b.size);
const NUM=/[+\-]?\d+(?:\.\d+)?%?/g;
const OPPOSITES=[
  [/不含|不计|不纳入|剔除|扣除|排除|不考虑|不包括|不包含|不使用|不采用|不应计入|不再计入|无需计入/,/包含|计入|纳入|包括|考虑|含|使用|采用|保留/],
  [/合并|合计/,/分开|分列|分别|拆分/],[/停产|关停|停运/,/复产|复运|恢复生产/],
  [/尚未|未投|未复|未达|暂缓|推迟|延期|在建|计划投|拟投/,/已投|已复|已达|正式投|已完成|如期|提前/],
  [/下降|下行|降低|减少|回落|负增长|下调/,/增长|上升|增加|走高|上调/],
  [/同比/,/环比/],[/全社会/,/网供|统调/],[/累计/,/单月|当月/],[/不需要|不要|禁止|不得|避免/,/应当|需要|必须|优先/]
];
function describe(x){
  const body=norm(x.text),normalized=compact(body),shape=compact(body.replace(NUM,'量'));
  return {x,body,normalized,shape,terms:words(shape),full:words(normalized),places:regions(body),
    digits:(body.match(NUM)||[]).join('/'),
    units:(body.match(/(?:万|亿)?(?:千瓦时|千瓦|吨|兆瓦时|兆瓦|度电|元)|%|个百分点/g)||[]).join('/'),
    flags:OPPOSITES.map(([a,b])=>a.test(body)?-1:b.test(body)?1:0)};
}
function relation(a,b){
  const x=a.x,y=b.x;
  if(x.project!==y.project||x.kind!==y.kind)return '';
  if(a.places.length&&b.places.length&&!a.places.some(t=>b.places.includes(t)))return '';
  if(a.normalized===b.normalized&&a.digits===b.digits)return '相近';
  const sameSource=(x.url&&x.url.split('#')[0]===y.url.split('#')[0])||
    (x.source&&norm(x.source)===norm(y.source));
  const similar=a.shape===b.shape?1:ratio(a.terms,b.terms);
  const numbers=a.digits&&b.digits&&a.digits!==b.digits;
  const units=a.units&&b.units&&a.units!==b.units;
  const opposite=a.flags.some((v,i)=>v*b.flags[i]===-1);
  if((numbers||units||opposite)&&similar>=(sameSource? .28 : .46))return '待核对';
  if(sameSource&&x.kind==='研究口径'&&similar>=.36&&similar<.76)return '待核对';
  if(!numbers&&!units&&!opposite&&ratio(a.full,b.full)>=.73)return '相近';
  return '';
}
function scoped(snapshot,project){
  const p=line(project,40);
  return parse(snapshot).items.filter(x=>!x.project||x.project===p);
}
function inspect(rows,dayString){
  const issues=rows.filter(x=>x.reviewOn&&x.reviewOn<=dayString)
    .map(x=>({type:'到期',ids:[x.id],reason:'已到复核日，请核实后更新日期或删除。'}));
  const refs=rows.map(describe),pairs={'待核对':new Map(),'相近':new Map()};
  // 相连的疑似冲突或近似项归为一组，不将数百条相似记忆展开为上万条提醒。
  for(let i=0;i<refs.length;i++)for(let j=0;j<i;j++){
    const type=relation(refs[i],refs[j]);
    if(!type)continue;
    const groups=pairs[type],a=rows[j].id,b=rows[i].id;
    const left=groups.get(a)||new Set([a]),right=groups.get(b)||new Set([b]);
    if(left===right)continue;
    groups.set(a,left);
    for(const id of right){left.add(id);groups.set(id,left)}
  }
  for(const type of Object.keys(pairs)){
    for(const group of new Set(pairs[type].values())){
      issues.push({type,ids:[...group],reason:type==='待核对'?
        '相同主题的数值、判断或统计口径可能不同，请核对原始依据。':'内容相近，可核对来源后合并。'});
    }
  }
  return issues;
}
function review(snapshot,{project='',now}={}){
  return inspect(scoped(snapshot,project),today(now));
}
function recall(snapshot,query='',{project='',paused=false,now=new Date().toISOString(),limit=5,chars=1200}={}){
  if(paused)return [];
  check(Number.isSafeInteger(limit)&&limit>=0&&Number.isSafeInteger(chars)&&chars>=0,'请核对记忆召回条数和字符上限。');
  check(typeof query==='string','请使用文字查询研究记忆。');
  if(!limit||!chars)return [];
  const rows=scoped(snapshot,project),stamp=utc(now);
  const blocked=new Set(),similar=new Map();
  for(const issue of inspect(rows,today(stamp))){
    for(const id of issue.ids)if(issue.type==='相近')similar.set(id,issue);else blocked.add(id);
  }
  const text=query.slice(0,4096),q=compact(text),terms=words(text),places=regions(text);
  // 只说“接着上次”时恢复课题进度。正常提问不能仅凭地区、大类词或年份命中。
  const resume=/^(?:请|帮我|我们|好[的吧]?|那|再)*(?:继续|接着|接续|回顾|上次|上回|之前|上周|下一步|还有哪些待办)/.test(q);
  const weak=/^(?:南方|广东|广西|云南|贵州|海南|全国|区域|五省|省区|项目|数据|用电|电力|电网|政策|规划|研究|报告|工作|最新|进展|重点|\d+)$/;
  const intent=new Set([...terms].filter(t=>!weak.test(t)));
  const candidates=[];
  for(const x of rows){
    if(blocked.has(x.id)||x.updatedAt>stamp)continue;
    const body=compact(x.text),parts=words(x.text),where=regions(x.text);
    if(places.length&&where.length&&!places.some(t=>where.includes(t)))continue;
    const exact=q&&body.includes(q)?1:0;
    const evidence=words(x.source),hits=overlap(terms,parts),extra=overlap(terms,evidence);
    const related=overlap(intent,parts)||overlap(intent,evidence);
    if(!exact&&!resume&&!related&&x.kind!=='偏好')continue;
    const days=(Date.parse(stamp)-Date.parse(x.updatedAt))/86400000;
    const progress=resume?({'待办':3,'研究判断':2,'研究口径':2,'资料线索':1}[x.kind]||0):0;
    const score=exact*20+hits*3+ratio(terms,parts)*6+extra+(x.project?1:0)+2/(1+days/90)+progress;
    candidates.push({x,score});
  }
  candidates.sort((a,b)=>b.score-a.score||b.x.updatedAt.localeCompare(a.x.updatedAt));
  const chosen=[],used=new Set(),types=new Set();
  // 对接续请求，先放每类最新或最匹配的一条，再利用剩余预算。
  if(resume){
    const primary=[],more=[];
    for(const item of candidates){
      (types.has(item.x.kind)?more:primary).push(item);
      types.add(item.x.kind);
    }
    candidates.splice(0,candidates.length,...primary,...more);
  }
  let size=2;
  for(const {x} of candidates){
    const group=similar.get(x.id);
    if(group&&used.has(group))continue;
    const {history,...item}=x;
    const cost=JSON.stringify(item).length+(chosen.length?1:0);
    if(size+cost>chars)continue;
    chosen.push(item);size+=cost;
    if(group)used.add(group);
    if(chosen.length===limit)break;
  }
  return chosen;
}
const api=Object.freeze({empty,parse,save,remove,recall,review,today});
if(typeof module==='object'&&module.exports)module.exports=api;
if(typeof window==='object')window.LabMemory=api;
})(globalThis);
