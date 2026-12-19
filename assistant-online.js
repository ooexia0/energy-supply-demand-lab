/* 专用在线分析的单轮请求。仅提交确认过的问题和依据，不保留凭据或会话。 */
(function(g){
'use strict';
const origin='https://ooexia0.github.io',base='/energy-supply-demand-lab/';
const service='https://energy-lab-research-gateway.linedorchid9.chatgpt.site';
const fail=code=>Object.assign(new Error('在线分析未完成'),{code});
const blocked=()=>!!g.document.querySelector('#aig-restore-pill[data-local]');
function available(){
  // 仅允许部署完成后明确启用的固定地址，页面配置不得重定向到其他服务。
  return g.document.querySelector('meta[name="lab-online-service"]')?.content===service&&
    g.location?.origin===origin&&g.location.pathname.startsWith(base)&&g.top===g.self&&
    g.isSecureContext===true&&typeof g.crypto?.randomUUID==='function'&&typeof g.fetch==='function'&&!blocked();
}
function requestBody(data){
  const check=(s,limit)=>typeof s==='string'&&s.trim()&&Array.from(s).length<=limit&&!g.LabAssistantCore.unsafe(s);
  if(data?.private||data?.origin||!check(data?.question,800)||!Array.isArray(data.sources)||
    (data.mode==='method'?data.sources.length!==0:data.sources.length<1||data.sources.length>6))throw fail('invalid_input');
  const ids=new Set();
  const sources=data.sources.map(row=>{
    if(!row||typeof row.id!=='string'||!/^S[1-6]$/.test(row.id)||ids.has(row.id)||
      !check(row.title,160)||!check(row.text,360))throw fail('invalid_input');
    ids.add(row.id);
    return {id:row.id,title:row.title,text:row.text};
  });
  return data.mode==='method'?{mode:'method',question:data.question,sources}:{question:data.question,sources};
}
const errors=new Set(['invalid_input','invalid_key','invalid_model','rate_limited','quota_exhausted',
  'insufficient_balance','timeout','upstream_error','invalid_response','service_unavailable']);
async function analyze(data,{signal}={}){
  if(!available())throw fail('service_unavailable');
  if(signal?.aborted)throw fail('aborted');
  const payload=requestBody(data),controller=new AbortController();
  const abort=()=>controller.abort();
  let timeout=false;
  const timer=g.setTimeout(()=>{timeout=true;abort()},165000);
  g.addEventListener('pagehide',abort);
  g.addEventListener('lab:local-only',abort);
  signal?.addEventListener('abort',abort,{once:true});
  try{
    let reply;
    try{
      reply=await g.fetch(service+'/api/analyze',{
        method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json','X-Lab-Request':g.crypto.randomUUID()},
        signal:controller.signal,body:JSON.stringify(payload)
      });
    }catch{throw fail('disconnected')}
    const json=/^application\/json(?:;|$)/i.test(reply.headers.get('Content-Type')||'');
    if(Number(reply.headers.get('Content-Length'))>65536)throw fail('invalid_response');
    const body=json?await reply.json().catch(()=>null):null;
    if(controller.signal.aborted||!available())throw fail('aborted');
    if(!reply.ok){
      if(errors.has(body?.code))throw fail(body.code);
      throw fail(reply.status===429?'rate_limited':reply.status===413?'invalid_input':'service_unavailable');
    }
    if(!body?.analysis||body.model!=='deepseek-flash'||body.reasoning_effort!=='max')
      throw fail('invalid_response');
    let analysis;
    try{analysis=g.LabAssistantCore.validateAnalysis(body.analysis,payload)}catch{throw fail('invalid_response')}
    const usage={};
    for(const key of ['prompt_tokens','completion_tokens','total_tokens']){
      const count=body.usage?.[key];
      if(Number.isSafeInteger(count)&&count>=0)usage[key]=count;
    }
    return {analysis,model:body.model,reasoning_effort:body.reasoning_effort,usage};
  }catch(error){
    if(controller.signal.aborted)throw fail(timeout?'timeout':'aborted');
    throw error;
  }finally{
    g.clearTimeout(timer);
    g.removeEventListener('pagehide',abort);
    g.removeEventListener('lab:local-only',abort);
    signal?.removeEventListener('abort',abort);
  }
}
g.LabOnlineAssistant=Object.freeze({available,analyze});
})(globalThis);
