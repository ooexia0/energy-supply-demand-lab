// 四项理论推演的独立复算、边界与页面事件。浏览器替身仅模拟输入、操作和导出。
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const lab=require('../rt-experiments.js');
const calc=(id,data)=>lab.compute(id,data).values;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, [a,b].join(' ≠ '));

test('回弹按当年同等条件下的未改造用电量计算，剔除外生需求变化',()=>{
  const r=calc('t08',{base:1200,gain:25,growth:25,elasticity:0.5});
  near(r.baseline,1500);
  near(r.technical,1200);
  near(r.actual,1500/Math.sqrt(1.25));
  near(r.engineering,300);
  near(r.saving+r.returned,r.engineering);
  near(r.rate,100*(r.actual-1200)/300);
  assert.ok(r.saving>0&&r.change>0);
  assert.equal(calc('t08',{gain:0}).rate,null);
  assert.equal(calc('t08',{elasticity:0}).rate,0);
  assert.equal(calc('t08',{elasticity:1}).rate,100);
  assert.equal(calc('t08',{elasticity:1}).saving,0);
  const high=calc('t08',{gain:100,elasticity:2,growth:100,base:10000});
  near(high.actual,40000);
  near(high.rate,300);
  near(high.saving,-20000);
});

test('午间同增 50 万千瓦时，三种来源的晚峰、全天用电和消纳上限分别核对',()=>{
  const cases=[{evening:50,night:0},{evening:0,night:50},{evening:0,night:0,extra:50}];
  const scenarios=cases.map(v=>calc('t11',v));
  assert.deepEqual(scenarios.map(v=>v.after),[[72,83,75],[47,83,100],[72,83,100]]);
  assert.deepEqual(scenarios.map(v=>v.maximum),[83,100,100]);
  scenarios.forEach((s,i)=>{
    assert.equal(s.increment,50);
    assert.equal(s.absorbed,30);
    assert.equal(2*s.after.reduce((sum,x,j)=>sum+x-s.before[j],0),cases[i].extra||0);
  });
  const noResponse=calc('t11',{evening:0,night:0,spread:1,cost:0.3});
  assert.equal(noResponse.incentive,0.7);
  assert.equal(noResponse.benefit,0);
  assert.deepEqual(noResponse.before,noResponse.after);
  const reboundPeak=calc('t11',{evening:24,night:70,extra:18,spread:-0.5,cost:1,room:0});
  assert.equal(reboundPeak.highest,'午间');
  assert.equal(reboundPeak.largestDelta,14);
  assert.equal(reboundPeak.absorbed,0);
  assert.equal(reboundPeak.benefit,-36);
});

test('投资收支分别核实净收入和容量补偿，避免重复计量并校验剩余小时',()=>{
  const v=calc('t14',{});
  near(v.market,3200*0.06+60*1.5+18);
  near(v.gapBefore,120);
  near(v.gap,40);
  near(v.extraHours,27);
  assert.equal(calc('t14',{capacity:120}).balance,0);
  const surplus=calc('t14',{scarceHours:160,capacity:0});
  assert.equal(surplus.gapBefore,0);
  assert.equal(surplus.extraHours,0);
  const noMargin=calc('t14',{margin:0,scarceMargin:0,ancillary:0,capacity:0});
  assert.equal(noMargin.extraHours,null);
  assert.equal(noMargin.balance,-420);
  const impossible=calc('t14',{hours:8000,scarceHours:760,margin:-0.1,scarceMargin:0.01});
  assert.equal(impossible.spare,0);
  assert.ok(impossible.extraHours>impossible.spare&&impossible.total<0);
});

test('Tapio 八类弹性按增速正负和区间联合判定，0.8、1.2 两个端点均计入耦合',()=>{
  const points=[[5,-1,'强脱钩'],[5,3,'弱脱钩'],[5,4,'扩张性耦合'],[5,6,'扩张性耦合'],[5,7,'扩张性负脱钩'],
    [-5,1,'强负脱钩'],[-5,-3,'弱负脱钩'],[-5,-4,'衰退性耦合'],[-5,-6,'衰退性耦合'],[-5,-7,'衰退性脱钩']];
  for(const [gdp,demand,label] of points) {
    const {carbon,use}=calc('t33',{gdp,demand,factor:0});
    assert.equal(use.label,label);
    assert.deepEqual(use,carbon);
    near(use.ratio,demand/gdp);
  }
  const r=calc('t33',{gdp:5,demand:7,factor:-9});
  near(r.emissions,-2.63);
  near(r.intensity,100*(1.07*0.91/1.05-1));
  near(r.limit,100*(1/1.07-1));
  assert.equal(r.use.label,'扩张性负脱钩');
  assert.equal(r.carbon.label,'强脱钩');
  for(const gdp of [-0.4,0,0.4])assert.equal(calc('t33',{gdp}).use.ratio,null);
  assert.equal(calc('t33',{gdp:0.5,demand:0}).use.label,'持平');
  assert.equal(calc('t33',{demand:25,factor:-20}).carbon.label,'持平');
});

