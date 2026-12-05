import type {ChartModel,TextStyle,Annotation} from '../core/model.js';
import {color as ecColor} from 'echarts';
// CSS classes refer to styles already installed by the dashboard owner inside
// the card's styling scope. Never parse CSS strings or copy DOM markup.
type Paint={fill?:string;stroke?:string;strokeWidth?:number;opacity?:number};
type Projection=TextStyle&Paint;
const ns='http://www.w3.org/2000/svg';
function safePaint(v:string):string|undefined{return v==='none'?'transparent':ecColor.parse(v)?v:undefined;}
function numeric(v:string,low:number,high:number):number|undefined{const n=parseFloat(v);return Number.isFinite(n)&&n>=low&&n<=high?n:undefined;}
export function projectClassStyles(m:ChartModel,host:HTMLElement):ChartModel{
 const p=m.presentation,x=p?.x,tree=p?.treemap,annotations=p?.annotations,b=m.brush,layout=b?.layout;
 if(!p||!host.isConnected||!(layout?.x?.labelCssClass||layout?.axis?.labelCssClass||layout?.x?.titleStyle?.cssClass||layout?.axis?.titleStyle?.cssClass||x?.labelCssClass||x?.titleStyle?.cssClass||x?.categoryGroups?.style?.cssClass||tree?.seriesTitle?.cssClass||m.axes.some(a=>a.labelCssClass||a.titleStyle?.cssClass)||annotations?.some(a=>a.labelStyle?.cssClass||a.markerCssClass||a.customSVG?.cssClass)))return m;
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');svg.style.cssText='position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;';host.append(svg);
 const cache=new Map<string,Projection>();
 const sample=(cls:string|undefined,base:string,tag:'text'|'circle'|'g'='text'):Projection=>{
  if(!cls)return {};const key=JSON.stringify([cls,base,tag]),old=cache.get(key);if(old)return old;
  const node=document.createElementNS(ns,tag);node.setAttribute('class',base);node.setAttribute('fill','#010203');node.setAttribute('stroke','#040506');node.setAttribute('stroke-width','1');node.setAttribute('font-size','12');node.setAttribute('font-family','sans-serif');node.setAttribute('font-weight','400');node.setAttribute('color','#070809');node.setAttribute('opacity','1');if(tag==='text')node.textContent='0';svg.append(node);
  const keys=['fill','stroke','stroke-width','opacity','color','font-size','font-family','font-weight'] as const;
  const read=()=>{const computed=getComputedStyle(node);return Object.fromEntries(keys.map(k=>[k,computed.getPropertyValue(k).trim()]));};
  const before=read();node.setAttribute('class',base+' '+cls);const after=read();node.remove();
  const changed=(k:typeof keys[number])=>before[k]!==after[k]?after[k]:undefined;
  const fill=changed('fill'),stroke=changed('stroke'),color=changed('color'),width=changed('stroke-width'),opacity=changed('opacity'),size=changed('font-size'),family=changed('font-family'),weight=changed('font-weight');
  const result:Projection={...(fill&&safePaint(fill)?{fill:safePaint(fill),color:safePaint(fill)}:color&&safePaint(color)?{color:safePaint(color)}:{}),...(stroke&&safePaint(stroke)?{stroke:safePaint(stroke)}:{}),...(width!==undefined&&numeric(width,0,100)!==undefined?{strokeWidth:numeric(width,0,100)}:{}),...(opacity!==undefined&&numeric(opacity,0,1)!==undefined?{opacity:numeric(opacity,0,1)}:{}),...(size!==undefined&&numeric(size,1,256)!==undefined?{size:numeric(size,1,256)}:{}),...(family&&family.length<=256?{family}:{}),...(weight&&/^(?:normal|bold|[1-9]00)$/.test(weight)?{weight}:{})};
  cache.set(key,result);return result;
 };
 const text=<T extends TextStyle>(style:T|undefined,base:string):T|undefined=>{if(!style?.cssClass)return style;const v=sample(style.cssClass,base);return {...style,...(v.color!==undefined?{color:v.color}:{}),...(v.size!==undefined?{size:v.size}:{}),...(v.family!==undefined?{family:v.family}:{}),...(v.weight!==undefined?{weight:v.weight}:{})};};
 const labels=<T extends {labelCssClass?:string;labelColor?:string;labelColors?:readonly string[];labelSize?:number;labelFamily?:string;labelWeight?:string|number}>(a:T,base:string):T=>{if(!a.labelCssClass)return a;const v=sample(a.labelCssClass,base);return {...a,...(v.color!==undefined?{labelColor:v.color,labelColors:undefined}:{}),...(v.size!==undefined?{labelSize:v.size}:{}),...(v.family!==undefined?{labelFamily:v.family}:{}),...(v.weight!==undefined?{labelWeight:v.weight}:{})};};
 const annotate=(a:Annotation):Annotation=>{let result={...a,labelStyle:text(a.labelStyle,'apexcharts-'+(a.axis==='point'?'point-annotation':a.axis+'axis-annotation')+'-label')};if(a.markerCssClass){const v=sample(a.markerCssClass,'apexcharts-point-annotation-marker','circle');result={...result,color:v.fill??v.color??a.color,markerBorder:v.stroke??a.markerBorder,markerBorderWidth:v.strokeWidth??a.markerBorderWidth,markerOpacity:v.opacity??a.markerOpacity};}
  if(a.customSVG?.cssClass){const g=a.customSVG,v=sample(g.cssClass,'apexcharts-point-annotation-custom-svg','g'),attrs={...g.graphic.attrs};if(v.fill!==undefined)attrs.fill=v.fill;if(v.stroke!==undefined)attrs.stroke=v.stroke;if(v.strokeWidth!==undefined)attrs['stroke-width']=String(v.strokeWidth);if(v.opacity!==undefined)attrs.opacity=String(v.opacity);result.customSVG={...g,graphic:{...g.graphic,attrs}};}return result;};
 try{
  let nextX:typeof x=x?{...labels(x,'apexcharts-xaxis-label'),titleStyle:text(x.titleStyle,'apexcharts-xaxis-title-text')}:undefined;
  if(nextX?.categoryGroups?.style?.cssClass){const group=nextX.categoryGroups,style=text(group.style,'apexcharts-xaxis-group-label');const v=sample(group.style?.cssClass,'apexcharts-xaxis-group-label');nextX={...nextX,categoryGroups:{...group,style:style&&v.color!==undefined?{...style,colors:undefined}:style}};}
  const brush=b&&layout&&(layout.x?.labelCssClass||layout.axis?.labelCssClass||layout.x?.titleStyle?.cssClass||layout.axis?.titleStyle?.cssClass)?{...b,layout:{...layout,x:layout.x?{...labels(layout.x,'apexcharts-xaxis-label'),titleStyle:text(layout.x.titleStyle,'apexcharts-xaxis-title-text')}:undefined,axis:layout.axis?{...labels(layout.axis,'apexcharts-yaxis-label'),titleStyle:text(layout.axis.titleStyle,'apexcharts-yaxis-title-text')}:undefined}}:b;
  return {...m,brush,axes:m.axes.map(a=>({...labels(a,'apexcharts-yaxis-label'),titleStyle:text(a.titleStyle,'apexcharts-yaxis-title-text')})),presentation:{...p,x:nextX,treemap:tree?{...tree,seriesTitle:text(tree.seriesTitle,'apexcharts-treemap-series-title')}:undefined,annotations:annotations?.map(annotate)}};
 }finally{svg.remove();}
}
