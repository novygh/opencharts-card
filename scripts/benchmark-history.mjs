// Compare the actual pre-audit and current MIT-derived GraphEntry implementations.
// Both use the same locked dependencies, synthetic REST samples and machine.
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const baseline='d9b7bbddda202de4fa580d29df577d1422649b9f',folder='.compiled/history-baseline';
const git=(...args)=>execFileSync('git',args);
assert.equal(git('rev-parse',baseline).toString().trim(),baseline);
assert.deepEqual(git('show',baseline+':package-lock.json'),readFileSync('package-lock.json'));
mkdirSync(folder,{recursive:true});
execFileSync('tar',['-xf','-','-C',folder],{input:git('archive',baseline,'src','package.json')});
const req=createRequire(import.meta.url);
for(const [name,entry] of [['baseline',folder+'/src/legacy/graphEntry.ts'],['current','src/legacy/graphEntry.ts']]){
 await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',outfile:'.compiled/history-'+name+'.cjs'});
}
const versions=['baseline','current'].map(n=>req('../.compiled/history-'+n+'.cjs').default);
const start=new Date('2026-01-01T00:00:00Z'),end=new Date(start.getTime()+2000*60000),id='sensor.benchmark';
const rows=Array.from({length:24000},(_,i)=>{const stamp=new Date(start.getTime()+i*5000).toISOString();return {state:String(i%71),last_updated:stamp,last_changed:stamp,attributes:{}};});
const sample=rows[rows.length-1],results=[];
for(const [name,group_by,transform] of [['grouped',{duration:'1min',func:'avg',fill:'null'},undefined],['transformed',{duration:'1min',func:'raw',fill:'null'},'return Number(x)*2+1;'],['combined',{duration:'1min',func:'avg',fill:'null'},'return Number(x)*2+1;']]){
 const cfg={entity:id,index:0,type:'line',group_by,transform,show:{},ignore_history:false,fill_raw:'null'};
 const entries=versions.map(GraphEntry=>{const e=new GraphEntry(0,end.getTime()-start.getTime(),false,structuredClone(cfg),undefined);e.hass={states:{[id]:sample},callApi:async()=>[rows],callWS:async()=>({})};return e;});
 const samples=[[],[]];let count=0;
 for(let cycle=0;cycle<6;cycle++){
  for(const i of cycle%2?[1,0]:[0,1]){const t=performance.now();assert.equal(await entries[i]._updateHistory(start,end),true);if(cycle)samples[i].push(performance.now()-t);}
  assert.deepEqual(entries[0].history,entries[1].history);count=entries[1].history.length;
 }
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
 const old=median(samples[0]),current=median(samples[1]);
 results.push({name,inputPoints:rows.length,outputPoints:count,baselineMedianMs:old,currentMedianMs:current,ratio:old/current,baselineSamples:samples[0],currentSamples:samples[1],outputEquality:true});
}
mkdirSync('.compiled/compatibility',{recursive:true});writeFileSync('.compiled/compatibility/history-benchmark.json',JSON.stringify({baseline,method:'Actual GraphEntry implementations, same locked dependencies, same runner; five alternating measured runs after warmup, exact output equality; no Apex engine or HA network comparison',results},null,2)+'\n');
console.log('HISTORY_BENCHMARK '+JSON.stringify(results));
