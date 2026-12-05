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
export function axisDecorationOverlays(m:ChartModel,opts:Options):Options[]{
 const p=m.presentation,x=p?.x,g=p?.grid,a=m.axes[0],xAxis=opts.xAxis as Options,yAxis=(opts.yAxis as Options[])[0];
 if(!xAxis||!yAxis)return [];
 const span=x?.border?.span,xb=shifted(x?.border?.offset)||(span!==undefined&&span!=='100%'),xt=shifted(x?.ticksStyle?.offset),yb=shifted(a?.border?.offset),yt=shifted(a?.ticksStyle?.offset),gx=shifted(g?.verticalOffset),gy=shifted(g?.horizontalOffset);
 if(![xb,xt,yb,yt,gx,gy].some(Boolean))return [];
 const xLine=xAxis.axisLine as Options,xTick=xAxis.axisTick as Options,yLine=(yAxis.axisLine??{}) as Options,yTick=(yAxis.axisTick??{}) as Options,xGrid=xAxis.splitLine as Options,yGrid=yAxis.splitLine as Options;
 const showXB=xb&&xLine.show!==false,showXT=xt&&xTick.show!==false,showYB=yb&&yLine.show===true&&yAxis.show!==false,showYT=yt&&yTick.show===true&&yAxis.show!==false,showGX=gx&&xGrid.show===true,showGY=gy&&yGrid.show===true&&yAxis.show!==false;
 if(xb)xLine.show=false;if(xt)xTick.show=false;if(yb)yAxis.axisLine={...yLine,show:false};if(yt)yAxis.axisTick={...yTick,show:false};if(gx)xGrid.show=false;if(gy)yGrid.show=false;
 const xs=showXT||showGX?ticks(xAxis):[],ys=showYT||showGY?ticks(yAxis):[];
 const line=(x1:number,y1:number,x2:number,y2:number,offset:readonly number[]|undefined,style:Options)=>({type:'line',shape:{x1:x1+(offset?.[0]??0),y1:y1+(offset?.[1]??0),x2:x2+(offset?.[0]??0),y2:y2+(offset?.[1]??0)},style});
 const paint=(d:AxisDecoration|undefined)=>({stroke:d?.color??'#e0e0e0',lineWidth:d?.width??1,lineDash:d?.lineType==='dashed'?[5,4]:d?.lineType==='dotted'?[1,3]:undefined});
 const gridPaint={stroke:g?.color??'#e0e0e0',lineWidth:1,lineDash:g?.dash?[g.dash,g.dash]:undefined};
 const common={type:'custom',coordinateSystem:'cartesian2d',xAxisIndex:0,yAxisIndex:0,silent:true,animation:false,legendHoverLink:false,tooltip:{show:false},dimensions:['decoration'],encode:{x:-1,y:-1,tooltip:[]},data:[0],clip:false};
 const valid=(r:Rect|undefined):r is Rect=>!!r&&[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0;
 const result:Options[]=[];
 if(showXB||showXT||showYB||showYT)result.push({...common,id:'opencharts-axis-offsets',name:'opencharts-axis-offsets',z:30,renderItem:(params:{coordSys?:Rect},api:{coord:(v:number[])=>number[]})=>{
  const r=params.coordSys;if(!valid(r))return null;const top=x?.position==='top',right=!!a?.opposite,baseY=top?r.y:r.y+r.height,baseX=right?r.x+r.width:r.x,children:Options[]=[];
  if(showXB){const length=typeof span==='number'?span:typeof span==='string'?r.width*parseFloat(span)/100:r.width;if(length>0)children.push(line(r.x,baseY,r.x+length,baseY,x?.border?.offset,paint(x?.border)));}
  if(showYB)children.push(line(baseX,r.y,baseX,r.y+r.height,a?.border?.offset,paint(a?.border)));
  if(showXT)for(const v of xs){const px=api.coord([v,0])[0]!;if(Number.isFinite(px))children.push(line(px,baseY,px,baseY+(top?-1:1)*(x?.ticksStyle?.length??6),x?.ticksStyle?.offset,paint(x?.ticksStyle)));}
  if(showYT)for(const v of ys){const py=api.coord([m.start??0,v])[1]!;if(Number.isFinite(py))children.push(line(baseX,py,baseX+(right?1:-1)*(a?.ticksStyle?.length??6),py,a?.ticksStyle?.offset,paint(a?.ticksStyle)));}
  return {type:'group',children};
 }});
 if(showGX||showGY)result.push({...common,id:'opencharts-grid-offsets',name:'opencharts-grid-offsets',z:g?.front?20:-1,renderItem:(params:{coordSys?:Rect},api:{coord:(v:number[])=>number[]})=>{
  const r=params.coordSys;if(!valid(r))return null;const children:Options[]=[];
  if(showGX)for(const v of xs){const px=api.coord([v,0])[0]!;if(Number.isFinite(px))children.push(line(px,r.y,px,r.y+r.height,g?.verticalOffset,gridPaint));}
  if(showGY)for(const v of ys){const py=api.coord([m.start??0,v])[1]!;if(Number.isFinite(py))children.push(line(r.x,py,r.x+r.width,py,g?.horizontalOffset,gridPaint));}
  return {type:'group',children};
 }});
 return result;
}
