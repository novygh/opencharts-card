import {validateModel,mapLegacyAxes, type ChartModel, type Renderer,type ZoomAction,type ExportFormat,type StateFilter,type ChartEventName,type ChartEventContext} from '../core/model.js';
import {color as ecColor,init as initChart,graphic} from 'echarts';
import {csvExport,exportFilename} from '../core/export.js';
import {escapeTooltipText,tooltipResultHtml} from '../core/tooltip-html.js';
import {legendGraphic,legendIconUrl,annotationSvgUrl} from '../core/legend-icon.js';
import {rasterPattern,RasterTiles,filterRasterPaint,type RasterResolver} from './raster-fill.js';
import {annotationOverlayNeeded,annotationOverlaySeries,freeImageGraphics,annotationEventName,annotationPayload} from './annotations.js';
import type {ChartPresentation,Series,Gradient,GradientStop,PerSeries,TooltipValueStyle,TooltipContext,TooltipGlobals,BarPresentation,RadialLabel,ChartText,AnnotationText,TextStyle,Crosshair,GridBands,MarkerShape,MarkerStyle,PatternFill,CenterLabels,RangeStyle,NumericRange,ShadowStyle,PointerLabel,DateScale,Axis,ForecastPresentation,RadialPresentation,FillKind} from '../core/model.js';
import {themePalette} from '../core/palette.js';
import {structuredKind,structuredFields,structuredWindowExtent,scalarWindowExtent} from '../core/structured.js';
import {axisDecorationOverlays,nativeDecorationTicks,type DecorationTicks} from './axis-decoration.js';
import {strokePattern} from './pattern-stroke.js';
import {formatValue,timeLabel,extremaTimeLabel,formatDatePattern,chartDateLocale,seriesValue} from '../core/format.js';
export type Options = Record<string, unknown>;
type Viewport={width:number;height:number};
type RangeSelection={xaxis?:NumericRange;yaxis?:NumericRange;yaxes?:NumericRange[]};
type BrushMode='zoom'|'pan'|'selection';
interface SurfaceEvents {on(event:string,handler:(event?:any)=>void):void;off(event:string,handler:(event?:any)=>void):void}
export interface EngineInstance {getZr?():SurfaceEvents;getDataURL?(options:{type:'png';pixelRatio?:number;backgroundColor?:string}):string;getWidth?():number;getHeight?():number;setOption(option: Options, settings: {notMerge: boolean}): void; resize(): void; dispose(): void; convertToPixel?(finder:{yAxisIndex:number},value:number):number; getOption?():any; dispatchAction?(action:Record<string,unknown>,options?:{silent?:boolean}):void; on?(event:string,handler:(event?:any)=>void):void; off?(event:string,handler:(event?:any)=>void):void}
function atSeries<T>(v:PerSeries<T>|undefined,i:number):T|undefined{return Array.isArray(v)?v[i]:v as T|undefined;}
function fillKind(m:ChartModel,i:number):FillKind{return atSeries(m.presentation?.fill?.kind,i)??(m.presentation?.gradient?'gradient':m.presentation?.fill?.pattern?'pattern':'solid');}
function refreshedGradient(g:Gradient|undefined,thresholds:boolean):Gradient|undefined{return g&&thresholds?{...g,direction:'vertical',colorStops:undefined}:g;}
// Graphics.drawGradient receives an empty per-series stop array after the MIT
// threshold refresh for a non-threshold member. SVG paints no color stops.
const emptyThresholdGradient=()=>({type:'linear',x:0,y:0,x2:0,y2:1,global:false,colorStops:[{offset:0,color:'rgba(0,0,0,0)'},{offset:1,color:'rgba(0,0,0,0)'}]});
function repeatedFillColor(colors:readonly string[]|undefined,i:number):string|undefined{return colors?.length?colors[i%colors.length]:undefined;}
function thresholdColumnPaint(data:unknown[],s:Series,kind:FillKind,color:string|undefined,opacity:number|undefined,explicitColor:boolean,pattern:PatternFill|undefined,i:number,image:unknown,bar?:BarPresentation):unknown[]{
 if(!s.thresholds?.length&&!bar?.distributed&&!bar?.ranges?.length)return data;
 const tiles=new Map<string,unknown>();
 return data.map((raw,j)=>{if(Array.isArray(raw)||!raw||typeof raw!=='object')return raw;const d=raw as Options,item=d.itemStyle as Options|undefined;if(!item||item.color===undefined)return raw;const value=s.points[j]?.[1],range=value===null||value===undefined?undefined:bar?.ranges?.filter(r=>value>=r.from&&value<=r.to).at(-1)?.color,ink=range??(explicitColor&&!bar?.distributed?color:typeof item.color==='string'?item.color:s.thresholdBase?.color??color);let paint:unknown=ink;
  if(kind==='pattern'){const k=bar?.distributed?j:i,key=ink??'';if(!tiles.has(key))tiles.set(key,statefulPattern(pattern,k,ink,opacity));paint=tiles.get(key);}
  else if(kind==='image')paint=image??ink;else if(kind==='gradient')paint=emptyThresholdGradient();
  // The card's column color callback returns a color only; the fill opacity
  // comes from the merged layout, not the threshold's area-gradient alpha.
  return {...d,itemStyle:{...item,color:paint,opacity:kind==='gradient'||kind==='pattern'?1:opacity,decal:undefined}};
 });
}
function gradientColor(s:Series,g:Gradient,i:number,radial?:{x:number;y:number;r:number}):unknown{
 const base=s.color??'#5470c6';
 const shaded=g.toColors?.length?g.toColors[i]??base:blendColor(base,g.shade==='light'?255:0,g.intensity);
 const rgba=(c:string,alpha:number)=>{const a=ecColor.parse(c);return a?'rgba('+a[0]+','+a[1]+','+a[2]+','+alpha+')':c;};
 const opacity=(v:number|number[])=>Array.isArray(v)?v[i]??s.opacity??(s.kind==='area'?0.7:1):v;
 const colors=g.inverse?[shaded,base]:[base,shaded];
 const explicitAlpha=/^rgba\(/i.test(base)?ecColor.parse(base)?.[3]:undefined;
 const custom=g.colorStops?(Array.isArray(g.colorStops[0])?(g.colorStops as GradientStop[][])[i]:g.colorStops as GradientStop[]):undefined;
 const colorStops=custom?.map(s=>({offset:s.offset/100,color:rgba(s.color,s.opacity)}))??g.stops.map((offset,j)=>{const first=j===0||j===3;return {offset:offset/100,color:rgba(colors[first?0:1]!,first?(explicitAlpha??opacity(g.from)):opacity(g.to))};});
 return radial?{type:'radial',...radial,global:true,colorStops}:{type:'linear',x:g.direction==='diagonal2'?1:0,y:0,x2:g.direction==='vertical'||g.direction==='diagonal2'?0:1,y2:g.direction==='horizontal'?0:1,global:false,colorStops};
}
function blendColor(c:string,target:number,intensity:number):string{const a=ecColor.parse(c);return a?'rgba('+a.slice(0,3).map(v=>Math.round(v+(target-v)*intensity)).join(',')+','+(a[3]??1)+')':c;}
// The pinned SVG color matrix multiplies linear-light RGB by 2 or .3
// (SVG filter primitives use linearRGB by default); alpha is unchanged.
function filteredColor(c:string|undefined,filter:StateFilter|undefined):string|undefined{
 if(!c||!filter)return undefined;if(filter==='none')return c;const rgb=ecColor.parse(c);if(!rgb)return c;const factor=filter==='lighten'?2:0.3;
 const channel=(v:number)=>{const s=v/255,linear=s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4),n=Math.min(1,linear*factor);return Math.round(255*(n<=0.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-0.055));};
 return 'rgba('+rgb.slice(0,3).map(channel).join(',')+','+(rgb[3]??1)+')';
}
// A stateful vector tile keeps its geometry while the ink is transformed.
const patternSources=new WeakMap<object,{pattern:PatternFill;index:number;color:string}>();
function statefulPattern(pattern:PatternFill|undefined,i:number,paint:string|undefined,opacity?:number):unknown{
 if(!pattern||pattern.strokeWidth===0)return 'transparent';
 const color=alphaColor(paint??'#5470c6',opacity)??'#5470c6',tile=strokePattern(pattern,i,color);
 if(tile)patternSources.set(tile,{pattern,index:i,color});return tile??color;
}
const filteredPatternCache=new WeakMap<object,Map<StateFilter,unknown>>();
function filteredPaint(paint:unknown,filter:StateFilter|undefined):unknown{
 if(filter===undefined)return undefined;if(typeof paint==='string')return filteredColor(paint,filter);if(!paint||typeof paint!=='object')return paint;
 if(filter==='none')return paint;
 const pattern=patternSources.get(paint);if(pattern){let cache=filteredPatternCache.get(paint);if(!cache){cache=new Map();filteredPatternCache.set(paint,cache);}if(!cache.has(filter))cache.set(filter,statefulPattern(pattern.pattern,pattern.index,filteredColor(pattern.color,filter)));return cache.get(filter);}
 const p=paint as Options;if((p.type==='linear'||p.type==='radial')&&Array.isArray(p.colorStops))return {...p,colorStops:p.colorStops.map(s=>({...s,color:filteredColor(s.color,filter)}))};
 return filterRasterPaint(p,filter);
}
function stateOptions(m:ChartModel,s:Series,fill?:unknown,line?:unknown,area?:unknown,border?:string):Options{
 const states=m.presentation?.states,highlight=m.presentation?.tooltip?.highlight,emphasis=highlight===undefined?{}:{emphasis:{focus:highlight?'series':'none'}};if(!states)return {...emphasis,...(m.presentation?.events?.dataPointSelection?{selectedMode:'single'}:{})};
 const style=(f:StateFilter|undefined)=>f?{itemStyle:{color:filteredPaint(fill??s.color,f),borderColor:filteredColor(border,f)},lineStyle:{color:filteredPaint(line??s.strokeColor??s.color,f)},areaStyle:{color:filteredPaint(area??fill??s.color,f)}}:undefined;
 return {selectedMode:states.active!==undefined||states.multiple!==undefined||m.presentation?.events?.dataPointSelection?(states.multiple?'multiple':'single'):undefined,emphasis:{...(emphasis.emphasis??{}),...style(states.hover)},select:style(states.active)};
}
function pointStates(m:ChartModel,data:unknown[]):unknown[]{
 const states=m.presentation?.states;if(!states)return data;
 return data.map(raw=>{if(Array.isArray(raw)||!raw||typeof raw!=='object')return raw;const d=raw as Options,item=d.itemStyle as Options|undefined;if(!item||item.color===undefined&&item.borderColor===undefined)return raw;
 const style=(name:'emphasis'|'select',f:StateFilter|undefined)=>f?{...(d[name] as Options|undefined),itemStyle:{...((d[name] as Options|undefined)?.itemStyle as Options|undefined),color:filteredPaint(item.color,f),borderColor:typeof item.borderColor==='string'?filteredColor(item.borderColor,f):undefined}}:d[name];return {...d,emphasis:style('emphasis',states.hover),select:style('select',states.active)};});
}
function shadowOptions(s:ShadowStyle|undefined,i=0,text=false):Options{
 if(!s?.enabled||s.series&&!s.series.includes(i))return {};
 const color=atSeries(s.color,i)??(Array.isArray(s.color)?s.color[i%s.color.length]:undefined)??'#000',alpha=alphaColor(color,s.opacity??0.7);
 return text?{textShadowColor:alpha,textShadowBlur:s.blur??4,textShadowOffsetX:s.offsetX??2,textShadowOffsetY:s.offsetY??2}:{shadowColor:alpha,shadowBlur:s.blur??4,shadowOffsetX:s.offsetX??2,shadowOffsetY:s.offsetY??2};
}
function animationDelay(m:ChartModel):Options{
 const p=m.presentation,delay=p?.animationGradualEnabled===false?0:p?.animationDelay??(p?.animationGradualEnabled===true?150:undefined);return delay===undefined?{}:{animationDelay:(i:number)=>Math.min(60000,i*delay)};
}
function alphaColor(c:string|undefined,opacity:number|undefined):string|undefined{
 if(c===undefined||opacity===undefined)return c;const a=ecColor.parse(c);return a?'rgba('+a.slice(0,3).join(',')+','+((a[3]??1)*opacity)+')':c;
}
// Independently designed normalized SVG symbols; no external assets or runtime SVG injection.
const markerPaths:Partial<Record<MarkerShape,string>>={
 line:'M0 4 H10 V6 H0 Z',
 plus:'M4 0 H6 V4 H10 V6 H6 V10 H4 V6 H0 V4 H4 Z',
 cross:'M1 0 L5 4 L9 0 L10 1 L6 5 L10 9 L9 10 L5 6 L1 10 L0 9 L4 5 L0 1 Z',
 star:'M5 0 L6.5 3.4 L10 3.8 L7.4 6.2 L8.3 10 L5 8 L1.7 10 L2.6 6.2 L0 3.8 L3.5 3.4 Z',
 sparkle:'M5 0 L6.3 3.7 L10 5 L6.3 6.3 L5 10 L3.7 6.3 L0 5 L3.7 3.7 Z'};
