import {validateModel, type ChartModel, type Renderer} from '../core/model.js';
import {color as ecColor} from 'echarts';
import type {Series,Gradient} from '../core/model.js';
import {formatValue,timeLabel} from '../core/format.js';
export type Options = Record<string, unknown>;
export interface EngineInstance {setOption(option: Options, settings: {notMerge: boolean}): void; resize(): void; dispose(): void}
function gradientColor(s:Series,g:Gradient,i:number):unknown{
 const base=s.color??'#5470c6';
 const shaded=ecColor.lift(base,g.shade==='light'?g.intensity:-g.intensity);
 const rgba=(c:string,alpha:number)=>{const a=ecColor.parse(c);return a?'rgba('+a[0]+','+a[1]+','+a[2]+','+alpha+')':c;};
 const opacity=(v:number|number[])=>Array.isArray(v)?v[i]??1:v;
 const colors=g.inverse?[shaded,base]:[base,shaded];
 return {type:'linear',x:0,y:0,x2:g.direction==='horizontal'?1:0,y2:g.direction==='vertical'?1:0,global:false,colorStops:[{offset:g.stops[0]!/100,color:rgba(colors[0]!,opacity(g.from))},{offset:g.stops[1]!/100,color:rgba(colors[1]!,opacity(g.to))}]};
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
export function toECharts(m:ChartModel): Options {
  validateModel(m);
  const p=m.presentation,legend=p?.legend,g=p?.grid,x=p?.x;
  const gridLine={color:g?.color,type:g?.dash?[g.dash,g.dash]:'solid'};
  const legendPosition=legend?.position??'bottom';
  const vertical=legendPosition==='left'||legendPosition==='right';
  return {
    animation:p?.animations??false, backgroundColor:p?.background, textStyle:{color:m.textColor}, tooltip:{show:p?.tooltip?.show??true,trigger:p?.tooltip?.shared===false?'item':'axis',renderMode:'richText',...(p?.tooltip?.showX===false?{axisPointer:{label:{show:false}}}:{})},
    legend:{show:legend?.show??true,[legendPosition]:0,orient:vertical?'vertical':'horizontal',...(vertical?{top:'middle'}:{left:legend?.align??'center'}),data:m.series.filter(s=>s.legend!==false).map(s=>s.name),textStyle:{color:m.textColor,fontSize:legend?.fontSize}}, grid:{left:legendPosition==='left'?120:55,right:legendPosition==='right'?120:55,top:legendPosition==='top'?45:15,bottom:(legendPosition==='bottom'&&legend?.show!==false?55:30)+(p?.zoom?.slider?25:0)},
    xAxis:{type:'time',min:m.start,max:m.end,axisLabel:{show:x?.showLabels??true,color:x?.labelColor??m.textColor,fontSize:x?.labelSize,rotate:x?.rotate,formatter:(v:number)=>timeLabel(v,m)},axisLine:{show:x?.showBorder??true},axisTick:{show:x?.showTicks??true},splitLine:{show:g?.show===false?false:g?.vertical??false,lineStyle:gridLine}},
    yAxis:m.axes.map(a=>({type:'value',position:a.opposite?'right':'left',min:a.min??'dataMin',max:a.max??'dataMax',show:a.show??true,name:a.title,splitNumber:a.ticks,splitLine:{show:g?.show===false?false:g?.horizontal??true,lineStyle:gridLine},axisLabel:{show:a.labelVisible??true,color:a.labelColor??m.textColor,fontSize:a.labelSize,...(a.decimals===undefined?{}:{formatter:(v:number)=>formatValue(v,m.locale,a.decimals)})}})),
    ...(p?.zoom?.enabled?{dataZoom:[{type:'inside',xAxisIndex:0,filterMode:'none',zoomOnMouseWheel:true,moveOnMouseMove:p.zoom.pan},...(p.zoom.slider?[{type:'slider',xAxisIndex:0,filterMode:'none',bottom:legendPosition==='bottom'&&legend?.show!==false?30:0,height:18}]:[])]}:{}),
    series:m.series.map((s,i)=>{
      const line=s.kind==='line'||s.kind==='area';
      return {id:s.id,name:s.name,type:s.kind==='column'?'bar':s.kind==='area'?'line':s.kind,
        yAxisIndex:s.axis===undefined?0:m.axes.findIndex(a=>a.id===s.axis),stack:s.stack,
        data:thresholdData(s),tooltip:{valueFormatter:(v:unknown)=>typeof v==='number'?formatValue(v,m.locale,s.precision)+(s.unit?' '+s.unit:''):'N/A'},itemStyle:{color:s.kind==='column'&&p?.gradient?gradientColor(s,p.gradient,i):s.color,opacity:s.kind==='column'&&p?.gradient?1:s.opacity,...(s.kind==='column'&&p?.bar?.radius!==undefined?{borderRadius:p.bar.radius}:{})},...(s.kind==='column'&&p?.bar?.width?{barWidth:p.bar.width}:{}),...(p?.markerSize!==undefined?{symbolSize:p.markerSize*2}:{}),
        ...(i===0&&m.nowMarker&&m.nowMarker.timestamp>=(m.start??-Infinity)&&m.nowMarker.timestamp<=(m.end??Infinity)?{markLine:{silent:true,symbol:'none',lineStyle:{color:m.nowMarker.color??m.textColor,type:'dashed'},label:{formatter:()=>m.nowMarker?.label??'Now'},data:[{xAxis:m.nowMarker.timestamp}]}}:{}),
        ...(line?{showSymbol:(p?.markerSize??0)>0,connectNulls:false,smooth:s.curve==='smooth'||s.curve==='monotoneCubic',
          ...(s.curve==='monotoneCubic'?{smoothMonotone:'x'}:{}), ...(s.curve==='stepline'?{step:'end'}:{}),
          lineStyle:{color:s.color,width:s.width??5,type:s.dash?[s.dash,s.dash]:'solid',opacity:s.kind==='area'?1:s.opacity},
          ...(s.kind==='area'?{areaStyle:{color:p?.gradient?gradientColor(s,p.gradient,i):s.color,opacity:p?.gradient?1:s.opacity??0.7}}:{})}:{} )};
    })
  };
}
export class EChartsRenderer implements Renderer {
  private disposed=false;
  constructor(private readonly instance:EngineInstance){}
  render(m:ChartModel):void {if(this.disposed) throw Error('Renderer disposed');this.instance.setOption(toECharts(m),{notMerge:true});}
  resize():void {if(!this.disposed)this.instance.resize();}
  dispose():void {if(!this.disposed){this.disposed=true;this.instance.dispose();}}
}
