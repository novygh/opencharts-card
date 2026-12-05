// End-to-end synthetic data/model/real ECharts SVG audit of the pinned, trusted upstream fixtures.
// This is a Node SSR integration audit, not a real HA frontend or a visual parity comparison.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as echarts from 'echarts';
import {DataPipeline} from '../src/legacy/pipeline';
import {toECharts} from '../src/adapters/echarts';
async function main(){
const input=JSON.parse(readFileSync('.compiled/upstream-fixtures.json','utf8'));
if(input.blob!=='020731ddf131ad41be86f07cbbefc8ec712edc71'||input.cards.length!==51)throw Error('Incorrect upstream fixture corpus');
const now=new Date(),ms=now.getTime(),hour=3600000,iso=(t:number)=>new Date(t).toISOString();
const attributes=(t:number,v:number)=>({friendly_name:'Synthetic fixture',unit_of_measurement:'',temperature:v,brightness:v,forecast:Array.from({length:40},(_,i)=>({datetime:iso(ms+i*6*hour),temperature:15+i%10,templow:5+i%8})),...Object.fromEntries(Array.from({length:24},(_,i)=>['price_'+String(i).padStart(2,'0')+'h',0.15+i/100]))});
const state=(entity:string,t:number,v:number)=>({entity_id:entity,state:entity.startsWith('input_boolean.')||entity.startsWith('light.')?(v%2?'on':'off'):String(v),attributes:attributes(t,v),last_changed:iso(t),last_updated:iso(t)});
const results:any[]=[];
const startTime=Date.now();
for(const item of input.cards){
 const {line,path,config}=item;let stage='constructor',chart:any,rest=0,ws=0;
 const diagnostics:string[]=[];
 // A clean in-memory fake HA per card. No network, actual devices or service calls.
 try{
  const pipeline=new DataPipeline({...config,type:'custom:opencharts-card'},input.templates);
  const entities=[...new Set(pipeline.normalized.config.series.map(s=>s.entity))];
  const states=Object.fromEntries(entities.map(id=>[id,state(id,ms,25)]));
  const hass={
   states,
   callApi:async(method:string,path:string)=>{
    rest++;const u=new URL(path,'http://fixture.invalid/');
    if(method!=='GET'||u.origin!=='http://fixture.invalid'||!u.pathname.startsWith('/history/period/'))throw Error('Unexpected fake REST request: '+method+' '+path);
    const id=u.searchParams.get('filter_entity_id')??'';
    const from=Date.parse(decodeURIComponent(u.pathname.slice('/history/period/'.length))),to=Date.parse(u.searchParams.get('end_time')??iso(ms));
    if(!states[id]||!Number.isFinite(from)||!Number.isFinite(to)||to<from)throw Error('Invalid fake REST range or entity');
    const end=Math.min(to,ms),count=32;
    if(end<from)return [[]];
    return [Array.from({length:count},(_,i)=>state(id,Math.round(from+(end-from)*i/(count-1)),10+(i*7)%41))];
   },
   callWS:async(message:any)=>{
    ws++;if(message.type!=='recorder/statistics_during_period')throw Error('Unexpected fake WS request');
    const from=Date.parse(message.start_time),to=Date.parse(message.end_time),step=({'5minute':300000,hour,day:24*hour,week:168*hour,month:720*hour} as Record<string,number>)[message.period];
    if(!step||!Number.isFinite(from)||!Number.isFinite(to)||to<from)throw Error('Invalid fake statistics range');
    const count=Math.min(64,Math.max(1,Math.floor((to-from)/step)));
    return Object.fromEntries(message.statistic_ids.map((id:string)=>[id,Array.from({length:count},(_,i)=>({start:iso(from+i*step),end:iso(from+(i+1)*step),mean:15+i%8,min:10,max:25,sum:i*2,state:i*2,change:2}))]));
   }
  };
  stage='data';const model=await pipeline.update(hass as any,now,'UTC');
  const points=model.series.reduce((n,s)=>n+s.points.length,0);
  const nonNull=model.series.reduce((n,s)=>n+s.points.filter(p=>p[1]!==null).length,0);
  const scalars=model.series.filter(s=>typeof s.scalar==='number'&&Number.isFinite(s.scalar)).length;
  if(!model.series.length)throw Error('No visible chart series');
  if(!nonNull&&!scalars)throw Error('No numeric rendered samples');
  stage='options';
  // Resolve only the synthetic theme tokens; real HA theme resolution is covered separately.
  const color=(s?:string)=>s?.startsWith('var(')?'#5470c6':s;
  const renderModel={...model,textColor:'#222222',series:model.series.map(s=>({...s,color:color(s.color),thresholds:s.thresholds?.map(t=>({...t,color:color(t.color)}))})),brush:model.brush?{...model.brush,series:model.brush.series.map(s=>({...s,color:color(s.color)}))}:undefined};
  const options=toECharts(renderModel);
  stage='render';
  chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:Math.max(400,(typeof model.presentation?.height==='number'?model.presentation.height:280)+(model.brush?.height??0)+100)});
  chart.setOption(options as any);
  const svg=chart.renderToSVGString();
  if(!svg.startsWith('<svg')||!/<(?:path|rect|circle|text|polygon)\b/.test(svg))throw Error('Missing SVG content');
  const geometry=svg.replace(/>[^<]*</g,'><'),bad=/(?:NaN|Infinity)(?=[ ,)"<])/.exec(geometry);if(bad)throw Error('Non-finite SVG geometry: '+geometry.slice(Math.max(0,bad.index-80),bad.index+80));
  results.push({line,path,status:'rendered',rest,ws,series:model.series.length,points,nonNull,scalars,svgBytes:Buffer.byteLength(svg)});
 }catch(e){results.push({line,path,status:'failed',stage,error:e instanceof Error?e.message:String(e),rest,ws});}
 finally{try{chart?.dispose();}catch(e){const previous=results[results.length-1];console.error('UPSTREAM_RUNTIME_DISPOSE_FAILURE',JSON.stringify({line,path,previous,error:String(e)}));throw e;}}
}
const rendered=results.filter(r=>r.status==='rendered').length;
const report={upstreamBlob:input.blob,method:'real DataPipeline, synthetic REST/WS and states, real ECharts SVG SSR; root card type only changed; no real HA or pixel parity',clock:now.toISOString(),rendered,failed:results.length-rendered,elapsedMs:Date.now()-startTime,results};
mkdirSync('.compiled/compatibility',{recursive:true});
writeFileSync('.compiled/compatibility/upstream-runtime.json',JSON.stringify(report,null,2)+'\n');
console.log('UPSTREAM_RUNTIME '+JSON.stringify(report));
if(results.length!==51)throw Error('Incomplete runtime audit');
const baseline=JSON.parse(readFileSync('test/fixtures/upstream-v2.2.4/runtime-baseline.json','utf8'));
if(baseline.upstreamBlob!==input.blob)throw Error('Runtime baseline source mismatch');
const byLine=new Map(results.map(r=>[r.line,r]));
const regressions=baseline.results.filter(r=>r.status==='rendered'&&byLine.get(r.line)?.status!=='rendered');
if(regressions.length)throw Error('Runtime regression in cards: '+regressions.map(r=>r.line).join(', '));
console.log('UPSTREAM_RUNTIME_GATE PASS: '+baseline.rendered+' previously rendered cards remain rendered');

}
main().catch(e=>{console.error(e);process.exit(1);});
