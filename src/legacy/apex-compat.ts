// Strict, engine-neutral translation of an explicitly supported ApexCharts subset.
// Each accepted key has a concrete mapping; no raw options are forwarded to ECharts.
import {parseToolbarGraphic} from '../core/toolbar-icon';
import {legendGraphic} from '../core/legend-icon';
import {tooltipClasses} from '../core/tooltip-html';
import {validAnnotationImage} from '../core/annotation-image';
import type {PointAppearance,PointMeta,DataParsing,Axis,ChartPresentation,LabelFormatter,Annotation,Curve,AxisDecoration,PerSeries,GradientStop,TooltipValueStyle,TooltipFormatter,DataLabelFormatter,RadialLabel,ChartText,AnnotationText,TextStyle,Crosshair,GridBands,MarkerShape,DiscreteMarker,CenterLabels,CenterTotal,CenterContext,ChartEventName,ChartEventCallback,RangeStyle,NumericRange,ShadowStyle,PointerLabel,DateScale,AxisBoundFormatter,FreeTextAnnotation,FillKind,ChartLocale,LocaleToolbarKey,ZoomAction,ToolbarGraphic,CustomToolbarIcon,AnnotationEvent,AnnotationImage,FreeImageAnnotation} from '../core/model';
import {validDatePattern} from '../core/format';
type Obj=Record<string,unknown>;
export type AxisPresentation=Pick<Axis,'seriesNames'|'seriesNamesExplicitArray'|'title'|'ticks'|'labelVisible'|'labelDuplicates'|'labelColor'|'labelColors'|'labelSize'|'decimals'|'show'|'opposite'|'min'|'max'|'formatter'|'reversed'|'log'|'logBase'|'interval'|'rotate'|'labelMargin'|'labelAlign'|'labelFamily'|'labelWeight'|'labelCssClass'|'border'|'ticksStyle'|'crosshair'|'nice'|'labelOffset'|'titleStyle'|'titleRotate'|'titleOffset'|'labelMinWidth'|'labelMaxWidth'|'floating'|'showAlways'|'showForNull'|'minFormatter'|'maxFormatter'|'pointerLabel'>;
function fail(path:string):never {throw Error('Unsupported or invalid '+path);}
function object(v:unknown,path:string,allowed:string[]):Obj{
 if(v===null||typeof v!=='object'||Array.isArray(v)||(Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null))fail(path);
 for(const key of Reflect.ownKeys(v)){if(typeof key!=='string'||!allowed.includes(key))fail(path+'.'+String(key));const d=Object.getOwnPropertyDescriptor(v,key);if(!d||!('value' in d)||!d.enumerable)fail(path+'.'+key);}
 return v as Obj;
}
function bool(v:unknown,p:string):boolean{if(typeof v!=='boolean')fail(p);return v;}
function num(v:unknown,p:string,min=0,max=Infinity,integer=false):number{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail(p);return v;}
function str(v:unknown,p:string):string{if(typeof v!=='string'||v.startsWith('EVAL:'))fail(p);return v;}
function choice<T extends string>(v:unknown,p:string,list:readonly T[]):T{if(!list.includes(v as T))fail(p);return v as T;}
function px(v:unknown,p:string):number{if(typeof v==='string'&&/^\d+(?:\.\d+)?px$/.test(v))v=parseFloat(v);return num(v,p,0,5000);}
// Like upstream data_generator/transform, EVAL is executable trusted dashboard code, not a sandbox.
function formatter(v:unknown,p:string,multiline=false):LabelFormatter{
 if(typeof v!=='string'||!v.startsWith('EVAL:'))fail(p);
 const source=v.slice(5).trim();
 if(!/^(?:function\b|\(?[\w\s,]*\)?\s*=>)/.test(source))fail(p);
 let fn:unknown;try{fn=new Function('"use strict";return ('+source+'\n);')();}catch{fail(p);}
 if(typeof fn!=='function')fail(p);
 return (value,timestamp)=>{try{const result=fn(value,timestamp);return multiline&&Array.isArray(result)?result.map(String).join('\n'):String(result);}catch(e){throw Error(p+': '+(e instanceof Error?e.message:String(e)));}};
}
function tooltipFormatter(v:unknown,p:string,multiline=false):DataLabelFormatter{
 if(typeof v!=='string'||!v.startsWith('EVAL:'))fail(p);
 const source=v.slice(5).trim();if(!/^(?:function\b|\(?[\w\s,]*\)?\s*=>)/.test(source))fail(p);
 let fn:unknown;try{fn=new Function('"use strict";return ('+source+'\n);')();}catch{fail(p);}
 if(typeof fn!=='function')fail(p);
 return (value,context)=>{try{const result=fn(value,context);return multiline&&Array.isArray(result)?result.map(String).join('\n'):String(result);}catch(e){throw Error(p+': '+(e instanceof Error?e.message:String(e)));}};
}
function chartLocale(v:unknown,p:string):ChartLocale{
 const t=object(v,p,['name','options']),name=str(t.name,p+'.name');if(!name.trim()||name.length>100)fail(p+'.name');const result:ChartLocale={name};
 if(t.options!==undefined){const q=p+'.options',o=object(t.options,q,['months','shortMonths','days','shortDays','toolbar']);for(const key of ['months','shortMonths','days','shortDays'] as const)if(o[key]!==undefined){const values=array(o[key],q+'.'+key,str);if(values.length!==(key==='months'||key==='shortMonths'?12:7))fail(q+'.'+key+' length');result[key]=values;}
  if(o.toolbar!==undefined){const keys:LocaleToolbarKey[]=['download','menu','selection','selectionZoom','zoomIn','zoomOut','pan','reset','exportToSVG','exportToPNG','exportToCSV'],t=object(o.toolbar,q+'.toolbar',keys);result.toolbar={};for(const key of keys)if(t[key]!==undefined)result.toolbar[key]=str(t[key],q+'.toolbar.'+key);}
 }return result;
}
function shadowStyle(v:unknown,p:string,series=false):ShadowStyle{
 const t=object(v,p,['enabled','color','opacity','blur','top','left',...(series?['enabledOnSeries']:[])]),r:ShadowStyle={enabled:t.enabled===undefined?false:bool(t.enabled,p+'.enabled')};
 if(t.color!==undefined)r.color=series?perSeries(t.color,p+'.color',str):str(t.color,p+'.color');
 if(t.opacity!==undefined)r.opacity=num(t.opacity,p+'.opacity',0,1);
 if(t.blur!==undefined)r.blur=num(t.blur,p+'.blur',0,100);
 if(t.top!==undefined)r.offsetY=num(t.top,p+'.top',-100,100);
 if(t.left!==undefined)r.offsetX=num(t.left,p+'.left',-100,100);
 if(t.enabledOnSeries!==undefined){if(!Array.isArray(t.enabledOnSeries))fail(p+'.enabledOnSeries');r.series=t.enabledOnSeries.map((x,i)=>num(x,p+'.enabledOnSeries['+i+']',0,10000,true));}
 return r;
}
function rangeStyle(v:Obj,p:string,selection:boolean):RangeStyle{
 const r:RangeStyle={};
 if(v.fill!==undefined){const f=object(v.fill,p+'.fill',['color','opacity']);if(f.color!==undefined)r.fill=str(f.color,p+'.fill.color');if(f.opacity!==undefined)r.fillOpacity=num(f.opacity,p+'.fill.opacity',0,1);}
 if(v.stroke!==undefined){const s=object(v.stroke,p+'.stroke',['color','opacity','width',...(selection?['dashArray']:[])]);if(s.color!==undefined)r.stroke=str(s.color,p+'.stroke.color');if(s.opacity!==undefined)r.strokeOpacity=num(s.opacity,p+'.stroke.opacity',0,1);if(s.width!==undefined)r.strokeWidth=num(s.width,p+'.stroke.width',0,100);if(s.dashArray!==undefined)r.dash=num(s.dashArray,p+'.stroke.dashArray',0,100);}
 return r;
}
function numericRange(v:unknown,p:string):NumericRange{
 const r=object(v,p,['min','max']),min=num(r.min,p+'.min',-Infinity),max=num(r.max,p+'.max',-Infinity);
 if(max<=min)fail(p+'.min/max');return {min,max};
}
function eventCallback(v:unknown,p:string):ChartEventCallback{
 if(typeof v!=='string'||!v.startsWith('EVAL:'))fail(p);
 const source=v.slice(5).trim();
 if(!/^(?:function\b|\(?[\w\s,]*\)?\s*=>)/.test(source))fail(p);
 let fn:unknown;try{fn=new Function('"use strict";return ('+source+'\n);')();}catch{fail(p);}
 if(typeof fn!=='function')fail(p);
 return (...args)=>fn(...args);
}
function annotationEvents(v:Obj,p:string):Partial<Record<AnnotationEvent,ChartEventCallback>>|undefined{const result:Partial<Record<AnnotationEvent,ChartEventCallback>>={};for(const k of ['mouseEnter','mouseLeave','click'] as const)if(v[k]!==undefined)result[k]=eventCallback(v[k],p+'.'+k);return Object.keys(result).length?result:undefined;}
function annotationImage(v:Obj,p:string):AnnotationImage{const path=str(v.path,p+'.path');if(!validAnnotationImage(path))fail(p+'.path (local raster or embedded raster required)');return {path,width:num(v.width??20,p+'.width',1,2048),height:num(v.height??20,p+'.height',1,2048),offsetX:v.offsetX===undefined?undefined:num(v.offsetX,p+'.offsetX',-1000,1000),offsetY:v.offsetY===undefined?undefined:num(v.offsetY,p+'.offsetY',-1000,1000)};}
function totalFormatter(v:unknown,p:string):(context:CenterContext)=>string{
 if(typeof v!=='string'||!v.startsWith('EVAL:'))fail(p);
 const source=v.slice(5).trim();
 if(!/^(?:function\b|\(?[\w\s,]*\)?\s*=>)/.test(source))fail(p);
 let fn:unknown;try{fn=new Function('"use strict";return ('+source+'\n);')();}catch{fail(p);}
 if(typeof fn!=='function')fail(p);
 return context=>String(fn(context));
}
function centerLabels(v:unknown,p:string,radial:boolean):CenterLabels{
 const d=object(v,p,['show','name','value','total']),out:CenterLabels={};
 if(d.show!==undefined)out.show=bool(d.show,p+'.show');
 const text=(v:Obj,path:string):Omit<RadialLabel,'formatter'|'offsetY'>=>{const r:Omit<RadialLabel,'formatter'|'offsetY'>={};if(v.show!==undefined)r.show=bool(v.show,path+'.show');if(v.fontSize!==undefined)r.size=px(v.fontSize,path+'.fontSize');if(v.fontFamily!==undefined)r.family=str(v.fontFamily,path+'.fontFamily');if(v.fontWeight!==undefined)r.weight=fontWeight(v.fontWeight,path+'.fontWeight');if(v.color!==undefined)r.color=str(v.color,path+'.color');return r;};
 for(const k of ['name','value'] as const)if(d[k]!==undefined){
  const path=p+'.'+k,l=object(d[k],path,['show','fontSize','fontFamily','fontWeight','color','offsetY','formatter']),r:RadialLabel=text(l,path);
  if(l.offsetY!==undefined)r.offsetY=num(l.offsetY,path+'.offsetY',-500,500);
  if(l.formatter!==undefined)r.formatter=formatter(l.formatter,path+'.formatter');
  out[k]=r;
 }
 if(d.total!==undefined){const path=p+'.total',t=object(d.total,path,['show','label','color','fontSize','fontFamily','fontWeight','formatter',...(!radial?['showAlways']:[])]),r:CenterTotal=text(t,path);
  if(t.label!==undefined)r.label=str(t.label,path+'.label');
  if(t.showAlways!==undefined)r.always=bool(t.showAlways,path+'.showAlways');
  if(t.formatter!==undefined)r.formatter=totalFormatter(t.formatter,path+'.formatter');
  out.total=r;
 }
 return out;
}
function fontWeight(v:unknown,p:string):string|number{
 if(typeof v==='number')return num(v,p,100,900,true);
 return choice(v,p,['normal','bold','bolder','lighter','100','200','300','400','500','600','700','800','900']);
}
function cssClass(v:unknown,p:string):string|undefined{const raw=str(v,p);if(!raw.trim())return undefined;const value=tooltipClasses(raw);if(!value)fail(p);return value;}
function style(v:unknown,p:string):TextStyle&{colors?:string[]}{
 const o=object(v,p,['colors','fontSize','fontFamily','fontWeight','cssClass']);const result:TextStyle&{colors?:string[]}={};if(o.cssClass!==undefined)result.cssClass=cssClass(o.cssClass,p+'.cssClass');
 if(o.colors!==undefined){if(Array.isArray(o.colors))result.colors=array(o.colors,p+'.colors',str);else result.color=str(o.colors,p+'.colors');}
 if(o.fontSize!==undefined)result.size=px(o.fontSize,p+'.fontSize');
 if(o.fontFamily!==undefined)result.family=str(o.fontFamily,p+'.fontFamily');
 if(o.fontWeight!==undefined)result.weight=fontWeight(o.fontWeight,p+'.fontWeight');
 return result;
}
function array<T>(v:unknown,p:string,parse:(x:unknown,path:string)=>T):T[]{
 if(!Array.isArray(v)||!v.length)fail(p);
 return v.map((x,i)=>parse(x,p+'['+i+']'));
}
function markerShape(v:unknown,p:string):MarkerShape{return v==='square'?'rect':choice(v,p,['circle','rect','diamond','triangle','line','cross','plus','star','sparkle'] as const);}
function perSeries<T>(v:unknown,p:string,parse:(x:unknown,path:string)=>T):PerSeries<T>{
 return Array.isArray(v)?array(v,p,parse):parse(v,p);
}
function axisDecoration(v:unknown,p:string,dimension:'width'|'height',ticks:boolean):AxisDecoration{
 const span=!ticks&&dimension==='height';const o=object(v,p,['show','color',dimension,'offsetX','offsetY',...(span?['width']:[]),...(ticks&&dimension==='height'?['borderType']:[])]);const out:AxisDecoration={};if(o.offsetX!==undefined||o.offsetY!==undefined)out.offset=[num(o.offsetX??0,p+'.offsetX',-500,500),num(o.offsetY??0,p+'.offsetY',-500,500)];
 if(span&&o.width!==undefined){const w=o.width;out.span=typeof w==='string'&&/^\d+(?:\.\d+)?%$/.test(w)?`${num(parseFloat(w),p+'.width',0,100)}%`:typeof w==='string'&&/^\d+(?:\.\d+)?(?:px)?$/.test(w)?num(parseFloat(w),p+'.width',0,5000):num(w,p+'.width',0,5000);}
 if(o.show!==undefined)out.show=bool(o.show,p+'.show');
 if(o.color!==undefined)out.color=str(o.color,p+'.color');
 if(o.borderType!==undefined){out.lineType=choice(o.borderType,p+'.borderType',['solid','dotted','dashed']);out.dash=out.lineType!=='solid';}
 if(o[dimension]!==undefined){const n=num(o[dimension],p+'.'+dimension,0,100);if(ticks)out.length=n;else out.width=n;}
 return out;
}
function plainTextStyle(v:unknown,p:string):TextStyle{
 const t=object(v,p,['color','fontSize','fontFamily','fontWeight','cssClass']),r:TextStyle={};if(t.cssClass!==undefined)r.cssClass=cssClass(t.cssClass,p+'.cssClass');
 if(t.color!==undefined)r.color=str(t.color,p+'.color');if(t.fontSize!==undefined)r.size=px(t.fontSize,p+'.fontSize');if(t.fontFamily!==undefined)r.family=str(t.fontFamily,p+'.fontFamily');if(t.fontWeight!==undefined)r.weight=fontWeight(t.fontWeight,p+'.fontWeight');return r;
}
function crosshair(v:unknown,p:string,x=false):Crosshair{
 const t=object(v,p,['show','stroke','position',...(x?['opacity','width','fill','dropShadow']:[])]),r:Crosshair={};
 if(t.position!==undefined)r.front=choice(t.position,p+'.position',['front','back'])==='front';if(t.opacity!==undefined)r.opacity=num(t.opacity,p+'.opacity',0,1);
 if(t.width!==undefined)r.bandWidth=num(t.width,p+'.width',0,500);
 if(t.fill!==undefined){const f=object(t.fill,p+'.fill',['type','color','gradient']),kind=f.type===undefined?'solid':choice(f.type,p+'.fill.type',['solid','gradient']);if(f.color!==undefined)r.fillColor=str(f.color,p+'.fill.color');if(f.gradient!==undefined&&kind!=='gradient')fail(p+'.fill.gradient (requires gradient type)');if(kind==='gradient'){const q=p+'.fill.gradient',g=object(f.gradient??{},q,['colorFrom','colorTo','stops','opacityFrom','opacityTo']),stops=g.stops===undefined?[0,100]:array(g.stops,q+'.stops',(x,p)=>num(x,p,0,100));if(stops.length<2||stops.length>16||stops.at(-1)!<=stops[0]!||stops.some((x,i)=>i>0&&x<stops[i-1]!))fail(q+'.stops');r.gradient={from:g.colorFrom===undefined?r.fillColor??'#d8e3f0':str(g.colorFrom,q+'.colorFrom'),to:g.colorTo===undefined?r.fillColor??'#bed1e6':str(g.colorTo,q+'.colorTo'),stops,opacityFrom:g.opacityFrom===undefined?0.4:num(g.opacityFrom,q+'.opacityFrom',0,1),opacityTo:g.opacityTo===undefined?0.5:num(g.opacityTo,q+'.opacityTo',0,1)};}}
 if(t.dropShadow!==undefined)r.shadow=shadowStyle(t.dropShadow,p+'.dropShadow');
 if(t.show!==undefined)r.show=bool(t.show,p+'.show');
 if(t.stroke!==undefined){const s=object(t.stroke,p+'.stroke',['color','width','dashArray']);if(s.color!==undefined)r.color=str(s.color,p+'.stroke.color');if(s.width!==undefined)r.width=num(s.width,p+'.stroke.width',0,100);if(s.dashArray!==undefined)r.dash=num(s.dashArray,p+'.stroke.dashArray',0,100);}
 return r;
}
function labelOffset(v:Obj,p:string):[number,number]|undefined{return v.offsetX!==undefined||v.offsetY!==undefined?[num(v.offsetX??0,p+'.offsetX',-500,500),num(v.offsetY??0,p+'.offsetY',-500,500)]:undefined;}
function gridBands(v:unknown,p:string):GridBands{const t=object(v,p,['colors','opacity']),r:GridBands={};if(t.colors!==undefined)r.colors=array(t.colors,p+'.colors',str);if(t.opacity!==undefined)r.opacity=num(t.opacity,p+'.opacity',0,1);if(r.opacity!==undefined&&!r.colors)fail(p+'.colors');return r;}
function pointerLabel(v:unknown,p:string,x:boolean):PointerLabel{
 const t=object(v,p,x?['enabled','offsetY','formatter','style']:['enabled','offsetX']),r:PointerLabel={};
 if(t.enabled!==undefined)r.enabled=bool(t.enabled,p+'.enabled');const offset=x?'offsetY':'offsetX';if(t[offset]!==undefined)r.offset=num(t[offset],p+'.'+offset,-100,100);
 if(t.formatter!==undefined)r.formatter=formatter(t.formatter,p+'.formatter');
 if(t.style!==undefined){const s=object(t.style,p+'.style',['fontSize','fontFamily']);if(s.fontSize!==undefined)r.size=px(s.fontSize,p+'.style.fontSize');if(s.fontFamily!==undefined)r.family=str(s.fontFamily,p+'.style.fontFamily');}
 return r;
}
function boundFormatter(v:unknown,p:string):AxisBoundFormatter{
 if(typeof v!=='string'||!v.startsWith('EVAL:'))fail(p);
 const source=v.slice(5).trim();if(!/^(?:function\b|\(?[\w\s,]*\)?\s*=>)/.test(source))fail(p);
 let fn:unknown;try{fn=new Function('"use strict";return ('+source+'\n);')();}catch{fail(p);}
 if(typeof fn!=='function')fail(p);
 return n=>{const r=fn(n);if(typeof r!=='number'||!Number.isFinite(r))throw Error('Invalid result '+p);return r;};
}
export function translateAxis(value:unknown,path:string):AxisPresentation{
 if(value===undefined)return {};
 const o=object(value,path,['show','opposite','min','max','decimalsInFloat','tickAmount','title','labels','seriesName','reversed','logarithmic','logBase','stepSize','axisBorder','axisTicks','forceNiceScale','crosshairs','showAlways','showForNullSeries','floating','tooltip']);
 const out:AxisPresentation={};
 if(o.showAlways!==undefined)out.showAlways=bool(o.showAlways,path+'.showAlways');if(o.showForNullSeries!==undefined)out.showForNull=bool(o.showForNullSeries,path+'.showForNullSeries');if(o.floating!==undefined)out.floating=bool(o.floating,path+'.floating');if(o.tooltip!==undefined)out.pointerLabel=pointerLabel(o.tooltip,path+'.tooltip',false);
 if(o.forceNiceScale!==undefined)out.nice=bool(o.forceNiceScale,path+'.forceNiceScale');
 if(o.crosshairs!==undefined)out.crosshair=crosshair(o.crosshairs,path+'.crosshairs');
 if(o.seriesName!==undefined){const names=Array.isArray(o.seriesName)?o.seriesName:[o.seriesName];if(!names.length)fail(path+'.seriesName');out.seriesNames=names.map((n,i)=>str(n,path+'.seriesName['+i+']'));if(Array.isArray(o.seriesName))out.seriesNamesExplicitArray=true;}
 if(o.reversed!==undefined)out.reversed=bool(o.reversed,path+'.reversed');
 if(o.logarithmic!==undefined)out.log=bool(o.logarithmic,path+'.logarithmic');
 if(o.logBase!==undefined)out.logBase=num(o.logBase,path+'.logBase',1.000001,10000);
 if(o.stepSize!==undefined)out.interval=num(o.stepSize,path+'.stepSize',0.000000001);
 if(out.log&&out.interval!==undefined)fail(path+'.stepSize (log scale)');
 if(o.axisBorder!==undefined)out.border=axisDecoration(o.axisBorder,path+'.axisBorder','width',false);
 if(o.axisTicks!==undefined)out.ticksStyle=axisDecoration(o.axisTicks,path+'.axisTicks','width',true);
 if(o.show!==undefined)out.show=bool(o.show,path+'.show');
 if(o.opposite!==undefined)out.opposite=bool(o.opposite,path+'.opposite');
 if(o.min!==undefined){if(typeof o.min==='string')out.minFormatter=boundFormatter(o.min,path+'.min');else out.min=num(o.min,path+'.min',-Infinity);}
 if(o.max!==undefined){if(typeof o.max==='string')out.maxFormatter=boundFormatter(o.max,path+'.max');else out.max=num(o.max,path+'.max',-Infinity);}
 if(o.decimalsInFloat!==undefined)out.decimals=num(o.decimalsInFloat,path+'.decimalsInFloat',0,20,true);
 if(o.tickAmount!==undefined)out.ticks=num(o.tickAmount,path+'.tickAmount',1,100,true);
 if(typeof o.title==='string')out.title=str(o.title,path+'.title');else if(o.title!==undefined){const t=object(o.title,path+'.title',['text','style','rotate','offsetX','offsetY']);out.titleOffset=labelOffset(t,path+'.title');if(t.text!==undefined)out.title=str(t.text,path+'.title.text');if(t.style!==undefined)out.titleStyle=plainTextStyle(t.style,path+'.title.style');if(t.rotate!==undefined)out.titleRotate=num(t.rotate,path+'.title.rotate',-360,360);}
 if(o.labels!==undefined){const l=object(o.labels,path+'.labels',['show','style','formatter','rotate','align','padding','offsetX','offsetY','minWidth','maxWidth','showDuplicates']);if(l.showDuplicates!==undefined)out.labelDuplicates=bool(l.showDuplicates,path+'.labels.showDuplicates');if(l.minWidth!==undefined)out.labelMinWidth=num(l.minWidth,path+'.labels.minWidth',0,1000);if(l.maxWidth!==undefined)out.labelMaxWidth=num(l.maxWidth,path+'.labels.maxWidth',0,1000);if(out.labelMinWidth!==undefined&&out.labelMaxWidth!==undefined&&out.labelMinWidth>out.labelMaxWidth)fail(path+'.labels.minWidth/maxWidth');out.labelOffset=labelOffset(l,path+'.labels');if(l.rotate!==undefined)out.rotate=num(l.rotate,path+'.labels.rotate',-90,90);if(l.align!==undefined)out.labelAlign=choice(l.align,path+'.labels.align',['left','center','right']);if(l.padding!==undefined)out.labelMargin=num(l.padding,path+'.labels.padding',0,200);if(l.formatter!==undefined)out.formatter=formatter(l.formatter,path+'.labels.formatter',true);if(l.show!==undefined)out.labelVisible=bool(l.show,path+'.labels.show');if(l.style!==undefined){const s=style(l.style,path+'.labels.style');out.labelColor=s.color;out.labelColors=s.colors;out.labelSize=s.size;out.labelFamily=s.family;out.labelWeight=s.weight;out.labelCssClass=s.cssClass;}}
 return out;
}
function mergeResponsiveRaw(base:unknown,patch:unknown):unknown{
 if(patch===null||typeof patch!=='object'||Array.isArray(patch))return patch;
 const result:Obj={...(base&&typeof base==='object'&&!Array.isArray(base)?base as Obj:{})};
 for(const [key,value] of Object.entries(patch)){if(['__proto__','constructor','prototype'].includes(key))fail('apex_config.responsive.options.'+key);result[key]=key==='yaxis'?value:mergeResponsiveRaw(result[key],value);}
 return result;
}
function parseDataMapping(raw:unknown,path:string,series=false):DataParsing{
 const v=object(raw,path,series?['x','y']:['x','y','z']),key=(x:unknown,p:string)=>{const s=str(x,p);if(s.length>512||s.split('.').some(k=>!k||['__proto__','constructor','prototype'].includes(k)))fail(p);return s;};return {x:v.x===undefined?undefined:key(v.x,path+'.x'),y:v.y===undefined?undefined:Array.isArray(v.y)&&!series?array(v.y,path+'.y',key):key(v.y,path+'.y'),z:v.z===undefined?undefined:key(v.z,path+'.z')};
}
// Point styling is an overlay on HA-owned samples, never a second history source.
function pointMeta(raw:unknown,path:string,depth=0,budget={count:0}):PointMeta{
 if(depth>8||++budget.count>1024)fail(path+' (metadata too large)');
 if(raw===null)return null;if(typeof raw==='boolean')return raw;
 if(typeof raw==='number')return num(raw,path,-Infinity);
 if(typeof raw==='string'){if(raw.length>4096)fail(path);return raw;}
 if(Array.isArray(raw))return raw.map((v,i)=>pointMeta(v,path+'['+i+']',depth+1,budget));
 if(!raw||typeof raw!=='object'||Object.getPrototypeOf(raw)!==Object.prototype&&Object.getPrototypeOf(raw)!==null)fail(path);
 const result:Record<string,PointMeta>={};for(const k of Object.keys(raw)){if(['__proto__','constructor','prototype'].includes(k)||k.length>128)fail(path+'.'+k);const d=Object.getOwnPropertyDescriptor(raw,k);if(!d||!('value' in d))fail(path+'.'+k);result[k]=pointMeta(d.value,path+'.'+k,depth+1,budget);}return result;
}
function pointAppearance(raw:unknown,path:string):PointAppearance{
 const v=object(raw,path,['x','y','meta','fillColor','strokeColor','fill','columnWidthOffset','barHeightOffset','goals']),t=typeof v.x==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v.x)?Date.parse(v.x):v.x;
 const x=num(t,path+'.x',-8.64e15,8.64e15,true),y=v.y===null?null:num(v.y,path+'.y',-Infinity);
 const point:PointAppearance={x,y,meta:v.meta===undefined?undefined:pointMeta(v.meta,path+'.meta'),fillColor:v.fillColor===undefined?undefined:str(v.fillColor,path+'.fillColor'),strokeColor:v.strokeColor===undefined?undefined:str(v.strokeColor,path+'.strokeColor')};
 if(v.columnWidthOffset!==undefined)point.columnWidthOffset=num(v.columnWidthOffset,path+'.columnWidthOffset',-500,500);if(v.barHeightOffset!==undefined)point.barHeightOffset=num(v.barHeightOffset,path+'.barHeightOffset',-500,500);
 if(v.goals!==undefined){point.goals=array(v.goals,path+'.goals',(raw,p)=>{const g=object(raw,p,['value','name','strokeHeight','strokeWidth','strokeColor','strokeDashArray','strokeLineCap']);return {value:num(g.value,p+'.value',-Infinity),name:g.name===undefined?undefined:str(g.name,p+'.name'),strokeColor:g.strokeColor===undefined?undefined:str(g.strokeColor,p+'.strokeColor'),strokeHeight:g.strokeHeight===undefined?undefined:num(g.strokeHeight,p+'.strokeHeight',0,500),strokeWidth:g.strokeWidth===undefined?undefined:num(g.strokeWidth,p+'.strokeWidth',0,500),strokeDashArray:g.strokeDashArray===undefined?undefined:num(g.strokeDashArray,p+'.strokeDashArray',0,100),strokeLineCap:g.strokeLineCap===undefined?undefined:choice(g.strokeLineCap,p+'.strokeLineCap',['butt','square','round'] as const)};});if(point.goals.length>20)fail(path+'.goals length');}
 if(v.fill!==undefined){try{const p=translateApex({fill:v.fill}).presentation,f=p.fill!,g=p.gradient;const single=(a:unknown)=>!Array.isArray(a)||a.length===1;
 if(![f.kind,f.colors,f.opacity,f.pattern?.style,f.image?.sources,g?.from,g?.to,g?.toColors].every(single)||g?.colorStops&&Array.isArray(g.colorStops[0])&&g.colorStops.length!==1)fail(path+'.fill (one point paint)');
 point.fill=f;point.gradient=g;}catch(e){throw Error(path+'.fill: '+String(e));}}
 if(y===null&&(point.fill||point.fillColor!==undefined||point.strokeColor!==undefined||point.goals||point.columnWidthOffset!==undefined||point.barHeightOffset!==undefined))fail(path+'.y (null point cannot be painted)');
 return point;
}
export function translateApex(value:unknown):{presentation:ChartPresentation;axes?:AxisPresentation[]}{
 const p='apex_config',out:ChartPresentation={};if(value===undefined)return {presentation:out};
 const o=object(value,p,['chart','legend','tooltip','grid','xaxis','yaxis','plotOptions','markers','fill','responsive','annotations','dataLabels','stroke','colors','title','subtitle','noData','theme','states','forecastDataPoints','series','labels','parsing']);
 if(o.parsing!==undefined)out.parsing=parseDataMapping(o.parsing,p+'.parsing');
 if(o.forecastDataPoints!==undefined){const q=p+'.forecastDataPoints',f=object(o.forecastDataPoints,q,['count','fillOpacity','strokeWidth','dashArray']);out.forecast={count:f.count===undefined?0:num(f.count,q+'.count',0,100000,true),opacity:f.fillOpacity===undefined?undefined:num(f.fillOpacity,q+'.fillOpacity',0,1),width:f.strokeWidth===undefined?undefined:num(f.strokeWidth,q+'.strokeWidth',0,100),dash:f.dashArray===undefined?undefined:num(f.dashArray,q+'.dashArray',0,100)};}
 if(o.colors!==undefined)out.colors=array(o.colors,p+'.colors',str);
 if(o.labels!==undefined)out.circularLabels=array(o.labels,p+'.labels',str);
 if(o.series!==undefined){const q=p+'.series';out.seriesAppearance=array(o.series,q,(raw,path)=>{const s=object(raw,path,['name','color','group','hidden','zIndex','type','data','parsing']);const data=s.data===undefined?undefined:Array.isArray(s.data)&&s.data.length===0?[]:array(s.data,path+'.data',pointAppearance);if(data&&(data.length>500||new Set(data.map(d=>d.x)).size!==data.length))fail(path+'.data (unique point overlays, maximum 500)');const type=s.type===undefined?undefined:choice(s.type,path+'.type',['line','area','bar','scatter'] as const);return {data,parsing:s.parsing===undefined?undefined:parseDataMapping(s.parsing,path+'.parsing',true),name:s.name===undefined?undefined:str(s.name,path+'.name'),color:s.color===undefined?undefined:str(s.color,path+'.color'),group:s.group===undefined?undefined:str(s.group,path+'.group'),hidden:s.hidden===undefined?undefined:bool(s.hidden,path+'.hidden'),zIndex:s.zIndex===undefined?undefined:num(s.zIndex,path+'.zIndex',0,100,true),kind:type==='bar'?'column':type};});}

 if(o.states!==undefined){
  const q=p+'.states',t=object(o.states,q,['hover','active']);out.states={};
  for(const k of ['hover','active'] as const)if(t[k]!==undefined){const v=object(t[k],q+'.'+k,k==='active'?['filter','allowMultipleDataPointsSelection']:['filter']);
   if(v.filter!==undefined){const f=object(v.filter,q+'.'+k+'.filter',['type']);if(f.type!==undefined)out.states[k]=choice(f.type,q+'.'+k+'.filter.type',['none','lighten','darken']);}
   if(k==='active'&&v.allowMultipleDataPointsSelection!==undefined)out.states.multiple=bool(v.allowMultipleDataPointsSelection,q+'.active.allowMultipleDataPointsSelection');
  }
 }
 if(o.theme!==undefined){
  const q=p+'.theme',t=object(o.theme,q,['mode','palette','monochrome']);out.theme={};
  if(t.mode!==undefined)out.theme.mode=choice(t.mode,q+'.mode',['light','dark']);
  if(t.palette!==undefined)out.theme.palette=choice(t.palette,q+'.palette',Array.from({length:10},(_,i)=>'palette'+(i+1)));
  if(t.monochrome!==undefined){const m=object(t.monochrome,q+'.monochrome',['enabled','color','shadeTo','shadeIntensity']),color=m.color===undefined?'#008FFB':str(m.color,q+'.monochrome.color');
   if(!/^#[0-9a-f]{6}$/i.test(color))fail(q+'.monochrome.color (six-digit hex required)');
   out.theme.monochrome={enabled:m.enabled===undefined?false:bool(m.enabled,q+'.monochrome.enabled'),color,shadeTo:m.shadeTo===undefined?'light':choice(m.shadeTo,q+'.monochrome.shadeTo',['light','dark']),intensity:m.shadeIntensity===undefined?0.65:num(m.shadeIntensity,q+'.monochrome.shadeIntensity',0,1)};
  }
 }
 const textConfig=(value:unknown,path:string,noData=false):ChartText=>{
  const v=object(value,path,['text','align','offsetX','offsetY','style',...(noData?['verticalAlign']:['margin','floating'])]),r:ChartText={};
  if(v.text!==undefined)r.text=str(v.text,path+'.text');
  if(v.align!==undefined)r.align=choice(v.align,path+'.align',['left','center','right']);
  if(v.offsetX!==undefined)r.offsetX=num(v.offsetX,path+'.offsetX',-1000,1000);
  if(v.offsetY!==undefined)r.offsetY=num(v.offsetY,path+'.offsetY',-1000,1000);
  if(v.margin!==undefined)r.margin=num(v.margin,path+'.margin',0,200);
  if(v.floating!==undefined)r.floating=bool(v.floating,path+'.floating');
  if(v.verticalAlign!==undefined)r.verticalAlign=choice(v.verticalAlign,path+'.verticalAlign',['top','middle','bottom']);
  if(v.style!==undefined){const t=object(v.style,path+'.style',['color','fontSize','fontFamily',...(noData?[]:['fontWeight'])]);
   if(t.color!==undefined)r.color=str(t.color,path+'.style.color');
   if(t.fontSize!==undefined)r.size=px(t.fontSize,path+'.style.fontSize');
   if(t.fontFamily!==undefined)r.family=str(t.fontFamily,path+'.style.fontFamily');
   if(t.fontWeight!==undefined)r.weight=fontWeight(t.fontWeight,path+'.style.fontWeight');
  }return r;
 };
 if(o.title!==undefined)out.title=textConfig(o.title,p+'.title');
 if(o.subtitle!==undefined)out.subtitle=textConfig(o.subtitle,p+'.subtitle');
 if(o.noData!==undefined)out.noData=textConfig(o.noData,p+'.noData',true);
 if(o.chart!==undefined){const q=p+'.chart',v=object(o.chart,q,['height','width','offsetX','offsetY','parentHeightOffset','redrawOnParentResize','redrawOnWindowResize','locales','defaultLocale','background','animations','zoom','toolbar','foreColor','fontFamily','id','group','events','selection','sparkline','dropShadow','stacked','stackType','stackOnlyBar','brush','type','injectStyleSheet','nonce']);
  // Legacy stylesheet controls have no target: this card does not inject an Apex stylesheet.
  if(v.injectStyleSheet!==undefined)bool(v.injectStyleSheet,q+'.injectStyleSheet');
  if(v.nonce!==undefined&&str(v.nonce,q+'.nonce').length>256)fail(q+'.nonce');
  if(v.type!==undefined)out.engineType=choice(v.type,q+'.type',['line','area','bar','scatter','pie','donut','radialBar','polarArea','heatmap','radar','treemap','candlestick','boxPlot','bubble','rangeBar','rangeArea'] as const);
  if(v.stacked!==undefined||v.stackType!==undefined||v.stackOnlyBar!==undefined){out.stacking={};if(v.stacked!==undefined)out.stacking.enabled=bool(v.stacked,q+'.stacked');if(v.stackType!==undefined)out.stacking.type=choice(v.stackType,q+'.stackType',['normal','100%']);if(v.stackOnlyBar!==undefined)out.stacking.onlyBar=bool(v.stackOnlyBar,q+'.stackOnlyBar');}
  if(v.sparkline!==undefined){const t=object(v.sparkline,q+'.sparkline',['enabled']);if(t.enabled!==undefined)out.sparkline=bool(t.enabled,q+'.sparkline.enabled');}
  if(v.dropShadow!==undefined)out.shadow=shadowStyle(v.dropShadow,q+'.dropShadow',true);
  for(const k of ['id','group'] as const)if(v[k]!==undefined){const s=str(v[k],q+'.'+k);if(!s.trim()||s.length>128)fail(q+'.'+k);if(k==='id')out.chartId=s;else out.group=s;}
  if(v.events!==undefined){const names:ChartEventName[]=['beforeMount','mounted','updated','click','dataPointMouseEnter','dataPointMouseLeave','legendClick','zoomed','selection','dataPointSelection','beforeZoom','beforeResetZoom','scrolled','animationEnd','mouseMove','mouseLeave','markerClick','xAxisLabelClick','brushScrolled'];const events=object(v.events,q+'.events',names);out.events={};for(const k of names)if(events[k]!==undefined)out.events[k]=eventCallback(events[k],q+'.events.'+k);}
  if(v.foreColor!==undefined)out.foreground=str(v.foreColor,q+'.foreColor');
  if(v.fontFamily!==undefined)out.fontFamily=str(v.fontFamily,q+'.fontFamily');
  if(v.height!==undefined)out.height=v.height==='auto'?'auto':px(v.height,q+'.height');
  if(v.locales!==undefined){const locales=array(v.locales,q+'.locales',chartLocale);if(new Set(locales.map(l=>l.name)).size!==locales.length)fail(q+'.locales duplicate name');out.locales=locales;}
  if(v.defaultLocale!==undefined){out.defaultLocale=str(v.defaultLocale,q+'.defaultLocale');if(!out.defaultLocale.trim()||out.defaultLocale.length>100)fail(q+'.defaultLocale');}
  if(v.width!==undefined){const w=v.width;if(w==='auto')out.width='100%';else if(typeof w==='string'&&/^\d+(?:\.\d+)?%$/.test(w))out.width=num(parseFloat(w),q+'.width',0.001,1000)+'%';else out.width=num(px(w,q+'.width'),q+'.width',1,5000)+'px';}
  if(v.offsetX!==undefined)out.chartOffsetX=num(v.offsetX,q+'.offsetX',-500,500);if(v.offsetY!==undefined)out.chartOffsetY=num(v.offsetY,q+'.offsetY',-500,500);if(v.parentHeightOffset!==undefined)out.parentHeightOffset=num(v.parentHeightOffset,q+'.parentHeightOffset',-500,500);
  if(v.redrawOnParentResize!==undefined)out.redrawOnParentResize=bool(v.redrawOnParentResize,q+'.redrawOnParentResize');if(v.redrawOnWindowResize!==undefined)out.redrawOnWindowResize=bool(v.redrawOnWindowResize,q+'.redrawOnWindowResize');
  if(v.background!==undefined)out.background=str(v.background,q+'.background');
  if(v.zoom!==undefined){const z=object(v.zoom,q+'.zoom',['enabled','type','allowMouseWheelZoom','autoScaleYaxis','zoomedArea']);out.zoom={enabled:z.enabled===undefined?true:bool(z.enabled,q+'.zoom.enabled'),pan:true,slider:false,axisType:z.type===undefined?'x':choice(z.type,q+'.zoom.type',['x','y','xy']),autoScaleY:z.autoScaleYaxis===undefined?undefined:bool(z.autoScaleYaxis,q+'.zoom.autoScaleYaxis'),wheel:z.allowMouseWheelZoom===undefined?undefined:bool(z.allowMouseWheelZoom,q+'.zoom.allowMouseWheelZoom')};if(z.zoomedArea!==undefined)out.zoom.area=rangeStyle(object(z.zoomedArea,q+'.zoom.zoomedArea',['fill','stroke']),q+'.zoom.zoomedArea',false);if(out.zoom.autoScaleY&&out.zoom.axisType!=='x')fail(q+'.zoom.autoScaleYaxis (requires x zoom)');}
  if(v.selection!==undefined){
   const path=q+'.selection',s=object(v.selection,path,['enabled','type','fill','stroke','xaxis','yaxis']),axis=s.type===undefined?'x':choice(s.type,path+'.type',['x','y','xy']);
   out.selection={enabled:s.enabled===undefined?false:bool(s.enabled,path+'.enabled'),axisType:axis,style:rangeStyle(s,path,true)};
   if(s.xaxis!==undefined)out.selection.x=numericRange(s.xaxis,path+'.xaxis');
   if(s.yaxis!==undefined)out.selection.y=numericRange(s.yaxis,path+'.yaxis');
   if(axis==='x'&&out.selection.y||axis==='y'&&out.selection.x||axis==='xy'&&!!out.selection.x!==!!out.selection.y)fail(path+' (initial bounds must match selection type)');
  }
  if(v.brush!==undefined){const path=q+'.brush',v2=object(v.brush,path,['enabled','target','targets','autoScaleYaxis']),enabled=v2.enabled===undefined?false:bool(v2.enabled,path+'.enabled');const targets=v2.targets!==undefined?array(v2.targets,path+'.targets',str):v2.target!==undefined?[str(v2.target,path+'.target')]:[];if(targets.some(id=>!id.trim()||id.length>128||id===out.chartId)||new Set(targets).size!==targets.length||targets.length>32||enabled&&!targets.length)fail(path+'.targets');out.linkedBrush={enabled,targets,autoScaleY:v2.autoScaleYaxis===undefined?undefined:bool(v2.autoScaleYaxis,path+'.autoScaleYaxis')};if(enabled){if(out.selection&&(!out.selection.enabled||out.selection.axisType!=='x'))fail(path+' (requires x selection)');out.selection??={enabled:true,axisType:'x'};out.selection.initialMode=true;}}
  if(v.toolbar!==undefined){
   const path=q+'.toolbar',t=object(v.toolbar,path,['show','tools','export','autoSelected','offsetX','offsetY']),show=t.show===undefined?true:bool(t.show,path+'.show');
   if(t.offsetX!==undefined||t.offsetY!==undefined)out.toolbarOffset=[num(t.offsetX??0,path+'.offsetX',-500,500),num(t.offsetY??0,path+'.offsetY',-500,500)];
   const tools=t.tools===undefined?{}:object(t.tools,path+'.tools',['zoom','zoomin','zoomout','pan','reset','download','selection','customIcons']);
   const graphic=(raw:unknown,key:string):ToolbarGraphic=>{try{return parseToolbarGraphic(str(raw,key));}catch{fail(key);}};
   const toolEnabled=(key:ZoomAction|'download'):boolean|undefined=>{const value=tools[key],q=path+'.tools.'+key;if(value===undefined)return undefined;if(typeof value==='string'){(out.toolbarGraphics??={})[key]=graphic(value,q);return true;}return bool(value,q);};
   if(tools.customIcons!==undefined){if(!Array.isArray(tools.customIcons)||tools.customIcons.length>32)fail(path+'.tools.customIcons');const icons=tools.customIcons.map((raw,i):CustomToolbarIcon=>{const p=path+'.tools.customIcons['+i+']',v=object(raw,p,['icon','title','index','class','click']),r:CustomToolbarIcon={graphic:graphic(v.icon,p+'.icon')};if(v.title!==undefined)r.title=str(v.title,p+'.title');if(v.index!==undefined)r.index=num(v.index,p+'.index',0,1000,true);if(v.class!==undefined){r.classes=str(v.class,p+'.class').split(/\s+/).filter(Boolean);if(r.classes.some(x=>!/^[-_a-zA-Z0-9]+$/.test(x)))fail(p+'.class');}if(v.click!==undefined)r.click=eventCallback(v.click,p+'.click');return r;});if(show)out.customToolbarIcons=icons;}
   if(t.autoSelected!==undefined){const mode=choice(t.autoSelected,path+'.autoSelected',['zoom','pan','selection']);if(mode==='selection'){if(!out.selection?.enabled)fail(path+'.autoSelected (requires selection)');out.selection.initialMode=true;if(out.zoom)out.zoom.initialMode=mode;}else{if(!out.zoom?.enabled)fail(path+'.autoSelected (requires zoom)');out.zoom.initialMode=mode;}}
   if(tools.selection!==undefined){const enabled=toolEnabled('selection')===true;if(enabled&&!out.selection?.enabled)fail(path+'.tools.selection (requires selection)');if(out.selection)out.selection.toolbar=show&&enabled;}
   const download=toolEnabled('download');
   out.download=show&&download===true;
   if(show&&!out.zoom?.enabled&&!out.download&&!out.selection?.toolbar&&!out.customToolbarIcons?.length)fail(path+'.show (requires chart.zoom.enabled or download)');
   if(out.zoom){out.zoom.slider=show&&out.zoom.enabled;if(t.tools!==undefined&&show){out.zoom.tools={};for(const k of ['zoom','zoomin','zoomout','pan','reset'] as const)if(tools[k]!==undefined){const enabled=toolEnabled(k)===true;if(enabled&&!out.zoom.enabled)fail(path+'.tools.'+k);out.zoom.tools[k]=enabled;}}}
   else for(const k of ['zoom','zoomin','zoomout','pan','reset'] as const)if(tools[k]!==undefined&&toolEnabled(k))fail(path+'.tools.'+k+' (requires zoom)');
   if(t.export!==undefined){const e=object(t.export,path+'.export',['width','scale','csv','svg','png']);out.exportOptions={};
    if(e.width!==undefined)out.exportOptions.width=num(e.width,path+'.export.width',32,4096,true);
    if(e.scale!==undefined)out.exportOptions.scale=num(e.scale,path+'.export.scale',0.25,4);
    if(e.csv!==undefined){const c=object(e.csv,path+'.export.csv',['filename','columnDelimiter','headerCategory','headerValue','categoryFormatter','valueFormatter']),r:NonNullable<NonNullable<ChartPresentation['exportOptions']>['csv']>={};
     if(c.filename!==undefined)r.filename=str(c.filename,path+'.export.csv.filename');
     if(c.columnDelimiter!==undefined){r.delimiter=str(c.columnDelimiter,path+'.export.csv.columnDelimiter');if(r.delimiter.length!==1||/["\r\n]/.test(r.delimiter))fail(path+'.export.csv.columnDelimiter');}
     if(c.headerCategory!==undefined)r.categoryHeader=str(c.headerCategory,path+'.export.csv.headerCategory');
     if(c.headerValue!==undefined)r.valueHeader=str(c.headerValue,path+'.export.csv.headerValue');
     if(c.categoryFormatter!==undefined)r.categoryFormatter=formatter(c.categoryFormatter,path+'.export.csv.categoryFormatter');
     if(c.valueFormatter!==undefined)r.valueFormatter=formatter(c.valueFormatter,path+'.export.csv.valueFormatter');
     out.exportOptions.csv=r;
    }
    for(const k of ['svg','png'] as const)if(e[k]!==undefined){const f=object(e[k],path+'.export.'+k,['filename']);out.exportOptions[k]={filename:f.filename===undefined?undefined:str(f.filename,path+'.export.'+k+'.filename')};}
   }
  }
  if(v.animations!==undefined){const x=object(v.animations,q+'.animations',['enabled','speed','dynamicAnimation','animateGradually']);if(x.animateGradually!==undefined){const g=object(x.animateGradually,q+'.animations.animateGradually',['enabled','delay']);if(g.enabled!==undefined)out.animationGradualEnabled=bool(g.enabled,q+'.animations.animateGradually.enabled');if(g.delay!==undefined)out.animationDelay=num(g.delay,q+'.animations.animateGradually.delay',0,10000);}if(x.enabled!==undefined)out.animations=bool(x.enabled,q+'.animations.enabled');if(x.speed!==undefined)out.animationDuration=num(x.speed,q+'.animations.speed',0,60000);if(x.dynamicAnimation!==undefined){const d=object(x.dynamicAnimation,q+'.animations.dynamicAnimation',['enabled','speed']);if(d.enabled!==undefined)out.updateAnimationEnabled=bool(d.enabled,q+'.animations.dynamicAnimation.enabled');if(d.speed!==undefined)out.updateAnimationDuration=num(d.speed,q+'.animations.dynamicAnimation.speed',0,60000);}}
 }
 if(o.legend!==undefined){const q=p+'.legend',v=object(o.legend,q,['show','position','horizontalAlign','fontSize','labels','fontFamily','fontWeight','inverseOrder','onItemClick','itemMargin','showForSingleSeries','showForNullSeries','showForZeroSeries','formatter','markers','width','height','floating','offsetX','offsetY','customLegendItems','onItemHover','tooltipHoverFormatter','clusterGroupedSeries','clusterGroupedSeriesOrientation']);out.legend={};
  if(v.clusterGroupedSeries!==undefined)out.legend.cluster=bool(v.clusterGroupedSeries,q+'.clusterGroupedSeries');if(v.clusterGroupedSeriesOrientation!==undefined)out.legend.clusterOrientation=choice(v.clusterGroupedSeriesOrientation,q+'.clusterGroupedSeriesOrientation',['horizontal','vertical']);
  if(v.tooltipHoverFormatter!==undefined)out.legend.hoverFormatter=tooltipFormatter(v.tooltipHoverFormatter,q+'.tooltipHoverFormatter',true);
  if(v.floating!==undefined)out.legend.floating=bool(v.floating,q+'.floating');
  if(v.offsetX!==undefined)out.legend.offsetX=num(v.offsetX,q+'.offsetX',-1000,1000);
  if(v.offsetY!==undefined)out.legend.offsetY=num(v.offsetY,q+'.offsetY',-1000,1000);
  if(v.customLegendItems!==undefined)out.legend.customItems=array(v.customLegendItems,q+'.customLegendItems',str);
  if(v.onItemHover!==undefined){const h=object(v.onItemHover,q+'.onItemHover',['highlightDataSeries']);if(h.highlightDataSeries!==undefined)out.legend.highlight=bool(h.highlightDataSeries,q+'.onItemHover.highlightDataSeries');}
  if(v.showForSingleSeries!==undefined)out.legend.single=bool(v.showForSingleSeries,q+'.showForSingleSeries');
  if(v.showForNullSeries!==undefined)out.legend.nullSeries=bool(v.showForNullSeries,q+'.showForNullSeries');
  if(v.showForZeroSeries!==undefined)out.legend.zeroSeries=bool(v.showForZeroSeries,q+'.showForZeroSeries');
  if(v.formatter!==undefined)out.legend.formatter=tooltipFormatter(v.formatter,q+'.formatter',true);
  if(v.width!==undefined)out.legend.width=num(v.width,q+'.width',1,5000);
  if(v.height!==undefined)out.legend.height=num(v.height,q+'.height',1,5000);
  if(v.markers!==undefined){const t=object(v.markers,q+'.markers',['size','shape','strokeWidth','fillColors','offsetX','offsetY','customHTML','onClick']);if(t.offsetX!==undefined)out.legend.markerOffsetX=num(t.offsetX,q+'.markers.offsetX',-100,100);if(t.offsetY!==undefined)out.legend.markerOffsetY=num(t.offsetY,q+'.markers.offsetY',-100,100);if(t.customHTML!==undefined){const source=t.customHTML;if(typeof source!=='string')fail(q+'.markers.customHTML');if(source.startsWith('EVAL:'))out.legend.markerHTML=eventCallback(source,q+'.markers.customHTML');else{if(!legendGraphic(source))fail(q+'.markers.customHTML');out.legend.markerHTML=()=>source;}}if(t.onClick!==undefined)out.legend.markerClick=eventCallback(t.onClick,q+'.markers.onClick');if(t.fillColors!==undefined)out.legend.markerColors=array(t.fillColors,q+'.markers.fillColors',str);if(t.size!==undefined)out.legend.markerSize=num(t.size,q+'.markers.size',0,100);if(t.shape!==undefined)out.legend.markerShape=markerShape(t.shape,q+'.markers.shape');if(t.strokeWidth!==undefined)out.legend.markerBorderWidth=num(t.strokeWidth,q+'.markers.strokeWidth',0,100);}
  if(v.fontFamily!==undefined)out.legend.fontFamily=str(v.fontFamily,q+'.fontFamily');
  if(v.fontWeight!==undefined)out.legend.fontWeight=fontWeight(v.fontWeight,q+'.fontWeight');
  if(v.inverseOrder!==undefined)out.legend.inverseOrder=bool(v.inverseOrder,q+'.inverseOrder');
  if(v.onItemClick!==undefined){const t=object(v.onItemClick,q+'.onItemClick',['toggleDataSeries']);if(t.toggleDataSeries!==undefined)out.legend.toggle=bool(t.toggleDataSeries,q+'.onItemClick.toggleDataSeries');}
  if(v.itemMargin!==undefined){const m=object(v.itemMargin,q+'.itemMargin',['horizontal','vertical']);if(m.horizontal!==undefined)out.legend.gap=num(m.horizontal,q+'.itemMargin.horizontal',0,100);if(m.vertical!==undefined)out.legend.verticalGap=num(m.vertical,q+'.itemMargin.vertical',0,100);}
  if(v.show!==undefined)out.legend.show=bool(v.show,q+'.show');
  if(v.position!==undefined)out.legend.position=choice(v.position,q+'.position',['top','bottom','left','right']);
  if(v.horizontalAlign!==undefined)out.legend.align=choice(v.horizontalAlign,q+'.horizontalAlign',['left','center','right']);
  if(v.fontSize!==undefined)out.legend.fontSize=px(v.fontSize,q+'.fontSize');
  if(v.labels!==undefined){const l=object(v.labels,q+'.labels',['colors','useSeriesColors']);if(l.colors!==undefined){if(Array.isArray(l.colors))out.legend.labelColors=array(l.colors,q+'.labels.colors',str);else out.legend.color=str(l.colors,q+'.labels.colors');}if(l.useSeriesColors!==undefined)out.legend.useSeriesColors=bool(l.useSeriesColors,q+'.labels.useSeriesColors');}
 }
 if(o.tooltip!==undefined){const q=p+'.tooltip',v=object(o.tooltip,q,['enabled','shared','x','y','enabledOnSeries','inverseOrder','hideEmptySeries','style','theme','fixed','intersect','followCursor','marker','onDatasetHover','fillSeriesColor','custom','cssClass','items','z']);out.tooltip={};
  if(v.z!==undefined){const z=object(v.z,q+'.z',['title','formatter']);if(z.title!==undefined)out.tooltip.zTitle=str(z.title,q+'.z.title');if(z.formatter!==undefined)out.tooltip.zFormatter=tooltipFormatter(z.formatter,q+'.z.formatter');}
  if(v.custom!==undefined)out.tooltip.custom=perSeries(v.custom,q+'.custom',eventCallback);
  if(v.cssClass!==undefined){const cls=tooltipClasses(str(v.cssClass,q+'.cssClass'));if(!cls)fail(q+'.cssClass');out.tooltip.cssClass=cls;}
  if(v.items!==undefined){const item=object(v.items,q+'.items',['display']);if(item.display!==undefined)out.tooltip.itemsDisplay=choice(item.display,q+'.items.display',['flex','block','inline','inline-block','inline-flex','grid','none']);}
  if(v.fillSeriesColor!==undefined)out.tooltip.fillSeriesColor=bool(v.fillSeriesColor,q+'.fillSeriesColor');
  if(v.followCursor!==undefined)out.tooltip.followCursor=bool(v.followCursor,q+'.followCursor');
  if(v.marker!==undefined){const t=object(v.marker,q+'.marker',['show','fillColors']);out.tooltip.marker={};if(t.show!==undefined)out.tooltip.marker.show=bool(t.show,q+'.marker.show');if(t.fillColors!==undefined)out.tooltip.marker.colors=array(t.fillColors,q+'.marker.fillColors',str);}
  if(v.onDatasetHover!==undefined){const h=object(v.onDatasetHover,q+'.onDatasetHover',['highlightDataSeries']);if(h.highlightDataSeries!==undefined)out.tooltip.highlight=bool(h.highlightDataSeries,q+'.onDatasetHover.highlightDataSeries');}
  if(v.intersect!==undefined)out.tooltip.intersect=bool(v.intersect,q+'.intersect');
  if(v.fixed!==undefined){const t=object(v.fixed,q+'.fixed',['enabled','position','offsetX','offsetY']);out.tooltip.fixed={};if(t.enabled!==undefined)out.tooltip.fixed.enabled=bool(t.enabled,q+'.fixed.enabled');if(t.position!==undefined)out.tooltip.fixed.position=choice(t.position,q+'.fixed.position',['topRight','topLeft','bottomRight','bottomLeft']);if(t.offsetX!==undefined)out.tooltip.fixed.offsetX=num(t.offsetX,q+'.fixed.offsetX',-1000,1000);if(t.offsetY!==undefined)out.tooltip.fixed.offsetY=num(t.offsetY,q+'.fixed.offsetY',-1000,1000);}
  if(v.enabledOnSeries!==undefined){if(!Array.isArray(v.enabledOnSeries))fail(q+'.enabledOnSeries');out.tooltip.enabledOnSeries=v.enabledOnSeries.map((x,i)=>num(x,q+'.enabledOnSeries['+i+']',0,10000,true));}
  if(v.inverseOrder!==undefined)out.tooltip.inverseOrder=bool(v.inverseOrder,q+'.inverseOrder');
  if(v.hideEmptySeries!==undefined)out.tooltip.hideEmpty=bool(v.hideEmptySeries,q+'.hideEmptySeries');
  if(v.theme!==undefined)out.tooltip.theme=choice(v.theme,q+'.theme',['light','dark']);
  if(v.style!==undefined){const t=object(v.style,q+'.style',['fontSize','fontFamily']);if(t.fontSize!==undefined)out.tooltip.fontSize=px(t.fontSize,q+'.style.fontSize');if(t.fontFamily!==undefined)out.tooltip.fontFamily=str(t.fontFamily,q+'.style.fontFamily');}
  if(v.enabled!==undefined)out.tooltip.show=bool(v.enabled,q+'.enabled');
  if(v.shared!==undefined)out.tooltip.shared=bool(v.shared,q+'.shared');
  if(v.x!==undefined){const t=object(v.x,q+'.x',['show','format','formatter']);if(t.show!==undefined)out.tooltip.showX=bool(t.show,q+'.x.show');if(t.format!==undefined){const f=str(t.format,q+'.x.format');if(!validDatePattern(f))fail(q+'.x.format');out.tooltip.dateFormat=f;}if(t.formatter!==undefined)out.tooltip.xFormatter=tooltipFormatter(t.formatter,q+'.x.formatter');}
  if(v.y!==undefined){
   const parseY=(raw:unknown,path:string):TooltipValueStyle=>{
    const t=object(raw,path,['formatter','title']),result:TooltipValueStyle={};
    if(t.formatter!==undefined)result.formatter=tooltipFormatter(t.formatter,path+'.formatter');
    if(t.title!==undefined){const tt=object(t.title,path+'.title',['formatter']);if(tt.formatter!==undefined)result.title=tooltipFormatter(tt.formatter,path+'.title.formatter');}
    return result;
   };
   out.tooltip.valueStyles=perSeries(v.y,q+'.y',parseY);
   if(!Array.isArray(v.y))out.tooltip.yFormatter=(out.tooltip.valueStyles as TooltipValueStyle).formatter;
  }
 }
 if(o.grid!==undefined){const q=p+'.grid',v=object(o.grid,q,['show','borderColor','strokeDashArray','xaxis','yaxis','padding','row','column','position']);out.grid={};
  if(v.position!==undefined)out.grid.front=choice(v.position,q+'.position',['front','back'])==='front';
  if(v.row!==undefined)out.grid.rows=gridBands(v.row,q+'.row');if(v.column!==undefined)out.grid.columns=gridBands(v.column,q+'.column');
  if(v.padding!==undefined){const d=object(v.padding,q+'.padding',['top','right','bottom','left']);out.grid.padding={};for(const k of ['top','right','bottom','left'] as const)if(d[k]!==undefined)out.grid.padding[k]=num(d[k],q+'.padding.'+k,-500,500);}
  if(v.show!==undefined)out.grid.show=bool(v.show,q+'.show');
  if(v.borderColor!==undefined)out.grid.color=str(v.borderColor,q+'.borderColor');
  if(v.strokeDashArray!==undefined)out.grid.dash=num(v.strokeDashArray,q+'.strokeDashArray');
  for(const [key,dest] of [['xaxis','vertical'],['yaxis','horizontal']] as const){if(v[key]!==undefined){const x=object(v[key],q+'.'+key,['lines']);if(x.lines!==undefined){const path=q+'.'+key+'.lines',l=object(x.lines,path,['show','offsetX','offsetY']);if(l.show!==undefined)out.grid[dest]=bool(l.show,path+'.show');if(l.offsetX!==undefined||l.offsetY!==undefined)out.grid[dest==='vertical'?'verticalOffset':'horizontalOffset']=[num(l.offsetX??0,path+'.offsetX',-500,500),num(l.offsetY??0,path+'.offsetY',-500,500)];}}}
 }
 if(o.xaxis!==undefined){const q=p+'.xaxis',v=object(o.xaxis,q,['type','labels','axisBorder','axisTicks','title','position','min','max','tickAmount','range','stepSize','crosshairs','floating','tooltip','categories','overwriteCategories','decimalsInFloat','group','tickPlacement','offsetX','offsetY','sorted','convertedCatToNumeric']);out.x={offset:labelOffset(v,q)};
  for(const key of ['sorted','convertedCatToNumeric'] as const)if(v[key]!==undefined&&bool(v[key],q+'.'+key))fail(q+'.'+key);
  if(v.tickPlacement!==undefined)out.x.tickPlacement=choice(v.tickPlacement,q+'.tickPlacement',['on','between']);if(v.group!==undefined){const path=q+'.group',g=object(v.group,path,['groups','style']),groups=array(g.groups,path+'.groups',(raw,p)=>{const s=object(raw,p,['title','cols']);return {title:str(s.title,p+'.title'),cols:num(s.cols,p+'.cols',1,5000,true)};});if(groups.length>128)fail(path+'.groups length');out.x.categoryGroups={groups,style:g.style===undefined?undefined:style(g.style,path+'.style')};}
  if(v.categories!==undefined)out.x.categories=array(v.categories,q+'.categories',(x,p)=>typeof x==='number'?String(num(x,p,-Infinity)):str(x,p));if(v.overwriteCategories!==undefined)out.x.overwriteCategories=array(v.overwriteCategories,q+'.overwriteCategories',(x,p)=>typeof x==='number'?String(num(x,p,-Infinity)):str(x,p));if(v.decimalsInFloat!==undefined)out.x.decimals=num(v.decimalsInFloat,q+'.decimalsInFloat',0,20,true);
  if(v.floating!==undefined)out.x.floating=bool(v.floating,q+'.floating');if(v.tooltip!==undefined)out.x.pointerLabel=pointerLabel(v.tooltip,q+'.tooltip',true);
  if(v.range!==undefined)out.x.range=num(v.range,q+'.range',1);if(v.stepSize!==undefined)out.x.interval=num(v.stepSize,q+'.stepSize',1);if(v.crosshairs!==undefined)out.x.crosshair=crosshair(v.crosshairs,q+'.crosshairs',true);
  if(v.position!==undefined)out.x.position=choice(v.position,q+'.position',['top','bottom']);
  if(v.min!==undefined)out.x.min=num(v.min,q+'.min',-Infinity);
  if(v.max!==undefined)out.x.max=num(v.max,q+'.max',-Infinity);
  if(out.x.min!==undefined&&out.x.max!==undefined&&out.x.min>=out.x.max)fail(q+'.min/max');
  if(v.tickAmount!==undefined){if(v.tickAmount==='dataPoints')out.x.allTicks=true;else out.x.ticks=num(v.tickAmount,q+'.tickAmount',1,100,true);}
  if(v.title!==undefined){const t=object(v.title,q+'.title',['text','style','offsetX','offsetY']);out.x.titleOffset=labelOffset(t,q+'.title');if(t.text!==undefined)out.x.title=str(t.text,q+'.title.text');if(t.style!==undefined)out.x.titleStyle=plainTextStyle(t.style,q+'.title.style');}
  if(v.type!==undefined)out.x.axisType=choice(v.type,q+'.type',['datetime','category','numeric']);
  if(v.labels!==undefined){const l=object(v.labels,q+'.labels',['show','rotate','style','formatter','format','datetimeUTC','hideOverlappingLabels','offsetX','offsetY','datetimeFormatter','trim','rotateAlways','minHeight','maxHeight','showDuplicates']);
   if(l.showDuplicates!==undefined)out.x.labelDuplicates=bool(l.showDuplicates,q+'.labels.showDuplicates');
   if(l.trim!==undefined)out.x.trim=bool(l.trim,q+'.labels.trim');if(l.rotateAlways!==undefined)out.x.rotateAlways=bool(l.rotateAlways,q+'.labels.rotateAlways');if(l.minHeight!==undefined)out.x.labelMinHeight=num(l.minHeight,q+'.labels.minHeight',0,1000);if(l.maxHeight!==undefined)out.x.labelMaxHeight=num(l.maxHeight,q+'.labels.maxHeight',0,1000);if(out.x.labelMinHeight!==undefined&&out.x.labelMaxHeight!==undefined&&out.x.labelMinHeight>out.x.labelMaxHeight)fail(q+'.labels.minHeight/maxHeight');
   if(l.datetimeFormatter!==undefined){const keys:DateScale[]=['year','month','day','hour','minute','second'],f=object(l.datetimeFormatter,q+'.labels.datetimeFormatter',keys);out.x.dateFormats={};for(const k of keys)if(f[k]!==undefined){const s=str(f[k],q+'.labels.datetimeFormatter.'+k);if(!validDatePattern(s))fail(q+'.labels.datetimeFormatter.'+k);out.x.dateFormats[k]=s;}}
   out.x.labelOffset=labelOffset(l,q+'.labels');if(l.hideOverlappingLabels!==undefined)out.x.hideOverlap=bool(l.hideOverlappingLabels,q+'.labels.hideOverlappingLabels');if(l.format!==undefined){const f=str(l.format,q+'.labels.format');if(!validDatePattern(f))fail(q+'.labels.format');out.x.dateFormat=f;}if(l.datetimeUTC!==undefined)out.x.datetimeUTC=bool(l.datetimeUTC,q+'.labels.datetimeUTC');if(l.formatter!==undefined)out.x.formatter=formatter(l.formatter,q+'.labels.formatter',true);if(l.show!==undefined)out.x.showLabels=bool(l.show,q+'.labels.show');if(l.rotate!==undefined)out.x.rotate=num(l.rotate,q+'.labels.rotate',-90,90);if(l.style!==undefined){const s=style(l.style,q+'.labels.style');out.x.labelColor=s.color;out.x.labelColors=s.colors;out.x.labelSize=s.size;out.x.labelFamily=s.family;out.x.labelWeight=s.weight;out.x.labelCssClass=s.cssClass;}}
  if(v.axisBorder!==undefined)out.x.border=axisDecoration(v.axisBorder,q+'.axisBorder','height',false);
  if(v.axisTicks!==undefined)out.x.ticksStyle=axisDecoration(v.axisTicks,q+'.axisTicks','height',true);
  out.x.showBorder=out.x.border?.show;out.x.showTicks=out.x.ticksStyle?.show;
 }
 if(o.plotOptions!==undefined){
  const q=p+'.plotOptions',v=object(o.plotOptions,q,['line','area','bar','pie','radialBar','polarArea','heatmap','radar','treemap','candlestick','boxPlot','bubble']);
  if(v.candlestick!==undefined){const path=q+'.candlestick',c=object(v.candlestick,path,['type','colors','wick']);out.candlestick={};if(c.type!==undefined)out.candlestick.mode=choice(c.type,path+'.type',['candlestick','ohlc']);if(c.colors!==undefined){const x=object(c.colors,path+'.colors',['upward','downward']);if(x.upward!==undefined)out.candlestick.upward=perSeries(x.upward,path+'.colors.upward',str);if(x.downward!==undefined)out.candlestick.downward=perSeries(x.downward,path+'.colors.downward',str);}if(c.wick!==undefined){const w=object(c.wick,path+'.wick',['useFillColor']);if(w.useFillColor!==undefined)out.candlestick.wickFill=bool(w.useFillColor,path+'.wick.useFillColor');}}
  if(v.boxPlot!==undefined){const path=q+'.boxPlot',c=object(v.boxPlot,path,['colors']);out.boxPlot={};if(c.colors!==undefined){const x=object(c.colors,path+'.colors',['upper','lower']);if(x.upper!==undefined)out.boxPlot.upper=perSeries(x.upper,path+'.colors.upper',str);if(x.lower!==undefined)out.boxPlot.lower=perSeries(x.lower,path+'.colors.lower',str);}}
  if(v.bubble!==undefined){const path=q+'.bubble',c=object(v.bubble,path,['zScaling','minBubbleRadius','maxBubbleRadius']);out.bubble={};if(c.zScaling!==undefined)out.bubble.scale=bool(c.zScaling,path+'.zScaling');if(c.minBubbleRadius!==undefined)out.bubble.minRadius=num(c.minBubbleRadius,path+'.minBubbleRadius',0,200);if(c.maxBubbleRadius!==undefined)out.bubble.maxRadius=num(c.maxBubbleRadius,path+'.maxBubbleRadius',0,200);if(out.bubble.minRadius!==undefined&&out.bubble.maxRadius!==undefined&&out.bubble.minRadius>out.bubble.maxRadius)fail(path+'.minBubbleRadius/maxBubbleRadius');}
  if(v.radar!==undefined){const q2=q+'.radar',r=object(v.radar,q2,['size','offsetX','offsetY','polygons']);out.radar={};const dest=out.radar;if(r.size!==undefined)dest.size=num(r.size,q2+'.size',1,2000);if(r.offsetX!==undefined)dest.offsetX=num(r.offsetX,q2+'.offsetX',-500,500);if(r.offsetY!==undefined)dest.offsetY=num(r.offsetY,q2+'.offsetY',-500,500);if(r.polygons!==undefined){const path=q2+'.polygons',v=object(r.polygons,path,['strokeColors','strokeWidth','connectorColors','fill']),colors=(x:unknown,p:string)=>Array.isArray(x)?array(x,p,str):[str(x,p)];if(v.strokeColors!==undefined)dest.strokeColors=colors(v.strokeColors,path+'.strokeColors');if(v.connectorColors!==undefined)dest.connectorColors=colors(v.connectorColors,path+'.connectorColors');if(v.strokeWidth!==undefined){const width=(x:unknown,p:string)=>typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)?num(Number(x),p,0,50):typeof x==='string'?num(px(x,p),p,0,50):num(x,p,0,50);dest.strokeWidths=Array.isArray(v.strokeWidth)?array(v.strokeWidth,path+'.strokeWidth',width):[width(v.strokeWidth,path+'.strokeWidth')];}if(v.fill!==undefined){const f=object(v.fill,path+'.fill',['colors']);if(f.colors!==undefined)dest.fillColors=array(f.colors,path+'.fill.colors',str);}}}
  if(v.treemap!==undefined){const path=q+'.treemap',h=object(v.treemap,path,['borderRadius','dataLabels','enableShades','shadeIntensity','reverseNegativeShade','distributed','useFillColorAsStroke','colorScale','seriesTitle']);out.treemap={};const dest=out.treemap;
   if(h.seriesTitle!==undefined){const q=path+'.seriesTitle',s=object(h.seriesTitle,q,['show','offsetX','offsetY','borderColor','borderWidth','borderRadius','style']);const st=object(s.style??{},q+'.style',['background','color','fontSize','fontFamily','fontWeight','padding','cssClass']),v=st.padding===undefined?undefined:object(st.padding,q+'.style.padding',['top','right','bottom','left']);dest.seriesTitle={cssClass:st.cssClass===undefined?undefined:cssClass(st.cssClass,q+'.style.cssClass'),show:s.show===undefined?undefined:bool(s.show,q+'.show'),offsetX:s.offsetX===undefined?undefined:num(s.offsetX,q+'.offsetX',-100,100),offsetY:s.offsetY===undefined?undefined:num(s.offsetY,q+'.offsetY',-100,100),borderColor:s.borderColor===undefined?undefined:str(s.borderColor,q+'.borderColor'),borderWidth:s.borderWidth===undefined?undefined:num(s.borderWidth,q+'.borderWidth',0,50),borderRadius:s.borderRadius===undefined?undefined:num(s.borderRadius,q+'.borderRadius',0,100),background:st.background===undefined?undefined:str(st.background,q+'.style.background'),color:st.color===undefined?undefined:str(st.color,q+'.style.color'),size:st.fontSize===undefined?undefined:px(st.fontSize,q+'.style.fontSize'),family:st.fontFamily===undefined?undefined:str(st.fontFamily,q+'.style.fontFamily'),weight:st.fontWeight===undefined?undefined:fontWeight(st.fontWeight,q+'.style.fontWeight'),padding:v?['top','right','bottom','left'].map(k=>num(v[k]??0,q+'.style.padding.'+k,0,100)):undefined};}
   if(h.borderRadius!==undefined)dest.radius=num(h.borderRadius,path+'.borderRadius',0,100);if(h.dataLabels!==undefined){const l=object(h.dataLabels,path+'.dataLabels',['format']);if(l.format!==undefined)dest.format=choice(l.format,path+'.dataLabels.format',['scale','truncate']);}if(h.enableShades!==undefined)dest.shades=bool(h.enableShades,path+'.enableShades');if(h.shadeIntensity!==undefined)dest.intensity=num(h.shadeIntensity,path+'.shadeIntensity',0,1);if(h.reverseNegativeShade!==undefined)dest.reverseNegative=bool(h.reverseNegativeShade,path+'.reverseNegativeShade');if(h.distributed!==undefined)dest.distributed=bool(h.distributed,path+'.distributed');if(h.useFillColorAsStroke!==undefined)dest.fillStroke=bool(h.useFillColorAsStroke,path+'.useFillColorAsStroke');
   if(h.colorScale!==undefined){const q=path+'.colorScale',s=object(h.colorScale,q,['ranges','inverse','min','max']);if(s.inverse!==undefined)dest.inverse=bool(s.inverse,q+'.inverse');if(s.min!==undefined)dest.min=num(s.min,q+'.min',-Infinity);if(s.max!==undefined)dest.max=num(s.max,q+'.max',-Infinity);if(dest.min!==undefined&&dest.max!==undefined&&dest.min>=dest.max)fail(q+'.min/max');if(s.ranges!==undefined){const ranges=array(s.ranges,q+'.ranges',(v,p)=>{const r=object(v,p,['from','to','color','foreColor','name']),from=num(r.from,p+'.from',-Infinity),to=num(r.to,p+'.to',-Infinity);if(from>to)fail(p+'.from/to');return {from,to,color:str(r.color,p+'.color'),foreground:r.foreColor===undefined?undefined:str(r.foreColor,p+'.foreColor'),name:r.name===undefined?undefined:str(r.name,p+'.name')};});if(ranges.length>128)fail(q+'.ranges length');dest.ranges=ranges;}}
  }
  if(v.heatmap!==undefined){const path=q+'.heatmap',h=object(v.heatmap,path,['radius','enableShades','shadeIntensity','reverseNegativeShade','distributed','useFillColorAsStroke','colorScale']);out.heatmap={};const dest=out.heatmap;
   if(h.radius!==undefined)dest.radius=num(h.radius,path+'.radius',0,100);if(h.enableShades!==undefined)dest.shades=bool(h.enableShades,path+'.enableShades');if(h.shadeIntensity!==undefined)dest.intensity=num(h.shadeIntensity,path+'.shadeIntensity',0,1);if(h.reverseNegativeShade!==undefined)dest.reverseNegative=bool(h.reverseNegativeShade,path+'.reverseNegativeShade');if(h.distributed!==undefined)dest.distributed=bool(h.distributed,path+'.distributed');if(h.useFillColorAsStroke!==undefined)dest.fillStroke=bool(h.useFillColorAsStroke,path+'.useFillColorAsStroke');
   if(h.colorScale!==undefined){const q=path+'.colorScale',s=object(h.colorScale,q,['ranges','inverse','min','max']);if(s.inverse!==undefined)dest.inverse=bool(s.inverse,q+'.inverse');if(s.min!==undefined)dest.min=num(s.min,q+'.min',-Infinity);if(s.max!==undefined)dest.max=num(s.max,q+'.max',-Infinity);if(dest.min!==undefined&&dest.max!==undefined&&dest.min>=dest.max)fail(q+'.min/max');if(s.ranges!==undefined){const ranges=array(s.ranges,q+'.ranges',(v,p)=>{const r=object(v,p,['from','to','color','foreColor','name']),from=num(r.from,p+'.from',-Infinity),to=num(r.to,p+'.to',-Infinity);if(from>to)fail(p+'.from/to');return {from,to,color:str(r.color,p+'.color'),foreground:r.foreColor===undefined?undefined:str(r.foreColor,p+'.foreColor'),name:r.name===undefined?undefined:str(r.name,p+'.name')};});if(ranges.length>128)fail(q+'.ranges length');dest.ranges=ranges;}}
  }
  if(v.polarArea!==undefined){const path=q+'.polarArea',v2=object(v.polarArea,path,['rings','spokes']);out.polarArea={};if(v2.rings!==undefined){const r=object(v2.rings,path+'.rings',['strokeWidth','strokeColor']);if(r.strokeWidth!==undefined)out.polarArea.ringWidth=num(r.strokeWidth,path+'.rings.strokeWidth',0,50);if(r.strokeColor!==undefined)out.polarArea.ringColor=str(r.strokeColor,path+'.rings.strokeColor');}if(v2.spokes!==undefined){const s=object(v2.spokes,path+'.spokes',['strokeWidth','connectorColors']);if(s.strokeWidth!==undefined)out.polarArea.spokeWidth=num(s.strokeWidth,path+'.spokes.strokeWidth',0,50);if(s.connectorColors!==undefined)out.polarArea.spokeColors=Array.isArray(s.connectorColors)?array(s.connectorColors,path+'.spokes.connectorColors',str):[str(s.connectorColors,path+'.spokes.connectorColors')];}}
  if(v.line!==undefined){const path=q+'.line',l=object(v.line,path,['colors','isSlopeChart']);if(l.isSlopeChart!==undefined)out.slope=bool(l.isSlopeChart,path+'.isSlopeChart');if(l.colors!==undefined){const c=object(l.colors,path+'.colors',['threshold','colorAboveThreshold','colorBelowThreshold']);out.lineThreshold={value:c.threshold===undefined?0:num(c.threshold,path+'.colors.threshold',-Infinity),above:c.colorAboveThreshold===undefined?undefined:str(c.colorAboveThreshold,path+'.colors.colorAboveThreshold'),below:c.colorBelowThreshold===undefined?undefined:str(c.colorBelowThreshold,path+'.colors.colorBelowThreshold')};}}
  if(v.area!==undefined){const path=q+'.area',l=object(v.area,path,['fillTo']);if(l.fillTo!==undefined)out.areaFillTo=choice(l.fillTo,path+'.fillTo',['origin','end']);}
  const percent=(x:unknown,path:string,allowZero=false):number=>{const s=str(x,path);if(!/^\d+(?:\.\d+)?%$/.test(s))fail(path);return num(parseFloat(s),path,allowZero?0:0.000001,100)/100;};
  const angles=(b:Obj,path:string)=>{const start=b.startAngle===undefined?undefined:num(b.startAngle,path+'.startAngle',-360,360),end=b.endAngle===undefined?undefined:num(b.endAngle,path+'.endAngle',-360,720);
   if((end??360)-(start??0)<=0||(end??360)-(start??0)>360)fail(path+'.startAngle/endAngle');return {startAngle:start,endAngle:end};};
  const offset=(b:Obj,path:string)=>({offsetX:b.offsetX===undefined?undefined:num(b.offsetX,path+'.offsetX',-500,500),offsetY:b.offsetY===undefined?undefined:num(b.offsetY,path+'.offsetY',-500,500)});
  if(v.bar!==undefined){
   const path=q+'.bar',b=object(v.bar,path,['horizontal','columnWidth','barHeight','distributed','borderRadius','borderRadiusApplication','borderRadiusWhenStacked','colors','dataLabels','rangeBarOverlap','rangeBarGroupRows','isDumbbell','dumbbellColors','isFunnel','isFunnel3d','hideZeroBarsWhenGrouped']);out.bar={};if(b.hideZeroBarsWhenGrouped!==undefined)out.bar.hideZeroBarsWhenGrouped=bool(b.hideZeroBarsWhenGrouped,path+'.hideZeroBarsWhenGrouped');
   if(b.isFunnel!==undefined)out.bar.funnel=bool(b.isFunnel,path+'.isFunnel');if(b.isFunnel3d!==undefined)out.bar.funnel3d=bool(b.isFunnel3d,path+'.isFunnel3d');
   if(b.rangeBarOverlap!==undefined)out.bar.rangeOverlap=bool(b.rangeBarOverlap,path+'.rangeBarOverlap');if(b.rangeBarGroupRows!==undefined)out.bar.rangeGroupRows=bool(b.rangeBarGroupRows,path+'.rangeBarGroupRows');if(b.isDumbbell!==undefined)out.bar.dumbbell=bool(b.isDumbbell,path+'.isDumbbell');if(b.dumbbellColors!==undefined)out.bar.dumbbellColors=array(b.dumbbellColors,path+'.dumbbellColors',(raw,p)=>{const colors=array(raw,p,str);if(colors.length!==2)fail(p+' requires two endpoint colors');return colors;});
   if(b.borderRadiusWhenStacked!==undefined)out.bar.radiusWhenStacked=choice(b.borderRadiusWhenStacked,path+'.borderRadiusWhenStacked',['all','last']);
   if(b.horizontal!==undefined)out.bar.horizontal=bool(b.horizontal,path+'.horizontal');
   if(b.distributed!==undefined)out.bar.distributed=bool(b.distributed,path+'.distributed');
   if(b.barHeight!==undefined){const h=typeof b.barHeight==='number'?num(b.barHeight,path+'.barHeight',0.000001,100)+'%':str(b.barHeight,path+'.barHeight');percent(h,path+'.barHeight');out.bar.height=h;if(!out.bar.horizontal)fail(path+'.barHeight (requires horizontal bars)');}
   if(b.columnWidth!==undefined){const w=typeof b.columnWidth==='number'?num(b.columnWidth,path+'.columnWidth',0.000001,100)+'%':str(b.columnWidth,path+'.columnWidth');percent(w,path+'.columnWidth');out.bar.width=w;}
   if(b.borderRadius!==undefined)out.bar.radius=num(b.borderRadius,path+'.borderRadius',0,500);
   if(b.borderRadiusApplication!==undefined)out.bar.radiusApplication=choice(b.borderRadiusApplication,path+'.borderRadiusApplication',['around','end']);
   if(b.colors!==undefined){
    const c=object(b.colors,path+'.colors',['ranges','backgroundBarColors','backgroundBarOpacity','backgroundBarRadius']);
    if(c.ranges!==undefined){if(!Array.isArray(c.ranges))fail(path+'.colors.ranges');out.bar.ranges=c.ranges.map((x,i)=>{const p=path+'.colors.ranges['+i+']',r=object(x,p,['from','to','color']);const from=num(r.from,p+'.from',-Infinity),to=num(r.to,p+'.to',-Infinity);if(from>to)fail(p+'.from/to');return {from,to,color:str(r.color,p+'.color')};});}
    if(c.backgroundBarColors!==undefined){const colors=array(c.backgroundBarColors,path+'.colors.backgroundBarColors',str);if(colors.length!==1)fail(path+'.colors.backgroundBarColors (single color supported)');out.bar.background=colors[0];}
    if(c.backgroundBarOpacity!==undefined)out.bar.backgroundOpacity=num(c.backgroundBarOpacity,path+'.colors.backgroundBarOpacity',0,1);
    if(c.backgroundBarRadius!==undefined)out.bar.backgroundRadius=num(c.backgroundBarRadius,path+'.colors.backgroundBarRadius',0,500);
    if((out.bar.backgroundOpacity!==undefined||out.bar.backgroundRadius!==undefined)&&!out.bar.background)fail(path+'.colors.backgroundBarColors (required for background styling)');
   }
   if(b.dataLabels!==undefined){const p=path+'.dataLabels',d=object(b.dataLabels,p,['position','orientation','maxItems','hideOverflowingLabels','total']);if(d.position!==undefined)out.bar.labelPosition=choice(d.position,p+'.position',['top','center','bottom']);if(d.orientation!==undefined)out.bar.labelOrientation=choice(d.orientation,p+'.orientation',['horizontal','vertical']);if(d.maxItems!==undefined)out.bar.labelMaxItems=num(d.maxItems,p+'.maxItems',0,100000,true);if(d.hideOverflowingLabels!==undefined)out.bar.hideOverflowLabels=bool(d.hideOverflowingLabels,p+'.hideOverflowingLabels');if(d.total!==undefined){const t=object(d.total,p+'.total',['enabled','formatter','offsetX','offsetY','style']);out.bar.total={enabled:t.enabled===undefined?false:bool(t.enabled,p+'.total.enabled'),...(t.style===undefined?{}:plainTextStyle(t.style,p+'.total.style')),formatter:t.formatter===undefined?undefined:tooltipFormatter(t.formatter,p+'.total.formatter',true),offsetX:t.offsetX===undefined?undefined:num(t.offsetX,p+'.total.offsetX',-500,500),offsetY:t.offsetY===undefined?undefined:num(t.offsetY,p+'.total.offsetY',-500,500)};}}
  }
  if(v.pie!==undefined){
   const path=q+'.pie',b=object(v.pie,path,['startAngle','endAngle','customScale','offsetX','offsetY','expandOnClick','dataLabels','donut']);out.pie={...angles(b,path),...offset(b,path)};
   if(b.customScale!==undefined)out.pie.scale=num(b.customScale,path+'.customScale',0.01,2);
   if(b.expandOnClick!==undefined)out.pie.expand=bool(b.expandOnClick,path+'.expandOnClick');
   if(b.dataLabels!==undefined){const d=object(b.dataLabels,path+'.dataLabels',['minAngleToShowLabel','offset']);if(d.offset!==undefined)out.pie.labelOffset=num(d.offset,path+'.dataLabels.offset',-1000,1000);if(d.minAngleToShowLabel!==undefined)out.pie.minLabelAngle=num(d.minAngleToShowLabel,path+'.dataLabels.minAngleToShowLabel',0,360);}
   if(b.donut!==undefined){const d=object(b.donut,path+'.donut',['size','background','labels']);if(d.background!==undefined)out.pie.holeBackground=str(d.background,path+'.donut.background');if(d.labels!==undefined)out.pie.labels=centerLabels(d.labels,path+'.donut.labels',false);if(d.size!==undefined){out.pie.hole=percent(d.size,path+'.donut.size',true);if(out.pie.hole>=1)fail(path+'.donut.size');}}
  }
  if(v.radialBar!==undefined){
   const path=q+'.radialBar',b=object(v.radialBar,path,['inverseOrder','startAngle','endAngle','offsetX','offsetY','hollow','track','dataLabels','barLabels']);out.radial={...angles(b,path),...offset(b,path)};
   if(b.inverseOrder!==undefined)out.radial.inverseOrder=bool(b.inverseOrder,path+'.inverseOrder');
   if(b.hollow!==undefined){const h=object(b.hollow,path+'.hollow',['size','background','margin','position','dropShadow','image','imageWidth','imageHeight','imageOffsetX','imageOffsetY','imageClipped']);if(h.image!==undefined){const pathImage=str(h.image,path+'.hollow.image');if(!validAnnotationImage(pathImage))fail(path+'.hollow.image');out.radial.holeImage={path:pathImage,width:num(h.imageWidth??150,path+'.hollow.imageWidth',1,2048),height:num(h.imageHeight??150,path+'.hollow.imageHeight',1,2048),offsetX:num(h.imageOffsetX??0,path+'.hollow.imageOffsetX',-1000,1000),offsetY:num(h.imageOffsetY??0,path+'.hollow.imageOffsetY',-1000,1000),clipped:h.imageClipped===undefined?true:bool(h.imageClipped,path+'.hollow.imageClipped')};}else if(['imageWidth','imageHeight','imageOffsetX','imageOffsetY','imageClipped'].some(k=>h[k]!==undefined))fail(path+'.hollow.image (required for image styling)');if(h.position!==undefined)out.radial.holePosition=choice(h.position,path+'.hollow.position',['front','back']);if(h.dropShadow!==undefined)out.radial.holeShadow={opacity:0.5,blur:3,offsetX:0,offsetY:0,...shadowStyle(h.dropShadow,path+'.hollow.dropShadow')};if(h.background!==undefined)out.radial.holeBackground=str(h.background,path+'.hollow.background');if(h.margin!==undefined)out.radial.holeMargin=num(h.margin,path+'.hollow.margin',0,500);if(h.size!==undefined){out.radial.hole=percent(h.size,path+'.hollow.size',true);if(out.radial.hole>=1)fail(path+'.hollow.size');}}
   if(b.track!==undefined){const t=object(b.track,path+'.track',['show','background','opacity','strokeWidth','margin','startAngle','endAngle','dropShadow']);out.radial.track={};
    if(t.startAngle!==undefined)out.radial.track.startAngle=num(t.startAngle,path+'.track.startAngle',-360,360);if(t.endAngle!==undefined)out.radial.track.endAngle=num(t.endAngle,path+'.track.endAngle',-360,720);
    const span=(out.radial.track.endAngle??out.radial.endAngle??360)-(out.radial.track.startAngle??out.radial.startAngle??0);if(span<=0||span>360)fail(path+'.track.startAngle/endAngle');
    if(t.dropShadow!==undefined)out.radial.track.shadow={opacity:0.5,blur:3,offsetX:0,offsetY:0,...shadowStyle(t.dropShadow,path+'.track.dropShadow')};
    if(t.show!==undefined)out.radial.track.show=bool(t.show,path+'.track.show');
    if(t.background!==undefined)out.radial.track.background=perSeries(t.background,path+'.track.background',str);
    if(t.opacity!==undefined)out.radial.track.opacity=num(t.opacity,path+'.track.opacity',0,1);
    if(t.strokeWidth!==undefined)out.radial.track.strokeRatio=percent(t.strokeWidth,path+'.track.strokeWidth',true);
    if(t.margin!==undefined)out.radial.track.margin=num(t.margin,path+'.track.margin',0,100);
   }
   if(b.dataLabels!==undefined){
    out.radial.labels=centerLabels(b.dataLabels,path+'.dataLabels',true);
   }
   if(b.barLabels!==undefined){const q=path+'.barLabels',t=object(b.barLabels,q,['enabled','offsetX','offsetY','useSeriesColors','fontFamily','fontWeight','fontSize','formatter','onClick']);out.radial.barLabels={enabled:t.enabled===undefined?false:bool(t.enabled,q+'.enabled'),...offset(t,q),useSeriesColors:t.useSeriesColors===undefined?undefined:bool(t.useSeriesColors,q+'.useSeriesColors'),family:t.fontFamily===undefined?undefined:str(t.fontFamily,q+'.fontFamily'),weight:t.fontWeight===undefined?undefined:fontWeight(t.fontWeight,q+'.fontWeight'),size:t.fontSize===undefined?undefined:px(t.fontSize,q+'.fontSize'),formatter:t.formatter===undefined?undefined:tooltipFormatter(t.formatter,q+'.formatter',true),onClick:t.onClick===undefined?undefined:eventCallback(t.onClick,q+'.onClick')};}
  }
 }
 if(o.markers!==undefined){
  const q=p+'.markers',v=object(o.markers,q,['size','hover','shape','colors','strokeColors','strokeWidth','fillOpacity','offsetX','offsetY','strokeOpacity','strokeDashArray','discrete','showNullDataPoints','onClick','onDblClick']);out.markers={};
  if(v.onClick!==undefined)out.markers.onClick=eventCallback(v.onClick,q+'.onClick');if(v.onDblClick!==undefined)out.markers.onDblClick=eventCallback(v.onDblClick,q+'.onDblClick');
  if(v.showNullDataPoints!==undefined)out.markers.showNullDataPoints=bool(v.showNullDataPoints,q+'.showNullDataPoints');
  if(v.strokeOpacity!==undefined)out.markers.borderOpacity=perSeries(v.strokeOpacity,q+'.strokeOpacity',(x,p)=>num(x,p,0,1));
  if(v.strokeDashArray!==undefined)out.markers.borderDash=perSeries(v.strokeDashArray,q+'.strokeDashArray',(x,p)=>num(x,p,0,100));
  if(v.discrete!==undefined){if(!Array.isArray(v.discrete))fail(q+'.discrete');out.markers.discrete=v.discrete.map((raw,i)=>{const p=q+'.discrete['+i+']',x=object(raw,p,['seriesIndex','dataPointIndex','size','shape','fillColor','strokeColor']),d:DiscreteMarker={seriesIndex:num(x.seriesIndex,p+'.seriesIndex',0,10000,true),pointIndex:num(x.dataPointIndex,p+'.dataPointIndex',0,10000000,true)};if(x.size!==undefined)d.size=num(x.size,p+'.size',0,100);if(x.shape!==undefined)d.shape=markerShape(x.shape,p+'.shape');if(x.fillColor!==undefined)d.color=str(x.fillColor,p+'.fillColor');if(x.strokeColor!==undefined)d.border=str(x.strokeColor,p+'.strokeColor');return d;});}
  if(v.size!==undefined)out.markerSize=perSeries(v.size,q+'.size',(x,p)=>num(x,p,0,100));
  if(v.shape!==undefined)out.markers.shape=perSeries(v.shape,q+'.shape',markerShape);
  if(v.colors!==undefined)out.markers.colors=perSeries(v.colors,q+'.colors',str);
  if(v.strokeColors!==undefined)out.markers.borderColors=perSeries(v.strokeColors,q+'.strokeColors',str);
  if(v.strokeWidth!==undefined)out.markers.borderWidth=perSeries(v.strokeWidth,q+'.strokeWidth',(x,p)=>num(x,p,0,100));
  if(v.fillOpacity!==undefined)out.markers.opacity=perSeries(v.fillOpacity,q+'.fillOpacity',(x,p)=>num(x,p,0,1));
  if(v.offsetX!==undefined)out.markers.offsetX=num(v.offsetX,q+'.offsetX',-500,500);
  if(v.offsetY!==undefined)out.markers.offsetY=num(v.offsetY,q+'.offsetY',-500,500);
  if(v.hover!==undefined){const h=object(v.hover,q+'.hover',['size','sizeOffset']);if(h.size!==undefined)out.markerHoverSize=num(h.size,q+'.hover.size',0,100);if(h.sizeOffset!==undefined)out.markers.hoverOffset=num(h.sizeOffset,q+'.hover.sizeOffset',-100,100);}
 }
 if(o.stroke!==undefined){const q=p+'.stroke',v=object(o.stroke,q,['show','curve','width','dashArray','colors','lineCap','fill']);out.stroke={};
  if(v.fill!==undefined){try{const translated=translateApex({fill:v.fill}).presentation;out.stroke.fill=translated.fill;out.stroke.gradient=translated.gradient;}catch(e){throw Error(q+'.fill: '+String(e));}}
  if(v.show!==undefined)out.stroke.show=bool(v.show,q+'.show');
  if(v.curve!==undefined)out.stroke.curve=perSeries(v.curve,q+'.curve',(x,p)=>x==='linestep'?'stepline':choice(x,p,['smooth','straight','stepline','monotoneCubic'] as const));
  if(v.width!==undefined)out.stroke.width=perSeries(v.width,q+'.width',(x,p)=>num(x,p,0,100));
  if(v.dashArray!==undefined)out.stroke.dash=perSeries(v.dashArray,q+'.dashArray',(x,p)=>num(x,p,0,1000));
  if(v.colors!==undefined)out.stroke.colors=array(v.colors,q+'.colors',str);
  if(v.lineCap!==undefined)out.stroke.cap=choice(v.lineCap,q+'.lineCap',['butt','square','round']);
 }
 if(o.fill!==undefined){const q=p+'.fill',f=object(o.fill,q,['type','gradient','colors','opacity','pattern','image']);out.fill={};
  const kind:PerSeries<FillKind>=f.type===undefined?(f.image!==undefined?'image':f.gradient===undefined?'solid':'gradient'):perSeries(f.type,q+'.type',(v,p)=>choice(v,p,['solid','gradient','pattern','image'] as const));out.fill.kind=kind;if(f.type===undefined)out.fill.implicitKind=true;const kinds=Array.isArray(kind)?kind:[kind];
  if(f.colors!==undefined)out.fill.colors=array(f.colors,q+'.colors',str);
  if(f.opacity!==undefined)out.fill.opacity=perSeries(f.opacity,q+'.opacity',(x,p)=>num(x,p,0,1));
  if(!kinds.includes('gradient')&&f.gradient!==undefined)fail(q+'.gradient (requires gradient fill)');
  if(!kinds.includes('pattern')&&f.pattern!==undefined)fail(q+'.pattern (requires pattern fill)');
  if(!kinds.includes('image')&&f.image!==undefined)fail(q+'.image (requires image fill)');
  if(kinds.includes('image')){const path=q+'.image',v=object(f.image,path,['src','width','height']);const sources=perSeries(v.src,path+'.src',(raw,p)=>{const src=str(raw,p);if(!validAnnotationImage(src))fail(p+' (local or embedded raster required)');return src;});out.fill.image={sources,width:num(v.width??64,path+'.width',1,512,true),height:num(v.height??64,path+'.height',1,512,true)};}
  if(kinds.includes('pattern')){const t=object(f.pattern??{},q+'.pattern',['style','width','height','strokeWidth']);out.fill.pattern={style:t.style===undefined?'squares':perSeries(t.style,q+'.pattern.style',(v,p)=>choice(v,p,['horizontalLines','verticalLines','slantedLines','squares','circles'] as const)),width:t.width===undefined?6:num(t.width,q+'.pattern.width',1,128),height:t.height===undefined?6:num(t.height,q+'.pattern.height',1,128),strokeWidth:t.strokeWidth===undefined?2:num(t.strokeWidth,q+'.pattern.strokeWidth',0,128)};if(out.fill.pattern.strokeWidth>Math.min(out.fill.pattern.width,out.fill.pattern.height))fail(q+'.pattern.strokeWidth');}
  if(kinds.includes('gradient')){
  const g=object(f.gradient??{},q+'.gradient',['type','shade','shadeIntensity','inverseColors','opacityFrom','opacityTo','stops','fill','gradientToColors','colorStops']);
  // Upstream Graphics accepts out-of-range SVG stops; SVG clamps to [0,1].
  // The legacy fixture's gradient.fill is an unused field in Apex Fill.js, not a shade override.
  if(g.fill!==undefined)choice(g.fill,q+'.gradient.fill',['dark','light']);
  const opacity=(v:unknown,path:string,fallback:number):number|number[]=>v===undefined?fallback:Array.isArray(v)?(v.length?v.map((x,i)=>num(x,path+'['+i+']',0,1)):fail(path)):num(v,path,0,1);
  const stops=g.stops===undefined?[0,100]:Array.isArray(g.stops)&&g.stops.length>=2&&g.stops.length<=4?g.stops.map((x,i)=>Math.min(100,num(x,q+'.gradient.stops['+i+']',0,10000))):fail(q+'.gradient.stops');
  if(stops[0]>=stops[1]||stops.some((v,i)=>i>0&&v<stops[i-1]!))fail(q+'.gradient.stops');
  out.gradient={direction:g.type===undefined?'horizontal':choice(g.type,q+'.gradient.type',['vertical','horizontal','diagonal1','diagonal2']),shade:g.shade===undefined?'light':choice(g.shade,q+'.gradient.shade',['light','dark']),intensity:g.shadeIntensity===undefined?0.5:num(g.shadeIntensity,q+'.gradient.shadeIntensity',0,1),inverse:g.inverseColors===undefined?true:bool(g.inverseColors,q+'.gradient.inverseColors'),from:opacity(g.opacityFrom,q+'.gradient.opacityFrom',1),to:opacity(g.opacityTo,q+'.gradient.opacityTo',1),stops};
  if(g.gradientToColors!==undefined){if(!Array.isArray(g.gradientToColors))fail(q+'.gradientToColors');out.gradient.toColors=g.gradientToColors.map((v,i)=>str(v,q+'.gradientToColors['+i+']'));}
  if(g.colorStops!==undefined){
   const path=q+'.gradient.colorStops';
   const stop=(v:unknown,p:string):GradientStop=>{const s=object(v,p,['offset','color','opacity']);return {offset:num(s.offset,p+'.offset',0,100),color:str(s.color,p+'.color'),opacity:num(s.opacity,p+'.opacity',0,1)};};
   const stops=(v:unknown,p:string):GradientStop[]=>{const a=array(v,p,stop);if(a.length<2||a.some((x,i)=>i>0&&x.offset<a[i-1].offset))fail(p);return a;};
   if(!Array.isArray(g.colorStops))fail(path);
   if(g.colorStops.length)out.gradient.colorStops=Array.isArray(g.colorStops[0])?array(g.colorStops,path,stops):stops(g.colorStops,path);
  }
  }
 }
 if(o.responsive!==undefined){
  if(!Array.isArray(o.responsive)||o.responsive.length>32)fail(p+'.responsive');
  const variants=o.responsive.map((item,i)=>{
   const q=p+'.responsive['+i+']',v=object(item,q,['breakpoint','options']);
   const breakpoint=num(v.breakpoint,q+'.breakpoint',1,100000);
   const options=object(v.options,q+'.options',['chart','legend','markers','tooltip','grid','dataLabels','xaxis','yaxis','title','subtitle','noData','stroke','fill','colors','theme','plotOptions','annotations','states','forecastDataPoints','parsing']);
   if(options.chart!==undefined)object(options.chart,q+'.options.chart',['type','height','width','offsetX','offsetY','parentHeightOffset','redrawOnParentResize','redrawOnWindowResize','locales','defaultLocale','animations','background','foreColor','fontFamily','dropShadow','sparkline',...(['candlestick','boxPlot','rangeArea','rangeBar','bubble'].includes(out.engineType??'')?['zoom','selection','toolbar']:[])]);
   if(options.yaxis!==undefined){for(const [i,raw] of (Array.isArray(options.yaxis)?options.yaxis:[options.yaxis]).entries())object(raw,q+'.options.yaxis['+i+']',['show','opposite','title','labels','axisBorder','axisTicks','crosshairs','showAlways','showForNullSeries','floating','tooltip','tickAmount','decimalsInFloat','min','max','stepSize','forceNiceScale','reversed','seriesName','logarithmic','logBase']);}
   if(options.plotOptions!==undefined){const po=object(options.plotOptions,q+'.options.plotOptions',['line','area','bar','pie','radialBar','polarArea','heatmap','radar','treemap','candlestick','boxPlot','bubble']);if(po.bar!==undefined){const v=object(po.bar,q+'.options.plotOptions.bar',['columnWidth','barHeight','distributed','borderRadius','borderRadiusApplication','borderRadiusWhenStacked','colors','dataLabels']);}}
   return {breakpoint,options,path:q};
  }).sort((a,b)=>a.breakpoint-b.breakpoint).reverse();
  let cumulative:unknown={...o};delete (cumulative as Obj).responsive;
  out.responsive=variants.map(v=>{try{cumulative=mergeResponsiveRaw(cumulative,v.options);const resolved=translateApex(cumulative);return {breakpoint:v.breakpoint,options:resolved.presentation,axes:resolved.axes,complete:true};}catch(e){throw Error(v.path+'.options: '+String(e));}});
 }
 if(o.dataLabels!==undefined){
  const q=p+'.dataLabels',v=object(o.dataLabels,q,['enabled','formatter','style','enabledOnSeries','textAnchor','offsetX','offsetY','background','dropShadow','distributed']);out.dataLabels={};
  if(v.dropShadow!==undefined)out.dataLabels.shadow=shadowStyle(v.dropShadow,q+'.dropShadow');
  if(v.distributed!==undefined)out.dataLabels.distributed=bool(v.distributed,q+'.distributed');
  if(v.enabledOnSeries!==undefined){if(!Array.isArray(v.enabledOnSeries))fail(q+'.enabledOnSeries');out.dataLabels.series=v.enabledOnSeries.map((x,i)=>num(x,q+'.enabledOnSeries['+i+']',0,10000,true));}
  if(v.textAnchor!==undefined){const a=choice(v.textAnchor,q+'.textAnchor',['start','middle','end']);out.dataLabels.anchor=a==='start'?'left':a==='end'?'right':'center';}
  if(v.offsetX!==undefined)out.dataLabels.offsetX=num(v.offsetX,q+'.offsetX',-1000,1000);
  if(v.offsetY!==undefined)out.dataLabels.offsetY=num(v.offsetY,q+'.offsetY',-1000,1000);
  if(v.background!==undefined){const b=object(v.background,q+'.background',['enabled','foreColor','backgroundColor','borderRadius','padding','borderWidth','borderColor','opacity','dropShadow']);out.dataLabels.background={};const d=out.dataLabels.background;
   if(b.opacity!==undefined)d.opacity=num(b.opacity,q+'.background.opacity',0,1);if(b.dropShadow!==undefined)d.shadow=shadowStyle(b.dropShadow,q+'.background.dropShadow');
   if(b.enabled!==undefined)d.enabled=bool(b.enabled,q+'.background.enabled');if(b.foreColor!==undefined)d.color=str(b.foreColor,q+'.background.foreColor');if(b.backgroundColor!==undefined)d.fill=str(b.backgroundColor,q+'.background.backgroundColor');if(b.borderRadius!==undefined)d.radius=num(b.borderRadius,q+'.background.borderRadius',0,100);if(b.padding!==undefined)d.padding=num(b.padding,q+'.background.padding',0,100);if(b.borderWidth!==undefined)d.borderWidth=num(b.borderWidth,q+'.background.borderWidth',0,100);if(b.borderColor!==undefined)d.borderColor=str(b.borderColor,q+'.background.borderColor');
  }
  if(v.enabled!==undefined)out.dataLabels.enabled=bool(v.enabled,q+'.enabled');
  if(v.formatter!==undefined)out.dataLabels.formatter=tooltipFormatter(v.formatter,q+'.formatter',true);
  if(v.style!==undefined){const raw=object(v.style,q+'.style',['colors','fontSize','fontFamily','fontWeight']),{colors,...rest}=raw;const s=style(rest,q+'.style');out.dataLabels.size=s.size;out.dataLabels.family=s.family;out.dataLabels.weight=s.weight;if(colors!==undefined){if(Array.isArray(colors))out.dataLabels.colors=array(colors,q+'.style.colors',str);else out.dataLabels.color=str(colors,q+'.style.colors');}}
 }
 if(o.annotations!==undefined){
  const q=p+'.annotations',v=object(o.annotations,q,['xaxis','yaxis','points','texts','images','shapes']);if(v.shapes!==undefined&&(!Array.isArray(v.shapes)||v.shapes.length!==0))fail(q+'.shapes (no public shape schema)');const annotations:Annotation[]=[];out.annotations=annotations;
  if(v.images!==undefined){if(!Array.isArray(v.images)||v.images.length>100)fail(q+'.images');out.freeImages=v.images.map((raw,i):FreeImageAnnotation=>{const p=q+'.images['+i+']',v=object(raw,p,['path','x','y','width','height']);return {...annotationImage(v,p),x:num(v.x??0,p+'.x',-10000,10000),y:num(v.y??0,p+'.y',-10000,10000)};});}
  if(v.texts!==undefined){if(!Array.isArray(v.texts))fail(q+'.texts');out.freeText=v.texts.map((raw,i)=>{const p=q+'.texts['+i+']',t=object(raw,p,['x','y','text','textAnchor','foreColor','fontSize','fontFamily','fontWeight','backgroundColor','borderColor','borderRadius','borderWidth','paddingLeft','paddingRight','paddingTop','paddingBottom']),r:FreeTextAnnotation={x:num(t.x??0,p+'.x',-10000,10000),y:num(t.y??0,p+'.y',-10000,10000),text:str(t.text,p+'.text')};if(t.textAnchor!==undefined){const a=choice(t.textAnchor,p+'.textAnchor',['start','middle','end']);r.anchor=a==='start'?'left':a==='end'?'right':'center';}if(t.foreColor!==undefined)r.color=str(t.foreColor,p+'.foreColor');if(t.fontSize!==undefined)r.size=px(t.fontSize,p+'.fontSize');if(t.fontFamily!==undefined)r.family=str(t.fontFamily,p+'.fontFamily');if(t.fontWeight!==undefined)r.weight=fontWeight(t.fontWeight,p+'.fontWeight');if(t.backgroundColor!==undefined)r.background=str(t.backgroundColor,p+'.backgroundColor');if(t.borderColor!==undefined)r.borderColor=str(t.borderColor,p+'.borderColor');if(t.borderRadius!==undefined)r.borderRadius=num(t.borderRadius,p+'.borderRadius',0,100);if(t.borderWidth!==undefined)r.borderWidth=num(t.borderWidth,p+'.borderWidth',0,100);r.padding=['Top','Right','Bottom','Left'].map(k=>num(t['padding'+k]??(k==='Top'||k==='Bottom'?2:4),p+'.padding'+k,0,100));return r;});}
  for(const [key,axis] of [['xaxis','x'],['yaxis','y'],['points','point']] as const){
   if(v[key]===undefined)continue;const list=v[key];if(!Array.isArray(list))fail(q+'.'+key);
   for(const [i,item] of list.entries()){
    const path=q+'.'+key+'['+i+']';
    const a=object(item,path,axis==='point'?['id','x','y','seriesIndex','yAxisIndex','label','marker','image','customSVG','mouseEnter','mouseLeave','click']:axis==='x'?['id','x','x2','borderColor','fillColor','opacity','strokeDashArray','borderWidth','offsetX','offsetY','label']:['id','y','y2','yAxisIndex','borderColor','fillColor','opacity','strokeDashArray','borderWidth','offsetX','offsetY','width','label']);
    const value=num(a[axis==='y'?'y':'x'],path+(axis==='y'?'.y':'.x'),-Infinity);
    const outA:Annotation={axis,value};
    if(a.id!==undefined)outA.id=typeof a.id==='number'?num(a.id,path+'.id',-Infinity):str(a.id,path+'.id');
    if(a.offsetX!==undefined)outA.offsetX=num(a.offsetX,path+'.offsetX',-1000,1000);if(a.offsetY!==undefined)outA.offsetY=num(a.offsetY,path+'.offsetY',-1000,1000);
    if(a.width!==undefined){const w=a.width;if(typeof w==='string'&&/^\d+(?:\.\d+)?%$/.test(w))outA.width=num(parseFloat(w),path+'.width',0,1000)+'%';else if(typeof w==='string'&&/^\d+(?:\.\d+)?(?:px)?$/.test(w))outA.width=num(parseFloat(w),path+'.width',0,5000);else outA.width=num(w,path+'.width',0,5000);}
    if(axis==='point'){outA.events=annotationEvents(a,path);if(a.image!==undefined)outA.image=annotationImage(object(a.image,path+'.image',['path','width','height','offsetX','offsetY']),path+'.image');if(a.customSVG!==undefined){const p=path+'.customSVG',s=object(a.customSVG,p,['SVG','offsetX','offsetY','cssClass']),raw=str(s.SVG,p+'.SVG');let graphic:ToolbarGraphic;try{graphic=parseToolbarGraphic(/^\s*<svg(?:\s|>)/.test(raw)?raw:'<svg width="24" height="24" viewBox="0 0 24 24">'+raw+'</svg>');}catch{fail(p+'.SVG');}if(!('svg' in graphic))fail(p+'.SVG');const dimension=(v:string,k:string)=>{if(!/^\d+(?:\.\d+)?(?:px)?$/.test(v))fail(p+'.SVG '+k);return num(parseFloat(v),p+'.SVG '+k,1,128);};outA.customSVG={cssClass:s.cssClass===undefined?undefined:cssClass(s.cssClass,p+'.cssClass'),graphic:graphic.svg,width:dimension(graphic.svg.attrs.width??'24','width'),height:dimension(graphic.svg.attrs.height??'24','height'),offsetX:num(s.offsetX??0,p+'.offsetX',-500,500),offsetY:num(s.offsetY??0,p+'.offsetY',-500,500)};}}
    const endKey=axis==='x'?'x2':'y2';
    if(axis!=='point'&&a[endKey]!==undefined){outA.end=num(a[endKey],path+'.'+endKey,-Infinity);if(outA.end<value)fail(path+'.'+endKey);}
    if(axis==='point'){outA.y=num(a.y,path+'.y',-Infinity);if(a.seriesIndex!==undefined)outA.seriesIndex=num(a.seriesIndex,path+'.seriesIndex',0,10000,true);if(a.marker!==undefined){const p=path+'.marker',marker=object(a.marker,p,['fillColor','size','strokeColor','strokeWidth','shape','offsetX','offsetY','cssClass']);if(marker.cssClass!==undefined)outA.markerCssClass=cssClass(marker.cssClass,p+'.cssClass');if(marker.fillColor!==undefined)outA.color=str(marker.fillColor,p+'.fillColor');if(marker.size!==undefined)outA.markerSize=num(marker.size,p+'.size',0,100);if(marker.strokeColor!==undefined)outA.markerBorder=str(marker.strokeColor,p+'.strokeColor');if(marker.strokeWidth!==undefined)outA.markerBorderWidth=num(marker.strokeWidth,p+'.strokeWidth',0,100);if(marker.shape!==undefined)outA.markerShape=markerShape(marker.shape,p+'.shape');if(marker.offsetX!==undefined||marker.offsetY!==undefined)outA.markerOffset=[num(marker.offsetX??0,p+'.offsetX',-500,500),num(marker.offsetY??0,p+'.offsetY',-500,500)];}}
    if(a.yAxisIndex!==undefined)outA.axisIndex=num(a.yAxisIndex,path+'.yAxisIndex',0,10000,true);
    if(a.borderColor!==undefined)outA.color=str(a.borderColor,path+'.borderColor');
    if(a.fillColor!==undefined){if(outA.end===undefined)fail(path+'.fillColor (requires a range)');outA.fillColor=str(a.fillColor,path+'.fillColor');}
    if(a.opacity!==undefined){if(outA.end===undefined)fail(path+'.opacity (requires a range)');outA.opacity=num(a.opacity,path+'.opacity',0,1);}
    if(a.strokeDashArray!==undefined)outA.dash=num(a.strokeDashArray,path+'.strokeDashArray');
    if(a.borderWidth!==undefined)outA.borderWidth=num(a.borderWidth,path+'.borderWidth',0,100);
    if(a.label!==undefined){
     const p=path+'.label',label=object(a.label,p,['text','borderColor','borderWidth','borderRadius','offsetX','offsetY','style','textAnchor','position','orientation','mouseEnter','mouseLeave','click']),s:AnnotationText={events:annotationEvents(label,p)};
     if(label.textAnchor!==undefined){const anchor=choice(label.textAnchor,p+'.textAnchor',['start','middle','end']);s.anchor=anchor==='start'?'left':anchor==='end'?'right':'center';}if(label.position!==undefined)s.position=choice(label.position,p+'.position',axis==='x'?['top','center','bottom']:axis==='y'?['left','center','right']:['top','bottom','left','right']);if(label.orientation!==undefined)s.vertical=choice(label.orientation,p+'.orientation',['horizontal','vertical'])==='vertical';outA.labelStyle=s;
     if(label.text!==undefined)outA.label=Array.isArray(label.text)?array(label.text,p+'.text',str).join('\n'):str(label.text,p+'.text');
     if(label.borderColor!==undefined)s.borderColor=str(label.borderColor,p+'.borderColor');
     if(label.borderWidth!==undefined)s.borderWidth=num(label.borderWidth,p+'.borderWidth',0,100);
     if(label.borderRadius!==undefined)s.borderRadius=num(label.borderRadius,p+'.borderRadius',0,100);
     if(label.offsetX!==undefined)s.offsetX=num(label.offsetX,p+'.offsetX',-500,500);
     if(label.offsetY!==undefined)s.offsetY=num(label.offsetY,p+'.offsetY',-500,500);
     if(label.style!==undefined){const t=object(label.style,p+'.style',['background','color','fontFamily','fontWeight','fontSize','padding','cssClass']);if(t.cssClass!==undefined)s.cssClass=cssClass(t.cssClass,p+'.style.cssClass');
      if(t.background!==undefined)s.background=str(t.background,p+'.style.background');if(t.color!==undefined)s.color=str(t.color,p+'.style.color');if(t.fontFamily!==undefined)s.family=str(t.fontFamily,p+'.style.fontFamily');if(t.fontWeight!==undefined)s.weight=fontWeight(t.fontWeight,p+'.style.fontWeight');if(t.fontSize!==undefined)s.size=px(t.fontSize,p+'.style.fontSize');
      if(t.padding!==undefined){const pad=object(t.padding,p+'.style.padding',['top','right','bottom','left']);s.padding=['top','right','bottom','left'].map(k=>num(pad[k]??0,p+'.style.padding.'+k,0,100));}
     }
    }
    annotations.push(outA);
   }
  }
 }
 let axes:AxisPresentation[]|undefined;
 if(o.yaxis!==undefined)axes=Array.isArray(o.yaxis)?o.yaxis.map((v,i)=>translateAxis(v,p+'.yaxis['+i+']')):[translateAxis(o.yaxis,p+'.yaxis')];
 return {presentation:out,axes};
}
