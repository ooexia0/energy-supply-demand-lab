/* 公开政策应用案例。只用仓库资料，不读取用户会话、研究记忆或本地数据文件。 */
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {generateAnalysis,validateInput} from './online-deepseek.mjs';
const C=createRequire(import.meta.url)('../assistant-core.js');
const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const files=new Set(['./data/chunks/policies.json','./data/policy-text/index.json','./assets/public-data/rag-corpus.json',
  './assets/public-data/overview-brief.json','./data/tracking/projects.json']);
export const publicQuestion='广东如果想要完成明年的碳减排目标，其在核电零碳电力证书方面可以做什么吗？';

export async function prepare(question=publicQuestion,combined=false){
  const context={URL,fetch:async(path,opts)=>{
    assert(files.has(path)&&!opts.body);
    return {ok:true,json:async()=>JSON.parse(await read(path))};
  }};
  runInNewContext(await read('assistant-evidence.js'),context,{filename:'assistant-evidence.js'});
  // 与浏览器共用真实检索路径，不再把独立政策问题的命中结果拼入组合测试。
  const query=combined?'2027年广东全社会用电量预测是多少？结合核电零碳电力证书的划转规则，说明为什么不能直接用这一预测值计算广东的减排量。':
    C.queryFor(question,'2027年南方五省区分省用电量预测及同比');
  const forecast=createRequire(import.meta.url)('../assistant-forecast.js');
  const result=await C.lookup(query,{search:context.LabAssistantEvidence.search,
    forecast:(q,opts)=>forecast.run(q,{...opts,fetch:async url=>{
      assert(/^\.\/data\/forecast\/(?:(?:monthly|national|industry|climate|sector|project|cities)-study\.json|monthly-updates\.csv)$/.test(url));
      return {ok:true,json:async()=>JSON.parse(await read(url)),text:async()=>read(url)};
    }})});
  assert.equal(result.kind,'政策');
  for(const no of ['1770','622']){
    assert(result.items.some(x=>x.verified&&x.title.includes(no)),'未匹配所需政策原文');
  }
  if(combined){
    assert(result.model?.rows?.length,'站内公开预测模型没有返回结果');
    assert(result.items.some(s=>s.verified&&s.text.includes('随核电电量划转')));
    assert(result.items.some(s=>s.verified&&s.text.includes('按月取小')));
    const memory={id:'public-sample',updatedAt:'2026-12-19',kind:'研究口径',text:'请将用电需求预测值与可认定的非化石能源消费量分开说明。'};
    const request=validateInput(C.requestFor({query,result,refs:[memory]},{memories:[memory]}));
    assert(request.question.includes(memory.text));
    assert(request.sources.some(x=>x.text.includes('10,859.12')||x.text.includes('10859.12')));
    assert(request.sources.some(x=>x.title.includes('1770')&&x.text.includes('原文节选')));
    return request;
  }
  const request=validateInput(C.requestFor({query,result}));
  assert.equal(request.question,question);
  assert(request.sources.some(x=>x.text.includes('暂不')&&x.title.includes('1770')));
  assert(request.sources.some(x=>x.title.includes('622')&&x.text.includes('核电')));
  return request;
}
export async function smoke(){
  const combined=process.argv.includes('--combined');
  const request=await prepare(publicQuestion,combined);
  console.log('已核对原文和资料来源',request.sources.map(s=>s.id+' '+s.title));
  if(!process.argv.includes('--live'))return;
  // 集成验收仅接受固定的公开案例。远端无密钥时立即失败，不回退到检索结果。
  const apiKey=process.env.DEEPSEEK_API_KEY;
  if(!apiKey){console.error('当前运行环境未配置 DeepSeek 凭据');process.exitCode=1;return}
  try{
    let thinkingConfirmed=false;
    const fetcher=async(url,options)=>{
      const requestBody=JSON.parse(options.body);
      assert.equal(requestBody.model,'deepseek-flash');
      assert.equal(requestBody.thinking?.type,'enabled');
      assert.equal(requestBody.reasoning_effort,'max');
      const res=await fetch(url,options);
      console.log('HTTP',res.status);
      if(res.status===200){
        const envelope=await res.clone().json();
        const item=envelope?.choices?.[0], text=item?.message?.content;
        const n=envelope?.usage?.completion_tokens_details?.reasoning_tokens;
        thinkingConfirmed=(Number.isSafeInteger(n)&&n>0)||Boolean(item?.message?.reasoning_content?.trim());
        console.log('THINKING_CHECK',JSON.stringify({model:requestBody.model,effort:requestBody.reasoning_effort,thinkingConfirmed,
          reasoningTokens:Number.isSafeInteger(n)?n:undefined}));
        console.log('JSON response',JSON.stringify({stop:item?.finish_reason==='stop',length:typeof text==='string'?text.length:0,
          usageReported:Number.isSafeInteger(envelope?.usage?.total_tokens),modelNameRecognized:/^deepseek-[a-z0-9._-]{1,64}$/i.test(envelope?.model||'')}));
      }
      return res;
    };
    const {analysis,model,usage}=await generateAnalysis(request,{apiKey,fetcher});
    assert(thinkingConfirmed,'未确认模型实际开启思考');
    C.validateAnalysis(analysis,request);
    const refs=new Set(analysis.findings.flatMap(x=>x.refs));
    const cited=request.sources.filter(x=>refs.has(x.id));
    assert(cited.some(s=>s.title.includes('1770')));
    if(combined){
      assert(refs.has('S1'),'模型测算未被引用');
      assert(/10,?859\.12/.test(JSON.stringify(analysis)),'未核对用电预测数值');
    }
    assert(/核电/.test(JSON.stringify(analysis)));
    // 只报告公开案例的校验结果，不输出请求、原始响应、密钥或推理过程。
    const report={model,usage,citations:cited.map(x=>x.id),summary:analysis.summary,findings:analysis.findings,next:analysis.next};
    console.log('ONLINE_RESEARCH_PASS '+JSON.stringify(report));
  }catch(e){
    const safe=String(e?.code||'validation_failed');
    const at=Array.from(String(e?.stack||'').matchAll(/online-deepseek\.mjs:(\d+):\d+/g),x=>Number(x[1])).slice(0,6);
    console.error('ONLINE_RESEARCH_FAIL '+(/^[a-z_]{3,40}$/.test(safe)?safe:'validation_failed'),at);
    process.exitCode=1;
  }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===fileURLToPath(pathToFileURL(process.argv[1])))await smoke();
