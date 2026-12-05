import type {Annotation,AnnotationEvent,ChartModel} from '../core/model.js';
import type {Options} from './echarts.js';
interface PlotRect {x:number;y:number;width:number;height:number}
interface RenderParams {coordSys:PlotRect}
interface CoordinateApi {coord(values:number[]):number[]}
export function annotationOverlayNeeded(a:Annotation):boolean{return a.axis==='point'?!!a.labelStyle?.events:!!(a.offsetX||a.offsetY||a.width!==undefined||a.labelStyle?.events||a.labelStyle?.position==='center');}
export function annotationAxisIndex(m:ChartModel,a:Annotation):number{
 if(a.axis==='x')return 0;
 if(a.axis==='point'&&a.seriesIndex!==undefined){const s=m.series[a.seriesIndex];if(!s)return -1;return s.axis===undefined?0:m.axes.findIndex(x=>x.id===s.axis);}
 return a.axisIndex??0;
}
function inRange(v:number,min:number,max:number):boolean{return v>=min&&v<=max;}
function clipRect(x:number,y:number,width:number,height:number,r:PlotRect):Options|undefined{
 const x1=Math.max(x,r.x),y1=Math.max(y,r.y),x2=Math.min(x+width,r.x+r.width),y2=Math.min(y+height,r.y+r.height);
 return x2>x1&&y2>y1?{x:x1,y:y1,width:x2-x1,height:y2-y1}:undefined;
}
function annotationShape(a:Annotation,r:PlotRect,first:number,last:number):Options|undefined{
 const left=r.x,right=r.x+r.width,top=r.y,bottom=r.y+r.height,ox=a.offsetX??0,oy=a.offsetY??0;
 const stroke={stroke:a.color??'#888',lineWidth:a.borderWidth??1,lineDash:a.dash?[a.dash,a.dash]:undefined};
 if(a.axis==='x'){
  if(a.end===undefined){const x=first+ox,y1=Math.max(top,top+oy),y2=Math.min(bottom,bottom+oy);return inRange(x,left,right)&&y2>=y1?{type:'line',silent:true,shape:{x1:x,y1,x2:x,y2},style:stroke}:undefined;}
  const shape=clipRect(Math.min(first,last)+ox,top+oy,Math.abs(last-first),r.height,r);return shape?{type:'rect',silent:true,shape,style:{...stroke,fill:a.fillColor??a.color??'#888',opacity:a.opacity??0.2,lineWidth:a.borderWidth??(a.color?1:0)}}:undefined;
 }
 const width=typeof a.width==='string'?r.width*parseFloat(a.width)/100:a.width??r.width,x1=Math.max(left,left+ox),x2=Math.min(right,left+ox+width);
 if(a.end===undefined){const y=first+oy;return inRange(y,top,bottom)&&x2>=x1?{type:'line',silent:true,shape:{x1,y1:y,x2,y2:y},style:stroke}:undefined;}
 const shape=clipRect(left+ox,Math.min(first,last)+oy,width,Math.abs(last-first),r);return shape?{type:'rect',silent:true,shape,style:{...stroke,fill:a.fillColor??a.color??'#888',opacity:a.opacity??0.2,lineWidth:a.borderWidth??(a.color?1:0)}}:undefined;
}
function labelGraphic(m:ChartModel,a:Annotation,index:number,r:PlotRect,first:number,last:number,pointY?:number):Options|undefined{
 if(a.label===undefined)return;const t=a.labelStyle,pos=t?.position;
 let x:number,y:number,align=t?.anchor??'center',verticalAlign='middle';
 if(a.axis==='x'){if(!inRange(first,r.x,r.x+r.width))return;x=first;y=pos==='center'?r.y+r.height/2:pos==='bottom'?r.y+r.height-4:r.y+4;verticalAlign=pos==='center'?'middle':pos==='bottom'?'bottom':'top';}
 else if(a.axis==='y'){const value=a.end===undefined?first:last;if(!inRange(value,r.y,r.y+r.height))return;x=pos==='center'?r.x+r.width/2:pos==='left'?r.x+4:r.x+r.width-4;y=value-3;align=t?.anchor??(pos==='center'?'center':pos==='left'?'left':'right');verticalAlign='bottom';}
 else{if(pointY===undefined||!inRange(first,r.x,r.x+r.width)||!inRange(pointY,r.y,r.y+r.height))return;const gap=(a.markerSize??4)+5;x=first+(pos==='left'?-gap:pos==='right'?gap:0);y=pointY+(pos==='bottom'?gap:pos==='left'||pos==='right'?0:-gap);align=t?.anchor??(pos==='left'?'right':pos==='right'?'left':'center');verticalAlign=pos==='bottom'?'top':pos==='left'||pos==='right'?'middle':'bottom';}
 return {type:'text',name:'opencharts-annotation-label',info:{ocAnnotationIndex:index,ocAnnotationPart:'label'},silent:!t?.events,x:x+(t?.offsetX??0),y:y+(t?.offsetY??0),rotation:t?.vertical?Math.PI/2:0,style:{text:a.label,align,verticalAlign,fill:t?.color??m.presentation?.foreground??m.textColor??'#333',fontSize:t?.size??12,fontFamily:t?.family??m.presentation?.fontFamily,fontWeight:t?.weight,backgroundColor:t?.background,borderColor:t?.borderColor,borderWidth:t?.borderWidth,borderRadius:t?.borderRadius,padding:t?.padding}};
}
export function annotationOverlaySeries(m:ChartModel):Options[]{
 return (m.presentation?.annotations??[]).flatMap((a,index)=>{
  if(!annotationOverlayNeeded(a))return [];const axis=annotationAxisIndex(m,a);if(axis<0||axis>=m.axes.length)return [];
  return [{id:'opencharts-annotation-'+index,name:'opencharts-annotation-'+index,type:'custom',coordinateSystem:'cartesian2d',xAxisIndex:0,yAxisIndex:axis,z:80,silent:!a.labelStyle?.events,animation:false,legendHoverLink:false,tooltip:{show:false},dimensions:['annotation'],encode:{x:-1,y:-1,tooltip:[]},data:[0],renderItem:(params:RenderParams,api:CoordinateApi)=>{
   const r=params.coordSys;if(!r||![r.x,r.y,r.width,r.height].every(Number.isFinite)||r.width<=0||r.height<=0)return null;
   const point=(v:number)=>api.coord(a.axis==='y'?[m.start??m.presentation?.x?.min??0,v]:[v,a.axis==='point'?a.y??0:m.axes[axis]?.log?1:0]);
   const p=point(a.value),q=a.end===undefined?p:point(a.end),first=p[a.axis==='y'?1:0],last=q[a.axis==='y'?1:0];
   if(typeof first!=='number'||typeof last!=='number'||!Number.isFinite(first)||!Number.isFinite(last))return null;
   const shape=a.axis==='point'?undefined:annotationShape(a,r,first,last),label=labelGraphic(m,a,index,r,first,last,p[1]);
   return {type:'group',children:[...(shape?[shape]:[]),...(label?[label]:[])]};
  }}];
 });
}
export function freeImageGraphics(m:ChartModel):Options[]{return (m.presentation?.freeImages??[]).map((a,i)=>({id:'opencharts-image-'+i,type:'image',x:a.x,y:a.y,z:100,silent:true,style:{image:a.path,x:0,y:0,width:a.width,height:a.height}}));}
export function annotationEventName(event:string):AnnotationEvent|undefined{return event==='click'?'click':event==='mouseover'?'mouseEnter':event==='mouseout'?'mouseLeave':undefined;}
export function annotationPayload(a:Annotation,part:string):Record<string,unknown>{return {id:a.id,part,...(a.axis==='y'?{y:a.value,y2:a.end}:{x:a.value,x2:a.axis==='x'?a.end:undefined,y:a.axis==='point'?a.y:undefined}),yAxisIndex:a.axisIndex,seriesIndex:a.seriesIndex,label:a.label===undefined?undefined:{text:a.label},marker:a.axis==='point'?{size:a.markerSize,fillColor:a.color,strokeColor:a.markerBorder,strokeWidth:a.markerBorderWidth,shape:a.markerShape}:undefined,image:a.image?{...a.image}:undefined,customSVG:a.customSVG?{width:a.customSVG.width,height:a.customSVG.height,offsetX:a.customSVG.offsetX,offsetY:a.customSVG.offsetY}:undefined};}