test('空白、非数字、越界和不符合步长的输入禁止生成结论',()=>{
  for(const x of [NaN,Infinity,-1,1.01,'',' ','0xFF','1e309',null,{},'<svg onload=alert()>']) {
    assert.throws(()=>lab.compute('t08',{gain:x}),RangeError);
  }
  assert.throws(()=>lab.compute('t11',{spread:-0.51}),RangeError);
  assert.throws(()=>lab.compute('t14',{hours:8761}),RangeError);
  assert.throws(()=>lab.compute('t33',{gdp:-16}),RangeError);
  assert.throws(()=>lab.compute('__proto__'),RangeError);
});

// 事件替身按实际模板生成字段，不依赖浏览器或文件系统。
function mount(id){
  let root;
  const actions=[],host={
    set innerHTML(value) {
      const inputs=[...value.matchAll(/<input type="(range|number)"[^>]*?value="([^"]*)" data-rtx-key="([^"]+)"/g)]
        .map(([,type,v,key])=>({type,value:v,dataset:{rtxKey:key},setAttribute(k,s){this[k]=s;}}));
      const buttons=[...value.matchAll(/<button type="button" data-rtx-do="([^"]+)"/g)].map(([,k])=>
        ({dataset:{rtxDo:k},setAttribute(key,s){this[key]=s;},closest(){return this;}}));
      root={value,inputs,buttons,events:{},out:{},rows:{},
        querySelectorAll(q){return q.startsWith('input')?inputs:buttons;},
        querySelector(q){return q.includes('result')?this.out:this.rows;},
        addEventListener(k,fn){this.events[k]=fn;},removeEventListener(k){delete this.events[k];},
        input(k,v,type='number'){
          const target=this.inputs.find(e=>e.dataset.rtxKey===k&&e.type===type);
          target.value=String(v);
          this.events.input({target});
        },
        click(k){this.events.click({target:this.buttons.find(e=>e.dataset.rtxDo===k)});}
      };
    },
    querySelector(){return root;}
  };
  const clean=lab.render(host,id,{csv:rows=>rows,openPlan:p=>actions.push(p),download:(name,rows,mime)=>actions.push({name,rows,mime})});
  return {root,actions,clean};
}

test('四项推演支持场景切换、输入联动、恢复、导出和传入研究方案，校验失败时不沿用旧值',()=>{
  for(const id of lab.ids){
    const {root,actions,clean}=mount(id);
    assert.equal(root.inputs.length,2*Object.keys(lab.defaults(id)).length);
    assert.ok(root.value.includes('参考')&&root.value.includes('https://'));
    for(const b of root.buttons.filter(b=>/^\d+$/.test(b.dataset.rtxDo))){
      root.click(b.dataset.rtxDo);
      assert.equal(b['aria-pressed'],'true');
      assert.doesNotMatch(root.out.innerHTML+root.rows.innerHTML,/Infinity|undefined|NaN/);
      assert.ok(root.out.innerHTML.includes(id==='t33'?'rtx-scatter':'rtx-track'));
    }
    root.click('reset');
    const first=root.out.innerHTML, key=root.inputs[0].dataset.rtxKey;
    root.input(key,'');
    assert.match(root.out.innerHTML,/修正/);
    assert.equal(root.rows.innerHTML,'');
    root.click('csv');root.click('plan');
    assert.deepEqual(actions,[]);
    const value={t08:1500,t11:-0.2,t14:800,t33:-7}[id];
    root.input(key,value,'range');
    assert.equal(root.inputs[1].value,String(value));
    assert.ok(root.out.innerHTML!==first);
    root.click('csv');root.click('plan');
    const [file,p]=actions;
    assert.ok(file.name.endsWith('.csv')&&file.mime.startsWith('text/csv'));
    assert.equal(file.rows.find(r=>r[0]==='参数')[2],value);
    assert.ok(file.rows.some(r=>r[0]==='参考文献'&&r[2].startsWith('https://')));
    assert.equal(p.theory,id);
    assert.match(p.notes,/教学/);
    assert.ok(p.notes.includes(String(value)));
    const again=mount(id);
    assert.equal(again.root.inputs[1].value,String(value));
    again.root.click('reset');
    assert.equal(again.root.out.innerHTML,first);
    again.clean();clean();
    assert.deepEqual(root.events,{});
  }
});
