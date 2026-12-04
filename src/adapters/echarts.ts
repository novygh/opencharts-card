import {validateModel, type ChartModel, type Renderer} from '../core/model.js';
import {formatValue,timeLabel} from '../core/format.js';
export type Options = Record<string, unknown>;
export interface EngineInstance {setOption(option: Options, settings: {notMerge: boolean}): void; resize(): void; dispose(): void}
export function toECharts(m:ChartModel): Options {
  validateModel(m);
  return {
    animation:false, textStyle:{color:m.textColor}, tooltip:{trigger:'axis',renderMode:'richText'},
    legend:{bottom:0,data:m.series.filter(s=>s.legend!==false).map(s=>s.name),textStyle:{color:m.textColor}}, grid:{left:55,right:55,top:15,bottom:55},
    xAxis:{type:'time',min:m.start,max:m.end,axisLabel:{color:m.textColor,formatter:(v:number)=>timeLabel(v,m)}},
    yAxis:m.axes.map(a=>({type:'value',position:a.opposite?'right':'left',min:a.min??'dataMin',max:a.max??'dataMax',show:a.show??true,axisLabel:{color:m.textColor,...(a.decimals===undefined?{}:{formatter:(v:number)=>formatValue(v,m.locale,a.decimals)})}})),
    series:m.series.map(s=>{
      const line=s.kind==='line'||s.kind==='area';
      return {id:s.id,name:s.name,type:s.kind==='column'?'bar':s.kind==='area'?'line':s.kind,
        yAxisIndex:s.axis===undefined?0:m.axes.findIndex(a=>a.id===s.axis),stack:s.stack,
        data:s.points.map(([t,v])=>[t,v]),tooltip:{valueFormatter:(v:unknown)=>typeof v==='number'?formatValue(v,m.locale,s.precision)+(s.unit?' '+s.unit:''):'N/A'},itemStyle:{color:s.color,opacity:s.opacity},
        ...(line?{showSymbol:false,connectNulls:false,smooth:s.curve==='smooth'||s.curve==='monotoneCubic',
          ...(s.curve==='monotoneCubic'?{smoothMonotone:'x'}:{}), ...(s.curve==='stepline'?{step:'end'}:{}),
          lineStyle:{color:s.color,width:s.width??5,opacity:s.kind==='area'?1:s.opacity},
          ...(s.kind==='area'?{areaStyle:{color:s.color,opacity:s.opacity??0.7}}:{})}:{} )};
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
