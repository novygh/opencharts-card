// Derived from ApexCharts Card v2.2.4 (83c226f56e5e284d92bab918cbab7879dc7f9809).
// Copyright (c) 2020 Jérôme Wiedemann. MIT — see docs/UPSTREAM-LICENSE.txt.
// Extracted and adapted from setConfig, mergeDeepConfig and _getSpanDates.
import {createCheckers} from 'ts-interface-checker';
import typeSuite from './types-config-ti';
import type {ChartCardExternalConfig} from './types-config';
import type {ChartCardConfig,ChartCardSeriesConfig} from './types';
import {DEFAULT_COLORS,moment} from './const';
import parse from 'parse-duration';

export interface Normalized {
 config:ChartCardConfig; graphSpan:number; offset:number; seriesOffsets:number[];
 timeDeltas:number[]; updateDelay:number; updateInterval?:number; colors:string[];
}
const forbidden=new Set(['__proto__','constructor','prototype']);
type ConfigBudget={remaining:number;characters:number};
const configBudget=():ConfigBudget=>({remaining:200000,characters:8*1024*1024});
function safeKeys(value:unknown,depth=0,budget=configBudget(),path='config'):void {
 if(depth>100)throw Error('Configuration nesting limit exceeded');
 if(--budget.remaining<0)throw Error('Configuration size limit exceeded');
 if(typeof value==='string'&&(budget.characters-=value.length)<0)throw Error('Configuration text size limit exceeded');
 if(typeof value==='number'&&!Number.isFinite(value))throw Error('Unsafe nonfinite configuration number: '+path);
 // Reject executable/non-JSON values before JSON.stringify can invoke toJSON.
 if(['function','symbol','bigint'].includes(typeof value))throw Error('Unsafe configuration value: '+typeof value);
 if(value&&typeof value==='object'){
  const proto=Object.getPrototypeOf(value);
  if(Array.isArray(value)?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)throw Error('Unsafe configuration prototype');
  if(Array.isArray(value)&&value.length>budget.remaining)throw Error('Configuration size limit exceeded');
  const ownKeys=Reflect.ownKeys(value);
  if(Array.isArray(value)&&(budget.remaining-=Math.max(0,value.length-(ownKeys.length-1)))<0)throw Error('Configuration size limit exceeded');
  for(const key of ownKeys){
   if(Array.isArray(value)&&key==='length')continue;
   if(typeof key!=='string'||forbidden.has(key))throw Error('Unsafe configuration key: '+String(key));
   if((budget.characters-=key.length)<0)throw Error('Configuration text size limit exceeded');
   if(Array.isArray(value)&&(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=value.length))throw Error('Unsafe configuration array property: '+key);
   const d=Object.getOwnPropertyDescriptor(value,key);
   if(!d||!('value' in d)||!d.enumerable)throw Error('Unsafe configuration property: '+key);
   safeKeys(d.value,depth+1,budget,path+(Array.isArray(value)?'['+key+']':'.'+key));
  }
 }
}
function clone<T>(value:T):T{return JSON.parse(JSON.stringify(value));}
// The upstream merge semantics combine array entries by index, not concatenation.
export function mergeConfig(target:any,source:any):any{
 if(!target||!source||typeof target!=='object'||typeof source!=='object')return clone(source);
 for(const key of Object.keys(source)){
  if(forbidden.has(key))throw Error('Unsafe configuration key: '+key);
  const a=target[key],b=source[key];
  target[key]=a&&b&&typeof a==='object'&&typeof b==='object'?
    mergeConfig(Array.isArray(a)&&Array.isArray(b)?[...a]:{...a},b):clone(b);
 }
 return target;
}
function expand(config:any,templates:Record<string,unknown>,stack:string[]=[],budget={remaining:2048,work:{remaining:2000000,characters:64*1024*1024}}):any{
 if(--budget.remaining<0)throw Error('Configuration template expansion limit exceeded');
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Invalid configuration template: '+(stack.at(-1)??'root'));
 safeKeys(config,0,budget.work,'template expansion');
 const names=config.config_templates===undefined?[]:Array.isArray(config.config_templates)?config.config_templates:[config.config_templates];
 let result={};
 for(const name of names){
  if(typeof name!=='string'||!Object.prototype.hasOwnProperty.call(templates,name))throw Error('Missing configuration template: '+name);
  if(stack.includes(name)||stack.length>=32)throw Error('Cyclic or too deeply nested configuration template: '+name);
  result=mergeConfig(result,expand(clone(templates[name]),templates,[...stack,name],budget));
  // Enforce limits during expansion, not only after every branch was materialized.
  safeKeys(result);safeKeys(result,0,budget.work,'template merge');
 }
 const merged=mergeConfig(result,config);safeKeys(merged);safeKeys(merged,0,budget.work,'template merge');return merged;
}
export function interval(value:string,path:string,allowZero=false):number{
 const n=parse(value);
 if(n===null||!Number.isFinite(n)||(allowZero?n<0:n<=0))throw Error(path+': invalid time range '+value);
 return n;
}
export function signed(value:string|undefined,path:string):number{
 if(value===undefined)return 0;
 if(!/^[+-]/.test(value)&&!/^\d/.test(value))throw Error(path+': expected duration offset');
 const parsed=parse(value);
 if(parsed===null||!Number.isFinite(parsed))throw Error(path+': invalid time range '+value);
 return parsed;
}
export function normalize(input:unknown,templates:Record<string,unknown>={}):Normalized{
 safeKeys(input);safeKeys(templates,0,configBudget(),'templates');
 if(!templates||typeof templates!=='object'||Array.isArray(templates))throw Error('Invalid configuration templates');
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Expected card configuration');
 const root=clone(input) as Record<string,unknown>;
 // The pinned card accepts the old root entities alias before template expansion.
 if(root.entities!==undefined){if(!Array.isArray(root.entities))throw Error('Invalid entities alias');if(root.series!==undefined)throw Error('Ambiguous entities and series configuration; use only series');root.series=root.entities;delete root.entities;}
 const raw=expand(root,templates) as ChartCardExternalConfig;
 safeKeys(raw);
 if(raw.type!=='custom:opencharts-card')throw Error('Expected custom:opencharts-card');
 if(!Array.isArray(raw.series)||!raw.series.length)throw Error('At least one series required');
 const checker=createCheckers(typeSuite).ChartCardExternalConfig;
 const bypass=raw.experimental?.disable_config_validation===true;
 if(!bypass)checker.strictCheck(raw);
 else if(raw.series.some(s=>!s||typeof s!=='object'||Array.isArray(s)))throw Error('Invalid series configuration');
 // A small common configuration can be amplified by thousands of series.
 // Charge each effective series against a shared budget before retaining it.
 const effectiveBudget=configBudget();
 const effectiveSeries=raw.series.map((s,i)=>{
  const merged=mergeConfig(clone(raw.all_series_config??{}),s);
  safeKeys(merged,0,effectiveBudget,'series['+i+']');return merged;
 });
 // Bypass skips exact-property validation, not effective known-value checks.
 if(bypass)checker.check({...raw,series:effectiveSeries});
 if(raw.span?.start&&raw.span?.end)throw Error('span: Only one of start or end is allowed');
 const graphSpan=interval(raw.graph_span??'24h','graph_span');
 const offset=signed(raw.span?.offset,'span.offset');
 const series=effectiveSeries.map((s,index):ChartCardSeriesConfig=>{
  if(typeof s.entity!=='string'||!s.entity)throw Error('Missing series entity: '+index);
  const show={in_legend:true,legend_value:true,in_header:s.show?.in_chart===false&&s.show?.in_brush?false:true,in_chart:true,name_in_header:true,null_in_header:true,zero_in_header:true,offset_in_name:true,...s.show};
  const group_by={duration:'1h',func:'raw',fill:'last',...s.group_by};
  interval(group_by.duration,'series['+index+'].group_by.duration');
  return {...s,index,ignore_history:!!(raw.chart_type&&['donut','pie','radialBar'].includes(raw.chart_type)&&(!s.group_by||s.group_by.func==='raw')&&!s.data_generator&&!s.statistics&&!s.offset),fill_raw:s.fill_raw||'null',extend_to:s.extend_to??'end',type:raw.chart_type?undefined:s.type||'line',group_by,show,...(s.color_threshold?{color_threshold:[...s.color_threshold].sort((a,b)=>a.value-b.value)}:{})};
 });
 const colors=raw.color_list??DEFAULT_COLORS;
 if(!colors.length)throw Error('color_list must not be empty');
 const config:ChartCardConfig={...raw,graph_span:raw.graph_span??'24h',cache:raw.cache??true,useCompress:false,show:{loading:true,...raw.show},series,series_in_graph:series.filter(s=>s.show.in_chart),series_in_brush:raw.experimental?.brush?series.filter(s=>s.show.in_brush):[]};
 if(config.yaxis?.length>1&&(!config.yaxis.every(a=>a.id)||!config.series_in_graph.every(s=>s.yaxis_id)))throw Error('Multiple yaxis require id and series yaxis_id');
 return {config,graphSpan,offset,seriesOffsets:series.map((s,i)=>signed(s.offset,'series['+i+'].offset')),timeDeltas:series.map((s,i)=>signed(s.time_delta,'series['+i+'].time_delta')),updateDelay:raw.update_delay===undefined?1500:interval(raw.update_delay,'update_delay',true),updateInterval:raw.update_interval===undefined?undefined:interval(raw.update_interval,'update_interval'),colors:series.map((s,i)=>s.color??colors[i%colors.length])};
}
export function spanDates(n:Normalized,now:Date,serverZone?:string):{start:Date;end:Date}{
 let end=new Date(now),start=new Date(end.getTime()-n.graphSpan+1);
 const cur=moment(now);
 if(serverZone){if(!moment.tz.zone(serverZone))throw Error('Invalid server timezone: '+serverZone);cur.tz(serverZone);}
 if(n.config.span?.start){start=cur.startOf(n.config.span.start).toDate();end=new Date(start.getTime()+n.graphSpan);}
 else if(n.config.span?.end){end=new Date(cur.endOf(n.config.span.end).valueOf()+1);start=new Date(end.getTime()-n.graphSpan+1);}
 return {start:new Date(start.getTime()+n.offset),end:new Date(end.getTime()+n.offset)};
}