function symbol(shape:MarkerShape|undefined):string|undefined{return shape===undefined?undefined:markerPaths[shape]?'path://'+markerPaths[shape]:shape;}
function gapMarkerRadius(s:Series,marker:MarkerStyle|undefined,i:number,j:number):number{
 if(s.kind!=='line'&&s.kind!=='area'||s.points[j]?.[1]==null)return 0;
 const isolated=s.points.length===1||marker?.showNullDataPoints!==false&&(j===0||s.points[j-1]?.[1]===null)&&(j===s.points.length-1||s.points[j+1]?.[1]===null);
 return isolated?Math.max(0,(s.width??5)-(atSeries(marker?.borderWidth,i)??2)/2):0;
}
function gapMarkerData(s:Series,marker:MarkerStyle|undefined,i:number,base:unknown[],normalSize:number,opacity:number):unknown[]{
 return base.map((raw,j)=>{const radius=gapMarkerRadius(s,marker,i,j);if(radius<=normalSize)return raw;const old=Array.isArray(raw)?{value:raw}:raw as Options;if(typeof old.symbolSize==='number'&&old.symbolSize>=radius*2)return raw;return {...old,symbolSize:radius*2,itemStyle:{...(old.itemStyle as Options|undefined),opacity}};});
}
function markerData(s:Series,marker:MarkerStyle|undefined,i:number,base:unknown[]):unknown[]{
 const discrete=marker?.discrete?.filter(d=>d.seriesIndex===i);if(!discrete?.length)return base;
 return base.map((raw,j)=>{const d=discrete.filter(x=>x.pointIndex===j).at(-1);if(!d||s.points[j]?.[1]===null)return raw;const old=Array.isArray(raw)?{value:raw}:raw as {value:unknown;itemStyle?:Options};
  return {...old,symbol:symbol(d.shape),symbolSize:d.size===undefined?undefined:d.size*2,itemStyle:{...old.itemStyle,color:d.color??old.itemStyle?.color,borderColor:alphaColor(d.border,atSeries(marker?.borderOpacity,i))}};});
}
function patternDecal(p:PatternFill|undefined,i:number,color:string|undefined,opacity:number|undefined):Options|undefined{
 if(!p||p.strokeWidth===0)return undefined;
 const style=atSeries(p.style,i)??'squares',w=p.width,h=p.height,t=p.strokeWidth,ink=alphaColor(color??'#5470c6',opacity)??'#5470c6';
 if(style==='horizontalLines'||style==='verticalLines'||style==='slantedLines')return {symbol:'rect',symbolSize:1,symbolKeepAspect:false,color:ink,backgroundColor:'transparent',dashArrayX:[Math.ceil(w),0],dashArrayY:[Math.ceil(t),Math.max(1,Math.ceil(h-t))],rotation:style==='verticalLines'?Math.PI/2:style==='slantedLines'?Math.PI/4:0};
 // Use a hollow polygon or annulus, scaled to the tile. The engine draws a repeatable native decal.
 const f=Math.min(0.49,t/Math.min(w,h)),inset=10*f,far=10-inset,r=5-inset;
 const square='M0 0 H10 V10 H0 Z M'+inset+' '+inset+' V'+far+' H'+far+' V'+inset+' Z';
 const circle='M5 0 A5 5 0 1 1 5 10 A5 5 0 1 1 5 0 Z M5 '+inset+' A'+r+' '+r+' 0 1 0 5 '+far+' A'+r+' '+r+' 0 1 0 5 '+inset+' Z';
 return {symbol:'path://'+(style==='squares'?square:circle),symbolSize:1,symbolKeepAspect:style==='circles',color:ink,backgroundColor:'transparent',dashArrayX:[Math.ceil(w),0],dashArrayY:[Math.ceil(h),0]};
}
function thresholdData(s:Series):unknown[]{
 return s.points.map(([t,v])=>{
  if(v===null||!s.thresholds?.length)return [t,v];
  let threshold=s.thresholds[0]!;
  // Upstream column/scatter chart color changes only above the threshold.
  for(const candidate of s.thresholds)if(v>candidate.value)threshold=candidate;
  return {value:[t,v],itemStyle:{color:threshold.color??s.color,opacity:threshold.opacity??s.opacity}};
 });
}
export function thresholdColor(value:number,thresholds:readonly import('../core/model.js').ColorThreshold[],base:string,stepped=false,opacity=1):string{
 if(!thresholds.length)return base;
 const at=(i:number)=>{const t=thresholds[i]!;const c=ecColor.parse(t.color??base);return c?[c[0]!,c[1]!,c[2]!,t.opacity??opacity]:[84,112,198,t.opacity??opacity];};
 let hi=thresholds.findIndex(t=>value<t.value);
 if(hi===-1)hi=thresholds.length;
 let v=at(Math.max(0,hi-1));
 if(!stepped&&hi>0&&hi<thresholds.length){const a=thresholds[hi-1]!,b=thresholds[hi]!,f=(value-a.value)/(b.value-a.value),w=at(hi);v=v.map((x,i)=>x+(w[i]!-x)*f);}
 return 'rgba('+v.slice(0,3).map(Math.round).join(',')+','+v[3]+')';
}
type Project=(axis:number,value:number)=>number|undefined;
function hasProjectedColors(m:ChartModel):boolean{return !!m.presentation?.lineThreshold||[...m.series,...(m.brush?.series??[])].some(s=>(s.kind==='line'||s.kind==='area')&&s.thresholds?.length);}
function continuousColor(s:Series,axis:number,project?:Project,area=false):unknown{
 const thresholds=s.thresholds??[],base=s.thresholdBase?.color??s.color??'#5470c6',nativeOpacity=s.thresholdBase?s.thresholdBase.opacity:s.opacity,opacity=area?nativeOpacity??0.7:nativeOpacity??1;
 if(!thresholds.length)return base;
 const first=thresholds[0]!.value,last=thresholds[thresholds.length-1]!.value;
 if(first===last)return thresholdColor(first,thresholds,base,false,opacity);
 const y1=project?.(axis,s.inverted?-last:last),y2=project?.(axis,s.inverted?-first:first);
 // Before first layout, use a temporary local gradient; renderer replaces it with exact axis coordinates.
 const global=Number.isFinite(y1)&&Number.isFinite(y2)&&y1!==y2;
 const values=[...thresholds].reverse();
 const stopColor=(t:typeof thresholds[number])=>{const parsed=ecColor.parse(t.color??base);return parsed?'rgba('+parsed.slice(0,3).join(',')+','+(t.opacity??opacity)+')':thresholdColor(t.value,thresholds,base,false,opacity);};
 return {type:'linear',x:0,y:global?y1:0,x2:0,y2:global?y2:1,global,colorStops:values.map(t=>({offset:(last-t.value)/(last-first),color:stopColor(t)}))};
}
function lineThresholdColor(m:ChartModel,s:Series,axis:number,project:Project|undefined,base:string|undefined,opacity:number):unknown{
 const t=m.presentation?.lineThreshold;if(!t)return base;const above=alphaColor(t.above??base??'#5470c6',opacity)!,below=alphaColor(t.below??base??'#5470c6',opacity)!;if(above===below)return above;
 const y=project?.(axis,t.value),higher=project?.(axis,t.value+Math.max(1,Math.abs(t.value)*0.000001));
 if(typeof y==='number'&&Number.isFinite(y)&&typeof higher==='number'&&Number.isFinite(higher)&&higher!==y){const top=higher<y?above:below,bottom=higher<y?below:above;return {type:'linear',x:0,y:y-1,x2:0,y2:y+1,global:true,colorStops:[{offset:0,color:top},{offset:0.5,color:top},{offset:0.5,color:bottom},{offset:1,color:bottom}]};}
 const a=m.axes[axis];let min=Infinity,max=-Infinity;for(const series of m.series)if((series.axis??m.axes[0]?.id)===(a?.id??m.axes[0]?.id))for(const [,v] of series.points)if(v!==null){min=Math.min(min,v);max=Math.max(max,v);}min=a?.min??min;max=a?.max??max;
 if(!Number.isFinite(min)||!Number.isFinite(max))return base;if(t.value<=min)return above;if(t.value>=max)return below;if(max<=min)return min>t.value?above:below;
 const offset=a?.reversed?(t.value-min)/(max-min):(max-t.value)/(max-min),top=a?.reversed?below:above,bottom=a?.reversed?above:below;
 return {type:'linear',x:0,y:0,x2:0,y2:1,global:false,colorStops:[{offset:0,color:top},{offset,color:top},{offset,color:bottom},{offset:1,color:bottom}]};
}
function legendKey(s:Series):string{return s.id;}
function legendText(s:Series,m:ChartModel):string{
 if(!s.legendValue)return s.name;
 const v=s.scalarSource===null?null:s.scalar??s.points[s.points.length-1]?.[1]??null;
 const value=v===null?null:s.inverted&&v?-v:v;
 if(m.chartKind==='radialBar'&&value!==null)return s.name+': '+formatValue(100*(value-(s.radialMin??0))/((s.radialMax??100)-(s.radialMin??0)),m.numberLocale??m.locale,s.precision)+'%';
 return s.name+': '+seriesValue(value,m.numberLocale??m.locale,s.precision,s.unit,s.durationFormatter);
}
function legendPlacement(m:ChartModel,viewport:Viewport,position:string):Options{
 const p=m.presentation?.legend,vertical=position==='left'||position==='right',x=p?.offsetX??0,y=p?.offsetY??0;
 if(!x&&!y)return {[position]:0,...(vertical?{top:'middle'}:{left:p?.align??'center'})};
 const align=p?.align??'center';
 return {...(vertical?{[position]:position==='right'?-x:x,top:Math.max(0,viewport.height/2+y),align:'auto'}:{[position]:position==='bottom'?-y:y,left:align==='left'?x:align==='right'?undefined:'center',right:align==='right'?-x:undefined,...(align==='center'&&x?{left:viewport.width/2+x-(p?.width??Math.min(240,viewport.width))/2}: {})})};
}
function legendConfig(m:ChartModel,selected?:Record<string,boolean>){
 const p=m.presentation?.legend,snapshot=callbackSnapshot(m),entries=m.series.filter(s=>{if(s.legend===false)return false;const values=s.scalar===undefined?s.points.map(x=>x[1]):[s.scalarSource===null?null:s.scalar];if(p?.nullSeries===false&&values.every(x=>x===null))return false;if(p?.zeroSeries===false&&values.length&&values.every(x=>x===0))return false;return true;}).map(legendKey);
 if(p?.inverseOrder)entries.reverse();
 if(p?.cluster===true&&m.series.some(s=>s.stack!==undefined)){const groups=new Map<string,string[]>();for(const id of entries){const s=m.series.find(s=>s.id===id)!;const key=s.stack===undefined?'single:'+id:JSON.stringify([s.axis,s.stack]);const group=groups.get(key)??[];group.push(id);groups.set(key,group);}entries.splice(0,entries.length,...[...groups.values()].flat());}
 const customIcons=!!(p?.markerHTML||p?.markerOffsetX||p?.markerOffsetY),decorated=!!(p?.labelColors?.length||p?.useSeriesColors||p?.markerColors?.length||customIcons),customMarkers=!!p?.markerColors?.length&&!customIcons;
 const markerSize=(p?.markerSize??7)*2,ox=p?.markerOffsetX??0,oy=p?.markerOffsetY??0;
 const data=decorated?entries.map(key=>{const i=m.series.findIndex(s=>s.id===key),s=m.series[i]!;const color=p?.useSeriesColors?s.color:p?.labelColors?.[i%p.labelColors.length]??p?.color;let icon:string|undefined;
  if(customIcons){let custom;try{custom=p?.markerHTML?legendGraphic(p.markerHTML(tooltipContext(m,s,undefined,snapshot))):undefined;}catch(error){console.warn('OpenCharts legend marker callback failed',error);}icon=markerSize===0?'none':legendIconUrl(custom,symbol(p?.markerShape)??'circle',markerSize,ox,oy,p?.markerColors?.[i%p.markerColors.length]??s.color,p?.markerBorderWidth??0);}
  return {name:key,icon:customIcons?icon:customMarkers?'none':undefined,textStyle:{color,...(customMarkers?{rich:{ocLegendMarker:{color:p?.markerColors?.[i%p.markerColors.length]??s.color,fontSize:(p?.markerSize??7)*2,padding:[0,4,0,0]}}}:{})}};}):entries;
 const legendData=p?.cluster===true&&p?.clusterOrientation==='vertical'&&m.series.some(s=>s.stack!==undefined)?data.flatMap((entry,i)=>{const s=m.series.find(s=>s.id===entries[i]),previous=m.series.find(s=>s.id===entries[i-1]);return i>0&&s?.stack!==undefined&&s.stack===previous?.stack&&s.axis===previous?.axis?['\n',entry]:[entry];}):data;
 const glyphs:Partial<Record<MarkerShape,string>>={circle:'●',rect:'■',diamond:'◆',triangle:'▲',line:'━',cross:'✕',plus:'+',star:'★',sparkle:'✦'};
 return {data:legendData,triggerEvent:p?.markerClick?true:undefined,tooltip:p?.hoverFormatter?{show:true,renderMode:'richText',formatter:(v:any)=>{const s=m.series.find(s=>s.id===v.name);return p.hoverFormatter!(s?.name??v.name,tooltipContext(m,s,undefined,snapshot));}}:undefined, icon:symbol(p?.markerShape),itemStyle:p?.markerBorderWidth===undefined?undefined:{borderWidth:p.markerBorderWidth}, ...(p?.single===false&&entries.length<=1?{show:false}:{}),width:p?.width,height:p?.height,itemWidth:customIcons?markerSize+2*Math.abs(ox):p?.markerSize===undefined?undefined:p.markerSize*2,itemHeight:customIcons?markerSize+2*Math.abs(oy):p?.markerSize===undefined?undefined:p.markerSize*2,selectedMode:p?.toggle===false||p?.customItems?false:'multiple',itemGap:p?.position==='left'||p?.position==='right'?p?.verticalGap??p?.gap:p?.gap,selected:Object.fromEntries(m.series.map(s=>[legendKey(s),visibleSeries(s,selected)])),formatter:(key:string)=>{const s=m.series.find(s=>s.id===key);const name=s?p?.customItems?.[m.series.indexOf(s)]:undefined;const text=s?(name??(p?.formatter?p.formatter(s.name,tooltipContext(m,s,undefined,snapshot)):legendText(s,m))):key;return customMarkers?'{ocLegendMarker|'+(glyphs[p?.markerShape??'circle']??'●')+'}'+text:text;}};
}
function callbackSnapshot(m:ChartModel):()=>TooltipGlobals{let snapshot:TooltipGlobals|undefined;return ()=>snapshot??=tooltipSnapshot(m);}
function tooltipSnapshot(m:ChartModel):TooltipGlobals{return {seriesNames:m.series.map(s=>s.name),seriesTotals:m.series.map(s=>s.scalar??s.points.reduce((sum,p)=>sum+(p[1]??0),0)),series:m.series.map(s=>s.scalar??(s.structuredPoints?s.structuredPoints.map(p=>p[1]===null?null:[...p[1]]):s.points.map(p=>p[1]))),seriesX:m.series.map(s=>s.points.map(p=>p[0])),colors:m.series.map(s=>s.color)};}
function pointMetaCopy(v:import('../core/model.js').PointMeta|undefined):import('../core/model.js').PointMeta|undefined{return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
function pointCallbackConfig(m:ChartModel):import('../core/model.js').PointCallbackConfig|undefined{if(!m.series.some(s=>s.pointAppearance))return undefined;return {series:m.series.map(s=>({name:s.name,data:s.points.map(([x,y])=>({x,y,meta:pointMetaCopy(s.pointAppearance?.[String(x)]?.meta)}))}))};}
// A callback may mutate the public compatibility context, but not a later callback's
// values. Copy each property lazily so label formatters reading names/totals do not
// copy all history arrays on every label. The original source snapshot is never exposed.
function detachedGlobals(snapshot:()=>TooltipGlobals):TooltipGlobals{
 const result={} as TooltipGlobals,keys=['seriesNames','seriesTotals','series','seriesX','colors'] as const;
 for(const key of keys)Object.defineProperty(result,key,{enumerable:true,configurable:true,get(){const value=structuredClone(snapshot()[key]);Object.defineProperty(result,key,{value,writable:true,enumerable:true,configurable:true});return value;},set(value){Object.defineProperty(result,key,{value,writable:true,enumerable:true,configurable:true});}});
 return result;
}
function tooltipContext(m:ChartModel,s:Series|undefined,t:unknown,snapshot:()=>TooltipGlobals,pointIndex?:unknown):TooltipContext{const globals=detachedGlobals(snapshot);let config:ReturnType<typeof pointCallbackConfig>,loaded=false;return {seriesIndex:s?m.series.indexOf(s):-1,dataPointIndex:s?(s.scalar!==undefined?0:labelPointIndex(s,t,pointIndex)):-1,get series(){return globals.series;},set series(v){globals.series=v;},meta:pointMetaCopy(s?.pointAppearance?.[String(t)]?.meta),w:{globals,get config(){if(!loaded){config=pointCallbackConfig(m);loaded=true;}return config;}}};}
function tooltipValue(m:ChartModel,s:Series,v:number|null,context?:()=>TooltipContext):{title:string;label:string}|undefined{
 const p=m.presentation?.tooltip,i=m.series.indexOf(s),style=atSeries(p?.valueStyles,i);
 if(p?.enabledOnSeries&&!p.enabledOnSeries.includes(i))return undefined;
 if(p?.hideEmpty&&p.shared!==false&&(v===null||v===0))return undefined;
 return {title:style?.title?style.title(s.name,context?.()):s.name,label:v===null?'N/A':style?.formatter?style.formatter(v,context?.()):p?.yFormatter?p.yFormatter(v,context?.()):seriesValue(v,m.numberLocale??m.locale,s.precision,s.unit,s.durationFormatter)};
}
function tooltipMarker(m:ChartModel,s:Series):string{const p=m.presentation?.tooltip?.marker;return p&&(p.show??true)?'{ocm'+m.series.indexOf(s)+'|●} ':'';}
function htmlTooltip(m:ChartModel):boolean{const p=m.presentation?.tooltip;return !!(p?.custom||p?.cssClass||p?.itemsDisplay!==undefined);}
function htmlText(value:string):string{return escapeTooltipText(value).replace(/\n/g,'<br>');}
function htmlColor(value:string|undefined,fallback='#5470c6'):string{const rgb=ecColor.parse(value??fallback);return rgb?'rgba('+rgb.slice(0,3).join(',')+','+(rgb[3]??1)+')':fallback;}
function customTooltip(m:ChartModel,s:Series,t:unknown,snapshot:()=>TooltipGlobals):string|undefined{const p=m.presentation?.tooltip,i=m.series.indexOf(s),fn=atSeries(p?.custom,i);if(!fn)return undefined;try{return tooltipResultHtml(fn(tooltipContext(m,s,t,snapshot)));}catch(e){console.warn('OpenCharts custom tooltip callback failed',e);return undefined;}}
function tooltipRow(m:ChartModel,s:Series,title:string,label:string):string{const text=title+': '+label;
 if(htmlTooltip(m)){const p=m.presentation?.tooltip,i=m.series.indexOf(s),color=htmlColor(s.color),rgb=ecColor.parse(color),foreground=rgb&&(rgb[0]??0)*0.299+(rgb[1]??0)*0.587+(rgb[2]??0)*0.114>150?'#111':'#fff';const background=p?.fillSeriesColor?'background-color:'+color+';color:'+foreground+';padding:2px 4px;':'';const marker=p?.marker&&(p.marker.show??true)?'<span style="color:'+htmlColor(p.marker.colors?.[i]??s.color)+';margin-right:4px">●</span>':'';return '<div class="opencharts-tooltip-row" style="display:'+(p?.itemsDisplay??'block')+';'+background+'">'+marker+'<span>'+htmlText(text)+'</span></div>';}if(!m.presentation?.tooltip?.fillSeriesColor)return tooltipMarker(m,s)+text;const prefix=m.presentation.tooltip.marker&&(m.presentation.tooltip.marker.show??true)?'● ':'';return (prefix+text).split('\n').map(line=>'{ocRow'+m.series.indexOf(s)+'|'+line+'}').join('\n');}
function tooltipAppearance(m:ChartModel):Options{
 const p=m.presentation?.tooltip,f=p?.fixed,theme=p?.theme??m.presentation?.theme?.mode;
 const position=f?.enabled?(_point:unknown,_params:unknown,_dom:unknown,_rect:unknown,size:{viewSize:number[];contentSize:number[]})=>{const right=(f.position??'topRight').endsWith('Right'),bottom=(f.position??'topRight').startsWith('bottom');return [(right?(size.viewSize[0]??0)-(size.contentSize[0]??0)-8:8)+(f.offsetX??0),(bottom?(size.viewSize[1]??0)-(size.contentSize[1]??0)-8:8)+(f.offsetY??0)];}:p?.followCursor?(point:number[],_params:unknown,_dom:unknown,_rect:unknown,size:{viewSize:number[];contentSize:number[]})=>[Math.max(0,Math.min((point[0]??0)+12,(size.viewSize[0]??0)-(size.contentSize[0]??0))),Math.max(0,Math.min((point[1]??0)+12,(size.viewSize[1]??0)-(size.contentSize[1]??0)))]:undefined;
 const rich=p?.marker&&(p.marker.show??true)||p?.fillSeriesColor?Object.fromEntries(m.series.flatMap((s,i)=>{const color=s.color??'#5470c6',rgb=ecColor.parse(color),foreground=rgb&&(rgb[0]??0)*0.299+(rgb[1]??0)*0.587+(rgb[2]??0)*0.114>150?'#111':'#fff';return [...(p?.marker&&(p.marker.show??true)?[['ocm'+i,{color:p.marker.colors?.[i]??color}]]:[]),...(p?.fillSeriesColor?[['ocRow'+i,{color:foreground,backgroundColor:color,padding:[2,4]}]]:[])];})):undefined;
 return {position,renderMode:htmlTooltip(m)?'html':'richText',className:p?.cssClass,confine:f?.enabled||p?.followCursor||htmlTooltip(m)?true:undefined,textStyle:{rich,fontFamily:p?.fontFamily,fontSize:p?.fontSize,...(theme?{color:theme==='dark'?'#fff':'#222'}:{})},...(theme?{backgroundColor:theme==='dark'?'#292929':'#fff',borderColor:theme==='dark'?'#555':'#ddd'}:{})};
}
function sampleIndex(s:Series,t:unknown):number{if(typeof t!=='number')return -1;let lo=0,hi=s.points.length;while(lo<hi){const j=(lo+hi)>>1;if(s.points[j]![0]<t)lo=j+1;else hi=j;}return s.points[lo]?.[0]===t?lo:-1;}
function rawSample(s:Series,t:unknown):number|null{const i=sampleIndex(s,t);return i<0?null:s.points[i]![1];}
function labelPointIndex(s:Series,t:unknown,i:unknown):number{return typeof i==='number'&&Number.isInteger(i)&&i>=0&&i<s.points.length&&(typeof t!=='number'||s.points[i]![0]===t)?i:sampleIndex(s,t);}
function visibleSeries(s:Series,selected?:Record<string,boolean>):boolean{return (selected?.[s.id]??!s.hiddenInitially);}
function stackKey(s:Series,m:ChartModel):string|undefined{
 if(s.stack===undefined)return undefined;
 // In percentage combo charts Apex draws bar, area and line groups in
 // separate renderer passes; bar percentages must never add to raw lines.
 if(legacyTimelineLabels(m)&&m.presentation?.stacking?.type==='100%'&&m.presentation.stacking.onlyBar===false)return JSON.stringify([s.axis??m.axes[0]?.id,s.kind,s.stack]);
 return m.axes.length===1?s.stack:JSON.stringify([s.axis??m.axes[0]?.id,s.stack]);
}
function stackGeometry(m:ChartModel,selected?:Record<string,boolean>){
 const totals=new Map<string,Map<number,number>>(),last=new Map<string,Map<number,string>>(),labelTotals=new Map<string,Map<number,number>>();
 const percent=m.presentation?.stacking?.type==='100%',roundEnds=m.presentation?.bar?.radius!==undefined&&m.presentation?.bar?.radiusWhenStacked!=='all';
 const labelKey=(s:Series)=>JSON.stringify([s.axis??null,s.stack??null]);
 const legacy=legacyTimelineLabels(m),legacyBarPercent=percent&&legacy&&m.series.some(s=>s.stack!==undefined&&s.kind==='column');
 const legacyTotals=legacyPointLabels(m)&&(legacyBarPercent||m.series.some(s=>s.dataLabels==='total'))?[] as number[]:undefined;
 const labelGroups=new Set(legacyTotals?[]:m.series.filter(s=>s.dataLabels==='total').map(labelKey));
 for(const s of m.series){
  if(!visibleSeries(s,selected))continue;
  // Legacy stackedSeriesTotals exists even for unstacked axis charts and is
  // indexed by sample ordinal across all series, not by geometry group.
  if(legacyTotals)for(let i=0;i<s.points.length;i++)legacyTotals[i]=(legacyTotals[i]??0)+(s.points[i]![1]??0);
  const key=stackKey(s,m),lk=labelKey(s),needLabels=labelGroups.has(lk);
  if(key===undefined&&!needLabels||(!percent||legacyBarPercent)&&!roundEnds&&!needLabels)continue;
  let sums=key===undefined?undefined:totals.get(key);if(percent&&!legacyBarPercent&&key!==undefined&&!sums){sums=new Map();totals.set(key,sums);}
  let labels=labelTotals.get(lk);if(needLabels&&!labels){labels=new Map();labelTotals.set(lk,labels);}
  const positive=JSON.stringify([key,false]),negative=JSON.stringify([key,true]);let previous:number|undefined;
  for(const [t,v] of s.points){
   // The former label formatter used Array.find (first value per timestamp).
   if(labels&&t!==previous)labels.set(t,(labels.get(t)??0)+(v??0));previous=t;
   if(v===null)continue;if(percent&&sums)sums.set(t,(sums.get(t)??0)+v);
   if(roundEnds&&key!==undefined&&s.kind==='column'&&v!==0){const k=v<0?negative:positive;let l=last.get(k);if(!l){l=new Map();last.set(k,l);}l.set(t,s.id);}
  }
 }
 return {
  total(s:Series,t:unknown,i?:unknown):number|null{if(legacyTotals){const index=labelPointIndex(s,t,i);return index<0?null:legacyTotals[index]??0;}return typeof t==='number'?labelTotals.get(labelKey(s))?.get(t)??0:0;},
  values(s:Series):Series{const key=stackKey(s,m);if(!percent||key===undefined||legacy&&s.kind!=='column')return s;
   // Pinned BarStacked consumes global seriesPercent, including nonbar
   // members of combo charts, by ordinal. Engine-neutral percentage stacks
   // retain their separate group/time contract.
   const sums=totals.get(key);return {...s,points:s.points.map(([t,v],i)=>{const total=legacyBarPercent?legacyTotals?.[i]??0:sums?.get(t)??0;if(v===null)return [t,null];if(!Number.isFinite(total))throw Error('Nonfinite percentage stack total');if(legacyBarPercent?total===0:total<=0)return [t,0];const plotted=legacyBarPercent?v*100/total:v/total*100;if(!Number.isFinite(plotted))throw Error('Nonfinite percentage stack value');return [t,plotted];})};},
  round(s:Series,t:number,v:number):boolean{const key=stackKey(s,m);return key===undefined||m.presentation?.bar?.radiusWhenStacked==='all'||last.get(JSON.stringify([key,v<0]))?.get(t)===s.id;}
 };
}
function sourceSeriesId(id:string):string{return id.startsWith('forecast-')?id.slice(9):id;}
function customBarsNeeded(m:ChartModel):boolean{return !!m.presentation?.bar?.hideZeroBarsWhenGrouped||m.series.some(s=>Object.values(s.pointAppearance??{}).some(d=>d.goals?.length||d.columnWidthOffset!==undefined||d.barHeightOffset!==undefined));}
function timelineTooltip(m:ChartModel,raw:unknown):string{
 const entries=(Array.isArray(raw)?raw:[raw]).filter((p:any)=>p&&typeof p.seriesId==='string'&&!p.seriesId.startsWith('brush-')) as any[];
 const p=m.presentation?.tooltip,lines:string[]=[];let globals:TooltipGlobals|undefined;const snapshot=()=>globals??=tooltipSnapshot(m);
 const eligible=entries.filter(item=>{const i=m.series.findIndex(s=>s.id===sourceSeriesId(item.seriesId));return i>=0&&(!p?.enabledOnSeries||p.enabledOnSeries.includes(i));});
 const first=eligible[0],firstValue=Array.isArray(first?.value)?first.value:first?.value?.value,t=Array.isArray(firstValue)?firstValue[0]:first?.axisValue;
 if(!first)return '';
 const source=m.series.find(s=>s.id===sourceSeriesId(first.seriesId));if(source&&p?.custom){const result=customTooltip(m,source,t,snapshot);if(result!==undefined)return result;}
 if(p?.showX!==false&&typeof t==='number'&&Number.isFinite(t)){const label=p?.xFormatter?p.xFormatter(t,tooltipContext(m,source,t,snapshot)):p?.dateFormat?formatDatePattern(t,p.dateFormat,m):m.presentation?.x?.axisType==='numeric'?formatValue(t,m.numberLocale??m.locale,m.presentation.x.decimals):timeLabel(t,{...m,locale:chartDateLocale(m)},true);lines.push(htmlTooltip(m)?'<div class="opencharts-tooltip-heading">'+htmlText(label)+'</div>':label);}
 if(p?.inverseOrder)entries.reverse();
 const seen=new Set<string>();
 for(const item of entries){
  const s=m.series.find(s=>s.id===sourceSeriesId(item.seriesId));if(!s||seen.has(s.id))continue;seen.add(s.id);
  const itemValue=Array.isArray(item.value)?item.value:item.value?.value??item.value;
  const rawValue=m.presentation?.forecast?.count||m.presentation?.stacking?.type==='100%'&&s.stack!==undefined?rawSample(s,Array.isArray(itemValue)?itemValue[0]:item.axisValue):Array.isArray(itemValue)?itemValue[1]:itemValue;
  const v=typeof rawValue==='number'&&Number.isFinite(rawValue)?(s.inverted&&rawValue?-rawValue:rawValue):null;
  const value=tooltipValue(m,s,v,()=>tooltipContext(m,s,Array.isArray(itemValue)?itemValue[0]:item.axisValue,snapshot));if(value){lines.push(tooltipRow(m,s,value.title,value.label));for(const g of s.pointAppearance?.[String(Array.isArray(itemValue)?itemValue[0]:item.axisValue)]?.goals??[])lines.push(tooltipRow(m,{...s,color:g.strokeColor??s.color},g.name??'Goal',formatValue(g.value,m.numberLocale??m.locale,s.precision)+(s.unit?' '+s.unit:'')));}
 }
 return lines.join(htmlTooltip(m)?'':'\n');
}

function legacyPieLabels(m:ChartModel):boolean{return !!m.legacyLabelRules&&(m.chartKind==='pie'||m.chartKind==='donut'||m.chartKind==='polarArea');}
function legacyTimelineLabels(m:ChartModel):boolean{const p=m.presentation;return !!m.legacyLabelRules&&(!m.chartKind||m.chartKind==='timeline')&&!p?.slope&&!p?.bar?.funnel&&(!p?.engineType||['line','area','bar','scatter'].includes(p.engineType));}
// These axis charts consume the same MIT scalar label callback, but
// specialized geometry never participates in the timeline stacking contract.
function specializedPointLabels(m:ChartModel):boolean{return !!m.legacyLabelRules&&(['heatmap','radar'].includes(m.presentation?.engineType??'')||structuredKind(m.presentation?.engineType));}
function legacyStageLabels(m:ChartModel):boolean{return !!m.legacyLabelRules&&!!(m.presentation?.slope||m.presentation?.bar?.funnel)&&(m.presentation?.dataLabels?.enabled!==undefined||m.presentation?.dataLabels?.series!==undefined||m.series.some(s=>s.dataLabels!==undefined));}
function legacyTreeLabels(m:ChartModel):boolean{return !!m.legacyLabelRules&&m.chartKind==='treemap'&&m.series.some(s=>s.scalar===undefined)&&(m.series.some(s=>s.dataLabels!==undefined)||m.presentation?.dataLabels?.series!==undefined);}
function legacyPointLabels(m:ChartModel):boolean{return legacyTimelineLabels(m)||specializedPointLabels(m)||legacyStageLabels(m)||legacyTreeLabels(m);}
function labelVisible(m:ChartModel,s:Series,circular=false):boolean{
 const config=m.presentation?.dataLabels,i=m.series.indexOf(s);
 // The MIT card supplies its own enabledOnSeries array; mergeDeep concatenates
 // the explicit Apex array. Pie's native renderer ignores enabledOnSeries.
 if(legacyPieLabels(m))return (config?.enabled??true)&&(!!config?.formatter||s.dataLabels!==false);
 if(legacyPointLabels(m))return (config?.enabled??m.series.some(x=>!!x.dataLabels))&&(!!s.dataLabels||!!config?.series?.includes(i));
 return (config?.enabled??(s.dataLabels===undefined?circular:s.dataLabels!==false))&&(!config?.series||config.series.includes(i));
}
function dataLabel(m:ChartModel,s:Series,params:any,circular=false,selected?:Record<string,boolean>,snapshot=callbackSnapshot(m),stackTotal?:(s:Series,t:unknown,i?:unknown)=>number|null):string{
 const config=m.presentation?.dataLabels;
 if(!labelVisible(m,s,circular))return '';
 if(!circular&&legacyPointLabels(m)&&s.dataLabels==='total'&&!config?.formatter&&stackTotal){return formatValue(stackTotal(s,Array.isArray(params.value)?params.value[0]:undefined,params.dataIndex),m.numberLocale??m.locale,s.precision);}
 let v=circular?s.scalar??0:Array.isArray(params.value)?params.value[1]:params.value;
 if(v===null||typeof v!=='number'||!Number.isFinite(v))return '';
 if(!circular&&m.presentation?.stacking?.type==='100%'&&s.stack!==undefined&&!(legacyTimelineLabels(m)&&s.kind==='column')){const raw=rawSample(s,params.value?.[0]);if(raw===null)return '';v=raw;}
 const context=()=>tooltipContext(m,s,Array.isArray(params.value)?params.value[0]:undefined,snapshot,params.dataIndex);
 // An explicit root formatter replaces, rather than wraps, the original
 // card's formatter. Pie.js supplies a percentage, timeline supplies its
 // engine series value (including the configured inversion).
 if(config?.formatter&&legacyPieLabels(m)){
  const total=m.series.filter(x=>visibleSeries(x,selected)).reduce((n,x)=>n+(x.scalar??0),0),percent=typeof params.percent==='number'&&Number.isFinite(params.percent)?params.percent:total>0?100*v/total:0;
  return config.formatter(percent,context());
 }
 if(config?.formatter&&legacyPointLabels(m))return config.formatter(v,context());
 if(legacyPieLabels(m)&&!config?.formatter&&s.dataLabels!=='percent'&&s.scalarSource===null)return '';
 if(circular&&s.dataLabels==='percent')v=params.percent;
 else if(!circular&&s.dataLabels==='total'){
  const t=Array.isArray(params.value)?params.value[0]:undefined;
  v=stackTotal?stackTotal(s,t,params.dataIndex)??0:m.series.filter(x=>x.stack===s.stack&&x.axis===s.axis&&visibleSeries(x,selected)).reduce((sum,x)=>sum+(rawSample(x,t)??0),0);
 }else if(s.inverted&&v)v=-v;
 return config?.formatter?config.formatter(v,context()):formatValue(v,m.numberLocale??m.locale,s.precision);
}
function axisTextStyle(t:TextStyle|undefined):Options|undefined{return t?{color:t.color,fontSize:t.size,fontFamily:t.family,fontWeight:t.weight}:undefined;}
function crosshairGradient(t:Crosshair|undefined):Options|undefined{
 const g=t?.gradient;if(!g)return;const from=ecColor.parse(g.from),to=ecColor.parse(g.to),start=g.stops[0]!,end=g.stops.at(-1)!;
 return {type:'linear',x:0,y:0,x2:0,y2:1,global:false,colorStops:g.stops.map(offset=>{const f=(offset-start)/(end-start),opacity=g.opacityFrom+(g.opacityTo-g.opacityFrom)*f;const color=from&&to?'rgba('+from.slice(0,3).map((v,i)=>Math.round(v+(to[i]!-v)*f)).join(',')+','+opacity+')':alphaColor(f<0.5?g.from:g.to,opacity);return {offset:offset/100,color};})};
}
function axisPointer(t:Crosshair|undefined,label?:PointerLabel,formatter?:(v:number)=>string):Options|undefined{
 if(!t&&!label)return undefined;
 return {show:t?.show??true,type:'line',z:t?.front===undefined?undefined:t.front?50:0,lineStyle:{...shadowOptions(t?.shadow),color:crosshairGradient(t)??(t?.bandWidth!==undefined&&t.bandWidth>1?t.fillColor??t.color:t?.color??t?.fillColor),width:t?.bandWidth??t?.width,opacity:t?.opacity,type:t?.dash?[t.dash,t.dash]:'solid'},label:label?{show:label.enabled??true,margin:label.offset===undefined?undefined:Math.max(0,3+label.offset),fontSize:label.size,fontFamily:label.family,formatter:(p:any)=>{const v=formatter?formatter(Number(p.value)):String(p.value);return label.formatter?label.formatter(v,Number(p.value)):v;}}:undefined};
}
function axisLabelRich(colors:readonly string[]|undefined):Options|undefined{return colors?.length?Object.fromEntries(colors.map((color,i)=>['ocAxis'+i,{color}])):undefined;}
function coloredAxisLabel(text:string,colors:readonly string[]|undefined,index:number):string{return colors?.length?text.split('\n').map(line=>'{ocAxis'+(Math.max(0,index||0)%colors.length)+'|'+line+'}').join('\n'):text;}
function axisLabelFormatter(format:(v:number)=>string,colors:readonly string[]|undefined,duplicates:boolean|undefined):(v:number,i:number)=>string{
 let lastIndex=-2,lastText:string|undefined;
 return (v,i)=>{const label=format(v),hide=duplicates===false&&i===lastIndex+1&&label===lastText;lastIndex=i;lastText=label;return hide?'':coloredAxisLabel(label,colors,i);};
}
function xLabel(m:ChartModel,v:number):string{
 const x=m.presentation?.x;if(x?.axisType==='numeric'){const value=formatValue(v,m.numberLocale??m.locale,x.decimals);return x.formatter?x.formatter(value,v):value;}const zone=x?.datetimeUTC===true?'UTC':x?.datetimeUTC===false?undefined:m.timeZone,local={...m,timeZone:zone};
 const span=(x?.max??m.end??0)-(x?.range!==undefined?(x.max??m.end??0)-x.range:x?.min??m.start??0),d=86400000;
 const scale:DateScale=span>730*d?'year':span>60*d?'month':span>2*d?'day':span>2*3600000?'hour':span>120000?'minute':'second';
 const patterns:Record<DateScale,string>={year:'yyyy',month:"MMM 'yy",day:'dd MMM',hour:'HH:mm',minute:'HH:mm:ss',second:'HH:mm:ss'};
 const pattern=x?.dateFormat??(x?.dateFormats?(x.dateFormats[scale]??patterns[scale]):undefined);
 const value=pattern?formatDatePattern(v,pattern,local):timeLabel(v,{...local,locale:chartDateLocale(local)});
 return x?.formatter?x.formatter(value,v):value;
}
function axisVisibility(m:ChartModel,a:Axis,selected?:Record<string,boolean>):boolean{
 if(!(a.show??!m.presentation?.minimal))return false;
 const series=m.series.filter(s=>(s.axis??m.axes[0]?.id)===a.id),visible=series.filter(s=>(selected?.[s.id]??!s.hiddenInitially));
 if(a.showAlways===false&&series.length&&!visible.length)return false;
 if(a.showForNull===false&&!(a.showAlways===true&&!visible.length)&&!visible.some(s=>s.points.some(p=>p[1]!==null)))return false;
 return true;
}
function axisOffsets(m:ChartModel,selected?:Record<string,boolean>):{offsets:number[];left:number;right:number}{
 let left=0,right=0;const offsets=m.axes.map(a=>{const side=a.opposite?'right':'left',offset=side==='right'?right:left;if(!axisVisibility(m,a,selected)||a.floating)return 0;const sameSide=m.axes.filter(b=>!!b.opposite===!!a.opposite&&axisVisibility(m,b,selected)&&!b.floating).length;const width=sameSide===1&&a.labelMinWidth===undefined?0:Math.max(a.labelMinWidth??0,Math.min(a.labelMaxWidth??160,Math.max(38,(a.labelSize??12)*4)))+12+(a.title?18:0);if(side==='right')right+=width;else left+=width;return offset;});return {offsets,left,right};
}
function titlePadding(offset:[number,number]|undefined):number[]|undefined{return offset?[Math.max(0,offset[1])*2,Math.max(0,-offset[0])*2,Math.max(0,-offset[1])*2,Math.max(0,offset[0])*2]:undefined;}
function splitArea(t:GridBands|undefined,visible:boolean):Options|undefined{return t?.colors?.length?{show:visible,areaStyle:{color:t.colors,opacity:t.opacity}}:undefined;}
function dataLabelStyle(m:ChartModel,series=0,point?:number):Options{
 const d=m.presentation?.dataLabels,b=d?.background,colors=d?.colors,colorIndex=(d?.distributed||m.presentation?.bar?.distributed)&&point!==undefined?point:series,color=colors?.length?colors[colorIndex%colors.length]:d?.color;
 return {...shadowOptions(d?.shadow,series,true),color:b?.enabled?b.color??color??m.textColor:color??m.textColor,fontSize:d?.size,fontFamily:d?.family,fontWeight:d?.weight,align:d?.anchor,offset:d&&(d.offsetX!==undefined||d.offsetY!==undefined)?[d.offsetX??0,d.offsetY??0]:undefined,...(b?.enabled?{...shadowOptions(b.shadow,series),backgroundColor:alphaColor(b.fill??'rgba(128,128,128,0.2)',b.opacity),borderRadius:b.radius,padding:b.padding,borderWidth:b.borderWidth,borderColor:b.borderColor}:{})};
}
// The same label style drives native series and attached custom-series text.
function customLabelText(m:ChartModel,i:number,j:number,text:string):Options{
 const s=dataLabelStyle(m,i,j),{color,offset,...style}=s;
 return {type:'text',silent:true,style:{...style,text,fill:color??'#333',fontSize:s.fontSize??12}};
}
function rangeTextFits(m:ChartModel,i:number,j:number,text:string,width:number,height:number):boolean{if(!m.presentation?.bar?.hideOverflowLabels)return true;const label=customLabelText(m,i,j,text),bounds=new graphic.Text({style:label.style as any}).getBoundingRect(),vertical=m.presentation.bar.labelOrientation==='vertical';return (vertical?bounds.height:bounds.width)<=width&&(vertical?bounds.width:bounds.height)<=height;}
function customPointText(m:ChartModel,i:number,j:number,text:string,x:number,y:number,inside=false):Options{
 const label=customLabelText(m,i,j,text),d=m.presentation?.dataLabels;
 return {...label,style:{...label.style as Options,x:x+(d?.offsetX??0),y:y+(d?.offsetY??0),align:d?.anchor??'center',verticalAlign:inside?'middle':'bottom'}};
}
function labeledPoints(m:ChartModel,series:number,data:unknown[]):unknown[]{const d=m.presentation?.dataLabels;if(!d?.colors?.length||!(d.distributed||m.presentation?.bar?.distributed))return data;return data.map((v,i)=>{const item=Array.isArray(v)?{value:v}:v as Options;return {...item,label:{...item.label as Options|undefined,...dataLabelStyle(m,series,i)}};});}
function annotationStyle(t:AnnotationText|undefined):Options{
 return t?{align:t.anchor,rotate:t.vertical===undefined?undefined:t.vertical?90:0,color:t.color,fontSize:t.size,fontFamily:t.family,fontWeight:t.weight,backgroundColor:t.background,borderColor:t.borderColor,borderWidth:t.borderWidth,borderRadius:t.borderRadius,padding:t.padding,offset:t.offsetX!==undefined||t.offsetY!==undefined?[t.offsetX??0,t.offsetY??0]:undefined}:{};
}
function hasSignedPercentDecorations(m:ChartModel):boolean{
 const b=m.presentation?.bar;return !!m.legacyLabelRules&&m.presentation?.stacking?.type==='100%'&&!!(b?.total?.enabled||(b?.radius??0)>0&&b?.radiusWhenStacked!=='all')&&m.series.some(s=>s.points.some(([,v])=>v!==null&&v<0));
}
function signedRadiusRoles(m:ChartModel,selected?:Record<string,boolean>){
 const n=m.series[0]?.points.length??0,firstPos=new Int32Array(n).fill(-1),lastPos=new Int32Array(n).fill(-1),firstNeg=new Int32Array(n).fill(-1),lastNeg=new Int32Array(n).fill(-1);
 for(const [i,s] of m.series.entries())if(visibleSeries(s,selected))for(const [j,[,raw]] of s.points.entries()){
  if(raw===null||raw===0)continue;const first=raw>0?firstPos:firstNeg,last=raw>0?lastPos:lastNeg;if(first[j]===-1)first[j]=i;last[j]=i;
 }
 // Helpers.createBorderRadiusArr chooses roles from raw sign, before the
 // percentage path is built. Only single or both-sign end-only cases are
 // enabled; around mode rounds the selected segment without a path flip.
 return (i:number,j:number,v:number):number|number[]=>{
  const r=m.presentation!.bar!.radius!,p=firstPos[j]!,q=lastPos[j]!,a=firstNeg[j]!,b=lastNeg[j]!;
  if(v===0||!visibleSeries(m.series[i]!,selected))return 0;
  if(p!==-1&&a!==-1){if(i!==q&&i!==b)return 0;}
  else if(p!==-1){if(i!==p&&i!==q)return 0;if(p===q)return r;}
  else if(a!==-1){if(i!==a&&i!==b)return 0;if(a===b)return r;}
  else return 0;
  return m.presentation!.bar!.radiusApplication!=='end'?r:v>0?[r,r,0,0]:[0,0,r,r];
 };
}
function signedBarTotals(m:ChartModel,selected?:Record<string,boolean>,geometry?:ReturnType<typeof stackGeometry>,signedPercent=false){
 type Total={sum:number;plotted:number;last:number};
 const groups=new Map<string,Map<number,[Total,Total]>>(),key=(s:Series)=>JSON.stringify([s.axis??null,s.stack??null]);
 if(signedPercent&&m.presentation?.bar?.total?.enabled&&geometry){
  // Bar.js computes one raw ordinal total across all bar series. DataLabels
  // emits it only on the last active bar and picks an endpoint by its raw sign.
  const active=m.series.map((s,i)=>({s,i})).filter(({s})=>visibleSeries(s,selected)),last=active.at(-1),byTime=new Map<number,Total>();
  if(last){const rendered=active.map(({s})=>geometry.values(s).points),axes=new Map(m.axes.map(a=>[a.id,a])),lastAxis=axes.get(last.s.axis??m.axes[0]!.id)!,project=(s:Series,value:number)=>{const axis=axes.get(s.axis??m.axes[0]!.id)!;if(axis===lastAxis)return value;
    const min=axis.min??0,max=axis.max??100,lo=lastAxis.min??0,hi=lastAxis.max??100;
    return lo+(value-min)/(max-min)*(hi-lo);
   };
   for(const [j,[time,v]] of last.s.points.entries()){
    let sum=0,min=Infinity,max=-Infinity;const lanes=new Map<string,[number,number]>();
    // Reference labels compare the extrema of previous paths in every
    // group in grid coordinates. Keep each stack's positive/negative
    // endpoints independent, then express them on the emitting axis.
    for(const [k,{s}] of active.entries()){sum+=s.points[j]?.[1]??0;const value=rendered[k]?.[j]?.[1]??0,key=stackKey(s,m)!,lane=lanes.get(key)??[0,0];lanes.set(key,lane);const sign=value<0?0:1,endpoint=project(s,lane[sign]+=value);min=Math.min(min,endpoint);max=Math.max(max,endpoint);}
    byTime.set(time,{sum,plotted:(v??0)<0?min:max,last:last.i});
   }
  }
  return (_s:Series,time:number,_negative:boolean)=>byTime.get(time)??{sum:0,plotted:0,last:Infinity};
 }
 if(m.presentation?.bar?.total?.enabled)for(const [i,s] of m.series.entries()){
  if(s.kind!=='column'||s.stack===undefined||!visibleSeries(s,selected))continue;
  const k=key(s);let group=groups.get(k);if(!group){group=new Map();groups.set(k,group);}
  let previous:number|undefined;const plotted=m.presentation?.stacking?.type==='100%'?geometry?.values(s).points:undefined;
  for(const [j,[time,value]] of s.points.entries()){
   if(time===previous)continue;previous=time; // first sample at a timestamp, matching rawSample
   if(value===null||value===0)continue;
   let pair=group.get(time);if(!pair){pair=[{sum:0,plotted:0,last:-1},{sum:0,plotted:0,last:-1}];group.set(time,pair);}
   const total=pair[value<0?0:1]!;total.sum+=value;total.plotted+=plotted?.[j]?.[1]??value;total.last=i;
  }
 }
 return (s:Series,time:number,negative:boolean)=>groups.get(key(s))?.get(time)?.[negative?0:1]??{sum:0,plotted:0,last:-1};
}
function stackTotalPoints(m:ChartModel,s:Series,i:number,totals:ReturnType<typeof signedBarTotals>,selected?:Record<string,boolean>):Options[]{const t=m.presentation?.bar?.total;if(!t?.enabled||s.kind!=='column'||s.stack===undefined||!visibleSeries(s,selected))return [];const snapshot=callbackSnapshot(m),signed=hasSignedPercentDecorations(m);return s.points.flatMap(([time,v])=>{if(!signed&&(v===null||v===0))return [];const negative=(v??0)<0,total=totals(s,time,negative);if(total.last>i)return [];const sum=total.sum,text=t.formatter?t.formatter(sum,tooltipContext(m,s,time,snapshot)):m.presentation?.dataLabels?.formatter?m.presentation.dataLabels.formatter(sum,tooltipContext(m,s,time,snapshot)):formatValue(sum,m.numberLocale??m.locale,s.precision);const horizontal=!!m.presentation?.bar?.horizontal,reversed=!!m.axes.find(a=>a.id===(s.axis??m.axes[0]?.id))?.reversed,lower=negative!==reversed;return [{coord:horizontal?[total.plotted,time]:[time,total.plotted],value:sum,symbol:'rect',symbolSize:1,itemStyle:{color:'transparent',borderWidth:0},label:{show:true,position:horizontal?(lower?'left':'right'):(lower?'bottom':'top'),distance:4,offset:[t.offsetX??0,t.offsetY??0],color:t.color??m.textColor,fontSize:t.size,fontFamily:t.family,fontWeight:t.weight,formatter:()=>text}}];});}
function freeTextGraphics(m:ChartModel):Options[]{return (m.presentation?.freeText??[]).map((t,i)=>({id:'opencharts-text-'+i,type:'text',x:t.x,y:t.y,silent:true,z:100,style:{text:t.text,align:t.anchor??'left',verticalAlign:'bottom',fill:t.color??m.presentation?.foreground??m.textColor??'#333',fontSize:t.size??12,fontFamily:t.family??m.presentation?.fontFamily,fontWeight:t.weight,backgroundColor:t.background,borderColor:t.borderColor,borderWidth:t.borderWidth,borderRadius:t.borderRadius,padding:t.padding}}));}
function annotationPosition(a:import('../core/model.js').Annotation):string|undefined{const p=a.labelStyle?.position;if(!p)return undefined;if(a.axis==='point')return p;if(a.end!==undefined)return p==='top'?'insideTop':p==='bottom'?'insideBottom':p==='left'?'insideLeft':'insideRight';return a.axis==='x'?(p==='top'?'end':'start'):(p==='left'?'start':'end');}
function markerOptions(m:ChartModel,s:Series,i:number,axis:number,totals:ReturnType<typeof signedBarTotals>,selected?:Record<string,boolean>):Record<string,unknown>{
 const lines:any[]=[],areas:any[]=[],points:any[]=[];
 const label=(text:string|undefined,t?:AnnotationText)=>({show:text!==undefined,formatter:()=>text??'',...annotationStyle(t)});
 if(i===0&&m.nowMarker&&m.nowMarker.timestamp>=(m.start??-Infinity)&&m.nowMarker.timestamp<=(m.end??Infinity))lines.push({xAxis:m.nowMarker.timestamp,lineStyle:{color:m.nowMarker.color??m.textColor,type:'dashed'},label:label(m.nowMarker.label??'Now')});
 for(const [annotationIndex,a] of (m.presentation?.annotations??[]).entries()){
  if(a.axis!=='point'&&annotationOverlayNeeded(a))continue;
  const target=a.axis==='point'?a.seriesIndex??(a.axisIndex===undefined?0:m.series.findIndex(x=>(x.axis===undefined?0:m.axes.findIndex(y=>y.id===x.axis))===a.axisIndex)):a.axis==='x'?0:m.series.findIndex(x=>(x.axis===undefined?0:m.axes.findIndex(y=>y.id===x.axis))===(a.axisIndex??0));
  if(i!==target)continue;
  if(a.axis==='point'&&a.axisIndex!==undefined&&a.axisIndex!==axis)throw Error('Point annotation series and yAxisIndex disagree');
  const labelOptions={...label(a.label,a.labelStyle),position:annotationPosition(a),...(a.axis==='point'&&annotationOverlayNeeded(a)?{show:false}:{})};
  const identity={name:String(a.id??'opencharts-annotation-'+annotationIndex),ocAnnotationIndex:annotationIndex};
  const key=a.axis==='x'?'xAxis':'yAxis',lineStyle={color:a.color,width:a.borderWidth,type:a.dash?[a.dash,a.dash]:'solid'};
  if(a.axis==='point'){points.push({...identity,ocAnnotationPart:'marker',coord:[a.value,a.y],symbol:symbol(a.markerShape),symbolSize:a.markerSize===undefined?undefined:a.markerSize*2,symbolOffset:a.markerOffset,itemStyle:{color:a.color??s.color,borderColor:a.markerBorder,borderWidth:a.markerBorderWidth,opacity:a.markerOpacity},label:labelOptions});if(a.image)points.push({...identity,ocAnnotationPart:'image',coord:[a.value,a.y],symbol:'image://'+a.image.path,symbolSize:[a.image.width,a.image.height],symbolOffset:[a.image.offsetX??0,a.image.offsetY??0],label:label(undefined)});if(a.customSVG){const g=a.customSVG;points.push({...identity,ocAnnotationPart:'customSVG',coord:[a.value,a.y],symbol:annotationSvgUrl(g.graphic,g.width,g.height),symbolSize:[g.width,g.height],symbolOffset:[g.offsetX+g.width/2,g.offsetY+g.height/2],label:label(undefined)});}continue;}
  if(a.end!==undefined){areas.push([{...identity,[key]:a.value,itemStyle:{color:a.fillColor??a.color??'#888888',opacity:a.opacity??0.2,borderColor:a.color,borderType:lineStyle.type,borderWidth:a.borderWidth??(a.color?1:0)},label:labelOptions},{[key]:a.end}]);}
  else lines.push({...identity,[key]:a.value,lineStyle,label:labelOptions});
 }
 for(const point of stackTotalPoints(m,s,i,totals,selected))points.push(point);
 for(const e of s.extrema??[])points.push({coord:e.point,value:e.original,label:label(formatValue(e.original,m.numberLocale??m.locale,s.precision)+(e.withTime?'\n'+extremaTimeLabel(e.point[0],m):''))});
 return {...(lines.length?{markLine:{silent:true,symbol:'none',data:lines,label:{formatter:(p:any={dataIndex:0})=>lines[p.dataIndex]?.label.formatter()??''}}}:{}),...(areas.length?{markArea:{silent:true,data:areas}}:{}),...(points.length?{markPoint:{symbol:'circle',symbolSize:8,itemStyle:{color:s.color},label:{position:'top',color:m.textColor,formatter:(p:any)=>points[p.dataIndex]?.label.formatter()??''},data:points}}:{})};
}

function pointPaint(s:Series,data:unknown[],raster?:RasterResolver):unknown[]{if(!s.pointAppearance)return data;return data.map((raw,i)=>{const t=s.points[i]?.[0],d=s.pointAppearance?.[String(t)];if(!d||d.y===null)return raw;const old=Array.isArray(raw)?{value:raw}:raw as Options,f=d.fill,kind=atSeries(f?.kind,0),base=f?.colors?.[0]??d.fillColor??s.color,opacity=atSeries(f?.opacity,0)??s.opacity,paint=kind==='gradient'&&d.gradient?gradientColor({...s,color:base,opacity},d.gradient,0):kind==='pattern'?'transparent':kind==='image'?rasterPattern(f?.image,0,raster)??base:base;return {...old,itemStyle:{...(old.itemStyle as Options|undefined),...(d.fill||d.fillColor!==undefined?{color:paint,opacity:kind==='gradient'||kind==='pattern'?1:opacity,decal:kind==='pattern'?patternDecal(f?.pattern,0,base,opacity):undefined}:{}),...(d.strokeColor!==undefined?{borderColor:d.strokeColor,borderWidth:s.width??1}:{})}};});}
function forecastBars(s:Series,data:unknown[],f:ForecastPresentation|undefined,count:number,paint:unknown,decal:Options|undefined,complex:boolean,baseOpacity?:number):unknown[]{
 if(!f?.count)return data;
 // The reference applies its trailing count against the global dataPoints
 // ordinal, not each shorter series' local length.
 const from=Math.max(0,count-f.count),alpha=f.opacity??0.5;
 return data.map((v,i)=>{if(i<from||s.points[i]?.[1]===null)return v;
  const d=Array.isArray(v)?{value:v}:v as Options,item=(d.itemStyle??{}) as Options,base=item.color??paint,rawPattern=item.decal??decal,pattern=rawPattern&&typeof rawPattern==='object'?rawPattern as Options:undefined,gradient=base&&typeof base==='object'?base as Options:undefined;
  const styled=complex&&gradient&&Array.isArray(gradient.colorStops)?{color:{...gradient,colorStops:gradient.colorStops.map((stop:Options)=>({...stop,color:typeof stop.color==='string'?alphaColor(stop.color,alpha):stop.color}))},opacity:1}:complex&&pattern?{color:base,decal:{...pattern,color:typeof pattern.color==='string'?alphaColor(pattern.color,alpha):pattern.color},opacity:1}:typeof base==='string'?{color:alphaColor(base,alpha*(typeof item.opacity==='number'?item.opacity:baseOpacity??1)),opacity:1}:{opacity:alpha};
  return {...d,itemStyle:{...item,...styled,borderColor:item.borderColor??s.strokeColor??s.color,borderWidth:f.width??s.width??1,borderType:f.dash===0?'solid':[f.dash??4,f.dash??4]}};
 });
}
// The pinned bar helper selects range colors before Fill creates gradient/pattern paint.
function complexBarPaint(m:ChartModel,s:Series,i:number,data:unknown[],base:string|undefined,opacity:number|undefined,gradient:Gradient|undefined,pattern:PatternFill|undefined):unknown[]{
 const b=m.presentation?.bar;if((!b?.distributed&&!b?.ranges?.length)||(!gradient&&!pattern))return data;
 return data.map((raw,j)=>{if(s.points[j]?.[1]==null)return raw;const d=Array.isArray(raw)?{value:raw}:raw as Options,item=(d.itemStyle??{}) as Options,k=b.distributed?j:i,color=typeof item.color==='string'?item.color:base;
 const g=gradient;
 const paint=g?gradientColor({...s,color,opacity},g,k):m.presentation?.states?statefulPattern(pattern,k,color,opacity):'transparent';
 return {...d,itemStyle:{...item,color:paint,opacity:1,...(!m.presentation?.states&&pattern?{decal:patternDecal(pattern,k,color,opacity)}:{})}};});
}
// Bar.renderSeries receives the resolved range paint as its outline as
// well as its fill. Forecast opacity subsequently changes only the fill.
function barOutlinePaint(m:ChartModel,s:Series,i:number,data:unknown[],pattern:PatternFill|undefined,opacity:number|undefined):unknown[]{
 const b=m.presentation?.bar;if(!b?.ranges?.length&&!b?.distributed)return data;
 const f=m.presentation?.forecast;if(!(s.width??0)&&!f?.count)return data;
 return data.map((raw,j)=>{const v=s.points[j]?.[1];if(v===null||v===undefined)return raw;const range=b.ranges?.filter(r=>v>=r.from&&v<=r.to).at(-1)?.color,d=Array.isArray(raw)?{value:raw}:raw as Options,item=(d.itemStyle??{}) as Options;
  if(!range&&!b.distributed)return raw;
  const borderColor=range?(pattern&&item.decal?statefulPattern(pattern,b.distributed?j:i,range,opacity):item.color??range):repeatedFillColor(m.presentation?.stroke?.colors,j)??repeatedFillColor(m.presentation?.colors,j)??s.strokeColor??s.color;
  return {...d,itemStyle:{...item,borderColor}};
 });
}
function forecastLines(m:ChartModel,series:Options[]):Options[]{const f=m.presentation?.forecast;if(!f?.count)return series;const overlays:Options[]=[];for(const [i,s] of m.series.entries()){if(s.kind!=='line'&&s.kind!=='area')continue;const base=series[i]!,data=base.data as unknown[],from=Math.max(0,data.length-f.count);if(!data.length)continue;const anchor=from>0?from-1:-1;const blank=(j:number)=>[s.points[j]![0],null];const tail=data.map((v,j)=>{if(j<from&&j!==anchor)return blank(j);if(j===anchor){const d=Array.isArray(v)?{value:v}:v as Options;return {...d,symbolSize:0,label:{show:false}};}return v;});const {markPoint,markLine,markArea,...copy}=base;overlays.push({...copy,id:'forecast-'+s.id,data:tail,lineStyle:{...(base.lineStyle as Options),width:m.presentation?.stroke?.show===false?0:f.width||(s.width??5),type:f.dash===0?'solid':[f.dash??4,f.dash??4]}});base.data=data.map((v,j)=>j>=from?blank(j):v);}return [...series,...overlays];}
function barPoints(s:Series,bar:BarPresentation|undefined,palette?:readonly string[],round?:(t:number,v:number)=>boolean,reversed=false,radiusOverride?:(index:number,v:number)=>number|number[],distributedColor?:(ordinal:number,value:number)=>string|undefined):unknown[]{
 if(!bar?.ranges?.length&&bar?.radiusApplication!=='end'&&!bar?.distributed&&!round)return thresholdData(s);
 return thresholdData(s).map((datum,i)=>{
  const v=s.points[i]![1];if(v===null)return datum;
  const color=bar?.ranges?.filter(r=>v>=r.from&&v<=r.to).at(-1)?.color??(bar?.distributed?distributedColor?.(i,v)??(palette?.length?palette[i%palette.length]:undefined):undefined);
  const r=round&&!round(s.points[i]![0],v)?0:bar?.radius??0,positive=(v>=0)!==reversed,corner=radiusOverride?radiusOverride(i,v):bar?.radiusApplication==='end'?(bar.horizontal?(positive?[0,r,r,0]:[r,0,0,r]):(positive?[r,r,0,0]:[0,0,r,r])):round?r:undefined;
  const data=Array.isArray(datum)?{value:datum}:datum as {value:unknown;itemStyle?:Record<string,unknown>};
  return {...data,itemStyle:{...data.itemStyle,...(color!==undefined?{color}:{}),...(corner!==undefined?{borderRadius:corner}:{})}};
 });
}
function circularCenter(p:{offsetX?:number;offsetY?:number}|undefined,viewport:Viewport):(number|string)[]{
 return p?.offsetX!==undefined||p?.offsetY!==undefined?[viewport.width*0.5+(p.offsetX??0),viewport.height*0.46+(p.offsetY??0)]:['50%','46%'];
}
function radialLabelStyle(l:RadialLabel|undefined,m:ChartModel){
 return {fontSize:l?.size,fontFamily:l?.family,fontWeight:l?.weight,color:l?.color??m.textColor,offsetCenter:l?.offsetY===undefined?undefined:[0,l.offsetY]};
}
function textComponents(m:ChartModel,viewport:Viewport):{titles:Options[];reserve:number}{
 const p=m.presentation,titles:Options[]=[];let reserve=0;
 const hasData=m.series.some(s=>s.scalar!==undefined||s.points.some(x=>x[1]!==null));
 const add=(t:ChartText|undefined,defaultSize:number,noData=false)=>{
  if(t?.text===undefined||!t.text.length)return;
  const align=t.align??(noData?'center':'left'),x=t.offsetX??0,y=t.offsetY??0,size=t.size??defaultSize;
  const left=align==='left'?8+x:align==='right'?viewport.width-8+x:viewport.width/2+x;
  const top=noData?(t.verticalAlign==='top'?8:t.verticalAlign==='bottom'?viewport.height-size-8:viewport.height/2-size/2)+y:reserve+8+y;
  titles.push({text:t.text,left,top,textAlign:align,padding:0,textStyle:{fontSize:size,color:t.color??m.textColor,fontFamily:t.family,fontWeight:t.weight}});
  if(!noData&&!t.floating)reserve+=size+(t.margin??6)+8;
 };
 add(p?.title,16);add(p?.subtitle,12);if(!hasData)add(p?.noData,14,true);
 return {titles,reserve};
}
function centerSettings(m:ChartModel):CenterLabels|undefined{
 return m.chartKind==='donut'?m.presentation?.pie?.labels:m.chartKind==='radialBar'?m.presentation?.radial?.labels??{show:true}:undefined;
}
function usesCenterGraphic(m:ChartModel):boolean{
 const l=centerSettings(m);
 return !!l&&(m.chartKind==='donut'||m.series.length!==1||!!l.total?.show);
}
function radialGeometry(m:ChartModel,viewport:Viewport,i:number){const r=m.presentation?.radial,track=r?.track,count=Math.max(1,m.series.length),outer=Math.min(viewport.width,viewport.height)*0.375,custom=r?.hole!==undefined||track?.margin!==undefined||r?.holeBackground!==undefined||r?.holeMargin!==undefined||r?.holeImage!==undefined,gap=track?.margin??5,available=outer*(1-(r?.hole??0.5)),ringWidth=Math.max(1,(available-gap*(count-1))/count),index=r?.inverseOrder?count-1-i:i,radius=custom?Math.max(1,outer-index*(ringWidth+gap)):75-index*(55/count),width=custom?ringWidth:Math.max(2,Math.min(14,100/count));return {radius:custom?radius:radius+'%',pixels:custom?radius:radius*Math.min(viewport.width,viewport.height)/200,width};}
function radialTrackColor(r:RadialPresentation|undefined,i:number):string{const track=r?.track,background=atSeries(track?.background,i)??'rgba(128,128,128,0.2)',rgba=ecColor.parse(background);return track?.opacity!==undefined&&rgba?'rgba('+rgba.slice(0,3).join(',')+','+track.opacity*(rgba[3]??1)+')':background;}
function customRadialTrack(r:RadialPresentation|undefined):boolean{return !!(r?.track&&(r.track.startAngle!==undefined||r.track.endAngle!==undefined||r.track.shadow?.enabled));}
function dynamicCircularGraphics(m:ChartModel):boolean{return m.chartKind==='polarArea'||usesCenterGraphic(m)||m.chartKind==='radialBar'&&(customRadialTrack(m.presentation?.radial)||!!m.presentation?.radial?.barLabels?.enabled);}
function centerGraphics(m:ChartModel,viewport:Viewport,hover?:string,selected?:Record<string,boolean>):Options[]{
 const p=m.presentation,radial=m.chartKind==='radialBar',r=p?.radial,pie=p?.pie,layout=radial?r:pie,l=centerSettings(m);
 const cx=viewport.width*0.5+(layout?.offsetX??0),cy=viewport.height*0.46+(layout?.offsetY??0),outer=Math.min(viewport.width,viewport.height)/2;
 const elements:Options[]=[];
 if(m.chartKind==='polarArea'){const polar=p?.polarArea,radius=outer*0.72,count=m.series.filter(s=>visibleSeries(s,selected)).length;for(let i=1;i<=5;i++)elements.push({id:'polar-ring-'+i,type:'circle',silent:true,z:5,shape:{cx,cy,r:radius*i/5},style:{fill:'none',stroke:polar?.ringColor??'#999',lineWidth:polar?.ringWidth??1},ignore:polar?.ringWidth===0});for(let i=0;i<m.series.length;i++){const angle=-Math.PI/2+2*Math.PI*i/Math.max(1,count),colors=polar?.spokeColors;elements.push({id:'polar-spoke-'+i,type:'line',silent:true,z:5,shape:{x1:cx,y1:cy,x2:cx+radius*Math.cos(angle),y2:cy+radius*Math.sin(angle)},style:{stroke:colors?.length?colors[i%colors.length]:'#999',lineWidth:polar?.spokeWidth??1},ignore:i>=count||polar?.spokeWidth===0});}return elements;}
 if(radial&&customRadialTrack(r))for(const [i,s] of m.series.entries()){const g=radialGeometry(m,viewport,i),w=g.width*(r?.track?.strokeRatio??1),start=((r?.track?.startAngle??r?.startAngle??0)-90)*Math.PI/180,end=((r?.track?.endAngle??r?.endAngle??360)-90)*Math.PI/180;elements.push({id:'opencharts-track-'+s.id,type:'arc',silent:true,z:1,ignore:r?.track?.show===false||!visibleSeries(s,selected)||w===0,shape:{cx,cy,r:Math.max(0,g.pixels-w/2),startAngle:start,endAngle:end,clockwise:true},style:{stroke:radialTrackColor(r,i),fill:'none',lineWidth:w,...shadowOptions(r?.track?.shadow,i)}});}
 if(radial&&r?.barLabels?.enabled){const b=r.barLabels,snapshot=callbackSnapshot(m),angle=(r.startAngle??0)*Math.PI/180;for(const [i,s] of m.series.entries()){const g=radialGeometry(m,viewport,i),radius=g.pixels-g.width/2;elements.push({id:'opencharts-bar-label-'+s.id,type:'text',silent:!b.onClick,cursor:b.onClick?'pointer':undefined,onclick:b.onClick?(event:unknown)=>{try{b.onClick!(s.name,tooltipContext(m,s,undefined,snapshot),event);}catch(error){console.error('OpenCharts radial label callback',error);}}:undefined,z:100,ignore:!visibleSeries(s,selected),x:cx+Math.sin(angle)*radius+(b.offsetX??0),y:cy-Math.cos(angle)*radius+(b.offsetY??0),rotation:-angle,style:{text:b.formatter?b.formatter(s.name,tooltipContext(m,s,undefined,snapshot)):s.name,fill:b.useSeriesColors?s.color??m.textColor??'#333':p?.foreground??m.textColor??'#333',fontSize:b.size??12,fontFamily:b.family??p?.fontFamily,fontWeight:b.weight??400,align:'right',verticalAlign:'middle'}});}}
 if(layout?.holeBackground!==undefined||radial&&r?.holeShadow?.enabled){
  const radius=radial?Math.max(0,outer*0.75*(r?.hole??0.5)-(r?.holeMargin??0)):outer*(pie?.scale??1)*(pie?.hole!==undefined?0.72*pie.hole:0.45);
  elements.push({id:'opencharts-hole',type:'circle',silent:true,z:radial&&r?.holePosition==='back'?0:radial&&r?.holePosition==='front'?3:2,shape:{cx,cy,r:radius},style:{fill:layout?.holeBackground??'transparent',...(radial?shadowOptions(r?.holeShadow):{})}});
 }
 if(radial&&r?.holeImage){const image=r.holeImage,radius=Math.max(0,outer*0.75*(r.hole??0.5)-(r.holeMargin??0)),width=image.clipped?radius*2:image.width,height=image.clipped?radius*2:image.height;if(width>0&&height>0)elements.push({id:'opencharts-hole-image',type:'image',silent:true,z:r.holePosition==='back'?1:4,style:{image:image.path,x:cx-width/2+(image.offsetX??0),y:cy-height/2+(image.offsetY??0),width,height},clipPath:image.clipped?{type:'circle',shape:{cx,cy,r:radius}}:undefined});}
 if(!usesCenterGraphic(m)||!l)return elements;
 const enabled=l.show??radial,visible=m.series.filter(s=>(selected?.[s.id]??!s.hiddenInitially));
 const values=visible.map(s=>radial?100*((s.scalar??0)-(s.radialMin??0))/((s.radialMax??100)-(s.radialMin??0)):s.scalar??0);
 const total=l.total,current=!total?.always?visible.find(s=>s.id===hover):undefined;
 let name='',value='',nameStyle=l.name,valueStyle=l.value;
 if(enabled&&current){const v=values[visible.indexOf(current)]??0;name=l.name?.formatter?l.name.formatter(current.name):current.name;value=l.value?.formatter?l.value.formatter(v):radial?formatValue(v,m.numberLocale??m.locale,current.precision)+'%':String(v);}
 else if(enabled&&total?.show){name=total.label??'Total';nameStyle={...l.name,show:total.show,size:total.size??l.name?.size,family:total.family??l.name?.family,weight:total.weight??l.name?.weight,color:total.color??l.name?.color};const context={globals:{seriesTotals:values.slice(),series:values.slice(),seriesNames:visible.map(s=>s.name)}};const sum=values.reduce((a,b)=>a+b,0);value=total.formatter?total.formatter(context):radial?formatValue(values.length?sum/values.length:0,m.numberLocale??m.locale,1)+'%':String(sum);}
 else if(enabled&&visible.length===1){const s=visible[0]!,v=values[0]??0;name=l.name?.formatter?l.name.formatter(s.name):s.name;value=l.value?.formatter?l.value.formatter(v):radial?formatValue(v,m.numberLocale??m.locale,s.precision)+'%':String(v);}
 const text=(id:string,v:string,style:RadialLabel|undefined,dy:number,size:number)=>({id,type:'text',silent:true,z:100,x:cx,y:cy+(style?.offsetY??dy),style:{text:style?.show===false?'':v,fill:style?.color??p?.foreground??m.textColor??'#333',fontSize:style?.size??size,fontFamily:style?.family??p?.fontFamily??'sans-serif',fontWeight:style?.weight??400,align:'center',verticalAlign:'middle'}});
 elements.push(text('opencharts-center-name',name,nameStyle,-10,16),text('opencharts-center-value',value,valueStyle,14,20));
 return elements;
}
function stageNames(m:ChartModel,times:readonly number[]):string[]{
 const x=m.presentation?.x,names=x?.overwriteCategories??x?.categories;
 if(names&&names.length!==times.length)throw Error('Stage category count must match history points');
 return times.map((t,i)=>names?.[i]??xLabel(m,t));
}
function slopeOptions(m:ChartModel,viewport:Viewport,selected?:Record<string,boolean>):Options{
 const p=m.presentation,x=p?.x,times=m.series[0]?.points.map(q=>q[0])??[];
 if(times.length&&(times.length<2||times.length>60||new Set(times).size!==times.length)||m.series.some(s=>s.points.length!==times.length||s.points.some((q,i)=>q[0]!==times[i])))throw Error('Slope chart requires 2–60 aligned distinct timestamps');
 const labels=stageNames(m,times),names=new Map(times.map((t,i)=>[String(t),labels[i]])),opts=toECharts({...m,presentation:{...p,slope:false}},undefined,viewport,undefined,selected),snapshot=callbackSnapshot(m),totals=stackGeometry(m,selected),legacy=legacyStageLabels(m);
 const axis=opts.xAxis as Options,grid=opts.grid as Options;
 opts.grid={...grid,left:Math.max(Number(grid.left??55),85),right:Math.max(Number(grid.right??55),85)};
 opts.xAxis={...axis,type:'category',data:times.map(String),min:undefined,max:undefined,minInterval:undefined,maxInterval:undefined,boundaryGap:false,axisLabel:{...axis.axisLabel as Options,interval:x?.allTicks?0:undefined,formatter:(v:string,i:number)=>coloredAxisLabel(names.get(v)??v,x?.labelColors,i)},axisTick:{...axis.axisTick as Options,alignWithLabel:x?.tickPlacement!=='between'}};
 opts.yAxis=(opts.yAxis as Options[]).map((a,i)=>({...a,show:m.axes[i]?.show??false}));
 opts.series=(opts.series as Options[]).map((o,i)=>{const s=m.series[i]!;const show=legacy?labelVisible(m,s):p?.dataLabels?.enabled??s.dataLabels!==false;
  return {...o,smooth:false,step:undefined,showSymbol:true,symbolSize:atSeries(p?.markerSize,i)===undefined?6:o.symbolSize,label:{...dataLabelStyle(m,i),show,formatter:(v:any)=>{const row=s.points[v.dataIndex];if(!row)return '';if(legacy)return dataLabel(m,s,{value:row,dataIndex:v.dataIndex},false,selected,snapshot,totals.total);if(row[1]===null)return '';if(p?.dataLabels?.series&&!p.dataLabels.series.includes(i))return '';const value=p?.dataLabels?.formatter?p.dataLabels.formatter(s.inverted?-row[1]:row[1],tooltipContext(m,s,row[0],snapshot)):formatValue(s.inverted?-row[1]:row[1],m.numberLocale??m.locale,s.precision);return p?.dataLabels?.formatter?value:s.name+': '+value;},position:'top'},data:s.points.map(([t,v],j)=>({value:[String(t),v],label:{position:j===0?'left':j===times.length-1?'right':'top'}}))};});
 opts.tooltip={...opts.tooltip as Options,formatter:(raw:any)=>timelineTooltip(m,(Array.isArray(raw)?raw:[raw]).map(item=>{const s=m.series.find(s=>s.id===item.seriesId),row=s?.points[item.dataIndex];return {...item,value:row??item.value};}))};
 return opts;
}
function funnelOptions(m:ChartModel,viewport:Viewport,selected?:Record<string,boolean>):Options{
 const p=m.presentation,b=p?.bar,s=m.series[0],x=p?.x,heading=textComponents(m,viewport),snapshot=callbackSnapshot(m),legend=p?.legend,pos=legend?.position??'bottom',rows=s?.points??[],labels=stageNames(m,rows.map(q=>q[0])),totals=stackGeometry(m,selected),legacy=legacyStageLabels(m);
 if(rows.length>200||rows.some(q=>q[1]!==null&&q[1]<0))throw Error('Funnel requires at most 200 nonnegative stages');
 const max=rows.reduce((n,q)=>Math.max(n,q[1]??0),0),left=pos==='left'&&legend?.show===true?120:12,right=pos==='right'&&legend?.show===true?120:12,top=heading.reserve+(pos==='top'&&legend?.show===true?40:8),bottom=pos==='bottom'&&legend?.show===true?42:8,available=Math.max(1,viewport.width-left-right),band=Math.max(1,(viewport.height-top-bottom)/Math.max(1,rows.length)),height=Math.max(1,band*parseFloat(b?.height??'70%')/100),depth=b?.funnel3d===false?0:Math.min(8,height/3),labelSpace=x?.showLabels===false?0:Math.min(140,available*0.32),width=Math.max(1,available-labelSpace-2*depth),center=left+labelSpace+width/2;
 const series=s?[{id:s.id,name:legendKey(s),type:'custom',coordinateSystem:'none',data:rows.map(q=>[q[0],q[1]]),dimensions:['time','value'],itemStyle:{color:s.color},renderItem:(params:any)=>{const j=params.dataIndex,row=rows[j];if(!row||row[1]===null)return null;const [t,v]=row,c=b?.distributed?p?.colors?.[j%(p.colors?.length??1)]??s.color??'#5470c6':s.color??'#5470c6',w=max>0?width*v/max:0,y=top+band*j+(band-height)/2,x0=center-w/2,x1=center+w/2,children:Options[]=[];
  if(w>0){children.push({type:'rect',shape:{x:x0,y,width:w,height,r:Math.min(b?.radius??0,w/2,height/2)},style:{fill:c,stroke:s.strokeColor,lineWidth:p?.stroke?.show===false?0:s.width??0,opacity:s.opacity,...shadowOptions(p?.shadow)}});if(depth){children.push({type:'polygon',shape:{points:[[x0,y],[x1,y],[x1+depth,y-depth],[x0+depth,y-depth]]},style:{fill:blendColor(c,255,0.22),opacity:s.opacity}},{type:'polygon',shape:{points:[[x1,y],[x1+depth,y-depth],[x1+depth,y+height-depth],[x1,y+height]]},style:{fill:blendColor(c,0,0.25),opacity:s.opacity}});}}
  if(x?.showLabels!==false)children.push({type:'text',silent:true,style:{x:left,y:y+height/2,text:labels[j],width:Math.max(1,labelSpace-6),overflow:'truncate',verticalAlign:'middle',fill:x?.labelColors?.[j%(x.labelColors?.length??1)]??x?.labelColor??m.textColor,fontSize:x?.labelSize??12,fontFamily:x?.labelFamily,fontWeight:x?.labelWeight}});
  const value=legacy?dataLabel(m,s,{value:row,dataIndex:j},false,selected,snapshot,totals.total):(p?.dataLabels?.enabled??s.dataLabels!==false)&&(!p?.dataLabels?.series||p.dataLabels.series.includes(0))?(p?.dataLabels?.formatter?p.dataLabels.formatter(v,tooltipContext(m,s,t,snapshot)):formatValue(v,m.numberLocale??m.locale,s.precision)):'';
  if(value){const text=customLabelText(m,0,j,value);children.push({...text,style:{...text.style as Options,x:center+(p?.dataLabels?.offsetX??0),y:y+height/2+(p?.dataLabels?.offsetY??0),align:p?.dataLabels?.anchor??'center',verticalAlign:'middle'}});}
  return {type:'group',children};}}]:[];
 return {title:heading.titles,graphic:[...freeTextGraphics(m),...freeImageGraphics(m)],animation:p?.animations??false,animationDuration:p?.animationDuration,backgroundColor:p?.background,textStyle:{color:p?.foreground??m.textColor,fontFamily:p?.fontFamily},legend:{show:legend?.show??false,...legendPlacement(m,viewport,pos),orient:pos==='left'||pos==='right'?'vertical':'horizontal',...legendConfig(m,selected)},tooltip:{show:p?.tooltip?.show??true,trigger:'item',...tooltipAppearance(m),formatter:(raw:any)=>timelineTooltip(m,raw)},series};
}
function structuredOverviewSeries(m:ChartModel,domain:{min:number;max:number},viewport:Viewport):Options[]{
 const b=m.brush!,a=b.layout?.axis,structured=b.structured!;
 const child:ChartModel={...m,brush:undefined,header:undefined,nowMarker:undefined,chartKind:'timeline',legacyLabelRules:false,series:b.series.map(s=>({...s,axis:'overview',hiddenInitially:false,dataLabels:undefined})),axes:[{...a,id:'overview'}],start:domain.min,end:domain.max,textColor:b.layout?.foreground??m.textColor,presentation:{...structured,stroke:b.paint?.stroke,shadow:b.paint?.shadow,dataLabels:b.layout?.dataLabels??{enabled:false},markers:b.layout?.markers,markerSize:b.layout?.markerSize,x:b.layout?.x,foreground:b.layout?.foreground,fontFamily:b.layout?.fontFamily,legend:{show:false},tooltip:{show:false},animations:false}};
 const opts=structuredOptions(child,{width:viewport.width,height:b.height});
 return (opts.series as Options[]).slice(0,b.series.length).map((s,i)=>({...s,id:'brush-'+b.series[i]!.id,name:'brush-'+b.series[i]!.id,xAxisIndex:1,yAxisIndex:m.axes.length,silent:true,tooltip:{show:false},animation:false}));
}
function structuredOptions(m:ChartModel,viewport:Viewport,selected?:Record<string,boolean>):Options{
 const p=m.presentation,kind=p?.engineType;if(!structuredKind(kind))throw Error('Invalid structured chart');
 const visible=m.series.filter(s=>visibleSeries(s,selected)),laneIndices=new Map(visible.map((s,i)=>[s.id,i]));
 const labelTotals=stackGeometry(m,selected),rangeBar=kind==='rangeBar',rangeArea=kind==='rangeArea',horizontal=rangeBar&&!!p?.bar?.horizontal,opts=toECharts({...m,presentation:{...p,engineType:'line',bar:rangeBar?undefined:p?.bar,zoom:p?.zoom?{...p.zoom,autoScaleY:false}:undefined}},undefined,viewport,undefined,selected),snapshot=callbackSnapshot(m),fields=structuredFields[kind],seriesBase=opts.series as Options[];
 let zmax=0,maxSamples=1;for(const s of m.series){maxSamples=Math.max(maxSamples,s.structuredPoints?.length??0);if(kind==='bubble')for(const [,v] of s.structuredPoints??[])if(v)zmax=Math.max(zmax,v[1]!);}
 if(logYGesture(m)){const d=logGestureDomain(m,selected);if(d)Object.assign((opts.yAxis as Options[])[0]!,{type:d.max-d.min<=5?'value':'log',min:d.min,max:d.max});if(tupleNiceLogGesture(m))Object.assign((opts.yAxis as Options[])[0]!,fullTupleGestureAxes(m,selected,viewport.height)[0]);}
 if(tupleResolvedGesture(m))fullTupleGestureAxes(m,selected,viewport.height).forEach((a,i)=>Object.assign((opts.yAxis as Options[])[i]!,a));
 // The scalar scaffolding cannot infer the structured single-axis array
 // callback contract. Rebuild the public native zoom components for tuples.
 if(p?.zoom?.enabled&&!horizontal)opts.dataZoom=zoomComponents({...m,presentation:{...p,zoom:{...p.zoom,autoScaleY:false}}},p.legend?.position??'bottom');
 const rowKey=(s:Series,t:number)=>p?.bar?.rangeGroupRows?String(t):s.id+':'+t;
 if(horizontal){const names=new Map<string,string>(),members=new Map<number,Series[]>();for(const s of m.series)for(const [t] of s.structuredPoints??[]){let group=members.get(t);if(!group){group=[];members.set(t,group);}group.push(s);}for(const t of [...members.keys()].sort((a,b)=>a-b))for(const s of members.get(t)!){names.set(rowKey(s,t),p?.bar?.rangeGroupRows||m.series.length===1?xLabel(m,t):s.name+' · '+xLabel(m,t));}const valueAxis=(opts.yAxis as Options[])[0]!,time=opts.xAxis as Options;opts.xAxis={...valueAxis,position:valueAxis.position==='right'?'top':'bottom'};opts.yAxis={type:'category',position:'left',inverse:true,data:[...names.keys()],axisLabel:{...time.axisLabel as Options,formatter:(key:string)=>names.get(key)??key},axisLine:time.axisLine,axisTick:time.axisTick};opts.grid={...opts.grid as Options,left:Math.max(120,Number((opts.grid as Options).left??0))};}
 const colors=(i:number,up:boolean)=>atSeries(up?p?.candlestick?.upward:p?.candlestick?.downward,i)??(up?'#00B746':'#EF403C');
 const series=m.series.map((s,i)=>{const rows=s.structuredPoints??[],base=seriesBase[i]!,axis=base.yAxisIndex,border=s.strokeColor??'#333',stroke=p?.stroke?.show===false?0:s.width??(rangeBar?0:1),up=colors(i,true),down=colors(i,false),ohlc=p?.candlestick?.mode==='ohlc';
  const native=kind==='candlestick'&&!ohlc&&m.series.length===1,scatter=kind==='bubble',dimensions=['time',...(native?['open','close','low','high']:fields.map(x=>x.toLowerCase()))];
  const data=rows.map(([t,v])=>{const values=!v?[t,...fields.map(()=>null)]:native?[t,v[0],v[3],v[2],v[1]]:[t,...v];return horizontal?[...values,rowKey(s,t)]:values;});
  const label=(j:number,value:number)=>dataLabel(m,s,{value:[s.points[j]?.[0],value],dataIndex:j},false,selected,snapshot,labelTotals.total),rangeLabel=(j:number,v:readonly number[])=>{if(!labelVisible(m,s))return '';if(p?.dataLabels?.formatter)return p.dataLabels.formatter([...v],tooltipContext(m,s,s.points[j]?.[0],snapshot,j));if(s.dataLabels==='total')return label(j,v[1]!);return v.map(n=>formatValue(n,m.numberLocale??m.locale,s.precision)).join(' – ');};
  const common={id:s.id,name:legendKey(s),z:s.zIndex,yAxisIndex:horizontal?0:axis,dimensions:horizontal?[...dimensions,{name:'row',type:'ordinal'}]:dimensions,encode:horizontal?{x:[1,2],y:3}:{x:0,y:scatter?1:fields.map((_,i)=>i+1)},data,legendHoverLink:p?.legend?.highlight,animation:p?.animations??false};
  if(native)return {...common,type:'candlestick',layout:'horizontal',large:false,markPoint:labelVisible(m,s)?{silent:true,tooltip:{show:false},symbol:'rect',symbolSize:1,itemStyle:{color:'transparent',borderWidth:0},data:rows.flatMap(([t,v],j)=>v?[{coord:[t,v[3]],value:v[3],label:{show:true,...dataLabelStyle(m,i,j),position:'top',formatter:()=>label(j,v[3]!)}}]:[])}:{data:[]},itemStyle:{color:up,color0:down,borderColor:p?.candlestick?.wickFill===false?border:up,borderColor0:p?.candlestick?.wickFill===false?border:down,borderColorDoji:p?.candlestick?.wickFill===false?border:up,borderWidth:stroke,opacity:s.opacity}};
  if(scatter){const min=p?.bubble?.minRadius??3,max=Math.max(min,p?.bubble?.maxRadius??25);return {...common,type:'scatter',symbol:'circle',symbolSize:(v:number[])=>{const radius=p?.bubble?.scale===false?Math.min(max,Math.max(min,10)):min+(max-min)*Math.sqrt(zmax>0?Math.max(0,Math.min(1,(Number.isFinite(v[2])?v[2]!:0)/zmax)):0);return radius*2;},itemStyle:{color:s.color,opacity:s.opacity??0.7,borderColor:s.strokeColor,borderWidth:p?.stroke?.show===false?0:p?.stroke?.width===undefined?undefined:s.width},label:{show:labelVisible(m,s),...dataLabelStyle(m,i),position:'inside',formatter:(v:any)=>dataLabel(m,s,{...v,value:[v.value?.[0],v.value?.[2]]},false,selected,snapshot,labelTotals.total)}};}
  if(rangeBar||rangeArea){const bar=p?.bar,baseColor=s.color??'#5470c6',lineColor=s.strokeColor??baseColor,interactive=rangeBar&&!!(p?.states||p?.events?.dataPointSelection),laneCount=rangeBar&&bar?.rangeOverlap===false&&(!horizontal||bar.rangeGroupRows)?Math.max(1,visible.length):1,laneIndex=laneCount===1?0:laneIndices.get(s.id)??0,percent=parseFloat((horizontal?bar?.height:bar?.width)??(bar?.dumbbell?'2%':'70%'))/100;
   return {...common,type:'custom',clip:true,itemStyle:{color:baseColor},...(interactive?{selectedMode:p?.states?.multiple?'multiple':'single'}:{}),renderItem:(params:any,api:any)=>{const row=rows[params.dataIndex],v=row?.[1];if(!row||!v)return null;const t=row[0],lo=v[0]!,hi=v[1]!,at=(value:number,time=t)=>horizontal?api.coord([value,rowKey(s,time)]):api.coord([time,value]),a=at(lo),b=at(hi),line=(a:number[],b:number[],color=lineColor)=>({type:'line',shape:{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style:{stroke:color,lineWidth:stroke,opacity:s.opacity}});
    if(rangeArea){const j=params.dataIndex,prev=rows[j-1],children:Options[]=prev?.[1]?[{type:'polygon',shape:{points:[at(prev[1][0]!,prev[0]),a,b,at(prev[1][1]!,prev[0])]},style:{fill:baseColor,opacity:s.opacity??0.3}},line(at(prev[1][0]!,prev[0]),a),line(at(prev[1][1]!,prev[0]),b)]:[line(a,b)];if(labelVisible(m,s))for(const [value,xy] of [[lo,a],[hi,b]] as const){const text=label(j,value);if(text)children.push(customPointText(m,i,j,text,xy[0],xy[1]));}return children.length===1?children[0]:{type:'group',children};}
    const band=horizontal?Math.abs(api.size?.([0,1])?.[1]??(viewport.height-60)/Math.max(1,maxSamples)):Math.max(2,(viewport.width-130)/Math.max(1,maxSamples)),width=Math.max(1,Math.min(80,band*percent/laneCount)),shift=(laneIndex-(laneCount-1)/2)*width,A=horizontal?[a[0],a[1]+shift]:[a[0]+shift,a[1]],B=horizontal?[b[0],b[1]+shift]:[b[0]+shift,b[1]];
    const r=bar?.radius??0,positive=horizontal?B[0]>=A[0]:B[1]<=A[1],corner=bar?.radiusApplication==='end'?(horizontal?(positive?[0,r,r,0]:[r,0,0,r]):(positive?[r,r,0,0]:[0,0,r,r])):r,shape=horizontal?{x:Math.min(A[0]!,B[0]!),y:A[1]!-width/2,width:Math.max(1,Math.abs(A[0]!-B[0]!)),height:width,r:corner}:{x:A[0]!-width/2,y:Math.min(A[1]!,B[1]!),width,height:Math.max(1,Math.abs(A[1]!-B[1]!)),r:corner};const rect:Options={type:'rect',shape,style:{fill:baseColor,stroke:lineColor,lineWidth:stroke,opacity:s.opacity}},text=rangeLabel(params.dataIndex,v);if(interactive){const paint=(filter:StateFilter)=>({style:{fill:filteredColor(baseColor,filter),stroke:filteredColor(lineColor,filter),lineWidth:stroke,opacity:s.opacity}});rect.emphasis=paint(p?.states?.hover??'lighten');rect.select=paint(p?.states?.active??'darken');}if(text&&rangeTextFits(m,i,params.dataIndex,text,shape.width,shape.height)){rect.textContent=customLabelText(m,i,params.dataIndex,text);const terminal=hi<0?A:B,origin=hi<0?B:A,end=horizontal?(terminal[0]!>=origin[0]!?'insideRight':'insideLeft'):(terminal[1]!<=origin[1]!?'insideTop':'insideBottom'),start=horizontal?(end==='insideRight'?'insideLeft':'insideRight'):(end==='insideTop'?'insideBottom':'insideTop');rect.textConfig={position:bar?.labelPosition==='top'?end:bar?.labelPosition==='bottom'?start:'inside',offset:[p?.dataLabels?.offsetX??0,p?.dataLabels?.offsetY??0],rotation:bar?.labelOrientation==='vertical'?Math.PI/2:0};}
    // Dumbbells are thin range bodies with two independently colored
    // round goal markers. Marker size is the stroke diameter, not lane width.
    if(bar?.dumbbell){const colors=bar.dumbbellColors?.[i],radius=(atSeries(p?.markerSize,i)||2)/2,dot=(xy:number[],fill:string)=>({type:'circle',shape:{cx:xy[0],cy:xy[1],r:radius},style:{fill},...(interactive?{emphasis:{style:{fill:filteredColor(fill,p?.states?.hover??'lighten')}},select:{style:{fill:filteredColor(fill,p?.states?.active??'darken')}}}:{})});return {type:'group',children:[rect,dot(A,colors?.[0]??baseColor),dot(B,colors?.[1]??baseColor)]};}return rect;
   }};}
  // OHLC and split-color boxes use public native custom-series geometry. Both
  // preserve every supplied dimension and native axis coordinate conversion.
  const laneCount=Math.max(1,visible.length),laneIndex=laneIndices.get(s.id)??0,width=Math.max(2,Math.min(30,(viewport.width-130)/Math.max(1,maxSamples*laneCount)*0.65)),shift=(laneIndex-(laneCount-1)/2)*width;
  return {...common,type:'custom',clip:true,itemStyle:{color:s.color},renderItem:(params:any,api:any)=>{const row=rows[params.dataIndex],v=row?.[1];if(!row||!v)return null;const t=row[0],at=(y:number)=>api.coord([t,y]),x=at(v[0]!)[0]+shift,w=width/2,y=(n:number)=>at(v[n]!)[1],color=kind==='candlestick'?(v[3]!>=v[0]!?up:down):border;
   const line=(x1:number,y1:number,x2:number,y2:number,c=color)=>({type:'line',shape:{x1,y1,x2,y2},style:{stroke:c,lineWidth:stroke||1,opacity:s.opacity}});
   if(kind==='candlestick'){const wick=p?.candlestick?.wickFill===false?border:color,children:Options[]=ohlc?[line(x,y(1),x,y(2),wick),line(x-w,y(0),x,y(0),color),line(x,y(3),x+w,y(3),color)]:[line(x,y(1),x,y(2),wick),{type:'rect',shape:{x:x-w,y:Math.min(y(0),y(3)),width,height:Math.max(1,Math.abs(y(0)-y(3)))},style:{fill:color,stroke:wick,lineWidth:stroke,opacity:s.opacity}}],text=label(params.dataIndex,v[3]!);if(text)children.push(customPointText(m,i,params.dataIndex,text,x,y(3)));return {type:'group',children};}
   const rect=(a:number,b:number,fill:string)=>({type:'rect',shape:{x:x-w,y:Math.min(y(a),y(b)),width:width,height:Math.max(1,Math.abs(y(a)-y(b)))},style:{fill,stroke:border,lineWidth:stroke,opacity:s.opacity}});
   const children:Options[]=[line(x,y(0),x,y(1)),line(x,y(3),x,y(4)),line(x-w/2,y(0),x+w/2,y(0)),line(x-w/2,y(4),x+w/2,y(4)),rect(1,2,atSeries(p?.boxPlot?.lower,i)??'#008FFB'),rect(2,3,atSeries(p?.boxPlot?.upper,i)??'#00E396'),line(x-w,y(2),x+w,y(2))],text=label(params.dataIndex,v[2]!);if(text)children.push(customPointText(m,i,params.dataIndex,text,x,y(2)));return {type:'group',children};}};
 });
 const tooltip=(raw:unknown)=>{const entries=(Array.isArray(raw)?raw:[raw]).filter((v:any)=>v&&typeof v.seriesId==='string') as any[],lines:string[]=[];if(p?.tooltip?.inverseOrder)entries.reverse();
  for(const item of entries){const s=m.series.find(s=>s.id===item.seriesId),i=s?m.series.indexOf(s):-1;if(!s||p?.tooltip?.enabledOnSeries&&!p.tooltip.enabledOnSeries.includes(i))continue;const row=s.structuredPoints?.[item.dataIndex];if(!row||!row[1])continue;const t=row[0],v=row[1],ctx=()=>tooltipContext(m,s,t,snapshot);
   if(p?.tooltip?.custom){const result=customTooltip(m,s,t,snapshot);if(result!==undefined)return result;}
   if(!lines.length&&p?.tooltip?.showX!==false){const label=p?.tooltip?.xFormatter?p.tooltip.xFormatter(t,ctx()):p?.tooltip?.dateFormat?formatDatePattern(t,p.tooltip.dateFormat,m):xLabel(m,t);lines.push(htmlTooltip(m)?'<div class="opencharts-tooltip-heading">'+htmlText(label)+'</div>':label);}
   for(const [k,value] of v.entries()){const z=kind==='bubble'&&k===1,title=z?p?.tooltip?.zTitle??'Z':fields[k]!,label=z?p?.tooltip?.zFormatter?p.tooltip.zFormatter(value,ctx()):formatValue(value,m.numberLocale??m.locale,s.precision):tooltipValue(m,s,value,ctx)?.label;if(label!==undefined)lines.push(tooltipRow(m,s,s.name+' · '+title,label));}
  }return lines.join(htmlTooltip(m)?'':'\n');
 };
 return {...opts,series:[...series,...seriesBase.slice(m.series.length)],tooltip:{...opts.tooltip as Options,trigger:'item',formatter:tooltip}};
}
function treemapOptions(m:ChartModel,viewport:Viewport,selectedNodes?:ReadonlySet<string>):Options{
 const p=m.presentation,t=p?.treemap,heading=textComponents(m,viewport),snapshot=callbackSnapshot(m),grouped=m.series.some(s=>s.scalar===undefined),g=t?.seriesTitle,totals=stackGeometry(m),native=legacyTreeLabels(m);
 const ranges=m.series.map(s=>({min:Infinity,max:-Infinity})),global={min:Infinity,max:-Infinity};let count=0;
 for(const [i,s] of m.series.entries())for(const v of grouped?s.points.map(q=>q[1]):[s.scalar??0]){if(v===null)continue;if(++count>5000)throw Error('Treemap limit exceeded: use group_by');if(!Number.isFinite(v))throw Error('Treemap requires finite values');for(const r of [ranges[i]!,global]){r.min=Math.min(r.min,v);r.max=Math.max(r.max,v);}}
 const signed=global.min<0||!!t?.ranges?.some(r=>r.from<=0),palette=themePalette(p??{},Math.max(m.series.length,...m.series.map(s=>s.points.length)))??m.series.map(s=>s.color??'#5470c6');
 const paint=(s:Series,i:number,v:number,k?:number)=>{const bounds=ranges[i]!,range=t?.ranges?.filter(r=>v>=r.from&&v<=r.to).at(-1),min=range?.from??(t?.min===undefined?bounds.min:Math.min(t.min,global.min)),max=range?.to??(t?.min===undefined?bounds.max:Math.max(t.max??global.max,global.max)),total=Math.abs(min)+Math.abs(max),fraction=total>0&&Number.isFinite(total)?v/total:0,base=range?.color??((t?.inverse||t?.distributed)&&k!==undefined?palette[k%palette.length]:s.color)??'#5470c6',intensity=t?.intensity??0.5;
  // Signed shading follows the reference's separate negative/positive branches; geometry is always absolute.
  const shade=signed?(t?.reverseNegative?(fraction<0?fraction:1-fraction)*intensity*1.25:fraction<=0?1-(1+fraction)*intensity:(1-fraction)*intensity):(1-fraction)*intensity*1.25,amount=Math.max(-1,Math.min(1,(p?.theme?.mode==='dark'?-1:1)*shade));return {color:t?.shades===false?base:blendColor(base,amount<0?0:255,Math.abs(amount)),foreground:range?.foreground};};
 const scalarScale=m.series.reduce((max,s)=>Math.max(max,Math.abs(s.scalar??0)),1),scalarTotal=m.series.reduce((sum,s)=>sum+Math.abs(s.scalar??0)/scalarScale,0);
 const node=(s:Series,i:number,v:number,k?:number)=>{const c=paint(s,i,v,k),label=dataLabelStyle(m,i,k??i),name=k===undefined?s.name:timeLabel(s.points[k]![0],m,true),id=k===undefined?s.id:s.id+'-point-'+k,active=selectedNodes?.has(id),filter=active?p?.states?.active??'darken':undefined,ink=filter?filteredColor(c.color,filter):c.color,border=t?.fillStroke?c.color:p?.stroke?.colors?.[i]??'#fff',outline=filter?filteredColor(border,filter):border,hover=p?.states||p?.events?.dataPointSelection?active?filter:p?.states?.hover??'lighten':undefined;return {id,ocSeriesId:s.id,ocPoint:k,name,value:Math.abs(v),ocSignedValue:v,emphasis:hover?{itemStyle:{color:filteredColor(c.color,hover),borderColor:filteredColor(border,hover)}}:undefined,itemStyle:{color:ink,borderRadius:t?.radius??0,borderColor:outline,borderWidth:p?.stroke?.show===false?0:atSeries(p?.stroke?.width,i)??1,opacity:s.opacity},label:{...label,color:c.foreground??label.color,show:native?labelVisible(m,s):(p?.dataLabels?.enabled??s.dataLabels!==false)&&(!p?.dataLabels?.series||p.dataLabels.series.includes(i)),overflow:'truncate'}};};
 const data=m.series.flatMap<Options>((s,i)=>{if(!grouped)return [node(s,i,s.scalar??0)];const children=s.points.flatMap(([ts,v],k)=>v===null||v===0?[]:[node(s,i,v,k)]);return children.length?[{id:'group-'+s.id,name:s.name,children,itemStyle:{borderColor:g?.borderColor??s.color,borderWidth:g?.borderWidth??1,borderRadius:g?.borderRadius??0,gapWidth:1},upperLabel:{show:g?.show??true,formatter:()=>s.name,height:(g?.size??12)+8+(g?.padding?.[0]??0)+(g?.padding?.[2]??0)+Math.abs(g?.offsetY??0),fontSize:g?.size,fontFamily:g?.family,fontWeight:g?.weight,color:g?.color??m.textColor,backgroundColor:g?.background,borderColor:g?.borderColor,borderWidth:g?.borderWidth,borderRadius:g?.borderRadius,padding:[(g?.padding?.[0]??0)+Math.max(0,g?.offsetY??0),(g?.padding?.[1]??0)+Math.max(0,-(g?.offsetX??0)),(g?.padding?.[2]??0)+Math.max(0,-(g?.offsetY??0)),(g?.padding?.[3]??0)+Math.max(0,g?.offsetX??0)],overflow:'truncate'}}]:[];});
 const lookup=(raw:any)=>{const s=m.series.find(s=>s.id===(raw?.data?.ocSeriesId??raw?.data?.id)),k=raw?.data?.ocPoint;return {s,k,t:s&&Number.isInteger(k)?s.points[k]?.[0]:undefined};};
 return {title:heading.titles,graphic:[...freeTextGraphics(m),...freeImageGraphics(m)],backgroundColor:p?.background,textStyle:{color:p?.foreground??m.textColor,fontFamily:p?.fontFamily},animation:p?.animations??false,animationDuration:p?.animationDuration,tooltip:{show:p?.tooltip?.show??true,trigger:'item',...tooltipAppearance(m),formatter:(raw:any)=>{const {s,t,k}=lookup(raw);if(!s)return '';const i=m.series.indexOf(s);if(p?.tooltip?.enabledOnSeries&&!p.tooltip.enabledOnSeries.includes(i))return '';if(p?.tooltip?.custom){const result=customTooltip(m,s,t,snapshot);if(result!==undefined)return result;}const value=tooltipValue(m,s,k===undefined?s.scalar??0:s.points[k]?.[1]??null,()=>tooltipContext(m,s,t,snapshot));return value?tooltipRow(m,s,value.title,value.label):'';}},
 series:[{id:'opencharts-treemap',type:'treemap',left:8,right:8,top:heading.reserve+8,bottom:8,roam:false,nodeClick:false,breadcrumb:{show:false},sort:false,visibleMin:0,leafDepth:grouped?2:1,upperLabel:{show:false},label:{show:true,formatter:(v:any)=>{const {s,t,k}=lookup(v);if(!s)return grouped?String(v?.name??v?.data?.name??''):'';const value=grouped?dataLabel(m,s,{value:[t,s.points[k]?.[1]],dataIndex:k},false,undefined,snapshot,totals.total):dataLabel(m,s,{...v,percent:scalarTotal>0?100*(Math.abs(s.scalar??0)/scalarScale)/scalarTotal:0},true,undefined,snapshot);return p?.dataLabels?.formatter||s.dataLabels!==undefined?value:(grouped?v.data.name:s.name)+(value?'\n'+value:'');},overflow:'truncate'},labelLayout:t?.format==='scale'?(v:any)=>({fontSize:Math.max(8,Math.min(p?.dataLabels?.size??14,Math.floor(Math.min(v.rect?.width??30,v.rect?.height??30)/3)))}):undefined,itemStyle:{gapWidth:1},data}]};
}
// ECharts' native percent field is rounded and adjusted to sum to 100.
// Legacy callbacks require the unrounded numerical share; compute it once
// per visible-set change, not separately for each label.
function pieLabelFormatter(m:ChartModel,selected?:Record<string,boolean>){
 const snapshot=callbackSnapshot(m),byId=new Map(m.series.map(s=>[s.id,s])),visible=m.series.filter(s=>visibleSeries(s,selected));
 let scale=1,total=visible.reduce((sum,s)=>sum+(s.scalar??0),0);
 if(!Number.isFinite(total)){scale=visible.reduce((max,s)=>Math.max(max,s.scalar??0),1);total=visible.reduce((sum,s)=>sum+(s.scalar??0)/scale,0);}
 return (params:any)=>{const s=byId.get(params.name);if(!s)return '';const percent=total>0&&visibleSeries(s,selected)?100*((s.scalar??0)/scale)/total:0;return dataLabel(m,s,legacyPieLabels(m)?{...params,percent}:params,true,selected,snapshot);};
}
function circularOptions(m:ChartModel,viewport:Viewport,hover?:string,selected?:Record<string,boolean>,raster?:RasterResolver,radialSelected?:ReadonlySet<string>):Options{
 const p=m.presentation,legend=p?.legend,pos=legend?.position??'bottom',vertical=pos==='left'||pos==='right';
 const legendOptions={show:legend?.show??true,...legendPlacement(m,viewport,pos),orient:vertical?'vertical':'horizontal',...legendConfig(m,selected),textStyle:{color:legend?.color??p?.foreground??m.textColor,fontSize:legend?.fontSize,fontFamily:legend?.fontFamily??p?.fontFamily,fontWeight:legend?.fontWeight}};
 // The pinned card passes normalized percentage to Radial.fillPath and
 // raw scalar to Pie.fillPath. Its color callback uses strict > and does
 // not consume threshold opacity; Fill.js applies authored fill colors first.
 const color=(s:Series)=>{const explicit=repeatedFillColor(p?.fill?.colors,m.series.indexOf(s));if(explicit!==undefined)return explicit;if(!s.thresholds?.length)return s.color;const value=m.chartKind==='radialBar'?100*((s.scalar??0)-(s.radialMin??0))/((s.radialMax??100)-(s.radialMin??0)):s.scalar??0;let threshold=s.thresholds[0]!;for(const candidate of s.thresholds)if(value>candidate.value)threshold=candidate;return threshold.color??s.color;};
 const circularFill=(s:Series,i:number)=>{const base=color(s),kind=fillKind(m,i);if(kind==='image')return rasterPattern(p?.fill?.image,i,raster)??base;if(kind==='pattern')return p?.states||m.chartKind==='radialBar'?statefulPattern(p?.fill?.pattern,i,base,atSeries(p?.fill?.opacity,i)??s.opacity):'transparent';if(kind!=='gradient'||!p?.gradient)return base;const radial=m.chartKind==='radialBar'?undefined:{x:viewport.width*0.5+(p?.pie?.offsetX??0),y:viewport.height*0.46+(p?.pie?.offsetY??0),r:Math.min(viewport.width,viewport.height)*0.36*(p?.pie?.scale??1)};return gradientColor({...s,color:base,opacity:atSeries(p?.fill?.opacity,i)??s.opacity},p.gradient,i,radial);};
 const circleTooltip=(s:Series)=>{const p=m.presentation?.tooltip,i=m.series.indexOf(s);if(p?.enabledOnSeries&&!p.enabledOnSeries.includes(i))return '';let globals:TooltipGlobals|undefined;const snapshot=()=>globals??=tooltipSnapshot(m);if(p?.custom){const result=customTooltip(m,s,undefined,snapshot);if(result!==undefined)return result;}const v=tooltipValue(m,s,s.scalarSource===null?null:s.scalar??0,()=>tooltipContext(m,s,undefined,snapshot));return v?tooltipRow(m,s,v.title,v.label):'';};
 const headings=textComponents(m,viewport);
 const common={title:headings.titles,graphic:[...centerGraphics(m,viewport,hover,selected),...freeTextGraphics(m),...freeImageGraphics(m)],...animationDelay(m),animation:p?.animations??false,animationDuration:p?.animationDuration,animationDurationUpdate:p?.updateAnimationEnabled===false?0:p?.updateAnimationDuration??(p?.updateAnimationEnabled===true?350:undefined),backgroundColor:p?.background,textStyle:{color:p?.foreground??m.textColor,fontFamily:p?.fontFamily},legend:legendOptions,tooltip:{show:p?.tooltip?.show??true,trigger:'item',renderMode:'richText',...tooltipAppearance(m)}};
 if(m.chartKind==='radialBar'){
  // Concentric native gauges share the same center, with individual percent scales.
  const count=Math.max(1,m.series.length),r=p?.radial,track=r?.track;
  return {...common,series:m.series.map((s,i)=>{
   const min=s.radialMin??0,max=s.radialMax??100,value=s.scalar??0,percent=100*(value-min)/(max-min);
   const {radius,width}=radialGeometry(m,viewport,i),trackColor=radialTrackColor(r,i),basePaint=circularFill(s,i),active=radialSelected?.has(s.id)&&p?.states?.active!==undefined&&p.states.active!=='none',paint=active?filteredPaint(basePaint,p.states!.active):basePaint,hoverPaint=p?.states?active?paint:filteredPaint(basePaint,p.states.hover??'lighten'):undefined;
   const labels=r?.labels,valueLabel=labels?.value,nameLabel=labels?.name;
   const showValue=!usesCenterGraphic(m)&&labels?.show!==false&&(valueLabel?.show??count===1),showName=!usesCenterGraphic(m)&&labels?.show!==false&&(nameLabel?.show??count===1);
   return {id:s.id,name:legendKey(s),type:'gauge',legendHoverLink:legend?.highlight,radius,center:circularCenter(r,viewport),startAngle:90-(r?.startAngle??0),endAngle:90-(r?.endAngle??360),min:0,max:100,axisLine:{show:customRadialTrack(r)?false:track?.show??true,lineStyle:{width:width*(track?.strokeRatio??1),color:[[1,trackColor]]}},progress:{show:true,width,roundCap:p?.stroke?.cap!=='butt',clip:true,itemStyle:{...shadowOptions(p?.shadow,i),color:paint,opacity:fillKind(m,i)==='gradient'||fillKind(m,i)==='pattern'?1:atSeries(p?.fill?.opacity,i)??s.opacity}},...(p?.states?{emphasis:{itemStyle:{color:hoverPaint}},select:{itemStyle:{color:paint}}}:{}),pointer:{show:false},axisTick:{show:false},splitLine:{show:false},axisLabel:{show:false},title:{show:showName,...radialLabelStyle(nameLabel,m),offsetCenter:[0,nameLabel?.offsetY??-14]},detail:{show:showValue,formatter:()=>valueLabel?.formatter?valueLabel.formatter(percent):formatValue(percent,m.numberLocale??m.locale,s.precision)+'%',...radialLabelStyle(valueLabel,m),...(labels?{offsetCenter:[0,valueLabel?.offsetY??14]}:{})},data:[{name:showName?(nameLabel?.formatter?nameLabel.formatter(s.name):s.name):legendKey(s),value:Math.max(0,Math.min(100,percent))}],tooltip:{formatter:()=>circleTooltip(s)}};
  })};
 }
 const pie=p?.pie,outerRadius=72*(pie?.scale??1),pieLabelLayout=pie?.labelOffset===undefined?undefined:(params:{labelRect:{x:number;y:number;width:number;height:number}})=>{const cx=viewport.width*0.5+(pie.offsetX??0),cy=viewport.height*0.46+(pie.offsetY??0),rect=params.labelRect,x=rect.x+rect.width/2,y=rect.y+rect.height/2,dx=x-cx,dy=y-cy,length=Math.hypot(dx,dy);if(length<1e-6)return {};const outer=Math.min(viewport.width,viewport.height)*outerRadius/200,inner=m.chartKind==='donut'?(pie.hole!==undefined?outer*pie.hole:Math.min(viewport.width,viewport.height)*45*(pie.scale??1)/200):0,radius=(m.chartKind==='donut'?(outer+inner)/2:outer/1.25)+(pie.labelOffset??0);return {x:cx+radius*dx/length+(p?.dataLabels?.offsetX??0),y:cy+radius*dy/length+(p?.dataLabels?.offsetY??0),align:'center',verticalAlign:'middle'};};
 const data=m.series.map((s,i)=>({name:legendKey(s),value:s.scalar??0,...stateOptions(m,s,circularFill(s,i),undefined,undefined,p?.stroke?.colors?.[i]??(p?.stroke?'#fff':undefined)),label:{...dataLabelStyle(m,m.series.indexOf(s),m.series.indexOf(s)),show:labelVisible(m,s,true)},itemStyle:{...shadowOptions(p?.shadow,m.series.indexOf(s)),color:circularFill(s,i),borderWidth:p?.stroke?p.stroke.show===false?0:atSeries(p.stroke.width,i)??3:undefined,borderColor:p?.stroke?p.stroke.colors?.[i]??'#fff':undefined,borderType:p?.stroke?atSeries(p.stroke.dash,i)||'solid':undefined,borderCap:p?.stroke?.cap,decal:fillKind(m,m.series.indexOf(s))==='pattern'&&!p?.states?patternDecal(p?.fill?.pattern,m.series.indexOf(s),color(s),atSeries(p?.fill?.opacity,m.series.indexOf(s))??s.opacity):undefined,opacity:fillKind(m,m.series.indexOf(s))==='gradient'||fillKind(m,m.series.indexOf(s))==='pattern'?1:atSeries(p?.fill?.opacity,m.series.indexOf(s))??s.opacity}}));
 return {...common,series:[{id:'circular',type:'pie',roseType:m.chartKind==='polarArea'?'area':undefined,minAngle:m.chartKind==='polarArea'?0:undefined,legendHoverLink:legend?.highlight,radius:m.chartKind==='donut'?[(pie?.hole!==undefined?outerRadius*pie.hole:45*(pie?.scale??1))+'%',outerRadius+'%']:outerRadius+'%',center:circularCenter(pie,viewport),startAngle:pie?.startAngle===undefined&&pie?.endAngle===undefined?undefined:90-(pie.startAngle??0),endAngle:pie?.startAngle===undefined&&pie?.endAngle===undefined?undefined:90-(pie.endAngle??360),selectedMode:p?.states?.active!==undefined||p?.states?.multiple!==undefined||p?.events?.dataPointSelection?(p.states?.multiple?'multiple':'single'):pie?.expand===undefined?undefined:pie.expand?'single':false,selectedOffset:pie?.expand?10:undefined,minShowLabelAngle:pie?.minLabelAngle,stillShowZeroSum:false,label:{show:p?.dataLabels?.enabled??true,...dataLabelStyle(m),position:pieLabelLayout?'inside':undefined,formatter:pieLabelFormatter(m,selected)},labelLayout:pieLabelLayout,labelLine:pieLabelLayout?{show:false}:undefined,data,tooltip:{formatter:(p:any)=>{const s=m.series.find(s=>s.id===p.name);return s?circleTooltip(s):'';}}}]};
}

function mergeResponsive<T>(base:T,override:T):T{
 if(override===undefined)return base;
 if(override===null||typeof override!=='object'||Array.isArray(override))return override;
 const result:Record<string,unknown>={...(base&&typeof base==='object'&&!Array.isArray(base)?base:{})};
 for(const [key,value] of Object.entries(override))if(value!==undefined)result[key]=mergeResponsive(result[key],value);
 return result as T;
}
export function responsivePresentation(p:ChartModel['presentation'],width:number):ChartModel['presentation']{
 if(!p?.responsive?.length)return p;
 let result={...p};
 for(const r of p.responsive)if(width<r.breakpoint){
  const q=r.options;result=r.complete?{...q,minimal:p.minimal,responsive:p.responsive}:mergeResponsive(result,q);
 }
 return result;
}
export function responsiveModel(m:ChartModel,width:number):ChartModel{
 const p=m.presentation,matching=p?.responsive?.filter(r=>width<r.breakpoint).at(-1);if(!matching)return m;
 const presentation=responsivePresentation(p,width),palette=themePalette(presentation??{},m.series.length),stroke=presentation?.stroke;
 // A complete raw responsive Y axis is normalized to an array upstream and
 // replaces the prior array, including its omitted styles and bounds.
 // Rebuild bindings by the same named/positional mapping as the initial load.
 const replaceAxes=matching.complete&&matching.axes!==undefined;
 const axes:readonly Axis[]=replaceAxes?matching.axes!.map((a,i)=>({...a,id:'legacy-'+i})):matching.axes?m.axes.map((axis,i)=>{const a=matching.axes?.[i]??{},next={...axis,...Object.fromEntries(Object.entries(a).filter(([,v])=>v!==undefined))};if(a.min!==undefined)next.minFormatter=undefined;if(a.max!==undefined)next.maxFormatter=undefined;if(a.minFormatter!==undefined)next.min=undefined;if(a.maxFormatter!==undefined)next.max=undefined;return next;}):m.axes;
 const bindings=replaceAxes?mapLegacyAxes(axes,m.series.map(s=>s.name)):undefined;
 const series=m.series.map((s,i)=>{const base=s.responsiveBase,axis=bindings?axes[bindings[i]??0]?.id:s.axis,kind=matching.seriesKind??s.kind,opacity=matching.seriesKind?s.opacity??1:s.opacity,projection=s.responsiveRows?.find(r=>r.breakpoint===matching.breakpoint),points=projection?.points??s.points,structuredPoints=projection?projection.structuredPoints:s.structuredPoints;if(!base)return axis===s.axis&&kind===s.kind&&!projection?s:{...s,axis,kind,opacity,points,structuredPoints};return {...s,axis,kind,opacity,points,structuredPoints,color:presentation?.seriesAppearance?.[i]?.color??palette?.[i%palette.length]??base.color,curve:atSeries(stroke?.curve,i)??base.curve??'smooth',strokeColor:stroke?.colors?.[i],strokeCap:stroke?.cap,width:stroke?.show===false?0:atSeries(stroke?.width,i)??base.width,dash:atSeries(stroke?.dash,i)??base.dash};});
 const brush=replaceAxes&&m.brush?{...m.brush,series:m.brush.series.map(s=>({...s,axis:axes[0]?.id}))}:m.brush;
 return {...m,presentation,axes,series,brush};
}
// ECharts merges explicitly undefined style values over some engine defaults.
 // Omit absent fields rather than overriding defaults, particularly numeric geometry.
 function omitUndefined<T>(value:T):T{
  if(Array.isArray(value))return value.map(v=>omitUndefined(v)) as T;
  if(value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype){
   return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>[k,omitUndefined(v)])) as T;
  }
  return value;
 }
