import type {ChartModel,AxisDecoration} from '../core/model.js';
type Options=Record<string,unknown>;
type Rect={x:number;y:number;width:number;height:number};
const shifted=(offset:readonly number[]|undefined)=>!!offset?.some(x=>x!==0);
function ticks(axis:Options):number[]{
 const {min,max,interval}=axis;
 if(typeof min!=='number'||typeof max!=='number'||typeof interval!=='number'||!Number.isFinite(min)||!Number.isFinite(max)||!Number.isFinite(interval)||interval<=0||max<min)throw Error('Shifted ticks/grid require explicit finite axis bounds and stepSize');
 const count=(max-min)/interval;
 if(count>200||Math.abs(count-Math.round(count))>1e-8)throw Error('Shifted ticks/grid require evenly divisible bounds and at most 200 intervals');
 return Array.from({length:Math.round(count)+1},(_,i)=>min+i*interval);
}
// Obtain the engine's actual post-layout tick values; never infer a zoomed
// scale from the original min/max or percentage window. The optional
// provider also allows pure option/geometry tests to use fixed initial ticks.
export type DecorationTicks=(axis:'x'|'y',index:number)=>readonly number[]|undefined;
export function nativeDecorationTicks(engine:unknown):DecorationTicks|undefined{
 const e=engine as {getModel?:()=>{getComponent?:(type:string,index:number)=>{axis?:{scale?:{getTicks?:()=>{value:number}[]}}}}};
 if(typeof e.getModel!=='function')return undefined;
 return (axis,index)=>{const ticks=e.getModel?.()?.getComponent?.(axis+'Axis',index)?.axis?.scale?.getTicks?.();if(!Array.isArray(ticks))return undefined;return [...new Set(ticks.map(t=>t.value).filter(Number.isFinite))].slice(0,201);};
}
export function axisDecorationOverlays(m:ChartModel,opts:Options,xIndex=0,yIndex=0,idPrefix='opencharts-',nativeTicks?:DecorationTicks):Options[]{
 const p=m.presentation,x=p?.x,g=p?.grid,a=m.axes[0],xAxis=opts.xAxis as Options,yAxis=(opts.yAxis as Options[])[0];
 if(!xAxis||!yAxis)return [];
 const group=shifted(x?.offset),span=x?.border?.span,xb=group||shifted(x?.border?.offset)||(span!==undefined&&span!=='100%'),xt=group||shifted(x?.ticksStyle?.offset),yb=shifted(a?.border?.offset),yt=shifted(a?.ticksStyle?.offset),gx=shifted(g?.verticalOffset),gy=shifted(g?.horizontalOffset);
 if(![xb,xt,yb,yt,gx,gy].some(Boolean))return [];
 const xLine=xAxis.axisLine as Options,xTick=xAxis.axisTick as Options,yLine=(yAxis.axisLine??{}) as Options,yTick=(yAxis.axisTick??{}) as Options,xGrid=xAxis.splitLine as Options,yGrid=yAxis.splitLine as Options;
 const xLabel=xAxis.axisLabel as Options,showLabels=group&&xLabel.show!==false,showTitle=group&&typeof xAxis.name==='string'&&xAxis.name.length>0;
 const title=xAxis.name as string|undefined;if(group){xLabel.show=false;xAxis.name='';}
 const showXB=xb&&xLine.show!==false,showXT=xt&&xTick.show!==false,showYB=yb&&yLine.show===true&&yAxis.show!==false,showYT=yt&&yTick.show===true&&yAxis.show!==false,showGX=gx&&xGrid.show===true,showGY=gy&&yGrid.show===true&&yAxis.show!==false;
 if(xb)xLine.show=false;if(xt)xTick.show=false;if(yb)yAxis.axisLine={...yLine,show:false};if(yt)yAxis.axisTick={...yTick,show:false};if(gx)xGrid.show=false;if(gy)yGrid.show=false;
 const time=xAxis.type==='time',log=yAxis.type==='log',xs=(showXT||showGX||showLabels)&&!time?ticks(xAxis):[],ys=(showYT||showGY)&&!log?ticks(yAxis):[],yAnchor=a?.log?a.min??1:0;
 // Calendar and logarithmic ticks are native-scale values, not equally
 // spaced raw numbers. Pure option construction may omit the provider, but
 // actual rendering of these offsets must have the layout tick provider.
 const actualX=()=>{if(nativeTicks)return nativeTicks('x',xIndex)??[];if(time)throw Error('Shifted datetime ticks require native layout ticks');return xs;};
 const actualY=()=>{if(nativeTicks)return nativeTicks('y',yIndex)??[];if(log)throw Error('Shifted logarithmic ticks require native layout ticks');return ys;};
 const inX=(v:number,r:Rect)=>Number.isFinite(v)&&v>=r.x-1&&v<=r.x+r.width+1,inY=(v:number,r:Rect)=>Number.isFinite(v)&&v>=r.y-1&&v<=r.y+r.height+1;
 const line=(x1:number,y1:number,x2:number,y2:number,offset:readonly number[]|undefined,style:Options)=>({type:'line',shape:{x1:x1+(offset?.[0]??0),y1:y1+(offset?.[1]??0),x2:x2+(offset?.[0]??0),y2:y2+(offset?.[1]??0)},style});
 const paint=(d:AxisDecoration|undefined)=>({stroke:d?.color??'#e0e0e0',lineWidth:d?.width??1,lineDash:d?.lineType==='dashed'?[5,4]:d?.lineType==='dotted'?[1,3]:undefined});
 const gridPaint={stroke:g?.color??'#e0e0e0',lineWidth:1,lineDash:g?.dash?[g.dash,g.dash]:undefined};
 const common={type:'custom',coordinateSystem:'cartesian2d',xAxisIndex:xIndex,yAxisIndex:yIndex,silent:true,animation:false,legendHoverLink:false,tooltip:{show:false},dimensions:['decoration'],encode:{x:-1,y:-1,tooltip:[]},data:[0],clip:false};
 const valid=(r:Rect|undefined):r is Rect=>!!r&&[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0;
 const result:Options[]=[];
 if(showXB||showXT||showYB||showYT||showLabels||showTitle)result.push({...common,id:idPrefix+'axis-offsets',name:idPrefix+'axis-offsets',z:30,renderItem:(params:{coordSys?:Rect},api:{coord:(v:number[])=>number[]})=>{
  const r=params.coordSys;if(!valid(r))return null;const top=x?.position==='top',right=!!a?.opposite,baseY=top?r.y:r.y+r.height,baseX=(right?r.x+r.width:r.x)+(right?1:-1)*Number(yAxis.offset??0),children:Options[]=[];
  const plus=(o:readonly number[]|undefined):[number,number]=>[(x?.offset?.[0]??0)+(o?.[0]??0),(x?.offset?.[1]??0)+(o?.[1]??0)];
  if(showXB){const length=typeof span==='number'?span:typeof span==='string'?r.width*parseFloat(span)/100:r.width;if(length>0)children.push(line(r.x,baseY,r.x+length,baseY,plus(x?.border?.offset),paint(x?.border)));}
  if(showYB)children.push(line(baseX,r.y,baseX,r.y+r.height,a?.border?.offset,paint(a?.border)));
  if(showXT)for(const v of actualX()){const px=api.coord([v,yAnchor])[0]!;if(inX(px,r))children.push(line(px,baseY,px,baseY+(top?-1:1)*(x?.ticksStyle?.length??6),plus(x?.ticksStyle?.offset),paint(x?.ticksStyle)));}
  if(showLabels){const o=plus(x?.labelOffset),sign=top?-1:1,formatter=xLabel.formatter as (v:number,i:number)=>string;for(const [i,v] of actualX().entries()){const px=api.coord([v,yAnchor])[0]!,label=formatter(v,i);if(!inX(px,r)||!label)continue;const size=x?.labelSize??12;children.push({type:'text',x:px+o[0],y:baseY+o[1]+sign*((showXT?x?.ticksStyle?.length??6:0)+8),rotation:(x?.rotate??0)*Math.PI/180,style:{text:label,fill:x?.labelColor??p?.foreground??m.textColor??'#333',fontSize:size,fontFamily:x?.labelFamily??p?.fontFamily,fontWeight:x?.labelWeight,align:'center',verticalAlign:top?'bottom':'top'}});}}
  if(showTitle){const o=plus(x?.titleOffset),t=x?.titleStyle;children.push({type:'text',x:r.x+r.width/2+o[0],y:baseY+o[1]+(top?-1:1)*(showLabels?35:18),style:{text:title,fill:t?.color??p?.foreground??m.textColor??'#333',fontSize:t?.size??12,fontFamily:t?.family??p?.fontFamily,fontWeight:t?.weight,align:'center',verticalAlign:top?'bottom':'top'}});}
  if(showYT)for(const v of actualY()){const py=api.coord([m.start??0,v])[1]!;if(inY(py,r))children.push(line(baseX,py,baseX+(right?1:-1)*(a?.ticksStyle?.length??6),py,a?.ticksStyle?.offset,paint(a?.ticksStyle)));}
  return {type:'group',children};
 }});
 if(showGX||showGY)result.push({...common,id:idPrefix+'grid-offsets',name:idPrefix+'grid-offsets',z:g?.front?20:-1,renderItem:(params:{coordSys?:Rect},api:{coord:(v:number[])=>number[]})=>{
  const r=params.coordSys;if(!valid(r))return null;const children:Options[]=[];
  if(showGX)for(const v of actualX()){const px=api.coord([v,yAnchor])[0]!;if(inX(px,r))children.push(line(px,r.y,px,r.y+r.height,g?.verticalOffset,gridPaint));}
  if(showGY)for(const v of actualY()){const py=api.coord([m.start??0,v])[1]!;if(inY(py,r))children.push(line(r.x,py,r.x+r.width,py,g?.horizontalOffset,gridPaint));}
  return {type:'group',children};
 }});
 return result;
}
