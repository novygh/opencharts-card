import type {ChartModel,ExportFormat} from './model.js';
import {structuredKind,structuredFields} from './structured.js';
// CSV values remain numeric unless a trusted formatter explicitly changes them.
// Text fields are escaped and formula-prefixed text is neutralized for spreadsheets.
function cell(v:string|number|null|undefined,d:string):string{
 if(v===null||v===undefined)return '';
 let s=String(v);
 if(typeof v==='string'&&/^[\s\uFEFF]*[=+\-@]/.test(s)&&!/^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(s))s="'"+s;
 return s.includes(d)||/["\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}
export function csvExport(m:ChartModel,selected?:Record<string,boolean>):string{
 const c=m.presentation?.exportOptions?.csv,d=c?.delimiter??',',series=m.series.filter(s=>(selected?.[s.id]??!s.hiddenInitially));
 const category=(v:number|string)=>c?.categoryFormatter?c.categoryFormatter(v):typeof v==='number'?new Date(v).toISOString():v;
 const value=(v:number|null|undefined)=>v==null?'':c?.valueFormatter?c.valueFormatter(v):v;
 const row=(v:(string|number|null|undefined)[])=>v.map(x=>cell(x,d)).join(d);
 const rows:string[]=[];
 if(structuredKind(m.presentation?.engineType)){
  const fields=structuredFields[m.presentation.engineType];rows.push(row([c?.categoryHeader??'category',...series.flatMap(s=>fields.map(f=>s.name+' '+f))]));
  const maps=series.map(s=>new Map(s.structuredPoints??[])),times=[...new Set(series.flatMap(s=>(s.structuredPoints??[]).map(p=>p[0])))].sort((a,b)=>a-b);
  for(const t of times)rows.push(row([category(t),...maps.flatMap(map=>fields.map((_,i)=>value(map.get(t)?.[i])))]));
 }else if(m.chartKind&&m.chartKind!=='timeline'&&m.series.every(s=>s.scalar!==undefined)){
  rows.push(row([c?.categoryHeader??'category',c?.valueHeader??'value']));
  // A zero-size sector for unavailable data is rendering geometry, not a reading.
  for(const s of series)rows.push(row([category(s.name),value(s.scalarSource===undefined?s.scalar:s.scalarSource)]));
 }else{
  rows.push(row([c?.categoryHeader??'category',...series.map(s=>s.name)]));
  const maps=series.map(s=>new Map(s.points)),times=[...new Set(series.flatMap(s=>s.points.map(p=>p[0])))].sort((a,b)=>a-b);
  for(const t of times)rows.push(row([category(t),...maps.map(a=>value(a.get(t)))]));
 }
 return '\uFEFF'+rows.join('\r\n')+'\r\n';
}
export function exportFilename(m:ChartModel,format:ExportFormat):string{
 const raw=m.presentation?.exportOptions?.[format]?.filename??m.header?.title??'opencharts-card';
 const base=raw.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().replace(/\.+$/,'').slice(0,120)||'opencharts-card';
 return base.toLowerCase().endsWith('.'+format)?base:base+'.'+format;
}