function needsRangeBrush(m:ChartModel):boolean{const p=m.presentation;return !m.brush&&!!(p?.selection?.enabled||p?.zoom?.enabled&&(p.zoom.area||p.zoom.tools?.zoom||p.zoom.initialMode==='zoom'));}
function brushType(axis:'x'|'y'|'xy'):'lineX'|'lineY'|'rect'{return axis==='x'?'lineX':axis==='y'?'lineY':'rect';}
function seriesDash(s:Series):number[]|'solid'{return typeof s.dash==='number'?s.dash>0?[s.dash,s.dash]:'solid':s.dash?[...s.dash]:'solid';}
function brushStyle(s:RangeStyle|undefined,selection:boolean):Options{return {color:alphaColor(s?.fill??(selection?'#24292e':'#90caf9'),s?.fillOpacity??(selection?0.1:0.4)),borderColor:alphaColor(s?.stroke??(selection?'#24292e':'#0d47a1'),s?.strokeOpacity??0.4),borderWidth:s?.strokeWidth??1,borderType:s?.dash?[s.dash,s.dash]:selection?'dashed':'solid'};}
function brushArea(r:RangeSelection,axis:'x'|'y'|'xy'):Options|undefined{const x=r.xaxis,y=r.yaxis;const a=x?[x.min,x.max]:undefined,b=y?[y.min,y.max]:undefined;const coordRange=axis==='x'?a:axis==='y'?b:a&&b?[a,b]:undefined;return coordRange?{brushType:brushType(axis),xAxisIndex:0,yAxisIndex:0,coordRange}:undefined;}
function brushRange(a:any):RangeSelection|undefined{const r=a?.coordRange,parse=(v:any):NumericRange|undefined=>Array.isArray(v)&&v.length===2&&v.every(x=>typeof x==='number'&&Number.isFinite(x))&&v[0]!==v[1]?{min:Math.min(...v),max:Math.max(...v)}:undefined;
 if(a?.brushType==='lineX'){const xaxis=parse(r);return xaxis?{xaxis}:undefined;}if(a?.brushType==='lineY'){const yaxis=parse(r);return yaxis?{yaxis}:undefined;}if(a?.brushType==='rect'){const xaxis=parse(r?.[0]),yaxis=parse(r?.[1]);return xaxis&&yaxis?{xaxis,yaxis}:undefined;}return undefined;}
