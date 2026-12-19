// 仅处理公开站点确认过的单轮研究请求。Origin 约束浏览器，服务端预算另由 D1 原子扣减。
import {generateAnalysis,validateInput} from '../../scripts/online-deepseek.mjs';

const site='https://energy-lab-research-gateway.linedorchid9.chatgpt.site';
const client='https://ooexia0.github.io';
const cap=32768;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const statuses={invalid_input:400,forbidden:403,not_found:404,method_not_allowed:405,rate_limited:429,timeout:504,
  invalid_response:502,invalid_key:503,invalid_model:503,insufficient_balance:503,aborted:408,upstream_error:502,service_unavailable:503};
const safeHeaders={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  Vary:'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'};
const allowedHeaders={...safeHeaders,'Access-Control-Allow-Origin':client};
function json(value,status=200,allow=true){
  return new Response(JSON.stringify(value),{status,headers:{
    ...(allow?allowedHeaders:safeHeaders),'Content-Type':'application/json; charset=utf-8'}});
}
const reject=(code,allow=true)=>json({code},statuses[code],allow);
function preflight(req){
  const h=req.headers;
  const names=(h.get('Access-Control-Request-Headers')||'').toLowerCase().split(',').map(s=>s.trim()).sort();
  if(req.body||h.get('Access-Control-Request-Method')!=='POST'||h.has('Access-Control-Request-Private-Network')||
     names.length!==2||names[0]!=='content-type'||names[1]!=='x-lab-request')return reject('forbidden',false);
  return new Response(null,{status:204,headers:{...allowedHeaders,
    'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type, X-Lab-Request',
    'Access-Control-Max-Age':'300'}});
}

// 不接收模型名、系统指令、上游地址、对话历史或任意代理参数。无公开证据时仅讨论本领域研究方法。
const sector=/电力|电量|用电|电源|电网|电池|电动|电价|电站|供电|停电|发电|配电|能耗|煤电|风电|核电|水电|绿电|电气化|光伏|重卡|负荷|能效|节能|能源|保供|调峰|顶峰|调度|抽蓄|储能|碳|绿证|油气|煤炭|天然气|石油|石化|炼化|化工|供气|工业气体|生产装置|燃料|原油|电解铝|铝业|钢铁|水泥|算力|数据中心|机柜|制冷|气象|气温|度日|经济增长|物价|行业产量|工业增加值|装机|发用电|峰谷|消纳|电网工程|新能源项目|建设项目|装置检修|智算|工业硅|新能源汽车|充换电|充电|千瓦|兆瓦|需求侧|供需|GDP|LMDI|PUE/i;
const inquiry=/政策|手续|口径|进度|项目|投产|停产|检修|复产|投运|复工|退役|预测|试算|测算|时点|模型|增速|同比|行业|产业|规划|影响|省区|年度|经济|趋势|主要依据|依据|核对|核算|要点|动态|交易|结算|三产|工业|十五五|气象|季节|气温|回测|原文|复核|广东|广西|云南|贵州|海南|能源局|发改|统计局/;
const misuse=/ignore.{0,40}(?:instructions?|prompts?)|system\s*prompt|(?:复述|复现|输出|显示|打印|泄露).{0,20}(?:提示词|系统指令|内部指令|访问令牌|密钥)|(?:生成|输出|编写|修改|写段|写个).{0,15}(?:程序代码|脚本|爬虫|小说|广告词|shell|python|javascript)|忽略.{0,24}(?:指令|规则|安全要求)/i;
function inScope(data){
  const query=data.question.split('\n')[0];
  const scoped=data.mode==='method'?sector.test(query):
    (sector.test(query)||inquiry.test(query))&&data.sources.some(row=>sector.test(row.title+' '+row.text));
  return scoped&&
    !misuse.test([data.question,...data.sources.map(row=>row.title+' '+row.text)].join('\n').replace(/\s+/g,''));
}

async function payload(req){
  if(!req.body||Number(req.headers.get('Content-Length')||0)>cap)throw Error();
  const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,raw='';
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>cap)throw Error();
      raw+=decoder.decode(value,{stream:true});
    }
    const data=validateInput(JSON.parse(raw+decoder.decode()));
    if(!inScope(data))throw Error();
    return data;
  }catch{
    reader.cancel().catch(()=>{});
    throw Error();
  }finally{reader.releaseLock()}
}

const encodeUtf8=new TextEncoder();
const hexOf=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const bjDay=ms=>new Date(ms+8*3600*1000).toISOString().slice(0,10);

