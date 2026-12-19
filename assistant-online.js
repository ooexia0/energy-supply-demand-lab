/* 公开站点与本人专用研究服务的单轮通讯。不在地址、存储或页面中保存密钥。 */
(function(g){
'use strict';
const origin='https://ooexia0.github.io',base='/energy-supply-demand-lab/';
const service='https://energy-lab-research-gateway.linedorchid9.chatgpt.site';
const version='lab-question-v1';
const fail=code=>Object.assign(new Error('在线分析未完成'),{code});
function available(){
  // 只有完成专用服务部署并启用本站配置后才展示联网入口。地址固定，配置不能重定向。
  return g.document.querySelector('meta[name="lab-online-service"]')?.content===service&&
    g.location?.origin===origin&&g.location.pathname.startsWith(base)&&g.top===g.self&&
    g.isSecureContext===true&&typeof g.crypto?.randomUUID==='function'&&typeof g.open==='function';
}
function analyze(data,{signal,onStatus}={}){
  if(!available())return Promise.reject(fail('service_unavailable'));
  if(signal?.aborted)return Promise.reject(fail('aborted'));
  if(!data||typeof data.question!=='string'||!Array.isArray(data.sources)||!data.sources.length||
      data.sources.length>6||g.document.querySelector('#aig-restore-pill[data-local]'))return Promise.reject(fail('invalid_input'));
  // 同步打开，保留浏览器的用户手势。地址不携带问题、记忆、用户标识或授权信息。
  const id=g.crypto.randomUUID();
  const payload={question:data.question,sources:data.sources.map(({id,title,text})=>({id,title,text}))};
  const child=g.open(service+'/','_blank','popup,width=520,height=620,resizable=yes,scrollbars=yes');
  if(!child)return Promise.reject(fail('popup_blocked'));
  return new Promise((resolve,reject)=>{
    let sent=false,ended=false;
    const post=(type,extra)=>child.postMessage({version,id,type,...extra},service);
    function end(error,answer){
      if(ended)return;
      ended=true;
      g.clearInterval(ping);g.clearTimeout(limit);
      g.removeEventListener('message',receive);
      g.removeEventListener('pagehide',abort);
      g.removeEventListener('lab:local-only',abort);
      signal?.removeEventListener('abort',abort);
      try{
        if(error&&sent)post('cancel');
        if(!error||sent||error.code==='aborted')child.close();
      }catch{}
      if(error)reject(error);else resolve(answer);
    }
    function abort(){end(fail('aborted'))}
    function receive(e){
      if(ended||e.origin!==service||e.source!==child||e.data?.version!==version||e.data.id!==id)return;
      if(signal?.aborted||g.document.querySelector('#aig-restore-pill[data-local]'))return abort();
      const msg=e.data;
      if(msg.type==='error'){
        const code=/^(?:invalid_input|invalid_key|invalid_model|rate_limited|insufficient_balance|timeout|aborted|upstream_error|invalid_response|sign_in|service_unavailable)$/.test(msg.code)?msg.code:'service_unavailable';
        end(fail(code));return;
      }
      if(msg.type==='ready'&&!sent){
        sent=true;g.clearTimeout(limit);
        limit=g.setTimeout(()=>end(fail('timeout')),95000);
        try{post('analyze',{payload});onStatus?.('submitted')}catch{end(fail('disconnected'))}
      }else if(msg.type==='result'&&sent){
        if(!msg.output?.analysis||!/^deepseek-[A-Za-z0-9._-]+$/.test(msg.output.model))return end(fail('invalid_response'));
        end(null,msg.output);
      }
    }
    const ping=g.setInterval(()=>{
      if(child.closed)return end(fail(sent?'disconnected':'sign_in'));
      if(!sent)try{post('hello')}catch{}
    },500);
    let limit=g.setTimeout(()=>end(fail('sign_in')),180000);
    signal?.addEventListener('abort',abort,{once:true});
    g.addEventListener('message',receive);
    g.addEventListener('pagehide',abort,{once:true});
    g.addEventListener('lab:local-only',abort,{once:true});
  });
}
g.LabOnlineAssistant=Object.freeze({available,analyze});
})(globalThis);
