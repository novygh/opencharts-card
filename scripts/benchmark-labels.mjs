// Compare the actual pre-optimization implementation with current code.
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const baseline='07b8d5b38af15e0b4b2a7a6095726d01df79b843',folder='.compiled/label-baseline';
const git=(...args)=>execFileSync('git',args);
assert.equal(git('rev-parse',baseline).toString().trim(),baseline);
assert.deepEqual(git('show',baseline+':package-lock.json'),readFileSync('package-lock.json'));
mkdirSync(folder,{recursive:true});execFileSync('tar',['-xf','-','-C',folder],{input:git('archive',baseline,'src','package.json')});
const req=createRequire(import.meta.url);
for(const [name,root] of [['baseline',folder+'/src'],['current','src']]){
 for(const [kind,path] of [['adapter','adapters/echarts.ts'],['format','core/format.ts']]){
  await build({entryPoints:[root+'/'+path],bundle:true,platform:'node',format:'cjs',outfile:'.compiled/label-'+name+'-'+kind+'.cjs'});
 }
}
const versions=['baseline','current'].map(n=>({adapter:req('../.compiled/label-'+n+'-adapter.cjs'),format:req('../.compiled/label-'+n+'-format.cjs')}));
const start=Date.UTC(2026,0,1),count=3000;
const model={legacyLabelRules:true,start,end:start+(count-1)*60000,locale:'pl-PL',timeZone:'Europe/Warsaw',axes:[{id:'y'}],series:Array.from({length:4},(_,j)=>({id:'s'+j,name:'Series '+j,kind:'column',axis:'y',stack:'g',dataLabels:'total',points:Array.from({length:count},(_,i)=>[start+i*60000,(i%31)-10+j])}))};
const workload={
 'stack-total-labels':({adapter})=>{const o=adapter.toECharts(model);return model.series.flatMap((s,i)=>s.points.map(p=>o.series[i].label.formatter({value:p})));},
 'native-bar-total-annotations':({adapter})=>{const stress={...model,series:Array.from({length:8},(_,j)=>({...model.series[j%4],id:'bar'+j,dataLabels:false,points:Array.from({length:2000},(_,i)=>[start+i*60000,(i%31)-10+j])})),presentation:{bar:{total:{enabled:true}}}};const o=adapter.toECharts(stress);return o.series.flatMap(s=>(s.markPoint?.data??[]).map(d=>[s.id,d.coord,d.label.formatter()]));},
 'numeric-labels':({format})=>Array.from({length:12000},(_,i)=>format.formatValue((i%73)/3,i%2?'pl-PL':'en-US',i%3)),
 'date-labels':({format})=>Array.from({length:1000},(_,i)=>{const t=Date.UTC(2026,2,28)+i*180000;return format.timeLabel(t,{locale:'pl-PL',timeZone:'Europe/Warsaw',hours12:false},true)+' '+format.formatDatePattern(t,'dd.MM.yyyy HH:mm:ss K',{locale:'pl-PL',timeZone:'Europe/Warsaw'});})
};
const results=[];
for(const [name,run] of Object.entries(workload)){
 const times=[[],[]];let outputCount=0;
 for(let cycle=0;cycle<4;cycle++){
  const outputs=[];for(const i of cycle%2?[1,0]:[0,1]){global.gc?.();const t=performance.now();outputs[i]=run(versions[i]);if(cycle)times[i].push(performance.now()-t);}
  assert.deepEqual(outputs[0],outputs[1],name+' output equality');outputCount=outputs[1].length;
 }
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)],before=median(times[0]),after=median(times[1]);
 results.push({name,outputCount,baselineMedianMs:before,currentMedianMs:after,ratio:before/after,baselineSamples:times[0],currentSamples:times[1],outputEquality:true});
}
mkdirSync('.compiled/compatibility',{recursive:true});writeFileSync('.compiled/compatibility/label-benchmark.json',JSON.stringify({baseline,method:'Actual baseline and current source, locked dependencies, three alternating measured runs after warmup, exact output equality, isolated callback workload, not HA rendering performance',results},null,2)+'\n');
console.log('LABEL_BENCHMARK '+JSON.stringify(results));