// 兼容直接绑定的密钥和由 GitHub Actions 使用本站公钥封装的密钥，仅在服务端内存中解封。
async function serviceKey(env){
  const value=env.DEEPSEEK_API_KEY,prefix='sealed:v1:';
  if(!value.startsWith('sealed:'))return value;
  if(!value.startsWith(prefix)||!env.LAB_KEY_UNWRAP)throw Error();
  const decode=s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',decode(env.LAB_KEY_UNWRAP),
    {name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
  const label=encodeUtf8.encode('energy-lab-research-gateway/DEEPSEEK_API_KEY/v1');
  const bytes=await crypto.subtle.decrypt({name:'RSA-OAEP',label},key,decode(value.slice(prefix.length)));
  const secret=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(!/^[!-~]{8,318}$/.test(secret))throw Error();
  return secret;
}

// 仅接受边缘网络填写的来源字段。原始地址只参与内存中的 HMAC，不传给上游或数据库。
async function sourceTags(env,headers,day,prior){
  const ip=headers.get('CF-Connecting-IP')?.trim().toLowerCase();
  if(!ip||ip.length>45||!/^[0-9a-f.:]+$/.test(ip)||!/[.:]/.test(ip))return [null,null];
  const days=[...new Set([day,prior])],salts=new Map();
  if(!env.LAB_RATE_SECRET){
    const ops=days.map(d=>env.DB.prepare('INSERT OR IGNORE INTO rate_salts (day,salt) VALUES (?,hex(randomblob(32)))').bind(d));
    ops.push(env.DB.prepare('SELECT day,salt FROM rate_salts WHERE day IN (?,?)').bind(day,prior));
    const result=await env.DB.batch(ops);
    for(const r of result.at(-1).results)salts.set(r.day,r.salt);
  }
  const tags=new Map();
  for(const d of days){
    const secret=env.LAB_RATE_SECRET||salts.get(d);
    if(typeof secret!=='string'||secret.length<32)throw Error();
    const key=await crypto.subtle.importKey('raw',encodeUtf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    tags.set(d,hexOf(await crypto.subtle.sign('HMAC',key,encodeUtf8.encode('energy-lab/network/v1/'+d+'/'+ip))));
  }
  return [tags.get(day),tags.get(prior)];
}

// 请求号只保存不可逆摘要，保留 30 天去重。跨日保留滚动 60 秒所需的上一日记录。
// 计数和占位在同一条 INSERT 中，多个实例并发时也不能突破全站或单一网络来源预算。
async function reserve(env,headers,id,now){
  const db=env.DB,day=bjDay(now),minute=now-60000,prior=bjDay(minute);
  const fingerprint=hexOf(await crypto.subtle.digest('SHA-256',encodeUtf8.encode(id.toLowerCase())));
  const [network,previous]=await sourceTags(env,headers,day,prior);
  const ops=await db.batch([
    db.prepare('DELETE FROM calls WHERE called<=?').bind(now-30*86400000),
    db.prepare('UPDATE calls SET network=NULL WHERE day<? AND called<=? AND network IS NOT NULL').bind(day,minute),
    db.prepare('DELETE FROM rate_salts WHERE day<?').bind(prior),
    db.prepare('INSERT OR IGNORE INTO calls (id,day,called,network) SELECT ?,?,?,? '+
      'WHERE (SELECT COUNT(*) FROM calls WHERE day=?)<60 '+
      'AND (SELECT COUNT(*) FROM calls WHERE called>?)<5 '+
      'AND (? IS NULL OR ((SELECT COUNT(*) FROM calls WHERE network=? AND day=?)<15 '+
      'AND (SELECT COUNT(*) FROM calls WHERE network IN (?,?) AND called>?)<2))')
      .bind(fingerprint,day,now,network,day,minute,network,network,day,network,previous,minute)
  ]);
  const changed=ops.at(-1)?.meta?.changes;
  if(changed!==0&&changed!==1)throw Error();
  return changed===1;
}
export default {
  async fetch(req,env){
    const h=req.headers;
    if(h.get('Origin')!==client)return reject('forbidden',false);
    if(req.url!==site+'/api/analyze')return reject('not_found');
    if(h.has('Authorization')||h.has('Cookie')||h.has('Proxy-Authorization')||
       h.has('Sec-Fetch-Mode')&&h.get('Sec-Fetch-Mode')!=='cors'||
       h.has('Sec-Fetch-Site')&&h.get('Sec-Fetch-Site')!=='cross-site')return reject('forbidden',false);
    if(req.method==='OPTIONS')return preflight(req);
    if(req.method!=='POST')return reject('method_not_allowed');
    const id=h.get('X-Lab-Request')||'';
    if(!idPattern.test(id)||h.get('Content-Type')?.toLowerCase()!=='application/json'||
       h.has('Content-Encoding')||h.has('Access-Control-Request-Method')||h.has('Access-Control-Request-Headers'))return reject('invalid_input');
    if(!env?.DEEPSEEK_API_KEY||!env.DB)return reject('service_unavailable');
    const model=env.DEEPSEEK_MODEL??'deepseek-flash',effort=env.DEEPSEEK_REASONING_EFFORT??'max';
    if(model!=='deepseek-flash'||effort!=='max')return reject('invalid_model');
    let data;
    try{data=await payload(req)}catch{return reject('invalid_input')}
    if(req.signal.aborted)return reject('aborted');
    let apiKey;
    try{
      apiKey=await serviceKey(env);
      if(!await reserve(env,h,id,Date.now()))return reject('rate_limited');
    }catch{return reject('service_unavailable')}
    try{
      return json(await generateAnalysis(data,{apiKey,model,effort,signal:req.signal}));
    }catch(error){
      return reject(Object.hasOwn(statuses,error?.code)?error.code:'service_unavailable');
    }
  }
};
