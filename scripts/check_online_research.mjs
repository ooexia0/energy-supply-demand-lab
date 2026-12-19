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
export const publicQuestion='广东面向明年的碳减排目标，在核电零碳电力证书方面可以采取哪些措施？';

export async function prepare(question=publicQuestion){
  const context={URL,fetch:async(path,opts)=>{
    assert(files.has(path)&&!opts.body);
    return {ok:true,json:async()=>JSON.parse(await read(path))};
  }};
  runInNewContext(await read('assistant-evidence.js'),context,{filename:'assistant-evidence.js'});
  const query=C.queryFor(question,'2027年南方五省区分省用电量预测及同比');
  const hits=await context.LabAssistantEvidence.search(query,{limit:6});
  const result=C.organize(query,null,hits);
  assert.equal(result.kind,'政策');
  for(const no of ['1770','622']){
    assert(result.items.some(x=>x.verified&&x.title.includes(no)),'未匹配所需政策原文');
  }
  const request=validateInput(C.requestFor({query,result}));
  assert.equal(request.question,question);
  assert(request.sources.some(x=>x.text.includes('暂不')&&x.title.includes('1770')));
  assert(request.sources.some(x=>x.title.includes('622')&&x.text.includes('核电')));
  return request;
}
export async function smoke(){
  const request=await prepare();
  console.log('已核对原文和资料来源',request.sources.map(s=>s.id+' '+s.title));
  if(!process.argv.includes('--live'))return;
  // 集成验收仅接受固定的公开案例。远端无密钥时立即失败，不回退到检索结果。
  const apiKey=process.env.DEEPSEEK_API_KEY;
  if(!apiKey){console.error('当前运行环境未配置 DeepSeek 凭据');process.exitCode=1;return}
  try{
    const {analysis,model,usage}=await generateAnalysis(request,{apiKey});
    C.validateAnalysis(analysis,request);
    const refs=new Set(analysis.findings.flatMap(x=>x.refs));
    const cited=request.sources.filter(x=>refs.has(x.id));
    assert(cited.some(s=>s.title.includes('1770')));
    assert(/核电/.test(JSON.stringify(analysis)));
    // 只报告公开案例的校验结果，不输出请求、原始响应、密钥或推理过程。
    const report={model,usage,citations:cited.map(x=>x.id),summary:analysis.summary,findings:analysis.findings,next:analysis.next};
    console.log('ONLINE_RESEARCH_PASS '+JSON.stringify(report));
  }catch(e){
    const safe=String(e?.code||'validation_failed');
    console.error('ONLINE_RESEARCH_FAIL '+(/^[a-z_]{3,40}$/.test(safe)?safe:'validation_failed'));
    process.exitCode=1;
  }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===fileURLToPath(pathToFileURL(process.argv[1])))await smoke();
