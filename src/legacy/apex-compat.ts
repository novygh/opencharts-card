// Strict, engine-neutral translation of an explicitly supported ApexCharts subset.
// Each accepted key has a concrete mapping; no raw options are forwarded to ECharts.
import type {Axis,ChartPresentation,LabelFormatter,Annotation,Curve} from '../core/model';
import {validDatePattern} from '../core/format';
type Obj=Record<string,unknown>;
export type AxisPresentation=Pick<Axis,'seriesNames'|'title'|'ticks'|'labelVisible'|'labelColor'|'labelSize'|'decimals'|'show'|'opposite'|'min'|'max'|'formatter'>;
function fail(path:string):never {throw Error('Unsupported or invalid '+path);}
function object(v:unknown,path:string,allowed:string[]):Obj{
 if(v===null||typeof v!=='object'||Array.isArray(v))fail(path);
 for(const key of Object.keys(v))if(!allowed.includes(key))fail(path+'.'+key);
 return v as Obj;
}
function bool(v:unknown,p:string):boolean{if(typeof v!=='boolean')fail(p);return v;}
function num(v:unknown,p:string,min=0,max=Infinity,integer=false):number{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail(p);return v;}
function str(v:unknown,p:string):string{if(typeof v!=='string'||v.startsWith('EVAL:'))fail(p);return v;}
function choice<T extends string>(v:unknown,p:string,list:readonly T[]):T{if(!list.includes(v as T))fail(p);return v as T;}
function px(v:unknown,p:string):number{if(typeof v==='string'&&/^\d+(?:\.\d+)?px$/.test(v))v=parseFloat(v);return num(v,p,0,5000);}
// Like upstream data_generator/transform, EVAL is executable trusted dashboard code, not a sandbox.
function formatter(v:unknown,p:string):LabelFormatter{
 if(typeof v!=='string'||!v.startsWith('EVAL:'))fail(p);
 const source=v.slice(5).trim();
 if(!/^(?:function\b|\(?[\w\s,]*\)?\s*=>)/.test(source))fail(p);
 let fn:unknown;try{fn=new Function('"use strict";return ('+source+'\n);')();}catch{fail(p);}
 if(typeof fn!=='function')fail(p);
 return (value,timestamp)=>{try{return String(fn(value,timestamp));}catch(e){throw Error(p+': '+(e instanceof Error?e.message:String(e)));}};
}
function style(v:unknown,p:string):{color?:string;size?:number}{
 const o=object(v,p,['colors','fontSize']);const result:{color?:string;size?:number}={};
 if(o.colors!==undefined)result.color=str(o.colors,p+'.colors');
 if(o.fontSize!==undefined)result.size=px(o.fontSize,p+'.fontSize');return result;
}
export function translateAxis(value:unknown,path:string):AxisPresentation{
 if(value===undefined)return {};
 const o=object(value,path,['show','opposite','min','max','decimalsInFloat','tickAmount','title','labels','seriesName']);
 const out:AxisPresentation={};
 if(o.seriesName!==undefined){const names=Array.isArray(o.seriesName)?o.seriesName:[o.seriesName];if(!names.length)fail(path+'.seriesName');out.seriesNames=names.map((n,i)=>str(n,path+'.seriesName['+i+']'));}
 if(o.show!==undefined)out.show=bool(o.show,path+'.show');
 if(o.opposite!==undefined)out.opposite=bool(o.opposite,path+'.opposite');
 if(o.min!==undefined)out.min=num(o.min,path+'.min',-Infinity);
 if(o.max!==undefined)out.max=num(o.max,path+'.max',-Infinity);
 if(o.decimalsInFloat!==undefined)out.decimals=num(o.decimalsInFloat,path+'.decimalsInFloat',0,20,true);
 if(o.tickAmount!==undefined)out.ticks=num(o.tickAmount,path+'.tickAmount',1,100,true);
 if(typeof o.title==='string')out.title=o.title;else if(o.title!==undefined){const t=object(o.title,path+'.title',['text']);if(t.text!==undefined)out.title=str(t.text,path+'.title.text');}
 if(o.labels!==undefined){const l=object(o.labels,path+'.labels',['show','style','formatter']);if(l.formatter!==undefined)out.formatter=formatter(l.formatter,path+'.labels.formatter');if(l.show!==undefined)out.labelVisible=bool(l.show,path+'.labels.show');if(l.style!==undefined){const s=style(l.style,path+'.labels.style');out.labelColor=s.color;out.labelSize=s.size;}}
 return out;
}
export function translateApex(value:unknown):{presentation:ChartPresentation;axes?:AxisPresentation[]}{
 const p='apex_config',out:ChartPresentation={};if(value===undefined)return {presentation:out};
 const o=object(value,p,['chart','legend','tooltip','grid','xaxis','yaxis','plotOptions','markers','fill','responsive','annotations','dataLabels','stroke']);
 if(o.chart!==undefined){const q=p+'.chart',v=object(o.chart,q,['height','background','animations','zoom','toolbar']);
  if(v.height!==undefined)out.height=v.height==='auto'?'auto':px(v.height,q+'.height');
  if(v.background!==undefined)out.background=str(v.background,q+'.background');
  if(v.zoom!==undefined){const z=object(v.zoom,q+'.zoom',['enabled','type']);if(z.type!==undefined&&z.type!=='x')fail(q+'.zoom.type');out.zoom={enabled:z.enabled===undefined?true:bool(z.enabled,q+'.zoom.enabled'),pan:true,slider:false};}
  if(v.toolbar!==undefined){const t=object(v.toolbar,q+'.toolbar',['show','tools']);const show=t.show===undefined?true:bool(t.show,q+'.toolbar.show');if(show&&!out.zoom?.enabled)fail(q+'.toolbar.show (requires chart.zoom.enabled)');if(out.zoom){out.zoom.slider=show;if(t.tools!==undefined){const p2=q+'.toolbar.tools',tools=object(t.tools,p2,['zoom','zoomin','zoomout','pan','reset']);out.zoom.tools={};for(const k of ['zoom','zoomin','zoomout','pan','reset'] as const)if(tools[k]!==undefined)out.zoom.tools[k]=bool(tools[k],p2+'.'+k);if(!show)out.zoom.tools=undefined;}}else if(t.tools!==undefined)fail(q+'.toolbar.tools (requires zoom)');}
  if(v.animations!==undefined){const x=object(v.animations,q+'.animations',['enabled']);if(x.enabled!==undefined)out.animations=bool(x.enabled,q+'.animations.enabled');}
 }
 if(o.legend!==undefined){const q=p+'.legend',v=object(o.legend,q,['show','position','horizontalAlign','fontSize','labels']);out.legend={};
  if(v.show!==undefined)out.legend.show=bool(v.show,q+'.show');
  if(v.position!==undefined)out.legend.position=choice(v.position,q+'.position',['top','bottom','left','right']);
  if(v.horizontalAlign!==undefined)out.legend.align=choice(v.horizontalAlign,q+'.horizontalAlign',['left','center','right']);
  if(v.fontSize!==undefined)out.legend.fontSize=px(v.fontSize,q+'.fontSize');
  if(v.labels!==undefined){const l=object(v.labels,q+'.labels',['colors']);if(l.colors!==undefined)out.legend.color=str(l.colors,q+'.labels.colors');}
 }
 if(o.tooltip!==undefined){const q=p+'.tooltip',v=object(o.tooltip,q,['enabled','shared','x','y']);out.tooltip={};
  if(v.enabled!==undefined)out.tooltip.show=bool(v.enabled,q+'.enabled');
  if(v.shared!==undefined)out.tooltip.shared=bool(v.shared,q+'.shared');
  if(v.x!==undefined){const t=object(v.x,q+'.x',['show','format','formatter']);if(t.show!==undefined)out.tooltip.showX=bool(t.show,q+'.x.show');if(t.format!==undefined){const f=str(t.format,q+'.x.format');if(!validDatePattern(f))fail(q+'.x.format');out.tooltip.dateFormat=f;}if(t.formatter!==undefined)out.tooltip.xFormatter=formatter(t.formatter,q+'.x.formatter');}
  if(v.y!==undefined){const t=object(v.y,q+'.y',['formatter']);if(t.formatter!==undefined)out.tooltip.yFormatter=formatter(t.formatter,q+'.y.formatter');}
 }
 if(o.grid!==undefined){const q=p+'.grid',v=object(o.grid,q,['show','borderColor','strokeDashArray','xaxis','yaxis']);out.grid={};
  if(v.show!==undefined)out.grid.show=bool(v.show,q+'.show');
  if(v.borderColor!==undefined)out.grid.color=str(v.borderColor,q+'.borderColor');
  if(v.strokeDashArray!==undefined)out.grid.dash=num(v.strokeDashArray,q+'.strokeDashArray');
  for(const [key,dest] of [['xaxis','vertical'],['yaxis','horizontal']] as const){if(v[key]!==undefined){const x=object(v[key],q+'.'+key,['lines']);if(x.lines!==undefined){const l=object(x.lines,q+'.'+key+'.lines',['show']);if(l.show!==undefined)out.grid[dest]=bool(l.show,q+'.'+key+'.lines.show');}}}
 }
 if(o.xaxis!==undefined){const q=p+'.xaxis',v=object(o.xaxis,q,['type','labels','axisBorder','axisTicks']);out.x={};
  if(v.type!==undefined&&v.type!=='datetime')fail(q+'.type');
  if(v.labels!==undefined){const l=object(v.labels,q+'.labels',['show','rotate','style','formatter','format','datetimeUTC']);if(l.format!==undefined){const f=str(l.format,q+'.labels.format');if(!validDatePattern(f))fail(q+'.labels.format');out.x.dateFormat=f;}if(l.datetimeUTC!==undefined)out.x.datetimeUTC=bool(l.datetimeUTC,q+'.labels.datetimeUTC');if(l.formatter!==undefined)out.x.formatter=formatter(l.formatter,q+'.labels.formatter');if(l.show!==undefined)out.x.showLabels=bool(l.show,q+'.labels.show');if(l.rotate!==undefined)out.x.rotate=num(l.rotate,q+'.labels.rotate',-90,90);if(l.style!==undefined){const s=style(l.style,q+'.labels.style');out.x.labelColor=s.color;out.x.labelSize=s.size;}}
  for(const [key,dest] of [['axisBorder','showBorder'],['axisTicks','showTicks']] as const){if(v[key]!==undefined){const x=object(v[key],q+'.'+key,['show']);if(x.show!==undefined)out.x[dest]=bool(x.show,q+'.'+key+'.show');}}
 }
 if(o.plotOptions!==undefined){const q=p+'.plotOptions',v=object(o.plotOptions,q,['bar']);if(v.bar!==undefined){const b=object(v.bar,q+'.bar',['columnWidth','borderRadius']);out.bar={};if(b.columnWidth!==undefined){const w=str(b.columnWidth,q+'.bar.columnWidth');if(!/^\d+(?:\.\d+)?%$/.test(w)||parseFloat(w)>100||parseFloat(w)<=0)fail(q+'.bar.columnWidth');out.bar.width=w;}if(b.borderRadius!==undefined)out.bar.radius=num(b.borderRadius,q+'.bar.borderRadius');}}
 if(o.markers!==undefined){const q=p+'.markers',v=object(o.markers,q,['size','hover']);if(v.size!==undefined)out.markerSize=num(v.size,q+'.size',0,100);if(v.hover!==undefined){const h=object(v.hover,q+'.hover',['size']);if(h.size!==undefined)out.markerHoverSize=num(h.size,q+'.hover.size',0,100);}}
 if(o.stroke!==undefined){const q=p+'.stroke',v=object(o.stroke,q,['curve','width']);out.stroke={};if(v.curve!==undefined)out.stroke.curve=choice(v.curve,q+'.curve',['smooth','straight','stepline','monotoneCubic'] as const);if(v.width!==undefined)out.stroke.width=num(v.width,q+'.width',0,100);}
 if(o.fill!==undefined){const q=p+'.fill',f=object(o.fill,q,['type','gradient']);if(f.type!=='gradient')fail(q+'.type');
  const g=object(f.gradient??{},q+'.gradient',['type','shade','shadeIntensity','inverseColors','opacityFrom','opacityTo','stops','fill','gradientToColors']);
  // Upstream Graphics accepts out-of-range SVG stops; SVG clamps to [0,1].
  // The legacy fixture's gradient.fill is an unused field in Apex Fill.js, not a shade override.
  if(g.fill!==undefined)choice(g.fill,q+'.gradient.fill',['dark','light']);
  const opacity=(v:unknown,path:string,fallback:number):number|number[]=>v===undefined?fallback:Array.isArray(v)?(v.length?v.map((x,i)=>num(x,path+'['+i+']',0,1)):fail(path)):num(v,path,0,1);
  const stops=g.stops===undefined?[0,100]:Array.isArray(g.stops)&&g.stops.length===2?g.stops.map((x,i)=>Math.min(100,num(x,q+'.gradient.stops['+i+']',0,10000))):fail(q+'.gradient.stops');
  if(stops[0]>=stops[1])fail(q+'.gradient.stops');
  out.gradient={direction:g.type===undefined?'horizontal':choice(g.type,q+'.gradient.type',['vertical','horizontal']),shade:g.shade===undefined?'light':choice(g.shade,q+'.gradient.shade',['light','dark']),intensity:g.shadeIntensity===undefined?0.5:num(g.shadeIntensity,q+'.gradient.shadeIntensity',0,1),inverse:g.inverseColors===undefined?true:bool(g.inverseColors,q+'.gradient.inverseColors'),from:opacity(g.opacityFrom,q+'.gradient.opacityFrom',1),to:opacity(g.opacityTo,q+'.gradient.opacityTo',1),stops};
  if(g.gradientToColors!==undefined){if(!Array.isArray(g.gradientToColors))fail(q+'.gradientToColors');out.gradient.toColors=g.gradientToColors.map((v,i)=>str(v,q+'.gradientToColors['+i+']'));}
 }
 if(o.responsive!==undefined){
  if(!Array.isArray(o.responsive))fail(p+'.responsive');
  out.responsive=o.responsive.map((item,i)=>{
   const q=p+'.responsive['+i+']',v=object(item,q,['breakpoint','options']);
   const breakpoint=num(v.breakpoint,q+'.breakpoint',1,100000);
   const options=object(v.options,q+'.options',['chart','legend','markers']);
   if(options.chart!==undefined)object(options.chart,q+'.options.chart',['height']);
   try{return {breakpoint,options:translateApex(options).presentation};}catch(e){throw Error(q+'.options: '+String(e));}
  }).sort((a,b)=>b.breakpoint-a.breakpoint);
 }
 if(o.dataLabels!==undefined){
  const q=p+'.dataLabels',v=object(o.dataLabels,q,['enabled','formatter','style']);out.dataLabels={};
  if(v.enabled!==undefined)out.dataLabels.enabled=bool(v.enabled,q+'.enabled');
  if(v.formatter!==undefined)out.dataLabels.formatter=formatter(v.formatter,q+'.formatter');
  if(v.style!==undefined){const s=style(v.style,q+'.style');out.dataLabels.size=s.size;out.dataLabels.color=s.color;}
 }
 if(o.annotations!==undefined){
  const q=p+'.annotations',v=object(o.annotations,q,['xaxis','yaxis','points']);const annotations:Annotation[]=[];out.annotations=annotations;
  for(const [key,axis] of [['xaxis','x'],['yaxis','y'],['points','point']] as const){
   if(v[key]===undefined)continue;const list=v[key];if(!Array.isArray(list))fail(q+'.'+key);
   for(const [i,item] of list.entries()){
    const path=q+'.'+key+'['+i+']';
    const a=object(item,path,axis==='point'?['x','y','seriesIndex','label','marker']:axis==='x'?['x','x2','borderColor','fillColor','opacity','strokeDashArray','label']:['y','y2','yAxisIndex','borderColor','fillColor','opacity','strokeDashArray','label']);
    const value=num(a[axis==='y'?'y':'x'],path+(axis==='y'?'.y':'.x'),-Infinity);
    const outA:Annotation={axis,value};
    const endKey=axis==='x'?'x2':'y2';
    if(axis!=='point'&&a[endKey]!==undefined){outA.end=num(a[endKey],path+'.'+endKey,-Infinity);if(outA.end<value)fail(path+'.'+endKey);}
    if(axis==='point'){outA.y=num(a.y,path+'.y',-Infinity);if(a.seriesIndex!==undefined)outA.seriesIndex=num(a.seriesIndex,path+'.seriesIndex',0,10000,true);if(a.marker!==undefined){const marker=object(a.marker,path+'.marker',['fillColor']);if(marker.fillColor!==undefined)outA.color=str(marker.fillColor,path+'.marker.fillColor');}}
    if(a.yAxisIndex!==undefined)outA.axisIndex=num(a.yAxisIndex,path+'.yAxisIndex',0,10000,true);
    if(a.borderColor!==undefined)outA.color=str(a.borderColor,path+'.borderColor');
    if(a.fillColor!==undefined){if(outA.end===undefined)fail(path+'.fillColor (requires a range)');outA.fillColor=str(a.fillColor,path+'.fillColor');}
    if(a.opacity!==undefined){if(outA.end===undefined)fail(path+'.opacity (requires a range)');outA.opacity=num(a.opacity,path+'.opacity',0,1);}
    if(a.strokeDashArray!==undefined)outA.dash=num(a.strokeDashArray,path+'.strokeDashArray');
    if(a.label!==undefined){const label=object(a.label,path+'.label',['text']);if(label.text!==undefined)outA.label=str(label.text,path+'.label.text');}
    annotations.push(outA);
   }
  }
 }
 let axes:AxisPresentation[]|undefined;
 if(o.yaxis!==undefined)axes=Array.isArray(o.yaxis)?o.yaxis.map((v,i)=>translateAxis(v,p+'.yaxis['+i+']')):[translateAxis(o.yaxis,p+'.yaxis')];
 return {presentation:out,axes};
}
