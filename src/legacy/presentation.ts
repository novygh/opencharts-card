// Extracted from upstream header/axis calculations; MIT attribution in docs/UPSTREAM-LICENSE.txt.
import type {ChartCardYAxisExternal,ChartCardSeriesExternalConfig} from './types-config';
import type {Axis,Series} from '../core/model';
type Bound={kind:'auto'|'fixed'|'soft'|'absolute';value?:number};
export function parseBound(v:unknown):Bound {
 if(v===undefined||v==='auto')return {kind:'auto'};
 if(typeof v==='number'&&Number.isFinite(v))return {kind:'fixed',value:v};
 if(typeof v==='string'){
  const soft=/^~([+-]?\d+(?:\.\d+)?)$/.exec(v),absolute=/^\|([+-]?\d+(?:\.\d+)?)\|$/.exec(v);
  if(soft||absolute){const value=Number((soft??absolute)[1]);if(Number.isFinite(value))return {kind:soft?'soft':'absolute',value};}
 }
 throw Error('Bad yaxis min/max format: '+String(v));
}
export function resolveAxis(a:ChartCardYAxisExternal,series:Series[],start:number,end:number):Axis{
 const id=a.id??'default';let min=Infinity,max=-Infinity;
 for(const s of series.filter(s=>s.axis===id)){
  // Include one preceding point for continuity, and actual visible samples.
  let preceding:number|null=null;
  for(const [t,v] of s.points){
   if(t<start){preceding=v;continue;}if(t>end)break;
   if(v!==null){min=Math.min(min,v);max=Math.max(max,v);}
  }
  if(preceding!==null){min=Math.min(min,preceding);max=Math.max(max,preceding);}
 }
 function resolve(bound:Bound,data:number,isMin:boolean):number|undefined{
  if(bound.kind==='fixed')return bound.value;
  if(!Number.isFinite(data))return bound.kind==='soft'?bound.value:undefined;
  if(a.align_to!==undefined)data=(isMin?Math.floor(data/a.align_to):Math.ceil(data/a.align_to))*a.align_to;
  if(bound.kind==='soft')return isMin?Math.min(data,bound.value):Math.max(data,bound.value);
  if(bound.kind==='absolute')return data+bound.value;
  return data;
 }
 return {id,show:a.show,opposite:a.opposite,decimals:a.decimals,min:resolve(parseBound(a.min),min,true),max:resolve(parseBound(a.max),max,false)};
}
export function precision(s:ChartCardSeriesExternalConfig):number{
 const p=s.float_precision??1;if(!Number.isInteger(p)||p<0||p>20)throw Error('Invalid float_precision');return p;
}
