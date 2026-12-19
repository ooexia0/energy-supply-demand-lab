/* 仅使用固定选题及仓库公开数据。生成待核稿供编辑核对，不读取用户输入或记忆，不发布至网页。 */
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import C from '../assistant-core.js';
import F from '../assistant-forecast.js';
import {publicQuestion,prepare} from './check_online_research.mjs';
import {generateAnalysis,validateInput} from './online-deepseek.mjs';

const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const context={URL,fetch:async path=>{
  assert(/^\.\/(?:data\/(?:chunks\/policies\.json|policy-text\/index\.json|tracking\/projects\.json|forecast\/(?:(?:monthly|national|industry|climate|sector|project|cities)-study\.json|monthly-updates\.csv))|assets\/public-data\/(?:rag-corpus|overview-brief)\.json)$/.test(path));
  return {ok:true,json:async()=>JSON.parse(await read(path)),text:async()=>read(path)};
}};
await runInNewContext(await read('assistant-evidence.js'),context);
const search=q=>context.LabAssistantEvidence.search(q,{limit:6});
const cases=[
  ['nuclear', publicQuestion],
  ['south','2027年南方五省区用电量预测及分省同比。哪些省份的增量和增速最值得关注？说明数据口径。'],
  ['compute','广东数据中心项目投产进度如何？做用电量预测时，怎样避免将规划规模当作已投产负荷？'],
  ['maintenance','海南凯美特检修和复产情况如何？修正月度用电量预测前还需要核实哪些信息？']
];
for(const [id,question] of cases){
  try{
    const model=id==='south'?await F.run('2027年南方五省区用电量预测及分省同比',{fetch:context.fetch}):null;
    if(model)assert.equal(model.rows.length,6);
    const hits=model?null:await search(({maintenance:'海南凯美特什么时候复产',compute:'广东数据中心项目投产进度'})[id]||question);
    const result=C.organize(question,model,hits);
    const data=validateInput(C.requestFor({query:question,result}));
    if(id==='nuclear')assert.deepEqual(data,await prepare());
    console.log('PUBLIC_BASIS '+JSON.stringify({id,question,items:result.items,model:result.model}));
    if(!process.argv.includes('--live'))continue;
    const {analysis,model:name,usage}=await generateAnalysis(data,{apiKey:process.env.DEEPSEEK_API_KEY});
    C.validateAnalysis(analysis,data);
    console.log('PUBLIC_DRAFT '+JSON.stringify({id,model:name,usage,analysis}));
  }catch(err){
    const code=String(err?.code);
    console.error('PUBLIC_REVIEW_NEEDED',id,/^[a-z_]{3,35}$/i.test(code)?code:'validation_failed');
    process.exitCode=1;
  }
}
