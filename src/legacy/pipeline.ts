// OpenCharts data-to-model bridge; keeps GraphEntry independent of rendering.
import GraphEntry from './graphEntry';
import type {HomeAssistant} from './ha';
import type {ChartModel,Axis,Series,Point} from '../core/model';
import {validateModel} from '../core/model';
import {normalize,spanDates,interval,type Normalized} from './normalize';

const topAllowed=new Set(['type','series','config_templates','all_series_config','graph_span','span','cache','color_list','chart_type','stacked','yaxis','update_interval','update_delay']);
const seriesAllowed=new Set(['entity','attribute','name','type','stack_group','color','opacity','curve','stroke_width','extend_to','invert','data_generator','statistics','offset','time_delta','fill_raw','show','group_by','transform','yaxis_id','index','ignore_history']);
const showAllowed=new Set(['in_legend','legend_value','in_header','in_chart','name_in_header','null_in_header','zero_in_header','offset_in_name']);
const axisAllowed=new Set(['id','show','opposite','min','max']);
function keys(object:object,allowed:Set<string>,prefix:string):void{
 for(const key of Object.keys(object))if(!allowed.has(key))throw Error('Unsupported in data-model prototype: '+prefix+key);
}
// This is an internal integration milestone, not the public card configuration API.
export class DataPipeline{
 readonly normalized:Normalized;
 private readonly entries:GraphEntry[];
 private busy=false;
 constructor(input:unknown,templates:Record<string,unknown>={}){
  this.normalized=normalize(input,templates);
  const c=this.normalized.config;
  // Validation of supported rendering options is separate from the upstream YAML schema.
  const source:any={...c};delete source.series_in_graph;delete source.series_in_brush;delete source.useCompress;
  if(source.show&&Object.keys(source.show).length===1&&source.show.loading===true)delete source.show;
  keys(source,topAllowed,'');
  if(c.chart_type&&c.chart_type!=='line'&&c.chart_type!=='scatter')throw Error('Unsupported chart_type: '+c.chart_type);
  if(c.stacked&&c.series.some(s=>s.type!=='column'))throw Error('Stacking currently supported only for column series');
  c.series.forEach((s,i)=>{
   keys(s,seriesAllowed,'series['+i+'].');keys(s.show,showAllowed,'series['+i+'].show.');
   if(s.show.in_legend!==true||s.show.legend_value!==true||s.show.in_header!==true||s.show.name_in_header!==true||s.show.null_in_header!==true||s.show.zero_in_header!==true||s.show.offset_in_name!==true)throw Error('Unsupported series show customization: '+i);
   if(s.stack_group!==undefined&&!c.stacked)throw Error('stack_group requires stacked');
  });
  const ids=new Set<string>();
  c.yaxis?.forEach((a,i)=>{keys(a,axisAllowed,'yaxis['+i+'].');if(ids.has(a.id??'default'))throw Error('Duplicate yaxis id');ids.add(a.id??'default');for(const v of [a.min,a.max])if(v!==undefined&&v!=='auto'&&typeof v!=='number')throw Error('Unsupported dynamic yaxis bound');});
  this.entries=c.series.map((s,i)=>new GraphEntry(i,this.normalized.graphSpan,c.cache,s,c.span));
 }
 async update(hass:HomeAssistant,now=new Date(),serverZone?:string):Promise<ChartModel>{
  if(this.busy)throw Error('Data pipeline update already in progress');
  this.busy=true;
  try{
   const n=this.normalized,c=n.config,{start,end}=spanDates(n,now,serverZone);
   // allSettled waits for every series before releasing the update lock on failure.
   const results=await Promise.allSettled(this.entries.map(async(entry,i)=>{
    entry.hass=hass;
    if(!hass.states[c.series[i].entity])return [];
    const offset=n.seriesOffsets[i];
    await entry._updateHistory(new Date(start.getTime()+offset),new Date(end.getTime()+offset));
    return entry.history;
   }));
   const axes:Axis[]=c.yaxis?.length?c.yaxis.map(a=>({id:a.id??'default',show:a.show,opposite:a.opposite,min:typeof a.min==='number'?a.min:undefined,max:typeof a.max==='number'?a.max:undefined})):[{id:'default'}];
   const series:Series[]=c.series.flatMap((s,i)=>{
    const result=results[i];if(result.status==='rejected')throw result.reason;
    if(!s.show.in_chart)return [];
    const offset=n.seriesOffsets[i]-n.timeDeltas[i];
    const points:Point[]=result.value.map(([t,v])=>[t-offset,v===null?null:s.invert?-v:v]);
    if(s.type!=='column'&&s.extend_to&&points.length){
     const last=points[points.length-1],target=s.extend_to==='now'?now.getTime():end.getTime();
     if(last[0]<target)points.push([target,last[1]]);
    }
    const kind=c.chart_type==='scatter'?'scatter':s.type??'line';
    return [{id:'series-'+i,name:s.name??hass.states[s.entity]?.attributes.friendly_name??s.entity,kind,points,curve:s.curve??'smooth',color:n.colors[i],width:s.stroke_width,opacity:s.opacity,axis:s.yaxis_id??axes[0].id,stack:c.stacked?s.stack_group??'default':undefined}];
   });
   const visible=c.series_in_graph;
   const chartEnd=visible.length&&visible.every(s=>s.group_by.func!=='raw')?end.getTime()-Math.min(...visible.map(s=>interval(s.group_by.duration,'group_by.duration'))):end.getTime();
   const model:ChartModel={series,axes,start:start.getTime(),end:chartEnd};
   validateModel(model);return model;
  }finally{this.busy=false;}
 }
}
