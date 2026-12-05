// Independent paired data comparison with ApexCharts Card v2.2.4 MIT GraphEntry.
// Only pinned MIT files are fetched. Never install or bundle the ApexCharts engine.
// Both implementations use this repository's locked dependencies and mock HA I/O.
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {isDeepStrictEqual} from 'node:util';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const ref='83c226f56e5e284d92bab918cbab7879dc7f9809',folder='.compiled/upstream-history-reference';
const pins={
 'src/graphEntry.ts':'1b77cd48ae61e9c13458f5e20d0115748b288e47',
 'src/const.ts':'3825a4ad22f44c764704b23c7a1e8919c8babd7d',
 'src/utils.ts':'f7cb10e7ffe614aa1835549e794a666d656fbfde',
 'package.json':'5ca63548c37b5150d4fc1464d2f77198f4226e73',
 'LICENSE':'7ee35326b772d19575520ab1039c9fc1d551d59c'
};
for(const [path,sha] of Object.entries(pins)){
 const data=execFileSync('curl',['--fail','--silent','--show-error','--location','--retry','3','--max-time','30','https://raw.githubusercontent.com/RomRider/apexcharts-card/'+ref+'/'+path]);
 const digest=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
 assert.equal(digest,sha,'Pinned source identity: '+path);
 mkdirSync(dirname(folder+'/'+path),{recursive:true});writeFileSync(folder+'/'+path,data);
}
// GraphEntry only imports three small utility functions. Isolate their exact
// original source bodies from the verified MIT file to avoid unrelated UI deps.
const utils=readFileSync(folder+'/src/utils.ts','utf8');
const from=utils.indexOf('export function compress('),to=utils.indexOf('/**',from);
assert.ok(from>=0&&to>from&&utils.slice(from,to).includes('export function log('));
const helper=folder+'/src/graph-utils.ts';
writeFileSync(helper,"// MIT; see LICENSE in the reference directory.\nimport { compress as lzStringCompress, decompress as lzStringDecompress } from 'lz-string';\n"+utils.slice(from,to));
const upstream=resolve(folder+'/src/graphEntry.ts'),req=createRequire(import.meta.url);
await build({entryPoints:[upstream],bundle:true,platform:'node',format:'cjs',outfile:'.compiled/upstream-history.cjs',plugins:[{name:'isolate-graph-helpers',setup(b){b.onResolve({filter:/^\.\/utils$/},args=>args.importer===upstream?{path:resolve(helper)}:undefined);}}]});
await build({entryPoints:['src/legacy/graphEntry.ts'],bundle:true,platform:'node',format:'cjs',outfile:'.compiled/current-history.cjs'});
const versions=['upstream','current'].map(n=>req('../.compiled/'+n+'-history.cjs').default);
const start=new Date('2026-01-01T00:00:00Z'),end=new Date('2026-01-01T04:00:00Z'),id='sensor.paired';
const at=m=>new Date(start.getTime()+m*60000).toISOString();
const row=(m,value,attribute)=>({state:String(value),last_changed:at(m),last_updated:at(m+1),attributes:{reading:attribute}});
const standard=[row(-10,1,1.5),row(5,2,2.5),row(15,4,4.5),row(30,'unavailable',null),row(75,8,8.5),row(95,-2,-1.5),row(190,6,6.5),row(210,3,3.5)];
const state=standard.at(-1),stats=[{start:at(0),end:at(60),mean:3,min:1,max:5,sum:9,state:12,change:2},{start:at(60),end:at(120),mean:4,min:2,max:6,sum:13,state:15,change:3}];
const cases=[];
const add=(name,patch={},rows=standard,statistics=stats)=>cases.push({name,patch,rows,statistics});
for(const fill_raw of ['null','zero','last']){
 add('raw-'+fill_raw,{fill_raw});
 add('attribute-'+fill_raw,{attribute:'reading',fill_raw});
}
for(const func of ['avg','min','max','last','first','sum','median','delta','diff'])for(const fill of ['null','last','zero']){
 add('group-'+func+'-'+fill,{group_by:{func,fill,duration:'1h'}});
 add('group-start-last-'+func+'-'+fill,{group_by:{func,fill,duration:'1h',start_with_last:true}},[row(-60,1),row(5,2),row(65,4),row(125,8),row(185,3)]);
}
for(const type of ['mean','min','max','sum','state','change'])for(const align of ['start','middle','end'])add('statistics-'+type+'-'+align,{statistics:{type,period:'hour',align}});
for(const period of ['5minute','hour','day','week','month'])add('statistics-period-'+period,{statistics:{type:'mean',period}});
add('transform',{transform:'return Number(x)*2+1;'});
add('transform-attribute',{attribute:'reading',transform:'return x==null?null:Number(x)*3;'});
add('current-state',{ignore_history:true});
add('current-attribute',{ignore_history:true,attribute:'reading'});
add('current-transformed',{ignore_history:true,transform:'return Number(x)*2;'});
add('generator',{data_generator:'return [[start.getTime(),2],[start.getTime()+3600000,4],[end.getTime(),8]];'});
add('generator-grouped',{group_by:{func:'avg',duration:'1h',fill:'last'},data_generator:'return [[start.getTime(),2],[start.getTime()+3600000,4],[start.getTime()+7200000,8]];'});
add('empty',{},[]);
add('zero-and-negative',{},[row(1,0),row(2,-4),row(3,0)]);
add('null-only',{},[row(1,'unknown'),row(2,'unavailable')]);
// Known upstream pathology: nonfinite numeric history must not enter native chart geometry.
// Keep the difference explicit and gate the intended safer result, not exact equality.
add('nonfinite-history',{},[row(1,'Infinity'),row(2,'-Infinity'),row(3,2)]);
const results=[];
for(const fixture of cases){
 const config={entity:id,index:0,type:'line',group_by:{duration:'1h',func:'raw',fill:'last'},show:{},ignore_history:false,fill_raw:'null',...fixture.patch};
 const observations=[];
 for(const GraphEntry of versions){
  const entry=new GraphEntry(0,end.getTime()-start.getTime(),false,structuredClone(config),undefined),calls=[];
  entry.hass={states:{[id]:structuredClone(state)},callApi:async(method,path)=>{calls.push([method,path]);return [structuredClone(fixture.rows)]},callWS:async(message)=>{calls.push(message);return {[id]:structuredClone(fixture.statistics)}}};
  try{
   const loaded=await entry._updateHistory(start,end);
   observations.push({loaded,history:entry.history,last:entry.lastState,calls});
  }catch(error){observations.push({error:String(error),calls});}
 }
 const [reference,actual]=observations;
 const equal=isDeepStrictEqual(reference,actual);
 let status=equal?'equal':'different';
 if(fixture.name==='nonfinite-history'){
  const values=actual.history?.map(p=>p[1]);
  status=!equal&&isDeepStrictEqual(values,[null,null,2])&&reference.history?.[0]?.[1]===Infinity&&reference.history?.[1]?.[1]===-Infinity?'intentional-safety-difference':'different';
 }
 // Preserve nonfinite values in evidence instead of JSON converting them to null.
 results.push({name:fixture.name,status,...(status!=='equal'?{reference,actual}:{points:actual.history?.length??0})});
}
const summary={equal:results.filter(x=>x.status==='equal').length,intentional:results.filter(x=>x.status==='intentional-safety-difference').length,different:results.filter(x=>x.status==='different').length,total:results.length};
mkdirSync('.compiled/compatibility',{recursive:true});
writeFileSync('.compiled/compatibility/upstream-history-comparison.json',JSON.stringify({ref,pins,method:'Pinned unchanged MIT GraphEntry and constants, isolated original compress/decompress/log functions, same locked current dependencies, synthetic HA states/REST/WS, no cache or renderer; exact history, last state, load result and request equality',summary,results},(_k,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v,2)+'\n');
console.log('UPSTREAM_HISTORY_COMPARISON '+JSON.stringify(summary));
for(const r of results.filter(x=>x.status==='different'))console.log('UPSTREAM_HISTORY_DIFFERENCE '+JSON.stringify(r,(_k,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v));
assert.equal(summary.different,0,'Unexpected upstream data differences; inspect comparison artifact');
assert.equal(summary.intentional,1,'Expected nonfinite safety difference missing');