function zoomAxes(m:ChartModel):('x'|'y')[]{
 const z=m.presentation?.zoom;if(!z?.enabled)return [];
 return z.axisType==='y'?['y']:z.axisType==='xy'?['x','y']:['x'];
}
function logYZoom(m:ChartModel):boolean{return m.axes.length===1&&!!m.axes[0]?.log&&zoomAxes(m).includes('y');}
function logYGesture(m:ChartModel):boolean{return logYZoom(m)||m.axes.length===1&&!!m.axes[0]?.log&&!!m.presentation?.selection?.enabled&&m.presentation.selection.axisType!=='x';}
function logGestureDomain(m:ChartModel,selected?:Record<string,boolean>):NumericRange|undefined{
 if(!logYGesture(m))return;const a=m.axes[0]!,kind=m.presentation?.engineType;let min=Infinity,max=-Infinity;for(const s of m.series)if(visibleSeries(s,selected)){if(structuredKind(kind)&&s.structuredPoints?.length){const rows=s.structuredPoints,extent=structuredWindowExtent(kind,rows,rows[0]![0],rows[rows.length-1]![0]);if(extent){min=Math.min(min,extent[0]);max=Math.max(max,extent[1]);}}else for(const [,v] of s.points)if(v!==null){min=Math.min(min,v);max=Math.max(max,v);}}
 min=a.min??min;max=a.max??max;return Number.isFinite(min)&&Number.isFinite(max)&&min>0&&max>min?{min,max}:undefined;
}
function logGestureAxisType(m:ChartModel,selected?:Record<string,boolean>):'log'|'value'{const d=logGestureDomain(m,selected);return d&&d.max-d.min<=5?'value':'log';}
function arrayYZoom(m:ChartModel):boolean{return (m.axes.length>1||logYZoom(m)||structuredKind(m.presentation?.engineType))&&zoomAxes(m).includes('y');}
function zoomTargets(m:ChartModel):{axis:'x'|'y';index:number;id:string}[]{return (arrayYZoom(m)?(['x','y'] as const):zoomAxes(m)).flatMap(axis=>Array.from({length:axis==='y'&&arrayYZoom(m)?m.axes.length:1},(_,index)=>({axis,index,id:'opencharts-zoom-'+axis+(index?'-'+index:'')})));}
function zoomComponents(m:ChartModel,legendPosition:string):Options[]{
 const z=m.presentation?.zoom;if(!z?.enabled)return [];
 return zoomTargets(m).flatMap(({axis,index:i,id})=>{
  const index=axis==='x'?{xAxisIndex:0}:{yAxisIndex:i},multi=arrayYZoom(m);
  const filterMode=axis==='x'&&z.autoScaleY&&!manualScalarMultiAxisAllowed(m)?'filter':'none';
  return [{id,type:'inside',...index,filterMode,zoomOnMouseWheel:multi?false:z.wheel??true,moveOnMouseMove:multi?axis==='x'&&z.pan:z.pan},...(z.slider&&(!multi||axis==='x')?[{id:'opencharts-slider-'+axis,type:'slider',...index,filterMode,...(axis==='x'?{bottom:legendPosition==='bottom'&&m.presentation?.legend?.show!==false?30:0,height:18}:{right:0,width:18})}]:[])];
 });
}
function radarOptions(m:ChartModel,viewport:Viewport,selected?:Record<string,boolean>,raster?:RasterResolver):Options{
 const p=m.presentation,r=p?.radar,x=p?.x,axis=m.axes[0],legend=p?.legend,pos=legend?.position??'bottom',heading=textComponents(m,viewport),snapshot=callbackSnapshot(m),labelTotals=stackGeometry(m,selected);
 // Radar vertices represent synchronized time samples; mismatched or null
 // samples cannot be silently turned into zeroes or interpolated readings.
 const times=m.series[0]?.points.map(q=>q[0])??[];if(times.length&&(times.length<3||times.length>60||new Set(times).size!==times.length||m.series.some(s=>s.points.length!==times.length||s.points.some((q,i)=>q[0]!==times[i]||q[1]===null))))throw Error('Radar requires 3–60 aligned non-null time samples; use group_by');
 if(!times.length&&m.series.some(s=>s.points.length))throw Error('Radar requires aligned time samples');
 const names=x?.overwriteCategories??x?.categories??p?.circularLabels;if(names&&names.length!==times.length)throw Error('Radar categories must match aligned time samples');
 const labels=times.map((t,i)=>names?.[i]??xLabel(m,t)),cx=viewport.width/2+(r?.offsetX??0),cy=viewport.height*0.46+(r?.offsetY??0),radius=r?.size??Math.min(viewport.width,viewport.height)*0.34;
 let lo=Infinity,hi=-Infinity;for(const s of m.series)for(const [,v] of s.points)if(v!==null){lo=Math.min(lo,v);hi=Math.max(hi,v);}const min=axis?.min??Math.min(0,Number.isFinite(lo)?lo:0),max=axis?.max??Math.max(0,Number.isFinite(hi)?hi:1);const upper=max>min?max:min+1;
 // For an explicit, evenly divisible step the radial lattice and native
 // indicator scale must have the same number of intervals. Other step/tick
 // conflicts need the upstream scale-selection algorithm, not a guessed grid.
 let rings=Math.min(100,axis?.ticks??5);
 if(axis?.interval!==undefined){const count=(upper-min)/axis.interval,n=Math.round(count);if(!Number.isFinite(count)||n<1||n>100||Math.abs(count-n)>1e-8||axis.ticks!==undefined&&axis.ticks!==n)throw Error('Unsupported radar stepSize: requires 1–100 evenly divisible intervals and compatible tickAmount');rings=n;}
 const graphic:Options[]=[...freeTextGraphics(m),...freeImageGraphics(m)],coord=(i:number,d:number)=>[cx+d*Math.cos(Math.PI/2-2*Math.PI*i/times.length),cy-d*Math.sin(Math.PI/2-2*Math.PI*i/times.length)];
 // Native radar handles polygon areas and data shapes. Independent overlay
 // outlines support cycling ring widths and connector colors.
 if(times.length){for(let i=1;i<=rings;i++){const colors=r?.strokeColors,widths=r?.strokeWidths,w=widths?.length?widths[(i-1)%widths.length]!:1;graphic.push({id:'radar-ring-'+i,type:'polygon',silent:true,z:1,shape:{points:times.map((_,j)=>coord(j,radius*(rings-i+1)/rings))},style:{fill:'none',stroke:colors?.length?colors[(i-1)%colors.length]:'#ddd',lineWidth:w},ignore:w===0});}
 for(let i=0;i<times.length;i++){const colors=r?.connectorColors,[x2,y2]=coord(i,radius);graphic.push({id:'radar-spoke-'+i,type:'line',silent:true,z:1,shape:{x1:cx,y1:cy,x2,y2},style:{stroke:colors?.length?colors[i%colors.length]:'#ddd',lineWidth:1}});}
 // The pinned radar draws numerical labels on the first spoke, outside
 // to inside, rather than reversing data or repeating labels on every spoke.
 if(axis?.show!==false&&axis?.labelVisible!==false)for(let i=0;i<=rings;i++){const value=i===rings?min:upper-(upper-min)*i/rings,[x,y]=coord(0,radius*(rings-i)/rings),text=axis?.formatter?axis.formatter(value,i):formatValue(value,m.numberLocale??m.locale,axis?.decimals),colors=axis?.labelColors;graphic.push({id:'radar-axis-label-'+i,type:'text',silent:true,z:20,style:{x:x!+(axis?.labelOffset?.[0]??0),y:y!+(axis?.labelOffset?.[1]??6),text,align:'center',verticalAlign:'middle',fill:colors?.length?colors[i%colors.length]:axis?.labelColor??p?.foreground??m.textColor??'#333',fontSize:axis?.labelSize??11,fontFamily:axis?.labelFamily??p?.fontFamily,fontWeight:axis?.labelWeight}});}}
 const series=m.series.map((s,i)=>{const kind=fillKind(m,i),color=atSeries(p?.fill?.colors,i)??s.color,opacity=atSeries(p?.fill?.opacity,i)??s.opacity??0.2,paint=kind==='gradient'&&p?.gradient?gradientColor({...s,color,opacity},p.gradient,i):kind==='pattern'?statefulPattern(p?.fill?.pattern,i,color,opacity):kind==='image'?rasterPattern(p?.fill?.image,i,raster)??color:color;return {id:s.id,name:legendKey(s),type:'radar',z:s.zIndex,legendHoverLink:legend?.highlight,symbol:symbol(atSeries(p?.markers?.shape,i))??'circle',symbolSize:(atSeries(p?.markerSize,i)??3)*2,itemStyle:{color:atSeries(p?.markers?.colors,i)??s.color,borderColor:atSeries(p?.markers?.borderColors,i),borderWidth:atSeries(p?.markers?.borderWidth,i),opacity:atSeries(p?.markers?.opacity,i)??s.opacity},lineStyle:{color:s.strokeColor??s.color,width:s.width??2,type:seriesDash(s),cap:s.strokeCap,...shadowOptions(p?.shadow,i)},areaStyle:{color:paint,opacity:kind==='gradient'||kind==='pattern'?1:opacity,...shadowOptions(p?.shadow,i)},label:{show:labelVisible(m,s),...dataLabelStyle(m,i),position:'top',formatter:(v:any)=>{const j=v.dimensionIndex;if(!Number.isInteger(j)||!s.points[j])return '';return dataLabel(m,s,{value:s.points[j],dataIndex:j},false,selected,snapshot,labelTotals.total);}},data:times.length?[{name:legendKey(s),value:s.points.map(q=>q[1])}]:[]};});
 return {title:heading.titles,graphic,animation:p?.animations??false,animationDuration:p?.animationDuration,backgroundColor:p?.background,textStyle:{color:p?.foreground??m.textColor,fontFamily:p?.fontFamily},
 legend:{show:legend?.show??true,...legendPlacement(m,viewport,pos),orient:pos==='left'||pos==='right'?'vertical':'horizontal',...legendConfig(m,selected),textStyle:{color:legend?.color??p?.foreground??m.textColor,fontSize:legend?.fontSize,fontFamily:legend?.fontFamily??p?.fontFamily,fontWeight:legend?.fontWeight}},
 radar:{center:[cx,cy],radius,clockwise:true,startAngle:90,shape:'polygon',splitNumber:rings,indicator:labels.map((name,i)=>({name,min,max:upper,color:x?.labelColors?.length?x.labelColors[i%x.labelColors.length]:x?.labelColor})),axisName:{show:x?.showLabels??true,fontSize:x?.labelSize,fontFamily:x?.labelFamily,fontWeight:x?.labelWeight,color:x?.labelColor??m.textColor},axisLine:{show:false},axisTick:{show:false},axisLabel:{show:false},splitLine:{show:false},splitArea:{show:!!r?.fillColors?.length,areaStyle:{color:r?.fillColors}}},
 tooltip:{show:p?.tooltip?.show??true,trigger:'item',...tooltipAppearance(m),formatter:(raw:any)=>{const s=m.series.find(s=>s.id===raw?.seriesId||s.id===raw?.name);if(!s)return '';const i=m.series.indexOf(s);if(p?.tooltip?.enabledOnSeries&&!p.tooltip.enabledOnSeries.includes(i))return '';if(p?.tooltip?.custom){const result=customTooltip(m,s,undefined,snapshot);if(result!==undefined)return result;}return s.points.flatMap(([t,v],i)=>{const q=tooltipValue(m,s,s.inverted&&v!==null?-v:v,()=>tooltipContext(m,s,t,snapshot));return q?[tooltipRow(m,s,labels[i]??q.title,q.label)]:[];}).join(htmlTooltip(m)?'':'\n');}},series};
}
function heatmapOptions(m:ChartModel,viewport:Viewport,selected?:Record<string,boolean>):Options{
 const p=m.presentation,h=p?.heatmap,legend=p?.legend,g=p?.grid,x=p?.x,y=m.axes[0],heading=textComponents(m,viewport),position=legend?.position??'bottom',vertical=position==='left'||position==='right',snapshot=callbackSnapshot(m),labelTotals=stackGeometry(m,selected);
 // Keep source point indexes, even for null cells. Category columns are the
 // sorted union of actual timestamps; no interpolation or synthetic readings.
 const times=new Set<number>(),global={min:Infinity,max:-Infinity},rows=m.series.map(()=>({min:Infinity,max:-Infinity})),columns=new Map<number,{min:number;max:number}>();
 let cells=0;for(const [i,s] of m.series.entries())for(const [t,v] of s.points){times.add(t);if(++cells>50000||times.size>5000)throw Error('Heatmap limit exceeded: use group_by to reduce history');if(v===null)continue;const col=columns.get(t)??{min:Infinity,max:-Infinity};for(const range of [global,rows[i]!,col]){range.min=Math.min(range.min,v);range.max=Math.max(range.max,v);}columns.set(t,col);}
 const categories=[...times].sort((a,b)=>a-b).map(String),categoryNames=x?.overwriteCategories??x?.categories;if(categoryNames&&categoryNames.length!==categories.length)throw Error('Heatmap categories must match timestamp columns');const categoryLabels=new Map(categories.map((t,i)=>[t,categoryNames?.[i]??xLabel(m,Number(t))]));const pad=g?.padding,margin=(n:number,v:number|undefined)=>Math.max(0,n+(v??0));
 const namedRanges=!!h?.ranges?.some(r=>r.name!==undefined),rangeLegend=namedRanges&&legend?.show!==false;
 const categoryGroup=x?.categoryGroups,groupStyle=categoryGroup?.style,groupHeight=categoryGroup?(groupStyle?.size??12)+12:0,topAxis=x?.position==='top',grid={left:margin(position==='left'?160:110,pad?.left),right:margin(position==='right'?120:20,pad?.right),top:margin((position==='top'?45:15)+heading.reserve+(topAxis?groupHeight+24:0),pad?.top),bottom:margin((position==='bottom'&&legend?.show!==false?55:30)+(rangeLegend?32:0)+(topAxis?0:groupHeight),pad?.bottom)};
 const groupGraphics:Options[]=[];if(categoryGroup){if(categoryGroup.groups.reduce((n,g)=>n+g.cols,0)!==categories.length)throw Error('Heatmap xaxis.group column count must match timestamps');const cell=Math.max(0,viewport.width-grid.left-grid.right)/Math.max(1,categories.length),y=topAxis?grid.top-24-groupHeight:viewport.height-grid.bottom+24;let first=0;for(const [i,g] of categoryGroup.groups.entries()){const left=grid.left+cell*first,width=cell*g.cols,color=groupStyle?.colors?.[i%(groupStyle.colors?.length??1)]??groupStyle?.color??p?.foreground??m.textColor??'#333';groupGraphics.push({id:'opencharts-xgroup-'+i,type:'text',silent:true,z:10,style:{x:left+width/2,y:y+groupHeight/2,text:g.title,align:'center',verticalAlign:'middle',fill:color,fontSize:groupStyle?.size??12,fontFamily:groupStyle?.family??p?.fontFamily,fontWeight:groupStyle?.weight,width:Math.max(1,width-8),overflow:'truncate'}});groupGraphics.push({id:'opencharts-xgroup-rule-'+i,type:'line',silent:true,z:10,shape:{x1:left+2,y1:topAxis?y+groupHeight:y,x2:left+width-2,y2:topAxis?y+groupHeight:y},style:{stroke:color,lineWidth:1}});first+=g.cols;}}
 const chartBounds=(i:number,t:number)=>{const r=h?.inverse?columns.get(t)??global:h?.distributed?rows[i]!:global;const min=h?.min??(Number.isFinite(r.min)?r.min:0),max=h?.max??(Number.isFinite(r.max)?r.max:1);return {min,max};};
 const cellStyle=(s:Series,i:number,t:number,v:number)=>{const index=h?.ranges?.reduce((last,r,j)=>v>=r.from&&v<=r.to?j:last,-1)??-1,r=h?.ranges?.[index],base=r?.color??s.color??'#5470c6',bounds=chartBounds(i,t);
  let color=base;if(!r&&h?.shades!==false){const span=bounds.max-bounds.min,ratio=span>0?Math.max(0,Math.min(1,(v-bounds.min)/span)):1,negative=h?.reverseNegative!==false&&v<0,amount=(negative?ratio:1-ratio)*(h?.intensity??0.5);color=blendColor(base,255,amount);}
  return {color,foreground:r?.foreground,rangeIndex:index};
 };
 const stateModel=p?.states?{...m,presentation:{...p,states:{hover:'lighten' as const,active:'darken' as const,...p.states}}}:m;
 const series=m.series.map((s,i)=>({id:s.id,name:legendKey(s),type:'heatmap',z:s.zIndex,coordinateSystem:'cartesian2d',encode:{x:0,y:1,value:2},legendHoverLink:legend?.highlight,selectedMode:p?.states||p?.events?.dataPointSelection?p?.states?.multiple?'multiple':'single':undefined,
  itemStyle:{color:s.color,borderRadius:h?.radius??2,borderWidth:p?.stroke?.show===false?0:atSeries(p?.stroke?.width,i)??1,borderColor:p?.stroke?.colors?.[i]??'#fff',...shadowOptions(p?.shadow,i)},
  label:{show:labelVisible(m,s),...dataLabelStyle(m,i),formatter:(v:any)=>dataLabel(m,s,{...v,value:[Number(v.value[0]),v.value[2]]},false,selected,snapshot,labelTotals.total)},
  data:pointStates(stateModel,s.points.map(([t,v],index)=>{if(v===null)return namedRanges?[String(t),s.id,null,-1]:[String(t),s.id,null];const style=cellStyle(s,i,t,v);return {value:namedRanges?[String(t),s.id,v,style.rangeIndex]:[String(t),s.id,v],itemStyle:{color:style.color,borderColor:h?.fillStroke?style.color:p?.stroke?.colors?.[i]??'#fff',opacity:s.opacity},label:{...dataLabelStyle(m,i,index),color:style.foreground??dataLabelStyle(m,i,index).color}};}))}));
 return {title:heading.titles,graphic:[...freeTextGraphics(m),...freeImageGraphics(m),...groupGraphics],...animationDelay(m),animation:p?.animations??false,animationDuration:p?.animationDuration,backgroundColor:p?.background,textStyle:{color:p?.foreground??m.textColor,fontFamily:p?.fontFamily},
  legend:{show:legend?.show??true,...legendPlacement(m,viewport,position),...(rangeLegend&&position==='bottom'?{bottom:32}:{}),orient:vertical?'vertical':'horizontal',...legendConfig(m,selected),textStyle:{color:legend?.color??p?.foreground??m.textColor,fontSize:legend?.fontSize,fontFamily:legend?.fontFamily??p?.fontFamily,fontWeight:legend?.fontWeight}},
  tooltip:{show:p?.tooltip?.show??true,trigger:'item',...tooltipAppearance(m),formatter:(raw:any)=>{const items=(Array.isArray(raw)?raw:[raw]).map(item=>({...item,value:[Number(item.value?.[0]),item.value?.[2]]}));return timelineTooltip(m,items);}},
  grid,
  xAxis:{type:'category',data:categories,position:x?.position,triggerEvent:p?.events?.xAxisLabelClick||p?.events?.click||p?.events?.mouseMove?true:undefined,axisLabel:{show:x?.showLabels??true,interval:x?.allTicks?0:x?.ticks!==undefined?Math.max(0,Math.ceil(categories.length/x.ticks)-1):undefined,formatter:(v:string,i:number)=>coloredAxisLabel(categoryLabels.get(v)??xLabel(m,Number(v)),x?.labelColors,i),rotate:x?.rotate,fontSize:x?.labelSize,fontFamily:x?.labelFamily,fontWeight:x?.labelWeight,color:x?.labelColor??m.textColor,hideOverlap:x?.hideOverlap??true,rich:axisLabelRich(x?.labelColors)},axisLine:{show:x?.showBorder??true,lineStyle:{color:x?.border?.color,width:x?.border?.width}},axisTick:{show:x?.showTicks??true,alignWithLabel:x?.tickPlacement===undefined?undefined:x.tickPlacement==='on',interval:x?.allTicks?0:undefined,length:x?.ticksStyle?.length,lineStyle:{color:x?.ticksStyle?.color}},name:x?.title,nameTextStyle:axisTextStyle(x?.titleStyle),splitLine:{show:g?.show!==false&&!!g?.vertical,lineStyle:{color:g?.color,type:g?.dash?[g.dash,g.dash]:undefined}}},
  yAxis:{type:'category',inverse:!y?.reversed,show:y?.show??true,position:y?.opposite?'right':'left',data:m.series.map(s=>s.id),name:y?.title,nameTextStyle:axisTextStyle(y?.titleStyle),axisLabel:{show:y?.labelVisible??true,formatter:(id:string,i:number)=>{const name=m.series.find(s=>s.id===id)?.name??id;return coloredAxisLabel(y?.formatter?y.formatter(name,i):name,y?.labelColors,i);},rich:axisLabelRich(y?.labelColors),fontSize:y?.labelSize,fontFamily:y?.labelFamily,fontWeight:y?.labelWeight,color:y?.labelColor,rotate:y?.rotate,margin:y?.labelMargin},axisLine:{show:y?.border?.show??true,lineStyle:{color:y?.border?.color,width:y?.border?.width}},axisTick:{show:y?.ticksStyle?.show??true,length:y?.ticksStyle?.length,lineStyle:{color:y?.ticksStyle?.color}},splitLine:{show:g?.show!==false&&!!g?.horizontal,lineStyle:{color:g?.color,type:g?.dash?[g.dash,g.dash]:undefined}}},
  // ECharts requires a visualMap for native heatmaps. Preserve independent
  // per-cell paint by mapping only opacity, not the color visual channel.
  visualMap:namedRanges?{type:'piecewise',show:rangeLegend,dimension:3,orient:'horizontal',left:'center',bottom:0,selectedMode:false,textStyle:{color:p?.foreground??m.textColor},pieces:h!.ranges!.map((r,i)=>({value:i,label:r.name??r.from+' – '+r.to,color:r.color})),outOfRange:{colorAlpha:[1,1]}}:{show:false,dimension:2,min:Number.isFinite(global.min)?global.min:0,max:Number.isFinite(global.max)&&global.max>global.min?global.max:Number.isFinite(global.min)?global.min+1:1,inRange:{colorAlpha:[1,1]},outOfRange:{colorAlpha:[1,1]}},series};
}
function groupedBarGeometry(m:ChartModel,options:Options[],selected?:Record<string,boolean>):Options[]{
 const b=m.presentation?.bar,h=!!b?.horizontal,totals=stackGeometry(m,selected),snapshot=callbackSnapshot(m),visible=m.series.filter(s=>visibleSeries(s,selected)),groups=new Map<number,Map<string,number>>(),visibleIndices=new Map(visible.map((s,i)=>[s.id,i])),times=[...new Set(visible.flatMap(s=>s.points.map(p=>p[0])))].sort((a,b)=>a-b);if(b?.hideZeroBarsWhenGrouped){for(const s of visible)for(const [time,value] of s.points){if(value===null||value===0)continue;let group=groups.get(time);if(!group){group=new Map();groups.set(time,group);}group.set(s.id,group.size);}}let step=Infinity;for(let i=1;i<times.length;i++){const diff=times[i]!-times[i-1]!;if(diff>0)step=Math.min(step,diff);}if(!Number.isFinite(step))step=Math.max(1,(m.end??1)-(m.start??0));const ratio=parseFloat((h?b?.height:b?.width)??'70%')/100;
 return options.map((o,i)=>{const s=m.series[i];if(!s)return o;const nativeData=o.data as unknown[],basePaint=o.itemStyle as Options;return {...o,type:'custom',coordinateSystem:'cartesian2d',clip:true,dimensions:['time','value','baseline'],encode:h?{x:[1,2],y:0,tooltip:1}:{x:0,y:[1,2],tooltip:1},data:s.points.map(([t,v])=>[t,v,0]),renderItem:(params:{dataIndex:number;coordSys?:{x:number;y:number;width:number;height:number}},api:{coord:(v:number[])=>number[];size:(v:number[])=>number[]})=>{
 const q=s.points[params.dataIndex];if(!q||q[1]===null)return null;const [t,v]=q,group=b?.hideZeroBarsWhenGrouped?groups.get(t):visibleIndices,idx=group?.get(s.id);if(idx===undefined||!group)return null;
 const slot=Math.abs(api.size(h?[0,step]:[step,0])[h?1:0]??0)*ratio/group.size,d=s.pointAppearance?.[String(t)],width=Math.max(0,slot+(h?d?.barHeightOffset??0:d?.columnWidthOffset??0)),pos=api.coord(h?[v,t]:[t,v]),zero=api.coord(h?[0,t]:[t,0]),center=(h?pos[1]!:pos[0]!)+(idx-(group.size-1)/2)*slot;if(![slot,width,center,...pos,...zero].every(Number.isFinite)||slot<=0)return null;
 const datum=nativeData[params.dataIndex],point=Array.isArray(datum)?undefined:(datum as Options|undefined)?.itemStyle as Options|undefined,style={...basePaint,...point},r=style.borderRadius??b?.radius??0;
 // Custom paths consume the same validated native paint and per-point overrides.
 // The engine mutates decal configuration, so give each path its own copy.
 const rect=h?{x:Math.min(pos[0]!,zero[0]!),y:center-width/2,width:Math.abs(pos[0]!-zero[0]!),height:width,r}:{x:center-width/2,y:Math.min(pos[1]!,zero[1]!),width,height:Math.abs(pos[1]!-zero[1]!),r};
 const children:Options[]=[{type:'rect',shape:rect,style:{...shadowOptions(m.presentation?.shadow,i),fill:style.color??s.color??'#5470c6',stroke:style.borderColor,lineWidth:style.borderWidth??0,opacity:style.opacity??1,decal:style.decal?structuredClone(style.decal):undefined}}];
 if(m.presentation?.states||m.presentation?.events?.dataPointSelection){const paint=(filter:StateFilter)=>({style:{fill:filteredPaint(style.color??s.color,filter),stroke:filteredPaint(style.borderColor,filter),lineWidth:style.borderWidth??0,opacity:style.opacity??1}});children[0]!.emphasis=paint(m.presentation?.states?.hover??'lighten');children[0]!.select=paint(m.presentation?.states?.active??'darken');}
 const text=dataLabel(m,s,{value:q,dataIndex:params.dataIndex},false,selected,snapshot,totals.total);
 if(text){const position=b?.labelPosition==='center'?'inside':b?.labelPosition==='bottom'?(h?'insideLeft':'insideBottom'):h?(pos[0]!<zero[0]!?'left':'right'):(pos[1]!>zero[1]!?'bottom':'top');children[0]!.textContent=customLabelText(m,i,params.dataIndex,text);children[0]!.textConfig={position,offset:[m.presentation?.dataLabels?.offsetX??0,m.presentation?.dataLabels?.offsetY??0],rotation:b?.labelOrientation==='vertical'?Math.PI/2:0};}
 for(const g of d?.goals??[]){const p=api.coord(h?[g.value,t]:[t,g.value]),half=(h?g.strokeHeight:g.strokeWidth)??slot/2,thickness=(h?g.strokeWidth:g.strokeHeight)??2;if(!p.every(Number.isFinite))continue;children.push({type:'line',shape:h?{x1:p[0],x2:p[0],y1:center-half,y2:center+half}:{x1:center-half,x2:center+half,y1:p[1],y2:p[1]},style:{stroke:g.strokeColor??'#775DD0',lineWidth:thickness,lineDash:g.strokeDashArray?[g.strokeDashArray,g.strokeDashArray]:undefined,lineCap:g.strokeLineCap??'butt'}});}
 return {type:'group',children};}};});
}
export function toECharts(m:ChartModel,project?:Project,viewport:Viewport={width:800,height:400},hover?:string,selected?:Record<string,boolean>,raster?:RasterResolver,decorationTicks?:DecorationTicks,radialSelected?:ReadonlySet<string>,treemapSelected?:ReadonlySet<string>): Options {
  validateModel(m);
  // The pinned MIT layout starts with a per-series opacity array. Authored
  // arrays append, so the first visible ordinals still use native opacity.
  // Responsive overrides have a different merge phase and remain separate.
  if(m.legacyLabelRules&&(!m.chartKind||m.chartKind==='timeline')&&!m.presentation?.responsive?.length&&Array.isArray(m.presentation?.fill?.opacity))m={...m,presentation:{...m.presentation,fill:{...m.presentation.fill,opacity:m.series.map(s=>s.opacity??(s.kind==='area'?0.7:1))}}};
  const thresholdRefresh=m.legacyThresholdRefresh??(m.legacyLabelRules&&[...m.series,...(m.brush?.series??[])].some(s=>s.thresholds?.length)),thresholdMode=m.legacyThresholdMode??thresholdRefresh;
  // MIT mergeDeep appends authored fill.type arrays after the default array.
  // Fill.js indexes by visible series ordinal, so the authored tail is inert.
  const appendedKinds=(fill:ChartPresentation['fill'],members:readonly Series[])=>Array.isArray(fill?.kind)||fill?.implicitKind?members.map((s):FillKind=>(s.kind==='line'||s.kind==='area')&&s.thresholds?.length?'gradient':'solid'):undefined;
  if(thresholdMode&&(!m.chartKind||m.chartKind==='timeline')){const main=appendedKinds(m.presentation?.fill,m.series),overview=appendedKinds(m.brush?.paint?.fill,m.brush?.series??[]);if(main&&m.presentation?.fill)m={...m,presentation:{...m.presentation,fill:{...m.presentation.fill,kind:main}}};if(overview&&m.brush?.paint?.fill)m={...m,brush:{...m.brush,paint:{...m.brush.paint,fill:{...m.brush.paint.fill,kind:overview}}}};}
  if(thresholdMode&&m.chartKind&&m.chartKind!=='timeline'&&m.presentation?.fill&&(Array.isArray(m.presentation.fill.kind)||m.presentation.fill.implicitKind))m={...m,presentation:{...m.presentation,fill:{...m.presentation.fill,kind:m.series.map(()=> 'solid' as FillKind)}}};
  if(thresholdRefresh&&m.presentation?.gradient&&m.presentation.fill?.kind==='gradient')m={...m,presentation:{...m.presentation,gradient:refreshedGradient(m.presentation.gradient,true)}};
  if(thresholdRefresh&&m.brush?.paint?.gradient&&m.brush.paint.fill?.kind==='gradient')m={...m,brush:{...m.brush,paint:{...m.brush.paint,gradient:refreshedGradient(m.brush.paint.gradient,true)}}};
  if(m.presentation?.theme?.mode&&!m.presentation.foreground)m={...m,textColor:m.presentation.theme.mode==='dark'?'#f6f7f8':'#373d3f'};
  if(m.presentation?.slope)return omitUndefined(slopeOptions(m,viewport,selected));
  if(m.presentation?.bar?.funnel)return omitUndefined(funnelOptions(m,viewport,selected));
  if(structuredKind(m.presentation?.engineType))return omitUndefined(structuredOptions(m,viewport,selected));
  if(m.presentation?.engineType==='radar')return omitUndefined(radarOptions(m,viewport,selected,raster));
  if(m.presentation?.engineType==='heatmap')return omitUndefined(heatmapOptions(m,viewport,selected));
  if(m.chartKind==='treemap')return omitUndefined(treemapOptions(m,viewport,treemapSelected));
  if(m.chartKind&&m.chartKind!=='timeline')return omitUndefined(circularOptions(m,viewport,hover,selected,raster,radialSelected));
  const p=m.presentation,legend=p?.legend,g=p?.grid,x=p?.x,stack=stackGeometry(m,selected),signedPercent=hasSignedPercentDecorations(m),signedRoles=signedPercent&&p?.bar?.radius!==undefined&&p.bar.radiusWhenStacked!=='all'?signedRadiusRoles(m,selected):undefined,barTotals=signedBarTotals(m,selected,stack,signedPercent),percent=p?.stacking?.type==='100%'&&m.series.some(s=>s.stack!==undefined);
  const forecastCount=p?.forecast?.count?m.series.reduce((n,s)=>Math.max(n,s.points.length),0):0;
  const gridLine={color:g?.color,type:g?.dash?[g.dash,g.dash]:'solid'};
  const legendPosition=legend?.position??(p?.minimal?'top':'bottom');
  const vertical=legendPosition==='left'||legendPosition==='right';
  const headings=textComponents(m,viewport),pad=g?.padding,axisLayout=axisOffsets(m,selected),labelSnapshot=callbackSnapshot(m);const margin=(base:number,extra:number|undefined)=>Math.max(0,base+(extra??0));
  const opts:Options={
    title:headings.titles,graphic:[...freeTextGraphics(m),...freeImageGraphics(m)],...animationDelay(m),animation:p?.animations??false,animationDuration:p?.animationDuration,animationDurationUpdate:p?.updateAnimationEnabled===false?0:p?.updateAnimationDuration??(p?.updateAnimationEnabled===true?350:undefined), backgroundColor:p?.background, textStyle:{color:p?.foreground??m.textColor,fontFamily:p?.fontFamily}, tooltip:{show:p?.tooltip?.show??true,trigger:p?.tooltip?.intersect===true||p?.tooltip?.shared===false?'item':'axis',renderMode:'richText',...tooltipAppearance(m),formatter:(params:unknown)=>timelineTooltip(m,params)},
    legend:{show:legend?.show??true,...legendPlacement(m,viewport,legendPosition),orient:vertical?'vertical':'horizontal',...legendConfig(m,selected),textStyle:{color:legend?.color??p?.foreground??m.textColor,fontSize:legend?.fontSize,fontFamily:legend?.fontFamily??p?.fontFamily,fontWeight:legend?.fontWeight}}, grid:{left:margin(Math.max(legendPosition==='left'&&!legend?.floating?120:p?.minimal?4:55,axisLayout.left),pad?.left),right:margin((Math.max(legendPosition==='right'&&!legend?.floating?120:p?.minimal?4:55,axisLayout.right))+(p?.zoom?.slider&&zoomAxes(m).includes('y')?25:0),pad?.right),top:margin((legendPosition==='top'&&!legend?.floating?45:15)+headings.reserve,pad?.top),bottom:margin((legendPosition==='bottom'&&legend?.show!==false&&!legend?.floating?55:30)+(p?.zoom?.slider&&zoomAxes(m).includes('x')?25:0)+(x?.floating?0:x?.labelMinHeight??0),pad?.bottom)},
    xAxis:{type:x?.axisType==='numeric'?'value':'time',z:g?.front===undefined?undefined:g.front?10:0,triggerEvent:p?.events?.xAxisLabelClick||p?.events?.click||p?.events?.mouseMove?true:undefined,min:x?.range!==undefined?(x.max??m.end??0)-x.range:x?.min??m.start,max:x?.max??m.end,minInterval:x?.interval,maxInterval:x?.interval,interval:x?.axisType==='numeric'?x.interval:undefined,name:x?.title,nameTextStyle:{...axisTextStyle(x?.titleStyle),padding:titlePadding(x?.titleOffset)},axisPointer:axisPointer(x?.crosshair,x?.pointerLabel,v=>xLabel(m,v)),splitArea:splitArea(g?.columns,g?.show!==false),nameLocation:'middle',nameGap:25,offset:x?.floating?-15:undefined,position:x?.position,splitNumber:x?.ticks,axisLabel:{show:x?.showLabels??!p?.minimal,color:x?.labelColor??p?.foreground??m.textColor,fontSize:x?.labelSize,fontFamily:x?.labelFamily,fontWeight:x?.labelWeight,hideOverlap:x?.rotateAlways?false:x?.hideOverlap,rotate:x?.rotate,height:x?.labelMaxHeight,overflow:x?.trim?'truncate':undefined,width:x?.trim?Math.max(20,(viewport.width-110)/(x?.ticks??6)):undefined,margin:x?.labelOffset?Math.max(0,8+x.labelOffset[1]):undefined,padding:x?.labelOffset?[0,Math.max(0,-x.labelOffset[0])*2,0,Math.max(0,x.labelOffset[0])*2]:undefined,rich:axisLabelRich(x?.labelColors),formatter:axisLabelFormatter(v=>xLabel(m,v),x?.labelColors,x?.labelDuplicates)},axisLine:{show:x?.showBorder??!p?.minimal,lineStyle:{color:x?.border?.color,width:x?.border?.width}},axisTick:{show:x?.showTicks??!p?.minimal,length:x?.ticksStyle?.length,lineStyle:{color:x?.ticksStyle?.color,type:x?.ticksStyle?.lineType??(x?.ticksStyle?.dash?'dashed':undefined)}},splitLine:{show:g?.show===false?false:g?.vertical??false,lineStyle:gridLine}},
    yAxis:m.axes.map((a,i)=>({z:g?.front===undefined?undefined:g.front?10:0,type:a.log?logGestureAxisType(m,selected):'value',logBase:a.logBase,inverse:a.reversed,interval:a.interval,position:a.opposite?'right':'left',offset:a.floating?-15:axisLayout.offsets[i],min:a.minFormatter?({min}:{min:number})=>a.minFormatter!(min):a.min??(percent?0:a.nice?undefined:'dataMin'),max:a.maxFormatter?({max}:{max:number})=>a.maxFormatter!(max):a.max??(percent?100:a.nice?undefined:'dataMax'),scale:a.nice?true:undefined,axisPointer:axisPointer(a.crosshair,a.pointerLabel,v=>a.formatter?a.formatter(v):formatValue(v,m.numberLocale??m.locale,a.decimals)),splitArea:splitArea(g?.rows,g?.show!==false),show:axisVisibility(m,a,selected),name:a.title,nameTextStyle:{...axisTextStyle(a.titleStyle),padding:titlePadding(a.titleOffset)},nameRotate:a.titleRotate,splitNumber:a.ticks,...(a.border?{axisLine:{show:a.border.show,lineStyle:{color:a.border.color,width:a.border.width}}}:{}),...(a.ticksStyle?{axisTick:{show:a.ticksStyle.show,length:a.ticksStyle.length,lineStyle:{color:a.ticksStyle.color}}}:{}),splitLine:{show:g?.show===false?false:g?.horizontal??!p?.minimal,lineStyle:gridLine},axisLabel:{show:a.labelVisible??true,color:a.labelColor??p?.foreground??m.textColor,fontSize:a.labelSize,fontFamily:a.labelFamily,fontWeight:a.labelWeight,width:a.labelMaxWidth,overflow:a.labelMaxWidth!==undefined?'truncate':undefined,rotate:a.rotate,align:a.labelAlign,margin:a.labelOffset?Math.max(0,(a.labelMargin??8)+(a.opposite?a.labelOffset[0]:-a.labelOffset[0])):a.labelMargin,padding:a.labelOffset?[Math.max(0,a.labelOffset[1])*2,0,Math.max(0,-a.labelOffset[1])*2,0]:undefined,rich:axisLabelRich(a.labelColors),...(a.formatter||a.decimals!==undefined||a.labelColors?.length||a.labelDuplicates!==undefined?{formatter:axisLabelFormatter(v=>a.formatter?a.formatter(v):formatValue(v,m.numberLocale??m.locale,a.decimals),a.labelColors,a.labelDuplicates)}:{})}})),
    ...(p?.zoom?.enabled?{dataZoom:zoomComponents(m,legendPosition)}:{}),
    ...(needsRangeBrush(m)?{brush:{id:'opencharts-range',toolbox:[],xAxisIndex:0,yAxisIndex:0,brushType:brushType(p?.selection?.enabled?p.selection.axisType:p?.zoom?.axisType??'x'),brushMode:'single',transformable:false,removeOnClick:true,seriesIndex:[],inBrush:{},outOfBrush:{},brushStyle:brushStyle(p?.selection?.enabled?p.selection.style:p?.zoom?.area,!!p?.selection?.enabled)}}:{}),
    series:m.series.map((s,i)=>{
      const line=s.kind==='line'||s.kind==='area';
      const marker=p?.markers,markerSize=atSeries(p?.markerSize,i),hoverSize=p?.markerHoverSize??(marker?.hoverOffset!==undefined?Math.max(0,(markerSize??0)+marker.hoverOffset):undefined);
      const kind=fillKind(m,i),mixedSolidLine=s.kind==='line'&&Array.isArray(p?.fill?.kind)&&kind==='solid',markerColor=atSeries(marker?.colors,i)??(mixedSolidLine?p?.fill?.colors?.[i]:undefined)??s.color,markerOpacity=atSeries(marker?.opacity,i)??(mixedSolidLine?atSeries(p?.fill?.opacity,i):undefined)??s.opacity;
      const markerBorder=alphaColor(atSeries(marker?.borderColors,i)??'#fff',atSeries(marker?.borderOpacity,i)),borderDash=atSeries(marker?.borderDash,i);
      const fillColor=(thresholdMode?repeatedFillColor(p?.fill?.colors,i):p?.fill?.colors?.[i])??s.color,fillOpacity=atSeries(p?.fill?.opacity,i)??s.opacity;
      const gradientSeries={...s,color:fillColor,opacity:fillOpacity},gradient=kind==='gradient'?p?.gradient:undefined,pattern=kind==='pattern'?p?.fill?.pattern:undefined,decal=p?.states?undefined:patternDecal(pattern,i,fillColor,fillOpacity),image=kind==='image'?rasterPattern(p?.fill?.image,i,raster):undefined;
      const legacyLine=m.legacyLabelRules&&s.kind==='line',strokeFill=legacyLine||m.legacyLabelRules&&p?.stroke?.fill?.kind==='solid'?undefined:p?.stroke?.fill,strokeKind=atSeries(strokeFill?.kind,i),strokeColor=strokeFill?.colors?.[i]??s.strokeColor??s.color,strokeOpacity=atSeries(strokeFill?.opacity,i),strokePaint=strokeKind==='pattern'?(p?.states?statefulPattern(strokeFill?.pattern,i,strokeColor):strokePattern(strokeFill?.pattern,i,strokeColor)??strokeColor):strokeKind==='image'?rasterPattern(strokeFill?.image,i,raster)??strokeColor:strokeKind==='gradient'&&p?.stroke?.gradient?gradientColor({...s,color:strokeColor,opacity:strokeOpacity??s.opacity},p.stroke.gradient,i):strokeColor;
      const hasDiscrete=marker?.discrete?.some(d=>d.seriesIndex===i),gapMarkers=line&&s.points.some((_,j)=>gapMarkerRadius(s,marker,i,j)>(markerSize??0));
      const symbolStyle=s.kind==='column'?{}:{symbol:symbol(atSeries(marker?.shape,i)),symbolOffset:marker&&(marker.offsetX!==undefined||marker.offsetY!==undefined)?[marker.offsetX??0,marker.offsetY??0]:undefined};
      const axis=s.axis===undefined?0:m.axes.findIndex(a=>a.id===s.axis),continuous=line&&!!s.thresholds?.length&&(!p?.fill||kind==='gradient'),threshold=line&&!!p?.lineThreshold;
      const areaPaint=continuous?continuousColor(s,axis,project,true):threshold?lineThresholdColor(m,s,axis,project,fillColor,fillOpacity??0.7):gradient?thresholdRefresh?emptyThresholdGradient():gradientColor(gradientSeries,gradient,i):pattern?(p?.states||s.kind==='column'&&s.thresholds?.length?statefulPattern(pattern,i,fillColor,fillOpacity):'transparent'):image??fillColor;
      const legacyLineFill=!!(m.legacyLabelRules||thresholdMode)&&s.kind==='line'&&!!p?.fill,lineFill=legacyLineFill?(kind==='gradient'?continuous?continuousColor(s,axis,project):thresholdRefresh?emptyThresholdGradient():gradient?gradientColor({...s,color:s.strokeColor??s.color,opacity:fillOpacity},gradient,i):strokePaint:kind==='pattern'?statefulPattern(pattern,i,s.strokeColor??s.color,fillOpacity):kind==='image'?image??strokePaint:strokePaint):undefined;
      const linePaint=continuous&&(!m.legacyLabelRules||s.kind==='line')?continuousColor(s,axis,project):threshold?lineThresholdColor(m,s,axis,project,s.strokeColor??s.color,s.opacity??1):lineFill??strokePaint;
      const state=stateOptions(m,s,s.kind==='column'?areaPaint:markerColor,linePaint,areaPaint,s.kind==='column'?undefined:markerBorder),rendered=stack.values(s),round=s.kind==='column'&&s.stack!==undefined&&p?.bar?.radius!==undefined?(t:number,v:number)=>stack.round(s,t,v):undefined;
      const signedRadius=signedRoles?(j:number,v:number)=>signedRoles(i,j,v):undefined;
      const distributedThreshold=thresholdMode&&p?.engineType==='bar'&&p.bar?.distributed&&!p.fill?.colors?.length&&m.series.some(v=>v.thresholds?.length)?(j:number,value:number)=>{const member=m.series[j%m.series.length]!;let chosen=member.thresholds?.[0];for(const v of member.thresholds??[])if(value>v.value)chosen=v;return chosen?.color??member.thresholdBase?.color??member.color;}:undefined;
      const rawBars=s.kind==='column'?barPoints(rendered,p?.bar,distributedThreshold?undefined:(p?.bar?.distributed?p?.fill?.colors:undefined)??p?.colors??m.series.map(s=>s.color??'#5470c6'),round,!!m.axes[axis]?.reversed,signedRadius,distributedThreshold):[];
      const paintedBars=thresholdMode&&s.kind==='column'?thresholdColumnPaint(rawBars,s,kind,fillColor,fillOpacity,!!p?.fill?.colors?.length,pattern,i,image,p?.bar):complexBarPaint(m,s,i,rawBars,fillColor,fillOpacity,gradient,pattern);
      return {id:s.id,name:legendKey(s),z:s.zIndex,legendHoverLink:legend?.highlight,type:s.kind==='column'?'bar':s.kind==='area'?'line':s.kind,
        yAxisIndex:s.axis===undefined?0:m.axes.findIndex(a=>a.id===s.axis),stack:stackKey(s,m),...state,
        data:labeledPoints(m,i,pointStates(m,(base=>gapMarkers?gapMarkerData(s,marker,i,base,markerSize??0,markerOpacity??1):base)(markerData(s,marker,i,(continuous||thresholdMode&&line&&s.thresholds?.length)?rendered.points.map(([t,v])=>[t,v]):s.kind==='column'?forecastBars(s,pointPaint(s,barOutlinePaint(m,s,i,paintedBars,pattern,fillOpacity),raster),p?.forecast,forecastCount,areaPaint,decal,!!(gradient||pattern),fillOpacity):thresholdData(rendered))))),tooltip:{valueFormatter:(v:unknown)=>typeof v==='number'?formatValue(v,m.numberLocale??m.locale,s.precision)+(s.unit?' '+s.unit:''):'N/A'},itemStyle:{...shadowOptions(p?.shadow,i),color:s.kind==='column'?areaPaint:markerColor,opacity:s.kind==='column'?(gradient||pattern?1:fillOpacity):markerOpacity,decal:s.kind==='column'&&thresholdMode&&s.thresholds?.length?undefined:s.kind==='column'||s.kind==='area'?decal:undefined,borderColor:s.kind==='column'?(s.width??0)>0?s.strokeColor??s.color:undefined:marker?markerBorder:undefined,borderType:s.kind==='column'?(s.width??0)>0?seriesDash(s):undefined:borderDash?[borderDash,borderDash]:undefined,borderWidth:s.kind==='column'?(s.width??0)>0?s.width:undefined:atSeries(marker?.borderWidth,i),...(s.kind==='column'&&p?.bar?.radius!==undefined?{borderRadius:p.bar.radius}:{})},...(s.kind==='column'&&(p?.bar?.horizontal?p.bar.height:p?.bar?.width)?{barWidth:p?.bar?.horizontal?p.bar.height:p?.bar?.width}:{}),...(s.kind==='column'&&p?.bar?.background?{showBackground:true,backgroundStyle:{color:p.bar.background,opacity:p.bar.backgroundOpacity,borderRadius:p.bar.backgroundRadius}}:{}),...symbolStyle,...(markerSize!==undefined?{symbolSize:markerSize*2}:hasDiscrete||gapMarkers?{symbolSize:0}:{}),...(hoverSize!==undefined&&markerSize&&markerSize>0?{emphasis:{...(state.emphasis as Options|undefined),scale:hoverSize/markerSize}}:{}),
        ...markerOptions(m,s,i,axis,barTotals,selected),
        ...(s.kind==='column'&&p?.bar?.hideOverflowLabels!==undefined?{labelLayout:{hideOverlap:p.bar.hideOverflowLabels}}:{}),
        label:{rotate:s.kind==='column'&&p?.bar?.labelOrientation!==undefined?(p.bar.labelOrientation==='vertical'?90:0):undefined,show:labelVisible(m,s),...dataLabelStyle(m,i),position:s.kind==='column'&&p?.bar?.labelPosition?p.bar.labelPosition==='center'?'inside':p.bar.labelPosition==='bottom'?'insideBottom':'top':'top',formatter:(params:any)=>dataLabel(m,s,params,false,selected,labelSnapshot,stack.total)},
        ...(line?{showSymbol:(markerSize??0)>0||!!hoverSize||!!hasDiscrete||gapMarkers, ...(markerSize===0&&hoverSize?{symbolSize:hoverSize*2,itemStyle:{color:markerColor,opacity:0,borderColor:markerBorder,borderType:borderDash?[borderDash,borderDash]:undefined,borderWidth:atSeries(marker?.borderWidth,i)},emphasis:{...(state.emphasis as Options|undefined),scale:false,itemStyle:{...((state.emphasis as Options|undefined)?.itemStyle as Options|undefined),opacity:markerOpacity??1}}}:{}),connectNulls:false,smooth:s.curve==='smooth'||s.curve==='monotoneCubic',
          ...(s.curve==='monotoneCubic'?{smoothMonotone:'x'}:{}), ...(s.curve==='stepline'?{step:'end'}:{}),
          lineStyle:{...shadowOptions(p?.shadow,i),color:linePaint,width:s.width??5,cap:s.strokeCap,type:seriesDash(s),opacity:continuous&&(!m.legacyLabelRules||s.kind==='line')||threshold||strokeKind==='gradient'||legacyLineFill&&(kind==='pattern'||kind==='gradient')?1:legacyLineFill?fillOpacity??1:strokeOpacity??(s.kind==='area'?1:s.opacity)},
          ...(s.kind==='area'?{areaStyle:{...shadowOptions(p?.shadow,i),color:areaPaint,opacity:continuous||threshold||gradient||pattern?1:fillOpacity??0.7,origin:p?.areaFillTo==='end'?(m.axes[axis]?.reversed?'end':'start'):p?.areaFillTo==='origin'?'auto':undefined}}:{})}:{} )};
    })
  };
  if(p?.forecast?.count)opts.series=forecastLines(m,opts.series as Options[]);
  const decorations=m.axes.flatMap((a,i)=>axisDecorationOverlays(i===0?m:{...m,axes:[a],presentation:{...m.presentation,x:undefined,grid:undefined}},i===0?opts:{xAxis:opts.xAxis,yAxis:[(opts.yAxis as Options[])[i]]},0,i,i===0?'opencharts-':'opencharts-y'+i+'-',decorationTicks));if(decorations.length)opts.series=[...(opts.series as Options[]),...decorations];
  const annotationSeries=annotationOverlaySeries(m);if(annotationSeries.length)opts.series=[...(opts.series as Options[]),...annotationSeries];
  if(p?.sparkline){opts.grid={left:0,right:0,top:0,bottom:0};(opts.xAxis as Options).show=false;for(const axis of opts.yAxis as Options[])axis.show=false;(opts.legend as Options).show=false;opts.title=[];}
  if(p?.bar?.horizontal){
   const time=opts.xAxis as Options,values=opts.yAxis as Options[];
   opts.yAxis={...time,position:time.position==='top'?'right':'left',inverse:true};
   opts.xAxis=values.map(v=>({...v,position:v.position==='right'?'top':'bottom'}));
   for(const s of opts.series as any[]){s.xAxisIndex=s.yAxisIndex;s.yAxisIndex=0;s.encode={x:1,y:0};s.label.position=s.label.position==='insideBottom'?'insideLeft':s.label.position==='top'?'right':s.label.position;}
  }
  if(customBarsNeeded(m))opts.series=groupedBarGeometry(m,opts.series as Options[],selected);
  if(m.brush){
   const b=m.brush,mainGrid=opts.grid as Record<string,unknown>,mainAxis=opts.xAxis as Record<string,unknown>,domain=brushTimeBounds(m);if(!domain)throw Error('Invalid brush time domain');// The pinned brush source writes both main X bounds. Authored min/max
   // are not permanent limits while an embedded overview owns selection.
   mainAxis.min=domain.min;mainAxis.max=domain.max;
   const bottom=legendPosition==='bottom'&&legend?.show!==false?42:16;
   const bx=b.layout?.x,ba=b.layout?.axis,brushPresentation={...b.layout,x:bx},brushModel={...m,start:domain.min,end:domain.max,presentation:brushPresentation},axisFont=b.layout?.fontFamily,axisColor=b.layout?.foreground??m.textColor;
   const bp=b.layout?.grid?.padding,yTitleReserve=ba?.title&&ba.show!==false?(ba.titleStyle?.size??12)+8+Math.abs(ba.titleOffset?.[0]??0):0,brushLeft=Math.max(0,Number(mainGrid.left??0)+(bp?.left??0)+(!ba?.opposite?yTitleReserve:0)),brushRight=Math.max(0,Number(mainGrid.right??0)+(bp?.right??0)+(ba?.opposite?yTitleReserve:0)),labelReserve=bx?.showLabels?Math.max(24,(bx.labelSize??12)*1.5+(bx.labelMinHeight??0)):bx?.showTicks?(bx.ticksStyle?.length??6)+2:0,titleReserve=bx?.title?(bx.titleStyle?.size??12)+8+Math.abs(bx.titleOffset?.[1]??0):0,topAxis=bx?.position==='top',brushInsetBottom=Math.min(b.height-1,Math.max(0,bp?.bottom??0)+(topAxis?0:labelReserve+titleReserve)),brushInsetTop=Math.min(b.height-1-brushInsetBottom,Math.max(0,bp?.top??0)+(topAxis?labelReserve+titleReserve:0)),brushBottom=bottom+24+brushInsetBottom,brushHeight=b.height-brushInsetTop-brushInsetBottom;
   opts.grid=[{...mainGrid,bottom:bottom+b.height+38},{left:Math.min(brushLeft,Math.max(0,viewport.width-2)),right:Math.min(brushRight,Math.max(0,viewport.width-brushLeft-1)),bottom:brushBottom,height:brushHeight}];
   const bg=b.layout?.grid,gridVisible=!!bg&&bg.show!==false,gridZ=bg?.front===undefined?undefined:bg.front?10:0,brushGridLine={color:bg?.color,type:bg?.dash?[bg.dash,bg.dash]:'solid'};
   opts.xAxis=[mainAxis,{type:'time',gridIndex:1,position:topAxis?'top':'bottom',name:bx?.title,nameLocation:'middle',nameGap:bx?.title?labelReserve+(bx.titleStyle?.size??12)/2+4:undefined,nameTextStyle:{...axisTextStyle(bx?.titleStyle),padding:titlePadding(bx?.titleOffset)},min:domain.min,max:domain.max,z:gridZ,splitNumber:bx?.ticks,minInterval:bx?.interval,maxInterval:bx?.interval,axisLabel:{show:bx?.showLabels??false,color:bx?.labelColor??axisColor,fontSize:bx?.labelSize,fontFamily:bx?.labelFamily??axisFont,fontWeight:bx?.labelWeight,rotate:bx?.rotate,hideOverlap:bx?.rotateAlways?false:bx?.hideOverlap,margin:bx?.labelOffset?Math.max(0,8+bx.labelOffset[1]):undefined,padding:bx?.labelOffset?[0,Math.max(0,-bx.labelOffset[0])*2,0,Math.max(0,bx.labelOffset[0])*2]:undefined,height:bx?.labelMaxHeight,width:bx?.trim?Math.max(20,(viewport.width-110)/(bx.ticks??6)):undefined,overflow:bx?.trim?'truncate':undefined,rich:axisLabelRich(bx?.labelColors),formatter:axisLabelFormatter(v=>xLabel(brushModel,v),bx?.labelColors,bx?.labelDuplicates)},axisTick:{show:bx?.showTicks??false,length:bx?.ticksStyle?.length,lineStyle:{color:bx?.ticksStyle?.color,type:bx?.ticksStyle?.lineType}},axisLine:{show:bx?.showBorder??false,lineStyle:{color:bx?.border?.color,width:bx?.border?.width}},splitLine:{show:gridVisible&&!!bg?.vertical,lineStyle:brushGridLine},splitArea:splitArea(bg?.columns,gridVisible)}];
   opts.yAxis=[...(opts.yAxis as unknown[]),{type:ba?.log?'log':'value',logBase:ba?.logBase,gridIndex:1,show:ba?.show??(gridVisible||!!ba?.title||!!ba?.labelVisible||!!ba?.border?.show||!!ba?.ticksStyle?.show),name:ba?.title,nameLocation:'middle',nameGap:ba?.title?(ba.labelVisible?Math.max(30,(ba.labelSize??12)*3):8)+(ba.titleStyle?.size??12)/2:undefined,nameRotate:ba?.titleRotate,nameTextStyle:{...axisTextStyle(ba?.titleStyle),padding:titlePadding(ba?.titleOffset)},scale:ba?.nice??true,inverse:ba?.reversed,position:ba?.opposite?'right':'left',splitNumber:ba?.ticks??2,interval:ba?.interval,min:b.percentStack?0:ba?.minFormatter?({min}:{min:number})=>ba.minFormatter!(min):ba?.min,max:b.percentStack?100:ba?.maxFormatter?({max}:{max:number})=>ba.maxFormatter!(max):ba?.max,z:gridZ,axisLabel:{show:ba?.labelVisible??false,color:ba?.labelColor??axisColor,fontSize:ba?.labelSize,fontFamily:ba?.labelFamily??axisFont,fontWeight:ba?.labelWeight,rotate:ba?.rotate,align:ba?.labelAlign,margin:ba?.labelMargin,width:ba?.labelMaxWidth,overflow:ba?.labelMaxWidth!==undefined?'truncate':undefined,rich:axisLabelRich(ba?.labelColors),formatter:axisLabelFormatter(v=>ba?.formatter?ba.formatter(v):formatValue(v,m.numberLocale??m.locale,ba?.decimals),ba?.labelColors,ba?.labelDuplicates)},axisTick:{show:ba?.ticksStyle?.show??false,length:ba?.ticksStyle?.length,lineStyle:{color:ba?.ticksStyle?.color,type:ba?.ticksStyle?.lineType}},axisLine:{show:ba?.border?.show??false,lineStyle:{color:ba?.border?.color,width:ba?.border?.width}},splitLine:{show:gridVisible&&(bg?.horizontal??true),lineStyle:brushGridLine},splitArea:splitArea(bg?.rows,gridVisible)}];
   // The original brush layout disables dataLabels by default, independently
   // of the main native show.datalabels flags and root Apex dataLabels.
   const brushLabels:ChartModel|undefined=b.layout?.dataLabels?.enabled?{...m,brush:undefined,legacyLabelRules:false,series:b.series.map(s=>({...s,dataLabels:undefined,inverted:false,hiddenInitially:false})),axes:[{id:'overview'}],presentation:{dataLabels:b.layout.dataLabels,foreground:b.layout.foreground,fontFamily:b.layout.fontFamily},textColor:axisColor}:undefined;
   const brushSnapshot=brushLabels?callbackSnapshot(brushLabels):undefined;
   const brushStackModel:ChartModel|undefined=b.percentStack?{...m,series:b.series.map(s=>({...s,axis:'overview',hiddenInitially:false})),axes:[{id:'overview'}],presentation:{stacking:{enabled:true,type:'100%',onlyBar:b.series.some(s=>s.stack!==undefined&&s.kind!=='column')?false:true}}}:undefined;
   const brushStack=brushStackModel?stackGeometry(brushStackModel):undefined,overviewKey=(s:Series)=>brushStackModel?stackKey({...s,axis:'overview'},brushStackModel):s.stack;
   // Keep independent stack namespaces even when a user chooses the same group name.
   const mainStacks=new Set(m.series.map(s=>stackKey(s,m)));let prefix='opencharts-brush:';while(b.series.some(s=>s.stack!==undefined&&mainStacks.has(prefix+overviewKey(s))))prefix+=':';
   const overview=structuredKind(b.structured?.engineType)?structuredOverviewSeries(m,domain,viewport):b.series.map((s,i)=>{
    const axis=m.axes.length,p=b.paint,kind=atSeries(p?.fill?.kind,i)??'solid',continuous=(s.kind==='line'||s.kind==='area')&&!!s.thresholds?.length&&(!p?.fill||kind==='gradient'),opacity=s.opacity??(s.kind==='area'?0.7:1),color=(thresholdMode?repeatedFillColor(p?.fill?.colors,i):undefined)??s.color??'#5470c6';
    const gradient=kind==='gradient'?p?.gradient:undefined,pattern=kind==='pattern'?p?.fill?.pattern:undefined,decal=patternDecal(pattern,i,color,opacity);
    const image=kind==='image'?rasterPattern(p?.fill?.image,i,raster):undefined,fill=gradient?thresholdRefresh?emptyThresholdGradient():gradientColor({...s,color},gradient,i):pattern?s.kind==='column'&&s.thresholds?.length?statefulPattern(pattern,i,color,opacity):'transparent':image??color;
    const stroke=m.legacyLabelRules&&(s.kind==='line'||p?.stroke?.fill?.kind==='solid')?undefined:p?.stroke?.fill,strokeKind=atSeries(stroke?.kind,i),strokeColor=stroke?.colors?.[i]??s.strokeColor??color,strokeOpacity=atSeries(stroke?.opacity,i);
    const strokePaint=strokeKind==='gradient'&&p?.stroke?.gradient?gradientColor({...s,color:strokeColor,opacity:strokeOpacity??s.opacity},p.stroke.gradient,i):strokeKind==='pattern'?strokePattern(stroke?.pattern,i,strokeColor)??strokeColor:strokeKind==='image'?rasterPattern(stroke?.image,i,raster)??strokeColor:strokeColor;
    const legacyLineFill=!!(m.legacyLabelRules||thresholdMode)&&s.kind==='line'&&!!p?.fill,lineFill=legacyLineFill?(kind==='gradient'?continuous?continuousColor(s,axis,project):thresholdRefresh?emptyThresholdGradient():gradient?gradientColor({...s,color:strokeColor},gradient,i):strokePaint:kind==='pattern'?statefulPattern(pattern,i,strokeColor,opacity):kind==='image'?image??strokePaint:strokePaint):undefined;
    const marker=b.layout?.markers,markerSize=atSeries(b.layout?.markerSize,i),shadow=shadowOptions(p?.shadow,i),labelSeries=brushLabels?.series[i],showLabel=!!brushLabels&&!!labelSeries&&labelVisible(brushLabels,labelSeries),raw=continuous||thresholdMode&&(s.kind==='line'||s.kind==='area')&&s.thresholds?.length?s.points.map(([t,v])=>[t,v]):thresholdData(brushStack?.values(s)??s),data=thresholdMode&&s.kind==='column'?thresholdColumnPaint(raw,s,kind,color,opacity,!!p?.fill?.colors?.length,pattern,i,image):raw;
    const label=showLabel&&brushLabels&&labelSeries?{show:true,position:'top',...dataLabelStyle(brushLabels,i),formatter:(v:unknown)=>dataLabel(brushLabels,labelSeries,v,false,undefined,brushSnapshot)}:{show:false};
    return {stack:s.stack===undefined?undefined:prefix+overviewKey(s),id:'brush-'+s.id,name:'brush-'+s.id,type:s.kind==='column'?'bar':s.kind==='scatter'?'scatter':'line',xAxisIndex:1,yAxisIndex:m.axes.length,data:showLabel&&brushLabels?labeledPoints(brushLabels,i,data):data,label,showSymbol:showLabel||(markerSize??0)>0,symbol:symbol(atSeries(marker?.shape,i)),symbolSize:markerSize!==undefined?markerSize*2:showLabel&&s.kind!=='column'&&s.kind!=='scatter'?1:undefined,symbolOffset:marker&&(marker.offsetX!==undefined||marker.offsetY!==undefined)?[marker.offsetX??0,marker.offsetY??0]:undefined,silent:true,connectNulls:false,smooth:s.curve==='smooth'||s.curve==='monotoneCubic',...(s.curve==='monotoneCubic'?{smoothMonotone:'x'}:{}),...(s.curve==='stepline'?{step:'end'}:{}),lineStyle:{...shadow,color:continuous&&(!m.legacyLabelRules||s.kind==='line')?continuousColor(s,axis,project):lineFill??strokePaint,width:s.width??5,type:seriesDash(s),cap:s.strokeCap,opacity:continuous&&(!m.legacyLabelRules||s.kind==='line')||strokeKind==='gradient'||legacyLineFill&&(kind==='pattern'||kind==='gradient')?1:legacyLineFill?opacity:strokeOpacity??(s.kind==='area'?1:s.opacity)},itemStyle:{...shadow,color:s.kind==='column'?fill:atSeries(marker?.colors,i)??color,opacity:s.kind==='column'&&(gradient||pattern)?1:atSeries(marker?.opacity,i)??s.opacity??1,borderColor:s.kind==='column'?(s.width??0)>0?s.strokeColor??color:undefined:alphaColor(atSeries(marker?.borderColors,i)??'#fff',atSeries(marker?.borderOpacity,i)),borderWidth:s.kind==='column'?(s.width??0)>0?s.width:undefined:atSeries(marker?.borderWidth,i),borderType:s.kind==='column'?(s.width??0)>0?seriesDash(s):undefined:!atSeries(marker?.borderDash,i)?undefined:[atSeries(marker?.borderDash,i),atSeries(marker?.borderDash,i)],decal:s.kind==='column'&&thresholdMode&&s.thresholds?.length?undefined:s.kind==='column'||s.kind==='area'?decal:undefined},...(s.kind==='area'?{areaStyle:{...shadow,opacity:continuous||gradient||pattern?1:opacity,color:continuous?continuousColor(s,axis,project,true):fill}}:{}),tooltip:{show:false}};
   });
   const overviewDecorations=axisDecorationOverlays({...brushModel,axes:[{...ba,id:'overview'}]}, {xAxis:(opts.xAxis as Options[])[1],yAxis:[(opts.yAxis as Options[])[m.axes.length]]},1,m.axes.length,'opencharts-brush-',decorationTicks);
   opts.series=[...(opts.series as unknown[]),...overview,...overviewDecorations];
   const end=domain.max,start=domain.min,mainRange=m.presentation?.x?.range,initial=Math.max(start,end-(mainRange??b.selectionSpan)),fixed=mainRange===undefined?{}:{minValueSpan:mainRange,maxValueSpan:mainRange,zoomLock:true};
   opts.dataZoom=[{id:'opencharts-brush-inside',type:'inside',xAxisIndex:0,filterMode:'none',startValue:initial,endValue:end,...fixed},{id:'opencharts-brush-slider',type:'slider',xAxisIndex:0,filterMode:'none',startValue:initial,endValue:end,showDataShadow:false,bottom,height:18,...fixed}];
  }
  return omitUndefined(opts);
}
// Group membership is local to this module and lifetime of connected cards.
const zoomGroups=new Map<string,Set<EChartsRenderer>>();
const linkedCards=new Set<EChartsRenderer>();
let brushRevision=0;
type TimeWindow={min:number;max:number};
function brushTimeBounds(m:ChartModel):TimeWindow|undefined{
 const max=m.end,range=m.brush?.layout?.x?.range,min=range!==undefined&&max!==undefined?max-range:m.start;
 return min!==undefined&&max!==undefined&&Number.isFinite(min)&&Number.isFinite(max)&&Math.abs(min)<=8640000000000000&&Math.abs(max)<=8640000000000000&&max>min?{min,max}:undefined;
}
function horizontalBarDomain(m:ChartModel):TimeWindow|undefined{
 const p=m.presentation,a=m.axes[0],x=p?.x;
 return p?.engineType==='bar'&&p.bar?.horizontal&&!p.bar.funnel&&!m.brush&&!p.responsive?.length&&!p.zoom?.enabled&&m.axes.length===1&&m.series.every(s=>s.kind==='column'&&s.stack===undefined)&&x?.min!==undefined&&x.max!==undefined&&x.max>x.min&&x.range===undefined&&x.axisType!=='category'&&a&&!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter&&a.min!==undefined&&a.max!==undefined&&a.max>a.min?{min:a.min,max:a.max}:undefined;
}
function horizontalRangeDomain(m:ChartModel):TimeWindow|undefined{
 const a=m.axes[0];return m.presentation?.engineType==='rangeBar'&&m.presentation.bar?.horizontal&&m.axes.length===1&&!m.presentation.responsive?.length&&a&&!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter&&a.min!==undefined&&a.max!==undefined&&a.max>a.min?{min:a.min,max:a.max}:undefined;
}
function timeBounds(m:ChartModel):TimeWindow|undefined{
 // Horizontal rangeBars expose their value endpoint axis as physical X;
 // ordinal timestamp row labels never constitute the brush domain.
 if(m.presentation?.engineType==='rangeBar'&&m.presentation.bar?.horizontal)return horizontalRangeDomain(m);
 if(m.brush)return brushTimeBounds(m);
 const x=m.presentation?.x,max=x?.max??m.end,min=x?.range!==undefined&&max!==undefined?max-x.range:x?.min??m.start;
 return min!==undefined&&max!==undefined&&Number.isFinite(min)&&Number.isFinite(max)&&max>min?{min,max}:undefined;
}
// Range.getMinMaxX applies an explicit range after the selected max. Keep
// the full retained history as the native base while a source owns the target.
function linkedTimeBounds(m:ChartModel):TimeWindow|undefined{
 if(m.presentation?.x?.range===undefined)return timeBounds(m);
 const min=m.start,max=m.end;
 return min!==undefined&&max!==undefined&&Number.isFinite(min)&&Number.isFinite(max)&&max>min?{min,max}:undefined;
}
function linkedTargetWindow(m:ChartModel,window:TimeWindow):TimeWindow|undefined{
 const bounds=linkedTimeBounds(m);if(!bounds)return;
 const max=Math.min(bounds.max,window.max),overlap=Math.max(bounds.min,window.min);
 if(max<=overlap)return;
 const width=m.presentation?.x?.range,min=width===undefined?overlap:Math.max(bounds.min,max-width);
 return max>min?{min,max}:undefined;
}
// Raw numeric or explicitly automatic bounds. Multi-axis is linear only;
// a single log axis follows the reference small-raw-range fallback. Reference
// Range.getMinYMaxY supplies per-series extrema and Scales.scaleMultipleYAxes
// aggregates those extrema for each axis's assigned members independently.
function niceWindowAxes(axes:readonly Omit<Axis,'id'>[]):boolean{
 return axes.every(a=>!a.nice||(!a.log||!a.minFormatter&&!a.maxFormatter)&&(a.ticks===undefined||Number.isInteger(a.ticks)&&a.ticks>0)&&(a.interval===undefined||a.interval>0)&&(a.min===undefined||a.max===undefined||a.max>a.min) );
}
function linkedStructuredAutoScaleAllowed(m:ChartModel):boolean{
 return !!m.axes.length&&!m.presentation?.bar?.horizontal&&niceWindowAxes(m.axes)&&(!m.presentation?.responsive?.length||m.presentation.zoom?.enabled===true&&m.presentation.zoom.autoScaleY===true&&m.presentation.zoom.axisType!=='y'&&m.presentation.zoom.axisType!=='xy')&&m.axes.every(a=>(!a.log||(a.min===undefined||a.min>0)&&(a.max===undefined||a.max>0))&&(!a.log||!a.minFormatter&&!a.maxFormatter)&&(a.linkedAutoMin!==false||a.min!==undefined||!!a.minFormatter)&&(a.linkedAutoMax!==false||a.max!==undefined||!!a.maxFormatter)&&(!a.log||a.linkedAutoMin===undefined&&a.linkedAutoMax===undefined||a.linkedAutoMin===true&&a.linkedAutoMax===true));
}
// Independent raw scalar axis members; HA native bounds are numeric overrides
// resolved from history, not raw viewport-auto bounds (MIT card refresh).
function manualScalarMultiAxisAllowed(m:ChartModel):boolean{
 return (!m.chartKind||m.chartKind==='timeline')&&!structuredKind(m.presentation?.engineType)&&m.axes.length>1&&!m.presentation?.responsive?.length&&!m.presentation?.bar?.horizontal&&!m.series.some(s=>s.stack!==undefined)&&m.axes.every(a=>!a.log&&!a.nice&&!a.minFormatter&&!a.maxFormatter);
}
function manualWindowAllowed(m:ChartModel):boolean{
 return structuredKind(m.presentation?.engineType)?linkedStructuredAutoScaleAllowed(m):manualScalarMultiAxisAllowed(m);
}
// Scales.niceScale defines the density budget from SVG height, a 1/2/5
// decade lattice, an authored step normalized to the active magnitude,
// endpoint locking and a shared count for subsequent mapped axes. Keep this
// mathematical domain resolver separate from ECharts tick/layout rendering.
type NiceDomain=NumericRange&{interval:number;count:number};
function niceTickBudget(height:number):{preferred:number;limit:number}{
 const limit=Math.max(2,(height-100)/15),bucket=Math.min(27,Math.max(1,Math.round(limit/2)));
 return {limit,preferred:bucket===1?2:bucket<=3?4:bucket<=17?6:bucket<=26?12:24};
}
function integralRatio(a:number,b:number):boolean{const q=a/b;return Number.isFinite(q)&&Math.abs(q-Math.round(q))<1e-7;}
function commonInterval(a:number,b:number):number{
 // Work in a bounded integer lattice to avoid floating remainder loops.
 const unit=10**(Math.floor(Math.log10(Math.max(a,b)))-7);
 if(!(unit>0)||!Number.isFinite(unit))return a;
 let x=Math.round(a/unit),y=Math.round(b/unit);
 if(!x||!y)return a;
 while(y){const r=x%y;x=y;y=r;}
 return x*unit;
}
function reducedNiceCount(n:number,limit:number):number{
 if(n<=limit)return n;
 // The reference keeps a subset of ticks by contiguous products of the
 // sorted prime factors. Enumerate the legal reductions, not individual ticks.
 if(!Number.isSafeInteger(n)||n>100000000)return 1;
 const factors:number[]=[];let remaining=n;
 for(let d=2;d*d<=remaining;d++)while(remaining%d===0){factors.push(d);remaining/=d;}
 if(remaining>1)factors.push(remaining);
 for(let len=1;len<factors.length;len++)for(let at=0;at+len<=factors.length;at++){const divisor=factors.slice(at,at+len).reduce((a,b)=>a*b,1);if(n/divisor<limit)return n/divisor;}
 return 1;
}
function automaticNiceWindow(min:number,max:number,fixedMin:boolean,fixedMax:boolean,a:Axis,height:number,inherited:number|undefined,multi:boolean,integerPrimary=false):NiceDomain{
 if(min===max){const v=min;min=v===0?0:v-1;max=v===0?2:v+1;}
 const budget=niceTickBudget(height),ticks=a.ticks??inherited??budget.preferred,explicit=a.ticks!==undefined||inherited!==undefined,span=max-min;
 const fallback={min,max,interval:span>0?span/Math.max(1,ticks):1,count:Math.max(1,ticks)};
 if(!(span>0)||!Number.isFinite(span))return fallback;
 const snapMin=!fixedMin&&min>0&&min/span<0.15,snapMax=!fixedMax&&max<0&&-max/span<0.15;
 let lo=snapMin?0:min,hi=snapMax?0:max;
 const lockLo=fixedMin||snapMin,lockHi=fixedMax||snapMax,nominal=(hi-lo)/ticks;
 if(!(nominal>0)||!Number.isFinite(nominal))return fallback;
 const decade=10**Math.floor(Math.log10(nominal));
 let step=a.interval===undefined?decade*([1,2,5,10].find(v=>v*decade>=nominal*(1-1e-12))??10):a.interval*(a.nice?10**(Math.floor(Math.log10(nominal))-Math.floor(Math.log10(a.interval))):1);
 if(!(step>0)||!Number.isFinite(step))return fallback;
 let count:number;
 if(lockLo&&lockHi){
  const range=hi-lo,crude=range/ticks;
  if(explicit){
   if(a.interval===undefined)step=crude;
   else if(!integralRatio(range,step)){const common=commonInterval(step,crude);step=common>0&&crude/common<10?common:crude;}
   else if(integralRatio(step,crude))step=crude;
  }else if(!integralRatio(range,step)){
   if(a.interval!==undefined)step=crude;
   else{const common=commonInterval(range,step);step=common>0&&range/common<budget.limit?common:range/Math.ceil(range/step);}
  }
 }else if(!lockLo&&!lockHi){
  const rawHi=hi,rawLo=lo;
  lo=Math.floor(lo/step+1e-12)*step;
  if(multi&&explicit){
   if(lo+step*ticks<rawHi)step*=2;
   hi=lo+step*ticks;
   if(lo>0&&lo<Math.abs(rawHi-hi)){lo=0;hi=step*ticks;}
   if(hi<0&&-hi<Math.abs(rawLo-lo)){hi=0;lo=-step*ticks;}
  }else hi=Math.ceil(hi/step-1e-12)*step;
 }else if(lockLo){
  if(explicit)hi=lo+step*ticks;
  else{const rawHi=hi;hi=Math.ceil(hi/step-1e-12)*step;const common=commonInterval(Math.abs(hi-lo),step);if(common>0&&(hi-lo)/common>budget.limit)hi=lo+Math.ceil((rawHi-lo)/step-1e-12)*step;}
 }else{
  if(explicit)lo=hi-step*ticks;
  else{const rawLo=lo;lo=Math.floor(lo/step+1e-12)*step;const common=commonInterval(Math.abs(hi-lo),step);if(common>0&&(hi-lo)/common>budget.limit)lo=hi-Math.ceil((hi-rawLo)/step-1e-12)*step;}
 }
 const extent=hi-lo;
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(extent>0))return fallback;
 if(!integralRatio(extent,step))step=commonInterval(extent,step);
 count=Math.max(1,Math.round(extent/step));
 if(!Number.isFinite(count))return fallback;
 // A default integer-only small range should not sprout subinteger ticks.
 if(!explicit&&a.nice&&integerPrimary&&Number.isInteger(extent)&&extent>=1&&count>extent)count=extent;
 const visibleCount=a.nice||!explicit&&a.interval===undefined?reducedNiceCount(count,budget.limit):count;
 return {min:Number(lo.toPrecision(14)),max:Number(hi.toPrecision(14)),interval:extent/visibleCount,count:visibleCount};
}
function linkedStructuredAxis(m:ChartModel,range:TimeWindow,selected?:Record<string,boolean>,index=0,height=400,shared?:{count?:number;integerPrimary?:boolean}):Options{
 const a=m.axes[index]!,kind=m.presentation?.engineType;let lo=Infinity,hi=-Infinity;
 for(const s of m.series){if(!visibleSeries(s,selected)||(s.axis??m.axes[0]?.id)!==a.id)continue;const extent=structuredKind(kind)?structuredWindowExtent(kind,s.structuredPoints??[],range.min,range.max):scalarWindowExtent(s.points,range.min,range.max);if(extent){lo=Math.min(lo,extent[0]);hi=Math.max(hi,extent[1]);}}
 const tuple=structuredKind(kind);let min=tuple&&a.linkedAutoMin||a.min===undefined?lo:a.min,max=tuple&&a.linkedAutoMax||a.max===undefined?hi:a.max;
 // Range.getMinMaxY applies authored bound functions to each mapped axis's
 // visible extrema, after tuple endpoints have been gathered. Never invoke
 // user callbacks on an empty window or expose nonfinite/reversed bounds.
 if(tuple&&Number.isFinite(lo)&&Number.isFinite(hi)){if(a.minFormatter)min=a.minFormatter(lo);if(a.maxFormatter)max=a.maxFormatter(hi);}
 // No finite tuple or incompatible fixed bound: keep the independent scale
 // rather than exposing sentinel, nonfinite or inverted coordinates.
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||!Number.isFinite(min)||!Number.isFinite(max)||min>max||a.log&&(min<=0||max<=0))return {min:a.min??'dataMin',max:a.max??'dataMax',...(a.log?{type:'log',logBase:a.logBase}: {})};
 // The pinned Scales.setYScaleForIndex marks a log axis invalid when
 // raw range <= 5, and CoreUtils then uses raw linear coordinates.
 // Do not implement this by logarithmically transforming tuple values.
 if(tuple&&(a.nice||!a.log&&m.axes.length>1&&m.axes.some(v=>v.nice))){
  // Scales.logarithmicScaleNice expands positive raw endpoints to powers
  // of the configured base. A raw span <= 5 uses the linear nice branch.
  if(a.log&&max-min>5){const base=a.logBase??10,l=base**Math.floor(Math.log(min)/Math.log(base)+1e-12),h=base**Math.ceil(Math.log(max)/Math.log(base)-1e-12);if(l>0&&Number.isFinite(h)&&h>l)return {min:l,max:h,type:'log',logBase:a.logBase,interval:null};}
  const fixedMin=!a.linkedAutoMin&&(a.min!==undefined||!!a.minFormatter),fixedMax=!a.linkedAutoMax&&(a.max!==undefined||!!a.maxFormatter),d=automaticNiceWindow(min,max,fixedMin,fixedMax,a,height,shared?.count,m.axes.length>1,shared?.integerPrimary);
  if(shared&&shared.count===undefined)shared.count=d.count;
  return {min:d.min,max:d.max,...(a.log?{type:'value',logBase:a.logBase,interval:d.interval}:a.interval!==undefined||a.ticks===undefined||m.axes.length>1?{interval:d.interval}:{})};
 }
 return {min,max,...(a.log?{type:max-min<=5?'value':'log',logBase:a.logBase}: {})};
}
function linkedStructuredAxes(m:ChartModel,range:TimeWindow,selected:Record<string,boolean>|undefined,height:number):Options[]{const shared:{count?:number;integerPrimary?:boolean}={};if(structuredKind(m.presentation?.engineType)&&m.axes.some(a=>a.nice)){shared.integerPrimary=m.series.every(s=>{if(!visibleSeries(s,selected)||!s.points.length)return true;let first=0,last=s.points.length-1;while(first<last&&s.points[first]![0]<range.min)first++;while(last>first&&s.points[last]![0]>range.max)last--;for(let i=first;i<=last;i++){const v=s.points[i]![1];if(v!==null&&!Number.isInteger(v)&&!String(v).includes('e'))return false;}return true;});}return m.axes.map((_,i)=>linkedStructuredAxis(m,range,selected,i,height,shared));}
function tupleNiceLogGesture(m:ChartModel):boolean{return structuredKind(m.presentation?.engineType)&&logYGesture(m)&&!!m.axes[0]?.nice;}
function tupleNiceLogZoom(m:ChartModel):boolean{return tupleNiceLogGesture(m)&&logYZoom(m);}
// Raw selected endpoints are the authored bounds in the reference zoom
// update. Only the displayed logarithmic scale rounds to base powers.
function niceLogView(a:Axis,r:NumericRange,height:number):Options{if(r.max-r.min>5&&r.min>0){const base=a.logBase??10,min=base**Math.floor(Math.log(r.min)/Math.log(base)+1e-12),max=base**Math.ceil(Math.log(r.max)/Math.log(base)-1e-12);if(min>0&&Number.isFinite(max)&&max>min)return {min,max,type:'log',interval:null};}const d=automaticNiceWindow(r.min,r.max,true,true,a,height,undefined,false);return {min:d.min,max:d.max,type:'value',interval:d.interval};}
function mixedTupleLogGesture(m:ChartModel):boolean{return structuredKind(m.presentation?.engineType)&&m.axes.length>1&&m.axes.some(a=>a.log)&&(arrayYZoom(m)||!!m.presentation?.selection?.enabled&&m.presentation.selection.axisType!=='x');}
function tupleResolvedGesture(m:ChartModel):boolean{return mixedTupleLogGesture(m)||structuredKind(m.presentation?.engineType)&&!m.presentation?.bar?.horizontal&&m.axes.every(a=>!a.log)&&m.axes.some(a=>a.nice||a.minFormatter||a.maxFormatter)&&(arrayYZoom(m)||!!m.presentation?.selection?.enabled&&m.presentation.selection.axisType!=='x');}
function fullTupleGestureAxes(m:ChartModel,selected:Record<string,boolean>|undefined,height:number):Options[]{return linkedStructuredAxes(m,{min:-8.64e15,max:8.64e15},selected,height);}
// Responsive array replacement changes axis membership as well as scale
// configuration. Numeric bounds alone are not topology: ordinary refresh
// and same-membership breakpoint changes retain the active zoom window.
function tupleGestureMode(m:ChartModel):string{const p=m.presentation,z=p?.zoom,s=p?.selection;return JSON.stringify([!!z?.enabled,z?.enabled?z.axisType:undefined,z?.enabled?z.initialMode:undefined,!!s?.enabled,s?.enabled?s.axisType:undefined,s?.enabled?s.initialMode:undefined]);}
function tupleGestureTopology(m:ChartModel):string{return JSON.stringify([m.axes.map(a=>[a.id,!!a.log,!!a.nice,!!a.reversed,a.log?a.logBase??10:undefined]),m.series.map(s=>[s.id,s.axis??m.axes[0]?.id])]);}
function tupleYGesture(m:ChartModel):boolean{return zoomAxes(m).includes('y')||!!m.presentation?.selection?.enabled&&m.presentation.selection.axisType!=='x';}
export class EChartsRenderer implements Renderer {
  private niceLogWindow?:NumericRange;
  private mixedLogWindows=new Map<number,NumericRange>();
  private zoomMode:BrushMode='pan';private zoomDispatching?:'zoom'|'reset';private selectedRange?:RangeSelection;private brushListening=false;private cursorListening=false;private cursorSyncing=false;
  zoom(action:ZoomAction):void{
   if(this.disposed||!this.instance.dispatchAction||!this.model)return;
   if(action==='zoom'||action==='pan'||action==='selection'){
    if(action==='selection'&&!this.model.presentation?.selection?.enabled||action==='zoom'&&!this.model.presentation?.zoom?.enabled)return;
    this.zoomMode=action;this.applyBrushMode();
    if(this.model.presentation?.zoom?.enabled)this.instance.setOption({dataZoom:zoomTargets(this.model).map(({id,axis})=>({id,type:'inside',moveOnMouseMove:(!arrayYZoom(this.model!)||axis==='x')&&action==='pan',zoomOnMouseWheel:!arrayYZoom(this.model!)&&action==='zoom'&&this.model!.presentation!.zoom!.wheel!==false}))},{notMerge:false});return;
   }
   if(!this.model.presentation?.zoom?.enabled)return;
   const axes=zoomAxes(this.model);
   if(arrayYZoom(this.model)){
    const old=this.instance.getOption?.()?.dataZoom??[],z=old.find((v:any)=>v.id==='opencharts-zoom-x'),start=Number(z?.start??0),end=Number(z?.end??100),mid=(start+end)/2,width=Math.min(100,Math.max(0.1,(end-start)*(action==='zoomin'?0.5:2))),from=Math.min(100-width,Math.max(0,mid-width/2));
    // Pinned Toolbar zoomIn/zoomOut changes X and restores initial Y.
    const batch=zoomTargets(this.model).map(({id,axis})=>axis==='y'||action==='reset'?{dataZoomId:id,start:0,end:100}:{dataZoomId:id,start:from,end:from+width});this.dispatchZoom({type:'dataZoom',batch},action==='reset'?'reset':'zoom',action!=='reset');return;
   }
   if(axes.includes('y')){const old=this.instance.getOption?.()?.dataZoom??[];const batch=zoomTargets(this.model).map(({id})=>{const z=old.find((v:any)=>v.id===id),start=Number(z?.start??0),end=Number(z?.end??100);if(action==='reset')return {dataZoomId:id,start:0,end:100};const mid=(start+end)/2,width=Math.min(100,Math.max(0.1,(end-start)*(action==='zoomin'?0.5:2))),from=Math.min(100-width,Math.max(0,mid-width/2));return {dataZoomId:id,start:from,end:from+width};});this.dispatchZoom({type:'dataZoom',batch},action==='reset'?'reset':'zoom');return;}
   const old=this.instance.getOption?.()?.dataZoom?.[0],start=Number(old?.start??0),end=Number(old?.end??100);
   if(action==='reset'){this.dispatchZoom({type:'dataZoom',start:0,end:100},'reset');return;}
   const mid=(start+end)/2,width=Math.min(100,Math.max(0.1,(end-start)*(action==='zoomin'?0.5:2)));
   const from=Math.min(100-width,Math.max(0,mid-width/2));this.dispatchZoom({type:'dataZoom',start:from,end:from+width},'zoom');
  }
  invokeToolbar(callback:import('../core/model.js').ChartEventCallback,event:unknown):void{if(this.disposed||!this.model)return;callback(this.eventContext(),this.proposedRange(),event);}
  private nativeAxisExtent(axis:'x'|'y',index:number):NumericRange|undefined{
   const engine=this.instance as EngineInstance&{getModel?:()=>{getComponent?:(type:string,index:number)=>{axis?:{scale?:{getExtent?:()=>number[]}}}}};
   const extent=engine.getModel?.()?.getComponent?.(axis+'Axis',index)?.axis?.scale?.getExtent?.();
   if(extent?.length===2&&extent.every(Number.isFinite)&&extent[1]!>extent[0]!)return {min:extent[0]!,max:extent[1]!};
   // Pure option tests may supply explicit authored bounds instead.
   const a=this.model?.axes[index];if(axis==='y'&&this.model&&tupleNiceLogGesture(this.model)){const d=fullTupleGestureAxes(this.model,this.instance.getOption?.()?.legend?.[0]?.selected,this.viewport().height)[index];if(typeof d?.min==='number'&&typeof d.max==='number'&&d.max>d.min)return {min:d.min,max:d.max};}if(axis==='y'&&this.model&&tupleResolvedGesture(this.model))return this.axisBounds('y',index);if(axis==='y'&&a?.min!==undefined&&a.max!==undefined&&a.max>a.min)return {min:a.min,max:a.max};
   if(axis==='y'&&index===0&&this.model&&logYGesture(this.model))return logGestureDomain(this.model,this.instance.getOption?.()?.legend?.[0]?.selected);
   if(axis==='y'&&this.model&&structuredKind(this.model.presentation?.engineType))return this.axisBounds('y',index);
   return axis==='x'&&this.model?timeBounds(this.model):undefined;
  }
  private logGestureRange(range:NumericRange):NumericRange|undefined{
   const a=this.model?.axes[0],extent=this.nativeAxisExtent('y',0);
   if(!a?.log||!extent||a.nice&&!(this.model&&tupleNiceLogGesture(this.model))||a.reversed&&!structuredKind(this.model?.presentation?.engineType))return;
   // Recover the native rectangle fraction, then apply the raw reference
   // ratio in the current domain. The short raw range fallback is linear.
   const axisType=this.instance.getOption?.()?.yAxis?.[0]?.type,logarithmic=axisType!==undefined?axisType==='log':extent.max-extent.min>5;if(logarithmic&&(extent.min<=0||range.min<=0))return;
   const f=(v:number)=>logarithmic?Math.log(v):v,lo=f(extent.min),span=f(extent.max)-lo;
   if(!(span>0))return;const project=(v:number)=>extent.min+(extent.max-extent.min)*(f(v)-lo)/span;
   const low=project(range.min),high=project(range.max),min=a.reversed?extent.max-(high-extent.min):low,max=a.reversed?extent.max-(low-extent.min):high;if(Number.isFinite(min)&&Number.isFinite(max)&&max>min)return {min,max};
  }
  // The reference uses the same physical rectangle on every mapped axis.
  // Convert the first native scale's coordinate values back to that fraction,
  // including log coordinates and inversion; never interpolate tuple data.
  private mappedGestureRanges(range:NumericRange):NumericRange[]|undefined{
   const m=this.model;if(!m)return;
   const extents=m.axes.map((_,i)=>this.nativeAxisExtent('y',i)),first=extents[0];if(!first||extents.some(a=>!a))return;
   const type=this.instance.getOption?.()?.yAxis?.[0]?.type,log=!!m.axes[0]?.log&&(type===undefined?first.max-first.min>5:type==='log');if(log&&(first.min<=0||range.min<=0))return;
   const f=(v:number)=>log?Math.log(v):v,origin=f(first.min),span=f(first.max)-origin;if(!(span>0))return;
   const rawLo=(f(range.min)-origin)/span,rawHi=(f(range.max)-origin)/span,lo=m.axes[0]?.reversed?1-rawHi:rawLo,hi=m.axes[0]?.reversed?1-rawLo:rawHi;
   if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(hi>lo))return;
   return extents.map(a=>({min:a!.min+(a!.max-a!.min)*lo,max:a!.min+(a!.max-a!.min)*hi}));
  }
  private selectionPayload(range:RangeSelection):unknown{
   const m=this.model;
   if(m&&(horizontalRangeDomain(m)||horizontalBarDomain(m))&&range.xaxis)return {xaxis:{...range.xaxis},yaxis:null};
   if(!m||!range.yaxis)return range;
   if(m.axes.length===1&&m.axes[0]?.log){
    // CoreUtils raw yRange / gridHeight is independent of logYRatio.
    // The brush reports native log-domain values; recover the pixel
    // fractions and use the pinned raw linear gesture ratio instead.
    const xaxis=range.xaxis??this.nativeAxisExtent('x',0),y=this.logGestureRange(range.yaxis);
    return xaxis&&y?{xaxis,yaxis:[y]}:undefined;
   }
   if(m.axes.length<2&&!structuredKind(m.presentation?.engineType))return range;
   if(!structuredKind(m.presentation?.engineType)&&m.axes.some(a=>a.log||a.reversed||a.nice||a.minFormatter||a.maxFormatter))return undefined;
   const xaxis=range.xaxis??this.nativeAxisExtent('x',0),yaxis=this.mappedGestureRanges(range.yaxis);
   return xaxis&&yaxis?{xaxis,yaxis}:undefined;
  }
  private readonly brushEnded=(e?:any)=>{
   const m=this.model;if(this.disposed||!m||this.zoomMode==='pan')return;
   let range=brushRange(e?.areas?.[0]);
   // Native brush coordinates are physical X values on horizontal bars.
   // Source selectionDrawn maps the rectangle fraction into logical X.
   const physical=horizontalBarDomain(m),logical=timeBounds(m);
   if(physical&&range?.xaxis&&logical){const map=(v:number)=>logical.min+(logical.max-logical.min)*(v-physical.min)/(physical.max-physical.min);range={...range,xaxis:{min:map(range.xaxis.min),max:map(range.xaxis.max)}};}
   if(this.zoomMode==='selection'){this.selectedRange=range;if(range){const payload=this.selectionPayload(range);if(payload!==undefined)this.emit('selection',this.eventContext(),payload);if(this.model?.presentation?.linkedBrush?.enabled&&range.xaxis){this.emit('brushScrolled',this.eventContext(),range);this.broadcastBrush(range.xaxis);}}else if(m.presentation?.linkedBrush?.enabled&&!m.presentation.events?.selection){for(const peer of this.brushTargets())peer.releaseBrush(this);}return;}
   if(!m.presentation?.zoom?.enabled||!range||!this.instance.dispatchAction)return;
   if(logYZoom(m)&&range.yaxis){const y=this.logGestureRange(range.yaxis);if(!y)return;range.yaxis=y;range.yaxes=[y];if(m.presentation.zoom.axisType==='y')range.xaxis=this.axisBounds('x');}
   else if(arrayYZoom(m)&&range.yaxis){
    const ranges=this.mappedGestureRanges(range.yaxis);if(!ranges)return;
    range.yaxes=ranges;range.yaxis=ranges[0];
    if(m.presentation.zoom.axisType==='y')range.xaxis=this.axisBounds('x');
   }
   const batch=(this.rangeAction(range).batch as Options[]);
   if(!batch.length)return;
   this.instance.dispatchAction({type:'brush',brushId:'opencharts-range',areas:[]},{silent:true});
   this.dispatchZoom({type:'dataZoom',batch},'zoom');
  };
  private listenBrush(enabled:boolean):void{
   if(enabled===this.brushListening)return;this.brushListening=enabled;
   if(enabled)this.instance.on?.('brushEnd',this.brushEnded);else this.instance.off?.('brushEnd',this.brushEnded);
  }
  private applyBrushMode(restore=false):void{
   const m=this.model;if(!m||!needsRangeBrush(m)||!this.instance.dispatchAction)return;
   const p=m.presentation,selection=this.zoomMode==='selection',axis=selection?p?.selection?.axisType:p?.zoom?.axisType??'x';
   const active=this.zoomMode!=='pan'&&axis!==undefined;
   // Disable native brush when panning; style is attached to the newly armed brush.
   this.instance.setOption({brush:{id:'opencharts-range',brushStyle:brushStyle(selection?p?.selection?.style:p?.zoom?.area,selection)}},{notMerge:false});
   this.instance.dispatchAction({type:'takeGlobalCursor',key:'brush',brushOption:{brushType:active?brushType(axis!):false,brushMode:'single'}},{silent:true});
   if(selection&&restore&&this.selectedRange&&axis){const physical=horizontalBarDomain(m),logical=timeBounds(m),r=this.selectedRange.xaxis;let display=this.selectedRange;if(physical&&logical&&r){const map=(v:number)=>physical.min+(physical.max-physical.min)*(v-logical.min)/(logical.max-logical.min);display={...display,xaxis:{min:map(r.min),max:map(r.max)}};}if(structuredKind(m.presentation?.engineType)&&axis==='xy'&&display.xaxis&&!display.yaxis){const yaxis=this.nativeAxisExtent('y',0);if(yaxis)display={...display,yaxis};}const area=brushArea(display,axis);if(area)this.instance.dispatchAction({type:'brush',brushId:'opencharts-range',areas:[area]},{silent:true});}
   if(!selection)this.instance.dispatchAction({type:'brush',brushId:'opencharts-range',areas:[]},{silent:true});
  }
  private readonly pointerChanged=(e?:any)=>{
   if(this.cursorSyncing||!this.group)return;const t=e?.axesInfo?.find((a:any)=>a.axisDim==='x'&&a.axisIndex===0)?.value;
   if(typeof t!=='number'||!Number.isFinite(t))return;
   for(const peer of [...(zoomGroups.get(this.group)??[])])if(peer!==this)peer.receiveCursor(t);
  };
  private readonly pointerOut=()=>{
   if(this.cursorSyncing||!this.group)return;
   for(const peer of [...(zoomGroups.get(this.group)??[])])if(peer!==this)peer.receiveCursor(undefined);
  };
  private listenCursor(enabled:boolean):void{
   if(enabled===this.cursorListening)return;this.cursorListening=enabled;
   for(const [event,handler] of [['updateAxisPointer',this.pointerChanged],['globalout',this.pointerOut]] as const){if(enabled)this.instance.on?.(event,handler);else this.instance.off?.(event,handler);}
  }
  private receiveCursor(t:number|undefined):void{
   const m=this.model;if(this.disposed||!m||!this.instance.dispatchAction||m.presentation?.tooltip?.shared===false||m.presentation?.tooltip?.intersect===true||m.presentation?.tooltip?.show===false)return;
   const window=this.visibleWindow()??timeBounds(m);
   this.cursorSyncing=true;
   try{
    if(t===undefined||!window||t<window.min||t>window.max){this.instance.dispatchAction({type:'updateAxisPointer',currTrigger:'leave'},{silent:true});return;}
    const selected=this.instance.getOption?.()?.legend?.[0]?.selected;
    let best:{seriesIndex:number;dataIndex:number;distance:number}|undefined;
    for(const [i,s] of m.series.entries()){
     if(!visibleSeries(s,selected))continue;
     // Binary search on timestamp; skip null points in either direction.
     let lo=0,hi=s.points.length;while(lo<hi){const j=(lo+hi)>>1;if(s.points[j]![0]<t)lo=j+1;else hi=j;}
     for(const step of [-1,1])for(let j=step===-1?lo-1:lo;j>=0&&j<s.points.length;j+=step){const q=s.points[j]!;if(q[0]<window.min||q[0]>window.max)break;if(q[1]===null)continue;const distance=Math.abs(q[0]-t);if(!best||distance<best.distance)best={seriesIndex:i,dataIndex:j,distance};break;}
    }
    if(!best){this.instance.dispatchAction({type:'updateAxisPointer',currTrigger:'leave'},{silent:true});return;}
    this.instance.dispatchAction({type:'updateAxisPointer',seriesIndex:best.seriesIndex,dataIndex:best.dataIndex,axesInfo:[{axisDim:'x',axisIndex:0,value:t}]},{silent:true});
   }finally{this.cursorSyncing=false;}
  }
  private disposed=false;private model?:ChartModel;
  private readonly rasterTiles=new RasterTiles(()=>{if(!this.disposed&&this.model)this.render(this.model);});
  private group?:string;private syncing=false;private linkedWindow?:TimeWindow;private linkedAutoScale=false;private linkedSource?:EChartsRenderer;private brushRevision=0;private feedbackSource?:EChartsRenderer;
  private eventBindings=new Map<string,(e?:any)=>void>();private surfaceBindings=new Map<string,(e?:any)=>void>();private animationPending=false;private animationReady=false;private mountComplete=false;
  private eventContext():ChartEventContext|undefined{
   const m=this.model;if(!m)return undefined;
   return {id:m.presentation?.chartId,group:m.presentation?.group,w:{globals:tooltipSnapshot(m),get config(){return pointCallbackConfig(m);}}};
  }
  private emit(name:ChartEventName,...args:unknown[]):unknown{
   try{return this.model?.presentation?.events?.[name]?.(...args);}catch(e){console.error('OpenCharts callback '+name,e);return undefined;}
  }
  // Radar native events identify a polygon, not an individual dimension.
  // Resolve the vertex from public native pointer coordinates and the authored
  // indicator bounds; never use private engine symbol fields.
  private radarPointIndex(m:ChartModel,s:Series,i:number,e:any):number{const option=this.instance.getOption?.()?.radar?.[0],x=e?.event?.offsetX,y=e?.event?.offsetY;if(!option||!Number.isFinite(x)||!Number.isFinite(y)||!s.points.length)return -1;const [cx,cy]=option.center??[],radius=option.radius;if(![cx,cy,radius].every(Number.isFinite))return -1;let best=-1,distance=Infinity;const tolerance=Math.max(3,atSeries(m.presentation?.markerSize,i)??3)+2;for(const [j,q] of s.points.entries()){const a=option.indicator?.[j],v=q[1];if(!a||v===null||!(a.max>a.min))continue;const angle=Math.PI/2-2*Math.PI*j/s.points.length,r=radius*(v-a.min)/(a.max-a.min),d=Math.hypot(x-cx-r*Math.cos(angle),y-cy+r*Math.sin(angle));if(d<distance&&d<=tolerance){best=j;distance=d;}}return best;}
  private pointEvent(name:ChartEventName,e?:any):boolean{
   const m=this.model;if(!m||e?.componentType!=='series')return false;
   const i=m.chartKind==='treemap'?m.series.findIndex(s=>s.id===(e.data?.ocSeriesId??e.data?.id)):m.chartKind==='pie'||m.chartKind==='donut'||m.chartKind==='polarArea'?m.series.findIndex(s=>s.id===e.name):m.series.findIndex(s=>s.id===sourceSeriesId(String(e.seriesId)));
   if(i<0)return false;const s=m.series[i]!;if(m.presentation?.engineType==='radar'){const j=this.radarPointIndex(m,s,i,e);if(name==='markerClick'&&j<0)return false;this.emit(name,e.event?.event,this.eventContext(),{seriesIndex:i,dataPointIndex:j,seriesName:s.name,...(j>=0?{value:s.points[j]![1],timestamp:s.points[j]![0]}:{})});return true;}const j=m.chartKind==='treemap'&&s.scalar===undefined?Number(e.data?.ocPoint):m.chartKind&&m.chartKind!=='timeline'?0:Number(e.dataIndex);
   if(!Number.isInteger(j)||j<0||(!m.chartKind||m.chartKind==='timeline')&&j>=s.points.length)return false;
   if(name==='markerClick'&&(m.presentation?.engineType==='heatmap'||(m.chartKind&&m.chartKind!=='timeline')||s.kind==='column'))return false;
   const value=s.structuredPoints?s.structuredPoints[j]?.[1]:s.scalar!==undefined?s.scalar:s.points[j]?.[1],timestamp=s.points[j]?.[0],native=e.event?.event;
   this.emit(name,native,this.eventContext(),{seriesIndex:i,dataPointIndex:j,value,timestamp,seriesName:s.name,meta:pointMetaCopy(s.pointAppearance?.[String(timestamp)]?.meta)});return true;
  }
  private genericEvent(name:ChartEventName,e?:any):void{this.emit(name,e?.event?.event??e?.event??e,this.eventContext(),{seriesIndex:-1,dataPointIndex:-1});}
  private finishAnimation():void{if(!this.animationPending)return;if(!this.mountComplete){this.animationReady=true;return;}this.animationPending=false;this.animationReady=false;this.emit('animationEnd',this.eventContext(),{});}
  private bindSurfaceEvents():void{const surface=this.instance.getZr?.(),callbacks=this.model?.presentation?.events;if(!surface)return;
   const desired:[string,ChartEventName][]=[['click','click'],['mousemove','mouseMove'],['globalout','mouseLeave']];for(const [event,name] of desired){const old=this.surfaceBindings.get(event);if(!callbacks?.[name]&&old){surface.off(event,old);this.surfaceBindings.delete(event);}if(callbacks?.[name]&&!old){const handler=(e?:any)=>{if(name==='mouseLeave'||!e?.target)this.genericEvent(name,e);};surface.on(event,handler);this.surfaceBindings.set(event,handler);}}
  }
  private annotationEvent(event:string,e?:any):void{const name=annotationEventName(event),m=this.model;if(!name||!m)return;const meta=e?.componentType==='markPoint'?e.data:e?.componentType==='series'?e.info:undefined,index=meta?.ocAnnotationIndex,part=meta?.ocAnnotationPart;if(!Number.isInteger(index)||index<0||!['label','marker','image','customSVG'].includes(part))return;const a=m.presentation?.annotations?.[index],fn=part==='label'?a?.labelStyle?.events?.[name]:a?.events?.[name];if(a&&fn)try{fn(annotationPayload(a,part),e?.event?.event,this.eventContext());}catch(error){console.error('OpenCharts annotation callback '+name,error);}}
  private markerCallback(event:string,e?:any):void{const m=this.model,p=m?.presentation,fn=event==='click'?p?.markers?.onClick:event==='dblclick'?p?.markers?.onDblClick:undefined;if(!m||!fn||e?.componentType!=='series'||m.chartKind&&m.chartKind!=='timeline')return;const i=m.series.findIndex(s=>s.id===sourceSeriesId(String(e.seriesId))),s=m.series[i],j=Number(e.dataIndex);if(!s||s.kind==='column'||!Number.isInteger(j)||j<0||j>=s.points.length||s.points[j]![1]===null)return;const discrete=p?.markers?.discrete?.find(d=>d.seriesIndex===i&&d.pointIndex===j),size=Math.max(discrete?.size??atSeries(p?.markerSize,i)??(s.kind==='scatter'?4:0),gapMarkerRadius(s,p?.markers,i,j));if(size<=0&&!p?.markerHoverSize&&!p?.markers?.hoverOffset)return;try{fn(e?.event?.event,tooltipContext(m,s,s.points[j]![0],callbackSnapshot(m)));}catch(error){console.error('OpenCharts marker callback',error);}}
  private legendMarkerEvent(event:string,e?:any):void{const m=this.model,fn=m?.presentation?.legend?.markerClick;if(event!=='click'||e?.componentType!=='legend'||!m||!fn)return;const s=m.series.find(s=>s.id===e.value);if(!s)return;try{fn(this.eventContext(),m.series.indexOf(s),{seriesName:s.name,event:e?.event?.event});}catch(error){console.error('OpenCharts legend marker click',error);}}
  private bindEvents():void{
   const callbacks=this.model?.presentation?.events;
   const wanted:[string,ChartEventName[]][]=[['click',['click','markerClick','xAxisLabelClick']],['mousedown',[]],['dblclick',[]],['mousemove',['mouseMove']],['mouseover',['dataPointMouseEnter']],['mouseout',['dataPointMouseLeave']],['legendselectchanged',['legendClick']],['selectchanged',['dataPointSelection']],['finished',['animationEnd']]];
   for(const [event,names] of wanted){
    const old=this.eventBindings.get(event);
    const annotationName=annotationEventName(event),markers=this.model?.presentation?.markers,heatState=!!this.model&&(['heatmap','rangeBar'].includes(this.model.presentation?.engineType??'')||customBarsNeeded(this.model))&&!!this.model.presentation?.states,enabled=event==='mousedown'&&(this.radialSelectionEnabled(this.model)||this.treemapSelectionEnabled(this.model))||event==='selectchanged'&&heatState||names.some(name=>!!callbacks?.[name])||!!(event==='click'&&(markers?.onClick||this.model?.presentation?.legend?.markerClick)||event==='dblclick'&&markers?.onDblClick)||!!(annotationName&&this.model?.presentation?.annotations?.some(a=>a.events?.[annotationName]||a.labelStyle?.events?.[annotationName]));if(!enabled&&old){this.instance.off?.(event,old);this.eventBindings.delete(event);}
    if(enabled&&!old){const handler=(e?:any)=>{if(event==='mousedown'){this.radialMouseDown(e);this.treemapMouseDown(e);}this.annotationEvent(event,e);this.markerCallback(event,e);this.legendMarkerEvent(event,e);for(const name of names){if(!this.model?.presentation?.events?.[name]&&!(name==='dataPointSelection'&&this.model&&(['heatmap','rangeBar'].includes(this.model.presentation?.engineType??'')||customBarsNeeded(this.model))&&this.model.presentation?.states))continue;
     if(name==='animationEnd'){this.finishAnimation();}
     else if(name==='xAxisLabelClick'){if(e?.componentType==='xAxis'&&e?.targetType==='axisLabel'){const m=this.model!,x=m.presentation?.x,times=m.presentation?.slope?m.series[0]?.points.map(q=>q[0])??[]:m.presentation?.engineType==='heatmap'?[...new Set(m.series.flatMap(s=>s.points.map(q=>q[0])))].sort((a,b)=>a-b):undefined,i=times?.findIndex(t=>String(t)===String(e.value))??-1,label=i>=0&&times?x?.overwriteCategories?.[i]??x?.categories?.[i]??xLabel(m,times[i]!):e.value;this.emit(name,e?.event?.event,this.eventContext(),{axisIndex:e.componentIndex??0,label,seriesIndex:-1,dataPointIndex:-1});}}
     else if(name==='legendClick'){const i=this.model?.series.findIndex(s=>s.id===e?.name)??-1;if(i>=0)this.emit(name,this.eventContext(),i,{selected:{...e.selected}});}
     else if(name==='dataPointSelection'){
      const m=this.model;if(!m||m.chartKind==='radialBar'||m.chartKind==='treemap')return;const heat=m.presentation?.engineType==='heatmap',range=m.presentation?.engineType==='rangeBar',custom=customBarsNeeded(m);
      let selected:{seriesIndex:number;dataPointIndex:number}[]=(e?.selected??[]).flatMap((v:any)=>{if(m.chartKind==='pie'||m.chartKind==='donut'||m.chartKind==='polarArea')return (v.dataIndex??[]).filter((j:any)=>Number.isInteger(j)&&j>=0&&j<m.series.length).map((j:number)=>({seriesIndex:j,dataPointIndex:0}));const i=v.seriesIndex;if(!Number.isInteger(i)||i<0||i>=m.series.length)return [];return (v.dataIndex??[]).filter((j:any)=>Number.isInteger(j)&&j>=0&&j<m.series[i]!.points.length&&(!heat||m.series[i]!.points[j]![1]!==null)&&(!range||!!m.series[i]!.structuredPoints?.[j]?.[1])).map((j:number)=>({seriesIndex:i,dataPointIndex:j}));});
      const payload=e?.fromActionPayload,idx=payload?.dataIndexInside??payload?.dataIndex,i=payload?.seriesIndex,valid=Number.isInteger(i)&&i>=0&&i<m.series.length&&Number.isInteger(idx)&&idx>=0&&idx<m.series[i]!.points.length,point=valid&&(heat||custom?m.series[i]!.points[idx]![1]!==null:m.presentation?.engineType==='rangeBar'&&!!m.series[i]!.structuredPoints?.[idx]?.[1])?{seriesIndex:i,dataPointIndex:idx}:{};
      // Reference Graphics.pathMouseDown clears all series on a new single
      // selection. Native ECharts single mode is scoped to one series.
      if((heat||range||custom)&&valid&&!m.presentation?.states?.multiple&&selected.some(q=>q.seriesIndex===i&&q.dataPointIndex===idx)){
       const others=selected.filter(q=>q.seriesIndex!==i||q.dataPointIndex!==idx);
       if(others.length)this.instance.dispatchAction?.({type:'unselect',batch:others.map(q=>({seriesIndex:q.seriesIndex,dataIndex:q.dataPointIndex}))},{silent:true});
       selected=selected.filter(q=>q.seriesIndex===i&&q.dataPointIndex===idx);
      }
      this.emit(name,undefined,this.eventContext(),{...point,selectedDataPoints:m.series.map((_,i)=>selected.filter(v=>v.seriesIndex===i).map(v=>v.dataPointIndex))});
     }
     else if(!this.pointEvent(name,e)&&(name==='click'||name==='mouseMove'))this.genericEvent(name,e);
    }};this.eventBindings.set(event,handler);this.instance.on?.(event,handler);}
   }this.bindSurfaceEvents();
  }
  private joinGroup(group?:string):void{
   if(group===this.group)return;
   if(this.group){const members=zoomGroups.get(this.group);members?.delete(this);if(!members?.size)zoomGroups.delete(this.group);}
   this.group=group;if(group){let members=zoomGroups.get(group);if(!members){members=new Set();zoomGroups.set(group,members);}members.add(this);}
  }
  private axisBounds(axis:'x'|'y',index=0):TimeWindow|undefined{
   const m=this.model;if(!m)return;if(axis==='x')return this.linkedSource?linkedTimeBounds(m):timeBounds(m);
   const a=m.axes[index],kind=m.presentation?.engineType,tuple=structuredKind(kind),selected=arrayYZoom(m)||tuple?this.instance.getOption?.()?.legend?.[0]?.selected:undefined;
   if(tupleResolvedGesture(m)||tupleNiceLogGesture(m)){const resolved=this.instance.getOption?.()?.yAxis?.[index]??fullTupleGestureAxes(m,selected,this.viewport().height)[index];if(typeof resolved?.min==='number'&&typeof resolved.max==='number'&&Number.isFinite(resolved.min)&&Number.isFinite(resolved.max)&&resolved.max>resolved.min)return {min:resolved.min,max:resolved.max};}
   let min=Infinity,max=-Infinity;
   for(const s of m.series)if((s.axis??m.axes[0]?.id)===a?.id&&(!(arrayYZoom(m)||tuple)||visibleSeries(s,selected))){if(structuredKind(kind)&&s.structuredPoints?.length){const rows=s.structuredPoints,extent=structuredWindowExtent(kind,rows,rows[0]![0],rows[rows.length-1]![0]);if(extent){min=Math.min(min,extent[0]);max=Math.max(max,extent[1]);}}else for(const [,v] of s.points)if(v!==null){min=Math.min(min,v);max=Math.max(max,v);}}
   min=a?.min??min;max=a?.max??max;return Number.isFinite(min)&&Number.isFinite(max)&&max>min?{min,max}:undefined;
  }
  private proposedRange(e?:any):RangeSelection{const m=this.model,axes=m?zoomAxes(m):[];const x=(axes.includes('x')||m&&arrayYZoom(m))?(this.visibleWindow(e)??this.visibleWindow()??(m&&arrayYZoom(m)?this.axisBounds('x'):undefined)):undefined,y=axes.includes('y')?(this.visibleWindow(e,'y')??this.visibleWindow(undefined,'y')):undefined;
   const ys=m&&arrayYZoom(m)?m.axes.map((_,i)=>this.visibleWindow(e,'y',i)??this.visibleWindow(undefined,'y',i)??this.axisBounds('y',i)):undefined;
   return {...(x?{xaxis:x}:{}),...(y?{yaxis:y}:{}),...(ys?.every(a=>!!a)?{yaxes:ys as NumericRange[]}:{})};
  }
  private zoomPayload(range:RangeSelection):unknown{return range.yaxes?{xaxis:range.xaxis??this.axisBounds('x'),yaxis:range.yaxes.map(a=>({...a}))}:{...(range.xaxis?{xaxis:{...range.xaxis}}:{}),...(range.yaxis?{yaxis:{...range.yaxis}}:{})};}
  private overrideRange(name:'beforeZoom'|'beforeResetZoom',range:RangeSelection,xOnly=false):RangeSelection|undefined{
   if(!this.model?.presentation?.events?.[name])return;
   const raw=this.emit(name,this.eventContext(),xOnly?{xaxis:range.xaxis}:this.zoomPayload(range));
   if(raw===undefined||raw===null)return;if(typeof raw!=='object'){console.warn('OpenCharts invalid '+name+' return');return;}
   const result:RangeSelection={};if(range.yaxes&&!xOnly){
    const v=(raw as Record<string,unknown>).yaxis;
    if(v!==undefined){if(!Array.isArray(v)||v.length!==range.yaxes.length){console.warn('OpenCharts invalid '+name+' yaxis');}else{
     const mapped=v.map((q,i)=>{const a=this.axisBounds('y',i);if(!a||!q||typeof q.min!=='number'||typeof q.max!=='number'||!Number.isFinite(q.min)||!Number.isFinite(q.max))return undefined;const min=Math.max(a.min,q.min),max=Math.min(a.max,q.max);return max>min?{min,max}:undefined;});
     if(mapped.every(a=>!!a)){result.yaxes=mapped as NumericRange[];result.yaxis=result.yaxes[0];}else console.warn('OpenCharts invalid '+name+' yaxis');
    }}
   }
   for(const axis of arrayYZoom(this.model)?(['x','y'] as const):zoomAxes(this.model)){if(axis==='y'&&(range.yaxes||xOnly))continue;const key=axis==='x'?'xaxis':'yaxis',value=(raw as Record<string,unknown>)[key];if(value===undefined)continue;const bounds=this.axisBounds(axis),v=value as Partial<NumericRange>|null;
    if(!bounds||!v||typeof v.min!=='number'||typeof v.max!=='number'||!Number.isFinite(v.min)||!Number.isFinite(v.max)){console.warn('OpenCharts invalid '+name+' '+key);continue;}
    const min=Math.max(bounds.min,v.min),max=Math.min(bounds.max,v.max);if(max<=min){console.warn('OpenCharts invalid '+name+' '+key);continue;}result[key]={min,max};
   }return result.xaxis||result.yaxis?result:undefined;
  }
  private rangeAction(range:RangeSelection):Record<string,unknown>{return {type:'dataZoom',batch:this.model?zoomTargets(this.model).flatMap(({axis,index,id})=>{const r=axis==='x'?range.xaxis:range.yaxes?.[index]??(index===0?range.yaxis:undefined);return r?[{dataZoomId:id,startValue:r.min,endValue:r.max}]:[];}):[]};}
  private dispatchZoom(action:Record<string,unknown>,mode:'zoom'|'reset',xOnly=false):void{
   if(!this.instance.dispatchAction)return;const range=this.proposedRange(action),override=this.overrideRange(mode==='reset'?'beforeResetZoom':'beforeZoom',range,xOnly);this.zoomDispatching=mode;
   try{this.instance.dispatchAction(override?this.rangeAction({...range,...override}):action);}finally{this.zoomDispatching=undefined;}
  }
  private visibleWindow(e?:any,axis:'x'|'y'='x',index=0):TimeWindow|undefined{
   const m=this.model;if(!m)return;
   const b=this.axisBounds(axis,index);
   const id=m.brush&&axis==='x'?'opencharts-brush-inside':'opencharts-zoom-'+axis+(index?'-'+index:''),slider=m.brush&&axis==='x'?'opencharts-brush-slider':'opencharts-slider-'+axis+(index?'-'+index:''),match=(z:any)=>z?.dataZoomId===id||z?.dataZoomId===slider||z?.id===id||z?.id===slider;
   const all=this.instance.getOption?.()?.dataZoom??[];
   const eventZoom=e?.batch?.find(match)??(match(e)?e:undefined)??((zoomTargets(m).length===1||!!m.brush)&&(!e?.dataZoomId&&!e?.batch)?e:undefined);
   if(axis==='y'&&index===0&&tupleNiceLogZoom(m)&&!eventZoom&&this.niceLogWindow)return {...this.niceLogWindow};
   if(axis==='y'&&mixedTupleLogGesture(m)&&!eventZoom&&this.mixedLogWindows.has(index))return {...this.mixedLogWindows.get(index)!};
   const z=eventZoom??all.find(match)??(axis==='x'&&(zoomTargets(m).length===1||m.brush)?all[0]:undefined);
   if(!z)return;
   if(typeof z.startValue==='number'&&typeof z.endValue==='number'&&Number.isFinite(z.startValue)&&Number.isFinite(z.endValue)&&z.endValue>z.startValue)return {min:z.startValue,max:z.endValue};
   if(b&&typeof z.start==='number'&&typeof z.end==='number'&&Number.isFinite(z.start)&&Number.isFinite(z.end)&&z.end>z.start)return {min:b.min+(b.max-b.min)*z.start/100,max:b.min+(b.max-b.min)*z.end/100};
   return undefined;
  }
  private emitZoom(window?:TimeWindow,y?:TimeWindow):void{this.emit('zoomed',this.eventContext(),{...(window?{xaxis:{...window}}:{}),...(y?{yaxis:{...y}}:{})});}
  private brushTargets():EChartsRenderer[]{
   const ids=this.model?.presentation?.linkedBrush?.enabled?this.model.presentation.linkedBrush.targets:[];
   return ids.flatMap(id=>{const matches=[...linkedCards].filter(peer=>peer!==this&&peer.model?.presentation?.chartId===id);return matches.length===1?matches:[];});
  }
  private broadcastBrush(window:TimeWindow,refresh=false,rangeChanged=false):void{
   if(this.model?.presentation?.events?.selection)return; // explicit selection callback owns forwarding
   if(!refresh)this.brushRevision=++brushRevision;
   for(const peer of this.brushTargets()){
    if(!refresh||!peer.linkedSource||rangeChanged&&peer.linkedSource===this)peer.receiveBrush(window,this);
   }
  }
  private validBrushSource(source:EChartsRenderer):boolean{return !source.disposed&&!!source.model?.presentation?.linkedBrush?.enabled&&!source.model.presentation.events?.selection&&source.brushTargets().includes(this);}
  private feedbackOwner():EChartsRenderer|undefined{
   // Core.setupBrushHandler assigns the return callbacks only once. The
   // source that last writes target X bounds need not own those callbacks.
   if(this.feedbackSource&&this.validBrushSource(this.feedbackSource))return this.feedbackSource;
   this.feedbackSource=[...linkedCards].find(source=>this.validBrushSource(source));
   return this.feedbackSource;
  }
  private releaseBrush(source:EChartsRenderer):void{const m=this.model;if(this.disposed||!m||this.linkedSource!==source)return;this.linkedSource=undefined;this.linkedWindow=undefined;this.linkedAutoScale=false;this.syncing=true;try{if(m.presentation?.zoom?.enabled)this.instance.dispatchAction?.({type:'dataZoom',dataZoomId:'opencharts-zoom-x',start:0,end:100},{silent:true});this.render(m,true);}finally{this.syncing=false;}}
  private canReceiveBrush():boolean{const m=this.model,p=m?.presentation;return !!m&&!!p?.chartId&&(!m.chartKind||m.chartKind==='timeline')&&!['heatmap','radar'].includes(p?.engineType??'')&&!p?.slope&&!p?.bar?.funnel&&!m.brush&&!p?.linkedBrush?.enabled&&(!p?.bar?.horizontal||!!horizontalRangeDomain(m)||!!horizontalBarDomain(m))&&!p?.sparkline&&(!p?.zoom?.enabled||zoomAxes(m).includes('x'));}
  private receiveBrush(window:TimeWindow,source:EChartsRenderer):void{
   const m=this.model;if(this.disposed||!m||!this.canReceiveBrush())return;
   // Tuple autoscaling must use all geometric endpoints, not the scalar compatibility series.
   if(structuredKind(m.presentation?.engineType)&&source.model?.presentation?.linkedBrush?.autoScaleY&&!linkedStructuredAutoScaleAllowed(m)){this.releaseBrush(source);return;}
   if(horizontalBarDomain(m)&&source.model?.presentation?.linkedBrush?.autoScaleY){this.releaseBrush(source);return;}
   const effective=linkedTargetWindow(m,window);if(!effective){this.releaseBrush(source);return;}
   this.feedbackOwner();const previousAuto=this.linkedAutoScale;this.linkedSource=source;this.linkedWindow=effective;
   this.linkedAutoScale=!!source.model?.presentation?.linkedBrush?.autoScaleY&&(structuredKind(m.presentation?.engineType)?linkedStructuredAutoScaleAllowed(m):(manualScalarMultiAxisAllowed(m)||m.axes.length===1&&(!m.axes[0]?.log||!m.axes[0].minFormatter&&!m.axes[0].maxFormatter)))&&!m.series.some(s=>s.stack!==undefined);
   const opts=this.linkedOptions(m);if(previousAuto&&!this.linkedAutoScale&&!(manualWindowAllowed(m)&&m.presentation?.zoom?.autoScaleY)){const axes=toECharts(m).yAxis as Options[];if(axes?.length)opts.yAxis=axes.map((axis,i)=>({min:axis.min??null,max:axis.max??null,...(m.axes[i]?.log?{type:axis.type,logBase:axis.logBase}: {})}));}this.syncing=true;try{this.instance.setOption(opts,{notMerge:false});this.projectColors();}finally{this.syncing=false;}
  }
  private linkedOptions(m:ChartModel,selected?:Record<string,boolean>):Options{
   const range=this.linkedWindow;if(!range)return {};const zoom=m.presentation?.zoom?.enabled,tuple=structuredKind(m.presentation?.engineType),width=m.presentation?.x?.range,b=width===undefined?undefined:linkedTimeBounds(m),span=b&&width!==undefined?range.max-range.min:undefined;
   const dataZoom=[{id:'opencharts-zoom-x',type:'inside',...(horizontalBarDomain(m)?{yAxisIndex:0}:{xAxisIndex:0}),filterMode:!tuple&&!manualScalarMultiAxisAllowed(m)&&(this.linkedAutoScale||m.presentation?.zoom?.autoScaleY)?'filter':'none',startValue:range.min,endValue:range.max,...(span===undefined?{}:{minValueSpan:span,maxValueSpan:span,zoomLock:true}),...(zoom?{}:{disabled:true,zoomOnMouseWheel:false,moveOnMouseMove:false})}];
   const axis=m.axes[0],manual=manualWindowAllowed(m),yAxis=(this.linkedAutoScale||manual&&m.presentation?.zoom?.enabled&&m.presentation.zoom.autoScaleY)&&axis?manual?linkedStructuredAxes(m,range,selected??this.instance.getOption?.()?.legend?.[0]?.selected,this.viewport().height):tuple?undefined:[{min:axis.minFormatter?({min}:{min:number})=>axis.minFormatter!(min):axis.linkedAutoMin||axis.min===undefined?'dataMin':axis.min,max:axis.maxFormatter?({max}:{max:number})=>axis.maxFormatter!(max):axis.linkedAutoMax||axis.max===undefined?'dataMax':axis.max}]:undefined;
   return {dataZoom,...(b?{xAxis:{min:b.min,max:b.max}}:{}),...(yAxis?{yAxis}:{})};
  }
  private restoreBrushLink(refresh=false):void{
   if(this.model?.presentation?.linkedBrush?.enabled){
    const range=this.selectedRange?.xaxis,b=timeBounds(this.model);
    if(range&&b){const min=Math.max(b.min,range.min),max=Math.min(b.max,range.max);if(max>min){const changed=min!==range.min||max!==range.max;this.selectedRange={...this.selectedRange,xaxis:{min,max}};if(changed)this.applyBrushMode(true);this.broadcastBrush({min,max},refresh,changed);return;}}
    if(range){this.selectedRange=undefined;this.instance.dispatchAction?.({type:'brush',brushId:'opencharts-range',areas:[]},{silent:true});}
    for(const peer of this.brushTargets())peer.releaseBrush(this);return;
   }
   if(!this.canReceiveBrush())return;
   this.feedbackOwner();
   // A refresh retains the active target window. A late mount or release
   // replays the latest valid selection, not the first registered source.
   if(this.linkedSource&&this.linkedWindow)return;
   const candidates=[...linkedCards].filter(source=>source.selectedRange?.xaxis&&this.validBrushSource(source)).sort((a,b)=>b.brushRevision-a.brushRevision);
   for(const source of candidates){this.receiveBrush(source.selectedRange!.xaxis!,source);if(this.linkedSource)break;}
  }
  private returnBrush(window:TimeWindow):void{
   const source=this.feedbackOwner();if(!source)return;
   const bounds=source.model&&timeBounds(source.model);if(!bounds)return;const min=Math.max(bounds.min,window.min),max=Math.min(bounds.max,window.max);if(max<=min)return;
   source.selectedRange={xaxis:{min,max}};source.brushRevision=++brushRevision;source.applyBrushMode(true);for(const peer of source.brushTargets())if(peer!==this||!this.linkedSource)peer.receiveBrush({min,max},source);
  }
  private receiveZoom(window:TimeWindow):void{
   const m=this.model;if(this.disposed||!m?.presentation?.zoom?.enabled||!this.instance.dispatchAction)return;
   const b=timeBounds(m);if(!b)return;
   const min=Math.max(b.min,window.min),max=Math.min(b.max,window.max);if(max<=min)return;
   this.syncing=true;
   try{this.instance.dispatchAction({type:'dataZoom',dataZoomId:'opencharts-zoom-x',startValue:min,endValue:max},{silent:true});this.refreshLinkedTupleAxis(undefined,{min,max});this.projectColors();this.emitZoom({min,max});}
   finally{this.syncing=false;}
  }
  private syncLogZoomScale(range:NumericRange|undefined):void{
   if(!this.model||!logYZoom(this.model)||!range)return;
   if(tupleNiceLogZoom(this.model)){const m=this.model,full=fullTupleGestureAxes(m,this.instance.getOption?.()?.legend?.[0]?.selected,this.viewport().height)[0];if(typeof full?.min!=='number'||typeof full.max!=='number'||!(full.max>full.min))return;const min=Math.max(full.min,range.min),max=Math.min(full.max,range.max);if(!(max>min))return;const whole=min===full.min&&max===full.max,view=whole?full:niceLogView(m.axes[0]!,{min,max},this.viewport().height);this.niceLogWindow=whole?undefined:{min,max};this.syncing=true;try{this.instance.setOption({yAxis:[{...full,type:view.type,interval:view.interval}],dataZoom:[{id:'opencharts-zoom-y',startValue:view.min,endValue:view.max}]},{notMerge:false});}finally{this.syncing=false;}return;}
   const type=range.max-range.min<=5?'value':'log',current=this.instance.getOption?.()?.yAxis?.[0]?.type;
   if(current===type)return;
   this.syncing=true;try{this.instance.setOption({yAxis:[{type}],dataZoom:[{id:'opencharts-zoom-y',startValue:range.min,endValue:range.max}]},{notMerge:false});}finally{this.syncing=false;}
  }
  private syncMixedLogZoom(ranges:readonly (NumericRange|undefined)[]|undefined,selected?:Record<string,boolean>):void{
   const m=this.model;if(!m||!mixedTupleLogGesture(m)||!arrayYZoom(m)||!ranges)return;
   const full=fullTupleGestureAxes(m,selected??this.instance.getOption?.()?.legend?.[0]?.selected,this.viewport().height),dataZoom:Options[]=[],yAxis:Options[]=m.axes.map(()=>({}));
   m.axes.forEach((a,i)=>{if(!a.log)return;const d=full[i],r=ranges[i];if(typeof d?.min!=='number'||typeof d.max!=='number'||!(d.max>d.min)||!r)return;const min=Math.max(d.min,r.min),max=Math.min(d.max,r.max);if(!(max>min))return;const whole=min===d.min&&max===d.max,view=whole?d:a.nice?niceLogView(a,{min,max},this.viewport().height):{min,max,type:max-min<=5?'value':'log',interval:undefined};
    if(whole)this.mixedLogWindows.delete(i);else this.mixedLogWindows.set(i,{min,max});yAxis[i]={...d,type:view.type,interval:view.interval};dataZoom.push({id:'opencharts-zoom-y'+(i?'-'+i:''),startValue:view.min,endValue:view.max});});
   if(dataZoom.length){this.syncing=true;try{this.instance.setOption({yAxis,dataZoom},{notMerge:false});}finally{this.syncing=false;}}
  }
  private readonly zoomChanged=(e?:any)=>{
   if(this.model?.brush){this.projectColors();if(this.model.presentation?.events?.brushScrolled){const window=this.visibleWindow(e)??this.visibleWindow();if(window)this.emit('brushScrolled',this.eventContext(),{xaxis:window});}return;}
   if(this.syncing||!this.model?.presentation?.zoom?.enabled){this.projectColors();return;}
   let range=this.proposedRange(e);if(!range.xaxis&&!range.yaxis){this.projectColors();return;}
   const scrolling=!this.zoomDispatching&&this.zoomMode==='pan';
   if(scrolling&&arrayYZoom(this.model)){const batch=zoomTargets(this.model).filter(q=>q.axis==='y').map(q=>({dataZoomId:q.id,start:0,end:100}));this.syncing=true;try{this.instance.dispatchAction?.({type:'dataZoom',batch},{silent:true});}finally{this.syncing=false;}this.syncLogZoomScale(this.axisBounds('y'));this.syncMixedLogZoom(this.model.axes.map((_,i)=>this.axisBounds('y',i)));this.projectColors();if(range.xaxis)this.emit('scrolled',this.eventContext(),{xaxis:range.xaxis});return;}
   if(!this.zoomDispatching&&!scrolling){const override=this.overrideRange('beforeZoom',range);if(override&&this.instance.dispatchAction){range={...range,...override};this.syncing=true;try{this.instance.dispatchAction(this.rangeAction(range),{silent:true});}finally{this.syncing=false;}}}
   this.syncLogZoomScale(range.yaxis);this.syncMixedLogZoom(range.yaxes);
   if(range.xaxis){if(this.linkedSource)this.linkedWindow=range.xaxis;this.refreshLinkedTupleAxis(undefined,range.xaxis);}this.projectColors();if(range.xaxis&&this.canReceiveBrush()&&!this.model.presentation?.events?.[scrolling?'scrolled':'zoomed'])this.returnBrush(range.xaxis);if(scrolling)this.emit('scrolled',this.eventContext(),this.zoomPayload(range));else if(range.yaxes)this.emit('zoomed',this.eventContext(),this.zoomPayload(range));else this.emitZoom(range.xaxis,range.yaxis);if(range.xaxis&&this.group)for(const peer of [...(zoomGroups.get(this.group)??[])])if(peer!==this)peer.receiveZoom(range.xaxis);
  };
  private refreshLinkedTupleAxis(selected?:Record<string,boolean>,window?:TimeWindow):void{const m=this.model;if(!m||!(this.linkedAutoScale||m.presentation?.zoom?.enabled&&m.presentation.zoom.autoScaleY)||!manualWindowAllowed(m))return;const range=window??this.linkedWindow??this.visibleWindow()??timeBounds(m);if(!range)return;const visible=selected??this.instance.getOption?.()?.legend?.[0]?.selected;this.instance.setOption({yAxis:linkedStructuredAxes(m,range,visible,this.viewport().height)},{notMerge:false});}
  private axisListening=false;
  private warnedLabels=false;
  private readonly axisLegend=(event?:any)=>{const m=this.model;if(!m)return;const selected=event?.selected??this.instance.getOption?.()?.legend?.[0]?.selected;if(logYGesture(m)){const d=logGestureDomain(m,selected);if(d){if(tupleNiceLogZoom(m)){const full=fullTupleGestureAxes(m,selected,this.viewport().height)[0];if(typeof full?.min==='number'&&typeof full.max==='number'&&full.max>full.min){const previous=this.niceLogWindow,min=previous?Math.max(previous.min,full.min):full.min,max=previous?Math.min(previous.max,full.max):full.max;this.instance.setOption({yAxis:[full]},{notMerge:false});this.syncLogZoomScale(max>min?{min,max}:{min:full.min,max:full.max});}}else if(logYZoom(m)){const z=this.instance.getOption?.()?.dataZoom?.find((v:any)=>v.id==='opencharts-zoom-y'),min=d.min+(d.max-d.min)*Number(z?.start??0)/100,max=d.min+(d.max-d.min)*Number(z?.end??100)/100;if(max>min)this.syncLogZoomScale({min,max});}else this.instance.setOption({yAxis:tupleNiceLogGesture(m)?fullTupleGestureAxes(m,selected,this.viewport().height):[{type:d.max-d.min<=5?'value':'log',min:d.min,max:d.max}]},{notMerge:false});}}this.refreshLinkedTupleAxis(selected);if(tupleResolvedGesture(m)){const prior=mixedTupleLogGesture(m)&&arrayYZoom(m)?m.axes.map((_,i)=>this.visibleWindow(undefined,'y',i)):undefined,full=fullTupleGestureAxes(m,selected,this.viewport().height);this.instance.setOption({yAxis:full},{notMerge:false});if(prior)this.syncMixedLogZoom(prior.map((r,i)=>{const a=full[i];if(typeof a?.min!=='number'||typeof a.max!=='number')return r;const min=r?Math.max(a.min,r.min):a.min,max=r?Math.min(a.max,r.max):a.max;return max>min?{min,max}:{min:a.min,max:a.max};}),selected);}const o=toECharts(m,undefined,this.viewport(),undefined,selected,this.rasterTiles.resolve,nativeDecorationTicks(this.instance));if(specializedPointLabels(m)||legacyStageLabels(m)){this.instance.setOption(omitUndefined({series:(o.series as Options[]).map(s=>({id:s.id,label:s.label,renderItem:s.renderItem,markPoint:s.markPoint}))}),{notMerge:false});return;}if(customBarsNeeded(m)){this.instance.setOption(omitUndefined({series:(o.series as Options[]).map(s=>({id:s.id,renderItem:s.renderItem}))}),{notMerge:false});return;}const dynamic=m.series.some(s=>s.stack!==undefined||legacyTimelineLabels(m)&&s.dataLabels==='total'),horizontal=!!m.presentation?.bar?.horizontal,valueAxes=(horizontal?o.xAxis:o.yAxis) as Options[];this.instance.setOption(omitUndefined({[horizontal?'xAxis':'yAxis']:valueAxes.map(a=>({show:a.show,offset:a.offset})),grid:o.grid,...(dynamic?{series:(o.series as Options[]).filter(s=>!String(s.id).startsWith('brush-')).map(s=>({id:s.id,data:s.data,label:s.label,...(m.presentation?.bar?.total?.enabled?{markPoint:s.markPoint??{data:[]}}:{})}))}: {})}),{notMerge:false});this.projectColors();};
  private listenAxes(enabled:boolean):void{if(enabled===this.axisListening)return;this.axisListening=enabled;if(enabled)this.instance.on?.('legendselectchanged',this.axisLegend);else this.instance.off?.('legendselectchanged',this.axisLegend);}
  private hovered?:string;private centerListening=false;
  private radialSelection=new Set<string>();
  private treemapSelection=new Set<string>();
  private treemapSelectionEnabled(m:ChartModel|undefined):boolean{return m?.chartKind==='treemap'&&!!(m.presentation?.states||m.presentation?.events?.dataPointSelection);}
  private treemapMouseDown(e?:any):void{const m=this.model;if(!m||!this.treemapSelectionEnabled(m)||e?.componentType!=='series'||e?.seriesType!=='treemap')return;const i=m.series.findIndex(s=>s.id===e.data?.ocSeriesId),s=m.series[i];if(!s)return;const j=s.scalar===undefined?e.data?.ocPoint:0;if(!Number.isInteger(j)||j<0||s.scalar===undefined&&(!s.points[j]||s.points[j]![1]===null||s.points[j]![1]===0))return;const id=s.scalar===undefined?s.id+'-point-'+j:s.id;if(this.treemapSelection.has(id))this.treemapSelection.delete(id);else{if(!m.presentation?.states?.multiple)this.treemapSelection.clear();this.treemapSelection.add(id);}const options=treemapOptions(m,this.viewport(),this.treemapSelection),tree=(options.series as Options[])[0]!;this.instance.setOption({series:[{id:tree.id,data:tree.data}]},{notMerge:false});this.emit('dataPointSelection',e?.event?.event,this.eventContext(),{seriesIndex:i,dataPointIndex:j,selectedDataPoints:m.series.map(s=>s.scalar===undefined?s.points.flatMap((_,k)=>this.treemapSelection.has(s.id+'-point-'+k)?[k]:[]):this.treemapSelection.has(s.id)?[0]:[])});}

  private radialSelectionEnabled(m:ChartModel|undefined):boolean{return m?.chartKind==='radialBar'&&!!(m.presentation?.states||m.presentation?.events?.dataPointSelection);}
  private applyRadialSelection(options:Options):void{const m=this.model;if(!this.radialSelectionEnabled(m))return;const series=(options.series as Options[]).map(s=>({id:s.id,progress:s.progress,emphasis:s.emphasis,select:s.select}));this.instance.setOption({series},{notMerge:false});}
  private radialMouseDown(e?:any):void{const m=this.model;if(!m||!this.radialSelectionEnabled(m)||e?.componentType!=='series'||e?.seriesType!=='gauge'||e?.dataIndex!==0)return;const i=m.series.findIndex(s=>s.id===e.seriesId);if(i<0)return;const id=m.series[i]!.id;if(this.radialSelection.has(id))this.radialSelection.delete(id);else{if(!m.presentation?.states?.multiple)this.radialSelection.clear();this.radialSelection.add(id);}const selected=this.instance.getOption?.()?.legend?.[0]?.selected;this.applyRadialSelection(toECharts(m,undefined,this.viewport(),this.hovered,selected,this.rasterTiles.resolve,undefined,this.radialSelection));this.emit('dataPointSelection',e?.event?.event,this.eventContext(),{seriesIndex:0,dataPointIndex:i,selectedDataPoints:[m.series.flatMap((s,j)=>this.radialSelection.has(s.id)?[j]:[])]});}

  private readonly centerOver=(e?:any)=>{if(!this.model||e?.componentType!=='series')return;const id=this.model.chartKind==='donut'?e.name:e.seriesId;if(this.model.series.some(s=>s.id===id)&&this.hovered!==id){this.hovered=id;this.refreshCenter();}};
  private readonly centerOut=()=>{if(this.hovered!==undefined){this.hovered=undefined;this.refreshCenter();}};
  private readonly centerLegend=(event?:any)=>{this.hovered=undefined;const m=this.model;if(m&&legacyPieLabels(m)){const selected=event?.selected??this.instance.getOption?.()?.legend?.[0]?.selected;this.instance.setOption({series:[{id:'circular',label:{formatter:pieLabelFormatter(m,selected)}}]},{notMerge:false});}this.refreshCenter();};
  private listenCenter(enabled:boolean):void{if(enabled===this.centerListening)return;this.centerListening=enabled;for(const [event,handler] of [['mouseover',this.centerOver],['mouseout',this.centerOut],['globalout',this.centerOut],['legendselectchanged',this.centerLegend]] as const){if(enabled)this.instance.on?.(event,handler);else this.instance.off?.(event,handler);}}
  private refreshCenter():void{if(this.disposed||!this.model||!dynamicCircularGraphics(this.model))return;const selected=this.instance.getOption?.()?.legend?.[0]?.selected;this.instance.setOption(omitUndefined({graphic:[...centerGraphics(this.model,this.viewport(),this.hovered,selected),...freeTextGraphics(this.model),...freeImageGraphics(this.model)]}),{notMerge:false});}
  constructor(private readonly instance:EngineInstance){this.instance.on?.('datazoom',this.zoomChanged);}
  render(m:ChartModel,resetLinkedZoom=false):void {if(this.disposed) throw Error('Renderer disposed');const previous=this.model,oldOption=this.instance.getOption?.(),oldZoom=oldOption?.dataZoom?.[0];
   const tupleTransition=!!previous&&structuredKind(previous.presentation?.engineType)&&structuredKind(m.presentation?.engineType),modeChanged=!!previous&&tupleTransition&&tupleGestureMode(previous)!==tupleGestureMode(m),topologyChanged=!!previous&&tupleTransition&&(tupleYGesture(previous)||tupleYGesture(m))&&tupleGestureTopology(previous)!==tupleGestureTopology(m),gestureChanged=modeChanged||topologyChanged;
   if(gestureChanged){this.niceLogWindow=undefined;this.mixedLogWindows.clear();this.selectedRange=undefined;if(previous&&needsRangeBrush(previous)){this.instance.dispatchAction?.({type:'takeGlobalCursor',key:'brush',brushOption:{brushType:false}},{silent:true});this.instance.dispatchAction?.({type:'brush',brushId:'opencharts-range',areas:[]},{silent:true});}}
   if(!this.treemapSelectionEnabled(m))this.treemapSelection.clear();else{const valid=new Set(m.series.flatMap(s=>s.scalar!==undefined?[s.id]:s.points.flatMap((q,j)=>q[1]===null||q[1]===0?[]:[s.id+'-point-'+j])));for(const id of this.treemapSelection)if(!valid.has(id))this.treemapSelection.delete(id);if(!m.presentation?.states?.multiple&&this.treemapSelection.size>1)this.treemapSelection.clear();}
   if(!this.radialSelectionEnabled(m))this.radialSelection.clear();else{for(const id of this.radialSelection)if(!m.series.some(s=>s.id===id))this.radialSelection.delete(id);if(!m.presentation?.states?.multiple&&this.radialSelection.size>1)this.radialSelection.clear();}
   const wasLinked=!!this.linkedSource;if(!mixedTupleLogGesture(m)||!previous||!mixedTupleLogGesture(previous)||resetLinkedZoom)this.mixedLogWindows.clear();if(!tupleNiceLogZoom(m)||!previous||!tupleNiceLogZoom(previous)||resetLinkedZoom)this.niceLogWindow=undefined;this.model=m;if(this.linkedSource&&this.linkedWindow){const source=this.linkedSource,effective=linkedTargetWindow(m,this.linkedWindow);if(!this.canReceiveBrush()||source.disposed||source.model?.presentation?.events?.selection||!source.brushTargets().includes(this)||!effective||structuredKind(m.presentation?.engineType)&&this.linkedAutoScale&&!linkedStructuredAutoScaleAllowed(m)){this.linkedSource=undefined;this.linkedWindow=undefined;this.linkedAutoScale=false;}else this.linkedWindow=effective;}if(!previous){this.animationPending=!!m.presentation?.events?.animationEnd;this.animationReady=false;this.mountComplete=false;}const max=m.presentation?.bar?.labelMaxItems;if(max!==undefined&&!this.warnedLabels&&m.series.reduce((n,s)=>n+(s.kind==='column'&&labelVisible(m,s)?s.points.length:0),0)>max){this.warnedLabels=true;console.warn('OpenCharts: bar data labels exceed maxItems ('+max+')');}if(!previous||gestureChanged){this.zoomMode=m.presentation?.selection?.initialMode||m.presentation?.selection?.enabled&&!m.presentation?.zoom?.enabled?'selection':m.presentation?.zoom?.initialMode??'pan';const s=m.presentation?.selection;if(s?.enabled&&(s.x||s.y)){if(structuredKind(m.presentation?.engineType)&&s.axisType!=='x'){if(s.axisType==='xy'&&s.x)this.selectedRange={xaxis:s.x};}else this.selectedRange={xaxis:s.x,yaxis:s.y};}}this.joinGroup(m.presentation?.group);this.listenCursor(!!this.group);this.listenBrush(needsRangeBrush(m));this.listenAxes(logYGesture(m)||mixedTupleLogGesture(m)||manualWindowAllowed(m)||(specializedPointLabels(m)||legacyStageLabels(m))&&m.series.some(s=>s.dataLabels==='total')||m.presentation?.engineType==='rangeBar'&&m.presentation.bar?.rangeOverlap===false||m.series.length>1&&(m.presentation?.engineType==='candlestick'||m.presentation?.engineType==='boxPlot')||customBarsNeeded(m)||m.presentation?.engineType!=='heatmap'&&m.presentation?.engineType!=='radar'&&(!m.chartKind||m.chartKind==='timeline')&&(!m.presentation?.bar?.horizontal&&(m.axes.some(a=>a.showAlways!==undefined||a.showForNull!==undefined)||m.series.some(s=>s.stack!==undefined))||legacyTimelineLabels(m)&&m.series.some(s=>s.dataLabels==='total')||!!m.presentation?.bar?.total?.enabled));this.bindEvents();if(!previous&&m.presentation?.events?.beforeMount)this.emit('beforeMount',this.eventContext(),{});this.hovered=undefined;this.listenCenter(dynamicCircularGraphics(m)||legacyPieLabels(m));const opts=toECharts(m,undefined,this.viewport(),undefined,previous?oldOption?.legend?.[0]?.selected:undefined,this.rasterTiles.resolve,nativeDecorationTicks(this.instance),this.radialSelection,this.treemapSelection);
   const oldSelected=oldOption?.legend?.[0]?.selected;if(previous&&oldSelected&&opts.legend){const legend=opts.legend as any;for(const s of m.series)if(previous.series.some(p=>p.id===s.id)&&typeof oldSelected[s.id]==='boolean')legend.selected[s.id]=oldSelected[s.id];}
   if(m.brush&&previous?.brush&&oldZoom&&Number.isFinite(oldZoom.startValue)&&Number.isFinite(oldZoom.endValue)){
    const domain=brushTimeBounds(m)!,start=domain.min,end=domain.max;
    const atEnd=Math.abs(oldZoom.endValue-(brushTimeBounds(previous)?.max??0))<1000;
    // The pinned card resets an end-anchored selection to its configured span.
    const span=Math.min(end-start,m.presentation?.x?.range??(atEnd?m.brush.selectionSpan:oldZoom.endValue-oldZoom.startValue));
    const from=Math.min(Math.max(start,atEnd?end-span:oldZoom.startValue),Math.max(start,end-span));
    const to=Math.min(end,from+span);
    for(const z of opts.dataZoom as any[]){z.startValue=from;z.endValue=to;}
   }
   if(!resetLinkedZoom&&!modeChanged&&(!wasLinked||this.linkedSource)&&!m.brush&&previous?.presentation?.zoom?.enabled&&m.presentation?.zoom?.enabled&&opts.dataZoom){for(const z of opts.dataZoom as any[]){if(topologyChanged&&typeof z.yAxisIndex==='number')continue;const old=oldOption?.dataZoom?.find((v:any)=>v.id===z.id)??(zoomTargets(previous).length===1&&zoomTargets(m).length===1&&zoomAxes(previous)[0]===zoomAxes(m)[0]?oldZoom:undefined);if(old&&Number.isFinite(old.start)&&Number.isFinite(old.end)){const mixedIndex=mixedTupleLogGesture(m)&&typeof z.yAxisIndex==='number'&&m.axes[z.yAxisIndex]?.log?z.yAxisIndex:undefined;if(mixedIndex!==undefined){const i=mixedIndex,full=(opts.yAxis as Options[])[i]!,a=m.axes[i]!,prior=this.mixedLogWindows.get(i),oldAxis=oldOption?.yAxis?.[i];if(prior&&typeof full.min==='number'&&typeof full.max==='number'&&full.max>full.min){let min=prior.min,max=prior.max;if((a.min===undefined||a.max===undefined)&&typeof oldAxis?.min==='number'&&typeof oldAxis.max==='number'&&oldAxis.max>oldAxis.min){const span=oldAxis.max-oldAxis.min,newSpan=full.max-full.min;min=full.min+newSpan*(min-oldAxis.min)/span;max=full.min+newSpan*(max-oldAxis.min)/span;}min=Math.max(full.min,min);max=Math.min(full.max,max);if(max>min){this.mixedLogWindows.set(i,{min,max});const view=a.nice?niceLogView(a,{min,max},this.viewport().height):{min,max,type:max-min<=5?'value':'log',interval:undefined};z.startValue=view.min;z.endValue=view.max;full.type=view.type;full.interval=view.interval;}else this.mixedLogWindows.delete(i);}}else if(tupleNiceLogZoom(m)&&z.id==='opencharts-zoom-y'){const full=(opts.yAxis as Options[])[0]!,r=this.niceLogWindow,previousAxis=oldOption?.yAxis?.[0];if(r&&typeof full.min==='number'&&typeof full.max==='number'&&full.max>full.min){let min=r.min,max=r.max;const a=m.axes[0]!;if((a.min===undefined||a.max===undefined)&&typeof previousAxis?.min==='number'&&typeof previousAxis?.max==='number'&&previousAxis.max>previousAxis.min){const span=previousAxis.max-previousAxis.min,newSpan=full.max-full.min;min=full.min+newSpan*(r.min-previousAxis.min)/span;max=full.min+newSpan*(r.max-previousAxis.min)/span;}min=Math.max(full.min,min);max=Math.min(full.max,max);if(max>min){this.niceLogWindow={min,max};const view=niceLogView(a,{min,max},this.viewport().height);z.startValue=view.min;z.endValue=view.max;full.type=view.type;full.interval=view.interval;}else this.niceLogWindow=undefined;}}else if(logYZoom(m)&&z.id==='opencharts-zoom-y'&&Number.isFinite(old.startValue)&&Number.isFinite(old.endValue)){const d=logGestureDomain(m,oldSelected);if(d){const a=m.axes[0]!,fixed=a.min!==undefined&&a.max!==undefined,min=fixed?Math.max(d.min,old.startValue):d.min+(d.max-d.min)*old.start/100,max=fixed?Math.min(d.max,old.endValue):d.min+(d.max-d.min)*old.end/100;if(max>min){z.startValue=min;z.endValue=max;(opts.yAxis as Options[])[0]!.type=max-min<=5?'value':'log';}}}else{z.start=old.start;z.end=old.end;}}}}
   if((m.presentation?.zoom?.tools||m.presentation?.zoom?.initialMode)&&opts.dataZoom){for(const z of opts.dataZoom as any[])if(z.type==='inside'){z.moveOnMouseMove=(!arrayYZoom(m)||z.xAxisIndex===0)&&this.zoomMode==='pan';z.zoomOnMouseWheel=!arrayYZoom(m)&&this.zoomMode==='zoom'&&m.presentation.zoom.wheel!==false;}}
   if(this.linkedWindow&&this.canReceiveBrush()){const linked=this.linkedOptions(m,(opts.legend as any)?.selected),existing=opts.dataZoom as any[]|undefined;if(existing){for(const z of existing)if(z.xAxisIndex===0){delete z.start;delete z.end;z.startValue=this.linkedWindow.min;z.endValue=this.linkedWindow.max;if(this.linkedAutoScale)z.filterMode=manualWindowAllowed(m)?'none':'filter';const fixed=(linked.dataZoom as Options[])[0]!;if(fixed.minValueSpan!==undefined)Object.assign(z,{minValueSpan:fixed.minValueSpan,maxValueSpan:fixed.maxValueSpan,zoomLock:true});}}else opts.dataZoom=linked.dataZoom;if(linked.xAxis)Object.assign(Array.isArray(opts.xAxis)?opts.xAxis[0]:opts.xAxis,linked.xAxis);if(linked.yAxis)(linked.yAxis as Options[]).forEach((a,i)=>Object.assign((opts.yAxis as Options[])[i]!,a));}
   this.instance.setOption(opts,{notMerge:true});if(!this.linkedWindow&&m.presentation?.zoom?.enabled&&m.presentation.zoom.autoScaleY)this.refreshLinkedTupleAxis((opts.legend as any)?.selected);linkedCards.add(this);
   const identityChanged=(!previous&&(!!m.presentation?.chartId||!!m.presentation?.linkedBrush?.enabled))||previous?.presentation?.chartId!==m.presentation?.chartId||JSON.stringify(previous?.presentation?.linkedBrush)!==JSON.stringify(m.presentation?.linkedBrush)||!!previous?.presentation?.events?.selection!==!!m.presentation?.events?.selection;
   if(identityChanged)for(const peer of [...linkedCards]){if(peer.linkedSource&&!peer.validBrushSource(peer.linkedSource))peer.releaseBrush(peer.linkedSource);if(peer.feedbackSource&&!peer.validBrushSource(peer.feedbackSource))peer.feedbackSource=undefined;}
   if(needsRangeBrush(m)&&(this.zoomMode!=='pan'||gestureChanged))this.applyBrushMode(true);
   // Pinned preselectedSelection uses the authored X window and the entire
   // plot height. It ignores authored Y bounds until an actual drag.
   const initial=m.presentation?.selection;if((!previous||gestureChanged)&&structuredKind(m.presentation?.engineType)&&initial?.enabled&&initial.axisType==='xy'&&initial.x&&this.zoomMode==='selection')this.emit('selection',this.eventContext(),{xaxis:{...initial.x},yaxis:{}});
   this.projectColors();this.restoreBrushLink(!identityChanged);
   if(identityChanged)for(const peer of [...linkedCards])if(peer!==this&&!peer.linkedWindow&&peer.canReceiveBrush())peer.restoreBrushLink(true);const lifecycle=previous?'updated':'mounted';if(m.presentation?.events?.[lifecycle])this.emit(lifecycle,this.eventContext(),{});this.mountComplete=true;if(this.animationReady)this.finishAnimation();}
  private projectColors():void{
   const m=this.model;if(!m||!this.instance.convertToPixel||!hasProjectedColors(m)||m.chartKind&&m.chartKind!=='timeline')return;
   const opts=toECharts(m,(axis,value)=>this.instance.convertToPixel?.({yAxisIndex:axis},value),this.viewport(),this.hovered,this.instance.getOption?.()?.legend?.[0]?.selected,this.rasterTiles.resolve,nativeDecorationTicks(this.instance));
   // Merge just styles, preserving the user's current dataZoom selection.
   const series=(opts.series as any[]).map(s=>({id:s.id,lineStyle:s.lineStyle,areaStyle:s.areaStyle,...(m.presentation?.states?{emphasis:s.emphasis,select:s.select}:{})}));
   this.instance.setOption(omitUndefined({series}),{notMerge:false});
  }
  exportFile(format:ExportFormat):{filename:string;data:string;mime:string;dataUrl?:boolean}{
   if(this.disposed||!this.model)throw Error('No chart data to export');
   const m=this.model,filename=exportFilename(m,format),selected=this.instance.getOption?.()?.legend?.[0]?.selected;
   if(format==='csv')return {filename,data:csvExport(m,selected),mime:'text/csv;charset=utf-8'};
   const v=this.viewport(),e=m.presentation?.exportOptions,width=e?.width??v.width,scale=e?.scale??1;
   if(width*scale>8192||v.height*width/v.width*scale>8192)throw Error('Export image dimensions exceed safe limit');
   if(format==='png'){if(!this.instance.getDataURL)throw Error('PNG export unavailable');return {filename,data:this.instance.getDataURL({type:'png',pixelRatio:scale*width/v.width,backgroundColor:m.presentation?.background??'transparent'}),mime:'image/png',dataUrl:true};}
   const height=Math.max(1,Math.round(v.height*width/v.width)),chart=initChart(null,undefined,{renderer:'svg',ssr:true,width:Math.round(width*scale),height:Math.round(height*scale)});
   try{
    const options=toECharts(m,undefined,{width:Math.round(width*scale),height:Math.round(height*scale)},this.hovered,selected,undefined,nativeDecorationTicks(chart),this.radialSelection,this.treemapSelection);
    options.animation=false;
    const legend=options.legend as Options|undefined;if(selected&&legend)legend.selected=selected;
    const zooms=this.instance.getOption?.()?.dataZoom??[];
    // Linked ranges exist even when the target has no configured zoom. Use
    // the same absolute window and effective autoscale bounds for SSR.
    const linkedWindow=this.linkedWindow&&this.canReceiveBrush()?this.linkedWindow:undefined;
    if(linkedWindow){const linked=this.linkedOptions(m,selected),existing=options.dataZoom as Options[]|undefined;if(existing){for(const z of existing)if(z.xAxisIndex===0){delete z.start;delete z.end;z.startValue=linkedWindow.min;z.endValue=linkedWindow.max;const fixed=(linked.dataZoom as Options[])[0]!;z.filterMode=fixed.filterMode;if(fixed.minValueSpan!==undefined)Object.assign(z,{minValueSpan:fixed.minValueSpan,maxValueSpan:fixed.maxValueSpan,zoomLock:true});}}else options.dataZoom=linked.dataZoom;if(linked.xAxis)Object.assign(Array.isArray(options.xAxis)?options.xAxis[0]:options.xAxis,linked.xAxis);if(linked.yAxis)(linked.yAxis as Options[]).forEach((a,i)=>Object.assign((options.yAxis as Options[])[i]!,a));}
    if(options.dataZoom)for(const z of options.dataZoom as Options[]){if(linkedWindow&&(z.id==='opencharts-zoom-x'||z.id==='opencharts-slider-x'))continue;const zoom=zooms.find((v:any)=>v.id===z.id)??(m.brush||zoomTargets(m).length===1?zooms[0]:undefined);if(zoom){const i=typeof z.yAxisIndex==='number'?z.yAxisIndex:undefined;if(i!==undefined&&mixedTupleLogGesture(m)&&m.axes[i]?.log){const live=this.instance.getOption?.()?.yAxis?.[i];if(live)Object.assign((options.yAxis as Options[])[i]!,{min:live.min,max:live.max,type:live.type,interval:live.interval});delete z.start;delete z.end;if(Number.isFinite(zoom.startValue)&&Number.isFinite(zoom.endValue)){z.startValue=zoom.startValue;z.endValue=zoom.endValue;}}else if(tupleNiceLogZoom(m)&&z.id==='opencharts-zoom-y'){const live=this.instance.getOption?.()?.yAxis?.[0];if(live){Object.assign((options.yAxis as Options[])[0]!,{min:live.min,max:live.max,type:live.type,interval:live.interval});}delete z.start;delete z.end;if(Number.isFinite(zoom.startValue)&&Number.isFinite(zoom.endValue)){z.startValue=zoom.startValue;z.endValue=zoom.endValue;}}else if(logYZoom(m)&&z.id==='opencharts-zoom-y'&&Number.isFinite(zoom.startValue)&&Number.isFinite(zoom.endValue)){delete z.start;delete z.end;z.startValue=zoom.startValue;z.endValue=zoom.endValue;(options.yAxis as Options[])[0]!.type=zoom.endValue-zoom.startValue<=5?'value':'log';}else{z.start=zoom.start;z.end=zoom.end;delete z.startValue;delete z.endValue;}}}
    if(!linkedWindow&&manualWindowAllowed(m)&&m.presentation?.zoom?.enabled&&m.presentation.zoom.autoScaleY){const range=this.visibleWindow()??timeBounds(m);if(range)linkedStructuredAxes(m,range,selected,this.viewport().height).forEach((a,i)=>Object.assign((options.yAxis as Options[])[i]!,a));}
    chart.setOption(options);
    if(hasProjectedColors(m)){const projected=toECharts(m,(axis,value)=>chart.convertToPixel({yAxisIndex:axis},value) as number,{width:Math.round(width*scale),height:Math.round(height*scale)},this.hovered,selected,undefined,nativeDecorationTicks(chart));chart.setOption(omitUndefined({series:(projected.series as Options[]).map(s=>({id:s.id,lineStyle:s.lineStyle,areaStyle:s.areaStyle,...(m.presentation?.states?{emphasis:s.emphasis,select:s.select}:{})}))}));}
    return {filename,data:chart.renderToSVGString(),mime:'image/svg+xml'};
   }finally{chart.dispose();}
  }
  private viewport():Viewport{return {width:this.instance.getWidth?.()||800,height:this.instance.getHeight?.()||400};}
  resize():void {if(!this.disposed){this.instance.resize();if(this.model?.presentation?.slope||this.model?.presentation?.bar?.funnel||structuredKind(this.model?.presentation?.engineType)||this.model?.presentation?.x?.categoryGroups||this.model?.chartKind==='treemap'||this.model?.presentation?.engineType==='radar'||!!this.model&&dynamicCircularGraphics(this.model)||this.model?.presentation?.pie||this.model?.presentation?.radial||this.model?.presentation?.title||this.model?.presentation?.subtitle||this.model?.presentation?.noData)this.render(this.model);else this.projectColors();}}
  dispose():void {if(!this.disposed){this.disposed=true;this.rasterTiles.dispose();linkedCards.delete(this);for(const peer of [...linkedCards]){if(peer.feedbackSource===this)peer.feedbackSource=undefined;if(peer.linkedSource===this)peer.releaseBrush(this);else if(!peer.linkedWindow&&peer.canReceiveBrush())peer.restoreBrushLink(true);}this.listenAxes(false);this.listenBrush(false);this.listenCursor(false);this.joinGroup(undefined);for(const [event,handler] of this.eventBindings)this.instance.off?.(event,handler);this.eventBindings.clear();const surface=this.instance.getZr?.();for(const [event,handler] of this.surfaceBindings)surface?.off(event,handler);this.surfaceBindings.clear();this.animationPending=false;this.listenCenter(false);this.instance.off?.('datazoom',this.zoomChanged);this.instance.dispose();}}
}
