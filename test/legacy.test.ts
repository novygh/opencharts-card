import test from 'node:test';
import assert from 'node:assert/strict';
import GraphEntry from '../src/legacy/graphEntry';
import type {ChartCardSeriesConfig} from '../src/legacy/types';
import {createCheckers} from 'ts-interface-checker';
import typeSuite from '../src/legacy/types-config-ti';
const id='sensor.synthetic'; const start=new Date('2026-01-01T00:00:00Z'); const end=new Date('2026-01-01T02:00:00Z');
const at=(n:number)=>new Date(start.getTime()+n*60000).toISOString();
const hist=(n:number,state:string,attribute?:number)=>({state,last_changed:at(n),last_updated:at(n+1),attributes:{temperature:attribute}});
const state=hist(60,'8',21);
const config=(patch:Partial<ChartCardSeriesConfig>={}):ChartCardSeriesConfig=>({entity:id,index:0,type:'line',group_by:{duration:'1h',func:'raw',fill:'last'},show:{legend_value:true,in_header:true,name_in_header:true,null_in_header:true,zero_in_header:true,in_chart:true,offset_in_name:true},ignore_history:false,...patch});
function graph(patch:Partial<ChartCardSeriesConfig>, api:()=>Promise<any>=async()=>[[hist(0,'2'),hist(60,'8')]],ws:()=>Promise<any>=async()=>({})){
 const entry=new GraphEntry(0,end.getTime()-start.getTime(),false,config(patch),undefined);
 const calls:any[]=[];
 entry.hass={states:{[id]:state},callApi:async(method,path)=>{calls.push([method,path]);return api()},callWS:async(message)=>{calls.push(message);return ws()}};
 return {entry,calls};
}
test('legacy history requests and raw values',async()=>{const {entry,calls}=graph({});assert.equal(await entry._updateHistory(start,end),true);assert.deepEqual(entry.history,[[Date.parse(at(0)),2],[Date.parse(at(60)),8]]);assert.equal(entry.lastState,8);assert.match(calls[0][1],/filter_entity_id=sensor.synthetic/);assert.match(calls[0][1],/significant_changes_only=0/);});
test('attribute uses last_updated, not last_changed',async()=>{const {entry}=graph({attribute:'temperature'},async()=>[[hist(0,'0',20),hist(60,'0',21)]]);await entry._updateHistory(start,end);assert.deepEqual(entry.history,[[Date.parse(at(1)),20],[Date.parse(at(61)),21]]);});
test('fill_raw null, zero and last',async()=>{for(const [fill,expected] of [['null',[2,null,4]],['zero',[2,0,4]],['last',[2,2,4]]] as const){const {entry}=graph({fill_raw:fill},async()=>[[hist(0,'2'),hist(30,'unavailable'),hist(60,'4')]]);await entry._updateHistory(start,end);assert.deepEqual(entry.history.map(p=>p[1]),expected);}});
test('trusted transform uses x, hass and entity',async()=>{const {entry}=graph({transform:'return Number(x) * 2 + (entity.attributes.temperature || 0);'},async()=>[[hist(0,'2',3)]]);await entry._updateHistory(start,end);assert.equal(entry.lastState,7);});
test('trusted async data_generator receives HA context, moment and range',async()=>{const {entry,calls}=graph({data_generator:'return [[start.getTime(), Number(entity.state)], [moment(end).valueOf(), 3]];'});await entry._updateHistory(start,end);assert.deepEqual(entry.history,[[start.getTime(),8],[end.getTime(),3]]);assert.equal(calls.length,0);});
test('statistics API and timestamp alignment',async()=>{for(const [align,ms] of [['start',0],['middle',1800000],['end',3600000]] as const){const {entry,calls}=graph({statistics:{type:'mean',period:'hour',align}},undefined,async()=>({[id]:[{start:at(0),end:at(60),mean:5}]}));await entry._updateHistory(start,end);assert.deepEqual(entry.history,[[start.getTime()+ms,5]]);assert.equal(calls[0].type,'recorder/statistics_during_period');assert.deepEqual(calls[0].statistic_ids,[id]);}});
test('original aggregation functions preserve numeric semantics',async()=>{for(const [func,expected] of [['avg',4],['min',2],['max',6],['first',2],['last',6],['sum',12],['median',4],['delta',4],['diff',4]] as const){const {entry}=graph({group_by:{func,duration:'1h',fill:'null'}},async()=>[[hist(5,'2'),hist(15,'4'),hist(25,'6')]]);await entry._updateHistory(start,end);assert.deepEqual(entry.history,[[start.getTime(),expected]],func);}});
test('failed HA request does not permanently lock updates',async()=>{let attempt=0;const {entry}=graph({},async()=>{if(attempt++===0)throw Error('offline');return [[hist(0,'2')]]});await assert.rejects(entry._updateHistory(start,end),/offline/);assert.equal(await entry._updateHistory(start,end),true);assert.equal(entry.lastState,2);});
test('no history clears computed history',async()=>{let attempt=0;const {entry}=graph({},async()=>attempt++?[]:[[hist(0,'2')]]);assert.equal(await entry._updateHistory(start,end),true);assert.equal(await entry._updateHistory(start,end),false);assert.deepEqual(entry.history,[]);});
test('upstream config checker recognizes new tag and rejects wrong types',()=>{const checker=createCheckers(typeSuite).ChartCardExternalConfig;checker.strictCheck({type:'custom:opencharts-card',series:[{entity:id,group_by:{func:'avg',duration:'1h'}}]});assert.throws(()=>checker.strictCheck({type:'custom:apexcharts-card',series:[{entity:id}]}));assert.throws(()=>checker.strictCheck({type:'custom:opencharts-card',series:[{entity:id,group_by:{func:'bad'}}]}));});

import {normalize,spanDates} from '../src/legacy/normalize';
import {DataPipeline} from '../src/legacy/pipeline';
import {toECharts} from '../src/adapters/echarts';
const yaml=(patch:any={})=>({type:'custom:opencharts-card',cache:false,graph_span:'2h',series:[{entity:id}],...patch});
const fake=(api:any=async()=>[[hist(0,'2'),hist(60,'8')]],ws:any=async()=>({}))=>({states:{[id]:state},callApi:api,callWS:ws});
test('normalize preserves defaults and merges shared and named templates by index',()=>{
 const n=normalize(yaml({config_templates:['base'],all_series_config:{group_by:{duration:'30min'}},series:[{entity:id,group_by:{func:'avg'}}]}),{base:{series:[{entity:id,color:'#123456',group_by:{fill:'zero'}}]}});
 const s=n.config.series[0];assert.deepEqual(s.group_by,{duration:'30min',func:'avg',fill:'zero'});assert.equal(s.color,'#123456');assert.equal(s.extend_to,'end');assert.equal(n.updateDelay,1500);assert.equal(n.graphSpan,7200000);
});
test('reject cyclic templates, unsafe keys, invalid durations and contradictory spans',()=>{
 assert.throws(()=>normalize(yaml({config_templates:'x'}),{x:{config_templates:'x'}}),/Cyclic/);
 assert.throws(()=>normalize(JSON.parse('{"type":"custom:opencharts-card","series":[],"__proto__":{}}')),/Unsafe/);
 assert.throws(()=>normalize(yaml({graph_span:'0s'})));
 assert.throws(()=>normalize(yaml({span:{start:'day',end:'day'}})));
});
test('range boundaries and Warsaw DST retain UTC timestamps',()=>{
 const n=normalize(yaml({graph_span:'24h',span:{start:'day'}}));
 const r=spanDates(n,new Date('2026-03-29T12:00:00Z'),'Europe/Warsaw');
 assert.equal(r.start.toISOString(),'2026-03-28T23:00:00.000Z');assert.equal(r.end.getTime()-r.start.getTime(),86400000);
 const offset=spanDates(normalize(yaml({span:{end:'hour',offset:'-1h'}})),new Date('2026-01-01T04:30:00Z'),'UTC');assert.equal(offset.end.toISOString(),'2026-01-01T04:00:00.000Z');
});
test('YAML to GraphEntry to independent model to ECharts option',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'History',extend_to:false,curve:'stepline',yaxis_id:'a'},{entity:id,name:'Attribute',type:'column',attribute:'temperature',yaxis_id:'b'}],yaxis:[{id:'a',min:0},{id:'b',opposite:true}]}));
 const m=await p.update(fake(async()=>[[hist(0,'2',20),hist(60,'8',21)]]),end);
 assert.deepEqual(m.series[0].points,[[Date.parse(at(0)),2],[Date.parse(at(60)),8]]);
 assert.deepEqual(m.series[1].points,[[Date.parse(at(1)),20],[Date.parse(at(61)),21]]);
 const o:any=toECharts(m);assert.equal(o.series[0].step,'end');assert.equal(o.series[1].type,'bar');assert.equal(o.series[1].yAxisIndex,1);
});
test('offset and time_delta apply in original directions, invert retains null',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,offset:'-1h',time_delta:'+30min',invert:true,extend_to:false,show:{offset_in_name:false}}]}));
 let path='';const m=await p.update(fake(async(_method,p)=>{path=p;return [[hist(0,'2'),hist(30,'unknown')]]}),end);
 assert.match(path,/2025-12-31T23:00:00/);assert.deepEqual(m.series[0].points,[[Date.parse(at(90)),-2],[Date.parse(at(120)),null]]);
});
test('statistics aggregation flows through bridge and grouped axis end',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,statistics:{type:'mean',period:'hour',align:'start'},group_by:{func:'avg',duration:'1h',fill:'null'},extend_to:false}]}));
 const m=await p.update(fake(undefined,async()=>({[id]:[{start:at(5),end:at(60),mean:2},{start:at(15),end:at(60),mean:4}]})),new Date(end.getTime()-1));
 assert.equal(m.series[0].points[0][1],3);assert.equal(m.end,end.getTime()-3600001);
});
test('bridge rejects unsupported options instead of silently ignoring them',()=>{
 for(const patch of [{apex_config:{unknown:true}},{chart_type:'donut',now:{show:true}},{series:[{entity:id,stroke_dash:[-1,3]}]}])assert.throws(()=>new DataPipeline(yaml(patch)),/Unsupported/);
});
test('pipeline lock released on failed fetch and missing entity does not reuse history',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false}]}));
 await assert.rejects(p.update(fake(async()=>{throw Error('offline')}),end),/offline/);
 assert.equal((await p.update(fake(),end)).series[0].points.length,2);
 assert.deepEqual((await p.update({...fake(),states:{}},end)).series[0].points,[]);
});

import {formatValue,timeLabel} from '../src/core/format';
test('header states: raw/last, hidden series, units, precision and null/zero filters',async()=>{
 const p=new DataPipeline(yaml({header:{show:true,title:'Heating',show_states:true,colorize_states:true},series:[{entity:id,name:'Processed',unit:'°C',float_precision:2,transform:'return Number(x)*2;',extend_to:false},{entity:id,name:'Raw',show:{in_header:'raw',in_chart:false},unit:'W'},{entity:id,transform:'return 0;',show:{zero_in_header:false,in_chart:false}},{entity:id,transform:'return NaN;',show:{null_in_header:false,in_chart:false}}]}));
 const m=await p.update(fake(),end);assert.equal(m.header.title,'Heating');assert.equal(m.series.length,1);assert.deepEqual(m.header.values.map(v=>[v.name,v.value,v.unit,v.precision]),[['Processed',16,'°C',2],['Raw',8,'W',1]]);
});
test('soft and absolute yaxis bounds, negative alignment, decimals',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false}],yaxis:[{min:'~-10',max:'|2|',align_to:5,decimals:1}]}));
 const m=await p.update(fake(async()=>[[hist(5,'-7'),hist(60,'8')]]),end);
 assert.equal(m.axes[0].min,-10);assert.equal(m.axes[0].max,12);assert.equal(m.axes[0].decimals,1);
});
test('locale formatting and DST labels do not change timestamps',()=>{
 const t=Date.parse('2026-03-29T01:30:00Z');assert.equal(timeLabel(t,{locale:'pl-PL',timeZone:'Europe/Warsaw',hours12:false}),'03:30');assert.equal(formatValue(21.25,'pl-PL',2),'21,25');
});
test('invalid axis and unsupported header actions are explicit',()=>{
 assert.throws(()=>new DataPipeline(yaml({yaxis:[{align_to:0}]})),/align_to/);
 assert.doesNotThrow(()=>new DataPipeline(yaml({header:{title_actions:{tap_action:{action:'toggle-menu'}}}})));
});

test('offset names match upstream and can be disabled',async()=>{const p=new DataPipeline(yaml({series:[{entity:id,name:'Previous',offset:'-1h',extend_to:false},{entity:id,name:'Hidden offset',offset:'-1h',extend_to:false,show:{offset_in_name:false}}]}));const m=await p.update(fake(),end);assert.deepEqual(m.series.map(s=>s.name),['Previous (-1h)','Hidden offset']);});

import {translateApex,translateAxis} from '../src/legacy/apex-compat';
test('apex_config maps chart, legend, grid, axis and marker presentation',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{height:'350px',background:'#fff',animations:{enabled:false}},legend:{show:false,position:'top'},grid:{borderColor:'#bbb',strokeDashArray:4,xaxis:{lines:{show:true}}},xaxis:{labels:{rotate:-45,style:{fontSize:'12px'}}},markers:{size:3},tooltip:{shared:false}},series:[{entity:id,stroke_dash:2}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.presentation.height,350);assert.equal(o.legend.show,false);assert.equal(o.xAxis.axisLabel.rotate,-45);assert.equal(o.xAxis.splitLine.show,true);assert.deepEqual(o.xAxis.splitLine.lineStyle.type,[4,4]);assert.equal(o.series[0].symbolSize,6);assert.deepEqual(o.series[0].lineStyle.type,[2,2]);assert.equal(o.tooltip.trigger,'item');
});
test('upstream fixture root yaxis array maps visible series in order',async()=>{
 const p=new DataPipeline(yaml({apex_config:{yaxis:[{title:{text:'test1'},opposite:true,decimalsInFloat:1},{title:{text:'Test2'},show:true,decimalsInFloat:1}]},series:[{entity:id},{entity:id,type:'column'}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.yAxis[0].name,'test1');assert.equal(o.yAxis[0].position,'right');assert.equal(o.yAxis[1].name,'Test2');assert.equal(o.series[1].yAxisIndex,1);
});
test('nested upstream yaxis tickAmount and column options',async()=>{
 const p=new DataPipeline(yaml({yaxis:[{min:0,apex_config:{tickAmount:4,title:{text:'Power'}}}],apex_config:{plotOptions:{bar:{columnWidth:'50%',borderRadius:3}}},series:[{entity:id,type:'column'}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.yAxis[0].splitNumber,4);assert.equal(o.yAxis[0].name,'Power');assert.equal(o.series[0].barWidth,'50%');assert.equal(o.series[0].itemStyle.borderRadius,3);
});
test('unsupported apex options and invalid values report exact nested paths',()=>{
 for(const [value,path] of [[{fill:{type:'image'}},'apex_config.fill.image'],[{chart:{zoom:{enabled:true},toolbar:{tools:{download:'<img>'}}}},'apex_config.chart.toolbar.tools.download'],[{xaxis:{labels:{formatter:'not a formatter'}}},'apex_config.xaxis.labels.formatter'],[{chart:{height:'50%'}},'apex_config.chart.height'],[{tooltip:{x:{format:'unknown'}}},'apex_config.tooltip.x.format']]){
  assert.throws(()=>translateApex(value),e=>e.message.includes(path));
 }
 assert.throws(()=>translateAxis({labels:{formatter:'EVAL:foo'}},'yaxis[0].apex_config'),/yaxis\[0\].apex_config.labels.formatter/);
});

test('gradient fills map direction and RGBA opacity to actual engine options',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#336699'}],apex_config:{fill:{type:'gradient',gradient:{type:'vertical',shadeIntensity:0,opacityFrom:0.2,opacityTo:0.8,stops:[20,100]}}}}));
 const o:any=toECharts(await p.update(fake(),end));const g=o.series[0].areaStyle.color;
 assert.equal(g.y2,1);assert.deepEqual(g.colorStops,[{offset:0.2,color:'rgba(51,102,153,0.2)'},{offset:1,color:'rgba(51,102,153,0.8)'}]);
});
test('column threshold color callback preserves strict greater-than boundary and native layout opacity',async()=>{
 const p=new DataPipeline(yaml({experimental:{color_threshold:true},series:[{entity:id,type:'column',color:'#000000',color_threshold:[{value:0,color:'#00ff00'},{value:5,color:'#ff0000',opacity:0.4}]}]}));
 const o:any=toECharts(await p.update(fake(async()=>[[hist(5,'-1'),hist(15,'5'),hist(25,'6'),hist(35,'unknown')]]),end));
 assert.deepEqual(o.series[0].data.map(d=>Array.isArray(d)?d[1]:[d.value[1],d.itemStyle.color,d.itemStyle.opacity]),[[-1,'#00ff00',undefined],[5,'#00ff00',undefined],[6,'#ff0000',undefined],null]);
});
test('now marker uses actual UTC timestamp and zoom maps to ECharts navigation',async()=>{
 const p=new DataPipeline(yaml({now:{show:true,label:'Teraz',color:'#ff0000'},apex_config:{chart:{zoom:{enabled:true,type:'x'},toolbar:{show:true}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].markLine.data[0].xAxis,end.getTime());assert.equal(o.series[0].markLine.label.formatter(),'Teraz');assert.deepEqual(o.dataZoom.map(z=>z.type),['inside','slider']);
});
test('unsupported gradient/threshold cases are explicit',()=>{
 assert.throws(()=>new DataPipeline(yaml({chart_type:'scatter',apex_config:{fill:{type:'gradient'}}})),/non-area/);
 assert.doesNotThrow(()=>new DataPipeline(yaml({series:[{entity:id,color_threshold:[{value:0,color:'red'}]}]})));
 assert.deepEqual(translateApex({fill:{type:'gradient',gradient:{stops:[0,1000]}}}).presentation.gradient.stops,[0,100]);
});

import {thresholdColor} from '../src/adapters/echarts';
test('continuous thresholds interpolate uneven stops and alpha in value coordinates',async()=>{
 const thresholds=[{value:0,color:'#000000',opacity:0.2},{value:10,color:'#ffffff',opacity:0.6},{value:100,color:'#ff0000',opacity:1}];
 assert.equal(thresholdColor(5,thresholds,'#000000'),'rgba(128,128,128,0.4)');
 const p=new DataPipeline(yaml({experimental:{color_threshold:true},series:[{entity:id,type:'area',color_threshold:thresholds,extend_to:false}]}));
 const o:any=toECharts(await p.update(fake(),end),(_axis,v)=>200-v);
 assert.equal(o.series[0].areaStyle.color.global,true);assert.equal(o.series[0].areaStyle.color.y,100);assert.equal(o.series[0].areaStyle.color.y2,200);assert.deepEqual(o.series[0].areaStyle.color.colorStops.map(s=>s.offset),[0,0.9,1]);assert.equal(o.series[0].lineStyle.color,o.series[0].itemStyle.color);assert.equal(o.series[0].areaStyle.opacity,1);
});
test('extrema use original sample values and shifted coordinates, no extension points',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,invert:true,show:{extremas:'time'},extend_to:'end'}]}));
 const m=await p.update(fake(async()=>[[hist(5,'2'),hist(15,'8'),hist(25,'4')]]),end);
 assert.deepEqual(m.series[0].extrema.map(e=>[e.original,e.point[1],e.withTime]),[[2,-2,true],[8,-8,true]]);
 const o:any=toECharts(m);assert.deepEqual(o.series[0].markPoint.data.map(d=>d.value),[2,8]);assert.match(o.series[0].markPoint.label.formatter({dataIndex:1}),/^8/);
});
test('pie and donut use current raw states without history calls',async()=>{
 for(const chart_type of ['pie','donut']){
  const p=new DataPipeline(yaml({chart_type,series:[{entity:id,name:'A'},{entity:id,name:'B',attribute:'temperature'}]}));
  const m=await p.update(fake(async()=>{throw Error('unexpected history')}),end);
  assert.deepEqual(m.series.map(s=>s.scalar),[8,21]);const o:any=toECharts(m);assert.equal(o.series[0].type,'pie');assert.deepEqual(o.series[0].data.map(d=>d.value),[8,21]);assert.equal(Array.isArray(o.series[0].radius),chart_type==='donut');
 }
});
test('radialBar uses original custom min/max normalization and percentage display',async()=>{
 const p=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,min:0,max:20,unit:'W'}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].type,'gauge');assert.equal(o.series[0].data[0].value,40);assert.equal(o.series[0].detail.formatter(),'40%');assert.equal(o.series[0].title.show,true);
 assert.throws(()=>new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,min:20,max:10}]})),/radialBar min\/max/);
});

import {responsivePresentation} from '../src/adapters/echarts';
test('brush separates main and overview series and selects trailing span',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},brush:{selection_span:'30min',apex_config:{chart:{height:100}}},series:[{entity:id,name:'Main'},{entity:id,name:'Overview',show:{in_chart:false,in_brush:true}}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.series.length,1);assert.equal(m.brush.series.length,1);assert.equal(m.brush.series[0].name,'Overview');assert.equal(o.grid.length,2);assert.equal(o.series[1].xAxisIndex,1);assert.equal(o.dataZoom[1].xAxisIndex,0);assert.equal(o.dataZoom[1].startValue,end.getTime()-1800000);assert.equal(m.brush.height,100);
});
test('brush defaults to trailing quarter and is inert without overview membership',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}]}));
 const m=await p.update(fake(),end);assert.equal(m.brush.selectionSpan,1800000);
 const noOverview=await new DataPipeline(yaml({experimental:{brush:true}})).update(fake(),end);assert.equal(noOverview.brush,undefined);
});
test('responsive applies largest breakpoint first then smallest matching override',()=>{
 const p=translateApex({chart:{height:280},legend:{show:true},responsive:[{breakpoint:400,options:{chart:{height:500},legend:{show:false}}},{breakpoint:5000,options:{chart:{height:'auto'}}}]}).presentation;
 assert.equal(responsivePresentation(p,350).height,500);assert.equal(responsivePresentation(p,350).legend.show,false);assert.equal(responsivePresentation(p,700).height,'auto');assert.equal(responsivePresentation(p,6000).height,280);assert.equal(responsivePresentation(p,400).height,'auto');assert.equal(responsivePresentation(p,5000).height,280);
});
test('trusted EVAL x and y labels compile and receive documented arguments',async()=>{
 const p=new DataPipeline(yaml({apex_config:{xaxis:{labels:{formatter:'EVAL:function(value,timestamp){return String(timestamp)}'}},yaxis:{labels:{formatter:'EVAL:function(value){return value+" W"}'}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.xAxis.axisLabel.formatter(end.getTime()),String(end.getTime()));assert.equal(o.yAxis[0].axisLabel.formatter(8),'8 W');
 assert.throws(()=>translateApex({xaxis:{labels:{formatter:'EVAL:function('}}}),/apex_config.xaxis.labels.formatter/);
});

import {validateActions,actionFor} from '../src/lovelace/actions';
import {formatDatePattern} from '../src/core/format';
test('header actions validate exact path, default series tap and explicit override',async()=>{
 const p=new DataPipeline(yaml({header:{show:true,show_states:true,title:'Fixture',title_actions:{tap_action:{action:'navigate',navigation_path:'/lovelace/test'}}},series:[{entity:id,header_actions:{hold_action:{action:'toggle'},double_tap_action:{action:'more-info',entity:'sensor.other'}}}]}));
 const m=await p.update(fake(),end);assert.equal(m.header.actions.tap_action.navigation_path,'/lovelace/test');
 const h=m.header.values[0];assert.equal(actionFor(h.actions,'tap',h.entity).entity,id);assert.equal(h.actions.hold_action.action,'toggle');assert.equal(h.actions.double_tap_action.entity,'sensor.other');
 assert.throws(()=>validateActions({tap_action:{action:'url',url_path:'javascript:alert(1)'}},'header.title_actions'),/url_path/);
 assert.throws(()=>validateActions({tap_action:{action:'navigate',navigation_path:'//example.com'}},'header.title_actions'),/navigation_path/);
});
test('legend uses stable IDs, last values, visibility and initial selection',async()=>{
 const p=new DataPipeline(yaml({experimental:{hidden_by_default:true},series:[{entity:id,name:'Same',unit:'W',show:{hidden_by_default:true}},{entity:id,name:'Same',show:{legend_value:false}},{entity:id,name:'Invisible',show:{in_legend:false}}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.legend.data,['series-0','series-1']);assert.equal(o.legend.selected['series-0'],false);assert.equal(o.legend.formatter('series-0'),'Same: 8 W');assert.equal(o.legend.formatter('series-1'),'Same');assert.notEqual(o.series[0].name,o.series[1].name);
 const engine:any={setOption(v){this.last=v;},getOption(){return {legend:[{selected:{'series-0':true,'series-1':false}}]};},resize(){},dispose(){}};
 const {EChartsRenderer}=await import('../src/adapters/echarts');const r=new EChartsRenderer(engine);r.render(m);r.render(m);assert.equal(engine.last.legend.selected['series-0'],true);assert.equal(engine.last.legend.selected['series-1'],false);
});
test('tooltip formats date in server timezone, units and EVAL values, with null handling',async()=>{
 const p=new DataPipeline(yaml({locale:'pl-PL',apex_config:{tooltip:{x:{format:'dd.MM.yyyy HH:mm'},y:{formatter:'EVAL:function(value){return value+" W"}'}}},series:[{entity:id,name:'Power',invert:true}]}));
 const m=await p.update(fake(),end,'Europe/Warsaw'),o:any=toECharts(m);
 assert.equal(formatDatePattern(end.getTime(),'dd.MM.yyyy HH:mm',m),'01.01.2026 03:00');
 assert.equal(o.tooltip.formatter([{seriesId:'series-0',value:[end.getTime(),-8]}]),'01.01.2026 03:00\nPower: 8 W');
 assert.match(o.tooltip.formatter([{seriesId:'series-0',value:[end.getTime(),null]}]),/Power: N\/A/);
 const hidden=new DataPipeline(yaml({apex_config:{tooltip:{x:{show:false}}},series:[{entity:id,name:'Power',unit:'W'}]}));
 const q:any=toECharts(await hidden.update(fake(),end));assert.equal(q.tooltip.formatter({seriesId:'series-0',value:[end.getTime(),8]}),'Power: 8 W');
});

test('duration formatting preserves upstream moment-duration format and suppresses unit',async()=>{
 const p=new DataPipeline(yaml({header:{show:true,show_states:true},series:[{entity:id,name:'Runtime',unit:'s',show:{as_duration:'second'},transform:'return 3661;'}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.header.values[0].durationFormatter(3661),'1h 1m 1s');assert.equal(o.legend.formatter('series-0'),'Runtime: 1h 1m 1s');assert.match(o.tooltip.formatter({seriesId:'series-0',value:[end.getTime(),3661]}),/Runtime: 1h 1m 1s$/);
});
test('data labels support inverted values, stacked totals and pie percentages',async()=>{
 const p=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'column',show:{datalabels:'total'}},{entity:id,type:'column',show:{datalabels:true}}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].label.formatter({value:[Date.parse(at(60)),8]}),'16');assert.equal(o.series[1].label.formatter({value:[Date.parse(at(60)),8]}),'8');
 const pie=new DataPipeline(yaml({chart_type:'pie',series:[{entity:id,show:{datalabels:'percent'}},{entity:id,show:{datalabels:false}}]}));
 const q:any=toECharts(await pie.update(fake(),end));assert.equal(q.series[0].label.formatter({name:'series-0',percent:50}),'50');assert.equal(q.series[0].label.formatter({name:'series-1',percent:50}),'');
});
test('annotations combine now, x/y ranges and points on correct axes',async()=>{
 const p=new DataPipeline(yaml({now:{show:true,label:'Now'},yaxis:[{id:'a'},{id:'b',opposite:true}],series:[{entity:id,yaxis_id:'a'},{entity:id,yaxis_id:'b'}],apex_config:{annotations:{xaxis:[{x:Date.parse(at(30)),x2:Date.parse(at(60)),fillColor:'#cccccc',opacity:0.2,label:{text:'Period'}}],yaxis:[{y:5,yAxisIndex:1,label:{text:'Limit'}}],points:[{x:Date.parse(at(60)),y:8,seriesIndex:1,label:{text:'Point'}}]}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].markLine.data[0].xAxis,end.getTime());assert.equal(o.series[0].markArea.data[0][0].xAxis,Date.parse(at(30)));assert.equal(o.series[1].markLine.data[0].yAxis,5);assert.deepEqual(o.series[1].markPoint.data[0].coord,[Date.parse(at(60)),8]);
 assert.throws(()=>translateApex({annotations:{xaxis:[{x:0,label:{style:{cssClass:'x;unsafe'}}}]}}),/annotations.xaxis\[0\].label.style.cssClass/);
});
test('minimal layout hides default axes and last updated/version model flags',async()=>{
 const p=new DataPipeline(yaml({layout:'minimal',section_mode:true,show:{loading:false,last_updated:true,version:true},header:{show:true,title:'Native',standard_format:true}}));
 const m=await p.update(fake(),end),o:any=toECharts(m);assert.equal(o.xAxis.axisLabel.show,false);assert.equal(o.yAxis[0].show,false);assert.equal(o.legend.top,0);assert.equal(m.status.loading,false);assert.equal(m.status.lastUpdated,end.getTime());assert.match(m.status.version,/OpenCharts/);assert.equal(m.sectionMode,true);
});

test('inactive experimental thresholds remain inert, as in upstream',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,color_threshold:[{value:0,color:'red'}],show:{header_color_threshold:true}}],header:{show:true,show_states:true,colorize_states:true}}));
 const m=await p.update(fake(),end);assert.equal(m.series[0].thresholds,undefined);assert.equal(m.header.values[0].thresholds,undefined);
});
test('duplicate thresholds create intentional hard transitions at identical values',async()=>{
 const thresholds=[{value:0,color:'#000000'},{value:10,color:'#000000'},{value:10,color:'#ffffff'},{value:20,color:'#ffffff'}];
 const p=new DataPipeline(yaml({experimental:{color_threshold:true},series:[{entity:id,color_threshold:thresholds}]}));
 const o:any=toECharts(await p.update(fake(),end),(_axis,v)=>100-v);
 const stops=o.series[0].lineStyle.color.colorStops;
 assert.deepEqual(stops.map(s=>s.offset),[0,0.5,0.5,1]);assert.equal(stops[1].color,'rgba(255,255,255,1)');assert.equal(stops[2].color,'rgba(0,0,0,1)');
 assert.equal(thresholdColor(9,thresholds,'#000000'),'rgba(0,0,0,1)');assert.equal(thresholdColor(10,thresholds,'#000000'),'rgba(255,255,255,1)');
});
test('homogeneous area stacks use native engine stack without changing source values',async()=>{
 const p=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'area'},{entity:id,type:'area'}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].stack,'default');assert.equal(o.series[1].stack,'default');assert.deepEqual(m.series[0].points,m.series[1].points);
 const mixed=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'area'},{entity:id,type:'column'}]}));const q:any=toECharts(await mixed.update(fake(),end));assert.equal(q.series[0].stack,undefined);assert.equal(q.series[1].stack,'default');
});
test('Browser Mod event action preserves validated event payload',async()=>{
 const browser_mod={command:'toast',message:'Hello'};
 const p=new DataPipeline(yaml({header:{show:true,show_states:true},series:[{entity:id,header_actions:{tap_action:{action:'fire-dom-event',browser_mod}}}]}));
 const m=await p.update(fake(),end);assert.deepEqual(m.header.values[0].actions.tap_action,{action:'fire-dom-event',browser_mod});
});

test('legacy positional axes assign leftover series to last axis per Apex CoreUtils',async()=>{
 const p=new DataPipeline(yaml({apex_config:{yaxis:[{title:{text:'A'}},{title:'B'}]},series:[{entity:id},{entity:id},{entity:id}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.deepEqual(o.series.map(s=>s.yAxisIndex),[0,1,1]);assert.equal(o.yAxis[1].name,'B');
});
test('upstream forecast gradient accepts inert fill field and short opacity arrays',async()=>{
 const p=new DataPipeline(yaml({apex_config:{fill:{type:'gradient',gradient:{fill:'dark',shadeIntensity:0,stops:[20,100],opacityFrom:[0.1],opacityTo:[0.6]}}},series:[{entity:id,type:'area',color:'#336699'},{entity:id,type:'column',color:'#336699'}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].areaStyle.color.colorStops[0].color,'rgba(51,102,153,0.1)');assert.equal(o.series[1].itemStyle.color.colorStops[0].color,'rgba(51,102,153,1)');
 assert.throws(()=>translateApex({fill:{type:'gradient',gradient:{fill:'random'}}}),/gradient.fill/);
});
test('toolbar controls are mapped and dispatch bounded zoom ranges',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true},toolbar:{show:true,tools:{zoom:true,zoomin:true,zoomout:true,pan:true,reset:true}}}}}));
 const m=await p.update(fake(),end),calls=[];const engine:any={setOption(v){calls.push(v)},getOption(){return {dataZoom:[{start:0,end:100}]};},dispatchAction(v){calls.push(v)},resize(){},dispose(){}};
 const {EChartsRenderer}=await import('../src/adapters/echarts');const r=new EChartsRenderer(engine);r.render(m);r.zoom('zoomin');assert.deepEqual(calls.at(-1),{type:'dataZoom',start:25,end:75});r.zoom('reset');assert.deepEqual(calls.at(-1),{type:'dataZoom',start:0,end:100});r.zoom('pan');assert.equal(calls.at(-1).dataZoom[0].moveOnMouseMove,true);
});

test('named climate axes, hidden binary heating scale and compact date labels',async()=>{
 const p=new DataPipeline(yaml({graph_span:'24h',header:{show:false},apex_config:{chart:{height:150},legend:{show:false},tooltip:{x:{format:'HH:mm'}},xaxis:{labels:{format:'HH:mm',style:{fontSize:'10px'}}},yaxis:[{seriesName:'Temperature',title:{text:'Temperature'},decimalsInFloat:0},{seriesName:'Humidity',opposite:true,min:0,max:100},{seriesName:'Heating',show:false,min:0,max:1}]},series:[{entity:id,attribute:'temperature',name:'Temperature',stroke_width:5},{entity:id,attribute:'humidity',name:'Humidity',opacity:0.5},{entity:id,attribute:'hvac_action',name:'Heating',type:'area',opacity:0.5,stroke_width:0,transform:"return x === 'heating' ? 1 : 0;"}]}));
 const sample=(n:number,action:string)=>({...hist(n,'heat',21),attributes:{temperature:21,humidity:55,hvac_action:action}});
 const m=await p.update(fake(async()=>[[sample(0,'idle'),sample(60,'heating')]]),end,'Europe/Warsaw'),o:any=toECharts(m);
 assert.deepEqual(o.series.map(s=>s.yAxisIndex),[0,1,2]);assert.equal(o.yAxis[2].show,false);assert.equal(o.yAxis[2].max,1);assert.equal(o.series[2].lineStyle.width,0);assert.deepEqual(m.series[2].points.slice(0,2).map(p=>p[1]),[0,1]);assert.equal(o.xAxis.axisLabel.formatter(end.getTime()),'03:00');assert.equal(o.xAxis.axisLabel.fontSize,10);
});
test('daily statistics with root stroke and hover marker configuration',async()=>{
 const p=new DataPipeline(yaml({graph_span:'31d',span:{start:'month'},cache:false,update_interval:'10min',yaxis:[{id:'energy',min:0}],apex_config:{chart:{height:285,toolbar:{show:false}},stroke:{curve:'smooth'},markers:{size:0,hover:{size:5}},xaxis:{labels:{datetimeUTC:false}}},series:[{entity:id,yaxis_id:'energy',type:'line',stroke_width:3,extend_to:false,statistics:{type:'change',period:'day',align:'start'},transform:'return x * 1000;'}]}));
 const h=fake();h.callWS=async()=>({[id]:[{start:at(0),end:at(60),change:0.025}]});
 const m=await p.update(h,end,'UTC'),o:any=toECharts(m);assert.equal(m.series[0].points[0][1],25);assert.equal(o.series[0].smooth,true);assert.equal(o.series[0].symbolSize,10);assert.equal(o.series[0].itemStyle.opacity,0);assert.equal(o.series[0].emphasis.itemStyle.opacity,1);
});
test('settled-month negative data generator, explicit gradient end colors and unsigned zero span offset',async()=>{
 const p=new DataPipeline(yaml({graph_span:'31d',span:{start:'month',offset:'0d'},cache:false,yaxis:[{id:'cost',decimals:1}],apex_config:{stroke:{width:0},legend:{show:false,labels:{colors:'#eeeeee'}},fill:{type:'gradient',gradient:{type:'vertical',inverseColors:false,gradientToColors:['#ffffff','#00ff00'],opacityFrom:1,opacityTo:1,stops:[0,100]}},plotOptions:{bar:{columnWidth:'68%',borderRadius:3}},xaxis:{labels:{datetimeUTC:false,format:'dd'}}},series:[{entity:id,name:'Cost',type:'column',yaxis_id:'cost',color:'#ff0000',data_generator:'return [[start.getTime(), 2]];'},{entity:id,name:'Credit',type:'column',yaxis_id:'cost',color:'#0000ff',data_generator:'return [[start.getTime(), -1]];'}]}));
 const m=await p.update(fake(),end,'UTC'),o:any=toECharts(m);assert.equal(m.series[1].points[0][1],-1);assert.equal(o.series[1].itemStyle.color.colorStops[1].color,'rgba(0,255,0,1)');assert.equal(o.legend.textStyle.color,'#eeeeee');assert.equal(o.xAxis.axisLabel.formatter(Date.parse('2026-01-03T12:00:00Z')),'03');assert.equal(o.series[0].barWidth,'68%');
});

test('public stroke API: scalar and per-series width, curve, dash, cap and color',async()=>{
 const p=new DataPipeline(yaml({apex_config:{colors:['#aa0000','#00aa00'],stroke:{show:true,curve:['straight','linestep'],width:[2,4],dashArray:[0,5],colors:['#111111','#222222'],lineCap:'round'}},series:[{entity:id},{entity:id}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(m.series.map(s=>s.color),['#aa0000','#00aa00']);
 assert.equal(o.series[0].lineStyle.width,2);assert.equal(o.series[0].lineStyle.color,'#111111');assert.equal(o.series[0].lineStyle.cap,'round');assert.equal(o.series[0].smooth,false);
 assert.equal(o.series[1].step,'end');assert.equal(o.series[1].lineStyle.width,4);assert.deepEqual(o.series[1].lineStyle.type,[5,5]);
 const off=new DataPipeline(yaml({apex_config:{stroke:{show:false}}}));assert.equal((await off.update(fake(),end)).series[0].width,0);
 assert.throws(()=>translateApex({stroke:{width:[2,-1]}}),/stroke.width/);
});
test('public axis API: logarithmic/reversed/interval, label and border/tick styling',async()=>{
 const p=new DataPipeline(yaml({apex_config:{yaxis:[{reversed:true,logarithmic:true,logBase:2,min:1,max:32,labels:{rotate:20,align:'right',padding:8,style:{fontFamily:'sans-serif',fontWeight:600}},axisBorder:{show:true,color:'#123456',width:2},axisTicks:{show:true,color:'#654321',width:4}}],xaxis:{position:'top',tickAmount:4,title:{text:'Time'},min:start.getTime(),max:end.getTime(),labels:{hideOverlappingLabels:false,style:{fontFamily:'monospace',fontWeight:'bold'}},axisBorder:{show:true,color:'#aaa',height:2},axisTicks:{show:true,height:5}}}}));
 const o:any=toECharts(await p.update(fake(),end));const y=o.yAxis[0],x=o.xAxis;
 assert.equal(y.type,'log');assert.equal(y.logBase,2);assert.equal(y.inverse,true);assert.equal(y.axisLabel.rotate,20);assert.equal(y.axisLabel.margin,8);assert.equal(y.axisLine.lineStyle.width,2);assert.equal(y.axisTick.length,4);assert.equal(y.axisLabel.fontWeight,600);
 assert.equal(x.position,'top');assert.equal(x.name,'Time');assert.equal(x.splitNumber,4);assert.equal(x.axisLabel.hideOverlap,false);assert.equal(x.axisLabel.fontFamily,'monospace');assert.equal(x.axisLine.lineStyle.width,2);assert.equal(x.axisTick.length,5);
 const linear=new DataPipeline(yaml({apex_config:{yaxis:{stepSize:2}}}));assert.equal((toECharts(await linear.update(fake(),end)) as any).yAxis[0].interval,2);
 const log=new DataPipeline(yaml({apex_config:{yaxis:{logarithmic:true}}}));await assert.rejects(log.update(fake(async()=>[[hist(0,'0')]]),end),/positive values/);
 assert.throws(()=>translateApex({yaxis:{logarithmic:true,stepSize:1}}),/stepSize/);
});
test('chart typography, animation timing, grid padding and legend interaction options',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{foreColor:'#334455',fontFamily:'monospace',animations:{enabled:true,speed:900,dynamicAnimation:{enabled:false}}},grid:{padding:{left:7,right:11,top:13,bottom:17}},legend:{inverseOrder:true,fontFamily:'serif',fontWeight:'bold',itemMargin:{horizontal:12},onItemClick:{toggleDataSeries:false}}},series:[{entity:id},{entity:id}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.textStyle.color,'#334455');assert.equal(o.textStyle.fontFamily,'monospace');assert.equal(o.animationDuration,900);assert.equal(o.animationDurationUpdate,0);assert.deepEqual(o.legend.data,['series-1','series-0']);assert.equal(o.legend.selectedMode,false);assert.equal(o.legend.itemGap,12);assert.equal(o.legend.textStyle.fontWeight,'bold');assert.equal(o.grid.left,62);assert.equal(o.grid.right,66);assert.equal(o.grid.top,28);assert.equal(o.grid.bottom,72);
});

test('solid fill colors override while authored opacity arrays follow native layout prefix',async()=>{
 const p=new DataPipeline(yaml({apex_config:{fill:{type:'solid',colors:['#aa0000','#00aa00'],opacity:[0.3,0.8]}},series:[{entity:id,type:'area',color:'#112233'},{entity:id,type:'column'}]}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].areaStyle.color,'#aa0000');assert.equal(o.series[0].areaStyle.opacity,0.7);assert.equal(o.series[0].lineStyle.color,'#112233');assert.equal(o.series[1].itemStyle.color,'#00aa00');assert.equal(o.series[1].itemStyle.opacity,1);
});
test('explicit multi-stop gradients preserve hard color transitions and diagonal direction',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area'}],apex_config:{fill:{type:'gradient',gradient:{type:'diagonal2',colorStops:[{offset:0,color:'#ff0000',opacity:0.2},{offset:40,color:'#ff0000',opacity:1},{offset:40,color:'#0000ff',opacity:0.5},{offset:100,color:'#0000ff',opacity:0.9}]}}}}));
 const o:any=toECharts(await p.update(fake(),end));const g=o.series[0].areaStyle.color;assert.equal(g.x,1);assert.equal(g.x2,0);assert.equal(g.y2,1);assert.deepEqual(g.colorStops.map(s=>s.offset),[0,0.4,0.4,1]);assert.equal(g.colorStops[2].color,'rgba(0,0,255,0.5)');
 assert.throws(()=>translateApex({fill:{type:'gradient',gradient:{colorStops:[{offset:60,color:'#fff',opacity:1},{offset:10,color:'#000',opacity:1}]}}}),/colorStops/);
});
test('per-series markers preserve sizes, shape, border, opacity, offset and hover size',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{markers:{size:[3,5],shape:['diamond','square'],colors:['#112233','#445566'],strokeColors:'#fff',strokeWidth:[1,2],fillOpacity:0.6,offsetX:2,offsetY:-3,hover:{sizeOffset:2}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.deepEqual(o.series.map(s=>s.symbol),['diamond','rect']);assert.deepEqual(o.series.map(s=>s.symbolSize),[6,10]);assert.equal(o.series[1].itemStyle.borderWidth,2);assert.equal(o.series[0].itemStyle.borderColor,'#fff');assert.equal(o.series[1].itemStyle.opacity,0.6);assert.deepEqual(o.series[0].symbolOffset,[2,-3]);assert.equal(o.series[1].emphasis.scale,1.4);
 assert.throws(()=>translateApex({markers:{shape:'unsupported'}}),/markers.shape/);
});
test('tooltip per-series title and value callbacks, ordering, selection and empty filtering',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'One'},{entity:id,name:'Two'},{entity:id,name:'Three'}],apex_config:{tooltip:{x:{show:false},enabledOnSeries:[0,1],inverseOrder:true,hideEmptySeries:true,theme:'dark',style:{fontSize:'13px',fontFamily:'monospace'},y:[{formatter:'EVAL:function(v){return v+" W"}',title:{formatter:'EVAL:function(n){return n+"!"}'}},{formatter:'EVAL:function(v){return v+" V"}'},{}]}}}));
 const o:any=toECharts(await p.update(fake(),end));const params=[{seriesId:'series-0',value:[end.getTime(),8]},{seriesId:'series-1',value:[end.getTime(),12]},{seriesId:'series-2',value:[end.getTime(),30]}];
 assert.equal(o.tooltip.formatter(params),'Two: 12 V\nOne!: 8 W');assert.equal(o.tooltip.formatter([{...params[0],value:[end.getTime(),0]},params[1]]),'Two: 12 V');assert.equal(o.tooltip.backgroundColor,'#292929');assert.equal(o.tooltip.textStyle.fontSize,13);
});

test('column ranges, signed end radius, background and label position',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'column',data_generator:'return [[start.getTime(),-5],[start.getTime()+60000,8]];',show:{datalabels:true}}],apex_config:{plotOptions:{bar:{columnWidth:60,borderRadius:4,borderRadiusApplication:'end',colors:{ranges:[{from:-10,to:0,color:'#f00'},{from:1,to:10,color:'#0f0'}],backgroundBarColors:['#ccc'],backgroundBarOpacity:0.3,backgroundBarRadius:2},dataLabels:{position:'center'}}}}}));
 const o:any=toECharts(await p.update(fake(),end));const s=o.series[0];assert.equal(s.barWidth,'60%');assert.equal(s.showBackground,true);assert.equal(s.backgroundStyle.opacity,0.3);assert.equal(s.backgroundStyle.borderRadius,2);assert.equal(s.label.position,'inside');assert.equal(s.data[0].itemStyle.color,'#f00');assert.deepEqual(s.data[0].itemStyle.borderRadius,[0,0,4,4]);assert.deepEqual(s.data[1].itemStyle.borderRadius,[4,4,0,0]);assert.equal(s.data[1].itemStyle.color,'#0f0');
 assert.equal(translateApex({plotOptions:{bar:{horizontal:true}}}).presentation.bar?.horizontal,true);
});
test('donut partial arc, scale, hole, pixel offset and selection',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',apex_config:{plotOptions:{pie:{startAngle:-90,endAngle:90,customScale:0.5,offsetX:20,offsetY:-10,expandOnClick:false,dataLabels:{minAngleToShowLabel:15},donut:{size:'60%'}}}}}));
 const o:any=toECharts(await p.update(fake(),end),undefined,{width:600,height:400}),s=o.series[0];assert.equal(s.startAngle,180);assert.equal(s.endAngle,0);assert.ok(Math.abs(parseFloat(s.radius[0])-21.6)<1e-8);assert.equal(s.radius[1],'36%');assert.equal(s.center[0],320);assert.ok(Math.abs(s.center[1]-174)<1e-8);assert.equal(s.selectedMode,false);assert.equal(s.minShowLabelAngle,15);
 assert.throws(()=>translateApex({plotOptions:{pie:{startAngle:90,endAngle:0}}}),/startAngle\/endAngle/);
});
test('radial track styling, geometry, order and custom percentage labels',async()=>{
 const p=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,min:0,max:20}],apex_config:{plotOptions:{radialBar:{startAngle:-90,endAngle:90,hollow:{size:'60%'},track:{show:true,background:'#ff0000',opacity:0.5,strokeWidth:'50%',margin:3},dataLabels:{name:{show:true,color:'#123456',offsetY:-10},value:{show:true,fontSize:'18px',formatter:'EVAL:function(v){return v+" percent"}'}}}}}}));
 const s:any=(toECharts(await p.update(fake(),end),undefined,{width:600,height:400}).series as any[])[0];assert.equal(s.startAngle,180);assert.equal(s.endAngle,0);assert.equal(s.radius,150);assert.equal(s.progress.width,60);assert.equal(s.axisLine.lineStyle.width,30);assert.equal(s.axisLine.lineStyle.color[0][1],'rgba(255,0,0,0.5)');assert.equal(s.title.show,true);assert.equal(s.title.color,'#123456');assert.equal(s.detail.fontSize,18);assert.equal(s.detail.formatter(),'40 percent');
 const multi=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id},{entity:id}],apex_config:{plotOptions:{radialBar:{inverseOrder:true,track:{show:false}}}}}));const o:any=toECharts(await multi.update(fake(),end));assert.equal(o.series[0].axisLine.show,false);assert.ok(parseFloat(o.series[0].radius)<parseFloat(o.series[1].radius));
});

test('chart title, subtitle, and no-data message have separate placement and typography',async()=>{
 const p=new DataPipeline(yaml({apex_config:{title:{text:'Power',align:'center',margin:8,style:{fontSize:'18px',fontWeight:600}},subtitle:{text:'Daily',floating:true,offsetY:2},noData:{text:'No samples',verticalAlign:'bottom',style:{color:'#f00'}}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m,undefined,{width:600,height:400});assert.equal(o.title.length,2);assert.equal(o.title[0].left,300);assert.equal(o.title[0].textStyle.fontSize,18);assert.equal(o.grid.top,49);
 const empty:any=toECharts({...m,series:m.series.map(s=>({...s,points:[]}))},undefined,{width:600,height:400});assert.equal(empty.title[2].text,'No samples');assert.equal(empty.title[2].textStyle.color,'#f00');
});
test('legend filters null/zero series and supports name formatter and dimensions',async()=>{
 const p=new DataPipeline(yaml({apex_config:{legend:{showForSingleSeries:false,showForNullSeries:false,showForZeroSeries:false,formatter:'EVAL:function(n){return n+"!"}',markers:{size:4},width:200,height:40}},series:[{entity:id,name:'One'},{entity:id,name:'Zero'},{entity:id,name:'Empty'}]}));
 const m=await p.update(fake(),end),o:any=toECharts({...m,series:m.series.map((s,i)=>i===1?{...s,points:[[end.getTime(),0]]}:i===2?{...s,points:[[end.getTime(),null]]}:s)});
 assert.deepEqual(o.legend.data,['series-0']);assert.equal(o.legend.show,false);assert.equal(o.legend.formatter('series-0'),'One!');assert.equal(o.legend.itemWidth,8);assert.equal(o.legend.width,200);
});
test('data label subset uses explicit series selection, offsets, font and background',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{dataLabels:{enabled:true,enabledOnSeries:[1],textAnchor:'end',offsetX:3,offsetY:-4,style:{fontFamily:'monospace',fontWeight:'bold',fontSize:'12px'},background:{enabled:true,foreColor:'#fff',backgroundColor:'#000',padding:4,borderRadius:2,borderWidth:1,borderColor:'#aaa'}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].label.show,false);const l=o.series[1].label;assert.equal(l.show,true);assert.equal(l.align,'right');assert.deepEqual(l.offset,[3,-4]);assert.equal(l.backgroundColor,'#000');assert.equal(l.fontWeight,'bold');assert.equal(l.color,'#fff');
});
test('annotations preserve multiline text, label styling and point marker shape',async()=>{
 const p=new DataPipeline(yaml({apex_config:{annotations:{yaxis:[{y:5,borderWidth:3,label:{text:['Limit','Power'],borderColor:'#f00',borderRadius:3,style:{background:'#fff',color:'#000',fontSize:'12px',padding:{top:2,left:4}}}}],points:[{x:end.getTime(),y:8,marker:{shape:'diamond',size:5,strokeColor:'#aaa',strokeWidth:2,offsetX:1},label:{text:'Point',offsetY:4}}]}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].markLine.data[0].lineStyle.width,3);const label=o.series[0].markLine.data[0].label;assert.equal(label.formatter(),'Limit\nPower');assert.equal(label.backgroundColor,'#fff');assert.deepEqual(label.padding,[2,0,0,4]);const point=o.series[0].markPoint.data[0];assert.equal(point.symbol,'diamond');assert.equal(point.symbolSize,10);assert.equal(point.itemStyle.borderWidth,2);assert.deepEqual(point.symbolOffset,[1,0]);
});

test('fixed tooltip positions use actual viewport and content dimensions',async()=>{
 const p=new DataPipeline(yaml({apex_config:{tooltip:{intersect:true,fixed:{enabled:true,position:'bottomRight',offsetX:-2,offsetY:3}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.tooltip.trigger,'item');assert.equal(o.tooltip.confine,true);assert.deepEqual(o.tooltip.position(null,null,null,null,{viewSize:[600,400],contentSize:[100,80]}),[490,315]);
});
test('timeline grid bands, crosshair strokes, axis titles and fixed time range',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true,allowMouseWheelZoom:false}},grid:{row:{colors:['#aaa','#bbb'],opacity:0.2},column:{colors:['#ccc'],opacity:0.3}},xaxis:{range:3600000,stepSize:60000,crosshairs:{show:true,stroke:{color:'#123456',width:2,dashArray:4}},title:{text:'Clock',style:{color:'#abc',fontSize:'14px'}},labels:{offsetX:3,offsetY:2}},yaxis:{forceNiceScale:true,crosshairs:{show:false},title:{text:'Power',rotate:-90,style:{fontWeight:600}},labels:{offsetX:2,offsetY:3}}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m);assert.equal(o.xAxis.min,m.end-3600000);assert.equal(o.xAxis.minInterval,60000);assert.equal(o.xAxis.maxInterval,60000);assert.equal(o.xAxis.axisPointer.lineStyle.width,2);assert.deepEqual(o.xAxis.axisPointer.lineStyle.type,[4,4]);assert.equal(o.xAxis.nameTextStyle.fontSize,14);assert.deepEqual(o.xAxis.axisLabel.padding,[0,0,0,6]);assert.deepEqual(o.xAxis.splitArea.areaStyle.color,['#ccc']);assert.equal(o.yAxis[0].axisPointer.show,false);assert.equal(o.yAxis[0].scale,true);assert.equal(o.yAxis[0].nameRotate,-90);assert.equal(o.yAxis[0].nameTextStyle.fontWeight,600);assert.equal(o.yAxis[0].splitArea.areaStyle.opacity,0.2);assert.equal(o.dataZoom[0].zoomOnMouseWheel,false);
 assert.equal(translateApex({xaxis:{min:1,range:100}}).presentation.x!.range,100);
});

test('discrete markers override selected points, preserve samples and use custom shapes',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id}],apex_config:{markers:{shape:'star',size:3,strokeColors:'#fff',strokeOpacity:0.5,strokeDashArray:2,discrete:[{seriesIndex:0,dataPointIndex:1,size:6,shape:'sparkle',fillColor:'#f00',strokeColor:'#000'}]}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m),s=o.series[0];assert.match(s.symbol,/^path:\/\//);assert.equal(s.itemStyle.borderColor,'rgba(255,255,255,0.5)');assert.deepEqual(s.itemStyle.borderType,[2,2]);assert.equal(s.data[1].symbolSize,12);assert.match(s.data[1].symbol,/^path:\/\//);assert.deepEqual(s.data[1].value,m.series[0].points[1]);assert.equal(s.data[1].itemStyle.color,'#f00');
 assert.throws(()=>new DataPipeline(yaml({apex_config:{markers:{discrete:[{seriesIndex:2,dataPointIndex:0,size:2}]}}})),/seriesIndex/);
});
test('native pattern fills use transparent base, per-series pattern, and bounded tile size',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#f00'},{entity:id,type:'column',color:'#0f0'}],apex_config:{fill:{type:'pattern',opacity:0.5,pattern:{style:['slantedLines','squares'],width:8,height:10,strokeWidth:2}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].areaStyle.color,'transparent');assert.equal(o.series[0].itemStyle.decal.rotation,Math.PI/4);assert.equal(o.series[0].itemStyle.decal.color,'rgba(255,0,0,0.5)');assert.equal(o.series[1].itemStyle.color,'transparent');assert.match(o.series[1].itemStyle.decal.symbol,/^path:\/\//);
 assert.throws(()=>translateApex({fill:{type:'pattern',pattern:{width:2,strokeWidth:5}}}),/strokeWidth/);
});
test('ordinary timeline zoom survives data refresh and event listener is removed on dispose',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true}}}})),m=await p.update(fake(),end);let handler,removed=false;const e:any={setOption(v){this.last=v;},getOption(){return {dataZoom:[{start:20,end:70}]};},resize(){},dispose(){},on(event,fn){assert.equal(event,'datazoom');handler=fn;},off(event,fn){removed=event==='datazoom'&&fn===handler;}};
 const {EChartsRenderer}=await import('../src/adapters/echarts');const r=new EChartsRenderer(e);r.render(m);r.render(m);assert.equal(e.last.dataZoom[0].start,20);assert.equal(e.last.dataZoom[0].end,70);r.dispose();assert.equal(removed,true);
});

test('horizontal columns transpose time and value axes without changing sample order',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'column',data_generator:'return [[start.getTime(),-5],[start.getTime()+60000,8]];'}],apex_config:{plotOptions:{bar:{horizontal:true,barHeight:'50%',borderRadius:4,borderRadiusApplication:'end'}}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m),s=o.series[0];assert.equal(o.yAxis.type,'time');assert.equal(o.yAxis.inverse,true);assert.equal(o.xAxis[0].type,'value');assert.deepEqual(s.encode,{x:1,y:0});assert.equal(s.barWidth,'50%');assert.deepEqual(s.data[0].value,m.series[0].points[0]);assert.deepEqual(s.data[0].itemStyle.borderRadius,[4,0,0,4]);assert.deepEqual(s.data[1].itemStyle.borderRadius,[0,4,4,0]);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{plotOptions:{bar:{horizontal:true}}}})),/horizontal/);
});
test('distributed columns cycle explicit palette independently of sample values',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{colors:['#f00','#0f0'],plotOptions:{bar:{distributed:true}}}}));const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].data[0].itemStyle.color,'#f00');assert.equal(o.series[0].data[1].itemStyle.color,'#0f0');
});

test('named theme palettes, monochrome colors, explicit foreground and tooltip theme',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{theme:{palette:'palette10',mode:'dark'}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m);assert.deepEqual(m.series.map(s=>s.color),['#A300D6','#7D02EB']);assert.equal(o.textStyle.color,'#f6f7f8');assert.equal(o.tooltip.backgroundColor,'#292929');
 const mono=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{colors:['#f00'],theme:{monochrome:{enabled:true,color:'#000000',shadeTo:'light',shadeIntensity:1}}}}));assert.deepEqual((await mono.update(fake(),end)).series.map(s=>s.color),['#000000','#808080']);
 assert.throws(()=>translateApex({theme:{palette:'palette99'}}),/theme.palette/);
});
test('floating legend preserves plot space, custom names, marker shapes and disabled hover link',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{legend:{position:'left',floating:true,offsetX:12,offsetY:-4,width:200,customLegendItems:['First','Second'],markers:{shape:'diamond',strokeWidth:2},itemMargin:{vertical:8},onItemHover:{highlightDataSeries:false}}}}));
 const o:any=toECharts(await p.update(fake(),end),undefined,{width:800,height:400});assert.equal(o.legend.left,12);assert.equal(o.legend.top,196);assert.equal(o.grid.left,55);assert.equal(o.legend.formatter('series-1'),'Second');assert.equal(o.legend.selectedMode,false);assert.equal(o.legend.icon,'diamond');assert.equal(o.legend.itemStyle.borderWidth,2);assert.equal(o.legend.itemGap,8);assert.equal(o.series[0].legendHoverLink,false);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{legend:{customLegendItems:['A','B']}}})),/series count/);
});

test('local CSV export aligns uneven timestamps, escapes fields and neutralizes formula text',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'=formula',data_generator:'return [[start.getTime(),-5],[start.getTime()+60000,8]];'},{entity:id,name:'With;delimiter',data_generator:'return [[start.getTime()+60000,4]];'}],apex_config:{chart:{toolbar:{tools:{download:true},export:{csv:{filename:'test',columnDelimiter:';',headerCategory:'Time',categoryFormatter:'EVAL:function(t){return String(t)}'}}}}}}));
 const m=await p.update(fake(),end),{csvExport,exportFilename}=await import('../src/core/export');assert.equal(m.presentation.download,true);const csv=csvExport(m);assert.match(csv,/Time;'=formula;"With;delimiter"/);assert.match(csv,/;-5;/);assert.match(csv,/;8;4/);assert.equal(exportFilename(m,'csv'),'test.csv');assert.doesNotMatch(csvExport(m,{'series-0':false}),/=formula/);
 assert.throws(()=>translateApex({chart:{toolbar:{tools:{download:true},export:{csv:{columnDelimiter:'\n'}}}}}),/columnDelimiter/);
});
test('state filters map explicit hover and active color styling with selection mode',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'column',color:'#808080'}],apex_config:{states:{hover:{filter:{type:'lighten'}},active:{allowMultipleDataPointsSelection:true,filter:{type:'darken'}}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].selectedMode,'multiple');assert.equal(o.series[0].emphasis.itemStyle.color,'rgba(176,176,176,1)');assert.equal(o.series[0].select.itemStyle.color,'rgba(72,72,72,1)');assert.throws(()=>translateApex({states:{hover:{filter:{type:'unsupported'}}}}),/filter.type/);
});

test('donut center labels support a trusted total context, hover and always-visible total',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id,name:'First'},{entity:id,name:'Second',attribute:'temperature'}],apex_config:{plotOptions:{pie:{donut:{size:'60%',background:'#222',labels:{show:true,name:{formatter:'EVAL:function(n){return n+"!"}'},value:{formatter:'EVAL:function(v){return v+" W"}'},total:{show:true,label:'Combined',formatter:'EVAL:function(w){return w.globals.seriesTotals.reduce((a,b)=>a+b,0)+" W"}'}}}}}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m);const g=o.graphic;assert.equal(g[0].style.fill,'#222');assert.equal(g[1].style.text,'Combined');assert.equal(g[2].style.text,'29 W');
 const hover:any=toECharts(m,undefined,{width:800,height:400},'series-1');assert.equal(hover.graphic[1].style.text,'Second!');assert.equal(hover.graphic[2].style.text,'21 W');
 const {EChartsRenderer}=await import('../src/adapters/echarts');const handlers=new Map(),e:any={setOption(v){this.last=v;},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n,f){assert.equal(handlers.get(n),f);handlers.delete(n);}};
 const r=new EChartsRenderer(e);r.render(m);handlers.get('mouseover')({componentType:'series',name:'series-1'});assert.equal(e.last.graphic[2].style.text,'21 W');handlers.get('mouseout')();assert.equal(e.last.graphic[2].style.text,'29 W');r.dispose();assert.equal(handlers.size,0);
 const always:any=toECharts({...m,presentation:{...m.presentation,pie:{...m.presentation.pie,labels:{...m.presentation.pie.labels,total:{...m.presentation.pie.labels.total,always:true}}}}},undefined,{width:800,height:400},'series-1');assert.equal(always.graphic[1].style.text,'Combined');
});
test('multi-ring radial center displays mean normalized percent and selected ring on hover',async()=>{
 const p=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'One',min:0,max:20},{entity:id,name:'Two',min:0,max:10}],apex_config:{plotOptions:{radialBar:{hollow:{size:'50%',background:'#333',margin:5},dataLabels:{show:true,total:{show:true,label:'Mean'}}}}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m);assert.equal(o.graphic[1].style.text,'Mean');assert.equal(o.graphic[2].style.text,'60%');assert.ok(o.series.every(s=>!s.detail.show));assert.equal(o.graphic[0].shape.r,70);
 const hover:any=toECharts(m,undefined,{width:800,height:400},'series-1');assert.equal(hover.graphic[2].style.text,'80%');
});

test('chart lifecycle and point callbacks use detached public metadata and remove listeners',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{id:'fixture',events:{beforeMount:'EVAL:function(c){globalThis.__ocEvents.push(["before",c.id]);}',mounted:'EVAL:function(c){globalThis.__ocEvents.push(["mounted",c.w.globals.seriesNames[0]]);}',updated:'EVAL:function(){globalThis.__ocEvents.push(["updated"]);}',click:'EVAL:function(e,c,o){globalThis.__ocEvents.push(["click",o.seriesIndex,o.dataPointIndex,o.value]);}',legendClick:'EVAL:function(c,i,o){globalThis.__ocEvents.push(["legend",i,o.selected["series-0"]]);}'}}},series:[{entity:id,name:'Test'}]}));
 const m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');const handlers=new Map(),e:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n,f){assert.equal(handlers.get(n),f);handlers.delete(n);}};
 const events=[];(globalThis as any).__ocEvents=events;
 try{const r=new EChartsRenderer(e);r.render(m);handlers.get('click')({componentType:'series',seriesId:'series-0',dataIndex:0});handlers.get('legendselectchanged')({name:'series-0',selected:{'series-0':false}});r.render(m);assert.deepEqual(events,[['before','fixture'],['mounted','Test'],['click',0,0,m.series[0].points[0][1]],['legend',0,false],['updated']]);r.dispose();assert.equal(handlers.size,0);}
 finally{delete (globalThis as any).__ocEvents;}
 assert.throws(()=>translateApex({chart:{events:{beforeZoom:'not a callback'}}}),/beforeZoom/);
});
test('group zoom synchronizes absolute windows, clips range and avoids feedback',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{group:'fixture',zoom:{enabled:true},toolbar:{autoSelected:'zoom'},events:{zoomed:'EVAL:function(c,o){globalThis.__ocWindows.push(o.xaxis);}'}}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map();return {handlers,actions:[],setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},dispatchAction(a,o){this.actions.push([a,o]);if(!o?.silent)handlers.get('datazoom')?.(a);}};}
 const a=engine(),b=engine(),c=engine(),r1=new EChartsRenderer(a),r2=new EChartsRenderer(b),r3=new EChartsRenderer(c),windows=[];(globalThis as any).__ocWindows=windows;
 try{const fixed={...m,start:start.getTime(),end:end.getTime()};r1.render(fixed);r2.render({...fixed,start:fixed.start-3600000});r3.render({...fixed,presentation:{...m.presentation,group:'other'}});a.handlers.get('datazoom')({start:25,end:75});const zooms=b.actions.filter(a=>a[0].type==='dataZoom');assert.equal(zooms.length,1);assert.equal(c.actions.filter(a=>a[0].type==='dataZoom').length,0);assert.equal(zooms[0][1].silent,true);assert.equal(zooms[0][0].dataZoomId,'opencharts-zoom-x');assert.equal(zooms[0][0].startValue,fixed.start+(fixed.end-fixed.start)*0.25);assert.equal(zooms[0][0].endValue,fixed.start+(fixed.end-fixed.start)*0.75);assert.equal(windows.length,2);r2.dispose();a.handlers.get('datazoom')({start:0,end:100});assert.equal(b.actions.filter(a=>a[0].type==='dataZoom').length,1);}
 finally{r1.dispose();r2.dispose();r3.dispose();delete (globalThis as any).__ocWindows;}
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{group:'no-zoom'}}})),/chart.group/);
});

test('vertical and combined zoom use distinct axis controls and restore each range on refresh',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true,type:'xy'},toolbar:{show:true}},yaxis:{min:0,max:100}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.dataZoom.map(z=>[z.id,z.xAxisIndex,z.yAxisIndex]),[['opencharts-zoom-x',0,undefined],['opencharts-slider-x',0,undefined],['opencharts-zoom-y',undefined,0],['opencharts-slider-y',undefined,0]]);
 const e:any={actions:[],setOption(v){this.last=v},getOption(){return {dataZoom:o.dataZoom.map(z=>({...z,start:z.yAxisIndex===0?10:20,end:z.yAxisIndex===0?90:60}))}},resize(){},dispose(){},dispatchAction(v){this.actions.push(v)}};
 const {EChartsRenderer}=await import('../src/adapters/echarts');const r=new EChartsRenderer(e);r.render(m);r.zoom('zoomin');assert.deepEqual(e.actions.at(-1),{type:'dataZoom',batch:[{dataZoomId:'opencharts-zoom-x',start:30,end:50},{dataZoomId:'opencharts-zoom-y',start:30,end:70}]});r.render(m);assert.equal(e.last.dataZoom[0].start,20);assert.equal(e.last.dataZoom[2].start,10);r.zoom('reset');assert.ok(e.actions.at(-1).batch.every(z=>z.start===0&&z.end===100));r.dispose();
 const y=new DataPipeline(yaml({apex_config:{chart:{zoom:{type:'y'}}}}));const oy:any=toECharts(await y.update(fake(),end));assert.equal(oy.dataZoom[0].yAxisIndex,0);assert.equal(oy.dataZoom[0].xAxisIndex,undefined);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{group:'bad',zoom:{type:'xy'}}}})),/chart.group/);
});
test('autoScaleYaxis enables filtering and keeps explicit native bounds',async()=>{
 const p=new DataPipeline(yaml({yaxis:[{id:'value',min:0,max:'auto'}],series:[{entity:id,yaxis_id:'value'}],apex_config:{chart:{zoom:{autoScaleYaxis:true}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.axes[0].min,0);assert.equal(m.axes[0].max,undefined);assert.equal(o.yAxis[0].max,'dataMax');assert.equal(o.dataZoom[0].filterMode,'filter');
 assert.throws(()=>translateApex({chart:{zoom:{type:'y',autoScaleYaxis:true}}}),/autoScaleYaxis/);
 assert.throws(()=>new DataPipeline(yaml({yaxis:[{min:'~0'}],apex_config:{chart:{zoom:{autoScaleYaxis:true}}}})),/autoScaleYaxis/);
});

test('range selection styles and initial bounds, zoomedArea and native brush action',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{selection:{enabled:true,type:'xy',fill:{color:'#ff0000',opacity:0.2},stroke:{color:'#0000ff',opacity:0.5,width:2,dashArray:4},xaxis:{min:start.getTime(),max:end.getTime()},yaxis:{min:0,max:10}},zoom:{type:'xy',zoomedArea:{fill:{color:'#00ff00',opacity:0.3},stroke:{width:3,color:'#112233',opacity:0.6}}},toolbar:{autoSelected:'selection',tools:{selection:true,zoom:true}},events:{selection:'EVAL:function(c,o){globalThis.__ocRanges.push(o);}'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.brush.brushType,'rect');assert.equal(o.brush.brushStyle.color,'rgba(255,0,0,0.2)');assert.equal(o.brush.brushStyle.borderColor,'rgba(0,0,255,0.5)');assert.deepEqual(o.brush.brushStyle.borderType,[4,4]);
 const handlers=new Map(),e:any={actions:[],options:[],setOption(v){this.last=v;this.options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},dispatchAction(a,o){this.actions.push([a,o]);}};
 const {EChartsRenderer}=await import('../src/adapters/echarts');const r=new EChartsRenderer(e),ranges=[];(globalThis as any).__ocRanges=ranges;
 try{r.render(m);assert.ok(e.actions.some(a=>a[0].type==='brush'&&a[0].areas?.[0]?.coordRange[1][1]===10));handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[1,2],[9,3]]}]});assert.deepEqual(ranges,[{xaxis:{min:1,max:2},yaxis:{min:3,max:9}}]);r.zoom('zoom');assert.equal(e.options.filter(v=>v.brush?.brushStyle).at(-1).brush.brushStyle.borderColor,'rgba(17,34,51,0.6)');handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[1,2],[3,9]]}]});assert.deepEqual(e.actions.at(-1)[0],{type:'dataZoom',batch:[{dataZoomId:'opencharts-zoom-x',startValue:1,endValue:2},{dataZoomId:'opencharts-zoom-y',startValue:3,endValue:9}]});r.dispose();assert.equal(handlers.size,0);}
 finally{delete (globalThis as any).__ocRanges;}
 assert.throws(()=>translateApex({chart:{selection:{enabled:true,type:'xy',xaxis:{min:1,max:2}}}}),/initial bounds/);
});
test('group pointer events synchronize absolute timestamp, nearest sample and hide on leave',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{group:'pointer-fixture',zoom:{enabled:true}}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map();return {handlers,actions:[],setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},dispatchAction(a,o){this.actions.push([a,o]);if(!o?.silent)handlers.get('updateAxisPointer')?.(a);}};}
 const a=engine(),b=engine(),r1=new EChartsRenderer(a),r2=new EChartsRenderer(b),t=m.series[0].points[0][0],fixed={...m,start:t-1,end:Math.max(t+1,m.end??0)};r1.render(fixed);r2.render(fixed);a.handlers.get('updateAxisPointer')({axesInfo:[{axisDim:'x',axisIndex:0,value:t}]});assert.equal(b.actions.length,1);assert.equal(b.actions[0][0].axesInfo[0].value,t);assert.equal(b.actions[0][0].dataIndex,0);assert.equal(b.actions[0][1].silent,true);a.handlers.get('globalout')();assert.equal(b.actions.at(-1)[0].currTrigger,'leave');r2.dispose();r1.dispose();assert.equal(a.handlers.size,0);assert.equal(b.handlers.size,0);
});
test('dataPointSelection callback exposes per-series selected point indices',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{chart:{events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocSelected=o.selectedDataPoints;}'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);assert.equal(o.series[0].selectedMode,'single');
 const {EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),e:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)}};const r=new EChartsRenderer(e);
 try{r.render(m);handlers.get('selectchanged')({selected:[{seriesIndex:1,dataIndex:[0,1]}]});assert.deepEqual((globalThis as any).__ocSelected,[[],[0,1]]);}
 finally{r.dispose();delete (globalThis as any).__ocSelected;}
});

test('chart and data label shadows, label palette and independent background opacity',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area'},{entity:id,type:'column'}],apex_config:{chart:{dropShadow:{enabled:true,enabledOnSeries:[1],color:['#ff0000','#0000ff'],opacity:0.4,blur:6,top:3,left:-2}},dataLabels:{enabled:true,style:{colors:['#ff0000','#00ff00']},dropShadow:{enabled:true,color:'#000',opacity:0.3,blur:2},background:{enabled:true,backgroundColor:'#ffffff',opacity:0.25,dropShadow:{enabled:true,color:'#333',blur:5}}}}}));
 const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].lineStyle.shadowBlur,undefined);assert.equal(o.series[1].itemStyle.shadowColor,'rgba(0,0,255,0.4)');assert.equal(o.series[1].itemStyle.shadowOffsetX,-2);assert.equal(o.series[1].itemStyle.shadowOffsetY,3);assert.equal(o.series[0].label.color,'#ff0000');assert.equal(o.series[1].label.color,'#00ff00');assert.equal(o.series[0].label.backgroundColor,'rgba(255,255,255,0.25)');assert.equal(o.series[0].label.textShadowBlur,2);assert.equal(o.series[0].label.shadowBlur,5);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{dropShadow:{enabled:true,enabledOnSeries:[4]}}}})),/enabledOnSeries/);
});
test('distributed data label colors preserve source points and point order',async()=>{
 const p=new DataPipeline(yaml({apex_config:{dataLabels:{enabled:true,distributed:true,style:{colors:['#f00','#0f0']}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].data[0].label.color,'#f00');assert.equal(o.series[0].data[1].label.color,'#0f0');assert.deepEqual(o.series[0].data[1].value,m.series[0].points[1]);
});
test('sparkline, toolbar positioning and gradual animation delay are independent',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{sparkline:{enabled:true},animations:{enabled:true,animateGradually:{enabled:true,delay:20}},toolbar:{tools:{download:true},offsetX:4,offsetY:-2}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.xAxis.show,false);assert.equal(o.yAxis[0].show,false);assert.equal(o.legend.show,false);assert.deepEqual(o.grid,{left:0,right:0,top:0,bottom:0});assert.equal(o.animationDelay(3),60);assert.equal(o.animationDelay(100000),60000);assert.deepEqual(m.presentation.toolbarOffset,[4,-2]);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{sparkline:{enabled:true},zoom:{enabled:true}}}})),/sparkline/);
});
test('tooltip cursor position, colored markers and dataset hover focus',async()=>{
 const p=new DataPipeline(yaml({apex_config:{tooltip:{x:{show:false},followCursor:true,marker:{show:true,fillColors:['#f00']},onDatasetHover:{highlightDataSeries:true}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.tooltip.position([590,390],null,null,null,{viewSize:[600,400],contentSize:[100,80]}),[500,320]);assert.equal(o.tooltip.textStyle.rich.ocm0.color,'#f00');assert.match(o.tooltip.formatter([{seriesId:'series-0',value:[end.getTime(),8]}]),/^\{ocm0\|●\}/);assert.equal(o.series[0].emphasis.focus,'series');
});
test('dark gradient independently blends RGB toward black',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#808080'}],apex_config:{fill:{type:'gradient',gradient:{shade:'dark',shadeIntensity:0.5,inverseColors:false,opacityFrom:1,opacityTo:1}}}}));const o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].areaStyle.color.colorStops[1].color,'rgba(64,64,64,1)');
});

test('extended date tokens, escaped literals and DST-aware time zone offsets',()=>{
 const t=Date.parse('2026-07-04T13:02:03.456Z'),m={locale:'en-GB',timeZone:'Europe/Warsaw'};
 assert.equal(formatDatePattern(t,'dddd, dd MMMM yyyy HH:mm:ss.fff K',m),'Saturday, 04 July 2026 15:02:03.456 +02:00');
 assert.equal(formatDatePattern(t,'hh:mm TT tt T t',m),'03:02 PM pm P p');
 assert.equal(formatDatePattern(t,'yyyy-MM-dd\\THH:mm:ssK',{...m,timeZone:'UTC'}),'2026-07-04T13:02:03Z');
});
test('axis date scale styles and pointer label configuration',async()=>{
 const p=new DataPipeline(yaml({graph_span:'31d',apex_config:{xaxis:{labels:{datetimeUTC:true,datetimeFormatter:{day:'ddd dd'},trim:true,minHeight:12,maxHeight:24,rotate:-30,rotateAlways:true},axisTicks:{borderType:'dashed'},title:{text:'Time',offsetX:4,offsetY:-2},crosshairs:{position:'front',opacity:0.25},tooltip:{enabled:true,offsetY:3,formatter:'EVAL:function(v){return v+"!"}',style:{fontSize:'14px',fontFamily:'monospace'}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.xAxis.axisLabel.formatter(Date.parse('2026-01-03T12:00:00Z')),'Sat 03');assert.equal(o.xAxis.axisLabel.overflow,'truncate');assert.equal(o.xAxis.axisLabel.height,24);assert.equal(o.xAxis.axisLabel.hideOverlap,false);assert.equal(o.xAxis.axisTick.lineStyle.type,'dashed');assert.deepEqual(o.xAxis.nameTextStyle.padding,[0,0,4,8]);assert.equal(o.xAxis.axisPointer.z,50);assert.equal(o.xAxis.axisPointer.lineStyle.opacity,0.25);assert.equal(o.xAxis.axisPointer.label.fontSize,14);assert.equal(o.xAxis.axisPointer.label.formatter({value:Date.parse('2026-01-03T12:00:00Z')}),'Sat 03!');
});
test('numeric axis callbacks and multiple same-side axes have distinct offsets',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First'},{entity:id,name:'Second'}],apex_config:{yaxis:[{min:'EVAL:function(v){return v-2}',max:'EVAL:v=>v+3',labels:{minWidth:60,maxWidth:80},title:{text:'First',offsetX:3,offsetY:4}},{labels:{maxWidth:70},tooltip:{enabled:true,offsetX:5},crosshairs:{position:'back'}}]}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.yAxis[0].min({min:10}),8);assert.equal(o.yAxis[0].max({max:10}),13);assert.equal(o.yAxis[1].offset,90);assert.equal(o.yAxis[0].axisLabel.width,80);assert.equal(o.yAxis[1].axisPointer.label.margin,8);assert.equal(o.yAxis[1].axisPointer.z,0);assert.ok(o.grid.left>=90);
 assert.throws(()=>translateAxis({min:'EVAL:function(v){return "bad"}'},'yaxis').minFormatter!(4),/Invalid result/);
 assert.throws(()=>new DataPipeline(yaml({yaxis:[{min:0,apex_config:{min:'EVAL:v=>v-2'}}]})),/bound callbacks/);
});
test('explicit axis visibility reacts to null series and legend selection',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First'},{entity:id,name:'Second'}],apex_config:{yaxis:[{showAlways:false},{showForNullSeries:false}]}})),m=await p.update(fake(),end);
 const n={...m,series:m.series.map((s,i)=>i===1?{...s,points:s.points.map(p=>[p[0],null])}:s)},o:any=toECharts(n,undefined,{width:800,height:400},undefined,{'series-0':false,'series-1':true});
 assert.equal(o.yAxis[0].show,false);assert.equal(o.yAxis[1].show,false);const visible:any=toECharts(m);assert.equal(visible.yAxis[0].show,true);assert.equal(visible.yAxis[1].show,true);
});

test('free text annotation uses local pixel coordinates and preserves label styling',async()=>{
 const p=new DataPipeline(yaml({apex_config:{annotations:{texts:[{x:120,y:80,text:'Local text',textAnchor:'middle',foreColor:'#fff',fontSize:14,fontFamily:'monospace',fontWeight:600,backgroundColor:'#333',borderColor:'#f00',borderRadius:3,borderWidth:1,paddingLeft:5}]}}})),o:any=toECharts(await p.update(fake(),end));const g=o.graphic[0];assert.equal(g.x,120);assert.equal(g.y,80);assert.equal(g.style.text,'Local text');assert.equal(g.style.align,'center');assert.equal(g.style.fill,'#fff');assert.deepEqual(g.style.padding,[2,4,2,5]);assert.equal(g.style.borderColor,'#f00');
});
test('point annotation selects value axis, supports native/custom symbols and label placement',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id},{entity:id}],apex_config:{yaxis:[{},{}],annotations:{points:[{x:end.getTime(),y:8,yAxisIndex:1,marker:{shape:'star'},label:{text:'Point',position:'bottom',textAnchor:'middle',orientation:'vertical'}}],xaxis:[{x:end.getTime(),label:{text:'Time',position:'top'}}]}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].markPoint,undefined);const pt=o.series[1].markPoint.data[0];assert.match(pt.symbol,/^path:\/\//);assert.equal(pt.label.position,'bottom');assert.equal(pt.label.align,'center');assert.equal(pt.label.rotate,90);assert.equal(o.series[0].markLine.data[0].label.position,'end');
});
test('legend colors and marker palette retain stable IDs and custom hover formatter',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',color:'#123456'},{entity:id,name:'Second',color:'#654321'}],apex_config:{legend:{labels:{useSeriesColors:true,colors:['#aaa','#bbb']},markers:{fillColors:['#f00','#0f0'],shape:'diamond'},tooltipHoverFormatter:'EVAL:function(n){return n+" hover"}'}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(o.legend.data[0].name,'series-0');assert.equal(o.legend.data[1].textStyle.color,'#654321');assert.equal(o.legend.data[0].icon,'none');assert.equal(o.legend.data[1].textStyle.rich.ocLegendMarker.color,'#0f0');assert.equal(o.legend.formatter('series-1'),'{ocLegendMarker|◆}Second: 8');assert.equal(o.legend.tooltip.formatter({name:'series-0'}),'First hover');
});

test('chart stacking overrides native flag and mixed bars stack independently from line',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{stacked:true,stackOnlyBar:true}},series:[{entity:id,type:'column'},{entity:id,type:'column'},{entity:id,type:'line'}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.series.map(s=>s.stack),['default','default',undefined]);assert.equal(m.series[0].points[0][1],2);
 const all=new DataPipeline(yaml({apex_config:{chart:{stacked:true,stackOnlyBar:false}},series:[{entity:id,type:'column'},{entity:id,type:'area'}]}));assert.deepEqual((await all.update(fake(),end)).series.map(s=>s.stack),['default','default']);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{stackType:'100%'}}})),/requires stacking/);
});
test('percentage stack preserves raw values, normalizes visible samples and fixes axis percent range',async()=>{
 const p=new DataPipeline(yaml({stacked:true,apex_config:{chart:{stackType:'100%'}},series:[{entity:id,type:'column',name:'A',show:{datalabels:true}},{entity:id,type:'column',name:'B',transform:'return x*3;'}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.series[0].points[0][1],2);assert.equal(o.series[0].data[0][1],25);assert.equal(o.series[1].data[0][1],75);assert.equal(o.yAxis[0].min,0);assert.equal(o.yAxis[0].max,100);assert.equal(o.series[0].label.formatter({value:o.series[0].data[0]}),'25');
 assert.match(o.tooltip.formatter([{seriesId:'series-0',value:o.series[0].data[0]}]),/A: 2/);
 const q:any=toECharts(m,undefined,{width:800,height:400},undefined,{'series-1':false});assert.equal(q.series[0].data[0][1],100);
 const {csvExport}=await import('../src/core/export');assert.match(csvExport(m),/,2,6/);
 const negative=new DataPipeline(yaml({stacked:true,apex_config:{chart:{stackType:'100%'}},series:[{entity:id,type:'column',transform:'return -x;'}]})),neg:any=toECharts(await negative.update(fake(),end));assert.equal(neg.series[0].data[0][1],100);
});
test('stacked rounding only applies to the last visible segment of each sign and timestamp',async()=>{
 const p=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'column',data_generator:'return [[start.getTime(),5],[start.getTime()+60000,-3]];'},{entity:id,type:'column',data_generator:'return [[start.getTime(),7],[start.getTime()+60000,-4]];'}],apex_config:{plotOptions:{bar:{borderRadius:4,borderRadiusApplication:'end',borderRadiusWhenStacked:'last'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.series[0].data[0].itemStyle.borderRadius,[0,0,0,0]);assert.deepEqual(o.series[1].data[0].itemStyle.borderRadius,[4,4,0,0]);assert.deepEqual(o.series[1].data[1].itemStyle.borderRadius,[0,0,4,4]);const q:any=toECharts(m,undefined,{width:800,height:400},undefined,{'series-1':false});assert.deepEqual(q.series[0].data[0].itemStyle.borderRadius,[4,4,0,0]);
});
test('native auto stacked bounds defer to engine and soft bounds include stacked totals',async()=>{
 const p=new DataPipeline(yaml({stacked:true,yaxis:[{min:0,max:'~10'}],series:[{entity:id,type:'column'},{entity:id,type:'column'}]})),m=await p.update(fake(),end);assert.equal(m.axes[0].max,16);assert.equal(m.axes[0].min,0);
 const auto=new DataPipeline(yaml({stacked:true,yaxis:[{min:0}],series:[{entity:id,type:'column'},{entity:id,type:'column'}]}));assert.equal((await auto.update(fake(),end)).axes[0].max,undefined);
});

test('forecast styles only the existing trailing points, retaining the line anchor and raw CSV',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',name:'Area',extend_to:false,data_generator:'return [[start.getTime(),2],[start.getTime()+60000,4],[start.getTime()+120000,6]];'},{entity:id,type:'column',name:'Bars',data_generator:'return [[start.getTime(),3],[start.getTime()+60000,5],[start.getTime()+120000,7]];'}],apex_config:{forecastDataPoints:{count:1,fillOpacity:0.25,strokeWidth:2,dashArray:5}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series.length,3);assert.equal(o.series[0].data[2][1],null);assert.equal(o.series[2].id,'forecast-series-0');assert.equal(o.series[2].name,'series-0');assert.equal(o.series[2].data[1].value[1],4);assert.equal(o.series[2].data[1].label.show,false);assert.equal(o.series[2].data[2][1],6);assert.deepEqual(o.series[2].lineStyle.type,[5,5]);assert.equal(o.series[2].areaStyle.opacity,o.series[0].areaStyle.opacity);assert.equal(o.series[1].data[2].itemStyle.opacity,1);assert.match(o.series[1].data[2].itemStyle.color,/,0.25\)$/);assert.equal(o.series[1].data[2].itemStyle.borderWidth,2);
 const text=o.tooltip.formatter([{seriesId:'series-0',value:o.series[0].data[2]},{seriesId:'forecast-series-0',value:o.series[2].data[2]}]);assert.match(text,/Area: 6/);assert.equal(text.split('Area:').length,2);
 const {csvExport}=await import('../src/core/export');assert.match(csvExport(m),/,6,7/);assert.equal(m.series[0].points[2][1],6);
 assert.throws(()=>new DataPipeline(yaml({stacked:true,apex_config:{forecastDataPoints:{count:2}},series:[{entity:id,type:'column'}]})),/forecastDataPoints/);
});
test('stack total labels use signed visible totals and custom typography independently of point labels',async()=>{
 const p=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'column',show:{datalabels:false}},{entity:id,type:'column',show:{datalabels:false}}],apex_config:{plotOptions:{bar:{dataLabels:{orientation:'vertical',maxItems:10,hideOverflowingLabels:true,total:{enabled:true,formatter:'EVAL:function(v){return v+" W"}',offsetX:3,offsetY:-4,style:{color:'#123456',fontSize:'14px',fontFamily:'monospace',fontWeight:600}}}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].markPoint,undefined);const total=o.series[1].markPoint.data[0];assert.equal(total.coord[1],4);assert.equal(total.label.formatter(),'4 W');assert.equal(total.label.color,'#123456');assert.equal(total.label.fontFamily,'monospace');assert.equal(total.label.fontWeight,600);assert.deepEqual(total.label.offset,[3,-4]);assert.equal(o.series[1].label.rotate,90);assert.equal(o.series[1].labelLayout.hideOverlap,true);
 const q:any=toECharts(m,undefined,{width:800,height:400},undefined,{'series-1':false});assert.equal(q.series[0].markPoint.data[0].coord[1],2);
});

test('mixed fill selects independent solid, gradient and pattern per series; four stops return to first color',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'column',color:'#f00'},{entity:id,type:'area',color:'#00ff00'},{entity:id,type:'column',color:'#0000ff'}],apex_config:{fill:{type:['solid','gradient','pattern'],gradient:{stops:[0,30,70,100],inverseColors:false,gradientToColors:['#000','#000','#000'],opacityFrom:1,opacityTo:0.5},pattern:{style:'verticalLines'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].itemStyle.color,'#f00');assert.equal(o.series[1].areaStyle.color.colorStops.length,4);const colors=o.series[1].areaStyle.color.colorStops;assert.equal(colors[0].color,colors[3].color);assert.equal(colors[1].color,colors[2].color);assert.equal(colors[2].offset,0.7);assert.equal(o.series[2].itemStyle.color,'transparent');assert.ok(o.series[2].itemStyle.decal);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{fill:{type:['solid','gradient']}}})),/series count/);
 assert.throws(()=>translateApex({fill:{type:'gradient',gradient:{stops:[0,70,60,100]}}}),/stops/);
});
test('pie gradient uses shared radial coordinates without altering scalar values',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id},{entity:id}],apex_config:{fill:{type:['solid','gradient'],gradient:{stops:[0,50,100]}},plotOptions:{pie:{offsetX:5,customScale:0.8}}}})),m=await p.update(fake(),end),o:any=toECharts(m,undefined,{width:800,height:400});
 assert.equal(typeof o.series[0].data[0].itemStyle.color,'string');const g=o.series[0].data[1].itemStyle.color;assert.equal(g.type,'radial');assert.equal(g.global,true);assert.equal(g.x,405);assert.equal(g.r,115.2);assert.equal(g.colorStops.length,3);assert.equal(o.series[0].data[1].value,m.series[1].scalar);
});
test('radial track has independent angles and shadows; bar labels follow geometry and visibility',async()=>{
 const p=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'First',color:'#f00'},{entity:id,name:'Second',color:'#0f0'}],apex_config:{stroke:{lineCap:'butt'},chart:{dropShadow:{enabled:true,blur:5}},plotOptions:{radialBar:{startAngle:-90,endAngle:90,track:{startAngle:-120,endAngle:120,dropShadow:{enabled:true,blur:4,color:'#000'}},hollow:{background:'#fff',position:'back',dropShadow:{enabled:true,blur:2}},barLabels:{enabled:true,offsetX:3,offsetY:4,useSeriesColors:true,fontSize:'12px',formatter:'EVAL:function(n){return n+"!"}'}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 const track=o.graphic.find(g=>g.id==='opencharts-track-series-0'),hole=o.graphic.find(g=>g.id==='opencharts-hole'),label=o.graphic.find(g=>g.id==='opencharts-bar-label-series-0');assert.equal(track.type,'arc');assert.ok(Math.abs(track.shape.startAngle+7*Math.PI/6)<1e-8);assert.equal(track.style.shadowBlur,4);assert.equal(hole.z,0);assert.equal(hole.style.shadowBlur,2);assert.equal(label.style.text,'First!');assert.equal(label.style.fill,'#f00');assert.equal(o.series[0].axisLine.show,false);assert.equal(o.series[0].progress.roundCap,false);assert.equal(o.series[0].progress.itemStyle.shadowBlur,5);
 const hidden:any=toECharts(m,undefined,{width:800,height:400},undefined,{'series-0':false});assert.equal(hidden.graphic.find(g=>g.id==='opencharts-track-series-0').ignore,true);assert.equal(hidden.graphic.find(g=>g.id==='opencharts-bar-label-series-0').ignore,true);
 assert.throws(()=>translateApex({plotOptions:{radialBar:{track:{startAngle:90,endAngle:0}}}}),/track.startAngle/);
});

test('responsive nested presentation overrides retain unspecified properties and do not mutate base',()=>{
 const p=translateApex({chart:{height:280,animations:{enabled:true,speed:900}},markers:{size:4,strokeWidth:2},tooltip:{shared:true,fixed:{enabled:true,offsetX:12}},grid:{padding:{left:10,right:20}},dataLabels:{enabled:true,style:{fontSize:'12px'}},responsive:[{breakpoint:800,options:{chart:{animations:{speed:500}},markers:{strokeWidth:3},tooltip:{fixed:{offsetY:8}},grid:{padding:{right:5}}}},{breakpoint:400,options:{dataLabels:{enabled:false},markers:{size:2}}}]}).presentation;
 const q=responsivePresentation(p,350);assert.equal(q.animationDuration,500);assert.equal(q.animations,true);assert.equal(q.markerSize,2);assert.equal(q.markers.borderWidth,3);assert.equal(q.tooltip.shared,true);assert.deepEqual(q.tooltip.fixed,{enabled:true,offsetX:12,offsetY:8});assert.deepEqual(q.grid.padding,{left:10,right:5});assert.equal(q.dataLabels.enabled,false);assert.equal(q.dataLabels.size,12);assert.equal(p.animationDuration,900);assert.equal(p.markerSize,4);
});

test('axis tick decorations distinguish solid dotted and dashed native strokes',async()=>{
 for(const borderType of ['solid','dotted','dashed']){
 const p=new DataPipeline(yaml({apex_config:{xaxis:{axisTicks:{show:true,borderType,color:'#123456',height:7}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.xAxis.axisTick.lineStyle.type,borderType);assert.equal(o.xAxis.axisTick.lineStyle.color,'#123456');assert.equal(o.xAxis.axisTick.length,7);assert.equal(o.xAxis.axisTick.show,true);
 }
 assert.throws(()=>translateApex({xaxis:{axisTicks:{borderType:'invalid'}}}),/borderType/);
});

test('responsive animation overrides retain independent enabled flags and configured speeds',async()=>{
 const p=translateApex({chart:{animations:{enabled:true,animateGradually:{enabled:false,delay:80},dynamicAnimation:{enabled:false,speed:600}}},responsive:[{breakpoint:800,options:{chart:{animations:{animateGradually:{delay:20},dynamicAnimation:{speed:400}}}}},{breakpoint:400,options:{chart:{animations:{animateGradually:{enabled:true},dynamicAnimation:{enabled:true}}}}}]}).presentation;
 const base=await new DataPipeline(yaml({})).update(fake(),end);
 const opts=(width:number):any=>toECharts({...base,presentation:responsivePresentation(p,width)});
 assert.equal(opts(1000).animationDelay(3),0);assert.equal(opts(700).animationDelay(3),0);assert.equal(opts(700).animationDurationUpdate,0);assert.equal(opts(350).animationDelay(3),60);assert.equal(opts(350).animationDurationUpdate,400);assert.equal(opts(350).animation,true);
});

test('axis label palettes and multiline callbacks remain independent of pointer text',async()=>{
 const p=new DataPipeline(yaml({apex_config:{xaxis:{labels:{style:{colors:['#ff0000','#00ff00']},formatter:'EVAL:function(v){return ["Date",v]}'},tooltip:{enabled:true}},yaxis:{labels:{style:{colors:['#112233','#445566']},formatter:'EVAL:function(v){return [v+" W","Power"]}'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.xAxis.axisLabel.rich.ocAxis1.color,'#00ff00');assert.match(o.xAxis.axisLabel.formatter(m.start,1),/^\{ocAxis1\|Date\}\n\{ocAxis1\|/);assert.doesNotMatch(o.xAxis.axisPointer.label.formatter({value:m.start}),/ocAxis/);assert.equal(o.yAxis[0].axisLabel.rich.ocAxis0.color,'#112233');assert.equal(o.yAxis[0].axisLabel.formatter(5,2),'{ocAxis0|5 W}\n{ocAxis0|Power}');
});
test('numeric X crosshair band, solid fill and shadow map to native pointer styling',async()=>{
 const p=new DataPipeline(yaml({apex_config:{xaxis:{crosshairs:{show:true,width:12,opacity:0.4,fill:{type:'solid',color:'#abcdef'},dropShadow:{enabled:true,color:'#000000',blur:4,top:2,left:3,opacity:0.5}}}}})),o:any=toECharts(await p.update(fake(),end));const l=o.xAxis.axisPointer.lineStyle;
 assert.equal(l.width,12);assert.equal(l.color,'#abcdef');assert.equal(l.opacity,0.4);assert.equal(l.shadowBlur,4);assert.equal(l.shadowOffsetX,3);assert.equal(l.shadowOffsetY,2);assert.equal(l.shadowColor,'rgba(0,0,0,0.5)');
 assert.throws(()=>translateApex({xaxis:{crosshairs:{width:'barWidth'}}}),/width/);assert.throws(()=>translateApex({xaxis:{crosshairs:{fill:{type:'invalid'}}}}),/fill.type/);
});

test('tooltip callbacks receive detached series context with source point indices and colors',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',color:'#ffffff',data_generator:'return [[start.getTime(),2],[start.getTime()+60000,4]];'},{entity:id,name:'Second',color:'#000000',data_generator:'return [[start.getTime(),6],[start.getTime()+60000,8]];'}],apex_config:{tooltip:{fillSeriesColor:true,x:{formatter:'EVAL:function(v,o){return o.w.globals.seriesNames[o.seriesIndex]+" @ "+o.dataPointIndex}'},y:{formatter:'EVAL:function(v,o){return v+" / "+o.series[o.seriesIndex][o.dataPointIndex]}' ,title:{formatter:'EVAL:function(n,o){return n+" #"+o.seriesIndex}'}}}}})),m=await p.update(fake(),end),o:any=toECharts(m),timestamp=m.series[0].points[1][0];
 const text=o.tooltip.formatter([{seriesId:'series-0',value:[timestamp,4]},{seriesId:'series-1',value:[timestamp,8]}]);assert.match(text,/First @ 1/);assert.match(text,/First #0: 4 \/ 4/);assert.match(text,/Second #1: 8 \/ 8/);assert.equal(o.tooltip.textStyle.rich.ocRow0.backgroundColor,'#ffffff');assert.equal(o.tooltip.textStyle.rich.ocRow0.color,'#111');assert.equal(o.tooltip.textStyle.rich.ocRow1.color,'#fff');
 const mutate=new DataPipeline(yaml({apex_config:{tooltip:{y:{formatter:'EVAL:function(v,o){o.series[0][0]=999;return v}'}}}})),mm=await mutate.update(fake(),end),before=mm.series[0].points[0][1];toECharts(mm).tooltip.formatter({seriesId:'series-0',value:mm.series[0].points[0]});assert.equal(mm.series[0].points[0][1],before);
});

test('zoom callbacks override toolbar, native zoom and reset ranges without recursive dispatch',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true},toolbar:{autoSelected:'zoom'},events:{beforeZoom:'EVAL:function(c,o){globalThis.__ocZoomCalls.push("before");return {xaxis:{min:o.xaxis.min,max:(o.xaxis.min+o.xaxis.max)/2}}}',beforeResetZoom:'EVAL:function(c,o){globalThis.__ocZoomCalls.push("reset");return {xaxis:{min:o.xaxis.min+1000,max:o.xaxis.max}}}',zoomed:'EVAL:function(c,o){globalThis.__ocZoomCalls.push(o.xaxis)}',scrolled:'EVAL:function(c,o){globalThis.__ocZoomCalls.push("scroll")}'}}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const handlers=new Map(),e:any={actions:[],setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},dispatchAction(a,o){this.actions.push([a,o]);if(!o?.silent&&a.type==='dataZoom')handlers.get('datazoom')?.(a);}};const r=new EChartsRenderer(e),calls=[];(globalThis as any).__ocZoomCalls=calls;
 try{r.render(m);r.zoom('zoomin');assert.equal(calls[0],'before');const a=e.actions.filter(x=>x[0].type==='dataZoom').at(-1)[0].batch[0];assert.equal(a.startValue,m.start+(m.end-m.start)*0.25);assert.equal(a.endValue,m.start+(m.end-m.start)*0.5);assert.equal(calls.length,2);r.zoom('reset');assert.equal(calls[2],'reset');assert.equal(e.actions.filter(x=>x[0].type==='dataZoom').at(-1)[0].batch[0].startValue,m.start+1000);
 handlers.get('datazoom')({start:0,end:80});assert.equal(calls[4],'before');assert.equal(e.actions.at(-1)[1].silent,true);assert.equal(calls.length,6);r.zoom('pan');handlers.get('datazoom')({start:10,end:60});assert.equal(calls[6],'scroll');assert.equal(calls.length,7);
 }finally{r.dispose();delete (globalThis as any).__ocZoomCalls;}
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:false},events:{beforeZoom:'EVAL:function(){}'}}}})),/beforeZoom/);
});

test('chart dimensions, offsets and redraw flags survive responsive partial overrides',()=>{
 const p=translateApex({chart:{width:'75%',height:'auto',offsetX:4,offsetY:-2,parentHeightOffset:12,redrawOnParentResize:false,redrawOnWindowResize:true},responsive:[{breakpoint:500,options:{chart:{width:320,offsetY:3,redrawOnParentResize:true}}}]}).presentation;
 assert.equal(p.width,'75%');assert.equal(p.height,'auto');assert.equal(p.chartOffsetX,4);assert.equal(p.chartOffsetY,-2);assert.equal(p.parentHeightOffset,12);assert.equal(p.redrawOnParentResize,false);assert.equal(p.redrawOnWindowResize,true);const q=responsivePresentation(p,400);assert.equal(q.width,'320px');assert.equal(q.chartOffsetX,4);assert.equal(q.chartOffsetY,3);assert.equal(q.redrawOnParentResize,true);assert.equal(translateApex({chart:{width:'auto'}}).presentation.width,'100%');
 assert.throws(()=>translateApex({chart:{width:'calc(100% - 5px)'}}),/width/);assert.throws(()=>translateApex({chart:{redrawOnWindowResize:'yes'}}),/redrawOnWindowResize/);
});

test('custom chart locale packs localize date tokens in configured time zone and tooltip',async()=>{
 const months=Array.from({length:12},(_,i)=>'Month'+i),shortMonths=months.map((_,i)=>'M'+i),days=Array.from({length:7},(_,i)=>'Day'+i),shortDays=days.map((_,i)=>'D'+i);
 const p=new DataPipeline(yaml({apex_config:{chart:{defaultLocale:'fixture-custom',locales:[{name:'fixture-custom',options:{months,shortMonths,days,shortDays,toolbar:{zoomIn:'Bigger',exportToCSV:'Save data',download:'Download',exportToPNG:'PNG',exportToSVG:'SVG',pan:'Pan',reset:'Reset',selection:'Select',selectionZoom:'Zoom selection',zoomOut:'Smaller'}}}]},xaxis:{labels:{format:'dddd MMMM d'}},tooltip:{x:{format:'ddd MMM'}}}})),m=await p.update(fake(),end),o:any=toECharts({...m,timeZone:'UTC'});
 const t=Date.UTC(2026,0,1);assert.equal(o.xAxis.axisLabel.formatter(t,0),'Day4 Month0 1');assert.match(o.tooltip.formatter([{seriesId:'series-0',value:[t,5]}]),/^D4 M0/);assert.deepEqual(m.presentation.locales[0].toolbar,{zoomIn:'Bigger',exportToCSV:'Save data',download:'Download',exportToPNG:'PNG',exportToSVG:'SVG',pan:'Pan',reset:'Reset',selection:'Select',selectionZoom:'Zoom selection',zoomOut:'Smaller'});
 assert.throws(()=>translateApex({chart:{locales:[{name:'x',options:{months:['one']}}]}}),/months length/);assert.throws(()=>translateApex({chart:{locales:[{name:'x'},{name:'x'}]}}),/duplicate name/);
});

test('line and area threshold colors split at the projected value and keep source data',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',opacity:0.5,data_generator:'return [[start.getTime(),-5],[start.getTime()+60000,5]];'}],apex_config:{plotOptions:{line:{colors:{threshold:0,colorAboveThreshold:'#ff0000',colorBelowThreshold:'#0000ff'}},area:{fillTo:'end'}}}})),m=await p.update(fake(),end),o:any=toECharts(m,(_axis,v)=>100-v*10),g=o.series[0].lineStyle.color;
 assert.equal(g.global,true);assert.equal(g.y,99);assert.equal(g.y2,101);assert.equal(g.colorStops[1].offset,0.5);assert.equal(g.colorStops[2].offset,0.5);assert.equal(g.colorStops[0].color,'rgba(255,0,0,0.5)');assert.equal(g.colorStops[3].color,'rgba(0,0,255,0.5)');assert.equal(o.series[0].areaStyle.origin,'start');assert.deepEqual(o.series[0].data,m.series[0].points);
 const q:any=toECharts({...m,axes:m.axes.map(a=>({...a,reversed:true}))},(_axis,v)=>100+v*10);assert.equal(q.series[0].lineStyle.color.colorStops[0].color,'rgba(0,0,255,0.5)');assert.equal(q.series[0].areaStyle.origin,'end');
 assert.throws(()=>new DataPipeline(yaml({stacked:true,apex_config:{plotOptions:{line:{colors:{threshold:0}}}}})),/plotOptions.line.colors/);assert.throws(()=>translateApex({plotOptions:{area:{fillTo:'bad'}}}),/fillTo/);
});

test('chart surface, marker, axis label, animation and brush callbacks use native events and release listeners',async()=>{
 const p=new DataPipeline(yaml({apex_config:{markers:{size:4},chart:{events:{click:'EVAL:function(e,c,o){globalThis.__ocSurface.push(["click",o.seriesIndex])}',markerClick:'EVAL:function(e,c,o){globalThis.__ocSurface.push(["marker",o.dataPointIndex])}',mouseMove:'EVAL:function(e,c,o){globalThis.__ocSurface.push(["move",o.seriesIndex])}',mouseLeave:'EVAL:function(){globalThis.__ocSurface.push(["leave"])}',xAxisLabelClick:'EVAL:function(e,c,o){globalThis.__ocSurface.push(["axis",o.label])}',mounted:'EVAL:function(){globalThis.__ocSurface.push(["mounted"])}',animationEnd:'EVAL:function(){globalThis.__ocSurface.push(["end"])}'}}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const handlers=new Map(),surface=new Map(),e:any={setOption(v){this.last=v;handlers.get('finished')?.()},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},getZr(){return {on(n,f){surface.set(n,f)},off(n){surface.delete(n)}}}};const r=new EChartsRenderer(e),calls=[];(globalThis as any).__ocSurface=calls;
 try{r.render(m);assert.equal(e.last.xAxis.triggerEvent,true);assert.deepEqual(calls,[['mounted'],['end']]);handlers.get('finished')();assert.equal(calls.length,2);const point={componentType:'series',seriesId:'series-0',dataIndex:0};handlers.get('click')(point);handlers.get('mousemove')(point);handlers.get('click')({componentType:'xAxis',targetType:'axisLabel',value:'Jan'});surface.get('click')({});surface.get('globalout')({});assert.deepEqual(calls.slice(2),[['click',0],['marker',0],['move',0],['click',-1],['axis','Jan'],['click',-1],['leave']]);r.dispose();assert.equal(handlers.size,0);assert.equal(surface.size,0);
 const q=new DataPipeline(yaml({experimental:{brush:true},brush:{selection_span:'30min'},series:[{entity:id,show:{in_brush:true}}],apex_config:{chart:{events:{brushScrolled:'EVAL:function(c,o){globalThis.__ocSurface.push(o.xaxis)}'}}}})),bm=await q.update(fake(),end),br=new EChartsRenderer(e);br.render(bm);handlers.get('datazoom')({dataZoomId:'opencharts-brush-slider',startValue:bm.start+1000,endValue:bm.end-1000});assert.deepEqual(calls.at(-1),{min:bm.start+1000,max:bm.end-1000});br.dispose();
 }finally{r.dispose();delete (globalThis as any).__ocSurface;}
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{events:{brushScrolled:'EVAL:function(){}'}}}})),/brushScrolled/);
});

test('safe toolbar text and SVG custom icons preserve index, classes and callbacks',async()=>{
 const svg='<svg viewBox="0 0 24 24" fill="none"><path d="M2 12 L22 12" stroke="currentColor" stroke-width="2"/></svg>',p=translateApex({chart:{zoom:{enabled:true},toolbar:{tools:{zoomin:svg,download:'Save',customIcons:[{icon:'Run',title:'Run action',index:0,class:'local-action second',click:'EVAL:function(c){return c.id}'},{icon:svg,title:'Vector'}]}}}}).presentation;
 assert.equal(p.zoom.tools.zoomin,true);assert.equal(p.toolbarGraphics.zoomin.svg.children[0].tag,'path');assert.equal(p.toolbarGraphics.download.text,'Save');assert.equal(p.customToolbarIcons[0].index,0);assert.deepEqual(p.customToolbarIcons[0].classes,['local-action','second']);assert.equal(p.customToolbarIcons[0].click({id:'fixture'}),'fixture');
 assert.doesNotThrow(()=>translateApex({chart:{toolbar:{tools:{customIcons:[{icon:'Run'}]}}}}));
 for(const icon of ['<img src=x>','<svg onload="alert(1)"/>','<svg><foreignObject/></svg>','<svg><path d="M0 0" fill="url(https://example.com/x)"/></svg>','<svg><use href="https://example.com/x"/></svg>'])assert.throws(()=>translateApex({chart:{toolbar:{tools:{customIcons:[{icon}]}}}}),/customIcons\[0\].icon/);
});

test('custom tooltip callbacks select eligible source series and sanitize rich HTML, preserving detached data',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',data_generator:'return [[start.getTime(),2],[start.getTime()+60000,4]];'},{entity:id,name:'Second',data_generator:'return [[start.getTime(),6],[start.getTime()+60000,8]];'}],apex_config:{tooltip:{cssClass:'fixture-tooltip extra',enabledOnSeries:[1],custom:['EVAL:function(){return "first"}','EVAL:function(o){var n=o.series[o.seriesIndex][o.dataPointIndex];o.series[1][1]=999;return \'<div class="box" onclick="bad()"><b>\'+n+\'</b><img src="https://example.com/a"><span style="color:#123456;background-image:url(https://example.com/b)">safe</span></div>\'}']}}})),m=await p.update(fake(),end),o:any=toECharts(m),timestamp=m.series[1].points[1][0];
 assert.equal(o.tooltip.renderMode,'html');assert.equal(o.tooltip.className,'fixture-tooltip extra');const html=o.tooltip.formatter([{seriesId:'series-0',value:[timestamp,4]},{seriesId:'series-1',value:[timestamp,8]}]);assert.equal(html,'<div class="box"><b>8</b><span style="color:#123456">safe</span></div>');assert.equal(m.series[1].points[1][1],8);assert.equal(o.tooltip.formatter([{seriesId:'series-0',value:[timestamp,4]},{seriesId:'series-1',value:[timestamp,8]}]),html);assert.equal(o.tooltip.formatter({seriesId:'series-0',value:[timestamp,4]}),'');
 const q=new DataPipeline(yaml({series:[{entity:id,name:'<img src=x>',color:'#112233'}],apex_config:{tooltip:{cssClass:'fixture',items:{display:'flex'},x:{show:false},fillSeriesColor:true,marker:{show:true}}}})),qm=await q.update(fake(),end),qo:any=toECharts(qm);const row=qo.tooltip.formatter({seriesId:'series-0',value:qm.series[0].points[0]});assert.match(row,/display:flex/);assert.match(row,/&lt;img src=x&gt;/);assert.doesNotMatch(row,/<img/);
 const circular=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id,name:'Slice'}],apex_config:{tooltip:{custom:'EVAL:function(o){return "<b>"+o.w.globals.seriesNames[o.seriesIndex]+"</b>"}'}}})),co:any=toECharts(await circular.update(fake(),end));assert.equal(co.series[0].tooltip.formatter({name:'series-0'}),'<b>Slice</b>');
 assert.throws(()=>translateApex({tooltip:{custom:'not an EVAL callback'}}),/tooltip.custom/);assert.throws(()=>translateApex({tooltip:{cssClass:'a" onclick="b'}}),/tooltip.cssClass/);assert.throws(()=>translateApex({tooltip:{items:{display:'url(x)'}}}),/items.display/);
});

test('annotation identities, pixel offsets, partial widths and label events use dedicated native overlay geometry',async()=>{
 const p=new DataPipeline(yaml({apex_config:{annotations:{xaxis:[{id:'shift',x:start.getTime()+60000,x2:start.getTime()+120000,offsetX:5,offsetY:3,fillColor:'#abcdef',label:{text:'Range',position:'center',click:'EVAL:function(a){globalThis.__ocAnnotation.push([a.id,a.part])}'}}],yaxis:[{id:12,y:4,width:'50%',offsetX:10,offsetY:-2,borderWidth:3}],points:[{id:'point',x:start.getTime()+60000,y:4,click:'EVAL:function(a){globalThis.__ocAnnotation.push([a.id,a.part])}',label:{text:'Point',mouseEnter:'EVAL:function(a){globalThis.__ocAnnotation.push([a.id,a.part])}'},image:{path:'/local/fixture.png',width:16,height:12,offsetX:3,offsetY:4}}],images:[{path:'/local/fixture.png',x:10,y:15,width:32,height:20}]}}})),m=await p.update(fake(),end),o:any=toECharts(m),over=o.series.filter(s=>s.type==='custom'),api={coord:([x,y])=>[40+(x-start.getTime())/6000,200-y*10]},params={coordSys:{x:40,y:20,width:200,height:200}};
 assert.equal(over.length,3);assert.deepEqual(over[0].encode,{x:-1,y:-1,tooltip:[]});const x=over[0].renderItem(params,api);assert.deepEqual(x.children[0].shape,{x:55,y:23,width:10,height:197});assert.equal(x.children[1].style.text,'Range');assert.equal(x.children[1].y,120);const y=over[1].renderItem(params,api);assert.deepEqual(y.children[0].shape,{x1:50,y1:158,x2:150,y2:158});assert.equal(o.series[0].markPoint.data[0].name,'point');assert.equal(o.series[0].markPoint.data[0].label.show,false);assert.equal(o.series[0].markPoint.data[1].symbol,'image:///local/fixture.png');assert.deepEqual(o.series[0].markPoint.data[1].symbolSize,[16,12]);assert.equal(o.graphic[0].style.image,'/local/fixture.png');
 const {EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),instance:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)}};const renderer=new EChartsRenderer(instance),calls=[];(globalThis as any).__ocAnnotation=calls;
 try{renderer.render(m);handlers.get('click')({componentType:'series',info:x.children[1].info});handlers.get('click')({componentType:'markPoint',data:o.series[0].markPoint.data[1]});handlers.get('mouseover')({componentType:'series',info:over[2].renderItem(params,api).children[0].info});assert.deepEqual(calls,[['shift','label'],['point','image'],['point','label']]);renderer.dispose();assert.equal(handlers.size,0);}finally{renderer.dispose();delete (globalThis as any).__ocAnnotation;}
 for(const path of ['https://example.com/a.png','//example.com/a.png','/local/../secret','data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,PHN2Zy8+'])assert.throws(()=>translateApex({annotations:{images:[{path}]}}),/images\[0\].path/);
});
test('native annotation IDs and free graphics are preserved on ordinary and circular charts',async()=>{
 const p=new DataPipeline(yaml({apex_config:{annotations:{xaxis:[{id:'line',x:start.getTime()+60000}],yaxis:[{id:42,y:4,y2:8}]}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].markLine.data[0].name,'line');assert.equal(o.series[0].markArea.data[0][0].name,'42');
 const q=new DataPipeline(yaml({chart_type:'donut',apex_config:{annotations:{texts:[{x:20,y:30,text:'Circular text'}],images:[{path:'/local/fixture.png',x:10,y:12}]}}})),v:any=toECharts(await q.update(fake(),end));assert.ok(v.graphic.some(g=>g.style?.text==='Circular text'));assert.ok(v.graphic.some(g=>g.style?.image==='/local/fixture.png'));
});

test('data and legend formatters receive source context, multiline content and detached snapshots',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',data_generator:'return [[start.getTime(),2],[start.getTime()+60000,4]];'},{entity:id,name:'Second',data_generator:'return [[start.getTime(),6],[start.getTime()+60000,8]];'}],apex_config:{dataLabels:{enabled:true,enabledOnSeries:[0,1],formatter:'EVAL:function(v,o){return [o.w.globals.seriesNames[o.seriesIndex],v+" @ "+o.dataPointIndex]}'},legend:{formatter:'EVAL:function(n,o){return n+" / "+o.w.globals.seriesTotals[o.seriesIndex]}',tooltipHoverFormatter:'EVAL:function(n,o){return n+" #"+o.seriesIndex}'}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[1].label.formatter({value:m.series[1].points[1]}),'Second\n8 @ 1');assert.equal(o.legend.formatter('series-1'),'Second / '+m.series[1].points.reduce((sum,p)=>sum+(p[1]??0),0));assert.equal(o.legend.tooltip.formatter({name:'series-0'}),'First #0');
});
test('marker single and double click callbacks route visible source points and clean up listeners',async()=>{
 const p=new DataPipeline(yaml({apex_config:{markers:{size:4,onClick:'EVAL:function(e,o){globalThis.__ocMarkerCalls.push(["click",o.seriesIndex,o.dataPointIndex])}',onDblClick:'EVAL:function(e,o){globalThis.__ocMarkerCalls.push(["double",o.seriesIndex,o.dataPointIndex])}'}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),instance:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)}};const renderer=new EChartsRenderer(instance),calls=[];(globalThis as any).__ocMarkerCalls=calls;
 try{renderer.render(m);const hit={componentType:'series',seriesId:'series-0',dataIndex:0,event:{event:{type:'click'}}};handlers.get('click')(hit);handlers.get('dblclick')(hit);handlers.get('click')({...hit,dataIndex:999});assert.deepEqual(calls,[['click',0,0],['double',0,0]]);renderer.dispose();assert.equal(handlers.size,0);}finally{renderer.dispose();delete (globalThis as any).__ocMarkerCalls;}
});
test('pie label radial offset and radial hollow image and label action retain native geometry',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',apex_config:{plotOptions:{pie:{dataLabels:{offset:10},donut:{size:'50%'}}}}})),o:any=toECharts(await p.update(fake(),end),undefined,{width:800,height:400});assert.equal(o.series[0].label.position,'inside');assert.equal(o.series[0].labelLine.show,false);const l=o.series[0].labelLayout({labelRect:{x:445,y:179,width:10,height:10}});assert.equal(l.x,518);assert.equal(l.y,184);
 const q=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'First'}],apex_config:{plotOptions:{radialBar:{hollow:{size:'50%',image:'/local/fixture.png',imageWidth:80,imageHeight:60,imageOffsetX:3,imageOffsetY:-4,imageClipped:false},barLabels:{enabled:true,formatter:'EVAL:function(n,o){return n+" #"+o.seriesIndex}',onClick:'EVAL:function(n,o){globalThis.__ocRadialClick=[n,o.seriesIndex]}'}}}}})),m=await q.update(fake(),end),v:any=toECharts(m,undefined,{width:800,height:400}),img=v.graphic.find(g=>g.id==='opencharts-hole-image'),label=v.graphic.find(g=>g.id==='opencharts-bar-label-series-0');assert.equal(img.style.width,80);assert.equal(img.style.height,60);assert.equal(img.style.x,363);assert.equal(img.style.y,150);assert.equal(img.clipPath,undefined);assert.equal(label.style.text,'First #0');assert.equal(label.silent,false);try{label.onclick({});assert.deepEqual((globalThis as any).__ocRadialClick,['First',0]);}finally{delete (globalThis as any).__ocRadialClick;}
 const clipped:any=toECharts({...m,presentation:{...m.presentation,radial:{...m.presentation.radial,holeImage:{...m.presentation.radial.holeImage,clipped:true}}}},undefined,{width:800,height:400});assert.equal(clipped.graphic.find(g=>g.id==='opencharts-hole-image').clipPath.shape.r,75);
 assert.throws(()=>translateApex({plotOptions:{radialBar:{hollow:{image:'https://example.com/a.png'}}}}),/hollow.image/);
});

test('linked brush forwards absolute selection to multiple named targets, late mounts and target feedback',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{id:'brush-source',brush:{enabled:true,targets:['target-a','target-b'],autoScaleYaxis:true},selection:{enabled:true,xaxis:{min:start.getTime()+60000,max:end.getTime()-60000}},events:{brushScrolled:'EVAL:function(c,o){globalThis.__ocLinked=o.xaxis}'}}}})),m=await p.update(fake(),end),q=new DataPipeline(yaml({apex_config:{chart:{id:'target-a',zoom:{enabled:true}}}})),target=await q.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options=[],actions=[];return {handlers,options,actions,setOption(v){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},dispatchAction(a,o){actions.push([a,o]);}};}
 const ae=engine(),be=engine(),se=engine(),ce=engine(),ar=new EChartsRenderer(ae),br=new EChartsRenderer(be),sr=new EChartsRenderer(se),cr=new EChartsRenderer(ce);
 try{ar.render(target);cr.render({...target,presentation:{chartId:'unrelated'}});sr.render(m);assert.equal(ae.options.at(-1).dataZoom[0].startValue,start.getTime()+60000);assert.equal(ae.options.at(-1).dataZoom[0].filterMode,'filter');assert.equal(ce.options.length,1);br.render({...target,axes:[{...target.axes[0],log:true,min:1}],presentation:{chartId:'target-b'}});assert.equal(be.options.at(-1).dataZoom[0].disabled,true);assert.equal(be.options.at(-1).dataZoom[0].filterMode,'filter');assert.equal(be.options.at(-1).yAxis[0].min,1);
 const lo=start.getTime()+120000,hi=end.getTime()-120000;se.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[lo,hi]}]});assert.equal(ae.options.at(-1).dataZoom[0].startValue,lo);assert.equal(be.options.at(-1).dataZoom[0].endValue,hi);assert.deepEqual((globalThis as any).__ocLinked,{min:lo,max:hi});ae.handlers.get('datazoom')({startValue:lo+1000,endValue:hi});assert.deepEqual(se.actions.filter(x=>x[0].type==='brush').at(-1)[0].areas[0].coordRange,[lo+1000,hi]);assert.equal(be.options.at(-1).dataZoom[0].startValue,lo+1000);se.handlers.get('brushEnd')({areas:[]});assert.equal(be.options.at(-1).dataZoom,undefined);assert.equal(ae.actions.filter(x=>x[0].type==='dataZoom').at(-1)[0].start,0);br.dispose();const count=be.options.length;se.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[lo,hi]}]});assert.equal(be.options.length,count);
 }finally{ar.dispose();br.dispose();sr.dispose();cr.dispose();delete (globalThis as any).__ocLinked;}
 assert.throws(()=>translateApex({chart:{id:'x',brush:{enabled:true,target:'x'}}}),/brush.targets/);assert.throws(()=>translateApex({chart:{brush:{enabled:true}}}),/brush.targets/);
});

test('image and stroke fills render independent native paints with strict raster validation',async()=>{
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#112233'}],apex_config:{fill:{type:'image',image:{src:png,width:12,height:18},opacity:0.6},stroke:{width:3,fill:{type:'gradient',colors:['#ff0000'],gradient:{inverseColors:false,gradientToColors:['#0000ff']}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.series[0].areaStyle.color,{image:png,repeat:'repeat',imageWidth:12,imageHeight:18});assert.equal(o.series[0].areaStyle.opacity,0.6);assert.equal(o.series[0].lineStyle.color.type,'linear');assert.equal(o.series[0].lineStyle.color.colorStops[0].color,'rgba(255,0,0,1)');
 const q=new DataPipeline(yaml({apex_config:{stroke:{colors:['#ab1234'],fill:{type:'solid',colors:['#ffffff'],opacity:0.1}},fill:{type:'solid',opacity:0.4}}})),v:any=toECharts(await q.update(fake(),end));assert.equal(v.series[0].lineStyle.color,'#ab1234');assert.equal(v.series[0].lineStyle.opacity,0.4);
 const c=new DataPipeline(yaml({chart_type:'donut',apex_config:{fill:{type:'pattern',pattern:{style:'circles'}}}})),w:any=toECharts(await c.update(fake(),end));assert.ok(w.series[0].data[0].itemStyle.decal);
 for(const src of ['https://example.com/a.png','/local/../x','data:image/svg+xml;base64,PHN2Zy8+'])assert.throws(()=>translateApex({fill:{type:'image',image:{src}}}),/image.src/);
 assert.equal(translateApex({stroke:{fill:{type:'pattern'}}}).presentation.stroke!.fill!.pattern!.style,'squares');assert.throws(()=>translateApex({stroke:{fill:{type:'pattern',pattern:{style:'external'}}}}),/stroke.fill/);
});

test('responsive variants resolve full raw styling, preserve source data and restore desktop styles',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#112233',stroke_width:4}],apex_config:{chart:{height:280},stroke:{width:3,curve:'straight'},xaxis:{labels:{style:{fontSize:'12px',colors:['#aaa']}}},fill:{type:'gradient',gradient:{type:'vertical',opacityFrom:0.2,opacityTo:0.8}},responsive:[{breakpoint:800,options:{stroke:{width:8},fill:{gradient:{opacityTo:0.4}},colors:['#ff0000'],xaxis:{labels:{rotate:-45}},yaxis:{labels:{style:{fontSize:'16px'}}},title:{text:'Mobile'}}},{breakpoint:400,options:{stroke:{show:false},xaxis:{labels:{show:false}},title:{style:{fontSize:'20px'}}}}]}})),m=await p.update(fake(),end),{responsiveModel}=await import('../src/adapters/echarts'),wide=responsiveModel(m,1000),mid=responsiveModel(m,700),narrow=responsiveModel(m,350),o:any=toECharts(mid);
 assert.equal(wide.series[0].width,3);assert.equal(mid.series[0].width,8);assert.equal(mid.series[0].color,'#ff0000');assert.equal(narrow.series[0].width,0);assert.equal(mid.axes[0].labelSize,16);assert.equal(o.xAxis.axisLabel.rotate,-45);assert.equal(o.xAxis.axisLabel.fontSize,12);assert.equal(mid.presentation.gradient.direction,'vertical');assert.equal(mid.presentation.gradient.from,0.2);assert.equal(mid.presentation.gradient.to,0.4);assert.equal(narrow.presentation.title.text,'Mobile');assert.equal(narrow.presentation.title.size,20);assert.equal(narrow.presentation.x.showLabels,false);assert.equal(narrow.series[0].points,m.series[0].points);assert.equal(m.series[0].width,3);assert.equal(responsiveModel(m,1000),m);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{responsive:[{breakpoint:600,options:{plotOptions:{pie:{customScale:0.8}}}}]}})),/responsive.options.*plotOptions.pie/);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{responsive:[{breakpoint:600,options:{yaxis:[{},{}]}}]}})),/responsive.options.yaxis axis count/);
 assert.throws(()=>translateApex({responsive:[{breakpoint:600,options:{chart:{stacked:true}}}]}),/responsive\[0\].options.chart.stacked/);
});

test('axis duplicate policy, gradient crosshair and foreground grid use native options',async()=>{
 const p=new DataPipeline(yaml({apex_config:{grid:{position:'front',xaxis:{lines:{show:true}}},xaxis:{labels:{showDuplicates:false,formatter:'EVAL:function(){return "Same"}'},crosshairs:{width:20,opacity:0.8,fill:{type:'gradient',gradient:{colorFrom:'#ff0000',colorTo:'#0000ff',stops:[0,50,100],opacityFrom:0.2,opacityTo:0.8}}}},yaxis:{labels:{showDuplicates:false,formatter:'EVAL:function(){return "Y"}'}}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(o.xAxis.z,10);assert.equal(o.yAxis[0].z,10);assert.equal(o.xAxis.axisPointer.lineStyle.width,20);assert.equal(o.xAxis.axisPointer.lineStyle.opacity,0.8);const stops=o.xAxis.axisPointer.lineStyle.color.colorStops;assert.deepEqual(stops.map(s=>s.offset),[0,0.5,1]);assert.equal(stops[0].color,'rgba(255,0,0,0.2)');assert.equal(stops[1].color,'rgba(128,0,128,0.5)');assert.equal(stops[2].color,'rgba(0,0,255,0.8)');
 const x=o.xAxis.axisLabel.formatter,y=o.yAxis[0].axisLabel.formatter;assert.equal(x(1,0),'Same');assert.equal(x(2,1),'');assert.equal(x(3,2),'');assert.equal(x(1,0),'Same');assert.equal(y(1,0),'Y');assert.equal(y(2,1),'');
 assert.throws(()=>translateApex({xaxis:{crosshairs:{fill:{type:'gradient',gradient:{stops:[90,10]}}}}}),/gradient.stops/);
});

test('legend custom graphics and offsets use safe self-contained native icons and contextual entry clicks',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',color:'#123456'},{entity:id,name:'Second',color:'#654321'}],apex_config:{legend:{markers:{size:8,offsetX:3,offsetY:-2,customHTML:'EVAL:function(o){return o.seriesIndex===0?\'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>\':\'<span style="color:#ff0000" onclick="bad()">B</span>\'}',onClick:'EVAL:function(c,i,o){globalThis.__ocLegendMarker.push([i,o.seriesName])}'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.legend.triggerEvent,true);assert.equal(o.legend.itemWidth,22);assert.equal(o.legend.itemHeight,20);const first=decodeURIComponent(o.legend.data[0].icon),second=decodeURIComponent(o.legend.data[1].icon);assert.match(first,/<svg x="6" y="0" width="16" height="16"/);assert.match(first,/<circle/);assert.match(second,/<text[^>]+fill="#ff0000">B<\/text>/);assert.doesNotMatch(second,/onclick/);
 const {EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),instance:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)}};const renderer=new EChartsRenderer(instance),calls=[];(globalThis as any).__ocLegendMarker=calls;try{renderer.render(m);handlers.get('click')({componentType:'legend',value:'series-1'});handlers.get('click')({componentType:'series',seriesId:'series-0'});assert.deepEqual(calls,[[1,'Second']]);renderer.dispose();assert.equal(handlers.size,0);}finally{renderer.dispose();delete (globalThis as any).__ocLegendMarker;}
 assert.throws(()=>translateApex({legend:{markers:{customHTML:'<img src="https://example.com/a.png">'}}}),/customHTML/);assert.throws(()=>new DataPipeline(yaml({apex_config:{legend:{onItemClick:{toggleDataSeries:false},markers:{onClick:'EVAL:function(){}'}}}})),/noninteractive legend/);
});

test('engine series metadata preserves HA data ownership, axis mapping and stable series IDs',async()=>{
 const p=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'column',name:'Original'},{entity:id,type:'column',name:'Other'}],apex_config:{chart:{type:'bar'},series:[{name:'Override',type:'bar',color:'#abcdef',hidden:true,group:'one',zIndex:7,data:[]},{group:'two'}]}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.series[0].name,'Override');assert.equal(m.series[0].color,'#abcdef');assert.equal(m.series[0].stack,'one');assert.equal(m.series[1].stack,'two');assert.equal(m.series[0].id,'series-0');assert.ok(m.series[0].points.some(p=>p[1]===8));assert.equal(o.legend.selected['series-0'],false);assert.equal(o.series[0].z,7);
 const q=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id},{entity:id,attribute:'temperature'}],apex_config:{chart:{type:'donut'},labels:['Alpha','Beta']}})),v=await q.update(fake(),end);assert.deepEqual(v.series.map(s=>s.name),['Alpha','Beta']);assert.deepEqual(v.series.map(s=>s.scalar),[8,21]);
 assert.throws(()=>translateApex({series:[{data:[1,2]}]}),/series\[0\].data/);assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{type:'pie'}}})),/chart.type change/);assert.throws(()=>new DataPipeline(yaml({apex_config:{series:[{type:'bar'}]}})),/series\[0\].type/);assert.throws(()=>new DataPipeline(yaml({apex_config:{labels:['bad']}})),/apex_config.labels/);
});

test('polar area uses equal-angle scalar sectors with configurable rings and spokes',async()=>{
 const p=new DataPipeline(yaml({chart_type:'pie',series:[{entity:id},{entity:id,attribute:'temperature'}],apex_config:{chart:{type:'polarArea'},labels:['A','B'],plotOptions:{polarArea:{rings:{strokeWidth:2,strokeColor:'#abcdef'},spokes:{strokeWidth:3,connectorColors:['#123456','#654321']}}}}})),m=await p.update(fake(),end),o:any=toECharts(m,undefined,{width:800,height:400});
 assert.equal(m.chartKind,'polarArea');assert.deepEqual(m.series.map(s=>s.scalar),[8,21]);assert.equal(o.series[0].roseType,'area');assert.deepEqual(o.series[0].data.map(d=>d.value),[8,21]);assert.equal(o.graphic.filter(g=>g.id.startsWith('polar-ring-')).length,5);assert.equal(o.graphic.find(g=>g.id==='polar-ring-1').style.stroke,'#abcdef');assert.equal(o.graphic.find(g=>g.id==='polar-spoke-1').style.stroke,'#654321');assert.equal(o.graphic.find(g=>g.id==='polar-ring-5').shape.r,144);
 const selected:any=toECharts(m,undefined,{width:800,height:400},undefined,{'series-0':false,'series-1':true});assert.equal(selected.graphic.find(g=>g.id==='polar-spoke-1').ignore,true);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{type:'polarArea'}}})),/chart.type change/);assert.throws(()=>new DataPipeline(yaml({chart_type:'pie',apex_config:{plotOptions:{polarArea:{rings:{strokeWidth:2}}}}})),/plotOptions.polarArea/);
});

test('native heatmap preserves source times, nulls and callbacks with independent row and range colors',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',extend_to:false,color:'#0000ff',show:{datalabels:true}},{entity:id,name:'Second',extend_to:false,color:'#00ff00'}],apex_config:{chart:{type:'heatmap'},plotOptions:{heatmap:{radius:4,distributed:true,enableShades:false,useFillColorAsStroke:true,colorScale:{ranges:[{from:5,to:10,color:'#ff0000',foreColor:'#ffffff'}]}}},dataLabels:{enabled:true}}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(30,'unknown'),hist(60,'8')]]),end),o:any=toECharts(m);
 assert.equal(o.series[0].type,'heatmap');assert.equal(o.series[0].itemStyle.borderRadius,4);assert.deepEqual(o.series[0].data[0].value,[String(start.getTime()),'series-0',2]);assert.equal(o.series[0].data[1][2],null);assert.equal(o.series[0].data[2].itemStyle.color,'#ff0000');assert.equal(o.series[0].data[2].label.color,'#ffffff');assert.equal(o.series[0].data[2].itemStyle.borderColor,'#ff0000');assert.equal(o.series[1].data[0].itemStyle.color,'#00ff00');assert.deepEqual(o.yAxis.data,['series-0','series-1']);assert.equal(o.series[0].label.formatter({value:[String(start.getTime()),'series-0',2]}),'2');assert.match(o.tooltip.formatter({seriesId:'series-0',value:[String(start.getTime()),'series-0',2]}),/First: 2/);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{plotOptions:{heatmap:{radius:2}}}})),/plotOptions.heatmap/);assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{type:'heatmap',zoom:{enabled:true}}}})),/Unsupported heatmap/);assert.throws(()=>translateApex({plotOptions:{heatmap:{colorScale:{min:10,max:0}}}}),/min\/max/);
});

test('radar maps aligned HA samples and categorical labels with independent polygon strokes',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',extend_to:false},{entity:id,name:'Second',extend_to:false}],apex_config:{chart:{type:'radar'},xaxis:{type:'category',categories:['A','B','C']},plotOptions:{radar:{size:100,offsetX:4,offsetY:-2,polygons:{strokeColors:['#123456','#abcdef'],strokeWidth:['1','3px'],connectorColors:['#fedcba','#654321'],fill:{colors:['#eee','#fff']}}}},yaxis:{min:0,max:10,tickAmount:4}}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8')]]),end),o:any=toECharts(m,undefined,{width:800,height:400});
 assert.deepEqual(o.radar.indicator.map(v=>v.name),['A','B','C']);assert.deepEqual(o.radar.center,[404,182]);assert.equal(o.radar.radius,100);assert.equal(o.radar.splitNumber,4);assert.deepEqual(o.series[0].data[0].value,[2,4,8]);assert.equal(o.graphic.find(g=>g.id==='radar-ring-2').style.lineWidth,3);assert.equal(o.graphic.find(g=>g.id==='radar-spoke-1').style.stroke,'#654321');assert.match(o.tooltip.formatter({seriesId:'series-0'}),/A: 2/);
 assert.throws(()=>toECharts({...m,series:[{...m.series[0],points:[[start.getTime(),2],[end.getTime(),8]]},m.series[1]]}),/Radar requires/);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{xaxis:{type:'category'}}})),/category labels/);
 const n=new DataPipeline(yaml({apex_config:{xaxis:{type:'numeric',decimalsInFloat:0,labels:{formatter:'EVAL:function(v,t){return String(t)}'}}}})),nm=await n.update(fake(),end),no:any=toECharts(nm);assert.equal(no.xAxis.type,'value');assert.equal(no.xAxis.axisLabel.formatter(start.getTime(),0),String(start.getTime()));assert.equal(nm.series[0].points[0][0],start.getTime());
});

test('circular sector strokes and named heatmap ranges preserve explicit paint and legends',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id},{entity:id,attribute:'temperature'}],apex_config:{stroke:{show:true,width:[2,4],colors:['#123456','#abcdef'],dashArray:[0,3]}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(o.series[0].data[0].itemStyle.borderWidth,2);assert.equal(o.series[0].data[1].itemStyle.borderWidth,4);assert.equal(o.series[0].data[0].itemStyle.borderColor,'#123456');assert.equal(o.series[0].data[1].itemStyle.borderType,3);
 const q=new DataPipeline(yaml({series:[{entity:id,extend_to:false}],apex_config:{chart:{type:'heatmap'},plotOptions:{heatmap:{colorScale:{ranges:[{from:0,to:4,color:'#123456',name:'Low'},{from:5,to:10,color:'#abcdef',name:'High'}]}}}}})),v:any=toECharts(await q.update(fake(async()=>[[hist(0,'2'),hist(60,'8')]]),end));assert.equal(v.visualMap.type,'piecewise');assert.deepEqual(v.visualMap.pieces.map(p=>p.label),['Low','High']);assert.deepEqual(v.series[0].data.map(d=>d.value[3]),[0,1]);assert.equal(v.legend.bottom,32);
});

test('native treemap preserves scalar HA values, stable node IDs and range styles',async()=>{
 const p=new DataPipeline(yaml({chart_type:'pie',series:[{entity:id,name:'First'},{entity:id,name:'Second',attribute:'temperature'}],apex_config:{chart:{type:'treemap'},plotOptions:{treemap:{borderRadius:4,enableShades:false,useFillColorAsStroke:true,dataLabels:{format:'truncate'},colorScale:{ranges:[{from:0,to:10,color:'#aabbcc',foreColor:'#112233'}]}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.chartKind,'treemap');assert.equal(o.series[0].type,'treemap');assert.deepEqual(o.series[0].data.map(d=>[d.id,d.value]),[['series-0',8],['series-1',21]]);assert.equal(o.series[0].data[0].itemStyle.borderRadius,4);assert.equal(o.series[0].data[0].itemStyle.borderColor,'#aabbcc');assert.equal(o.series[0].data[0].label.color,'#112233');assert.match(o.series[0].label.formatter({data:{id:'series-0'}}),/First/);assert.match(o.tooltip.formatter({data:{id:'series-0'}}),/First: 8/);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{type:'treemap',zoom:{enabled:true}}}})),/Unsupported treemap/);
 assert.throws(()=>new DataPipeline(yaml({chart_type:'pie',apex_config:{chart:{type:'treemap'},legend:{show:true}}})),/Unsupported treemap/);
});

test('grouped legend clusters stack members without changing source IDs or selection',async()=>{
 const p=new DataPipeline(yaml({stacked:true,series:[{entity:id,type:'column',stack_group:'a',name:'A1'},{entity:id,type:'column',stack_group:'b',name:'B1'},{entity:id,type:'column',stack_group:'a',name:'A2'}],apex_config:{legend:{clusterGroupedSeries:true,clusterGroupedSeriesOrientation:'vertical'}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.legend.data,['series-0','\n','series-2','series-1']);assert.equal(o.legend.formatter('series-2'),'A2: 8');assert.equal(o.legend.selected['series-1'],true);assert.deepEqual(m.series.map(s=>s.id),['series-0','series-1','series-2']);
 const flat:any=toECharts({...m,presentation:{...m.presentation,legend:{cluster:false}}});assert.deepEqual(flat.legend.data,['series-0','series-1','series-2']);
 assert.throws(()=>translateApex({legend:{clusterGroupedSeriesOrientation:'diagonal'}}),/clusterGroupedSeriesOrientation/);
});

test('grouped history treemap maps actual samples, styled group titles and stable point context',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',extend_to:false},{entity:id,name:'Second',extend_to:false}],apex_config:{chart:{type:'treemap'},plotOptions:{treemap:{seriesTitle:{show:true,offsetX:3,offsetY:2,borderColor:'#123456',borderWidth:2,borderRadius:4,style:{background:'#eeeeee',color:'#111111',fontSize:'14px',fontFamily:'sans-serif',fontWeight:600,padding:{left:4,top:2,right:3,bottom:1}}}}},dataLabels:{enabled:true,formatter:'EVAL:function(v,o){return v+" @ "+o.dataPointIndex}'}}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8')]]),end),o:any=toECharts(m),group=o.series[0].data[0],node=group.children[1];
 assert.equal(group.name,'First');assert.deepEqual(group.children.map(v=>v.value),[2,4,8]);assert.equal(group.upperLabel.backgroundColor,'#eeeeee');assert.equal(group.upperLabel.fontSize,14);assert.deepEqual(group.upperLabel.padding,[4,3,1,7]);assert.equal(group.itemStyle.borderWidth,2);assert.equal(node.ocPoint,1);assert.equal(o.series[0].label.formatter({data:node}),'4 @ 1');assert.match(o.tooltip.formatter({data:node}),/First: 4/);
 const signed:any=toECharts({...m,series:[{...m.series[0],points:[[start.getTime(),-1]]}]});assert.equal(signed.series[0].data[0].children[0].value,1);assert.equal(signed.series[0].data[0].children[0].ocSignedValue,-1);assert.throws(()=>toECharts({...m,series:[{...m.series[0],points:[[start.getTime(),NaN]]}]}),/Invalid or unsorted point/);
});

test('grouped treemap CSV exports original timestamp history rather than empty scalar rows',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'Tree history',extend_to:false}],apex_config:{chart:{type:'treemap'}}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(60,'8')]]),end),{csvExport}=await import('../src/core/export');const csv=csvExport(m);assert.match(csv,/category,Tree history/);assert.ok(csv.includes(new Date(start.getTime()).toISOString()+',2'));assert.ok(csv.includes(',8'));
});

test('heatmap grouped categories reserve real title geometry and explicit tick placement',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false}],apex_config:{chart:{type:'heatmap'},xaxis:{type:'category',categories:['A','B','C'],tickAmount:'dataPoints',tickPlacement:'on',group:{groups:[{title:'First two',cols:2},{title:'Last',cols:1}],style:{colors:['#123456','#abcdef'],fontSize:'16px',fontFamily:'sans-serif',fontWeight:600}}}}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8')]]),end),o:any=toECharts(m,undefined,{width:800,height:400});
 assert.equal(o.xAxis.axisTick.alignWithLabel,true);assert.equal(o.xAxis.axisLabel.interval,0);assert.equal(o.grid.bottom,83);const g=o.graphic.find(g=>g.id==='opencharts-xgroup-0');assert.equal(g.style.text,'First two');assert.equal(g.style.x,110+670/3);assert.equal(g.style.fill,'#123456');assert.equal(g.style.fontSize,16);assert.equal(o.graphic.find(g=>g.id==='opencharts-xgroup-1').style.fill,'#abcdef');
 assert.throws(()=>toECharts({...m,presentation:{...m.presentation,x:{...m.presentation.x,categoryGroups:{groups:[{title:'bad',cols:1}]}}}}),/column count/);assert.throws(()=>new DataPipeline(yaml({apex_config:{xaxis:{tickPlacement:'on'}}})),/categorical tick/);
});

test('structured generators preserve OHLC, quartiles and Z without replacing HA source identity',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'Candle',data_generator:'return [[start.getTime(),[2,9,1,7]],[end.getTime(),8,10,3,4]];'}],apex_config:{chart:{type:'candlestick'},plotOptions:{candlestick:{type:'candlestick',colors:{upward:'#123456',downward:'#abcdef'},wick:{useFillColor:false}}},stroke:{colors:['#112233'],width:2}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[2,9,1,7],[8,10,3,4]]);assert.deepEqual(m.series[0].points.map(p=>p[1]),[7,4]);assert.equal(o.series[0].type,'candlestick');assert.deepEqual(o.series[0].data[0],[m.series[0].structuredPoints[0][0],2,7,1,9]);assert.equal(o.series[0].itemStyle.color,'#123456');assert.equal(o.series[0].itemStyle.borderColor,'#112233');assert.match(o.tooltip.formatter({seriesId:'series-0',dataIndex:0}),/High: 9/);
 const {csvExport}=await import('../src/core/export');assert.match(csvExport(m),/Candle Open,Candle High,Candle Low,Candle Close/);assert.match(csvExport(m),/,2,9,1,7/);
 const box=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{x:start.getTime(),y:[1,2,4,6,9]}];'}],apex_config:{chart:{type:'boxPlot'},plotOptions:{boxPlot:{colors:{upper:'#123456',lower:'#abcdef'}}}}})),bm=await box.update(fake(),end),bo:any=toECharts(bm),shape=bo.series[0].renderItem({dataIndex:0},{coord:([t,v])=>[100,200-v*10]});assert.equal(bo.series[0].type,'custom');assert.equal(shape.children.find(c=>c.type==='rect').style.fill,'#abcdef');assert.equal(shape.children.filter(c=>c.type==='rect')[1].style.fill,'#123456');
 const bubble=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{x:start.getTime(),y:2,z:4},[end.getTime(),3,16]];'}],apex_config:{chart:{type:'bubble'},plotOptions:{bubble:{zScaling:true,minBubbleRadius:2,maxBubbleRadius:10}},tooltip:{z:{title:'Size',formatter:'EVAL:function(v){return v+" kg"}'}}}})),bu:any=toECharts(await bubble.update(fake(),end));assert.equal(bu.series[0].symbolSize([0,2,4]),12);assert.equal(bu.series[0].symbolSize([0,3,16]),20);assert.match(bu.tooltip.formatter({seriesId:'series-0',dataIndex:1}),/Size: 16 kg/);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{chart:{type:'candlestick'}}})),/Structured chart/);const bad=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime(),[2,1,0,3]]];'}],apex_config:{chart:{type:'candlestick'}}}));await assert.rejects(bad.update(fake(),end),/invalid OHLC/);
});

test('range bar, dumbbell and range area preserve validated interval geometry',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,[2,7]],[end.getTime()-60000,[3,8]]];'}],apex_config:{chart:{type:'rangeBar'},plotOptions:{bar:{horizontal:true,barHeight:'50%',rangeBarGroupRows:true,rangeBarOverlap:false,isDumbbell:true,dumbbellColors:[['#aabbcc','#112233']]}}}})),m=await p.update(fake(),end),o:any=toECharts(m),row=m.series[0].structuredPoints[0];
 assert.equal(o.xAxis.type,'value');assert.equal(o.yAxis.type,'category');assert.equal(o.yAxis.data[0],String(row[0]));assert.deepEqual(o.series[0].encode,{x:[1,2],y:3});const shape=o.series[0].renderItem({dataIndex:0},{coord:([v,t])=>[v*10,100],size:()=>[0,40]});assert.equal(shape.children[1].style.fill,'#aabbcc');assert.equal(shape.children[2].style.fill,'#112233');assert.equal(shape.children[1].shape.cx,20);assert.equal(shape.children[2].shape.cx,70);assert.match(o.tooltip.formatter({seriesId:'series-0',dataIndex:0}),/Low: 2/);
 const q=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime(),[2,7]],[start.getTime()+60000,null],[end.getTime(),[3,8]]];'}],apex_config:{chart:{type:'rangeArea'}}})),v:any=toECharts(await q.update(fake(),end)),api={coord:([t,y])=>[t/100000,100-y]};assert.equal(v.series[0].renderItem({dataIndex:1},api),null);assert.equal(v.series[0].renderItem({dataIndex:2},api).type,'line');
 assert.throws(()=>new DataPipeline(yaml({apex_config:{plotOptions:{bar:{rangeBarOverlap:false}}}})),/Range bar options/);const bad=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime(),[7,2]]];'}],apex_config:{chart:{type:'rangeArea'}}}));await assert.rejects(bad.update(fake(),end),/low <= high/);
});

test('root and per-series parsing map nested generator records before aggregation and structured validation',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{ts:start.toISOString(),reading:{a:2,b:5}},{ts:end.toISOString(),reading:{a:8,b:9}}];'},{entity:id,data_generator:'return [{ts:start.toISOString(),reading:{a:2,b:5}},{ts:end.toISOString(),reading:{a:8,b:9}}];'}],apex_config:{parsing:{x:'ts',y:'reading.a'},series:[{data:[]},{data:[],parsing:{x:'ts',y:'reading.b'}}]}})),m=await p.update(fake(),end);assert.deepEqual(m.series.map(s=>s.points.slice(0,2).map(p=>p[1])),[[2,8],[5,9]]);
 const q=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{ts:start.getTime(),price:{o:2,h:9,l:1,c:7}}];'}],apex_config:{chart:{type:'candlestick'},parsing:{x:'ts',y:['price.o','price.h','price.l','price.c']}}})),v=await q.update(fake(),end);assert.deepEqual(v.series[0].structuredPoints?.[0]?.[1],[2,9,1,7]);
 const z=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{ts:start.getTime(),reading:2,size:4}];'}],apex_config:{chart:{type:'bubble'},parsing:{x:'ts',y:'reading',z:'size'}}})),zm=await z.update(fake(),end);assert.deepEqual(zm.series[0].structuredPoints?.[0]?.[1],[2,4]);
 assert.throws(()=>translateApex({parsing:{x:'a.__proto__.b'}}),/parsing.x/);assert.throws(()=>new DataPipeline(yaml({apex_config:{parsing:{y:'reading'}}})),/requires data_generator/);
 const missing=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{x:start.getTime()}];'}],apex_config:{parsing:{y:'reading'}}}));await assert.rejects(missing.update(fake(),end),/Missing parsing field/);
 const getter=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{x:start.getTime(),get reading(){throw Error("getter executed")}}];'}],apex_config:{parsing:{y:'reading'}}}));await assert.rejects(getter.update(fake(),end),/Missing parsing field/);
});

test('slope and funnel presentation retains source stage order, values and geometry',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First'},{entity:id,name:'Second'}],apex_config:{plotOptions:{line:{isSlopeChart:true}},xaxis:{type:'category',categories:['Before','After']}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.xAxis.type,'category');assert.equal(o.xAxis.axisLabel.formatter(String(m.series[0].points[0][0]),0),'Before');assert.equal(o.series[0].smooth,false);assert.equal(o.series[0].data[0].label.position,'left');assert.equal(o.series[0].data[1].label.position,'right');assert.match(o.series[0].label.formatter({dataIndex:1}),/First: 8/);assert.match(o.tooltip.formatter({seriesId:'series-0',dataIndex:1}),/First: 8/);
 const q=new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{plotOptions:{bar:{horizontal:true,isFunnel:true,isFunnel3d:true,barHeight:'50%'}},xaxis:{categories:['A','B']}}})),v:any=toECharts(await q.update(fake(),end)),first=v.series[0].renderItem({dataIndex:0}),last=v.series[0].renderItem({dataIndex:1});assert.equal(first.children[0].shape.width*4,last.children[0].shape.width);assert.equal(first.children.filter(c=>c.type==='polygon').length,2);assert.equal(first.children.find(c=>c.type==='text').style.text,'A');
 const flat:any=toECharts({...await q.update(fake(),end),presentation:{...q.presentation,bar:{...q.presentation.bar,funnel3d:false}}});assert.equal(flat.series[0].renderItem({dataIndex:0}).children.filter(c=>c.type==='polygon').length,0);
 assert.throws(()=>new DataPipeline(yaml({apex_config:{plotOptions:{bar:{isFunnel:true}}}})),/Funnel requires/);assert.throws(()=>new DataPipeline(yaml({apex_config:{plotOptions:{line:{isSlopeChart:true}},chart:{zoom:{enabled:true}}}})),/Unsupported slope/);
});

test('shifted axis borders, ticks and grid lines use independent native pixel geometry',async()=>{
 const p=new DataPipeline(yaml({apex_config:{xaxis:{type:'numeric',min:0,max:10,stepSize:5,axisBorder:{show:true,color:'#123456',offsetX:4,offsetY:7},axisTicks:{show:true,height:6,offsetX:3,offsetY:2}},yaxis:{min:0,max:10,stepSize:5,axisBorder:{show:true,offsetX:-4,offsetY:6},axisTicks:{show:true,width:8,offsetX:-2,offsetY:3}},grid:{xaxis:{lines:{show:true,offsetX:8,offsetY:9}},yaxis:{lines:{show:true,offsetX:10,offsetY:11}}}}})),o:any=toECharts(await p.update(fake(),end)),r={x:100,y:30,width:400,height:200},api={coord:([x,y])=>[100+40*x,230-20*y]},axis=o.series.find(s=>s.id==='opencharts-axis-offsets'),grid=o.series.find(s=>s.id==='opencharts-grid-offsets');
 assert.equal(o.xAxis.axisLine.show,false);assert.equal(o.yAxis[0].axisTick.show,false);assert.equal(o.xAxis.splitLine.show,false);const shapes=axis.renderItem({coordSys:r},api).children.map(c=>c.shape);
 assert.deepEqual(shapes[0],{x1:104,y1:237,x2:504,y2:237});assert.deepEqual(shapes[1],{x1:96,y1:36,x2:96,y2:236});assert.deepEqual(shapes[2],{x1:103,y1:232,x2:103,y2:238});assert.deepEqual(shapes[5],{x1:98,y1:233,x2:90,y2:233});
 assert.deepEqual(grid.renderItem({coordSys:r},api).children[0].shape,{x1:108,y1:39,x2:108,y2:239});
 assert.throws(()=>new DataPipeline(yaml({apex_config:{xaxis:{type:'numeric',axisTicks:{offsetX:3}}}})),/explicit stepSize/);
});

test('parsed scalar data rejects accidental vectors before aggregation and structured fields retain exact types',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [{x:start.getTime(),reading:[2,3]}];',group_by:{func:'avg',duration:'1h'}}],apex_config:{parsing:{y:'reading'}}}));await assert.rejects(p.update(fake(),end),/Scalar parsing requires/);
 const q=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime(),[2,3]]];',group_by:{func:'avg',duration:'1h'}}],apex_config:{parsing:{y:'reading'}}}));await assert.rejects(q.update(fake(),end),/Invalid scalar parsing tuple/);
});


test('X axis border span uses plot-relative percent or pixel length independently of thickness',async()=>{
 for(const [width,length] of [['50%',200],[120,120],['120px',120],[0,0]] as const){const p=new DataPipeline(yaml({apex_config:{xaxis:{axisBorder:{show:true,width,height:3,color:'#123456',offsetX:4}}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(o.xAxis.axisLine.show,false);const d=o.series.find(s=>s.id==='opencharts-axis-offsets'),children=d.renderItem({coordSys:{x:100,y:30,width:400,height:200}},{coord:()=>[0,0]}).children;if(length===0){assert.equal(children.length,0);continue;}assert.equal(children[0].shape.x1,104);assert.equal(children[0].shape.x2,104+length);assert.equal(children[0].style.lineWidth,3);}
 const p=new DataPipeline(yaml({apex_config:{xaxis:{axisBorder:{width:'100%'}}}})),o:any=toECharts(await p.update(fake(),end));assert.ok(!o.series.some(s=>s.id==='opencharts-axis-offsets'));assert.throws(()=>translateApex({xaxis:{axisBorder:{width:'bad'}}}),/axisBorder.width/);const zoomed:any=toECharts(await new DataPipeline(yaml({apex_config:{xaxis:{axisBorder:{width:'50%'}},chart:{zoom:{enabled:true}}}})).update(fake(),end));assert.equal(zoomed.dataZoom[0].xAxisIndex,0);assert.ok(zoomed.series.some(s=>s.id==='opencharts-axis-offsets'));assert.doesNotThrow(()=>new DataPipeline(yaml({apex_config:{xaxis:{type:'numeric',min:0,max:10,stepSize:5,axisTicks:{offsetX:3}},chart:{zoom:{enabled:true}}}})));
});

test('explicit stroke gradient stops independently preserve offsets, colors and opacity',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area'}],apex_config:{stroke:{fill:{type:'gradient',gradient:{type:'horizontal',colorStops:[{offset:0,color:'#ff0000',opacity:0.25},{offset:75,color:'#00ff00',opacity:0.5},{offset:100,color:'#0000ff',opacity:1}]}}}}})),o:any=toECharts(await p.update(fake(),end));assert.deepEqual(o.series[0].lineStyle.color.colorStops,[{offset:0,color:'rgba(255,0,0,0.25)'},{offset:0.75,color:'rgba(0,255,0,0.5)'},{offset:1,color:'rgba(0,0,255,1)'}]);
});


test('safe point SVG annotations preserve source coordinates, native image size and independent top-left offsets',async()=>{
 const raw='<svg width="30" height="20" viewBox="0 0 30 20"><rect x="0" y="0" width="30" height="20" fill="#e713a7"/></svg>',p=new DataPipeline(yaml({apex_config:{annotations:{points:[{id:'art',x:end.getTime(),y:8,customSVG:{SVG:raw,offsetX:-15,offsetY:-10}}]}}})),o:any=toECharts(await p.update(fake(),end)),mark=o.series[0].markPoint.data[1];assert.equal(mark.ocAnnotationPart,'customSVG');assert.deepEqual(mark.coord,[end.getTime(),8]);assert.deepEqual(mark.symbolSize,[30,20]);assert.deepEqual(mark.symbolOffset,[0,0]);assert.match(decodeURIComponent(mark.symbol),/fill="#e713a7"/);
 const t=translateApex({annotations:{points:[{x:0,y:1,customSVG:{SVG:'<circle cx="12" cy="12" r="8" fill="#abcdef"/>'}}]}}).presentation.annotations![0]!;assert.equal(t.customSVG!.width,24);assert.equal(t.customSVG!.height,24);
 for(const SVG of ['<script>alert(1)</script>','<image href="https://example.com/a.png"/>','<rect onclick="alert(1)"/>','<foreignObject/>','<rect fill="url(https://example.com/x)"/>','<svg width="100%" height="20"><circle r="5"/></svg>','plain text'])assert.throws(()=>translateApex({annotations:{points:[{x:0,y:1,customSVG:{SVG}}]}}),/customSVG.SVG/);
});


test('reviewed engine-specific limits reject unsafe or unrepresentable options rather than silently ignoring them',()=>{
 const configs=[{chart:{injectStyleSheet:'true'}},{chart:{nonce:123}},{xaxis:{sorted:true}},{xaxis:{convertedCatToNumeric:true}},{xaxis:{labels:{style:{cssClass:'x;unsafe'}}}},{xaxis:{title:{style:{cssClass:'x;unsafe'}}}},{xaxis:{group:{groups:[],style:{cssClass:'x;unsafe'}}}},{yaxis:{labels:{style:{cssClass:'x;unsafe'}}}},{yaxis:{title:{style:{cssClass:'x;unsafe'}}}},{annotations:{points:[{x:0,y:1,marker:{cssClass:'x;unsafe'}}]}},{annotations:{points:[{x:0,y:1,label:{style:{cssClass:'x;unsafe'}}}]}},{annotations:{points:[{x:0,y:1,customSVG:{SVG:'<circle r="5"/>',cssClass:'x;unsafe'}}]}},{annotations:{yaxis:[{y:1,label:{style:{cssClass:'x;unsafe'}}}]}},{plotOptions:{treemap:{seriesTitle:{style:{cssClass:'x;unsafe'}}}}}];
 for(const c of configs)assert.throws(()=>translateApex(c),/Unsupported or invalid/);assert.equal(translateApex({markers:{showNullDataPoints:false}}).presentation.markers!.showNullDataPoints,false);assert.equal(translateApex({markers:{showNullDataPoints:true}}).presentation.markers!.showNullDataPoints,true);
});


test('point object overlays preserve HA source samples and support native solid, gradient, pattern and raster paint',async()=>{
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=',rows=[{x:start.getTime(),y:2,fillColor:'#abcdef',strokeColor:'#112233',meta:{label:'sample',nested:[1,true]}},{x:at(30),y:4,fill:{type:'gradient',colors:['#ff0000'],opacity:0.6,gradient:{type:'vertical',shade:'dark',shadeIntensity:0.5,inverseColors:false,gradientToColors:['#0000ff'],opacityFrom:0.2,opacityTo:0.8,stops:[0,50,100],colorStops:[{offset:0,color:'#ff0000',opacity:0.2},{offset:100,color:'#0000ff',opacity:0.8}]}}},{x:Date.parse(at(60)),y:8,fill:{type:'pattern',colors:['#123456'],pattern:{style:'circles',width:8,height:10,strokeWidth:1}}},{x:Date.parse(at(90)),y:6,fill:{type:'image',image:{src:png,width:12,height:14}}}],cfg=yaml({series:[{entity:id,type:'column',stroke_width:2}],apex_config:{series:[{data:rows}],tooltip:{custom:'EVAL:function(o){var p=o.w.config.series[o.seriesIndex].data[o.dataPointIndex];var label=p.meta.label;p.meta.label="changed";return "<b>"+label+"</b>"}'}}}),p=new DataPipeline(cfg),m=await p.update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8'),hist(90,'6')]]),end),o:any=toECharts(m),d=o.series[0].data;
 assert.deepEqual(m.series[0].points.map(q=>q[1]),[2,4,8,6]);assert.deepEqual(d[0].value,m.series[0].points[0]);assert.equal(d[0].itemStyle.color,'#abcdef');assert.equal(d[0].itemStyle.borderColor,'#112233');assert.equal(d[0].itemStyle.borderWidth,2);assert.equal(d[1].itemStyle.color.y2,1);assert.deepEqual(d[1].itemStyle.color.colorStops,[{offset:0,color:'rgba(255,0,0,0.2)'},{offset:1,color:'rgba(0,0,255,0.8)'}]);assert.equal(d[2].itemStyle.color,'transparent');assert.ok(d[2].itemStyle.decal);assert.deepEqual(d[3].itemStyle.color,{image:png,repeat:'repeat',imageWidth:12,imageHeight:14});
 const arg={seriesId:'series-0',value:m.series[0].points[0]};assert.equal(o.tooltip.formatter([arg]),'<b>sample</b>');assert.equal(o.tooltip.formatter([arg]),'<b>sample</b>');assert.equal((m.series[0].pointAppearance![String(start.getTime())]!.meta as any).label,'sample');
 const bad=new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{series:[{data:[{x:start.getTime(),y:999,fillColor:'#f00'}]}]}}));await assert.rejects(bad.update(fake(),end),/does not match HA-owned sample/);assert.throws(()=>new DataPipeline(yaml({apex_config:{series:[{data:[{x:start.getTime(),y:2}]}]}})),/point overlays/);assert.throws(()=>translateApex({series:[{data:[{x:0,y:1,meta:JSON.parse('{"__proto__":{"bad":1}}')}]}]}),/meta.__proto__/);assert.throws(()=>translateApex({series:[{data:[{x:0,y:1,fill:{type:['solid','gradient']}}]}]}),/one point paint/);
});


test('numeric X axis group offsets move ticks, labels, title and border without moving data or grid',async()=>{
 const p=new DataPipeline(yaml({apex_config:{xaxis:{type:'numeric',min:0,max:10,stepSize:5,offsetX:12,offsetY:-4,axisBorder:{color:'#123abc',offsetX:3},axisTicks:{height:6,offsetY:2},labels:{offsetX:2,offsetY:1},title:{text:'Shifted axis',offsetX:4}}}})),m=await p.update(fake(),end),o:any=toECharts(m),axis=o.series.find(s=>s.id==='opencharts-axis-offsets'),children=axis.renderItem({coordSys:{x:100,y:30,width:400,height:200}},{coord:([x,y])=>[100+40*x,230-20*y]}).children;
 assert.equal(o.xAxis.axisLabel.show,false);assert.equal(o.xAxis.name,'');assert.equal(o.xAxis.axisTick.show,false);assert.deepEqual(children[0].shape,{x1:115,y1:226,x2:515,y2:226});assert.deepEqual(children[1].shape,{x1:112,y1:228,x2:112,y2:234});assert.equal(children[4].x,114);assert.equal(children[4].y,241);assert.equal(children.at(-1).x,316);assert.equal(children.at(-1).style.text,'Shifted axis');assert.deepEqual(o.series[0].data,m.series[0].points);assert.throws(()=>new DataPipeline(yaml({apex_config:{xaxis:{type:'numeric',offsetX:4}}})),/Shifted X axis group/);
});


test('grouped column geometry reallocates zero slots and draws independent goal styles and pixel offsets',async()=>{
 const t=Date.parse(at(30)),cfg=yaml({series:[{entity:id,type:'column'},{entity:id,type:'column'}],apex_config:{series:[{data:[{x:t,y:4,columnWidthOffset:8,goals:[{name:'Target',value:7,strokeWidth:9,strokeHeight:3,strokeColor:'#abcdef',strokeDashArray:4,strokeLineCap:'round'}]}]},{data:[]}],plotOptions:{bar:{columnWidth:'50%',hideZeroBarsWhenGrouped:true}}}}),p=new DataPipeline(cfg),m=await p.update(fake(async()=>[[hist(0,'0'),hist(30,'4'),hist(60,'8')]]),end),o:any=toECharts(m),api={coord:([t,v])=>[100,200-v*10],size:()=>[80,80]},shape=o.series[0].renderItem({dataIndex:1},api);assert.equal(shape.children[0].shape.width,28);assert.deepEqual(shape.children[1].shape,{x1:81,x2:99,y1:130,y2:130});assert.equal(shape.children[1].style.lineWidth,3);assert.deepEqual(shape.children[1].style.lineDash,[4,4]);assert.equal(shape.children[1].style.lineCap,'round');assert.equal(o.series[0].renderItem({dataIndex:0},api),null);assert.match(o.tooltip.formatter([{seriesId:'series-0',value:[t,4,0]}]),/Target: 7/);const selected:any=toECharts(m,undefined,undefined,undefined,{'series-0':true,'series-1':false});assert.equal(selected.series[0].renderItem({dataIndex:1},api).children[0].shape.width,48);assert.throws(()=>new DataPipeline(yaml({apex_config:{plotOptions:{bar:{hideZeroBarsWhenGrouped:true}}}})),/custom grouped bar geometry/);
 const horizontal=new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{plotOptions:{bar:{horizontal:true,barHeight:'50%'}},series:[{data:[{x:t,y:4,barHeightOffset:6,goals:[{value:7,strokeHeight:10,strokeWidth:3}]}]}]}})),hm=await horizontal.update(fake(async()=>[[hist(0,'2'),hist(30,'4')]]),end),ho:any=toECharts(hm),hs=ho.series[0].renderItem({dataIndex:1},{coord:([v,t])=>[v*10,100],size:()=>[80,80]});assert.equal(hs.children[0].shape.height,46);assert.deepEqual(hs.children[1].shape,{x1:70,x2:70,y1:90,y2:110});
});


test('upstream unused defaults are classified separately from rendering support',async()=>{
 assert.doesNotThrow(()=>translateApex({annotations:{shapes:[]}}));assert.throws(()=>translateApex({annotations:{shapes:[{type:'rect'}]}}),/no public shape schema/);const q={from:0,to:10,color:'#abcdef',name:'Named range'},p=new DataPipeline(yaml({chart_type:'pie',apex_config:{chart:{type:'treemap'},plotOptions:{treemap:{enableShades:false,colorScale:{ranges:[q]}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);assert.equal(m.presentation!.treemap!.ranges![0]!.name,'Named range');assert.equal(o.series[0].data[0].itemStyle.color,'#abcdef');assert.notEqual(o.series[0].data[0].name,'Named range');assert.throws(()=>translateApex({plotOptions:{treemap:{colorScale:{ranges:[{...q,name:4}]}}}}),/name/);
});


test('treemap uses absolute rectangle area but signed source data for labels, tooltip and shade',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false}],apex_config:{chart:{type:'treemap'},plotOptions:{treemap:{reverseNegativeShade:true,shadeIntensity:0.5,colorScale:{ranges:[{from:-8,to:8,color:'#808080'}]}}},dataLabels:{enabled:true,formatter:'EVAL:function(v){return "signed="+v}'}}})),m=await p.update(fake(async()=>[[hist(0,'-8'),hist(30,'4'),hist(60,'8')]]),end),o:any=toECharts(m),nodes=o.series[0].data[0].children;
 assert.deepEqual(nodes.map(n=>[n.value,n.ocSignedValue]),[[8,-8],[4,4],[8,8]]);assert.equal(nodes[0].itemStyle.color,'rgba(88,88,88,1)');assert.equal(nodes[2].itemStyle.color,'rgba(168,168,168,1)');assert.equal(o.series[0].label.formatter({data:nodes[0]}),'signed=-8');assert.match(o.tooltip.formatter({data:nodes[0]}),/-8/);assert.equal(m.series[0].points[0][1],-8);
 const normal:any=toECharts({...m,presentation:{...m.presentation,treemap:{...m.presentation!.treemap,reverseNegative:false}}});assert.equal(normal.series[0].data[0].children[0].itemStyle.color,'rgba(223,223,223,1)');
 const dark:any=toECharts({...m,presentation:{...m.presentation,theme:{mode:'dark'}}});assert.equal(dark.series[0].data[0].children[0].itemStyle.color,'rgba(168,168,168,1)');
 const scalar=new DataPipeline(yaml({chart_type:'pie',series:[{entity:id}],apex_config:{chart:{type:'treemap'},plotOptions:{treemap:{enableShades:false}}}})),sm=await scalar.update({...fake(async()=>[[hist(0,'-2'),hist(60,'-8')]]),states:{[id]:hist(60,'-8')}},end),so:any=toECharts(sm);assert.equal(sm.series[0].scalar,-8);assert.equal(so.series[0].data[0].value,8);assert.match(so.tooltip.formatter({data:so.series[0].data[0]}),/-8/);
});


test('showNullDataPoints renders isolated real samples without inventing coordinates for nulls',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false,stroke_width:4}],apex_config:{markers:{size:0,strokeWidth:2,showNullDataPoints:true}}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(15,'unavailable'),hist(30,'4'),hist(45,'unknown'),hist(60,'8'),hist(90,'9')]]),end),o:any=toECharts(m),s=o.series[0];
 assert.equal(s.showSymbol,true);assert.equal(s.symbolSize,0);assert.equal(s.data[0].symbolSize,6);assert.equal(s.data[2].symbolSize,6);assert.equal(s.data[1][1],null);assert.equal(s.data[3][1],null);assert.equal(s.data[4][1],8);assert.equal(s.connectNulls,false);
 const off:any=toECharts({...m,presentation:{...m.presentation,markers:{...m.presentation!.markers,showNullDataPoints:false}}});assert.equal(off.series[0].showSymbol,false);assert.deepEqual(off.series[0].data,m.series[0].points);
 const single:any=toECharts({...m,series:[{...m.series[0],points:[[start.getTime(),4]]}],presentation:{...m.presentation,markers:{...m.presentation!.markers,showNullDataPoints:false}}});assert.equal(single.series[0].data[0].symbolSize,6);assert.equal(single.series[0].showSymbol,true);
});


test('stroke pattern maps all five styles to bounded repeated paint independently of area fill',async()=>{
 for(const style of ['horizontalLines','verticalLines','slantedLines','squares','circles']){const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#123456'}],apex_config:{fill:{type:'solid',colors:['#abcdef']},stroke:{width:12,fill:{type:'pattern',colors:['#e713a7'],opacity:0.6,pattern:{style,width:12,height:8,strokeWidth:2}}}}})),o:any=toECharts(await p.update(fake(),end)),line=o.series[0].lineStyle,paint=line.color;assert.equal(paint.repeat,'repeat');assert.equal(paint.imageWidth,12);assert.equal(paint.imageHeight,8);const svg=decodeURIComponent(paint.image);assert.match(svg,/<path d="/);assert.match(svg,/stroke="rgb\(231,19,167\)"/);assert.match(svg,/stroke-width="(?:2|3)"/);assert.equal(line.opacity,0.6);assert.equal(o.series[0].areaStyle.color,'#abcdef');}
 assert.throws(()=>translateApex({stroke:{fill:{type:'pattern',pattern:{width:0}}}}),/pattern.width/);assert.doesNotThrow(()=>new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{stroke:{fill:{type:'pattern'}}}})));
});


test('safe CSS class tokens survive every native presentation path without accepting CSS or markup',()=>{
 const cls='chart-accent strong',style={cssClass:cls},p=translateApex({xaxis:{labels:{style},title:{text:'X',style},group:{groups:[{title:'G',cols:1}],style}},yaxis:{labels:{style},title:{text:'Y',style}},plotOptions:{treemap:{seriesTitle:{style}}},annotations:{xaxis:[{x:1,label:{text:'x',style}}],yaxis:[{y:2,label:{text:'y',style}}],points:[{x:1,y:2,label:{text:'point',style},marker:{cssClass:cls},customSVG:{SVG:'<circle r="5"/>',cssClass:cls}}]}});
 assert.equal(p.presentation.x!.labelCssClass,cls);assert.equal(p.presentation.x!.titleStyle!.cssClass,cls);assert.equal(p.presentation.x!.categoryGroups!.style!.cssClass,cls);assert.equal(p.axes![0].labelCssClass,cls);assert.equal(p.axes![0].titleStyle!.cssClass,cls);assert.equal(p.presentation.treemap!.seriesTitle!.cssClass,cls);const a=p.presentation.annotations!;assert.equal(a[0].labelStyle!.cssClass,cls);assert.equal(a[1].labelStyle!.cssClass,cls);assert.equal(a[2].labelStyle!.cssClass,cls);assert.equal(a[2].markerCssClass,cls);assert.equal(a[2].customSVG!.cssClass,cls);
 assert.doesNotThrow(()=>translateApex({xaxis:{labels:{style:{cssClass:''}}}}));for(const bad of ['x;stroke:red','<svg>','x[foo]','a'.repeat(65)])assert.throws(()=>translateApex({xaxis:{labels:{style:{cssClass:bad}}}}),/cssClass/);
});

test('obsolete stylesheet flags and neutral internal state do not change native options',()=>{
 for(const injectStyleSheet of [true,false])assert.deepEqual(translateApex({chart:{injectStyleSheet,nonce:'test-nonce'}}),translateApex({chart:{}}));
 assert.deepEqual(translateApex({xaxis:{sorted:false,convertedCatToNumeric:false}}),translateApex({xaxis:{}}));
 assert.throws(()=>translateApex({chart:{nonce:'x'.repeat(257)}}),/nonce/);
});

test('configuration rejects inherited fields and accessors without invoking getters',()=>{
 let invoked=0;const accessor=Object.defineProperty({},'chart',{enumerable:true,get(){invoked++;return {height:100};}});
 assert.throws(()=>normalize(yaml({apex_config:accessor})),/Unsafe configuration property/);
 assert.throws(()=>translateApex(accessor),/Unsupported or invalid/);
 assert.throws(()=>normalize(yaml({apex_config:Object.create({chart:{height:100}})})),/Unsafe configuration prototype/);
 assert.throws(()=>translateApex(Object.create({chart:{height:100}})),/Unsupported or invalid/);
 assert.equal(invoked,0);assert.equal(({} as any).polluted,undefined);
 const executable={toJSON(){invoked++;return {chart:{height:100}};}};
 assert.throws(()=>normalize(yaml({apex_config:executable})),/Unsafe configuration value: function/);
 assert.throws(()=>normalize(yaml({}),{bad:executable}),/Unsafe configuration value: function/);
 assert.throws(()=>normalize(yaml({apex_config:{chart:{height:BigInt(100)}}})),/Unsafe configuration value: bigint/);
 assert.throws(()=>normalize(yaml({apex_config:{chart:{height:Symbol('height')}}})),/Unsafe configuration value: symbol/);
 assert.equal(invoked,0);
});

test('audit annotation label paint, padding, offsets and event forwarding for all three annotation kinds',async()=>{
 const cb='EVAL:function(){return "hit"}', style={background:'#112233',color:'#abcdef',fontFamily:'monospace',fontSize:'15px',fontWeight:600,padding:{top:1,right:2,bottom:3,left:4}};
 const label={text:'Annotation',borderColor:'#445566',borderWidth:2,borderRadius:4,offsetX:3,offsetY:5,style,textAnchor:'end',orientation:'vertical',click:cb,mouseEnter:cb,mouseLeave:cb};
 const p=new DataPipeline(yaml({apex_config:{annotations:{
 xaxis:[{x:start.getTime()+60000,x2:start.getTime()+120000,borderColor:'#102030',borderWidth:3,strokeDashArray:4,label:{...label,position:'top'}}],
 yaxis:[{y:2,y2:5,borderColor:'#203040',fillColor:'#abcdef',opacity:0.4,strokeDashArray:5,label:{...label,position:'left'}}],
 points:[{x:start.getTime()+60000,y:3,marker:{fillColor:'#123456',offsetY:7,size:6},mouseEnter:cb,mouseLeave:cb,label:{...label,orientation:'horizontal',position:'bottom'}}],
 texts:[{x:10,y:20,text:'free',paddingTop:1,paddingRight:2,paddingBottom:3,paddingLeft:4}]
 }}})),m=await p.update(fake(),end),o:any=toECharts(m);
 const annotations=m.presentation!.annotations!;
 for(const a of annotations){const s=a.labelStyle!;assert.equal(s.color,'#abcdef');assert.equal(s.background,'#112233');assert.equal(s.family,'monospace');assert.equal(s.size,15);assert.equal(s.weight,600);assert.equal(s.borderColor,'#445566');assert.equal(s.borderWidth,2);assert.equal(s.borderRadius,4);assert.deepEqual(s.padding,[1,2,3,4]);assert.deepEqual([s.offsetX,s.offsetY],[3,5]);assert.equal(s.anchor,'right');for(const event of ['click','mouseEnter','mouseLeave'] as const)assert.equal(s.events![event]!(),'hit');}
 assert.equal(annotations[0].dash,4);assert.equal(annotations[0].color,'#102030');assert.equal(annotations[0].labelStyle!.vertical,true);assert.equal(annotations[1].fillColor,'#abcdef');assert.equal(annotations[1].opacity,0.4);assert.equal(annotations[1].dash,5);assert.equal(annotations[1].labelStyle!.position,'left');assert.equal(annotations[2].events!.mouseEnter!(),'hit');assert.equal(annotations[2].events!.mouseLeave!(),'hit');const point=o.series[0].markPoint.data.find(a=>a.ocAnnotationPart==='marker');assert.equal(point.itemStyle.color,'#123456');assert.deepEqual(point.symbolOffset,[0,7]);assert.deepEqual(o.graphic.find(g=>g.id==='opencharts-text-0').style.padding,[1,2,3,4]);
});
test('audit native heading, no-data, grid, tooltip and axis presentation with explicit style values',async()=>{
 const style={color:'#123456',fontFamily:'monospace',fontSize:'18px',fontWeight:600};
 const p=new DataPipeline(yaml({apex_config:{title:{text:'Main',floating:true,offsetX:7,offsetY:9,style},subtitle:{text:'Secondary',align:'right',margin:11,offsetX:-6,style},noData:{text:'Empty',align:'right',offsetX:-3,offsetY:5,style:{color:'#abcdef',fontFamily:'serif',fontSize:'16px'}},legend:{fontSize:'13px',horizontalAlign:'left'},grid:{show:false},tooltip:{enabled:false},xaxis:{floating:true,title:{text:'Time',style},labels:{datetimeFormatter:{year:'yyyy',month:'MMM',day:'dd',hour:'HH',minute:'mm',second:'ss'}}},yaxis:{floating:true,labels:{show:false},title:{text:'Power',style},crosshairs:{show:true,stroke:{color:'#654321',width:3,dashArray:4}}}}})),m=await p.update(fake(),end),o:any=toECharts(m,undefined,{width:800,height:400});
 assert.deepEqual([o.title[0].left,o.title[0].top],[15,17]);assert.equal(o.title[0].textStyle.fontFamily,'monospace');assert.equal(o.title[1].left,786);assert.equal(o.title[1].top,8);assert.equal(o.title[1].textStyle.color,'#123456');assert.equal(o.legend.textStyle.fontSize,13);assert.equal(o.xAxis.splitLine.show,false);assert.equal(o.yAxis[0].splitLine.show,false);assert.equal(o.tooltip.show,false);assert.equal(o.xAxis.offset,-15);assert.equal(o.yAxis[0].offset,-15);assert.equal(o.yAxis[0].axisLabel.show,false);assert.equal(o.yAxis[0].axisPointer.lineStyle.color,'#654321');assert.equal(o.yAxis[0].axisPointer.lineStyle.width,3);assert.deepEqual(o.yAxis[0].axisPointer.lineStyle.type,[4,4]);assert.equal(o.xAxis.nameTextStyle.fontFamily,'monospace');assert.equal(o.yAxis[0].nameTextStyle.color,'#123456');
 const blank:any=toECharts({...m,series:m.series.map(s=>({...s,points:[],scalar:undefined}))},undefined,{width:800,height:400});assert.equal(blank.title[2].text,'Empty');assert.equal(blank.title[2].left,789);assert.equal(blank.title[2].top,197);assert.equal(blank.title[2].textStyle.fontFamily,'serif');assert.deepEqual(m.presentation!.x!.dateFormats,{year:'yyyy',month:'MMM',day:'dd',hour:'HH',minute:'mm',second:'ss'});
});
test('audit circular center label typography and radial offsets, shadow and total callback',async()=>{
 const name={show:true,color:'#123456',fontSize:'16px',fontFamily:'monospace',fontWeight:600,offsetY:-12};
 const value={show:true,color:'#abcdef',fontSize:'20px',fontFamily:'serif',fontWeight:700,offsetY:17};
 const total={show:true,label:'Combined',color:'#aabbcc',fontSize:'18px',fontFamily:'sans-serif',fontWeight:500,formatter:'EVAL:function(w){return String(w.globals.seriesTotals.length)+" items"}'};
 const d=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id,name:'First'},{entity:id,name:'Second',attribute:'temperature'}],apex_config:{plotOptions:{pie:{donut:{labels:{show:true,name,value,total:{...total,showAlways:true}}}}}}})),dm=await d.update(fake(),end),o:any=toECharts(dm,undefined,{width:800,height:400},'series-0');
 const a=o.graphic.find(g=>g.id==='opencharts-center-name'),b=o.graphic.find(g=>g.id==='opencharts-center-value');assert.equal(a.style.text,'Combined');assert.equal(a.style.fill,'#aabbcc');assert.equal(a.style.fontSize,18);assert.equal(a.style.fontFamily,'sans-serif');assert.equal(a.style.fontWeight,500);assert.equal(b.style.text,'2 items');assert.equal(b.style.fill,'#abcdef');assert.equal(b.style.fontSize,20);assert.equal(b.style.fontFamily,'serif');assert.equal(b.style.fontWeight,700);assert.equal(b.y,201);
 const hovered:any=toECharts({...dm,presentation:{...dm.presentation,pie:{...dm.presentation!.pie,labels:{...dm.presentation!.pie!.labels,total:{...dm.presentation!.pie!.labels!.total,always:false}}}}},undefined,{width:800,height:400},'series-0');const n=hovered.graphic.find(g=>g.id==='opencharts-center-name');assert.equal(n.style.text,'First');assert.equal(n.style.fill,'#123456');assert.equal(n.style.fontFamily,'monospace');assert.equal(n.style.fontWeight,600);assert.equal(n.y,172);
 const shadow={enabled:true,color:'#102030',opacity:0.4,blur:6,top:3,left:-2};
 const r=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'First'},{entity:id,name:'Second'}],apex_config:{plotOptions:{radialBar:{offsetX:12,offsetY:-8,hollow:{background:'#fff',dropShadow:shadow},track:{dropShadow:shadow},barLabels:{enabled:true,fontFamily:'serif',fontWeight:700},dataLabels:{show:true,name,value,total}}}}})),rm=await r.update(fake(),end),ro:any=toECharts(rm,undefined,{width:800,height:400});assert.deepEqual(ro.series[0].center,[412,176]);for(const gid of ['opencharts-hole','opencharts-track-series-0']){const g=ro.graphic.find(g=>g.id===gid);assert.equal(g.style.shadowColor,'rgba(16,32,48,0.4)');assert.equal(g.style.shadowOffsetX,-2);assert.equal(g.style.shadowOffsetY,3);}
 const label=ro.graphic.find(g=>g.id==='opencharts-bar-label-series-0');assert.equal(label.style.fontFamily,'serif');assert.equal(label.style.fontWeight,700);assert.equal(ro.graphic.find(g=>g.id==='opencharts-center-value').style.text,'2 items');
});
test('audit data label shadow, independent gradient stroke and image stroke',async()=>{
 const shadow={enabled:true,color:'#112233',opacity:0.4,blur:4,top:3,left:-2};
 const gradient={type:'vertical',shade:'dark',shadeIntensity:0.25,opacityFrom:0.2,opacityTo:0.8,stops:[0,50,100],inverseColors:false};
 const p=new DataPipeline(yaml({series:[{entity:id,type:'area'}],apex_config:{dataLabels:{enabled:true,dropShadow:shadow,background:{enabled:true,dropShadow:shadow}},stroke:{fill:{type:'gradient',colors:['#808080'],gradient}}}})),m=await p.update(fake(),end),o:any=toECharts(m);const label=o.series[0].label;assert.equal(label.textShadowOffsetX,-2);assert.equal(label.textShadowOffsetY,3);assert.equal(label.shadowOffsetX,-2);assert.equal(label.shadowOffsetY,3);assert.equal(label.shadowColor,'rgba(17,34,51,0.4)');assert.deepEqual(m.presentation!.stroke!.gradient!.stops,[0,50,100]);assert.equal(m.presentation!.stroke!.gradient!.shade,'dark');assert.equal(m.presentation!.stroke!.gradient!.intensity,0.25);assert.equal(o.series[0].lineStyle.color.type,'linear');assert.match(o.series[0].lineStyle.color.colorStops[0].color,/,0.2\)$/);assert.match(o.series[0].lineStyle.color.colorStops.at(-1).color,/,0.8\)$/);
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAO+jRZsAAAAASUVORK5CYII=';
 const q=new DataPipeline(yaml({series:[{entity:id,type:'area'}],apex_config:{stroke:{fill:{type:'image',image:{src:png,width:12,height:18}}}}})),v:any=toECharts(await q.update(fake(),end));assert.deepEqual(v.series[0].lineStyle.color,{image:png,repeat:'repeat',imageWidth:12,imageHeight:18});
});

test('audit linked brush alias and point enter/leave retain source identity and dispose',async()=>{
 const p=new DataPipeline(yaml({apex_config:{chart:{id:'brush-source',brush:{enabled:true,target:'target-a'},events:{dataPointMouseEnter:'EVAL:function(e,c,o){globalThis.__ocHover.push(["enter",o.seriesIndex,o.dataPointIndex,o.value])}',dataPointMouseLeave:'EVAL:function(e,c,o){globalThis.__ocHover.push(["leave",o.seriesIndex,o.dataPointIndex,o.value])}'}}}})),m=await p.update(fake(),end);
 assert.deepEqual(m.presentation.linkedBrush.targets,['target-a']);
 const handlers=new Map(),e:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},dispatchAction(){}};
 const {EChartsRenderer}=await import('../src/adapters/echarts'),r=new EChartsRenderer(e),calls=[];(globalThis as any).__ocHover=calls;
 try{r.render(m);for(const n of ['mouseover','mouseout'])handlers.get(n)({componentType:'series',seriesId:'series-0',dataIndex:0,event:{event:{}}});assert.deepEqual(calls,[['enter',0,0,m.series[0].points[0][1]],['leave',0,0,m.series[0].points[0][1]]]);}finally{r.dispose();delete (globalThis as any).__ocHover;}assert.equal(handlers.size,0);
});
test('audit circular export headers, value formatter, image filenames and dimensions',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id,name:'First'}],apex_config:{chart:{toolbar:{tools:{download:true},export:{width:640,scale:2,csv:{headerValue:'Measurement',valueFormatter:'EVAL:function(v){return v+" W"}'},png:{filename:'png-fixture'},svg:{filename:'svg-fixture'}}}}}})),m=await p.update(fake(),end),{csvExport,exportFilename}=await import('../src/core/export');
 assert.match(csvExport(m),/category,Measurement/);assert.ok(csvExport(m).includes('First,'+m.series[0].scalar+' W'));assert.equal(exportFilename(m,'png'),'png-fixture.png');assert.equal(exportFilename(m,'svg'),'svg-fixture.svg');assert.equal(m.presentation.exportOptions.width,640);assert.equal(m.presentation.exportOptions.scale,2);
});
test('audit structured OHLC glyph and constant bubble radius',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime(),[2,9,1,7]]];'}],apex_config:{chart:{type:'candlestick'},plotOptions:{candlestick:{type:'ohlc'}}}})),m=await p.update(fake(),end),o:any=toECharts(m),shape=o.series[0].renderItem({dataIndex:0},{coord:([t,v])=>[100,200-v*10]});
 assert.equal(o.series[0].type,'custom');assert.equal(shape.children.length,3);assert.ok(shape.children.every(c=>c.type==='line'));assert.equal(shape.children[0].shape.y1,110);assert.equal(shape.children[0].shape.y2,190);
 const q=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime(),2,4],[end.getTime(),3,16]];'}],apex_config:{chart:{type:'bubble'},plotOptions:{bubble:{zScaling:false,minBubbleRadius:2,maxBubbleRadius:10}}}})),v:any=toECharts(await q.update(fake(),end));assert.equal(v.series[0].symbolSize([0,2,4]),20);assert.equal(v.series[0].symbolSize([0,3,16]),20);
});
test('audit heatmap explicit signed bounds, shade reversal, inverse and replacement category labels',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false,color:'#808080'}],apex_config:{chart:{type:'heatmap'},xaxis:{categories:['A','B'],overwriteCategories:['X','Y']},plotOptions:{heatmap:{reverseNegativeShade:true,shadeIntensity:0.5,colorScale:{inverse:true,min:-8,max:8}}}}})),m=await p.update(fake(async()=>[[hist(0,'-4'),hist(60,'8')]]),end),o:any=toECharts(m);
 assert.equal(o.series[0].data[0].itemStyle.color,'rgba(144,144,144,1)');assert.equal(o.series[0].data[1].itemStyle.color,'rgba(128,128,128,1)');assert.equal(o.xAxis.axisLabel.formatter(o.xAxis.data[0],0),'X');assert.equal(o.xAxis.axisLabel.formatter(o.xAxis.data[1],1),'Y');
 const v:any=toECharts({...m,presentation:{...m.presentation,heatmap:{...m.presentation.heatmap,reverseNegative:false}}});assert.equal(v.series[0].data[0].itemStyle.color,'rgba(176,176,176,1)');
});
test('audit treemap distributed palette and configured range bounds preserve signed data',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false,color:'#808080'},{entity:id,extend_to:false,color:'#202020'}],apex_config:{chart:{type:'treemap'},plotOptions:{treemap:{distributed:true,colorScale:{inverse:true,min:-10,max:20}}}}})),m=await p.update(fake(async()=>[[hist(0,'-4'),hist(60,'8')]]),end),o:any=toECharts(m);
 const nodes=o.series[0].data[0].children;assert.deepEqual(nodes.map(n=>[n.value,n.ocSignedValue]),[[4,-4],[8,8]]);assert.notEqual(nodes[0].itemStyle.color,nodes[1].itemStyle.color);
 const v:any=toECharts({...m,presentation:{...m.presentation,treemap:{...m.presentation.treemap,min:-20,max:40}}});assert.notEqual(v.series[0].data[0].children[1].itemStyle.color,nodes[1].itemStyle.color);
});

test('audit card clock precedence follows HA time_format, not number locale',async()=>{
 const {resolveHours12}=await import('../src/core/format');
 assert.equal(resolveHours12(undefined,{language:'en-US',time_format:'24'}),false);assert.equal(resolveHours12(undefined,{language:'pl-PL',time_format:'12'}),true);
 assert.equal(resolveHours12(false,{language:'en-US',time_format:'12'}),false);assert.equal(resolveHours12(true,{language:'pl-PL',time_format:'24'}),true);
 assert.equal(resolveHours12(undefined,{language:'en-US',time_format:'language'},'pl-PL'),true);assert.equal(resolveHours12(undefined,{language:'en-US'},'pl-PL'),false);
 const p=new DataPipeline(yaml({locale:'pl-PL'})),m=await p.update({...fake(),locale:{language:'pl-PL',time_format:'12'}},end,'UTC');assert.equal(m.hours12,true);assert.match(timeLabel(Date.UTC(2026,0,1,15),{...m,locale:'en-US'}),/03:00.*PM/);
 const q=new DataPipeline(yaml({hours_12:false}));assert.equal((await q.update({...fake(),locale:{language:'en-US',time_format:'12'}},end)).hours12,false);
});
test('audit HA-owned layout and style metadata pass through without executing CSS or changing history',async()=>{
 const patch={style:'div {color:red}',card_mod:{style:':host {color:blue}'},view_layout:{position:'main'},visibility:[{condition:'state',entity:id,state:'8'}],grid_options:{columns:12,rows:4},index:1,view_index:2};
 const p=new DataPipeline(yaml(patch)),q=new DataPipeline(yaml());assert.deepEqual(p.normalized.config.card_mod,patch.card_mod);assert.deepEqual((await p.update(fake(),end)).series,(await q.update(fake(),end)).series);
 assert.throws(()=>new DataPipeline(yaml({grid_options:JSON.parse('{"__proto__":{}}')})),/Unsafe/);
 assert.throws(()=>new DataPipeline(yaml({y_axis_precision:2})));assert.throws(()=>new DataPipeline(yaml({series:[{entity:id,extend_to_end:true}]})));
});
test('audit duration policy rejects negative delays but retains signed offsets',()=>{
 assert.throws(()=>normalize(yaml({update_delay:'-2s'})),/update_delay/);
 const n=normalize(yaml({update_delay:'0ms',span:{offset:'-1h'},series:[{entity:id,offset:'-2h',time_delta:'+30min'}]}));
 assert.equal(n.updateDelay,0);assert.equal(n.offset,-3600000);assert.deepEqual(n.seriesOffsets,[-7200000]);assert.deepEqual(n.timeDeltas,[1800000]);
});
test('audit start_with_last preserves previous bucket boundary and empty future buckets',async()=>{
 const rows=[[hist(5,'2'),hist(45,'6'),hist(75,'9'),hist(105,'12')]];
 for(const enabled of [false,true]){const {entry}=graph({group_by:{func:'diff',duration:'1h',fill:'null',start_with_last:enabled}},async()=>rows);await entry._updateHistory(start,end);assert.deepEqual(entry.history.map(p=>p[1]),enabled?[4,6]:[4,3]);}
 const s=new Date('2099-01-01T00:00:00Z'),e=new Date('2099-01-01T02:00:00Z'),future=graph({group_by:{func:'diff',duration:'1h',fill:'last',start_with_last:true}},async()=>[[{...hist(0,'7'),last_changed:'2099-01-01T01:10:00Z'}]]);await future.entry._updateHistory(s,e);assert.ok(future.entry.history.every(p=>p[1]===null||Number.isFinite(p[1])));
 const huge=graph({group_by:{func:'avg',duration:'1ms',fill:'null'}});await assert.rejects(huge.entry._updateHistory(start,end),/bucket limit/);assert.equal(huge.calls.length,0);
});
test('audit binary bucket allocation matches independent half-open interval oracle',async()=>{
 const samples=Array.from({length:220},(_,i)=>({minute:i/2-20,value:(i*17)%47-23}));
 const {entry}=graph({group_by:{func:'sum',duration:'10min',fill:'null'}},async()=>[samples.map(p=>hist(p.minute,String(p.value)))]);await entry._updateHistory(start,end);
 const expected=Array.from({length:12},(_,i)=>[start.getTime()+i*600000,samples.filter(p=>p.minute>=i*10&&p.minute<(i+1)*10).reduce((a,p)=>a+p.value,0)]).slice(0,9);
 assert.deepEqual(entry.history,expected);
});

test('audit haptic action values validate across typed action families including upstream inert toggle-menu',()=>{
 for(const haptic of ['success','warning','failure','light','medium','heavy','selection'])for(const action of [{action:'toggle'},{action:'more-info'},{action:'call-service',service:'light.turn_on'},{action:'navigate',navigation_path:'/lovelace'},{action:'url',url_path:'https://example.com/'},{action:'fire-dom-event',browser_mod:{message:'test'}},{action:'none'},{action:'toggle-menu'}])assert.equal(validateActions({tap_action:{...action,haptic}},'actions',id)!.tap_action!.haptic,haptic);
 assert.throws(()=>validateActions({tap_action:{action:'toggle',haptic:'other'}},'actions',id),/haptic/);
 assert.throws(()=>validateActions({tap_action:{action:'toggle-menu',haptic:'light',service:'light.turn_on'}},'actions',id),/service/);
});

test('audit native dash patterns retain per-series arrays and responsive overrides',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,stroke_dash:[2,5,8,3],stroke_width:4},{entity:id,stroke_dash:3}],apex_config:{responsive:[{breakpoint:500,options:{stroke:{dashArray:[4,0]}}}]}})),m=await p.update(fake(),end),o:any=toECharts(m);assert.deepEqual(o.series[0].lineStyle.type,[2,5,8,3]);assert.deepEqual(o.series[1].lineStyle.type,[3,3]);assert.equal(o.series[0].lineStyle.width,4);
 const {responsiveModel}=await import('../src/adapters/echarts');const narrow:any=toECharts(responsiveModel(m,400));assert.deepEqual(narrow.series[0].lineStyle.type,[4,4]);assert.equal(narrow.series[1].lineStyle.type,'solid');const wide:any=toECharts(responsiveModel(m,800));assert.deepEqual(wide.series[0].lineStyle.type,[2,5,8,3]);for(const dash of [[],[0,0],[1,-1],[Infinity,2],Array(33).fill(1)])assert.throws(()=>new DataPipeline(yaml({series:[{entity:id,stroke_dash:dash}]})),/stroke_dash/);
});
test('audit intentional union and metadata exceptions are bounded and non-executable',()=>{
 assert.equal(translateAxis({title:'Power'},'yaxis').title,'Power');assert.equal(translateAxis({title:{text:'Power'}},'yaxis').title,'Power');
 for(const title of [123,true,[],{unknown:true},'EVAL:()=>1'])assert.throws(()=>translateAxis({title},'yaxis'),/title/);
 const raw={label:'fixture',nested:{unknown:true}},p=translateApex({series:[{data:[{x:1,y:2,meta:raw}]}]}).presentation.seriesAppearance![0]!.data![0]!.meta;assert.deepEqual(p,raw);assert.notEqual(p,raw);assert.notEqual(p.nested,raw.nested);assert.throws(()=>translateApex({series:[{data:[{x:1,y:2,meta:{bad:()=>1}}]}]}),/meta/);
});

test('audit independent zoom, fill and gradient controls actually change native options',async()=>{
 for(const enabled of [false,true])for(const type of ['x','y','xy']){const p=new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled,type}}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(!!o.dataZoom?.length,enabled);if(enabled){assert.equal(o.dataZoom.some(z=>z.xAxisIndex===0),type!=='y');assert.equal(o.dataZoom.some(z=>z.yAxisIndex===0),type!=='x');}}
 for(const type of ['solid','gradient']){const p=new DataPipeline(yaml({series:[{entity:id,type:'area',color:'#123456'}],apex_config:{fill:{type},stroke:{fill:{type}}}})),o:any=toECharts(await p.update(fake(),end));assert.equal(typeof o.series[0].areaStyle.color,type==='solid'?'string':'object');assert.equal(typeof o.series[0].lineStyle.color,type==='solid'?'string':'object');}
 for(const type of ['horizontal','vertical','diagonal1','diagonal2']){const p=new DataPipeline(yaml({series:[{entity:id,type:'area'}],apex_config:{stroke:{fill:{type:'gradient',gradient:{type}}}}})),o:any=toECharts(await p.update(fake(),end)),g=o.series[0].lineStyle.color;assert.deepEqual([g.x,g.y,g.x2,g.y2],{horizontal:[0,0,1,0],vertical:[0,0,0,1],diagonal1:[0,0,1,1],diagonal2:[1,0,0,1]}[type]);}
 for(const type of ['solid','gradient']){const p=new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{series:[{data:[{x:start.getTime(),y:2,fill:{type}}]}]}})),o:any=toECharts(await p.update(fake(),end));assert.equal(typeof o.series[0].data[0].itemStyle.color,type==='solid'?'string':'object');}
});
test('audit formatter mutation is local to one invocation and cannot contaminate neighboring labels',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First',extend_to:false}],apex_config:{dataLabels:{enabled:true,enabledOnSeries:[0],formatter:'EVAL:function(v,o){const old=o.w.globals.seriesNames[0]+":"+o.series[0][0];o.w.globals.seriesNames[0]="changed";o.series[0][0]=999;return old;}'},tooltip:{y:{formatter:'EVAL:function(v,o){const old=o.series[0][0];o.series[0][0]=999;return old;}'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 for(const point of m.series[0].points)assert.equal(o.series[0].label.formatter({value:point}),'First:2');const arg={seriesId:'series-0',value:m.series[0].points[0]};assert.equal(o.tooltip.formatter(arg),o.tooltip.formatter(arg));assert.equal(m.series[0].points[0][1],2);
});
test('audit nonfinite history readings follow fill policy; transform reuses compiled function across updates',async()=>{
 for(const [fill,expected] of [['null',[2,null,4]],['last',[2,2,4]],['zero',[2,0,4]]] as const){const {entry}=graph({fill_raw:fill,transform:'return Number(x)*2;'},async()=>[[hist(0,'1'),hist(30,'Infinity'),hist(60,'2')]]);await entry._updateHistory(start,end);assert.deepEqual(entry.history.map(p=>p[1]),expected);const compiled=(entry as any)._compiledTransform;assert.equal(typeof compiled,'function');await entry._updateHistory(start,end);assert.equal((entry as any)._compiledTransform,compiled);assert.equal(entry.min,Math.min(...expected.filter(v=>v!==null)));assert.equal(entry.max,4);}
 const {entry}=graph({},async()=>[[hist(0,'unknown')]]);await entry._updateHistory(start,end);assert.equal(entry.min,undefined);assert.equal(entry.max,undefined);
});
test('audit card palette cycling, series override, width, opacity and extension boundaries',async()=>{
 const p=new DataPipeline(yaml({color_list:['#112233','#445566'],series:[{entity:id,type:'area',stroke_width:3,opacity:0.4,extend_to:'end'},{entity:id,type:'line',color:'#abcdef',extend_to:false},{entity:id,type:'column',extend_to:'end'},{entity:id,type:'line',extend_to:'now'}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(m.series.map(s=>s.color),['#112233','#abcdef','#112233','#445566']);assert.equal(o.series[0].lineStyle.width,3);assert.equal(o.series[0].areaStyle.opacity,0.4);assert.equal(m.series[0].points.at(-1)![0],end.getTime());assert.equal(m.series[1].points.at(-1)![0],Date.parse(at(60)));assert.equal(m.series[2].points.at(-1)![0],Date.parse(at(60)));assert.equal(m.series[3].points.at(-1)![0],end.getTime());
});
test('audit before/after-now headers preserve strict upstream nearest sample semantics',async()=>{
 const p=new DataPipeline(yaml({graph_span:'4h',span:{start:'day'},header:{show:true,show_states:true},series:[{entity:id,show:{in_header:'before_now',name_in_header:false},data_generator:'return [[start.getTime(),2],[start.getTime()+3600000,4],[start.getTime()+10800000,8]];'},{entity:id,show:{in_header:'after_now'},data_generator:'return [[start.getTime(),2],[start.getTime()+3600000,4],[start.getTime()+10800000,8]];'}]})),m=await p.update(fake(),end,'UTC');assert.deepEqual(m.header!.values.map(v=>[v.value,v.showName]),[[4,false],[8,true]]);
});

// The pinned MIT card converts series to percent before Radial.js receives them.
// Radial.js reads its own dataLabels group, not root enabledOnSeries.
test('audit radial defaults use percentage and independent inner labels while header retains raw values',async()=>{
 const p=new DataPipeline(yaml({chart_type:'radialBar',header:{show:true,show_states:true},series:[{entity:id,name:'Tank',min:0,max:20,unit:'W',show:{datalabels:false}}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.series[0].scalar,8);assert.equal(m.header.values[0].value,8);assert.equal(o.series[0].detail.show,true);assert.equal(o.series[0].detail.formatter(),'40%');assert.equal(o.series[0].data[0].name,'Tank');
 const over=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,min:0,max:4,show:{datalabels:true}}]})),q:any=toECharts(await over.update(fake(),end));assert.equal(q.series[0].data[0].value,100);assert.equal(q.series[0].detail.formatter(),'200%');
 const multi=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'One',min:0,max:20},{entity:id,name:'Two',min:0,max:10}]})),mm=await multi.update(fake(),end),base:any=toECharts(mm),hover:any=toECharts(mm,undefined,{width:800,height:400},'series-1');assert.equal(base.graphic.find(g=>g.id==='opencharts-center-value').style.text,'');assert.equal(hover.graphic.find(g=>g.id==='opencharts-center-name').style.text,'Two');assert.equal(hover.graphic.find(g=>g.id==='opencharts-center-value').style.text,'80%');
 const custom=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'Tank',min:0,max:20}],apex_config:{plotOptions:{radialBar:{dataLabels:{name:{formatter:'EVAL:function(v){return "Name: "+v}'},value:{show:false}}}}}})),co:any=toECharts(await custom.update(fake(),end));assert.equal(co.series[0].data[0].name,'Name: Tank');assert.equal(co.series[0].detail.show,false);
 const root=new DataPipeline(yaml({chart_type:'radialBar',series:[{entity:id,name:'Tank',min:0,max:20}],apex_config:{dataLabels:{enabled:false,style:{colors:['#ff0000'],fontSize:'32px'},formatter:'EVAL:function(){return "ROOT LABEL"}'}}})),ro:any=toECharts(await root.update(fake(),end));assert.equal(ro.series[0].detail.show,true);assert.equal(ro.series[0].detail.formatter(),'40%');assert.equal(ro.series[0].data[0].name,'Tank');assert.equal(ro.series[0].axisLine.lineStyle.color[0][1],'rgba(128,128,128,0.2)');
});

test('experimental feature flags leave inactive brush and hidden series options inert',async()=>{
 const p=new DataPipeline(yaml({brush:{selection_span:'20min',apex_config:{chart:{height:120}}},series:[{entity:id,show:{hidden_by_default:true,in_brush:true}}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.brush,undefined);assert.equal(m.series[0].hiddenInitially,false);assert.equal(o.legend.selected['series-0'],true);
 assert.throws(()=>new DataPipeline(yaml({brush:{selection_span:'0s'}})),/selection_span/);
 const enabled=new DataPipeline(yaml({experimental:{hidden_by_default:true,brush:true},brush:{selection_span:'20min',apex_config:{chart:{height:120}}},series:[{entity:id,show:{hidden_by_default:true,in_brush:true}}]})),q=await enabled.update(fake(),end);assert.equal(q.series[0].hiddenInitially,true);assert.equal(q.brush!.height,120);assert.equal(q.brush!.selectionSpan,1200000);
});
test('schema bypass accepts inherited entity and inert native unknowns but guards known values and renderer keys',async()=>{
 const experimental={disable_config_validation:true};
 assert.equal(normalize(yaml({experimental,all_series_config:{entity:id},series:[{name:'Inherited'}]})).config.series[0].entity,id);
 assert.throws(()=>normalize(yaml({all_series_config:{entity:id},series:[{name:'Inherited'}]})));
 for(const patch of [{experimental:{disable_config_validation:'true'}},{experimental,series:[{entity:id,show:{in_chart:'false'}}]},{experimental,series:[{entity:id,group_by:{func:'bad'}}]},{experimental,series:[null]},{experimental,span:{start:'invalid'}}])assert.throws(()=>new DataPipeline(yaml(patch)));
 for(const patch of [{span:{unknown:true}},{series:[{entity:id,group_by:{unknown:true}}]},{series:[{entity:id,statistics:{unknown:true}}]},{experimental:{...experimental,unknown:true}}]){
  assert.doesNotThrow(()=>new DataPipeline(yaml({experimental,...patch})));
  assert.throws(()=>new DataPipeline(yaml({...patch,experimental:{...(patch.experimental??{}),disable_config_validation:false}})));
 }
 const baseline=yaml({experimental,series:[{entity:id,show:{datalabels:true},data_generator:'return [[start.getTime(),7]];'}]});
 const extra=yaml({...baseline,unknownRoot:'EVAL:throw new Error("never execute")',experimental:{...experimental,unknown:true},span:{unknown:true},header:{show:true,unknown:true},now:{show:false,unknown:true},show:{unknown:true},brush:{unknown:true},series:[{...baseline.series[0],unknownSeries:true,show:{datalabels:true,unknown:true},group_by:{unknown:true}}]});
 const m=await new DataPipeline(baseline).update(fake(),end),q=await new DataPipeline(extra).update(fake(),end);
 assert.deepEqual(q.series,m.series);assert.deepEqual(q.axes,m.axes);assert.equal((toECharts(q) as any).series[0].label.formatter({value:[q.start,7]}),'7');
 for(const patch of [{apex_config:{unknown:true}},{experimental:{...experimental,brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:{chart:{unknown:true}}}},{series:[{entity:id,header_actions:{tap_action:{action:'url',url_path:'javascript:alert(1)'}}}]}])assert.throws(()=>new DataPipeline(yaml({experimental,...patch})));
});
test('navigation rejects control characters and normalized cross-origin paths',()=>{
 for(const path of ['//example.com','/\\example.com','/\texample.com','/\n/example.com','/foo\rbar','https://example.com','/foo bar'])assert.throws(()=>validateActions({tap_action:{action:'navigate',navigation_path:path}},'header.title_actions'),/navigation_path/);
 for(const path of ['/lovelace','/lovelace/view?name=two%20words#chart','/'])assert.doesNotThrow(()=>validateActions({tap_action:{action:'navigate',navigation_path:path}},'header.title_actions'));
});

test('legacy root labels merge selection and replace default formatter instead of wrapping it',async()=>{
 const make=async(config:any)=>{const m=await new DataPipeline(yaml(config)).update(fake(),end);return {m,o:toECharts(m) as any};};
 const none=await make({series:[{entity:id},{entity:id}],apex_config:{dataLabels:{enabled:true}}});assert.deepEqual(none.o.series.map(s=>s.label.show),[false,false]);
 const union=await make({series:[{entity:id,show:{datalabels:true}},{entity:id},{entity:id,show:{datalabels:false}}],apex_config:{dataLabels:{enabled:true,enabledOnSeries:[2]}}});assert.deepEqual(union.o.series.map(s=>s.label.show),[true,false,true]);
 const disabled=await make({series:[{entity:id,show:{datalabels:true}}],apex_config:{dataLabels:{enabled:false}}});assert.equal(disabled.o.series[0].label.show,false);
 const invert=await make({series:[{entity:id,invert:true,show:{datalabels:true}}],apex_config:{dataLabels:{formatter:'EVAL:function(v){return "engine="+v}'}}});assert.equal(invert.o.series[0].label.formatter({value:[Date.parse(at(60)),-8]}),'engine=-8');
 const total=await make({stacked:true,series:[{entity:id,type:'area',show:{datalabels:'total'}},{entity:id,type:'area'}]});assert.equal(total.o.series[0].label.formatter({value:[Date.parse(at(60)),8]}),'16');
 const replaceTotal=await make({stacked:true,series:[{entity:id,type:'column',show:{datalabels:'total'}},{entity:id,type:'column'}],apex_config:{dataLabels:{formatter:'EVAL:function(v){return "engine="+v}'}}});assert.equal(replaceTotal.o.series[0].label.formatter({value:[Date.parse(at(60)),8]}),'engine=8');
 for(const chart_type of ['pie','donut']){
  const custom=await make({chart_type,series:[{entity:id,show:{datalabels:false}},{entity:id}],apex_config:{dataLabels:{enabledOnSeries:[1],formatter:'EVAL:function(v){return "percent="+v}'}}});
  assert.equal(custom.o.series[0].data[0].label.show,true);assert.equal(custom.o.series[0].label.formatter({name:'series-0',percent:50}),'percent=50');
  const normal=await make({chart_type,series:[{entity:id,show:{datalabels:false}},{entity:id}],apex_config:{dataLabels:{enabledOnSeries:[0]}}});assert.equal(normal.o.series[0].data[0].label.show,false);assert.equal(normal.o.series[0].data[1].label.show,true);assert.equal(normal.o.series[0].label.formatter({name:'series-1',percent:50}),'8');
 }
});

test('legacy entities alias and unambiguous series configuration',()=>{
 const old:any=yaml();delete old.series;old.entities=[{entity:id,name:'Legacy'}];assert.equal(normalize(old).config.series[0].name,'Legacy');
 assert.throws(()=>normalize(yaml({entities:[{entity:id}]})),/Ambiguous/);
 assert.throws(()=>normalize({...old,entities:'bad'}),/entities alias/);
});
test('raw header refresh is independent of graph history and preserves source identity',async()=>{
 const p=new DataPipeline(yaml({header:{show:true,show_states:true},series:[{entity:id,name:'History'},{entity:id,attribute:'temperature',show:{in_header:'raw',zero_in_header:false,null_in_header:false}}]})),m=await p.update(fake(),end);
 assert.deepEqual(m.header!.values.map(v=>[v.sourceIndex,v.value]),[[0,8],[1,21]]);
 const newHass={...fake(),states:{[id]:{...state,attributes:{temperature:37,unit_of_measurement:'W',friendly_name:'New'}}}};
 const next=p.refreshRawHeader(m,newHass);assert.notEqual(next,m);assert.equal(next.series,m.series);assert.equal(next.header!.values[0],m.header!.values[0]);assert.deepEqual(next.header!.values.map(v=>[v.sourceIndex,v.value]),[[0,8],[1,37]]);assert.equal(next.header!.values[1].unit,'W');assert.equal(p.refreshRawHeader(next,newHass),next);
 const zero={...newHass,states:{[id]:{...state,attributes:{temperature:0}}}};const hidden=p.refreshRawHeader(next,zero);assert.equal(hidden.header!.values.length,1);assert.equal(p.refreshRawHeader(hidden,newHass).header!.values.length,2);
});


test('circular history shortcut matches pinned pre-default group_by semantics',async()=>{
 for(const chart_type of ['pie','donut','radialBar']){
  for(const [group_by,shortcut] of [[undefined,true],[{func:'raw'},true],[{},false],[{duration:'30min'},false],[{func:'avg',duration:'1h'},false]] as const){
   let calls=0;
   const p=new DataPipeline(yaml({chart_type,series:[{entity:id,...(group_by===undefined?{}:{group_by})}]}));
   assert.equal(p.normalized.config.series[0].ignore_history,shortcut);
   const m=await p.update(fake(async()=>{calls++;return [[hist(0,'2'),hist(60,'6')]]}),end);
   assert.equal(calls,shortcut?0:1);
   if(shortcut)assert.equal(m.series[0].scalar,8);
  }
 }
});


test('independent brush stroke and fill styles preserve main series and brush defaults',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},apex_config:{stroke:{width:12,curve:'straight',colors:['#222222']},fill:{opacity:0.9}},series:[{entity:id,type:'area',color:'#112233',curve:'stepline',stroke_width:3,stroke_dash:4,show:{in_brush:true}},{entity:id,type:'area',color:'#445566',show:{in_chart:false,in_brush:true}}],brush:{apex_config:{stroke:{width:[2,6],colors:['#aa0000','#00aa00'],dashArray:[3,7],lineCap:'round'},fill:{opacity:[0.2,0.4],colors:['#001122','#334455']}}}}));
 const m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.brush!.height,120);assert.equal(o.series[0].lineStyle.width,12);
 const [first,second]=o.series.slice(1);
 assert.equal(first.step,'end');assert.equal(first.lineStyle.width,3);assert.deepEqual(first.lineStyle.type,[4,4]);assert.equal(first.lineStyle.color,'#aa0000');assert.equal(first.lineStyle.cap,'round');assert.equal(first.areaStyle.color,'#001122');assert.equal(first.areaStyle.opacity,0.7);
 assert.equal(second.smooth,true);assert.equal(second.lineStyle.width,5);assert.deepEqual(second.lineStyle.type,[3,3]);assert.equal(second.areaStyle.opacity,0.7);
 const q=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,type:'area',show:{in_brush:true}}]})),d:any=toECharts(await q.update(fake(),end));assert.equal(d.series[1].lineStyle.width,5);assert.equal(d.series[1].areaStyle.opacity,0.7);
 assert.doesNotThrow(()=>new DataPipeline(yaml({brush:{apex_config:{legend:{show:true}}}})));
 assert.throws(()=>new DataPipeline(yaml({experimental:{brush:true},brush:{apex_config:{legend:{show:true}}},series:[{entity:id,show:{in_brush:true}}]})),/brush.apex_config.legend/);
});


test('brush stacks are independent of main selection and stack override',async()=>{
 const p=new DataPipeline(yaml({stacked:true,experimental:{brush:true},series:[{entity:id,type:'column',stack_group:'a',show:{in_brush:true}},{entity:id,type:'column',stack_group:'a',show:{in_chart:false,in_brush:true}},{entity:id,type:'column',stack_group:'b',show:{in_brush:true}},{entity:id,type:'line',show:{in_brush:true}}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m),overview=o.series.filter(s=>s.id.startsWith('brush-'));
 assert.equal(overview.length,4);assert.equal(overview[0].stack,overview[1].stack);assert.notEqual(overview[0].stack,overview[2].stack);assert.equal(overview[3].stack,undefined);assert.notEqual(overview[0].stack,o.series[0].stack);
 const q=new DataPipeline(yaml({experimental:{brush:true},apex_config:{chart:{stacked:true}},series:[{entity:id,type:'column',show:{in_brush:true}},{entity:id,type:'column',show:{in_brush:true}}]})),d:any=toECharts(await q.update(fake(),end));assert.equal(d.series[0].stack,'default');assert.equal(d.series[2].stack,undefined);
});


test('brush threshold paint uses independent projected overview axis, including brush-only series',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true,color_threshold:true},series:[{entity:id},{entity:id,type:'area',show:{in_chart:false,in_brush:true},invert:true,color_threshold:[{value:0,color:'#00ff00'},{value:10,color:'#ff0000'}]},{entity:id,type:'column',show:{in_chart:false,in_brush:true},color_threshold:[{value:0,color:'#0000ff'},{value:5,color:'#ff0000'}]}]}));
 const m=await p.update(fake(),end),o:any=toECharts(m,(axis,value)=>1000*axis-value*10);
 const area=o.series.find(s=>s.id==='brush-series-1'),bar=o.series.find(s=>s.id==='brush-series-2');
 assert.equal(area.areaStyle.color.global,true);assert.equal(area.areaStyle.color.y,1100);assert.equal(area.areaStyle.color.y2,1000);assert.equal(typeof area.lineStyle.color,'string');assert.equal(area.areaStyle.opacity,1);assert.equal(area.areaStyle.color.colorStops[0].color,'rgba(255,0,0,0.7)');
 assert.equal(bar.data[0].itemStyle.color,'#0000ff');assert.equal(bar.data[1].itemStyle.color,'#ff0000');
 assert.throws(()=>new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:{chart:{height:'auto'}}}})),/non-pixel brush/);
});
test('end anchored brush returns to configured selection span while historical window retains its width',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},brush:{selection_span:'20min'},series:[{entity:id,show:{in_brush:true}}]})),m=await p.update(fake(),end);
 const {EChartsRenderer}=await import('../src/adapters/echarts');let option:any;
 const e:any={setOption(o:any){option=o;},getOption(){return option;},resize(){},dispose(){}};
 const r=new EChartsRenderer(e);r.render(m);option.dataZoom[0].startValue=m.end!-600000;option.dataZoom[0].endValue=m.end!;
 const next={...m,start:m.start!+60000,end:m.end!+60000};r.render(next);assert.equal(option.dataZoom[0].startValue,next.end!-1200000);assert.equal(option.dataZoom[0].endValue,next.end);
 option.dataZoom[0].startValue=next.start!+300000;option.dataZoom[0].endValue=next.start!+900000;const newer={...next,start:next.start!+60000,end:next.end!+60000};r.render(newer);assert.equal(option.dataZoom[0].startValue,next.start!+300000);assert.equal(option.dataZoom[0].endValue,next.start!+900000);r.dispose();
});


test('configuration safety rejects lossy nonfinite values, invalid template shapes and amplification',()=>{
 for(const value of [NaN,Infinity,-Infinity])assert.throws(()=>normalize(yaml({card_mod:{style:value}})),/nonfinite/);
 const arr:any=[1,2];arr.extra='hidden';assert.throws(()=>normalize(yaml({card_mod:{arr}})),/array property/);
 for(const bad of [null,5,'string',[]])assert.throws(()=>normalize(yaml({config_templates:'bad'}),{bad}),/Invalid configuration template/);
 const templates:Record<string,unknown>={base:{series:[{entity:id}]}};
 for(let i=0;i<13;i++)templates['t'+i]={config_templates:Array(2).fill(i===0?'base':'t'+(i-1))};
 assert.throws(()=>normalize(yaml({config_templates:'t12'}),templates),/expansion limit/);
 const sparse=Array(200001);assert.throws(()=>normalize(yaml({card_mod:{sparse}})),/size limit/);
 assert.equal(normalize(yaml({card_mod:{optional:undefined}})).config.card_mod.optional,undefined);
 for(const disable_config_validation of [false,true]){
  const shared={experimental:{disable_config_validation},all_series_config:{data_generator:'x'.repeat(100000)},series:Array.from({length:100},()=>({entity:id}))};
  assert.throws(()=>normalize(yaml(shared)),/text size limit/);
  const thresholds=Array.from({length:1000},(_,value)=>({value,color:'#123456'}));
  assert.throws(()=>normalize(yaml({...shared,all_series_config:{color_threshold:thresholds}})),/size limit/);
 }
 assert.throws(()=>normalize(yaml({card_mod:{a:Array(120000),b:Array(120000)}})),/size limit/);
 assert.throws(()=>normalize(yaml({config_templates:['a','b']}),{a:{card_mod:{a:'x'.repeat(5*1024*1024)}},b:{card_mod:{b:'x'.repeat(5*1024*1024)}}}),/text size limit/);
});


test('HA number formats remain independent of chart language and precision across native labels',async()=>{
 const {formatValue,seriesValue}=await import('../src/core/format');
 const value=1234.56,formats=[['comma_decimal','en-US'],['decimal_comma','de'],['space_comma','fr'],['language','pl-PL'],['system',undefined]] as const;
 for(const [number_format,language] of formats){
  const locale={language:'pl-PL',number_format},expected=new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value);
  assert.equal(formatValue(value,locale,1),expected);assert.equal(seriesValue(value,locale,1,'W'),expected+' W');
  const p=new DataPipeline(yaml({locale:'ja-JP',header:{show:true,show_states:true},series:[{entity:id,unit:'W',float_precision:1,show:{datalabels:true},data_generator:'return [[start.getTime(),1234.56]];'}]})),m=await p.update({...fake(),locale},end),o:any=toECharts(m);
  assert.equal(m.locale,'ja-JP');assert.deepEqual(m.numberLocale,locale);assert.equal(o.series[0].label.formatter({value:[m.start,value]}),expected);assert.ok(o.legend.formatter('series-0').includes(expected));assert.ok(o.tooltip.formatter([{seriesId:'series-0',value:[m.start,value]}]).includes(expected));
 }
 assert.equal(formatValue(-1.25,{language:'pl-PL',number_format:'none'},1),'-1.2');assert.equal(formatValue(value,{number_format:'none'},0),'1235');assert.equal(formatValue(null,{number_format:'none'}),'N/A');
 assert.equal(formatValue(value,{language:'INVALID_LOCALE'},1),new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value));
});


test('history cache rejects corrupt or future windows, refetches uncovered prefixes and skips reversed request',async()=>{
 const ms=start.getTime(),until=end.getTime(),span=until-ms;
 const stored=(data:any,requested_from?:number)=>({span,card_version:'test',last_fetched:end,data,requested_from});
 for(const cached of [stored([[ms,1],[until+1,3]],ms),stored([[ms+60000,1],[ms+120000,3]],ms+60000),stored([[ms,1],[ms-1,2]],ms),stored([[ms,Infinity]],ms),stored(null,ms)]){
  const {entry,calls}=graph({},async()=>[[hist(0,'2'),hist(60,'8')]]);entry.cache=true;(entry as any)._getCache=async()=>cached;(entry as any)._setCache=async()=>undefined;
  await entry._updateHistory(start,end);assert.equal(calls.length,1);assert.ok(calls[0][1].includes(new Date(ms-1).toISOString()));assert.deepEqual(entry.history,[[ms,2],[ms+3600000,8]]);
 }
 const {entry,calls}=graph({});entry.cache=true;(entry as any)._getCache=async()=>stored([[ms,1],[until,4]],ms);
 await entry._updateHistory(start,end);assert.equal(calls.length,0);assert.equal(entry.lastState,4);
});
test('large incremental recorder tails do not overflow argument stack',async()=>{
 const ms=start.getTime(),span=end.getTime()-ms,count=150000;
 const rows=Array.from({length:count},(_,i)=>({state:'2',last_changed:new Date(ms+i+2).toISOString(),last_updated:new Date(ms+i+2).toISOString(),attributes:{}}));
 const {entry,calls}=graph({},async()=>[rows]);entry.cache=true;
 (entry as any)._getCache=async()=>({span,requested_from:ms,card_version:'test',last_fetched:start,data:[[ms,1],[ms+1,1]]});
 (entry as any)._setCache=async()=>undefined;
 assert.equal(await entry._updateHistory(start,end),true);assert.equal(calls.length,1);assert.equal(entry.history.length,count+2);assert.equal(entry.lastState,2);
});


test('trusted generator reuses compiled function, reads current HA arguments and recovers after failure',async()=>{
 const {entry}=graph({data_generator:'if(entity.state==="fail") throw "generator failure"; return [[start.getTime(),Number(entity.state)],[end.getTime(),Number(hass.states["sensor.synthetic"].state)]];'});
 await entry._updateHistory(start,end);const compiled=(entry as any)._compiledGenerator;assert.equal(typeof compiled,'function');assert.equal(entry.lastState,8);
 entry.hass={...fake(),states:{[id]:{...state,state:'fail'}}};await assert.rejects(entry._updateHistory(start,end),/generator failure/);
 entry.hass={...fake(),states:{[id]:{...state,state:'42'}}};await entry._updateHistory(start,end);assert.equal(entry.lastState,42);assert.equal((entry as any)._compiledGenerator,compiled);
});


test('duration formatting keeps zero and signed fractional durations consistent in header, legend and tooltip',async()=>{
 const {durationFormatter}=await import('../src/legacy/pipeline');const {moment}=await import('../src/legacy/const');
 for(const unit of ['millisecond','second','minute','hour','day','week','month','year'] as const)for(const value of [0,-1.25,1.25,3661]){
  const expected=(moment.duration(value,unit) as any).format('y[y] d[d] h[h] m[m] s[s] S[ms]',{trim:'both'});assert.equal(durationFormatter(unit)!(value),expected);
 }
 const p=new DataPipeline(yaml({header:{show:true,show_states:true},series:[{entity:id,name:'Runtime',show:{as_duration:'second'},data_generator:'return [[start.getTime(),0]];'}]})),m=await p.update(fake(),end),o:any=toECharts(m),zero=durationFormatter('second')!(0);
 assert.equal(m.header!.values[0].durationFormatter!(0),zero);assert.equal(o.legend.formatter('series-0'),'Runtime: '+zero);assert.ok(o.tooltip.formatter({seriesId:'series-0',value:[m.start,0]}).includes(zero));
});


test('extrema use original singleton endpoints, first ties and null omission; timestamps include seconds',async()=>{
 const p=new DataPipeline(yaml({locale:'pl-PL',hours_12:false,series:[{entity:id,extend_to:false,show:{extremas:'time'},data_generator:'return [[start.getTime()+12345,7]];'}]})),m=await p.update(fake(),end,'Europe/Warsaw'),o:any=toECharts(m);
 assert.deepEqual(m.series[0].extrema?.map(e=>[...e.point,e.original]),[[m.start,7,7],[m.end,7,7]]);
 const {extremaTimeLabel}=await import('../src/core/format');assert.equal(extremaTimeLabel(Date.parse('2026-03-29T01:30:12Z'),{locale:'pl-PL',timeZone:'Europe/Warsaw',hours12:false,start:Date.parse('2026-03-29T00:00:00Z'),end:Date.parse('2026-03-29T12:00:00Z')}),'03:30:12');
 assert.ok(o.series[0].markPoint.label.formatter({dataIndex:0}).includes(extremaTimeLabel(m.start!,m)));
 const q=new DataPipeline(yaml({series:[{entity:id,show:{extremas:true},data_generator:'return [[start.getTime()+1,3],[start.getTime()+2,3],[start.getTime()+3,7],[start.getTime()+4,7]];'}]})),v=await q.update(fake(),end);
 assert.deepEqual(v.series[0].extrema?.map(e=>e.point[0]),[v.start!+1,v.start!+3]);
 const z=new DataPipeline(yaml({series:[{entity:id,show:{extremas:true},data_generator:'return [[start.getTime()+1,null]];'}]}));assert.equal((await z.update(fake(),end)).series[0].extrema?.length,0);
});


test('native axis bounds use unshifted original history including the last grouped bucket',async()=>{
 const p=new DataPipeline(yaml({graph_span:'1h',series:[{entity:id,time_delta:'-30min',extend_to:false,data_generator:'return [[start.getTime(),2],[end.getTime()-1,90]];'}],yaxis:[{min:'|-1|',max:'|1|'}]})),m=await p.update(fake(),end);
 assert.equal(m.axes[0].min,1);assert.equal(m.axes[0].max,91);assert.equal(m.series[0].points[0][0],m.start!-1800000);
 const q=new DataPipeline(yaml({graph_span:'2h',series:[{entity:id,type:'column',group_by:{func:'max',duration:'1h',fill:'null'},data_generator:'return [[start.getTime()+1,3],[end.getTime()-1,50]];'}],yaxis:[{max:'|2|'}]})),v=await q.update(fake(),end);
 assert.equal(v.axes[0].max,52);
 assert.throws(()=>new DataPipeline(yaml({yaxis:[{min:'~'+'9'.repeat(400)}]})),/min\/max/);
});


test('legacy pie percentages retain requested precision and missing states do not fabricate value labels',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id,show:{datalabels:'percent'},float_precision:6,data_generator:'return [[start.getTime(),1]];'},{entity:id,data_generator:'return [[start.getTime(),2]];'},{entity:id,data_generator:'return [[start.getTime(),null]];'}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].label.formatter({name:'series-0',percent:33.33}),'33.333333');assert.equal(o.series[0].label.formatter({name:'series-2',percent:0}),'');assert.equal(m.series[2].scalar,0);assert.equal(m.series[2].scalarSource,null);
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.equal(hidden.series[0].label.formatter({name:'series-0',percent:33.33}),'100');
});


test('main gradient, pattern and shadow remain independent of native brush paint and bar totals',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},stacked:true,series:[{entity:id,type:'column',show:{in_brush:true}},{entity:id,type:'column',show:{in_brush:true}}],apex_config:{chart:{dropShadow:{enabled:true,blur:4}},fill:{type:['gradient','pattern'],gradient:{stops:[0,100]},pattern:{style:'verticalLines'}},plotOptions:{bar:{dataLabels:{total:{enabled:true}}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].itemStyle.color.type,'linear');assert.ok(o.series[1].itemStyle.decal);assert.equal(o.series[0].itemStyle.shadowBlur,4);
 assert.equal(o.series[1].markPoint.data[0].label.formatter(),'4');assert.equal(typeof o.series[2].itemStyle.color,'string');assert.equal(o.series[2].itemStyle.decal,undefined);assert.equal(o.series[2].itemStyle.shadowBlur,undefined);assert.equal(o.series[3].markPoint,undefined);
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.equal(hidden.series[0].markPoint.data[0].label.formatter(),'2');
});
test('unavailable circular source is N/A in legend and tooltip, not numeric zero',async()=>{
 const p=new DataPipeline(yaml({chart_type:'donut',series:[{entity:id,name:'Unavailable',data_generator:'return [[start.getTime(),null]];'},{entity:id,name:'Zero',data_generator:'return [[start.getTime(),0]];'}]})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.legend.formatter('series-0'),'Unavailable: N/A');assert.match(o.series[0].tooltip.formatter({name:'series-0'}),/N\/A/);
 assert.equal(o.legend.formatter('series-1'),'Zero: 0');
 const {csvExport}=await import('../src/core/export');assert.equal(csvExport(m),'\uFEFFcategory,value\r\nUnavailable,\r\nZero,0\r\n');assert.equal(csvExport(m,{'series-0':false}),'\uFEFFcategory,value\r\nZero,0\r\n');
 const noNull:any=toECharts({...m,presentation:{...m.presentation,legend:{nullSeries:false}}});assert.deepEqual(noNull.legend.data,['series-1']);
});


test('native total annotations use signed per-axis groups with sparse samples and hidden series',()=>{
 const t=Date.parse(at(0)),u=t+60000,v=t+120000;
 const mk=(id:string,axis:string,stack:string,points:any)=>({id,name:id,axis,stack,kind:'column' as const,points});
 const m:any={start:t,end:v,axes:[{id:'y'},{id:'z'}],series:[mk('a','y','g',[[t,3],[u,-4],[v,1]]),mk('b','y','g',[[t,5],[u,2],[v,null]]),mk('c','y','g',[[t,-7],[u,-3]]),mk('d','z','g',[[t,100],[u,200]]),mk('e','y','h',[[t,20]])],presentation:{bar:{total:{enabled:true}}}};
 const totals=(selected?:Record<string,boolean>)=>{const o:any=toECharts(m,undefined,undefined,undefined,selected);return o.series.map(s=>(s.markPoint?.data??[]).map(d=>d.coord));};
 assert.deepEqual(totals(),[[[v,1]],[[t,8],[u,2]],[[t,-7],[u,-7]],[[t,100],[u,200]],[[t,20]]]);
 assert.deepEqual(totals({b:false}),[[[t,3],[v,1]],[],[[t,-7],[u,-7]],[[t,100],[u,200]],[[t,20]]]);
});


test('brush chart stacking flags override overview independently without altering main stacks',async()=>{
 const series=[{entity:id,type:'column',show:{in_brush:true}},{entity:id,type:'line',show:{in_brush:true}},{entity:id,type:'area',show:{in_chart:false,in_brush:true}}];
 const config=(stacked:boolean,chart:any)=>yaml({stacked,experimental:{brush:true},series,brush:{apex_config:{chart}}});
 const disabled:any=toECharts(await new DataPipeline(config(true,{stacked:false})).update(fake(),end));
 assert.ok(disabled.series[0].stack);assert.equal(disabled.series[1].stack,undefined);assert.ok(disabled.series.slice(2).every(s=>s.stack===undefined));
 const enabled:any=toECharts(await new DataPipeline(config(false,{stacked:true,stackType:'normal',stackOnlyBar:false})).update(fake(),end));
 assert.ok(enabled.series.slice(0,2).every(s=>s.stack===undefined));const overview=enabled.series.slice(2);assert.ok(overview[0].stack);assert.ok(overview.every(s=>s.stack===overview[0].stack));
 const onlyBar:any=toECharts(await new DataPipeline(config(false,{stacked:true,stackOnlyBar:true})).update(fake(),end));assert.ok(onlyBar.series[2].stack);assert.ok(onlyBar.series.slice(3).every(s=>s.stack===undefined));
 const mixedOverview:any=toECharts(await new DataPipeline(config(true,{stackType:'100%',stackOnlyBar:false})).update(fake(),end));assert.notEqual(mixedOverview.series.find(s=>s.id==='brush-series-0').stack,mixedOverview.series.find(s=>s.id==='brush-series-1').stack);
 assert.throws(()=>new DataPipeline(config(false,{stackType:'100%'})),/requires stacking/);
});


test('complex overview paints are independent from main image, stroke and shadow styles',async()=>{
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';
 const p=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,type:'area',color:'#112233',show:{in_brush:true}},{entity:id,type:'area',show:{in_chart:false,in_brush:true}}],apex_config:{fill:{type:'image',image:{src:png,width:12,height:18}},stroke:{fill:{type:'gradient',colors:['#ff0000'],gradient:{inverseColors:false}}}},brush:{apex_config:{chart:{dropShadow:{enabled:true,blur:2}},fill:{type:['gradient','image'],colors:['#00aa00','#0000ff'],gradient:{inverseColors:false,gradientToColors:['#00ff00']},image:{src:png,width:8,height:9}},stroke:{colors:['#aabbcc','#ddeeff'],fill:{type:'solid',colors:['#ffffff','#ffffff'],opacity:0.4}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 const [main,a,z]=o.series;assert.equal(main.areaStyle.color.imageWidth,12);assert.equal(main.lineStyle.color.type,'linear');assert.equal(main.lineStyle.shadowBlur,undefined);assert.equal(a.areaStyle.color.type,'linear');assert.equal(a.areaStyle.color.colorStops[0].color,'rgba(0,170,0,1)');assert.equal(a.lineStyle.color,'#aabbcc');assert.equal(a.lineStyle.opacity,1);assert.equal(a.lineStyle.shadowBlur,2);assert.equal(z.areaStyle.color.imageWidth,8);
 const q=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,type:'column',show:{in_brush:true}}],brush:{apex_config:{fill:{type:'pattern',pattern:{style:'verticalLines'}}}}})),d:any=toECharts(await q.update(fake(),end));assert.equal(d.series[0].itemStyle.decal,undefined);assert.ok(d.series[1].itemStyle.decal);
 const cfg=(fill:any)=>yaml({experimental:{brush:true,color_threshold:true},series:[{entity:id,type:'area',show:{in_brush:true},color_threshold:[{value:0,color:'#00ff00'}]}],brush:{apex_config:{fill}}});
 const safe:any=toECharts(await new DataPipeline(cfg({type:'gradient'})).update(fake(),end));assert.equal(safe.series[1].areaStyle.color,'rgba(0,255,0,0.7)');const scalarOpacity:any=toECharts(await new DataPipeline(cfg({type:'gradient',opacity:0})).update(fake(),end));assert.equal(scalarOpacity.series[1].areaStyle.color,'rgba(0,255,0,0.7)');assert.throws(()=>new DataPipeline(cfg({type:['solid','solid']})),/series count/);
});

test('main and overview percentage stacks have independent denominators, axes and visibility',async()=>{
 const series=[{entity:id,type:'column',show:{in_brush:true,datalabels:true},data_generator:'return [[start.getTime(),2],[end.getTime(),0]];'},{entity:id,type:'column',show:{in_brush:true},data_generator:'return [[start.getTime(),6],[end.getTime(),0]];'},{entity:id,type:'column',show:{in_chart:false,in_brush:true},data_generator:'return [[start.getTime(),12],[end.getTime(),null]];'}];
 const config=(main:string,overview:string)=>yaml({stacked:true,experimental:{brush:true,hidden_by_default:true},series,apex_config:{chart:{stackType:main}},brush:{apex_config:{chart:{stackType:overview}}}});
 const m=await new DataPipeline(config('100%','100%')).update(fake(),end),o:any=toECharts(m),hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});
 assert.deepEqual(o.series.map(s=>s.data[0][1]),[25,75,10,30,60]);assert.equal(o.yAxis[0].max,100);assert.equal(o.yAxis[1].max,100);
 assert.equal(hidden.series[0].data[0][1],100);assert.deepEqual(hidden.series.slice(2).map(s=>s.data[0][1]),[10,30,60]);assert.equal(o.series[4].data.at(-1)[1],null);assert.equal(o.series[2].data.at(-1)[1],0);
 assert.equal(o.series[0].label.formatter({value:o.series[0].data[0]}),'25');
 const mainOnly:any=toECharts(await new DataPipeline(config('100%','normal')).update(fake(),end));assert.deepEqual(mainOnly.series.map(s=>s.data[0][1]),[25,75,2,6,12]);assert.equal(mainOnly.yAxis[1].max,undefined);
 const overviewOnly:any=toECharts(await new DataPipeline(config('normal','100%')).update(fake(),end));assert.deepEqual(overviewOnly.series.map(s=>s.data[0][1]),[2,6,10,30,60]);
 const negative=new DataPipeline(yaml({stacked:true,experimental:{brush:true},brush:{apex_config:{chart:{stackType:'100%'}}},series:[{entity:id,show:{in_brush:true},transform:'return -x;'}]})),neg=await negative.update(fake(),end),negOptions:any=toECharts(neg);assert.equal(negOptions.series.find(s=>s.id==='brush-series-0').data[0][1],neg.series[0].points[0][1]);
});
test('legacy datalabel modes follow chart-specific MIT formatter branches',async()=>{
 const make=async(chart_type:any,datalabels:any)=>{const m=await new DataPipeline(yaml({chart_type,series:[{entity:id,show:{datalabels},data_generator:'return [[start.getTime(),7]];'}]})).update(fake(),end);return {m,o:toECharts(m) as any};};
 const time=await make('line','percent');assert.equal(time.o.series[0].label.formatter({value:time.o.series[0].data[0]}),'7');
 for(const chart of ['pie','donut']){const c=await make(chart,'total');assert.equal(c.o.series[0].label.formatter({name:'series-0',percent:100}),'7');}
 const radial=await make('radialBar','total'),percent=await make('radialBar','percent'),ordinary=await make('radialBar',true);
 assert.deepEqual(radial.o.graphic,ordinary.o.graphic);assert.deepEqual(percent.o.graphic,ordinary.o.graphic);
});

test('native total labels use all visible series sample ordinals, not geometric stack groups',async()=>{
 const series=[{entity:id,type:'column',yaxis_id:'a',show:{datalabels:'total'},data_generator:'return [[start.getTime(),2],[start.getTime()+60000,3],[end.getTime(),null]];'},{entity:id,type:'line',yaxis_id:'b',extend_to:false,data_generator:'return [[start.getTime()+1000,10],[start.getTime()+120000,-4]];'}];
 const m=await new DataPipeline(yaml({series,yaxis:[{id:'a'},{id:'b'}]})).update(fake(),end),o:any=toECharts(m);
 const label=(o:any,i:number)=>o.series[0].label.formatter({value:o.series[0].data[i],dataIndex:i});
 assert.equal(label(o,0),'12');assert.equal(label(o,1),'-1');assert.equal(label(o,2),'0');
 const extended=await new DataPipeline(yaml({series:[series[0],{...series[1],extend_to:'end'}],yaxis:[{id:'a'},{id:'b'}]})).update(fake(),end),ext:any=toECharts(extended);assert.equal(extended.series[1].points.at(-1)?.[1],-4);assert.equal(label(ext,2),'-4');
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.equal(label(hidden,0),'2');assert.equal(label(hidden,1),'3');
 const percent=await new DataPipeline(yaml({stacked:true,apex_config:{chart:{stackType:'100%'}},series:[{entity:id,type:'column',show:{datalabels:'total'}},{entity:id,type:'column',transform:'return x*3;'}]})).update(fake(),end),q:any=toECharts(percent);
 assert.equal(q.series[0].data[0][1],25);assert.equal(label(q,0),'8');
 const duplicate:any={...m,series:[{...m.series[0],points:[[m.start,1],[m.start,2]]},{...m.series[1],points:[[m.start,10],[m.start,20]]}]},d:any=toECharts(duplicate);
 assert.equal(label(d,0),'11');assert.equal(label(d,1),'22');
});

test('inactive experimental brush does not evaluate layout or impose active chart restrictions',async()=>{
 for(const enabled of [false,true])for(const chart_type of ['line','pie','donut','radialBar']){
  const cfg=yaml({chart_type,experimental:{brush:enabled},brush:{apex_config:{unknown:'EVAL:throw new Error("never execute")',chart:{height:'invalid'}}},series:[{entity:id,show:{in_brush:!enabled}}]});
  const m=await new DataPipeline(cfg).update(fake(),end);assert.equal(m.brush,undefined);assert.ok((toECharts(m) as any).series.length);
 }
 assert.throws(()=>new DataPipeline(yaml({experimental:{brush:true},brush:{apex_config:{unknown:true}},series:[{entity:id,show:{in_brush:true}}]})),/brush.apex_config.unknown/);
 assert.throws(()=>new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true,in_chart:false}}]})),/visible main series/);
});

test('experimental threshold flag is inert without active main thresholds and isolates brush-only thresholds',async()=>{
 const configs=[{apex_config:{chart:{type:'heatmap'}},series:[{entity:id}]},{apex_config:{chart:{type:'bubble'}},series:[{entity:id,data_generator:'return [[start.getTime(),[2,5]]];'}]}];
 for(const cfg of configs){const a=await new DataPipeline(yaml(cfg)).update(fake(),end),z=await new DataPipeline(yaml({...cfg,experimental:{color_threshold:true}})).update(fake(),end);assert.deepEqual(z.series,a.series);assert.equal(z.presentation.engineType,a.presentation.engineType);}
 const brush=await new DataPipeline(yaml({experimental:{brush:true,color_threshold:true},series:[{entity:id,type:'area',show:{in_brush:true}},{entity:id,type:'area',show:{in_chart:false,in_brush:true},color_threshold:[{value:0,color:'#00ff00'},{value:10,color:'#ff0000'}]}],apex_config:{fill:{type:'gradient',gradient:{stops:[0,100]}}}})).update(fake(),end),o:any=toECharts(brush,(axis,value)=>1000*axis-value*10);assert.equal(o.series[0].areaStyle.color.type,'linear');assert.equal(o.series[2].areaStyle.color.global,true);
 const dormant=await new DataPipeline(yaml({stacked:true,apex_config:{chart:{stackType:'100%'}},series:[{entity:id,type:'column',color_threshold:[{value:0,color:'#ff0000'}]}]})).update(fake(),end);assert.equal(dormant.series[0].thresholds,undefined);assert.equal((toECharts(dormant) as any).series[0].data[0][1],100);
});

test('legacy mixed percentage bars use global ordinal denominator and leave line geometry raw',async()=>{
 const series=[{entity:id,type:'column',stack_group:'a',show:{in_brush:true,datalabels:'total'},data_generator:'return [[start.getTime(),2],[end.getTime(),4]];'},{entity:id,type:'column',stack_group:'b',show:{in_brush:true},data_generator:'return [[start.getTime()+1000,3],[end.getTime(),6]];'},{entity:id,type:'line',show:{in_brush:true},data_generator:'return [[start.getTime()+2000,5],[end.getTime(),10]];'}];
 const config=yaml({stacked:true,experimental:{brush:true},series,apex_config:{chart:{stackType:'100%',stackOnlyBar:true}},brush:{apex_config:{chart:{stackType:'100%',stackOnlyBar:true}}}});
 const m=await new DataPipeline(config).update(fake(),end),o:any=toECharts(m);
 const values=(o:any)=>o.series.map(s=>s.data[0][1]);assert.deepEqual(values(o),[20,30,5,20,30,5]);assert.notEqual(o.series[0].stack,o.series[1].stack);assert.equal(o.series[2].stack,undefined);
 assert.equal(o.series[0].label.formatter({dataIndex:0,value:o.series[0].data[0]}),'10');
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-2':false});assert.deepEqual(values(hidden),[40,60,5,20,30,5]);
 const allMixed:any=toECharts(await new DataPipeline(yaml({...config,apex_config:{chart:{stackType:'100%',stackOnlyBar:false}}})).update(fake(),end));assert.notEqual(allMixed.series[0].stack,allMixed.series[2].stack);assert.equal(allMixed.series[2].data[0][1],5);
});

test('all sixteen native experimental switch combinations preserve independent behavior',async()=>{
 const series=[{entity:id,type:'column',show:{in_brush:true,datalabels:'total'},color_threshold:[{value:0,color:'#00ff00'},{value:10,color:'#ff0000'}],data_generator:'return [[start.getTime(),2],[end.getTime(),12]];'},
 {entity:id,type:'column',show:{in_brush:true,hidden_by_default:true},data_generator:'return [[start.getTime(),3],[end.getTime(),4]];'},
 {entity:id,type:'column',show:{in_chart:false,in_brush:true},data_generator:'return [[start.getTime(),7],[end.getTime(),8]];'}];
 for(const brush of [false,true])for(const color_threshold of [false,true])for(const hidden_by_default of [false,true])for(const disable_config_validation of [false,true]){
  const experimental={brush,color_threshold,hidden_by_default,disable_config_validation};
  const cfg=yaml({experimental,series,...(disable_config_validation?{unknownRoot:'EVAL:throw new Error("never execute")'}:{})});
  const m=await new DataPipeline(cfg).update(fake(),end),o:any=toECharts(m);
  assert.equal(!!m.brush,brush);assert.equal(o.series.length,brush?5:2);
  assert.equal(o.legend.selected['series-1'],!hidden_by_default);
  assert.equal(!!m.series[0].thresholds,color_threshold);
  if(color_threshold){assert.equal(o.series[0].data[0].itemStyle.color,'#00ff00');assert.equal(o.series[0].data.at(-1).itemStyle.color,'#ff0000');}
  const label=o.series[0].label.formatter;assert.equal(label({dataIndex:0,value:o.series[0].data[0]}),hidden_by_default?'2':'5');
  const shown:any=toECharts(m,undefined,undefined,undefined,{'series-1':true});
  assert.equal(shown.series[0].label.formatter({dataIndex:0,value:shown.series[0].data[0]}),'5');
  if(brush)assert.deepEqual(shown.series.slice(2).map((s:any)=>s.data),o.series.slice(2).map((s:any)=>s.data));
  assert.throws(()=>new DataPipeline(yaml({experimental,series,apex_config:{unknownRendererOption:true}})));
 }
});

test('specialized heatmap radar and bubble labels honor native selection, ordinal totals and bubble Z',async()=>{
 for(const type of ['heatmap','radar','bubble']){
  const rows=(v:number)=>type==='bubble'?'return [[start.getTime(),'+v+',11],[start.getTime()+60000,'+(v+1)+',12],[end.getTime(),'+(v+2)+',13]];':'return [[start.getTime(),'+v+'],[start.getTime()+60000,'+(v+1)+'],[end.getTime(),'+(v+2)+']];';
  const cfg=(mode:any,dataLabels:any={})=>yaml({series:[{entity:id,extend_to:false,show:{datalabels:mode},data_generator:rows(2)},{entity:id,extend_to:false,data_generator:rows(5)}],apex_config:{chart:{type},dataLabels}});
  const model=await new DataPipeline(cfg('total')).update(fake(),end),o:any=toECharts(model);
  const label=(o:any,j:number)=>{const s=o.series[0],value=type==='radar'?s.data[0].value[j]:type==='heatmap'?s.data[j].value:s.data[j];return s.label.formatter({value,dataIndex:j,dimensionIndex:j});};
  assert.equal(o.series[0].label.show,true,type);assert.equal(o.series[1].label.show,false,type);assert.equal(label(o,0),'7',type);assert.equal(label(o,1),'9',type);
  const hidden:any=toECharts(model,undefined,undefined,undefined,{'series-1':false});assert.equal(label(hidden,0),'2',type);
  const raw:any=toECharts(await new DataPipeline(cfg('percent')).update(fake(),end));assert.equal(label(raw,0),type==='bubble'?'11':'2',type);
  const explicit:any=toECharts(await new DataPipeline(cfg(false,{enabled:true,enabledOnSeries:[0],formatter:'EVAL:function(v,o){return v+" @ "+o.dataPointIndex}'})).update(fake(),end));assert.equal(label(explicit,1),type==='bubble'?'12 @ 1':'3 @ 1',type);
  const none:any=toECharts(await new DataPipeline(cfg(false,{enabled:true})).update(fake(),end));assert.equal(none.series[0].label.show,false,type);
 }
});

test('custom grouped bars attach formatted labels to real rectangles and preserve goal geometry',async()=>{
 for(const horizontal of [false,true]){
  const t=start.getTime()+60000,series=[{entity:id,type:'column',show:{datalabels:'total'},extend_to:false,data_generator:'return [['+(t-30000)+',0],['+t+',4]];'},{entity:id,type:'column',extend_to:false,data_generator:'return [['+(t-30000)+',0],['+t+',3]];'}];
  const cfg=yaml({series,apex_config:{series:[{data:[{x:t,y:4,goals:[{value:7}]}]}],plotOptions:{bar:{horizontal,hideZeroBarsWhenGrouped:true,dataLabels:{position:'center',orientation:'vertical'}}},dataLabels:{style:{colors:['#123456'],fontSize:'14px'},offsetX:3,offsetY:-2,background:{enabled:true,foreColor:'#abcdef',borderRadius:3}}}});
  const m=await new DataPipeline(cfg).update(fake(),end),o:any=toECharts(m),api={coord:([a,b]:number[])=>horizontal?[a*10,100]:[100,200-b*10],size:()=>[80,80]},shape=o.series[0].renderItem({dataIndex:1},api);
  assert.equal(shape.children.length,2);const label=shape.children[0];assert.equal(label.textContent.style.text,'7');assert.equal(label.textContent.style.fill,'#abcdef');assert.equal(label.textContent.style.fontSize,14);assert.deepEqual(label.textConfig.offset,[3,-2]);assert.equal(label.textConfig.position,'inside');assert.equal(label.textConfig.rotation,Math.PI/2);assert.equal(o.series[0].renderItem({dataIndex:0},api),null);
  const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.equal(hidden.series[0].renderItem({dataIndex:1},api).children[0].textContent.style.text,'4');
 }
});
test('native label modes and explicit formatter selection work in slope and funnel layouts',async()=>{
 const rows='return [[start.getTime(),2],[end.getTime(),8]];',second='return [[start.getTime(),3],[end.getTime(),4]];';
 const slope=(mode:any,dataLabels:any={})=>yaml({series:[{entity:id,show:{datalabels:mode},data_generator:rows},{entity:id,data_generator:second}],apex_config:{plotOptions:{line:{isSlopeChart:true}},dataLabels}});
 const m=await new DataPipeline(slope('total')).update(fake(),end),o:any=toECharts(m);assert.equal(o.series[0].label.formatter({dataIndex:0}),'5');assert.equal(o.series[1].label.show,false);assert.equal(o.series[0].data[0].label.position,'left');assert.equal(o.series[0].data[1].label.position,'right');
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.equal(hidden.series[0].label.formatter({dataIndex:0}),'2');
 const explicit:any=toECharts(await new DataPipeline(slope(false,{enabled:true,enabledOnSeries:[0],formatter:'EVAL:function(v,o){return v+"@"+o.dataPointIndex}'})).update(fake(),end));assert.equal(explicit.series[0].label.formatter({dataIndex:1}),'8@1');
 for(const datalabels of ['total','percent',false]){
  const f=await new DataPipeline(yaml({series:[{entity:id,type:'column',show:{datalabels},data_generator:rows}],apex_config:{plotOptions:{bar:{horizontal:true,isFunnel:true}},dataLabels:{offsetX:2,offsetY:3}}})).update(fake(),end),q:any=toECharts(f),texts=q.series[0].renderItem({dataIndex:0}).children.filter(c=>c.type==='text').map(c=>c.style.text);assert.equal(texts.includes('2'),datalabels!==false);
 }
});

test('brush layout arrays append to native defaults while scalars override every member',async()=>{
 const series=[{entity:id,type:'area',opacity:0.3,stroke_width:2,stroke_dash:4,curve:'stepline',show:{in_brush:true}},{entity:id,type:'area',opacity:0.6,stroke_width:7,stroke_dash:9,curve:'straight',show:{in_chart:false,in_brush:true}},{entity:id,stroke_dash:11,show:{in_brush:false}}];
 const make=async(apex_config:any)=>await new DataPipeline(yaml({experimental:{brush:true},series,brush:{apex_config}})).update(fake(),end);
 const array=await make({stroke:{width:[12,13],curve:['smooth','smooth'],dashArray:[6,8]},fill:{opacity:[0.8,0.9]}});assert.deepEqual(array.brush!.series.map(s=>[s.width,s.curve,s.dash,s.opacity]),[[2,'stepline',4,0.3],[7,'straight',11,0.6]]);
 const scalar=await make({stroke:{width:12,curve:'smooth',dashArray:6},fill:{opacity:0.8}});assert.deepEqual(scalar.brush!.series.map(s=>[s.width,s.curve,s.dash,s.opacity]),[[12,'smooth',6,0.8],[12,'smooth',6,0.8]]);
 const noDash=await make({stroke:{show:false}});assert.deepEqual(noDash.brush!.series.map(s=>[s.width,s.dash]),[[0,4],[0,11]]);
});

test('structured chart labels preserve candle close, box median, range endpoints and detached array formatter',async()=>{
 const api={coord:([t,v]:number[])=>[100+(t%1000),200-v*10],size:()=>[80,80]},make=async(type:string,rows:string,mode:any,apex:any={})=>await new DataPipeline(yaml({series:[{entity:id,show:{datalabels:mode},data_generator:rows}],apex_config:{chart:{type},...apex}})).update(fake(),end);
 const candle='return [[start.getTime()+60000,[2,9,1,7]],[end.getTime(),[8,10,3,4]]];',m=await make('candlestick',candle,'percent'),o:any=toECharts(m);assert.equal(o.series[0].type,'candlestick');assert.equal(o.series[0].markPoint.data[0].label.formatter(),'7');assert.equal(o.series[0].markPoint.data[1].label.formatter(),'4');
 const ohlc:any=toECharts(await make('candlestick',candle,'total',{plotOptions:{candlestick:{type:'ohlc'}}}));assert.equal(ohlc.series[0].renderItem({dataIndex:0},api).children.at(-1).style.text,'7');
 const box:any=toECharts(await make('boxPlot','return [[start.getTime()+60000,[1,2,4,6,9]]];',true));assert.equal(box.series[0].renderItem({dataIndex:0},api).children.at(-1).style.text,'4');
 const ranges='return [[start.getTime()+60000,[2,7]],[start.getTime()+120000,null],[end.getTime(),[3,8]]];';
 const area:any=toECharts(await make('rangeArea',ranges,true));assert.deepEqual(area.series[0].renderItem({dataIndex:0},api).children.filter(c=>c.type==='text').map(c=>c.style.text),['2','7']);assert.equal(area.series[0].renderItem({dataIndex:1},api),null);assert.deepEqual(area.series[0].renderItem({dataIndex:2},api).children.filter(c=>c.type==='text').map(c=>c.style.text),['3','8']);
 const barModel=await make('rangeBar',ranges,'percent'),bar:any=toECharts(barModel);assert.equal(bar.series[0].renderItem({dataIndex:0},api).textContent.style.text,'2 – 7');
 const explicit:any=toECharts(await make('rangeBar',ranges,true,{plotOptions:{bar:{dataLabels:{position:'top',orientation:'vertical'}}},dataLabels:{formatter:'EVAL:function(v,o){const label=v.join(":")+" @ "+o.dataPointIndex;v[0]=99;return label;}'}}));const first=()=>explicit.series[0].renderItem({dataIndex:0},api);assert.equal(first().textContent.style.text,'2:7 @ 0');assert.equal(first().textContent.style.text,'2:7 @ 0');assert.equal(first().textConfig.position,'insideTop');assert.equal(first().textConfig.rotation,Math.PI/2);
 const total:any=toECharts(await make('rangeBar',ranges,'total'));assert.equal(total.series[0].renderItem({dataIndex:0},api).textContent.style.text,'7');
});

test('native label modes cover grouped and scalar treemaps and full precision polar sectors',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),3]];',other='return [[start.getTime()+60000,5],[end.getTime(),6]];';
 const tree=(mode:any,dataLabels:any={})=>yaml({series:[{entity:id,show:{datalabels:mode},data_generator:rows},{entity:id,data_generator:other}],apex_config:{chart:{type:'treemap'},dataLabels}});
 const m=await new DataPipeline(tree('total')).update(fake(),end),o:any=toECharts(m),first=o.series[0].data[0].children[0];assert.equal(o.series[0].label.formatter({data:first}),'7');assert.equal(o.series[0].data[1].children[0].label.show,false);
 const ordinary:any=toECharts(await new DataPipeline(tree('percent')).update(fake(),end));assert.equal(ordinary.series[0].label.formatter({data:ordinary.series[0].data[0].children[0]}),'2');
 const scalar=async(type:string,mode:any)=>await new DataPipeline(yaml({chart_type:'pie',series:[{entity:id,show:{datalabels:mode},float_precision:6,data_generator:'return [[end.getTime(),2]];'},{entity:id,data_generator:'return [[end.getTime(),5]];'}],apex_config:{chart:{type}}})).update(fake(),end);
 for(const type of ['treemap','polarArea']){
  const q:any=toECharts(await scalar(type,'percent')),label=q.series[0].label.formatter,typeArg=type==='treemap'?{data:q.series[0].data[0]}:{name:'series-0',percent:29};assert.equal(label(typeArg),new Intl.NumberFormat(undefined,{maximumFractionDigits:6}).format(200/7));
  const z:any=toECharts(await scalar(type,'total'));assert.equal(z.series[0].label.formatter(type==='treemap'?{data:z.series[0].data[0]}:{name:'series-0',percent:29}),'2');
 }
 const pm=await scalar('polarArea','percent'),hidden:any=toECharts(pm,undefined,undefined,undefined,{'series-1':false});assert.equal(hidden.series[0].label.formatter({name:'series-0',percent:29}),'100');
});

test('native percentage column point labels use plotted percent while bar totals use raw sums at plotted endpoints',async()=>{
 const series=[{entity:id,type:'column',show:{datalabels:true},data_generator:'return [[start.getTime()+60000,2],[end.getTime(),4]];'},{entity:id,type:'column',show:{datalabels:'total'},data_generator:'return [[start.getTime()+60000,6],[end.getTime(),12]];'}];
 for(const horizontal of [false,true])for(const stackType of ['normal','100%']){
  const cfg=yaml({stacked:true,series,apex_config:{chart:{stackType},plotOptions:{bar:{horizontal,dataLabels:{total:{enabled:true,formatter:'EVAL:function(v){return v+" raw"}'}}}}}}),m=await new DataPipeline(cfg).update(fake(),end),o:any=toECharts(m),t=m.series[0].points[0][0],point=o.series[1].markPoint.data[0],endValue=stackType==='100%'?100:8;
  assert.deepEqual(point.coord,horizontal?[endValue,t]:[t,endValue]);assert.equal(point.label.position,horizontal?'right':'top');assert.equal(point.label.formatter(),'8 raw');assert.equal(o.series[0].label.formatter({value:o.series[0].data[0]}),stackType==='100%'?'25':'2');assert.equal(o.series[1].label.formatter({value:o.series[1].data[0]}),'8');
  const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false}),remaining=hidden.series[0].markPoint.data[0];assert.deepEqual(remaining.coord,horizontal?[stackType==='100%'?100:2,t]:[t,stackType==='100%'?100:2]);assert.equal(remaining.label.formatter(),'2 raw');
 }
 const mixed=await new DataPipeline(yaml({stacked:true,series:[...series,{entity:id,type:'line',data_generator:'return [[start.getTime()+60000,8],[end.getTime(),16]];'}],apex_config:{chart:{stackType:'100%',stackOnlyBar:true},plotOptions:{bar:{dataLabels:{total:{enabled:true}}}},dataLabels:{formatter:'EVAL:function(v){return "plot="+v}'}}})).update(fake(),end),q:any=toECharts(mixed);
 assert.equal(q.series[0].label.formatter({value:q.series[0].data[0]}),'plot=12.5');assert.equal(q.series[1].markPoint.data[0].coord[1],50);assert.equal(q.series[1].markPoint.data[0].label.formatter(),'plot=8');
});

test('responsive specialized plot styling and numeric bounds retain raw source shape and restore desktop',async()=>{
 const {responsiveModel}=await import('../src/adapters/echarts');
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false}],apex_config:{chart:{type:'radar'},plotOptions:{radar:{size:100,offsetX:4}},yaxis:{min:0,max:10},responsive:[{breakpoint:800,options:{plotOptions:{radar:{size:70}},yaxis:{max:20}}},{breakpoint:400,options:{plotOptions:{radar:{offsetX:12}},yaxis:{min:1,max:20}}}]}})),m=await p.update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8')]]),end);
 const mobile=responsiveModel(m,350),wide=responsiveModel(m,1200),o:any=toECharts(mobile,undefined,{width:800,height:400});assert.equal(mobile.series[0].points,m.series[0].points);assert.equal(mobile.axes[0].min,1);assert.equal(mobile.axes[0].max,20);assert.equal(o.radar.radius,70);assert.equal(o.radar.center[0],412);assert.equal(wide.presentation!.radar!.size,100);assert.equal(wide.axes[0].max,10);
 for(const [type,plotOptions,patch,rows] of [
 ['bubble',{bubble:{minBubbleRadius:3,maxBubbleRadius:15}},{bubble:{maxBubbleRadius:30}},'return [[start.getTime()+60000,2,11],[end.getTime(),4,20]];'],
 ['candlestick',{candlestick:{type:'candlestick'}},{candlestick:{type:'ohlc'}},'return [[start.getTime()+60000,[2,9,1,7]],[end.getTime(),[4,10,3,8]]];'],
 ['rangeBar',{bar:{horizontal:true,barHeight:'50%'}},{bar:{barHeight:'30%'}},'return [[start.getTime()+60000,[2,7]],[end.getTime(),[4,8]]];']
 ] as const){
 const q=new DataPipeline(yaml({series:[{entity:id,data_generator:rows}],apex_config:{chart:{type},plotOptions,responsive:[{breakpoint:600,options:{plotOptions:patch}}]}})),model=await q.update(fake(),end),small=responsiveModel(model,400),a:any=toECharts(model),b:any=toECharts(small);assert.equal(small.series[0].structuredPoints,model.series[0].structuredPoints);
 if(type==='bubble'){assert.equal(a.series[0].symbolSize([0,4,20]),30);assert.equal(b.series[0].symbolSize([0,4,20]),60);}else if(type==='candlestick'){assert.equal(a.series[0].type,'candlestick');assert.equal(b.series[0].type,'custom');}else assert.equal(small.presentation!.bar!.height,'30%');
 }
 assert.throws(()=>new DataPipeline(yaml({apex_config:{responsive:[{breakpoint:600,options:{plotOptions:{radar:{size:50}}}}]}})),/responsive.options.*plotOptions.radar/);
});
test('horizontal columns preserve gradient and pattern geometry on swapped axes',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,type:'column'},{entity:id,type:'column'}],apex_config:{plotOptions:{bar:{horizontal:true}},fill:{type:['gradient','pattern'],gradient:{type:'horizontal'},pattern:{style:'verticalLines'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].encode.x,1);assert.equal(o.series[0].itemStyle.color.type,'linear');assert.equal(o.series[0].itemStyle.color.x2,1);assert.equal(o.series[0].itemStyle.color.y2,0);assert.ok(o.series[1].itemStyle.decal);assert.equal(o.series[1].itemStyle.decal.rotation,Math.PI/2);
});

test('responsive explicit bound overrides clear inherited callbacks and restore them on desktop',async()=>{
 const {responsiveModel}=await import('../src/adapters/echarts'),p=new DataPipeline(yaml({apex_config:{yaxis:{min:'EVAL:function(v){return v-1;}',max:50},responsive:[{breakpoint:600,options:{yaxis:{min:0,max:'EVAL:function(v){return v+2;}'}}}]}})),m=await p.update(fake(),end),small=responsiveModel(m,400),o:any=toECharts(small);
 assert.equal(small.axes[0].minFormatter,undefined);assert.equal(o.yAxis[0].min,0);assert.equal(small.axes[0].max,undefined);assert.equal(o.yAxis[0].max({max:8}),10);assert.equal(responsiveModel(m,800).axes[0].minFormatter(5),4);
});
test('independent brush grid padding stays inside the overview allocation',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:{chart:{height:120},grid:{padding:{left:11,right:7,top:9,bottom:5}}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.grid[1].height,106);assert.equal(o.grid[1].left,o.grid[0].left+11);assert.equal(o.grid[1].right,o.grid[0].right+7);assert.equal(o.grid[1].bottom,71);assert.equal(m.brush!.height,120);assert.equal(o.dataZoom[1].xAxisIndex,0);
});
test('range lanes expand after legend selection without rescanning row membership',async()=>{
 const rows='return [[start.getTime()+60000,[2,7]],[end.getTime(),[4,8]]];',p=new DataPipeline(yaml({series:[{entity:id,name:'One',data_generator:rows},{entity:id,name:'Two',data_generator:rows}],apex_config:{chart:{type:'rangeBar'},plotOptions:{bar:{horizontal:true,barHeight:'50%',rangeBarGroupRows:true,rangeBarOverlap:false}}}})),m=await p.update(fake(),end),a:any=toECharts(m),b:any=toECharts(m,undefined,undefined,undefined,{'series-1':false}),api={coord:([v,t])=>[v*10,100],size:()=>[80,80]};
 assert.deepEqual(a.yAxis.data,b.yAxis.data);assert.equal(a.series[0].renderItem({dataIndex:0},api).shape.height,20);assert.equal(b.series[0].renderItem({dataIndex:0},api).shape.height,40);assert.equal(b.series[0].renderItem({dataIndex:0},api).shape.y,80);
});

test('polar-area supports compatible native state filters and independently patterned sectors',async()=>{
 const make=async(apex_config:any)=>toECharts(await new DataPipeline(yaml({chart_type:'pie',series:[{entity:id},{entity:id}],apex_config:{chart:{type:'polarArea'},...apex_config}})).update(fake(),end)) as any;
 const pattern=await make({fill:{type:['pattern','solid'],pattern:{style:'verticalLines'}}});assert.equal(pattern.series[0].roseType,'area');assert.ok(pattern.series[0].data[0].itemStyle.decal);assert.equal(pattern.series[0].data[1].itemStyle.decal,undefined);
 const state=await make({states:{hover:{filter:{type:'lighten'}},active:{filter:{type:'darken'}}}});assert.equal(state.series[0].selectedMode,'single');assert.ok(state.series[0].data[0].emphasis.itemStyle.color);
});

test('custom grouped bars use native gradients decals range colors and end radii',async()=>{
 const api={coord:([t,v])=>[100,200-v*10],size:()=>[80,80]},rows='return [[start.getTime()+60000,4],[end.getTime(),8]];',series=[{entity:id,type:'column',color:'#123abc',data_generator:rows},{entity:id,type:'column',color:'#ab123c',data_generator:rows}],make=async(apex_config:any)=>toECharts(await new DataPipeline(yaml({series,apex_config:{plotOptions:{bar:{hideZeroBarsWhenGrouped:true,borderRadius:3,borderRadiusApplication:'end'}},...apex_config}})).update(fake(),end)) as any;
 const a=await make({chart:{dropShadow:{enabled:true,blur:4}},fill:{type:['gradient','pattern'],pattern:{style:'verticalLines'}}}),g=a.series[0].renderItem({dataIndex:0},api).children[0],p=a.series[1].renderItem({dataIndex:0},api).children[0];assert.equal(g.style.fill.type,'linear');assert.equal(g.style.shadowBlur,4);assert.deepEqual(g.shape.r,[3,3,0,0]);assert.equal(p.style.decal.rotation,Math.PI/2);
 const range=await make({plotOptions:{bar:{hideZeroBarsWhenGrouped:true,colors:{ranges:[{from:0,to:5,color:'#fedcba'}]}}}});assert.equal(range.series[0].renderItem({dataIndex:0},api).children[0].style.fill,'#fedcba');
});
test('forecast styling and native overview use independent history without duplicate geometry',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,type:'area',show:{in_brush:true},extend_to:false,data_generator:'return [[start.getTime()+60000,2],[start.getTime()+120000,4],[end.getTime(),6]];'}],apex_config:{forecastDataPoints:{count:1,dashArray:4}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].data[2][1],null);assert.equal(o.series[1].id,'forecast-series-0');assert.equal(o.series[1].data[2][1],6);assert.equal(o.series[2].id,'brush-series-0');assert.deepEqual(o.series[2].data.map(v=>v[1]),[2,4,6]);assert.equal(o.series[2].xAxisIndex,1);assert.equal(o.series[0].data.length,m.series[0].points.length);
});

test('brush independent axes and marker styles do not mutate main domains or slider targets',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],apex_config:{yaxis:{min:0,max:20}},brush:{apex_config:{chart:{height:120,foreColor:'#123abc'},xaxis:{labels:{show:true,format:'HH:mm'},tickAmount:4},yaxis:{show:true,min:1,max:10,reversed:true,tickAmount:3,labels:{show:true,formatter:'EVAL:function(v){return v+" units";}'}},markers:{size:4,colors:['#ab123c'],shape:'diamond'}}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(o.yAxis[0].min,0);assert.equal(o.yAxis[0].max,20);assert.equal(o.yAxis[1].min,1);assert.equal(o.yAxis[1].max,10);assert.equal(o.yAxis[1].inverse,true);assert.equal(o.yAxis[1].axisLabel.formatter(4,0),'4 units');assert.equal(o.xAxis[1].axisLabel.show,true);assert.equal(o.xAxis[1].splitNumber,4);assert.equal(o.xAxis[1].min,m.start);assert.equal(o.grid[1].height,96);assert.equal(o.series[1].symbolSize,8);assert.equal(o.series[1].symbol,'diamond');assert.equal(o.series[1].itemStyle.color,'#ab123c');assert.equal(o.dataZoom[1].xAxisIndex,0);
 const fixed=await new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:{xaxis:{min:0,max:100}}}})).update(fake(),end),fixedOpts:any=toECharts(fixed);assert.equal(fixedOpts.xAxis[1].min,fixed.start);assert.equal(fixedOpts.xAxis[1].max,fixed.end);
});

test('native structured axes resolve full endpoint extents and validate all logarithmic dimensions',async()=>{
 const rows='return [[start.getTime()+60000,[2,90,1,71]],[end.getTime(),[8,100,3,42]]];',p=new DataPipeline(yaml({series:[{entity:id,data_generator:rows}],yaxis:[{min:'|0|',max:'|5|'}],apex_config:{chart:{type:'candlestick'}}})),m=await p.update(fake(),end),o:any=toECharts(m);
 assert.equal(m.axes[0].min,1);assert.equal(m.axes[0].max,105);assert.equal(o.yAxis[0].max,105);
 const bubble=await new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,2,1000],[end.getTime(),5,2000]];'}],yaxis:[{}],apex_config:{chart:{type:'bubble'}}})).update(fake(),end);assert.equal(bubble.axes[0].min,2);assert.equal(bubble.axes[0].max,5);
 const range=await new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,[2,7]],[end.getTime(),[4,8]]];'}],yaxis:[{apex_config:{logarithmic:true}}],apex_config:{chart:{type:'rangeBar'},plotOptions:{bar:{horizontal:true}}}})).update(fake(),end),v:any=toECharts(range);assert.equal(v.xAxis.type,'log');assert.equal(v.xAxis.min,2);assert.equal(v.xAxis.max,8);
 const bad=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,[0,7]]];'}],apex_config:{chart:{type:'rangeArea'},yaxis:{logarithmic:true}}}));await assert.rejects(bad.update(fake(),end),/Logarithmic axis requires positive/);
});
test('structured X zoom and linear tuple autoscaling retain native dimensions and reject Y/XY gestures',async()=>{
 const config=(zoom:any)=>yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,[2,7]],[end.getTime(),[4,8]]];'}],apex_config:{chart:{type:'rangeArea',zoom}}});
 const m=await new DataPipeline(config({enabled:true,type:'x'})).update(fake(),end),o:any=toECharts(m);assert.equal(o.dataZoom[0].xAxisIndex,0);assert.equal(o.dataZoom[0].filterMode,'none');assert.deepEqual(o.series[0].data[0].slice(1),[2,7]);const auto:any=toECharts(await new DataPipeline(config({enabled:true,type:'x',autoScaleYaxis:true})).update(fake(),end));assert.equal(auto.dataZoom[0].filterMode,'none');assert.deepEqual(auto.series[0].data,o.series[0].data);assert.throws(()=>new DataPipeline(config({enabled:true,type:'xy'})),/Structured chart/);
});

test('range overflow uses measured label bounds, and reversed bar ends follow pixel direction',async()=>{
 const rows='return [[start.getTime()+60000,[2,7]],[end.getTime(),[4,8]]];',p=new DataPipeline(yaml({series:[{entity:id,data_generator:rows,show:{datalabels:true}}],apex_config:{chart:{type:'rangeBar'},plotOptions:{bar:{horizontal:true,borderRadius:3,borderRadiusApplication:'end',dataLabels:{hideOverflowingLabels:true}}},dataLabels:{formatter:'EVAL:function(v){return "LONG INTERVAL LABEL";}'}}})),m=await p.update(fake(),end),o:any=toECharts(m),small=o.series[0].renderItem({dataIndex:0},{coord:([v,t])=>[v,100],size:()=>[80,80]}),large=o.series[0].renderItem({dataIndex:0},{coord:([v,t])=>[v*100,100],size:()=>[80,80]});
 assert.equal(small.textContent,undefined);assert.equal(large.textContent.style.text,'LONG INTERVAL LABEL');assert.deepEqual(large.shape.r,[0,3,3,0]);
 const flipped=o.series[0].renderItem({dataIndex:0},{coord:([v,t])=>[800-v*100,100],size:()=>[80,80]});assert.deepEqual(flipped.shape.r,[3,0,0,3]);
 const native:any=toECharts(await new DataPipeline(yaml({series:[{entity:id,type:'column'}],apex_config:{yaxis:{reversed:true},plotOptions:{bar:{borderRadius:3,borderRadiusApplication:'end'}}}})).update(fake(),end));assert.deepEqual(native.series[0].data[0].itemStyle.borderRadius,[0,0,3,3]);
});
test('multiple candle series retain independent wick body and label lanes',async()=>{
 const rows='return [[start.getTime()+60000,[2,9,1,7]],[end.getTime(),[4,10,3,8]]];',p=new DataPipeline(yaml({series:[{entity:id,data_generator:rows,show:{datalabels:true}},{entity:id,data_generator:rows}],apex_config:{chart:{type:'candlestick'}}})),m=await p.update(fake(),end),o:any=toECharts(m),api={coord:([t,v])=>[100,200-v*10]},a=o.series[0].renderItem({dataIndex:0},api),b=o.series[1].renderItem({dataIndex:0},api);
 assert.equal(o.series[0].type,'custom');assert.equal(a.children[1].type,'rect');assert.equal(a.children[1].shape.height,50);assert.equal(a.children[0].shape.y1,110);assert.equal(a.children.at(-1).style.text,'7');assert.ok(a.children[1].shape.x<b.children[1].shape.x);
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.equal(hidden.series[0].renderItem({dataIndex:0},api).children[0].shape.x1,100);
});

test('radar explicit intervals align outside-in rings and styled single-spoke labels without changing raw values',async()=>{
 const make=async(yaxis:any)=>{const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false}],apex_config:{chart:{type:'radar'},plotOptions:{radar:{size:100,polygons:{strokeColors:['#123456','#abcdef'],strokeWidth:[1,3]}}},yaxis}}));return await p.update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8')]]),end);};
 const axis={min:-2,max:10,stepSize:3,labels:{show:true,offsetX:4,offsetY:7,style:{colors:['#123456','#abcdef']},formatter:'EVAL:function(v,i){return "R"+v+":"+i;}'}};const m=await make(axis),o:any=toECharts(m,undefined,{width:800,height:400}),get=(id:string)=>o.graphic.find(g=>g.id===id);
 assert.equal(o.radar.splitNumber,4);assert.deepEqual(o.series[0].data[0].value,[2,4,8]);assert.equal(get('radar-ring-1').shape.points[0][1],84);assert.equal(get('radar-ring-4').shape.points[0][1],159);assert.equal(get('radar-ring-2').style.lineWidth,3);
 assert.equal(get('radar-axis-label-0').style.text,'R10:0');assert.equal(get('radar-axis-label-4').style.text,'R-2:4');assert.equal(get('radar-axis-label-1').style.fill,'#abcdef');assert.equal(get('radar-axis-label-0').style.x,404);assert.equal(get('radar-axis-label-0').style.y,91);
 const rev:any=toECharts(await make({...axis,reversed:true}),undefined,{width:800,height:400});assert.deepEqual(rev.series[0].data,o.series[0].data);assert.deepEqual(rev.radar.indicator,o.radar.indicator);
 const hidden:any=toECharts(await make({...axis,show:false}));assert.ok(!hidden.graphic.some(g=>g.id.startsWith('radar-axis-label-')));
 const labelsHidden:any=toECharts(await make({...axis,labels:{show:false}}));assert.ok(!labelsHidden.graphic.some(g=>g.id.startsWith('radar-axis-label-')));
 assert.throws(()=>toECharts({...m,axes:[{...m.axes[0],interval:5}]}),/radar stepSize/);assert.throws(()=>toECharts({...m,axes:[{...m.axes[0],ticks:3}]}),/radar stepSize/);
});

test('border-only offsets coexist with linked X zoom and log axes without changing plotted data',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,extend_to:false,data_generator:'return [[start.getTime()+60000,2],[end.getTime(),8]];'}],apex_config:{chart:{group:'border-group',zoom:{enabled:true,type:'x'}},xaxis:{axisBorder:{show:true,width:'50%',offsetX:5}},yaxis:{logarithmic:true,min:1,max:10,axisBorder:{show:true,offsetY:3}}}})),m=await p.update(fake(),end),o:any=toECharts(m),d=o.series.find(s=>s.id==='opencharts-axis-offsets'),children=d.renderItem({coordSys:{x:100,y:30,width:400,height:200}},{coord:()=>{throw Error('border must not request a data coordinate');}}).children;
 assert.equal(o.yAxis[0].type,'log');assert.deepEqual(o.series[0].data,m.series[0].points);assert.equal(o.dataZoom[0].xAxisIndex,0);assert.deepEqual(children.map(c=>c.shape),[{x1:105,y1:230,x2:305,y2:230},{x1:100,y1:33,x2:100,y2:233}]);
});

test('dumbbell uses independent endpoint diameters, thin range body and directional interval labels',async()=>{
 const make=async(horizontal:boolean,position:string,markers?:any,width?:string)=>{const p=new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,[2,7]],[end.getTime(),[-8,-3]]];',show:{datalabels:true}}],apex_config:{chart:{type:'rangeBar'},...(markers?{markers}:{}),plotOptions:{bar:{horizontal,isDumbbell:true,...(width?horizontal?{barHeight:width}:{columnWidth:width}:{}),dumbbellColors:[['#123abc','#abcdef']],dataLabels:{position,orientation:'vertical'}}},dataLabels:{offsetX:3,offsetY:4}}}));return await p.update(fake(),end);};
 const m=await make(true,'top',{size:12},'50%'),o:any=toECharts(m),api={coord:([v,t])=>[v*10,100],size:()=>[0,40]},a=o.series[0].renderItem({dataIndex:0},api),b=o.series[0].renderItem({dataIndex:1},api);
 assert.equal(a.children[0].type,'rect');assert.equal(a.children[0].shape.height,20);assert.equal(a.children[0].style.lineWidth,0);assert.equal(a.children[1].shape.r,6);assert.equal(a.children[2].style.fill,'#abcdef');assert.equal(a.children[0].textContent.style.text,'2 – 7');assert.equal(a.children[0].textConfig.position,'insideRight');assert.equal(b.children[0].textConfig.position,'insideLeft');assert.equal(a.children[0].textConfig.rotation,Math.PI/2);assert.deepEqual(a.children[0].textConfig.offset,[3,4]);
 const reversed=o.series[0].renderItem({dataIndex:0},{...api,coord:([v,t])=>[200-v*10,100]});assert.equal(reversed.children[0].textConfig.position,'insideLeft');
 const thin:any=toECharts(await make(true,'center'));const d=thin.series[0].renderItem({dataIndex:0},api);assert.equal(d.children[0].shape.height,1);assert.equal(d.children[1].shape.r,1);
 const vertical:any=toECharts(await make(false,'bottom',{size:8},'40%'));const v=vertical.series[0].renderItem({dataIndex:0},{coord:([t,n])=>[100,200-n*10]});assert.equal(v.children[0].textConfig.position,'insideBottom');assert.equal(v.children[1].shape.r,4);
 await assert.rejects(make(true,'center',{size:4,shape:'diamond'}),/Structured chart/);
});

test('positive log axis supports X autoscale and X selection, but not log Y zoom or unsafe callbacks',async()=>{
 const rows='return [[start.getTime()+60000,1],[start.getTime()+120000,10],[end.getTime(),1000]];',make=(zoom:any,yaxis:any={logarithmic:true},selection:any={enabled:true,type:'x'})=>new DataPipeline(yaml({series:[{entity:id,data_generator:rows}],apex_config:{chart:{zoom,selection},yaxis}}));
 const m=await make({enabled:true,type:'x',autoScaleYaxis:true}).update(fake(),end),o:any=toECharts(m);assert.equal(o.yAxis[0].type,'log');assert.equal(o.yAxis[0].min,'dataMin');assert.equal(o.yAxis[0].max,'dataMax');assert.equal(o.dataZoom[0].filterMode,'filter');assert.equal(o.brush.xAxisIndex,0);assert.deepEqual(m.series[0].points.map(q=>q[1]),[1,10,1000]);
 assert.throws(()=>make({enabled:true,type:'y'}),/incompatible log/);assert.throws(()=>make({enabled:true,type:'xy'}),/incompatible log/);assert.throws(()=>make({enabled:true,type:'x',autoScaleYaxis:true},{logarithmic:true,min:'EVAL:function(v){return v;}'}),/incompatible log/);
 const native=await new DataPipeline(yaml({series:[{entity:id,data_generator:rows}],yaxis:[{min:1,max:'auto',apex_config:{logarithmic:true}}],apex_config:{chart:{zoom:{enabled:true,autoScaleYaxis:true}}}})).update(fake(),end),v:any=toECharts(native);assert.equal(v.yAxis[0].min,1);assert.equal(v.yAxis[0].max,'dataMax');
});

test('responsive raw Y axes replace the array and rebind named/positional series without refetching',async()=>{
 const p=new DataPipeline(yaml({series:[{entity:id,name:'First'},{entity:id,name:'Second'}],apex_config:{yaxis:[{min:0,max:20,title:{text:'Old first'}},{min:0,max:40,title:{text:'Old second'}}],responsive:[{breakpoint:800,options:{yaxis:{title:{text:'Shared'}}}},{breakpoint:400,options:{yaxis:[{seriesName:'First',min:1,max:10},{seriesName:'Second',opposite:true,min:2,max:30}]}}]}})),m=await p.update(fake(),end),{responsiveModel}=await import('../src/adapters/echarts'),mid=responsiveModel(m,600),small=responsiveModel(m,399),wide=responsiveModel(m,800);
 assert.equal(mid.axes.length,1);assert.equal(mid.axes[0].title,'Shared');assert.equal(mid.axes[0].min,undefined);assert.equal(mid.axes[0].max,undefined);assert.deepEqual(mid.series.map(s=>s.axis),['legacy-0','legacy-0']);assert.equal(mid.series[0].points,m.series[0].points);
 assert.equal(small.axes.length,2);assert.equal(small.axes[0].title,undefined);assert.equal(small.axes[1].opposite,true);assert.deepEqual(small.series.map(s=>s.axis),['legacy-0','legacy-1']);assert.equal((toECharts(small) as any).series[1].yAxisIndex,1);assert.equal(wide,m);assert.equal(m.axes[1].max,40);
 const q=await new DataPipeline(yaml({series:[{entity:id,name:'First'},{entity:id,name:'Second'}],apex_config:{responsive:[{breakpoint:500,options:{yaxis:[{title:{text:'One'}},{title:{text:'Two'}}]}}]}})).update(fake(),end);assert.equal(responsiveModel(q,499).axes.length,2);assert.equal(responsiveModel(q,500),q);
 const native=await new DataPipeline(yaml({yaxis:[{id:'desktop',min:0,max:100}],apex_config:{responsive:[{breakpoint:500,options:{yaxis:{min:1}}}]}})).update(fake(),end);assert.equal(responsiveModel(native,499).axes[0].min,1);assert.equal(responsiveModel(native,499).axes[0].id,'legacy-0');assert.equal(responsiveModel(native,500).axes[0].id,'desktop');
});
test('native card axes replace validated root Y axes and nested numeric fixed bounds win',async()=>{
 const p=new DataPipeline(yaml({yaxis:[{id:'a',min:0,max:100,apex_config:{min:1,max:90,show:false,opposite:true,title:{text:'Native'}}}],series:[{entity:id,yaxis_id:'a'}],apex_config:{yaxis:[{min:-50,max:200,title:{text:'Ignored'}},{max:900}],responsive:[{breakpoint:600,options:{chart:{height:320}}}]}})),m=await p.update(fake(),end),o:any=toECharts(m),{responsiveModel}=await import('../src/adapters/echarts');
 assert.equal(m.axes.length,1);assert.equal(o.yAxis[0].name,'Native');assert.equal(o.yAxis[0].min,1);assert.equal(o.yAxis[0].max,90);assert.equal(o.yAxis[0].show,true);assert.equal(o.yAxis[0].position,'right');assert.equal(responsiveModel(m,400).axes,m.axes);
 assert.throws(()=>new DataPipeline(yaml({yaxis:[{}],apex_config:{yaxis:{unknown:true}}})),/apex_config.yaxis.unknown/);
});

test('brush authored min/max are replaced by history refresh while trailing range controls native selection domain',async()=>{
 const make=(range:number,selection='10min')=>new DataPipeline(yaml({graph_span:'1h',experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{selection_span:selection,apex_config:{xaxis:{min:0,max:100,range}}}}));
 const m=await make(1800000).update(fake(),end),o:any=toECharts(m),{EChartsRenderer}=await import('../src/adapters/echarts');
 assert.equal(m.brush.layout.x.min,undefined);assert.equal(m.brush.layout.x.max,undefined);assert.equal(m.brush.layout.x.range,1800000);assert.equal(o.xAxis[0].min,m.end-1800000);assert.equal(o.xAxis[1].min,m.end-1800000);assert.equal(o.xAxis[1].max,m.end);assert.equal(o.dataZoom[0].startValue,m.end-600000);assert.equal(o.dataZoom[0].endValue,m.end);assert.equal(o.series[0].data.length,m.series[0].points.length);
 let option:any;const e:any={setOption(v:any){option=v;},getOption(){return option;},resize(){},dispose(){}};const renderer=new EChartsRenderer(e);try{renderer.render(m);option.dataZoom[0].startValue=m.end-1750000;option.dataZoom[0].endValue=m.end-1150000;const next={...m,start:m.start+120000,end:m.end+120000};renderer.render(next);assert.equal(option.dataZoom[0].startValue,next.end-1800000);assert.equal(option.dataZoom[0].endValue,next.end-1200000);option.dataZoom[0].startValue=next.end-300000;option.dataZoom[0].endValue=next.end;renderer.render({...next,start:next.start+60000,end:next.end+60000});assert.equal(option.dataZoom[0].startValue,next.end+60000-600000);}finally{renderer.dispose();}
 const large=await make(7200000).update(fake(),end),v:any=toECharts(large);assert.equal(v.xAxis[1].min,large.end-7200000);assert.equal(large.series[0].points[0][0],m.series[0].points[0][0]);assert.throws(()=>make(300000),/range must contain selection_span/);
 const main=await new DataPipeline(yaml({apex_config:{xaxis:{min:0,max:100,range:20}}})).update(fake(),end);assert.equal((toECharts(main) as any).xAxis.min,80);
});

test('state filters retain actual gradient stops, stepped per-point colors and projected threshold geometry',async()=>{
 const state={hover:{filter:{type:'lighten'}},active:{filter:{type:'darken'}}},rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',make=async(apex_config:any,series:any,experimental?:any)=>toECharts(await new DataPipeline(yaml({series,experimental,apex_config:{states:state,...apex_config}})).update(fake(),end),(_axis,v)=>100-v*10) as any;
 const gradient=await make({fill:{type:'gradient',gradient:{colorStops:[{offset:0,color:'#808080',opacity:0.5},{offset:100,color:'#000000',opacity:1}]}}},[{entity:id,type:'area',data_generator:rows}]),g=gradient.series[0],normal=g.areaStyle.color;
 assert.equal(normal.colorStops[0].color,'rgba(128,128,128,0.5)');assert.equal(g.emphasis.areaStyle.color.colorStops[0].color,'rgba(176,176,176,0.5)');assert.equal(g.select.areaStyle.color.colorStops[0].color,'rgba(72,72,72,0.5)');assert.equal(g.select.areaStyle.color.colorStops[1].color,'rgba(0,0,0,1)');assert.equal(g.select.areaStyle.color.y2,normal.y2);
 const columns=await make({},[{entity:id,type:'column',color_threshold:[{value:0,color:'#808080'},{value:5,color:'#804020'}],data_generator:rows}],{color_threshold:true}),d=columns.series[0].data[1];assert.equal(d.itemStyle.color,'#804020');assert.equal(d.select.itemStyle.color,'rgba(72,33,14,1)');assert.equal(columns.series[0].data[0].emphasis.itemStyle.color,'rgba(176,176,176,1)');
 const continuous=await make({},[{entity:id,type:'area',color_threshold:[{value:0,color:'#808080'},{value:10,color:'#000000'}],data_generator:rows}],{color_threshold:true}),c=continuous.series[0];assert.equal(c.areaStyle.color.global,true);assert.equal(typeof c.lineStyle.color,'string');assert.equal(c.select.areaStyle.color.y2,c.areaStyle.color.y2);assert.equal(c.select.areaStyle.color.colorStops[1].color,'rgba(72,72,72,0.7)');
 const pattern=await make({fill:{type:'pattern',pattern:{style:'verticalLines'}}},[{entity:id,type:'column',color:'#808080',data_generator:rows}]),paint=pattern.series[0];assert.equal(paint.itemStyle.decal,undefined);assert.ok(decodeURIComponent(paint.itemStyle.color.image).includes('rgb(128,128,128)'));assert.ok(decodeURIComponent(paint.select.itemStyle.color.image).includes('rgb(72,72,72)'));assert.ok(decodeURIComponent(paint.emphasis.itemStyle.color.image).includes('rgb(176,176,176)'));assert.equal(paint.itemStyle.color.imageWidth,paint.select.itemStyle.color.imageWidth);
});

test('signed ordinal percentage columns keep original numerator sign and zero-denominator contract; mixed raw geometry stays separate',async()=>{
 const rows=(values:number[])=>'return '+JSON.stringify(values)+'.map((v,i)=>[start.getTime()+(i+1)*60000,v]);',series=[{entity:id,type:'column',data_generator:rows([8,-8,5,0]),show:{datalabels:true,in_brush:true}},{entity:id,type:'column',data_generator:rows([-4,4,-5,0]),show:{in_brush:true}},{entity:id,type:'line',extend_to:false,data_generator:rows([0,0,0,0]),show:{in_brush:true}},{entity:id,type:'area',extend_to:false,data_generator:rows([0,0,0,0]),show:{in_brush:true}}];
 const config=yaml({stacked:true,experimental:{brush:true},series,apex_config:{chart:{stackType:'100%',stackOnlyBar:false}},brush:{apex_config:{chart:{stackType:'100%',stackOnlyBar:false}}}}),m=await new DataPipeline(config).update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.series[0].data.map(v=>v[1]),[200,200,0,0]);assert.deepEqual(o.series[1].data.map(v=>v[1]),[-100,-100,0,0]);assert.equal(o.series[0].stack,o.series[1].stack);assert.notEqual(o.series[0].stack,o.series[2].stack);assert.notEqual(o.series[2].stack,o.series[3].stack);assert.deepEqual(o.series[2].data,m.series[2].points);assert.deepEqual(o.series[3].data,m.series[3].points);
 assert.equal(o.yAxis[0].min,0);assert.equal(o.yAxis[0].max,100);assert.deepEqual(o.series.find(s=>s.id==='brush-series-0').data.map(v=>v[1]),[200,200,0,0]);assert.notEqual(o.series.find(s=>s.id==='brush-series-2').stack,o.series.find(s=>s.id==='brush-series-3').stack);
 assert.equal(o.series[0].label.formatter({value:o.series[0].data[0],dataIndex:0}),'200');assert.equal(m.series[0].points[1][1],-8);const visible:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.deepEqual(visible.series[0].data.map(v=>v[1]),[100,100,100,0]);assert.deepEqual(visible.series.find(s=>s.id==='brush-series-0').data.map(v=>v[1]),[200,200,0,0]);
 const totals=await new DataPipeline(yaml({...config,series:series.slice(0,2),apex_config:{chart:{stackType:'100%',stackOnlyBar:false},plotOptions:{bar:{dataLabels:{total:{enabled:true}}}}}})).update(fake(),end),labels:any=toECharts(totals);assert.deepEqual(labels.series[1].markPoint.data.map(d=>[d.value,d.coord[1]]),[[4,-100],[-4,200],[0,0],[0,0]]);
});


test('fixed shifted ticks survive orthogonal zoom and selection; log X projections use positive Y anchor',async()=>{
 const yaxis={min:0,max:10,stepSize:5,axisTicks:{show:true,offsetX:4}},make=(type:string,autoScaleYaxis=false)=>new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true,type,autoScaleYaxis}},yaxis,grid:{yaxis:{lines:{show:true,offsetY:3}}}}}));
 const m=await make('x').update(fake(),end),o:any=toECharts(m),r={x:100,y:30,width:400,height:200},api={coord:([x,y])=>[x,230-y*20]};assert.equal(o.series.find(s=>s.id==='opencharts-axis-offsets').renderItem({coordSys:r},api).children.length,3);assert.equal(o.series.find(s=>s.id==='opencharts-grid-offsets').renderItem({coordSys:r},api).children[1].shape.y1,133);assert.doesNotThrow(()=>make('y'));assert.doesNotThrow(()=>make('x',true));
 const xaxis={type:'numeric',min:0,max:10,stepSize:5,axisTicks:{show:true,offsetY:4}},rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',q=await new DataPipeline(yaml({series:[{entity:id,data_generator:rows}],apex_config:{xaxis,yaxis:{min:1,max:10,logarithmic:true},chart:{selection:{enabled:true,type:'x'}}}})).update(fake(),end),v:any=toECharts(q);const anchor:number[]=[];assert.equal(v.series.find(s=>s.id==='opencharts-axis-offsets').renderItem({coordSys:r},{coord:([x,y])=>{anchor.push(y);return [100+40*x,0];}}).children.length,3);assert.deepEqual(anchor,[1,1,1]);
 const vertical:any=toECharts(await new DataPipeline(yaml({apex_config:{xaxis,chart:{zoom:{enabled:true,type:'y'}}}})).update(fake(),end));assert.equal(vertical.dataZoom[0].yAxisIndex,0);assert.ok(vertical.series.some(s=>s.id==='opencharts-axis-offsets'));
});
test('independent logarithmic overview retains main linear domain and rejects invalid geometry',async()=>{
 const make=(values:number[],extra:any={},stacked=false)=>new DataPipeline(yaml({stacked,experimental:{brush:true},series:[{entity:id,show:{in_brush:true},data_generator:'return '+JSON.stringify(values)+'.map((v,i)=>[start.getTime()+60000*(i+1),v]);'}],brush:{apex_config:{yaxis:{logarithmic:true,logBase:2,min:1,max:16,...extra}}}}));
 const m=await make([2,4,8]).update(fake(),end),o:any=toECharts(m);assert.equal(o.yAxis[0].type,'value');assert.equal(o.yAxis[1].type,'log');assert.equal(o.yAxis[1].logBase,2);assert.equal(o.yAxis[1].min,1);assert.equal(o.yAxis[1].max,16);assert.equal(o.series.find(s=>s.id==='brush-series-0').yAxisIndex,1);assert.throws(()=>make([2],{min:0}),/logarithmic brush/);assert.throws(()=>make([2],{},true),/logarithmic brush/);await assert.rejects(make([2,0]).update(fake(),end),/positive values/);
});


test('threshold history refresh replaces explicit gradient direction and stops without losing independent state paint',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',thresholds=[{value:0,color:'#808080'},{value:10,color:'#000000'}],fill={type:'gradient',gradient:{type:'horizontal',gradientToColors:['#ffffff','#ffffff'],colorStops:[{offset:0,color:'#ff0000',opacity:1},{offset:100,color:'#ff0000',opacity:1}]}},series=[{entity:id,type:'area',color_threshold:thresholds,show:{in_brush:true},data_generator:rows},{entity:id,type:'area',color:'#808080',show:{in_brush:true},data_generator:rows}],config=yaml({series,experimental:{color_threshold:true,brush:true},apex_config:{fill,states:{active:{filter:{type:'darken'}}}},brush:{apex_config:{fill}}});
 const m=await new DataPipeline(config).update(fake(),end),o:any=toECharts(m,(_axis,v)=>100-v*10),g=o.series[0],plain=o.series[1].areaStyle.color;assert.equal(m.presentation!.gradient!.direction,'horizontal');assert.equal(g.areaStyle.color.global,true);assert.equal(g.select.areaStyle.color.colorStops[1].color,'rgba(72,72,72,0.7)');assert.equal(plain.x2,0);assert.equal(plain.y2,1);assert.ok(plain.colorStops.every(s=>s.color==='rgba(0,0,0,0)'));const brush=o.series.find(s=>s.id==='brush-series-1').areaStyle.color;assert.equal(brush.x2,0);assert.equal(brush.y2,1);
 const bars:any=toECharts(await new DataPipeline(yaml({experimental:{color_threshold:true},series:[{entity:id,type:'column',color_threshold:thresholds,data_generator:rows}],apex_config:{fill:{type:'solid'},states:{hover:{filter:{type:'lighten'}}}}})).update(fake(),end));assert.equal(bars.series[0].data[0].itemStyle.color,'#808080');assert.equal(bars.series[0].data[0].emphasis.itemStyle.color,'rgba(176,176,176,1)');const colored:any=toECharts(await new DataPipeline(yaml({...config,apex_config:{fill:{...fill,colors:['#123456']}}})).update(fake(),end),(_axis,v)=>100-v*10);assert.equal(colored.series[0].areaStyle.color.colorStops[1].color,g.areaStyle.color.colorStops[1].color);
});


test('native Y axis bindings return after responsive replacement and positive log variants are validated before resize',async()=>{
 const {responsiveModel}=await import('../src/adapters/echarts'),rows=(v:number)=>'return [[start.getTime(),'+v+'],[end.getTime(),8]];',make=(v:number,extra:any={})=>new DataPipeline(yaml({series:[{entity:id,name:'First',yaxis_id:'a',data_generator:rows(v)},{entity:id,name:'Second',yaxis_id:'b',data_generator:rows(4)}],yaxis:[{id:'a',min:0,max:100},{id:'b',min:0,max:200}],apex_config:{responsive:[{breakpoint:600,options:{yaxis:{logarithmic:true,logBase:2,min:1,max:16,...extra}}}]}}));
 const m=await make(2).update(fake(),end),mobile=responsiveModel(m,599),o:any=toECharts(mobile);assert.deepEqual(m.series.map(s=>s.axis),['a','b']);assert.deepEqual(mobile.series.map(s=>s.axis),['legacy-0','legacy-0']);assert.equal(mobile.series[0].points,m.series[0].points);assert.equal(o.yAxis[0].type,'log');assert.equal(o.yAxis[0].logBase,2);assert.equal(responsiveModel(m,600),m);await assert.rejects(make(0).update(fake(),end),/Responsive logarithmic axis/);await assert.rejects(make(2,{min:0}).update(fake(),end),/Responsive logarithmic axis/);await assert.rejects(make(2,{min:'EVAL:function(v){return v;}'}).update(fake(),end),/Responsive logarithmic axis/);
});


test('threshold default fill type array retains first visible ordinals when authored array is appended',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',thresholds=[{value:0,color:'#808080'},{value:10,color:'#000000'}],series=[{entity:id,type:'area',color_threshold:thresholds,show:{in_brush:true},data_generator:rows},{entity:id,type:'area',color:'#abcdef',show:{in_brush:true},data_generator:rows},{entity:id,type:'column',color:'#123456',show:{in_brush:true},data_generator:rows},{entity:id,type:'line',color_threshold:thresholds,show:{in_brush:true},data_generator:rows}],fill={type:['solid','gradient','gradient','gradient'],gradient:{type:'horizontal',colorStops:[{offset:0,color:'#ff0000',opacity:1},{offset:100,color:'#ff0000',opacity:1}]}},m=await new DataPipeline(yaml({series,experimental:{color_threshold:true,brush:true},apex_config:{fill,states:{active:{filter:{type:'darken'}}}},brush:{apex_config:{fill}}})).update(fake(),end),o:any=toECharts(m,(_axis,v)=>100-v*10);
 assert.deepEqual(m.presentation!.fill!.kind,fill.type);assert.equal(o.series[0].areaStyle.color.global,true);assert.equal(o.series[1].areaStyle.color,'#abcdef');assert.equal(o.series[2].itemStyle.color,'#123456');assert.equal(o.series[3].lineStyle.color.global,true);assert.equal(o.series[3].select.lineStyle.color.colorStops[1].color,'rgba(72,72,72,1)');assert.equal(o.series.find(s=>s.id==='brush-series-1').areaStyle.color,'#abcdef');assert.equal(o.series.find(s=>s.id==='brush-series-2').itemStyle.color,'#123456');
});


test('brush decorations keep separate grid indices and fixed Y ticks during main selection',async()=>{
 const p=new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],apex_config:{xaxis:{axisBorder:{show:true,width:'50%',offsetX:4}},yaxis:{min:0,max:10,stepSize:5,axisTicks:{show:true,offsetX:3}}},brush:{apex_config:{xaxis:{axisBorder:{show:true,width:'75%',offsetY:3}},yaxis:{show:true,min:0,max:20,stepSize:10,axisBorder:{show:true,offsetX:4},axisTicks:{show:true,offsetX:2}},grid:{yaxis:{lines:{show:true,offsetY:5}}}}}})),m=await p.update(fake(),end),o:any=toECharts(m),r={x:100,y:30,width:400,height:200},api={coord:([x,y])=>[x,230-y*10]},main=o.series.find(s=>s.id==='opencharts-axis-offsets'),overview=o.series.find(s=>s.id==='opencharts-brush-axis-offsets'),grid=o.series.find(s=>s.id==='opencharts-brush-grid-offsets');assert.equal(main.xAxisIndex,0);assert.equal(main.yAxisIndex,0);assert.equal(overview.xAxisIndex,1);assert.equal(overview.yAxisIndex,1);assert.equal(grid.xAxisIndex,1);assert.equal(grid.yAxisIndex,1);assert.equal(o.xAxis[0].axisLine.show,false);assert.equal(o.xAxis[1].axisLine.show,false);assert.deepEqual(overview.renderItem({coordSys:r},api).children[0].shape,{x1:100,y1:233,x2:400,y2:233});assert.equal(grid.renderItem({coordSys:r},api).children[1].shape.y1,135);assert.equal(o.series.find(s=>s.id==='brush-series-0').data.length,m.brush!.series[0].points.length);
 const make=(brush:any)=>new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:brush}}));assert.doesNotThrow(()=>make({xaxis:{axisTicks:{show:true,offsetX:2}}}));assert.throws(()=>make({xaxis:{tickAmount:'dataPoints'}}),/brush X tick/);assert.throws(()=>make({yaxis:{axisTicks:{offsetX:2}}}),/fixed linear bounds/);
});


test('shifted zoomed axes consume native tick values instead of initial fixed ticks',async()=>{
 const m=await new DataPipeline(yaml({apex_config:{chart:{zoom:{enabled:true,type:'xy'}},xaxis:{type:'numeric',min:0,max:10,stepSize:5,axisTicks:{show:true,offsetY:3}},yaxis:{min:0,max:10,stepSize:5,axisTicks:{show:true,offsetX:4}},grid:{xaxis:{lines:{show:true,offsetX:2}},yaxis:{lines:{show:true,offsetY:4}}}}})).update(fake(),end),r={x:100,y:30,width:400,height:200},api={coord:([x,y])=>[100+100*(x-3),230-50*(y-3)]};let x=[3,5,7,9],y=[3,5,7],o:any=toECharts(m,undefined,undefined,undefined,undefined,undefined,(axis)=>axis==='x'?x:y),d=o.series.find(s=>s.id==='opencharts-axis-offsets'),g=o.series.find(s=>s.id==='opencharts-grid-offsets');assert.equal(d.renderItem({coordSys:r},api).children.length,6);assert.deepEqual(g.renderItem({coordSys:r},api).children.map(c=>[c.shape.x1,c.shape.y1]),[[102,30],[302,30],[502,30],[100,234],[100,134],[100,34]]);x=[4,6];y=[4,6];assert.equal(d.renderItem({coordSys:r},api).children.length,4);assert.equal(g.renderItem({coordSys:r},api).children.length,4);
});


test('responsive explicit line chart can render identical scalar samples as area or columns',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',cfg={chart_type:'line',series:[{entity:id,data_generator:rows}],apex_config:{responsive:[{breakpoint:800,options:{chart:{type:'area'}}},{breakpoint:400,options:{chart:{type:'bar'},plotOptions:{bar:{columnWidth:'50%'}}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{responsiveModel}=await import('../src/adapters/echarts'),area=responsiveModel(m,600),bar=responsiveModel(m,399),wide=responsiveModel(m,800),a:any=toECharts(area),b:any=toECharts(bar);assert.equal(area.series[0].kind,'area');assert.equal(a.series[0].areaStyle.opacity,1);assert.equal(bar.series[0].kind,'column');assert.equal(b.series[0].type,'bar');assert.equal(b.series[0].barWidth,'50%');assert.equal(area.series[0].points,m.series[0].points);assert.equal(bar.series[0].points,m.series[0].points);assert.equal(wide,m);assert.equal(m.series[0].kind,'line');assert.throws(()=>new DataPipeline(yaml({...cfg,chart_type:undefined})),/plotOptions.bar without column series/);const explicit=await new DataPipeline(yaml({...cfg,chart_type:undefined,apex_config:{responsive:[{breakpoint:400,options:{chart:{type:'bar'}}}]}})).update(fake(),end);assert.equal(responsiveModel(explicit,399).series[0].kind,'line');assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{responsive:[{breakpoint:500,options:{chart:{type:'candlestick'}}}]}})),/responsive data shape or chart type/);
});


test('bounded signed percentage totals use last active raw ordinal sum and normalized endpoint',async()=>{
 const rows=(v:number[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',cfg={stacked:true,series:[{entity:id,type:'column',data_generator:rows([-8,8])},{entity:id,type:'column',data_generator:rows([4,-4])}],apex_config:{chart:{stackType:'100%'},yaxis:{min:-150,max:250},plotOptions:{bar:{borderRadius:6,borderRadiusApplication:'end',borderRadiusWhenStacked:'last',dataLabels:{total:{enabled:true}}}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m),[first,last]=o.series;assert.equal(first.markPoint,undefined);assert.deepEqual(last.markPoint.data.map(d=>[d.value,d.coord[1],d.label.position]),[[-4,200,'top'],[4,-100,'bottom']]);assert.deepEqual(first.data[0].itemStyle.borderRadius,[6,6,0,0]);assert.deepEqual(last.data[0].itemStyle.borderRadius,[0,0,6,6]);const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-1':false});assert.deepEqual(hidden.series[0].markPoint.data.map(d=>[d.value,d.coord[1],d.label.position]),[[-8,100,'bottom'],[8,100,'top']]);assert.equal(hidden.series[0].data[0].itemStyle.borderRadius,6);assert.equal(hidden.series[1].markPoint,undefined);
 const negative={...cfg,series:[{entity:id,type:'column',data_generator:rows([-8,-2])},{entity:id,type:'column',data_generator:rows([-4,-6])}]};await assert.rejects(new DataPipeline(yaml(negative)).update(fake(),end),/Signed percentage stacks/);const around={...negative,apex_config:{...negative.apex_config,plotOptions:{bar:{...negative.apex_config.plotOptions.bar,borderRadiusApplication:'around'}}}},v:any=toECharts(await new DataPipeline(yaml(around)).update(fake(),end));assert.equal(v.series[0].data[0].itemStyle.borderRadius,6);assert.equal(v.series[1].data[0].itemStyle.borderRadius,6);assert.equal(v.series[1].markPoint.data[0].value,-12);assert.ok(Math.abs(v.series[1].markPoint.data[0].coord[1]-200/3)<1e-8);
});


test('aligned multi-member signed percentages preserve zero/null totals and raw around roles',async()=>{
 const rows=(v:(number|null)[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',values=[[8,-8,6,5,null],[-4,-4,-2,-2,4],[2,-2,0,1,-4],[4,-6,-4,null,0]],cfg={stacked:true,series:values.map(v=>({entity:id,type:'column',extend_to:false,data_generator:rows(v)})),apex_config:{chart:{stackType:'100%'},yaxis:{min:-150,max:250},plotOptions:{bar:{borderRadius:6,borderRadiusApplication:'around',borderRadiusWhenStacked:'last',dataLabels:{total:{enabled:true}}}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m);
 assert.deepEqual(o.series.slice(0,3).map(s=>s.markPoint),[undefined,undefined,undefined]);assert.deepEqual(o.series[3].markPoint.data.map(d=>[d.value,d.coord[1],d.label.position]),[[10,140,'top'],[-20,40,'bottom'],[0,0,'bottom'],[4,150,'top'],[0,0,'top']]);
 const radius=(j:number)=>o.series.map(s=>s.data[j]?.itemStyle?.borderRadius);assert.deepEqual(radius(0),[0,6,0,6]);assert.deepEqual(radius(1),[6,0,0,6]);assert.deepEqual(radius(2),[0,0,0,0]);assert.deepEqual(radius(3),[0,6,6,undefined]);assert.equal(m.series[3].points[3][1],null);
 const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-3':false});assert.equal(hidden.series[2].markPoint.data[0].value,6);assert.equal(hidden.series[2].data[0].itemStyle.borderRadius,6);assert.equal(hidden.series[3].markPoint,undefined);await assert.rejects(new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,plotOptions:{bar:{...cfg.apex_config.plotOptions.bar,borderRadiusApplication:'end'}}}})).update(fake(),end),/Signed percentage stacks/);
});


test('threshold default fill ordinals suppress authored pattern and raster array tails without loading assets',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',series=[{entity:id,type:'area',color_threshold:[{value:0,color:'#808080'},{value:10,color:'#000000'}],show:{in_brush:true},data_generator:rows},{entity:id,type:'column',color:'#abcdef',show:{in_brush:true},data_generator:rows}],fill={type:['pattern','image'],pattern:{style:'verticalLines'},image:{src:['/local/a.png','/local/b.png']}},cfg={series,experimental:{color_threshold:true,brush:true},apex_config:{fill,states:{active:{filter:{type:'darken'}}}},brush:{apex_config:{fill}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m,(_axis,v)=>100-v*10,undefined,undefined,undefined,()=>{throw Error('inert raster must not load');});
 assert.deepEqual(m.presentation!.fill!.kind,fill.type);assert.equal(o.series[0].areaStyle.color.global,true);assert.equal(o.series[1].itemStyle.color,'#abcdef');assert.equal(o.series[1].itemStyle.decal,undefined);assert.equal(o.series.find(s=>s.id==='brush-series-1').itemStyle.color,'#abcdef');
 await assert.rejects(async()=>new DataPipeline(yaml({...cfg,apex_config:{fill:{...fill,image:{src:['https://example.invalid/a.png','/local/b.png']}}}})).update(fake(),end),/image|raster|src/i);
});


test('linked brush preserves structured target tuples and autoscaling uses tuple extrema',async()=>{
 const lo=start.getTime()+60000,hi=end.getTime()-60000,source=await new DataPipeline(yaml({apex_config:{chart:{id:'tuple-source',brush:{enabled:true,target:'tuple-target'},selection:{enabled:true,xaxis:{min:lo,max:hi}}}}})).update(fake(),end),target=await new DataPipeline(yaml({series:[{entity:id,data_generator:'return [[start.getTime()+60000,[2,90,1,71]],[end.getTime(),[8,100,3,42]]];'}],apex_config:{chart:{id:'tuple-target',type:'candlestick',zoom:{enabled:true,type:'x'}}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[],actions:any[]=[];return {handlers,options,actions,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a)}};}
 const se=engine(),te=engine(),sr=new EChartsRenderer(se),tr=new EChartsRenderer(te);try{tr.render(target);const original=te.options[0].series[0].data;sr.render(source);assert.equal(te.options.at(-1).dataZoom[0].startValue,lo);assert.equal(te.options.at(-1).dataZoom[0].endValue,hi);assert.equal(te.options.at(-1).dataZoom[0].filterMode,'none');assert.equal(te.options.at(-1).yAxis,undefined);tr.render(target);assert.deepEqual(te.options.filter(o=>o.series).at(-1).series[0].data,original);sr.dispose();assert.equal(te.actions.at(-1).start,0);const auto=new EChartsRenderer(engine());try{auto.render({...source,presentation:{...source.presentation,linkedBrush:{...source.presentation!.linkedBrush!,autoScaleY:true}}});assert.deepEqual(te.options.at(-1).yAxis,[{min:1,max:90}]);assert.equal(te.options.at(-1).dataZoom[0].filterMode,'none');tr.render(target);assert.deepEqual(te.options.filter(o=>o.series).at(-1).series[0].data,original);te.handlers.get('datazoom')({startValue:end.getTime()-30000,endValue:end.getTime()});assert.deepEqual(te.options.at(-1).yAxis,[{min:3,max:100}]);}finally{auto.dispose();}}finally{sr.dispose();tr.dispose();}
});


test('vertical structured selection and linked source preserve every raw tuple dimension',async()=>{
 const cases=[['candlestick',[2,90,1,71]],['boxPlot',[1,2,3,4,90]],['rangeBar',[2,90]],['rangeArea',[2,90]],['bubble',[2,90]]] as const;
 const lo=start.getTime()+60000,hi=end.getTime()-60000;
 for(const [kind,tuple] of cases){
  const series=[{entity:id,data_generator:'return [[start.getTime()+60000,'+JSON.stringify(tuple)+'],[end.getTime(),'+JSON.stringify(tuple)+']];'}];
  const config=(chart:any,extra:any={})=>yaml({series,apex_config:{chart:{type:kind,...chart},...extra}});
  const selection={enabled:true,type:'x',xaxis:{min:lo,max:hi}},source=await new DataPipeline(config({id:'structured-source-'+kind,brush:{enabled:true,target:'scalar-target'},selection})).update(fake(),end),o:any=toECharts(source);
  assert.equal(o.brush.brushType,'lineX');assert.deepEqual(source.series[0].structuredPoints?.[0]?.[1],tuple);assert.equal(o.series[0].data[0].length,tuple.length+1);assert.equal(source.presentation?.linkedBrush?.targets[0],'scalar-target');
  const standalone=await new DataPipeline(config({selection})).update(fake(),end);assert.equal((toECharts(standalone) as any).brush.brushType,'lineX');
  for(const type of ['y','xy']){const implicit=await new DataPipeline(config({selection:{enabled:true,type}})).update(fake(),end);assert.equal((toECharts(implicit) as any).brush.brushType,type==='y'?'lineY':'rect');const initial=await new DataPipeline(config({selection:{enabled:true,type,yaxis:{min:1,max:90},...(type==='xy'?{xaxis:{min:lo,max:hi}}:{})}})).update(fake(),end);assert.equal(initial.presentation?.selection?.axisType,type);}
  assert.throws(()=>new DataPipeline(config({selection,zoom:{enabled:true}})),/Structured chart/);
  if(kind==='rangeBar')assert.throws(()=>new DataPipeline(config({selection},{plotOptions:{bar:{horizontal:true}}})),/Structured chart/);
 }
});


test('structured window extrema include full geometry, clamp empty gaps and skip null rows',async()=>{
 const {structuredWindowExtent}=await import('../src/core/structured');
 const cases=[['candlestick',[4,90,1,7],[20,120,2,30],[1,90],[2,120]],['boxPlot',[1,2,3,4,90],[2,4,6,8,120],[1,90],[2,120]],['rangeBar',[1,90],[2,120],[1,90],[2,120]],['rangeArea',[1,90],[2,120],[1,90],[2,120]],['bubble',[1,90000],[2,120000],[1,1],[2,2]]] as const;
 for(const [kind,a,b,first,last] of cases){
  const rows=[[10,a],[20,null],[30,b]] as const;
  assert.deepEqual(structuredWindowExtent(kind,rows,0,9),first);assert.deepEqual(structuredWindowExtent(kind,rows,10,10),first);
  assert.equal(structuredWindowExtent(kind,rows,11,19),undefined);assert.deepEqual(structuredWindowExtent(kind,rows,21,29),last);assert.deepEqual(structuredWindowExtent(kind,rows,31,40),last);
  assert.deepEqual(structuredWindowExtent(kind,rows,10,30),[first[0],last[1]]);assert.equal(structuredWindowExtent(kind,[],0,1),undefined);
 }
});


test('native datetime and log tick offsets use actual tick values in both coordinate systems',async()=>{
 const rows='return [[start.getTime()+60000,1],[end.getTime(),100]];',xaxis={axisTicks:{show:true,offsetX:2,offsetY:3}},yaxis={logarithmic:true,axisTicks:{show:true,offsetX:4,offsetY:5}},grid={xaxis:{lines:{show:true,offsetX:6}},yaxis:{lines:{show:true,offsetY:7}}};
 const config={series:[{entity:id,data_generator:rows,show:{in_brush:true}}],apex_config:{xaxis,yaxis,grid,chart:{zoom:{enabled:true,type:'x',autoScaleYaxis:true}}}},m=await new DataPipeline(yaml(config)).update(fake(),end),r={x:100,y:30,width:400,height:200},lo=start.getTime(),hi=end.getTime(),api={coord:([x,y])=>[100+400*(x-lo)/(hi-lo),230-100*Math.log10(y)]};
 let x=[lo,hi],y=[1,10,100];const seen:string[]=[],provider=(axis:'x'|'y',index:number)=>{seen.push(axis+index);return axis==='x'?x:y;},o:any=toECharts(m,undefined,undefined,undefined,undefined,undefined,provider),a=o.series.find(s=>s.id==='opencharts-axis-offsets'),g=o.series.find(s=>s.id==='opencharts-grid-offsets');
 assert.equal(a.renderItem({coordSys:r},api).children.length,5);assert.deepEqual(g.renderItem({coordSys:r},api).children.map(c=>[c.shape.x1,c.shape.y1]),[[106,30],[506,30],[100,237],[100,137],[100,37]]);
 x=[lo+(hi-lo)/2];y=[10];assert.equal(a.renderItem({coordSys:r},api).children.length,2);assert.equal(g.renderItem({coordSys:r},api).children.length,2);
 const brush=await new DataPipeline(yaml({series:config.series,experimental:{brush:true},brush:{apex_config:{xaxis,yaxis:{...yaxis,show:true},grid}}})).update(fake(),end),b:any=toECharts(brush,undefined,undefined,undefined,undefined,undefined,provider),over=b.series.find(s=>s.id==='opencharts-brush-axis-offsets');assert.equal(over.xAxisIndex,1);assert.equal(over.yAxisIndex,1);assert.equal(over.renderItem({coordSys:r},api).children.length,2);assert.ok(seen.includes('x1')&&seen.includes('y1'));
 assert.throws(()=>new DataPipeline(yaml({...config,apex_config:{...config.apex_config,chart:{zoom:{enabled:true,type:'y'}}}})),/incompatible log/);
});


test('linked brush releases stale bounds when domains no longer overlap and reconnects on valid selection',async()=>{
 const lo=start.getTime(),hi=end.getTime(),source=await new DataPipeline(yaml({apex_config:{chart:{id:'domain-source',brush:{enabled:true,target:'domain-target',autoScaleYaxis:true},selection:{enabled:true,xaxis:{min:lo+60000,max:hi-60000}}}}})).update(fake(),end),target=await new DataPipeline(yaml({apex_config:{chart:{id:'domain-target'}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[];return {handlers,options,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}};}
 const se=engine(),te=engine(),sr=new EChartsRenderer(se),tr=new EChartsRenderer(te);try{tr.render({...target,start:lo+120000});sr.render(source);assert.equal(te.options.at(-1).dataZoom[0].startValue,lo+120000);se.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[lo,lo+60000]}]});assert.equal(te.options.at(-1).dataZoom,undefined);se.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[lo+180000,hi-60000]}]});assert.equal(te.options.at(-1).dataZoom[0].startValue,lo+180000);assert.equal(te.options.at(-1).dataZoom[0].filterMode,'filter');}finally{sr.dispose();tr.dispose();}
});


test('main datetime tick and grid offsets use the selected brush domain independently of overview ticks',async()=>{
 const m=await new DataPipeline(yaml({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],apex_config:{xaxis:{axisTicks:{show:true,offsetX:3}},grid:{xaxis:{lines:{show:true,offsetX:5}}}},brush:{apex_config:{xaxis:{axisTicks:{show:true,offsetX:7}},grid:{xaxis:{lines:{show:true,offsetX:9}}}}}})).update(fake(),end),lo=m.start!,hi=m.end!,middle=(lo+hi)/2,r={x:100,y:30,width:400,height:200};let from=lo,to=hi,main=[lo,middle,hi];const overview=[lo,middle,hi],provider=(axis:'x'|'y',index:number)=>axis==='x'?(index===0?main:overview):[],o:any=toECharts(m,undefined,undefined,undefined,undefined,undefined,provider),a=o.series.find(s=>s.id==='opencharts-axis-offsets'),g=o.series.find(s=>s.id==='opencharts-grid-offsets'),b=o.series.find(s=>s.id==='opencharts-brush-axis-offsets'),bg=o.series.find(s=>s.id==='opencharts-brush-grid-offsets'),coord=(x:number,y:number)=>({coord:([v]:number[])=>[100+400*(v-x)/(y-x),0]});
 const coords=(s:any,api:any)=>s.renderItem({coordSys:r},api).children.map((c:any)=>c.shape.x1);assert.deepEqual(coords(a,coord(from,to)),[103,303,503]);assert.deepEqual(coords(g,coord(from,to)),[105,305,505]);assert.deepEqual(coords(b,coord(lo,hi)),[107,307,507]);assert.deepEqual(coords(bg,coord(lo,hi)),[109,309,509]);from=middle;main=[middle,hi];assert.deepEqual(coords(a,coord(from,to)),[103,503]);assert.deepEqual(coords(g,coord(from,to)),[105,505]);assert.deepEqual(coords(b,coord(lo,hi)),[107,307,507]);assert.deepEqual(coords(bg,coord(lo,hi)),[109,309,509]);assert.equal(a.xAxisIndex,0);assert.equal(b.xAxisIndex,1);assert.equal(o.dataZoom[1].xAxisIndex,0);assert.deepEqual(o.series[0].data,m.series[0].points);
});


test('linked multi-axis structured autoscale resolves only assigned visible tuples and restores all axes',async()=>{
 const lo=start.getTime(),hi=end.getTime(),rows=(a:number,b:number)=>'return [[start.getTime()+60000,['+a+','+b+']],[end.getTime(),['+(a+100)+','+(b+100)+']]];',target=await new DataPipeline(yaml({series:[{entity:id,name:'First',data_generator:rows(1,90)},{entity:id,name:'Second',data_generator:rows(1000,9000)},{entity:id,name:'Third',data_generator:rows(2,120)}],apex_config:{chart:{id:'multi-tuple-target',type:'rangeArea',zoom:{enabled:true,type:'x'}},yaxis:[{seriesName:['First','Third']},{seriesName:'Second',min:500,opposite:true}]}})).update(fake(),end),source=await new DataPipeline(yaml({apex_config:{chart:{id:'multi-tuple-source',brush:{enabled:true,target:'multi-tuple-target',autoScaleYaxis:true},selection:{enabled:true,xaxis:{min:lo+60000,max:hi-60000}}}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[];return {handlers,options,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}};}
 const se=engine(),te=engine(),sr=new EChartsRenderer(se),tr=new EChartsRenderer(te);try{tr.render(target);const raw=te.options[0].series.map((s:any)=>s.data);sr.render(source);assert.deepEqual(te.options.at(-1).yAxis,[{min:1,max:120},{min:500,max:9000}]);assert.equal(te.options.at(-1).dataZoom[0].filterMode,'none');tr.render(target);assert.deepEqual(te.options.filter(o=>o.series).at(-1).series.map((s:any)=>s.data),raw);te.handlers.get('legendselectchanged')({selected:{'series-2':false}});assert.deepEqual(te.options.filter(o=>o.yAxis?.[0]?.min!==undefined).at(-1).yAxis,[{min:1,max:90},{min:500,max:9000}]);te.handlers.get('datazoom')({startValue:hi-30000,endValue:hi});assert.deepEqual(te.options.filter(o=>o.yAxis?.[0]?.min!==undefined).at(-1).yAxis,[{min:101,max:220},{min:500,max:9100}]);sr.dispose();const restored=te.options.filter(o=>o.series).at(-1);assert.equal(restored.yAxis[1].min,500);assert.deepEqual(restored.series.map((s:any)=>s.data),raw);}finally{sr.dispose();tr.dispose();}
});


test('standalone structured X autoscale retains tuple geometry through zoom, reset and independent axes',async()=>{
 const lo=start.getTime(),hi=end.getTime(),rows=(a:number,b:number)=>'return [[start.getTime()+60000,['+a+','+b+']],[end.getTime(),['+(a+100)+','+(b+100)+']]];',cfg={series:[{entity:id,name:'First',data_generator:rows(1,90)},{entity:id,name:'Second',data_generator:rows(1000,9000)}],apex_config:{chart:{type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},yaxis:[{seriesName:'First'},{seriesName:'Second',min:500}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const handlers=new Map(),options:any[]=[],renderer=new EChartsRenderer({setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')(a)}});try{renderer.render(m);assert.deepEqual(options.at(-1).yAxis,[{min:1,max:190},{min:500,max:9100}]);const raw=options[0].series.map((s:any)=>s.data);assert.equal(options[0].dataZoom[0].filterMode,'none');handlers.get('datazoom')({startValue:lo+60000,endValue:hi-60000});assert.deepEqual(options.at(-1).yAxis,[{min:1,max:90},{min:500,max:9000}]);renderer.zoom('reset');assert.deepEqual(options.at(-1).yAxis,[{min:1,max:190},{min:500,max:9100}]);renderer.render(m);assert.deepEqual(options.filter(o=>o.series).at(-1).series.map((s:any)=>s.data),raw);}finally{renderer.dispose();}
 assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:[{seriesName:'First',logarithmic:true,min:0},{seriesName:'Second'}]}})),/Structured chart autoscale|logarithmic/i);assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:[{seriesName:'First'},{seriesName:'Second',forceNiceScale:true,min:50,max:10}]}})),/Structured chart autoscale|axis bounds/);
});


test('threshold fill opacity arrays retain native series prefix in main and overview without mutating config',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',thresholds=[{value:0,color:'#808080',opacity:0.2},{value:10,color:'#000000'}],series=[{entity:id,type:'area',opacity:0.35,color_threshold:thresholds,show:{in_brush:true},data_generator:rows},{entity:id,type:'area',opacity:0.45,color:'#abcdef',show:{in_brush:true},data_generator:rows},{entity:id,type:'column',opacity:0.65,color:'#123456',show:{in_brush:true},data_generator:rows}],fill={type:['gradient','gradient','solid'],opacity:[0.9,0.8,0.7]},cfg={series,experimental:{color_threshold:true,brush:true},apex_config:{fill},brush:{apex_config:{fill}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m,(_axis,v)=>100-v*10);assert.deepEqual(m.presentation!.fill!.opacity,fill.opacity);assert.equal(o.series[0].areaStyle.color.global,true);assert.ok(o.series[0].areaStyle.color.colorStops.some((s:any)=>s.color==='rgba(128,128,128,0.2)'));assert.equal(o.series[1].areaStyle.opacity,0.45);assert.equal(o.series[2].itemStyle.opacity,0.65);assert.equal(o.series.find(s=>s.id==='brush-series-1').areaStyle.opacity,0.45);assert.equal(o.series.find(s=>s.id==='brush-series-2').itemStyle.opacity,0.65);const scalar:any=toECharts(await new DataPipeline(yaml({...cfg,apex_config:{fill:{...fill,opacity:0.9}}})).update(fake(),end),(_axis,v)=>100-v*10);assert.equal(scalar.series[1].areaStyle.opacity,0.9);assert.ok(scalar.series[0].areaStyle.color.colorStops.some((s:any)=>s.color==='rgba(128,128,128,0.2)'));
});


test('linked log structured autoscaling follows positive endpoints and raw small-range fallback',async()=>{
 const lo=start.getTime(),hi=end.getTime(),cases=[['candlestick',[20,100,10,40],[11,14,10,12],[10,100],[10,14]],['boxPlot',[10,20,30,40,100],[10,11,12,13,14],[10,100],[10,14]],['rangeBar',[10,100],[10,14],[10,100],[10,14]],['rangeArea',[10,100],[10,14],[10,100],[10,14]],['bubble',[10,10000],[14,20000],[10,14],[14,14]]] as const,{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[];return {handlers,options,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}};}
 for(const [kind,a,b,first,last] of cases){const rows='return [[start.getTime()+60000,'+JSON.stringify(a)+'],[end.getTime(),'+JSON.stringify(b)+']];',target=await new DataPipeline(yaml({series:[{entity:id,data_generator:rows}],apex_config:{chart:{id:'log-structured-target',type:kind,zoom:{enabled:true,type:'x'}},yaxis:{logarithmic:true,logBase:2}}})).update(fake(),end),source=await new DataPipeline(yaml({apex_config:{chart:{id:'log-structured-source',brush:{enabled:true,target:'log-structured-target',autoScaleYaxis:true},selection:{enabled:true,xaxis:{min:lo+60000,max:hi-60000}}}}})).update(fake(),end),se=engine(),te=engine(),sr=new EChartsRenderer(se),tr=new EChartsRenderer(te);try{tr.render(target);const raw=te.options[0].series[0].data;sr.render(source);const initial=kind==='bubble'?[10,10]:first;assert.deepEqual(te.options.at(-1).yAxis,[{min:initial[0],max:initial[1],type:initial[1]-initial[0]<=5?'value':'log',logBase:2}]);te.handlers.get('datazoom')({startValue:hi-30000,endValue:hi});assert.deepEqual(te.options.at(-1).yAxis,[{min:last[0],max:last[1],type:'value',logBase:2}]);tr.render(target);assert.deepEqual(te.options.filter(o=>o.series).at(-1).series[0].data,raw);sr.dispose();assert.equal(te.options.filter(o=>o.series).at(-1).yAxis[0].type,'log');}finally{sr.dispose();tr.dispose();}}
});


test('linked target explicit zoomed and scrolled callbacks own feedback; refresh preserves active domain',async()=>{
 const lo=start.getTime(),hi=end.getTime(),source=await new DataPipeline(yaml({apex_config:{chart:{id:'feedback-source',brush:{enabled:true,target:'feedback-target'},selection:{enabled:true,xaxis:{min:lo+60000,max:hi-60000}}}}})).update(fake(),end),target=await new DataPipeline(yaml({apex_config:{chart:{id:'feedback-target',zoom:{enabled:true},toolbar:{autoSelected:'zoom'},events:{zoomed:'EVAL:function(c,o){globalThis.__ocBrushFeedback.push("zoom")}',scrolled:'EVAL:function(c,o){globalThis.__ocBrushFeedback.push("pan")}'}}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[],actions:any[]=[];return {handlers,options,actions,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a)}};}
 const se=engine(),te=engine(),sr=new EChartsRenderer(se),tr=new EChartsRenderer(te),calls:string[]=[];(globalThis as any).__ocBrushFeedback=calls;try{tr.render(target);sr.render(source);const count=se.actions.length,range={min:lo+120000,max:hi-120000};te.handlers.get('datazoom')({startValue:range.min,endValue:range.max});assert.deepEqual(calls,['zoom']);assert.equal(se.actions.length,count);tr.render(target);const z=te.options.filter(o=>o.series).at(-1).dataZoom[0];assert.equal(z.startValue,range.min);assert.equal(z.endValue,range.max);sr.render(source);assert.equal(te.options.filter(o=>o.dataZoom).at(-1).dataZoom[0].startValue,range.min);const afterRefresh=se.actions.length;tr.zoom('pan');te.handlers.get('datazoom')({startValue:range.min+1000,endValue:range.max});assert.deepEqual(calls,['zoom','pan']);assert.equal(se.actions.length,afterRefresh);sr.render({...source,presentation:{...source.presentation,linkedBrush:{...source.presentation!.linkedBrush!,targets:['different-target']}}});assert.equal(te.options.filter(o=>o.series).at(-1).dataZoom[0].startValue,undefined);}
 finally{sr.dispose();tr.dispose();delete (globalThis as any).__ocBrushFeedback;}
});


test('competing brush sources separate initial feedback owner from latest selection and survive identity changes',async()=>{
 const lo=start.getTime(),hi=end.getTime(),mk=async(name:string,min:number,max:number)=>new DataPipeline(yaml({apex_config:{chart:{id:name,brush:{enabled:true,target:'competing-target'},selection:{enabled:true,xaxis:{min,max}}}}})).update(fake(),end),a=await mk('source-a',lo+60000,hi-60000),b=await mk('source-b',lo+180000,hi-180000),target=await new DataPipeline(yaml({apex_config:{chart:{id:'competing-target',zoom:{enabled:true}}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[],actions:any[]=[];return {handlers,options,actions,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a)}};}
 const ae=engine(),be=engine(),te=engine(),de=engine(),ar=new EChartsRenderer(ae),br=new EChartsRenderer(be),tr=new EChartsRenderer(te),dr=new EChartsRenderer(de),z=()=>te.options.filter(o=>o.dataZoom).at(-1).dataZoom[0],lastBrush=(x:any)=>x.actions.filter(a=>a.type==='brush'&&a.areas.length).at(-1)?.areas[0].coordRange;try{
 tr.render(target);ar.render(a);br.render(b);assert.equal(z().startValue,lo+180000);ar.render(a);assert.equal(z().startValue,lo+180000);tr.render(target);assert.equal(z().startValue,lo+180000);const prior=lastBrush(be),range=[lo+240000,hi-240000];te.handlers.get('datazoom')({startValue:range[0],endValue:range[1]});assert.deepEqual(lastBrush(ae),range);assert.deepEqual(lastBrush(be),prior);
 dr.render(target);assert.equal(te.options.filter(o=>o.series).at(-1).dataZoom[0].startValue,undefined);dr.dispose();assert.equal(z().startValue,range[0]);ar.dispose();assert.equal(z().startValue,lo+180000);te.handlers.get('datazoom')({startValue:range[0]+1000,endValue:range[1]});assert.deepEqual(lastBrush(be),[range[0]+1000,range[1]]);
 br.render({...b,start:hi+60000,end:hi+3600000});assert.equal(te.options.filter(o=>o.series).at(-1).dataZoom[0].startValue,undefined);
 }finally{dr.dispose();ar.dispose();br.dispose();tr.dispose();}
});


test('threshold refresh respects scalar fill kind, explicit colors and native opacity without mutating raw series',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',th=[{value:0,color:'#808080',opacity:0.2},{value:5,color:'#804020',opacity:0.3}],series=['line','area','column'].map(type=>({entity:id,type,color:'#112233',opacity:0.6,color_threshold:th,show:{in_brush:true},data_generator:rows})),png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=',make=async(fill:any)=>{const m=await new DataPipeline(yaml({series,experimental:{color_threshold:true,brush:true},apex_config:{fill,states:{active:{filter:{type:'darken'}}}},brush:{apex_config:{fill}}})).update(fake(),end);return {m,o:toECharts(m,(_axis,v)=>100-v*10) as any};};
 const solid=await make({type:'solid',colors:['#123456'],opacity:0.4});assert.equal(solid.o.series[0].lineStyle.color,'#112233');assert.equal(solid.o.series[1].areaStyle.color,'#123456');assert.equal(solid.o.series[1].areaStyle.opacity,0.4);assert.equal(solid.o.series[2].data[1].itemStyle.color,'#123456');assert.equal(solid.o.series[2].data[1].itemStyle.opacity,0.4);assert.equal(solid.o.series.find(s=>s.id==='brush-series-2').data[1].itemStyle.color,'#123456');assert.equal(solid.m.series[1].thresholds!.length,2);
 const pattern=await make({type:'pattern',pattern:{style:'verticalLines'},opacity:0.4});assert.ok(decodeURIComponent(pattern.o.series[0].lineStyle.color.image).includes('rgb(17,34,51)'));assert.ok(decodeURIComponent(pattern.o.series[1].areaStyle.color.image).includes('rgb(17,34,51)'));const bar=pattern.o.series[2].data[1];assert.ok(decodeURIComponent(bar.itemStyle.color.image).includes('rgb(128,64,32)'));assert.ok(decodeURIComponent(bar.select.itemStyle.color.image).includes('rgb(72,33,14)'));assert.ok(decodeURIComponent(pattern.o.series.find(s=>s.id==='brush-series-2').data[1].itemStyle.color.image).includes('rgb(128,64,32)'));
 const image=await make({type:'image',image:{src:png,width:8,height:8},opacity:0.4});assert.equal(image.o.series[0].lineStyle.color.image,png);assert.equal(image.o.series[1].areaStyle.color.image,png);assert.equal(image.o.series[2].data[1].itemStyle.color.image,png);assert.equal(image.o.series[2].data[1].itemStyle.opacity,0.4);assert.equal(image.o.series.find(s=>s.id==='brush-series-2').data[1].itemStyle.color.image,png);
 const gradient=await make({type:'gradient',colors:['#123456'],opacity:0.4});assert.equal(gradient.o.series[0].lineStyle.color.global,true);assert.equal(gradient.o.series[1].areaStyle.color.global,true);assert.equal(gradient.o.series[1].lineStyle.color,'#112233');assert.ok(gradient.o.series[2].data[1].itemStyle.color.colorStops.every(s=>s.color==='rgba(0,0,0,0)'));assert.equal(gradient.o.series.find(s=>s.id==='brush-series-1').areaStyle.color.colorStops[0].color,gradient.o.series[1].areaStyle.color.colorStops[0].color);
 const implicit=await make({colors:['#123456'],opacity:0.4});assert.equal(implicit.o.series[0].lineStyle.color.global,true);assert.equal(implicit.o.series[1].areaStyle.color.global,true);assert.equal(implicit.o.series[2].data[1].itemStyle.color,'#123456');assert.equal(implicit.m.presentation!.fill!.kind,'solid');
});


test('embedded brush overrides authored main bounds and applies explicit main range width over selection_span',async()=>{
 const cfg={graph_span:'1h',experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{selection_span:'10min',apex_config:{xaxis:{range:1800000}}}},m=await new DataPipeline(yaml({...cfg,apex_config:{xaxis:{min:0,max:100,range:1200000}}})).update(fake(),end),o:any=toECharts(m);assert.equal(o.xAxis[0].min,m.end-1800000);assert.equal(o.xAxis[0].max,m.end);assert.equal(o.xAxis[1].min,m.end-1800000);assert.equal(o.dataZoom[0].startValue,m.end-1200000);assert.equal(o.dataZoom[0].endValue,m.end);assert.equal(o.dataZoom[1].minValueSpan,1200000);assert.equal(o.dataZoom[1].maxValueSpan,1200000);assert.equal(m.brush!.selectionSpan,600000);assert.equal(m.presentation!.x!.min,0);assert.deepEqual(o.series[0].data,m.series[0].points);assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{xaxis:{range:2400000}}})),/exceeds independent brush domain/);
 const ordinary=await new DataPipeline(yaml({...cfg,brush:{selection_span:'10min'},apex_config:{xaxis:{min:0,max:100}}})).update(fake(),end),v:any=toECharts(ordinary);assert.equal(v.xAxis[0].min,ordinary.start);assert.equal(v.xAxis[0].max,ordinary.end);assert.equal(v.dataZoom[0].startValue,ordinary.end-600000);assert.equal(v.dataZoom[0].minValueSpan,undefined);
});


test('embedded structured brush keeps independent tuple types, membership, styles and selection window',async()=>{
 const cases=[['candlestick',[20,100,10,40]],['boxPlot',[10,20,30,40,100]],['rangeBar',[10,100]],['rangeArea',[10,100]],['bubble',[10,10000]]] as const;
 for(const [kind,tuple] of cases){const rows='return [[start.getTime()+60000,'+JSON.stringify(tuple)+'],[end.getTime(),'+JSON.stringify(tuple)+']];',cfg={graph_span:'1h',experimental:{brush:true},series:[{entity:id,data_generator:rows,show:{in_brush:true}},{entity:id,data_generator:rows,show:{in_chart:false,in_brush:true}}],apex_config:{chart:{type:kind}},brush:{selection_span:'15min',apex_config:{chart:{type:kind},yaxis:{min:1,max:150}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m),main=o.series[0],overview=o.series.filter(s=>s.id.startsWith('brush-'));assert.equal(overview.length,2);assert.equal(main.data[0].length,tuple.length+1);for(const s of overview){assert.equal(s.xAxisIndex,1);assert.equal(s.yAxisIndex,1);assert.equal(s.data[0].length,tuple.length+1);assert.equal(s.silent,true);assert.equal(s.tooltip.show,false);}assert.deepEqual(m.brush!.series[1].structuredPoints![0][1],tuple);assert.equal(o.yAxis[1].min,1);assert.equal(o.yAxis[1].max,150);assert.equal(o.dataZoom[0].startValue,m.end!-900000);assert.equal(o.dataZoom[0].filterMode,'none');const hidden:any=toECharts(m,undefined,undefined,undefined,{'series-0':false});assert.deepEqual(hidden.series.filter(s=>s.id.startsWith('brush-')).map(s=>s.data),overview.map(s=>s.data));assert.throws(()=>new DataPipeline(yaml({...cfg,brush:{apex_config:{chart:{type:kind==='bubble'?'candlestick':'bubble'}}}})),/shared series require matching/);}
 const cfg={graph_span:'1h',experimental:{brush:true},series:[{entity:id,data_generator:'return [[start.getTime(),1],[end.getTime(),2]];'},{entity:id,show:{in_chart:false,in_brush:true},data_generator:'return [[start.getTime(),[2,9,1,7]],[end.getTime(),[3,12,2,8]]];'}],brush:{apex_config:{chart:{type:'candlestick'},plotOptions:{candlestick:{colors:{upward:'#123456'}}}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m);assert.equal(o.series[0].type,'line');assert.equal(o.series[1].type,'candlestick');assert.deepEqual(o.series[1].data[0].slice(1),[2,7,1,9]);assert.equal(o.series[1].itemStyle.color,'#123456');assert.equal(m.series[0].structuredPoints,undefined);
 const negative={...cfg,series:[cfg.series[0],{...cfg.series[1],data_generator:'return [[start.getTime(),[2,9,-1,7]]];'}],brush:{apex_config:{chart:{type:'candlestick'},yaxis:{logarithmic:true}}}};await assert.rejects(new DataPipeline(yaml(negative)).update(fake(),end),/Logarithmic brush axis requires positive values/);
});


test('linked target explicit range follows selected max over retained history and restores independent bounds',async()=>{
 const lo=start.getTime(),hi=end.getTime(),target=await new DataPipeline(yaml({apex_config:{chart:{id:'range-linked-target',zoom:{enabled:true}},xaxis:{range:900000}}})).update(fake(),end),source=await new DataPipeline(yaml({apex_config:{chart:{id:'range-linked-source',brush:{enabled:true,target:'range-linked-target'},selection:{enabled:true,xaxis:{min:lo+1200000,max:lo+1500000}}}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 function engine(){const handlers=new Map(),options:any[]=[];return {handlers,options,setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}};}
 const te=engine(),se=engine(),tr=new EChartsRenderer(te),sr=new EChartsRenderer(se),z=()=>te.options.filter(o=>o.dataZoom).at(-1).dataZoom[0];try{tr.render(target);sr.render(source);assert.equal(z().startValue,lo+600000);assert.equal(z().endValue,lo+1500000);assert.equal(z().minValueSpan,900000);assert.deepEqual(te.options.at(-1).xAxis,{min:target.start,max:target.end});tr.render(target);assert.equal(z().startValue,lo+600000);assert.equal(z().zoomLock,true);assert.equal(te.options.filter(o=>o.series).at(-1).xAxis.min,target.start);se.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[lo+60000,lo+300000]}]});assert.equal(z().startValue,target.start);assert.equal(z().endValue,lo+300000);assert.equal(z().minValueSpan,lo+300000-target.start!);sr.dispose();assert.equal(te.options.filter(o=>o.series).at(-1).xAxis.min,hi-900000);assert.equal(z().zoomLock,undefined);}finally{sr.dispose();tr.dispose();}
});

test('typed embedded overview preserves absolute selection on new tuple history and resets at trailing edge',async()=>{
 const p=new DataPipeline(yaml({graph_span:'1h',experimental:{brush:true},series:[{entity:id,show:{in_brush:true},data_generator:'return [[start.getTime()+60000,[1,9]],[end.getTime(),[2,12]]];'}],apex_config:{chart:{type:'rangeArea'}},brush:{selection_span:'15min',apex_config:{chart:{type:'rangeArea'}}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');let option:any;const e:any={setOption(v:any){option=v},getOption(){return option},resize(){},dispose(){}},r=new EChartsRenderer(e);try{r.render(m);const min=m.start!+900000,max=m.start!+1800000;option.dataZoom[0].startValue=min;option.dataZoom[0].endValue=max;const next=await p.update(fake(),new Date(end.getTime()+60000));r.render(next);assert.equal(option.dataZoom[0].startValue,min);assert.equal(option.dataZoom[0].endValue,max);assert.equal(option.xAxis[1].max,next.end);assert.deepEqual(option.series[1].data.at(-1),[next.end,2,12]);assert.deepEqual(next.brush!.series[0].structuredPoints!.at(-1),[next.end,[2,12]]);option.dataZoom[0].startValue=next.end!-900000;option.dataZoom[0].endValue=next.end;const last=await p.update(fake(),new Date(end.getTime()+120000));r.render(last);assert.equal(option.dataZoom[0].endValue,last.end);assert.equal(option.dataZoom[0].startValue,last.end!-900000);}finally{r.dispose();}
});


test('scalar multi-axis X autoscale uses independent inclusive ranges and native bound precedence',async()=>{
 const lo=start.getTime(),rows=(a:number,b:number,c:number)=>'return [[start.getTime()+60000,'+a+'],[start.getTime()+180000,'+b+'],[end.getTime(),'+c+']];',series=[{entity:id,name:'First',data_generator:rows(1,7,90)},{entity:id,name:'Second',data_generator:rows(1000,2000,9000)},{entity:id,name:'Third',data_generator:rows(2,8,120)}],cfg={series,apex_config:{chart:{zoom:{enabled:true,type:'x',autoScaleYaxis:true}},yaxis:[{seriesName:['First','Third']},{seriesName:'Second',min:500}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const handlers=new Map(),options:any[]=[];let current:any;const e:any={setOption(v:any){options.push(v);current={...current,...v}},getOption(){return current},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}},r=new EChartsRenderer(e);try{r.render(m);assert.deepEqual(options.at(-1).yAxis,[{min:1,max:120},{min:500,max:9000}]);assert.equal(options[0].dataZoom[0].filterMode,'none');current.dataZoom=[{id:'opencharts-zoom-x',startValue:lo+60000,endValue:lo+240000}];handlers.get('datazoom')({startValue:lo+60000,endValue:lo+240000});assert.deepEqual(options.at(-1).yAxis,[{min:1,max:8},{min:500,max:2000}]);handlers.get('legendselectchanged')({selected:{'series-2':false}});assert.deepEqual(options.filter(v=>v.yAxis?.[0]?.min!==undefined).at(-1).yAxis,[{min:1,max:7},{min:500,max:2000}]);assert.deepEqual(options[0].series[1].data,m.series[1].points);}
 finally{r.dispose();}
 const native=await new DataPipeline(yaml({series:series.map((s,i)=>({...s,yaxis_id:i===1?'second':'first'})),yaxis:[{id:'first',min:'~0',max:'auto',align_to:10},{id:'second',min:500,max:'auto'}],apex_config:{chart:{zoom:{enabled:true,type:'x',autoScaleYaxis:true}}}})).update(fake(),end);assert.equal(native.axes[0].min,0);assert.equal(native.axes[0].max,120);assert.equal(native.axes[1].min,500);assert.equal(native.axes[1].max,9000);assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,chart:{zoom:{enabled:true,type:'xy'}}}})),/multiple/);
});

test('fixed multi-axis selection projects the shared linear gesture onto independent Y domains',async()=>{
 const rows='return [[start.getTime()+60000,20],[end.getTime(),80]];',series=[{entity:id,name:'First',data_generator:rows},{entity:id,name:'Second',data_generator:rows}],axes=[{seriesName:'First',min:0,max:100},{seriesName:'Second',min:-200,max:200}],cfg={series,apex_config:{chart:{selection:{enabled:true,type:'xy'},events:{selection:'EVAL:function(c,r){globalThis.__ocMultiSelection=r}'}},yaxis:axes}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const handlers=new Map(),e:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}},r=new EChartsRenderer(e),x=[start.getTime()+60000,start.getTime()+180000];
 try{r.render(m);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[x,[25,75]]}]});assert.deepEqual((globalThis as any).__ocMultiSelection,{xaxis:{min:x[0],max:x[1]},yaxis:[{min:25,max:75},{min:-100,max:100}]});assert.deepEqual(m.axes.map(a=>[a.min,a.max]),[[0,100],[-200,200]]);}
 finally{r.dispose();delete (globalThis as any).__ocMultiSelection;}
 const auto=await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:[{seriesName:'First'},{seriesName:'Second'}]}})).update(fake(),end),native:any={...e,getModel(){return {getComponent(type:string,index:number){return {axis:{scale:{getExtent(){return type==='xAxis'?x:index===0?[0,100]:[-200,200];}}}};}};}},rr=new EChartsRenderer(native);
 try{rr.render(auto);handlers.get('brushEnd')({areas:[{brushType:'lineY',coordRange:[25,75]}]});assert.deepEqual((globalThis as any).__ocMultiSelection,{xaxis:{min:x[0],max:x[1]},yaxis:[{min:25,max:75},{min:-100,max:100}]});}
 finally{rr.dispose();delete (globalThis as any).__ocMultiSelection;}
 const ha=await new DataPipeline(yaml({...cfg,series:series.map((s,i)=>({...s,yaxis_id:i?'b':'a'})),yaxis:[{id:'a',min:'~0',max:'auto',align_to:10},{id:'b',min:-200,max:200}],apex_config:{chart:cfg.apex_config.chart}})).update(fake(),end);assert.deepEqual(ha.axes.map(a=>[a.min,a.max]),[[0,80],[-200,200]]);
 await assert.rejects(new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:[{seriesName:['First','Second'],min:0,max:100},{min:0,max:10}]}})).update(fake(),end),/unmapped/);
 assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:[axes[0],{...axes[1],reversed:true}]}})),/multiple/);
});
test('signed raw ordinal totals do not require a corner flip when authored radius is zero',async()=>{
 const rows=(v:number[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',cfg={stacked:true,series:[{entity:id,type:'column',data_generator:rows([-8,-2])},{entity:id,type:'column',data_generator:rows([-4,-6])}],apex_config:{chart:{stackType:'100%'},yaxis:{min:-150,max:250},plotOptions:{bar:{borderRadius:0,borderRadiusApplication:'end',borderRadiusWhenStacked:'last',dataLabels:{total:{enabled:true}}}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].markPoint,undefined);assert.deepEqual(o.series[1].markPoint.data.map(d=>d.value),[-12,-8]);assert.ok(o.series.every(s=>s.data.every(d=>!d.itemStyle?.borderRadius||d.itemStyle.borderRadius.every?.(v=>v===0))));
 assert.deepEqual(m.series.map(s=>s.points.slice(0,2).map(p=>p[1])),[[-8,-2],[-4,-6]]);
});

test('responsive range area and range bar reuse the same validated low/high tuples',async()=>{
 const rows='return [[start.getTime()+60000,[1,7]],[start.getTime()+180000,[2,9]],[end.getTime(),[3,8]]];',cfg={chart_type:'line',series:[{entity:id,data_generator:rows}],apex_config:{chart:{type:'rangeArea'},responsive:[{breakpoint:600,options:{chart:{type:'rangeBar'},plotOptions:{bar:{columnWidth:'50%'}}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{responsiveModel}=await import('../src/adapters/echarts'),small=responsiveModel(m,400),wide=responsiveModel(m,600);
 assert.equal(small.presentation!.engineType,'rangeBar');assert.equal(small.series[0].structuredPoints,m.series[0].structuredPoints);assert.equal(small.series[0].points,m.series[0].points);assert.equal(wide,m);assert.equal(wide.presentation!.engineType,'rangeArea');
 const a:any=toECharts(m),b:any=toECharts(small);assert.equal(a.series[0].type,'custom');assert.equal(b.series[0].type,'custom');assert.deepEqual(a.series[0].data,b.series[0].data);assert.deepEqual(small.series[0].structuredPoints!.slice(0,2).map(p=>p[1]),[[1,7],[2,9]]);
 const reverse=await new DataPipeline(yaml({...cfg,apex_config:{chart:{type:'rangeBar'},responsive:[{breakpoint:600,options:{chart:{type:'rangeArea'}}}]}})).update(fake(),end);assert.equal(responsiveModel(reverse,400).presentation!.engineType,'rangeArea');
 for(const type of ['bubble','candlestick','boxPlot','line'])assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,responsive:[{breakpoint:600,options:{chart:{type}}}]}})),/responsive data shape or chart type/);
});

test('fixed multi-axis XY zoom projects each range and honors independent callback overrides',async()=>{
 const rows='return [[start.getTime()+60000,20],[end.getTime(),80]];',cfg={series:[{entity:id,name:'First',data_generator:rows},{entity:id,name:'Second',data_generator:rows}],apex_config:{chart:{zoom:{enabled:true,type:'xy',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{beforeZoom:'EVAL:function(c,r){globalThis.__ocBeforeMulti=r;return {yaxis:[{min:30,max:60},{min:-80,max:120}]}}',zoomed:'EVAL:function(c,r){globalThis.__ocAfterMulti=r}'}},yaxis:[{seriesName:'First',min:0,max:100},{seriesName:'Second',min:-200,max:200}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),actions:any[]=[],x=[start.getTime()+60000,start.getTime()+180000];let current:any={};
 const native:any={setOption(v:any){current={...current,...v};},getOption(){return current;},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a);}};
 const r=new EChartsRenderer(native);try{r.render(m);assert.deepEqual(current.dataZoom.filter(z=>z.type==='inside').map(z=>z.id),['opencharts-zoom-x','opencharts-zoom-y','opencharts-zoom-y-1']);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[x,[25,75]]}]});assert.deepEqual((globalThis as any).__ocBeforeMulti.yaxis,[{min:25,max:75},{min:-100,max:100}]);assert.deepEqual((globalThis as any).__ocAfterMulti.yaxis,[{min:30,max:60},{min:-80,max:120}]);assert.deepEqual(actions.at(-1).batch.slice(1).map(z=>[z.startValue,z.endValue]),[[30,60],[-80,120]]);}
 finally{r.dispose();delete (globalThis as any).__ocBeforeMulti;delete (globalThis as any).__ocAfterMulti;}
});

test('signed percentage totals retain global ordinal denominator and separate group endpoints',async()=>{
 const rows=(v:number[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',series=[{entity:id,name:'A',type:'column',stack_group:'one',extend_to:false,data_generator:rows([8,-8])},{entity:id,name:'B',type:'column',stack_group:'one',extend_to:false,data_generator:rows([-4,-4])},{entity:id,name:'C',type:'column',stack_group:'two',extend_to:false,data_generator:rows([4,-8])}],cfg={stacked:true,series,apex_config:{chart:{stackType:'100%'},yaxis:{min:-150,max:250},plotOptions:{bar:{dataLabels:{total:{enabled:true}}}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m);
 assert.equal(o.series[0].stack,o.series[1].stack);assert.notEqual(o.series[0].stack,o.series[2].stack);assert.deepEqual(o.series.map(s=>s.data.map(d=>Array.isArray(d)?d[1]:d.value[1])),[[100,40],[-50,20],[50,40]]);
 assert.deepEqual(o.series[2].markPoint.data.map(d=>[d.value,d.coord[1]]),[[8,100],[-20,40]]);assert.equal(o.series[0].markPoint,undefined);assert.equal(o.series[1].markPoint,undefined);
 const horizontal:any=toECharts(await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,plotOptions:{bar:{horizontal:true,dataLabels:{total:{enabled:true}}}}}})).update(fake(),end));assert.equal(horizontal.series[2].markPoint.data[0].coord[0],100);assert.equal(horizontal.series[2].markPoint.data[0].label.position,'right');
 const multi=await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:[{seriesName:['A','B'],min:-100,max:200},{seriesName:'C',min:-200,max:400}]}})).update(fake(),end),v:any=toECharts(multi);assert.deepEqual(v.series.map(s=>s.yAxisIndex),[0,0,1]);assert.deepEqual(v.series[2].markPoint.data.map(d=>[d.value,d.coord[1]]),[[8,200],[-20,40]]);
 const implicit:any=toECharts(await new DataPipeline(yaml({...cfg,series:series.map(({stack_group,...s})=>s),apex_config:{...cfg.apex_config,yaxis:[{seriesName:['A','B'],min:-100,max:200},{seriesName:'C',min:-200,max:400}]}})).update(fake(),end));assert.equal(implicit.series[0].stack,implicit.series[1].stack);assert.notEqual(implicit.series[1].stack,implicit.series[2].stack);assert.deepEqual(implicit.series[2].markPoint.data.map(d=>[d.value,d.coord[1]]),[[8,200],[-20,40]]);
 const hidden:any=toECharts(multi,undefined,undefined,undefined,{'series-2':false});assert.equal(hidden.series[2].markPoint,undefined);assert.equal(hidden.series[1].markPoint.data[0].value,4);assert.deepEqual(multi.series.map(s=>s.points[0][1]),[8,-4,4]);
 await assert.rejects(new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:{min:-150,max:250,reversed:true}}})).update(fake(),end),/Signed percentage stacks/);
});

test('responsive parser variants project one raw generator refresh without changing desktop rows',async()=>{
 const rows='globalThis.__ocParserRuns=(globalThis.__ocParserRuns||0)+1;return [{at:start.getTime()+60000,value:2,other:20},{at:end.getTime(),value:8,other:80}];',cfg={series:[{entity:id,extend_to:false,data_generator:rows}],apex_config:{parsing:{x:'at',y:'value'},responsive:[{breakpoint:600,options:{parsing:{y:'other'}}}]}},p=new DataPipeline(yaml(cfg)),{responsiveModel}=await import('../src/adapters/echarts');
 try{const m=await p.update(fake(),end),small=responsiveModel(m,400);assert.equal((globalThis as any).__ocParserRuns,1);assert.deepEqual(m.series[0].points.map(q=>q[1]),[2,8]);assert.deepEqual(small.series[0].points.map(q=>q[1]),[20,80]);assert.equal(responsiveModel(m,600),m);assert.equal(small.series[0].id,m.series[0].id);assert.deepEqual((toECharts(small) as any).series[0].data,small.series[0].points);await p.update(fake(),new Date(end.getTime()+60000));assert.equal((globalThis as any).__ocParserRuns,2);}
 finally{delete (globalThis as any).__ocParserRuns;}
 const invalid={...cfg,apex_config:{...cfg.apex_config,responsive:[{breakpoint:600,options:{parsing:{y:'missing'}}}]}};await assert.rejects(new DataPipeline(yaml(invalid)).update(fake(),end),/Missing parsing field/);
 assert.throws(()=>new DataPipeline(yaml({...cfg,series:[{...cfg.series[0],extend_to:'end'}]})),/responsive data shape or parsing/);
});
test('responsive root type preserves explicit native combo series and history',async()=>{
 const rows='return [[start.getTime()+60000,2],[end.getTime(),8]];',cfg={series:[{entity:id,type:'line',data_generator:rows},{entity:id,type:'area',data_generator:rows},{entity:id,type:'column',data_generator:rows}],apex_config:{responsive:[{breakpoint:600,options:{chart:{type:'bar'},plotOptions:{bar:{columnWidth:'50%'}}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{responsiveModel}=await import('../src/adapters/echarts'),small=responsiveModel(m,400),o:any=toECharts(small);
 assert.deepEqual(small.series.map(s=>s.kind),['line','area','column']);assert.deepEqual(o.series.map(s=>s.type),['line','line','bar']);assert.ok(o.series[1].areaStyle);assert.equal(o.series[2].barWidth,'50%');assert.ok(small.series.every((s,i)=>s.points===m.series[i].points));assert.equal(responsiveModel(m,600),m);
});

test('singleton authored seriesName arrays select modern mapping rather than legacy positional links',async()=>{
 const rows='return [[start.getTime()+60000,20],[end.getTime(),80]];',series=[{entity:id,name:'First',data_generator:rows},{entity:id,name:'Second',data_generator:rows}],make=(name:any)=>new DataPipeline(yaml({series,apex_config:{yaxis:[{seriesName:name,min:0,max:100},{min:-200,max:200}]}})),modern=await make(['Second']).update(fake(),end),legacy=await make('Second').update(fake(),end);
 assert.deepEqual(modern.series.map(s=>s.axis),['legacy-1','legacy-0']);assert.deepEqual(legacy.series.map(s=>s.axis),['legacy-1','legacy-1']);assert.equal(modern.axes[0].seriesNamesExplicitArray,true);
});
test('multi-axis native HA bounds and raw auto ranges can use independent Y gesture and reset',async()=>{
 const rows=(v:number[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',series=[{entity:id,name:'First',yaxis_id:'a',extend_to:false,data_generator:rows([20,80])},{entity:id,name:'Second',yaxis_id:'b',extend_to:false,data_generator:rows([-120,160])}],cfg={series,yaxis:[{id:'a',min:'~0',max:'auto',align_to:10},{id:'b',min:'auto',max:'auto'}],apex_config:{chart:{zoom:{enabled:true,type:'y',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{beforeResetZoom:'EVAL:function(c,r){globalThis.__ocResetMulti=r;return {yaxis:[{min:10,max:70},{min:-80,max:80}]}}'}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),actions:any[]=[],current:any={};
 const native:any={setOption(v:any){Object.assign(current,v)},getOption(){return current;},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a);}};
 const r=new EChartsRenderer(native);try{r.render(m);r.zoom('reset');assert.deepEqual((globalThis as any).__ocResetMulti.yaxis,[{min:0,max:80},{min:-120,max:160}]);assert.deepEqual(actions.at(-1).batch.filter(q=>q.dataZoomId!=='opencharts-zoom-x').map(q=>[q.startValue,q.endValue]),[[10,70],[-80,80]]);}
 finally{r.dispose();delete (globalThis as any).__ocResetMulti;}
});

test('responsive explicit parsing can change scalar and structured source dimensions without coercion',async()=>{
 const rows='return [{at:start.getTime()+60000,value:2,lo:1,hi:7,o:2,h:9,l:1,c:8},{at:end.getTime(),value:8,lo:3,hi:9,o:8,h:10,l:5,c:6}];',cfg={chart_type:'line',series:[{entity:id,extend_to:false,data_generator:rows}],apex_config:{parsing:{x:'at',y:'value'},responsive:[{breakpoint:800,options:{chart:{type:'rangeArea'},parsing:{y:['lo','hi']}}},{breakpoint:400,options:{chart:{type:'candlestick'},parsing:{y:['o','h','l','c']}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{responsiveModel}=await import('../src/adapters/echarts'),range=responsiveModel(m,600),ohlc=responsiveModel(m,399);
 assert.deepEqual(m.series[0].points.map(q=>q[1]),[2,8]);assert.deepEqual(range.series[0].structuredPoints!.map(q=>q[1]),[[1,7],[3,9]]);assert.deepEqual(ohlc.series[0].structuredPoints!.map(q=>q[1]),[[2,9,1,8],[8,10,5,6]]);assert.equal((toECharts(ohlc) as any).series[0].type,'candlestick');assert.equal(responsiveModel(m,800),m);assert.equal(m.series[0].structuredPoints,undefined);
 const tuples={...cfg,series:[{...cfg.series[0],data_generator:'return [[start.getTime()+60000,2],[end.getTime(),8]];'}]};await assert.rejects(new DataPipeline(yaml(tuples)).update(fake(),end),/unformatted raw records/);
 const reverse={...cfg,apex_config:{chart:{type:'rangeArea'},parsing:{x:'at',y:['lo','hi']},responsive:[{breakpoint:600,options:{chart:{type:'line'},parsing:{y:'value'}}}]}},rev=await new DataPipeline(yaml(reverse)).update(fake(),end);assert.equal(responsiveModel(rev,400).series[0].structuredPoints,undefined);assert.deepEqual(responsiveModel(rev,400).series[0].points.map(q=>q[1]),[2,8]);assert.deepEqual(rev.series[0].structuredPoints!.map(q=>q[1]),[[1,7],[3,9]]);
});


test('fixed positive log selection reports raw linear gesture ratios rather than native logarithmic values',async()=>{
 const rows='return [[start.getTime()+60000,1],[start.getTime()+120000,10],[end.getTime(),1000]];',cfg={series:[{entity:id,data_generator:rows}],apex_config:{chart:{selection:{enabled:true,type:'xy'},events:{selection:'EVAL:function(c,r){globalThis.__ocLogGesture=r}'}},yaxis:{logarithmic:true,min:1,max:1000}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),native:any={setOption(){},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}},r=new EChartsRenderer(native),x=[start.getTime()+60000,start.getTime()+180000];
 try{r.render(m);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[x,[Math.pow(1000,.25),Math.pow(1000,.75)]]}]});const q=(globalThis as any).__ocLogGesture;assert.deepEqual(q.xaxis,{min:x[0],max:x[1]});assert.ok(Math.abs(q.yaxis[0].min-250.75)<1e-8&&Math.abs(q.yaxis[0].max-750.25)<1e-8);assert.equal(m.axes[0].log,true);}
 finally{r.dispose();delete (globalThis as any).__ocLogGesture;}
 const small=await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:{logarithmic:true,min:1,max:5}}})).update(fake(),end);assert.equal((toECharts(small) as any).yAxis[0].type,'value');
});

test('fixed positive log rectangle zoom applies raw ratio and callback array overrides, reset restores full bounds',async()=>{
 const cfg={series:[{entity:id,data_generator:'return [[start.getTime()+60000,1],[end.getTime(),1000]];'}],apex_config:{chart:{zoom:{enabled:true,type:'xy',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{beforeZoom:'EVAL:function(c,r){globalThis.__ocLogBefore=r;return {yaxis:[{min:250,max:254}]}}',zoomed:'EVAL:function(c,r){globalThis.__ocLogAfter=r}'}},yaxis:{logarithmic:true,min:1,max:1000}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),actions:any[]=[],current:any={};const native:any={setOption(v:any){Object.assign(current,v)},getOption(){return current},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a);}};
 const r=new EChartsRenderer(native);try{r.render(m);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,start.getTime()+180000],[Math.pow(1000,.25),Math.pow(1000,.75)]]}]});const q=(globalThis as any).__ocLogBefore;assert.ok(Math.abs(q.yaxis[0].min-250.75)<1e-8&&Math.abs(q.yaxis[0].max-750.25)<1e-8);assert.deepEqual((globalThis as any).__ocLogAfter.yaxis,[{min:250,max:254}]);assert.equal(current.yAxis[0].type,'value');assert.deepEqual(actions.at(-1).batch.at(-1),{dataZoomId:'opencharts-zoom-y',startValue:250,endValue:254});r.zoom('reset');assert.deepEqual((globalThis as any).__ocLogAfter.yaxis,[{min:1,max:1000}]);assert.equal(current.yAxis[0].type,'log');}
 finally{r.dispose();delete (globalThis as any).__ocLogBefore;delete (globalThis as any).__ocLogAfter;}
});

test('horizontal range selection and linked targets use endpoint values rather than ordinal time rows',async()=>{
 const rows='return [[start.getTime()+60000,[10,30]],[end.getTime(),[40,90]]];',cfg={series:[{entity:id,data_generator:rows}],apex_config:{chart:{type:'rangeBar'},plotOptions:{bar:{horizontal:true}},yaxis:{min:0,max:100}}},source=await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,chart:{type:'rangeBar',id:'horizontal-source',brush:{enabled:true,target:'horizontal-target'},selection:{enabled:true,xaxis:{min:20,max:80}}}}})).update(fake(),end),target=await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,chart:{type:'rangeBar',id:'horizontal-target'}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const engine=()=>{const options:any[]=[],handlers=new Map();return {options,handlers,setOption(o:any){options.push(o)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}}};const se=engine(),te=engine(),sr=new EChartsRenderer(se),tr=new EChartsRenderer(te);
 try{tr.render(target);sr.render(source);const q:any=te.options.at(-1);assert.deepEqual([q.dataZoom[0].startValue,q.dataZoom[0].endValue],[20,80]);assert.equal(q.dataZoom[0].xAxisIndex,0);const raw=te.options[0].series[0].data;assert.deepEqual(raw.map(d=>d.slice(1,3)),[[10,30],[40,90]]);se.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[35,65]}]});assert.deepEqual([te.options.at(-1).dataZoom[0].startValue,te.options.at(-1).dataZoom[0].endValue],[35,65]);sr.dispose();assert.equal(te.options.at(-1).xAxis.min,0);assert.equal(te.options.at(-1).xAxis.max,100);}
 finally{sr.dispose();tr.dispose();}
 const selected=await new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,chart:{type:'rangeBar',selection:{enabled:true,type:'x'},events:{selection:'EVAL:function(c,r){globalThis.__ocHorizontalSelection=r}'}}}})).update(fake(),end),n=engine(),r=new EChartsRenderer(n);try{r.render(selected);n.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[20,40]}]});assert.deepEqual((globalThis as any).__ocHorizontalSelection,{xaxis:{min:20,max:40},yaxis:null});}finally{r.dispose();delete (globalThis as any).__ocHorizontalSelection;}
 assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,yaxis:{},chart:{type:'rangeBar',selection:{enabled:true}}}})),/Structured chart|horizontal/);
});

test('structured window autoscale preserves native fixed soft and aligned history endpoints independently',async()=>{
 const rows=(v:number[][])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',cfg={series:[{entity:id,name:'First',yaxis_id:'a',extend_to:false,data_generator:rows([[11,30],[20,90]])},{entity:id,name:'Second',yaxis_id:'b',extend_to:false,data_generator:rows([[120,250],[510,940]])}],yaxis:[{id:'a',min:'~5',max:'auto'},{id:'b',min:100,max:'auto',align_to:100}],apex_config:{chart:{type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),options:any[]=[],r=new EChartsRenderer({setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 assert.deepEqual(m.axes.map(a=>[a.min,a.max,a.linkedAutoMin,a.linkedAutoMax]),[[5,undefined,false,true],[100,1000,false,false]]);
 try{r.render(m);assert.deepEqual(options.at(-1).yAxis,[{min:5,max:90},{min:100,max:1000}]);const raw=options[0].series.map((s:any)=>s.data);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(options.at(-1).yAxis,[{min:5,max:30},{min:100,max:1000}]);r.zoom('reset');assert.deepEqual(options.at(-1).yAxis,[{min:5,max:90},{min:100,max:1000}]);assert.deepEqual(options[0].series.map((s:any)=>s.data),raw);}finally{r.dispose();}
});

test('datetime full X group and independent fixed Y decoration axes preserve native offsets and tick provider',async()=>{
 const cfg={series:[{entity:id,name:'First'},{entity:id,name:'Second'},{entity:id,name:'Third'}],apex_config:{xaxis:{offsetX:12,offsetY:-4,title:{text:'Shifted time'},axisTicks:{show:true,color:'#123abc'}},yaxis:[{seriesName:'First',min:0,max:10,stepSize:5,axisTicks:{show:true,offsetX:3}},{seriesName:'Second',min:0,max:100,stepSize:50,axisBorder:{show:true,offsetX:4},axisTicks:{show:true,offsetY:2}},{seriesName:'Third',min:0,max:20,stepSize:10,opposite:true,floating:true,axisBorder:{show:true,offsetX:2},axisTicks:{show:true,offsetX:2}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),lo=m.start!,hi=m.end!,o:any=toECharts(m,undefined,undefined,undefined,undefined,undefined,(axis,i)=>axis==='x'?[lo,(lo+hi)/2,hi]:i===0?[0,5,10]:i===1?[0,50,100]:[0,10,20]),r={x:100,y:30,width:400,height:200},coord=(max:number)=>({coord:([x,y])=>[100+400*(x-lo)/(hi-lo),230-200*y/max]});
 assert.equal(o.xAxis.axisLabel.show,false);assert.equal(o.xAxis.name,'');assert.equal(o.yAxis[1].axisTick.show,false);const first=o.series.find(s=>s.id==='opencharts-axis-offsets'),second=o.series.find(s=>s.id==='opencharts-y1-axis-offsets'),third=o.series.find(s=>s.id==='opencharts-y2-axis-offsets');assert.equal(second.yAxisIndex,1);assert.equal(third.yAxisIndex,2);const a=first.renderItem({coordSys:r},coord(10)).children;assert.ok(a.some(c=>c.type==='text'&&c.style.text==='Shifted time'));const v=second.renderItem({coordSys:r},coord(100)).children;assert.equal(v[0].shape.x1,100-o.yAxis[1].offset+4);assert.deepEqual(v.slice(1).map(c=>c.shape.y1),[232,132,32]);const w=third.renderItem({coordSys:r},coord(20)).children;assert.equal(w[0].shape.x1,500+o.yAxis[2].offset+2);assert.equal(w[1].shape.x2-w[1].shape.x1,6);assert.deepEqual(o.series.slice(0,3).map(s=>s.data),m.series.map(s=>s.points));
});

test('raw automatic log gesture bounds and initial small-range fallback preserve linear rectangle fractions',async()=>{
 const make=(values:number[])=>new DataPipeline(yaml({series:[{entity:id,extend_to:false,data_generator:'return '+JSON.stringify(values)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);'}],apex_config:{chart:{selection:{enabled:true,type:'y'},events:{selection:'EVAL:function(c,r){globalThis.__ocRawLog=r}'}},yaxis:{logarithmic:true}}})),{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const [values,coords,want,type] of [[[2,1002],[2*Math.pow(501,.25),2*Math.pow(501,.75)],[252,752],'log'],[[2,6],[3,5],[3,5],'value']] as [number[],number[],number[],string][]){const m=await make(values).update(fake(),end),o:any=toECharts(m),handlers=new Map(),native:any={setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}},r=new EChartsRenderer(native);try{assert.equal(o.yAxis[0].type,type);r.render(m);handlers.get('brushEnd')({areas:[{brushType:'lineY',coordRange:coords}]});const q=(globalThis as any).__ocRawLog;assert.ok(Math.abs(q.yaxis[0].min-want[0])<1e-8&&Math.abs(q.yaxis[0].max-want[1])<1e-8);assert.ok(q.xaxis.max>q.xaxis.min);}finally{r.dispose();delete (globalThis as any).__ocRawLog;}}
});

test('range-colored bar gradient and pattern use last matching source color before paint',async()=>{
 const series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:'return [[start.getTime()+60000,4],[end.getTime(),8]];'}],bar={colors:{ranges:[{from:0,to:10,color:'#f00'},{from:3,to:5,color:'#00f'}]}},make=async(fill:any)=>{const m=await new DataPipeline(yaml({series,apex_config:{plotOptions:{bar},fill}})).update(fake(),end);return {m,o:toECharts(m) as any};};
 const a=await make({type:'gradient',gradient:{inverseColors:false,opacityFrom:1,opacityTo:1}}),d=a.o.series[0].data;assert.equal(d[0].itemStyle.color.colorStops[0].color,'rgba(0,0,255,1)');assert.equal(d[1].itemStyle.color.colorStops[0].color,'rgba(255,0,0,1)');assert.deepEqual(d.map(v=>v.value),a.m.series[0].points);
 const p=await make({type:'pattern',opacity:1,pattern:{style:'verticalLines'}});assert.equal(p.o.series[0].data[0].itemStyle.decal.color,'rgba(0,0,255,1)');assert.equal(p.o.series[0].data[1].itemStyle.decal.color,'rgba(255,0,0,1)');assert.deepEqual(p.o.series[0].data.map(v=>v.value),p.m.series[0].points);
});

test('distributed complex bar paints use point ordinals and range override',async()=>{
 const series=[{entity:id,type:'column',extend_to:false,data_generator:'return [[start.getTime()+60000,4],[start.getTime()+120000,8],[end.getTime(),12]];'}],apex_config={chart:{type:'bar'},colors:['#f00','#0f0','#00f'],plotOptions:{bar:{distributed:true,colors:{ranges:[{from:7,to:9,color:'#ffff00'}]}}},fill:{type:'gradient',opacity:1,gradient:{inverseColors:false,gradientToColors:['#000000'],opacityFrom:1,opacityTo:1}}},m=await new DataPipeline(yaml({series,apex_config})).update(fake(),end),o:any=toECharts(m),d=o.series[0].data;
 assert.equal(d[0].itemStyle.color.colorStops[0].color,'rgba(255,0,0,1)');assert.equal(d[1].itemStyle.color.colorStops[0].color,'rgba(255,255,0,1)');assert.ok(d[2].itemStyle.color.colorStops.every(x=>x.color==='rgba(0,0,255,1)'));assert.deepEqual(d.map(v=>v.value),m.series[0].points);
 assert.throws(()=>new DataPipeline(yaml({series,apex_config:{...apex_config,chart:{type:'line'}}})),/Unsupported distributed/);
});

test('horizontal ordinary bar X annotations use physical numeric value axis',async()=>{
 const series=[{entity:id,type:'column',extend_to:false,data_generator:'return [[start.getTime()+60000,4],[end.getTime(),8]];'}],apex_config={chart:{type:'bar'},plotOptions:{bar:{horizontal:true}},yaxis:{min:0,max:10},annotations:{xaxis:[{x:5,label:{text:'Value five'}},{x:2,x2:3,fillColor:'#abcdef'}]}},m=await new DataPipeline(yaml({series,apex_config})).update(fake(),end),o:any=toECharts(m);
 assert.equal(o.xAxis[0].min,0);assert.equal(o.xAxis[0].max,10);assert.equal(o.yAxis.type,'time');assert.deepEqual(o.series[0].encode,{x:1,y:0});assert.equal(o.series[0].markLine.data[0].xAxis,5);assert.equal(o.series[0].markArea.data[0][0].xAxis,2);assert.equal(o.series[0].markArea.data[0][1].xAxis,3);assert.deepEqual(o.series[0].data,m.series[0].points);assert.throws(()=>new DataPipeline(yaml({series,apex_config:{...apex_config,annotations:{yaxis:[{y:5}]}}})),/Unsupported horizontal/);
});

test('ordinary horizontal brush projects physical value fractions to logical X and targets logical time axis',async()=>{
 const lo=start.getTime(),hi=end.getTime(),series=[{entity:id,type:'column',extend_to:false,data_generator:'return [[start.getTime()+60000,4],[end.getTime(),8]];'}],base={chart:{type:'bar'},xaxis:{min:lo,max:hi},yaxis:{min:0,max:10},plotOptions:{bar:{horizontal:true}}},p=new DataPipeline(yaml({series,apex_config:{...base,chart:{...base.chart,id:'ordinary-source',brush:{enabled:true,target:'ordinary-target'},selection:{enabled:true,xaxis:{min:lo+(hi-lo)*.2,max:lo+(hi-lo)*.6}}}}})),q=new DataPipeline(yaml({series,apex_config:{...base,chart:{...base.chart,id:'ordinary-target'}}})),m=await p.update(fake(),end),n=await q.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts');
 const engine=()=>{const options:any[]=[],handlers=new Map();return {options,handlers,setOption(o:any){options.push(o)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}}};const source=engine(),target=engine(),sr=new EChartsRenderer(source),tr=new EChartsRenderer(target);
 try{tr.render(n);sr.render(m);const expected=[lo+(hi-lo)*.2,lo+(hi-lo)*.6],z=target.options.at(-1).dataZoom[0];assert.equal(z.yAxisIndex,0);assert.equal(z.xAxisIndex,undefined);assert.deepEqual([z.startValue,z.endValue],expected);source.handlers.get('brushEnd')({areas:[{brushType:'lineX',coordRange:[3,7]}]});const a=target.options.at(-1).dataZoom[0];assert.deepEqual([a.startValue,a.endValue],[lo+(hi-lo)*.3,lo+(hi-lo)*.7]);assert.deepEqual(n.series[0].points,m.series[0].points);}
 finally{sr.dispose();tr.dispose();}
});

test('structured X autoscale applies bound callbacks to visible tuple extrema, not compatibility values',async()=>{
 const lo=start.getTime(),series=[{entity:id,data_generator:'return [[start.getTime()+60000,[10,20]],[end.getTime(),[40,90]]];'}],p=new DataPipeline(yaml({series,apex_config:{chart:{type:'rangeArea',zoom:{enabled:true,autoScaleYaxis:true}},yaxis:{min:'EVAL:function(v){return v-2}',max:'EVAL:function(v){return v+3}'}}})),m=await p.update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),options:any[]=[],r=new EChartsRenderer({setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual(options.at(-1).yAxis,[{min:8,max:93}]);handlers.get('datazoom')({startValue:lo+60000,endValue:lo+120000});assert.deepEqual(options.at(-1).yAxis,[{min:8,max:23}]);assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[10,20],[40,90]]);}
 finally{r.dispose();}
});


test('fixed linear structured Y and XY selection projects raw domains independently',async()=>{
 const lo=start.getTime()+60000,hi=end.getTime()-60000,rows=(v:number[][])=>'return [[start.getTime()+60000,'+JSON.stringify(v[0])+'],[end.getTime(),'+JSON.stringify(v[1])+']];',cases=[['rangeBar',[[10,40],[50,80]]],['rangeArea',[[10,40],[50,80]]],['candlestick',[[10,40,5,30],[50,80,40,70]]],['boxPlot',[[5,10,20,30,40],[40,50,60,70,80]]],['bubble',[[10,40],[50,80]]]] as const;
 const {EChartsRenderer}=await import('../src/adapters/echarts');
 for(const [kind,tuples] of cases)for(const mode of ['y','xy'])for(const count of [1,2]){
  const axes=[{seriesName:'First',min:0,max:100},{seriesName:'Second',min:-200,max:200}].slice(0,count),series=axes.map(a=>({entity:id,name:a.seriesName,extend_to:false,data_generator:rows(tuples.map(v=>[...v]))})),cfg={series,apex_config:{chart:{type:kind,selection:{enabled:true,type:mode},events:{selection:'EVAL:function(c,r){globalThis.__ocTupleSelection=r}'}},yaxis:axes}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m),handlers=new Map(),options:any[]=[],r=new EChartsRenderer({setOption(v:any){options.push(v)},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}});
  try{r.render(m);handlers.get('brushEnd')({areas:[mode==='y'?{brushType:'lineY',coordRange:[25,75]}:{brushType:'rect',coordRange:[[lo,hi],[25,75]]}]});const q=(globalThis as any).__ocTupleSelection;assert.deepEqual(q.yaxis,count===1?[{min:25,max:75}]:[{min:25,max:75},{min:-100,max:100}]);assert.ok(q.xaxis.max>q.xaxis.min);assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),tuples);assert.deepEqual(o.series[0].data,options[0].series[0].data);}
  finally{r.dispose();delete (globalThis as any).__ocTupleSelection;}
 }
});


test('mixed area stroke paint remains independent of explicitly borderless column fill',async()=>{
 const rows='return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];',series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:rows},{entity:id,type:'area',color:'#556677',extend_to:false,data_generator:rows}],make=(kind:string,width:number[])=>({series,apex_config:{fill:{type:['solid','solid'],colors:['#123456','#abcdef']},stroke:{width,fill:{type:kind,colors:['#123456','#e713a7'],...(kind==='gradient'?{gradient:{inverseColors:false,gradientToColors:['#123456','#00ff00']}}:{pattern:{style:'verticalLines'}})}}}});
 for(const kind of ['gradient','pattern']){const m=await new DataPipeline(yaml(make(kind,[0,8]))).update(fake(),end),o:any=toECharts(m);assert.equal(o.series[0].type,'bar');assert.equal(o.series[0].itemStyle.color,'#123456');assert.equal(o.series[0].lineStyle,undefined);assert.equal(o.series[1].areaStyle.color,'#abcdef');assert.equal(o.series[1].lineStyle.width,8);const paint=o.series[1].lineStyle.color;if(kind==='gradient'){assert.equal(paint.type,'linear');assert.match(paint.colorStops[0].color,/231,19,167/);}else assert.equal(paint.repeat,'repeat');assert.deepEqual(o.series.map(s=>s.data),m.series.map(s=>s.points));}
 const bordered:any=toECharts(await new DataPipeline(yaml(make('gradient',[1,8]))).update(fake(),end));assert.equal(bordered.series[0].itemStyle.borderWidth,1);assert.equal(bordered.series[0].itemStyle.borderColor,'#112233');assert.equal(bordered.series[1].lineStyle.color.type,'linear');
});


test('overview top X axis reserves labels above its plot independently of main and slider',async()=>{
 const cfg=(position:string,top:number,bottom:number)=>({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:{chart:{height:120},grid:{padding:{top,bottom}},xaxis:{position,labels:{show:true,style:{fontSize:'12px'}}}}}}),top=await new DataPipeline(yaml(cfg('top',9,5))).update(fake(),end),bottom=await new DataPipeline(yaml(cfg('bottom',9,5))).update(fake(),end),a:any=toECharts(top),b:any=toECharts(bottom);assert.equal(a.xAxis[1].position,'top');assert.equal(b.xAxis[1].position,'bottom');assert.equal(a.grid[1].height,b.grid[1].height);assert.equal(b.grid[1].bottom-a.grid[1].bottom,24);assert.equal(a.grid[1].height+a.grid[1].bottom,153);assert.deepEqual(a.grid[0],b.grid[0]);assert.deepEqual(a.dataZoom,b.dataZoom);assert.deepEqual(a.series.map(s=>s.data),b.series.map(s=>s.data));const crowded:any=toECharts(await new DataPipeline(yaml(cfg('top',100,100))).update(fake(),end));assert.equal(crowded.grid[1].height,1);assert.ok(crowded.grid[1].height+crowded.grid[1].bottom<=186);
});


test('range rectangles expose native point state and raw ordinal selection callbacks',async()=>{
 const rows='return [[start.getTime()+60000,[10,30]],[end.getTime(),[40,90]]];',series=[{entity:id,color:'#808080',extend_to:false,data_generator:rows}],make=(type:string,horizontal:boolean,multiple:boolean)=>({series,apex_config:{chart:{type,events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocRangePoint=o}'}},states:{hover:{filter:{type:'lighten'}},active:{allowMultipleDataPointsSelection:multiple,filter:{type:'darken'}}},...(type==='rangeBar'?{plotOptions:{bar:{horizontal}}}:{})}}),{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const horizontal of [false,true])for(const multiple of [false,true]){const m=await new DataPipeline(yaml(make('rangeBar',horizontal,multiple))).update(fake(),end),o:any=toECharts(m),s=o.series[0],api={coord:([a,b]:[number,number])=>horizontal?[a*2,100]:[100,200-b*2],size:()=>[50,50]},shape=s.renderItem({dataIndex:0},api);assert.equal(s.selectedMode,multiple?'multiple':'single');assert.equal(shape.style.fill,'#808080');assert.equal(shape.select.style.fill,'rgba(72,72,72,1)');assert.equal(shape.emphasis.style.fill,'rgba(176,176,176,1)');assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[10,30],[40,90]]);const handlers=new Map(),r=new EChartsRenderer({setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}});try{r.render(m);handlers.get('selectchanged')({selected:[{seriesIndex:0,dataIndex:[1]}],fromActionPayload:{seriesIndex:0,dataIndexInside:1}});assert.deepEqual((globalThis as any).__ocRangePoint,{seriesIndex:0,dataPointIndex:1,selectedDataPoints:[[1]]});handlers.get('selectchanged')({selected:[],fromActionPayload:{seriesIndex:0,dataIndexInside:1}});assert.deepEqual((globalThis as any).__ocRangePoint,{seriesIndex:0,dataPointIndex:1,selectedDataPoints:[[]]});}finally{r.dispose();delete (globalThis as any).__ocRangePoint;}}
 assert.throws(()=>new DataPipeline(yaml(make('rangeArea',false,false))),/Structured chart/);const bad=make('rangeBar',true,false);assert.throws(()=>new DataPipeline(yaml({...bad,apex_config:{...bad.apex_config,chart:{...bad.apex_config.chart,zoom:{enabled:true}}}})),/Structured chart/);
});


test('fixed structured multi-axis XY zoom preserves tuples and callback overrides',async()=>{
 const rows='return [[start.getTime()+60000,[10,20]],[end.getTime(),[60,80]]];',cfg={series:[{entity:id,name:'First',data_generator:rows},{entity:id,name:'Second',data_generator:rows}],apex_config:{chart:{type:'rangeArea',zoom:{enabled:true,type:'xy',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{beforeZoom:'EVAL:function(c,r){globalThis.__ocBeforeMulti=r;return {yaxis:[{min:30,max:60},{min:-80,max:120}]}}',zoomed:'EVAL:function(c,r){globalThis.__ocAfterMulti=r}'}},yaxis:[{seriesName:'First',min:0,max:100},{seriesName:'Second',min:-200,max:200}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),actions:any[]=[],x=[start.getTime()+60000,start.getTime()+180000];let current:any={};
 const native:any={setOption(v:any){current={...current,...v};},getOption(){return current;},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a);}};
 const r=new EChartsRenderer(native);try{r.render(m);const raw=JSON.stringify(current.series.map(s=>s.data));assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[10,20],[60,80]]);assert.ok(current.dataZoom.every(z=>z.filterMode==='none'));assert.deepEqual(current.dataZoom.filter(z=>z.type==='inside').map(z=>z.id),['opencharts-zoom-x','opencharts-zoom-y','opencharts-zoom-y-1']);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[x,[25,75]]}]});assert.deepEqual((globalThis as any).__ocBeforeMulti.yaxis,[{min:25,max:75},{min:-100,max:100}]);assert.deepEqual((globalThis as any).__ocAfterMulti.yaxis,[{min:30,max:60},{min:-80,max:120}]);assert.deepEqual(actions.at(-1).batch.slice(1).map(z=>[z.startValue,z.endValue]),[[30,60],[-80,120]]);assert.equal(JSON.stringify(current.series.map(s=>s.data)),raw);}
 finally{r.dispose();delete (globalThis as any).__ocBeforeMulti;delete (globalThis as any).__ocAfterMulti;}
});


test('structured absolute native offsets and fixed nice endpoints retain independent history bounds',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},cfgs=[{series,yaxis:[{min:'|-2|',max:'auto'}],apex_config:{chart}},{series,apex_config:{chart,yaxis:{min:0,max:100,forceNiceScale:true,tickAmount:5}}}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const [i,cfg] of cfgs.entries()){const m=await new DataPipeline(yaml(cfg)).update(fake(),end),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});try{r.render(m);assert.deepEqual(opts.at(-1).yAxis,[i?{min:0,max:100}:{min:9,max:90}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[i?{min:0,max:100}:{min:9,max:30}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[i?{min:0,max:100}:{min:9,max:90}]);assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[11,30],[20,90]]);}finally{r.dispose();}}
});

test('responsive structured X autoscale rebuilds mapped raw axis bounds without altering tuples',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},cfg={series,apex_config:{chart,yaxis:{min:0},responsive:[{breakpoint:600,options:{yaxis:{max:100}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer,responsiveModel}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{for(const [width,full,window] of [[800,{min:0,max:90},{min:0,max:30}],[400,{min:11,max:100},{min:11,max:100}],[800,{min:0,max:90},{min:0,max:30}]] as const){const v=responsiveModel(m,width);r.render(v);assert.deepEqual(opts.at(-1).yAxis,[full]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[window]);assert.deepEqual(v.series[0].structuredPoints,m.series[0].structuredPoints);} }finally{r.dispose();}
 assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{...cfg.apex_config,responsive:[{breakpoint:600,options:{yaxis:{logarithmic:true,min:0}}}]}})),/Structured chart autoscale|logarithmic/i);
});

test('single fixed structured Y and XY zoom emits array bounds and retains raw dimensions',async()=>{
 const rows='return [[start.getTime()+60000,[10,20]],[end.getTime(),[60,80]]];',series=[{entity:id,extend_to:false,data_generator:rows}],{EChartsRenderer}=await import('../src/adapters/echarts');for(const mode of ['y','xy']){const m=await new DataPipeline(yaml({series,apex_config:{chart:{type:'rangeArea',zoom:{enabled:true,type:mode,allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{zoomed:'EVAL:function(c,r){globalThis.__ocSingleTupleZoom=r}'}},yaxis:{min:0,max:100}}})).update(fake(),end),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});try{const o:any=toECharts(m);assert.deepEqual(o.dataZoom.filter(z=>z.type==='inside').map(z=>z.id),['opencharts-zoom-x','opencharts-zoom-y']);assert.ok(o.dataZoom.some(z=>z.id==='opencharts-slider-x'));r.render(m);handlers.get('brushEnd')({areas:[mode==='y'?{brushType:'lineY',coordRange:[25,75]}:{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[25,75]]}]});assert.deepEqual((globalThis as any).__ocSingleTupleZoom.yaxis,[{min:25,max:75}]);assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[10,20],[60,80]]);r.zoom('reset');assert.deepEqual(actions.at(-1).batch.map(z=>[z.start,z.end]),[[0,100],[0,100]]);}finally{r.dispose();delete (globalThis as any).__ocSingleTupleZoom;}}
});


test('complex forecast column paint preserves gradient stops and pattern ink before fill-only opacity',async()=>{
 const rows=(v:number[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:rows([2,4,8])},{entity:id,type:'column',color:'#334455',extend_to:false,data_generator:rows([3,5])}],bar={colors:{ranges:[{from:7,to:9,color:'#ff0000'}]}},forecastDataPoints={count:1,fillOpacity:0.25,strokeWidth:3,dashArray:4};
 for(const fill of [{type:'gradient',gradient:{inverseColors:false,gradientToColors:['#0000ff','#00ff00'],opacityFrom:0.8,opacityTo:0.4}},{type:'pattern',opacity:0.8,pattern:{style:'verticalLines'}}]){
  const m=await new DataPipeline(yaml({series,apex_config:{fill,forecastDataPoints,plotOptions:{bar}}})).update(fake(),end),o:any=toECharts(m),d=o.series[0].data[2],item=d.itemStyle;assert.equal(item.opacity,1);assert.equal(item.borderWidth,3);assert.deepEqual(item.borderType,[4,4]);if(fill.type==='gradient'){assert.equal(item.borderColor.colorStops[0].color,'rgba(255,0,0,0.8)');assert.equal(item.color.colorStops[0].color,'rgba(255,0,0,0.2)');assert.equal(item.color.colorStops.at(-1).color,'rgba(0,0,255,0.1)');}else{assert.equal(item.decal.color,'rgba(255,0,0,0.2)');assert.match(decodeURIComponent(item.borderColor.image),/stroke="rgb\(255,0,0\)" stroke-opacity="0.8"/);}assert.ok(o.series[0].data.slice(0,2).every(v=>v.itemStyle?.borderWidth===undefined));assert.ok(o.series[1].data.every(v=>v.itemStyle?.borderWidth===undefined));assert.deepEqual(o.series.map(s=>s.data.map(v=>v.value??v)),m.series.map(s=>s.points));
 }
 assert.throws(()=>new DataPipeline(yaml({series:[{...series[0],type:'area'}],apex_config:{forecastDataPoints,fill:{type:'gradient'}}})),/forecastDataPoints/);
});


test('heatmap state filters preserve range-selected cell paint and global single or multiple raw selection',async()=>{
 const rows='return [[start.getTime()+60000,4],[start.getTime()+120000,null],[end.getTime(),8]];',series=[{entity:id,name:'First',extend_to:false,data_generator:rows},{entity:id,name:'Second',extend_to:false,data_generator:rows}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const multiple of [false,true]){const m=await new DataPipeline(yaml({series,apex_config:{chart:{type:'heatmap',events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocHeatState=o}'}},plotOptions:{heatmap:{useFillColorAsStroke:true,colorScale:{ranges:[{from:0,to:10,color:'#808080'}]}}},states:{hover:{filter:{type:'lighten'}},active:{filter:{type:'darken'},allowMultipleDataPointsSelection:multiple}}}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any,opts:any){actions.push({a,opts})}});
 try{assert.equal(o.series[0].selectedMode,multiple?'multiple':'single');const d=o.series[0].data[0];assert.equal(d.itemStyle.color,'#808080');assert.equal(d.emphasis.itemStyle.color,'rgba(176,176,176,1)');assert.equal(d.select.itemStyle.borderColor,'rgba(72,72,72,1)');assert.deepEqual(o.series[0].data[1].slice(0,3),[String(m.series[0].points[1][0]),'series-0',null]);r.render(m);handlers.get('selectchanged')({selected:[{seriesIndex:0,dataIndex:[0,1]},{seriesIndex:1,dataIndex:[2]}],fromActionPayload:{seriesIndex:1,dataIndexInside:2}});assert.deepEqual((globalThis as any).__ocHeatState,{seriesIndex:1,dataPointIndex:2,selectedDataPoints:multiple?[[0],[2]]:[[],[2]]});assert.equal(actions.filter(q=>q.a.type==='unselect').length,multiple?0:1);if(!multiple)assert.deepEqual(actions.at(-1),{a:{type:'unselect',batch:[{seriesIndex:0,dataIndex:0}]},opts:{silent:true}});}finally{r.dispose();delete (globalThis as any).__ocHeatState;}}
});

test('radial pattern paint and explicit hover-only filter use independent gauge progress and track',async()=>{
 const series=[{entity:id,color:'#808080'}],fill={type:'pattern',opacity:0.6,pattern:{style:'verticalLines',width:12,height:8,strokeWidth:2}},make=(active:string)=>({chart_type:'radialBar',series,apex_config:{fill,states:{hover:{filter:{type:'lighten'}},active:{filter:{type:active}}}}}),m=await new DataPipeline(yaml(make('none'))).update(fake(),end),o:any=toECharts(m),s=o.series[0];assert.equal(s.progress.itemStyle.color.repeat,'repeat');assert.equal(s.progress.itemStyle.opacity,1);assert.equal(s.emphasis.itemStyle.color.repeat,'repeat');assert.notEqual(s.progress.itemStyle.color.image,s.emphasis.itemStyle.color.image);assert.equal(s.data[0].value,m.series[0].scalar);assert.notEqual(s.axisLine.lineStyle.color[0][1],s.progress.itemStyle.color);assert.doesNotThrow(()=>new DataPipeline(yaml(make('darken'))));
});


test('native resolved structured rangeBar selection and zoom preserve both tuple endpoints and automatic axis ranges',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const gesture of ['selection','zoom'])for(const axisType of ['y','xy'])for(const native of [true,false]){
  const m=await new DataPipeline(yaml({series,...(native?{yaxis:[{min:'|-2|',max:'auto'}]}:{}),apex_config:{chart:{type:'rangeBar',[gesture]:{enabled:true,type:axisType,...(gesture==='zoom'?{allowMouseWheelZoom:false}:{})},...(gesture==='zoom'?{toolbar:{autoSelected:'zoom'}}:{}),events:{[gesture==='zoom'?'zoomed':'selection']:'EVAL:function(c,r){globalThis.__ocAutoTupleGesture=r}'}},...(!native?{yaxis:{min:9}}:{})}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
  try{r.render(m);handlers.get('brushEnd')({areas:[axisType==='y'?{brushType:'lineY',coordRange:[30,70]}:{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[30,70]]}]});const q=(globalThis as any).__ocAutoTupleGesture;assert.deepEqual(q.yaxis,[{min:30,max:70}]);assert.ok(q.xaxis.max>q.xaxis.min);assert.deepEqual(m.series[0].structuredPoints.map(p=>p[1]),[[11,30],[20,90]]);if(gesture==='zoom'){assert.ok(o.dataZoom.every(z=>z.filterMode==='none'));r.zoom('reset');assert.deepEqual(actions.at(-1).batch.map(z=>[z.start,z.end]),[[0,100],[0,100]]);}}finally{r.dispose();delete (globalThis as any).__ocAutoTupleGesture;}
 }
});

test('standalone positive structured log X autoscale follows raw short range fallback and restores scale',async()=>{
 const rows='return [[start.getTime()+60000,[10,20,10,12]],[start.getTime()+120000,[11,14,10,12]],[end.getTime(),[20,200,10,50]]];',m=await new DataPipeline(yaml({series:[{entity:id,extend_to:false,data_generator:rows}],apex_config:{chart:{type:'candlestick',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},yaxis:{logarithmic:true,logBase:10}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:200,type:'log',logBase:10}]);handlers.get('datazoom')({startValue:start.getTime()+90000,endValue:start.getTime()+150000});assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:14,type:'value',logBase:10}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:200,type:'log',logBase:10}]);}finally{r.dispose();}
});

test('explicit structured nice callbacks retain both authored endpoints around each visible raw tuple range',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',m=await new DataPipeline(yaml({series:[{entity:id,extend_to:false,data_generator:rows}],apex_config:{chart:{type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},yaxis:{forceNiceScale:true,tickAmount:5,min:'EVAL:function(v){return v-1}',max:'EVAL:function(v){return v+10}'}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string,f:any){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:100}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:40}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:100}]);}finally{r.dispose();}
});

test('overview axis titles reserve only their own allocation and preserve data and slider',async()=>{
 const cfg=(titles:boolean,opposite:boolean,position:string)=>({experimental:{brush:true},series:[{entity:id,show:{in_brush:true}}],brush:{apex_config:{chart:{height:150},xaxis:{position,labels:{show:true},...(titles?{title:{text:'Overview time',style:{fontSize:'14px',cssClass:'oc-over-title-x'}}}:{})},yaxis:{opposite,min:0,max:10,...(titles?{title:{text:'Overview value',style:{fontSize:'16px',cssClass:'oc-over-title-y'}}}:{})}}}});
 for(const opposite of [false,true])for(const position of ['top','bottom']){const base:any=toECharts(await new DataPipeline(yaml(cfg(false,opposite,position))).update(fake(),end)),m=await new DataPipeline(yaml(cfg(true,opposite,position))).update(fake(),end),o:any=toECharts(m);assert.equal(o.xAxis[1].name,'Overview time');assert.equal(o.yAxis[1].name,'Overview value');assert.equal(o.xAxis[1].nameTextStyle.fontSize,14);assert.equal(o.yAxis[1].nameTextStyle.fontSize,16);assert.equal(m.brush?.layout?.x?.titleStyle?.cssClass,'oc-over-title-x');assert.equal(m.brush?.layout?.axis?.titleStyle?.cssClass,'oc-over-title-y');assert.deepEqual(o.grid[0],base.grid[0]);assert.deepEqual(o.dataZoom,base.dataZoom);assert.deepEqual(o.series.map(s=>s.data),base.series.map(s=>s.data));assert.equal(base.grid[1].height-o.grid[1].height,22);assert.equal(o.grid[1].bottom-base.grid[1].bottom,position==='bottom'?22:0);assert.equal(o.grid[1][opposite?'right':'left']-base.grid[1][opposite?'right':'left'],24);}
});

test('structured raw automatic log gestures use low/high endpoints and short-range reset',async()=>{
 const rows='return [[start.getTime()+60000,[1,10]],[end.getTime(),[100,1000]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'xy',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{beforeZoom:'EVAL:function(c,r){globalThis.__ocTupleLogBefore=r;return {yaxis:[{min:250,max:254}]}}',zoomed:'EVAL:function(c,r){globalThis.__ocTupleLogAfter=r}'}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:{logarithmic:true}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),current:any={},actions:any[]=[],r=new EChartsRenderer({setOption(v:any){Object.assign(current,v)},getOption(){return current},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.equal(current.yAxis[0].min,1);assert.equal(current.yAxis[0].max,1000);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,start.getTime()+180000],[Math.pow(1000,.25),Math.pow(1000,.75)]]}]});const q=(globalThis as any).__ocTupleLogBefore;assert.ok(Math.abs(q.yaxis[0].min-250.75)<1e-8&&Math.abs(q.yaxis[0].max-750.25)<1e-8);assert.deepEqual((globalThis as any).__ocTupleLogAfter.yaxis,[{min:250,max:254}]);assert.equal(current.yAxis[0].type,'value');r.zoom('reset');assert.deepEqual((globalThis as any).__ocTupleLogAfter.yaxis,[{min:1,max:1000}]);assert.equal(current.yAxis[0].type,'log');}finally{r.dispose();delete (globalThis as any).__ocTupleLogBefore;delete (globalThis as any).__ocTupleLogAfter;}
 const sel=await new DataPipeline(yaml({series,apex_config:{chart:{type:'rangeArea',selection:{enabled:true,type:'xy'},events:{selection:'EVAL:function(c,r){globalThis.__ocTupleLogSelection=r}'}},yaxis:{logarithmic:true}}})).update(fake(),end),handlers2=new Map(),r2=new EChartsRenderer({setOption(){},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers2.set(n,f)},off(n:string){handlers2.delete(n)},dispatchAction(){}});try{r2.render(sel);handlers2.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,start.getTime()+180000],[Math.pow(1000,.25),Math.pow(1000,.75)]]}]});const q=(globalThis as any).__ocTupleLogSelection;assert.ok(Math.abs(q.yaxis[0].min-250.75)<1e-8&&Math.abs(q.yaxis[0].max-750.25)<1e-8);}finally{r2.dispose();delete (globalThis as any).__ocTupleLogSelection;}
});

test('structured raw automatic nice bounds respect explicit tick count and fixed endpoints over windows',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},base={forceNiceScale:true,tickAmount:5},cases=[{axis:base,full:[0,100],window:[10,30]},{axis:{...base,min:10},full:[10,110],window:[10,35]},{axis:{...base,max:100},full:[0,100],window:[0,100]},{axis:{...base,min:'EVAL:function(v){return v-1}'},full:[10,110],window:[10,35]}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const {axis,full,window} of cases){const m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:axis}})).update(fake(),end),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});try{const expected=(a:number[])=>[{min:a[0],max:a[1]}];r.render(m);assert.deepEqual(opts.at(-1).yAxis,expected(full));handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,expected(window));r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,expected(full));}finally{r.dispose();}}
 assert.throws(()=>new DataPipeline(yaml({series,apex_config:{chart,yaxis:{...base,stepSize:0}}})),/stepSize/);
});

test('structured default nice, normalized steps, fixed endpoints and inherited multi-axis count use the active window',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,name:'First',extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},base={forceNiceScale:true},cases=[{axis:base,full:[0,100,20],window:[10,30,5]},{axis:{...base,stepSize:3,tickAmount:5},full:[0,150,30],window:[9,30,3]},{axis:{...base,min:0,max:100,stepSize:3,tickAmount:5},full:[0,100,10],window:[0,100,10]}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const {axis,full,window} of cases){const m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:axis}})).update(fake(),end),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});try{const expected=(a:number[])=>[{min:a[0],max:a[1],interval:a[2]}];r.render(m);assert.deepEqual(opts.at(-1).yAxis,expected(full));handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,expected(window));r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,expected(full));}finally{r.dispose();}}
 const m=await new DataPipeline(yaml({series:[...series,{...series[0],name:'Second',data_generator:'return [[start.getTime()+60000,[110,300]],[end.getTime(),[200,900]]];'}],apex_config:{chart,yaxis:[{seriesName:'First',...base,tickAmount:5},{seriesName:'Second',...base,opposite:true}]}})).update(fake(),end),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual(opts.at(-1).yAxis,[{min:0,max:100,interval:20},{min:0,max:1000,interval:200}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:35,interval:5},{min:100,max:350,interval:50}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[{min:0,max:100,interval:20},{min:0,max:1000,interval:200}]);}finally{r.dispose();}
});

test('responsive structured nice axes recompute selected bounds and restore independent desktop domain',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:{forceNiceScale:true},responsive:[{breakpoint:600,options:{yaxis:{forceNiceScale:true,tickAmount:5,stepSize:3}}}]}})).update(fake(),end),{EChartsRenderer,responsiveModel}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{for(const [width,full,window] of [[800,{min:0,max:100,interval:20},{min:10,max:30,interval:5}],[400,{min:0,max:150,interval:30},{min:9,max:30,interval:3}],[800,{min:0,max:100,interval:20},{min:10,max:30,interval:5}]] as const){const v=responsiveModel(m,width);r.render(v);assert.deepEqual(opts.at(-1).yAxis,[full]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[window]);assert.deepEqual(v.series[0].structuredPoints,m.series[0].structuredPoints);}}finally{r.dispose();}
});

test('structured positive nice logarithmic windows expand to base powers and short ranges use linear nice bounds',async()=>{
 const rows='return [[start.getTime()+60000,[11,14]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},base={forceNiceScale:true,logarithmic:true,logBase:10,tickAmount:5},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:base}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:100,type:'log',logBase:10,interval:null}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[{min:11,max:14,type:'value',logBase:10,interval:1}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[{min:10,max:100,type:'log',logBase:10,interval:null}]);}finally{r.dispose();}
});

test('responsive structured positive logarithmic axis validates tuple endpoints and restores raw linear window',async()=>{
 const rows='return [[start.getTime()+60000,[11,14]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},cfg={series,apex_config:{chart,yaxis:{min:0},responsive:[{breakpoint:600,options:{yaxis:{logarithmic:true,logBase:10,forceNiceScale:true,tickAmount:5}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer,responsiveModel}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{for(const width of [800,400,800]){const v=responsiveModel(m,width);r.render(v);assert.deepEqual(opts.at(-1).yAxis,[width===400?{min:10,max:100,type:'log',logBase:10,interval:null}:{min:0,max:90}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[width===400?{min:11,max:14,type:'value',logBase:10,interval:1}:{min:0,max:14}]);assert.deepEqual(v.series[0].structuredPoints,m.series[0].structuredPoints);}}finally{r.dispose();}
 const bad={...cfg,series:[{...series[0],data_generator:'return [[start.getTime()+60000,[-1,14]],[end.getTime(),[20,90]]];'}]};await assert.rejects(()=>new DataPipeline(yaml(bad)).update(fake(),end),/Responsive logarithmic axis requires positive/);
});

test('mixed raw and nice mapped axes share the first resolved tick count including reversed value presentation',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,name:'First',extend_to:false,data_generator:rows},{entity:id,name:'Second',extend_to:false,data_generator:'return [[start.getTime()+60000,[110,300]],[end.getTime(),[200,900]]];'}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:[{seriesName:'First',min:0,max:100,tickAmount:5},{seriesName:'Second',forceNiceScale:true,reversed:true,opposite:true}]}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{assert.equal((toECharts(m) as any).yAxis[1].inverse,true);r.render(m);assert.deepEqual(opts.at(-1).yAxis,[{min:0,max:100,interval:20},{min:0,max:1000,interval:200}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[{min:0,max:100,interval:20},{min:100,max:350,interval:50}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[{min:0,max:100,interval:20},{min:0,max:1000,interval:200}]);}finally{r.dispose();}
});

test('responsive structured native history axes and shared-range type switch recompute raw endpoint windows',async()=>{
 const rows='return [[start.getTime()+60000,[11,30]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},cfg={series,yaxis:[{min:'|-2|',max:'auto'}],apex_config:{chart,responsive:[{breakpoint:600,options:{chart:{type:'rangeBar'},yaxis:{min:0,max:100,forceNiceScale:true,tickAmount:5}}}]}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),{EChartsRenderer,responsiveModel}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{for(const width of [800,400,800]){const v=responsiveModel(m,width);assert.equal(v.presentation?.engineType,width===400?'rangeBar':'rangeArea');r.render(v);assert.deepEqual(opts.at(-1).yAxis,[width===400?{min:0,max:100}:{min:9,max:90}]);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});assert.deepEqual(opts.at(-1).yAxis,[width===400?{min:0,max:100}:{min:9,max:30}]);assert.deepEqual(v.series[0].structuredPoints,m.series[0].structuredPoints);}}finally{r.dispose();}
});

test('structured reversed nice and callback gesture axes project the same physical fraction and reset full domains',async()=>{
 const rows=(v:number[][])=>'return [[start.getTime()+60000,'+JSON.stringify(v[0])+'],[end.getTime(),'+JSON.stringify(v[1])+']];',series=[{entity:id,name:'First',extend_to:false,data_generator:rows([[10,20],[60,80]])},{entity:id,name:'Second',extend_to:false,data_generator:rows([[-160,-120],[100,160]])}],yaxis=[{seriesName:'First',min:0,max:100,forceNiceScale:true,tickAmount:5,reversed:true},{seriesName:'Second',min:'EVAL:function(v){return v-40}',max:'EVAL:function(v){return v+40}',forceNiceScale:true,tickAmount:5,opposite:true}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const gesture of ['selection','zoom']){const chart={type:'rangeArea',[gesture]:{enabled:true,type:'xy',...(gesture==='zoom'?{allowMouseWheelZoom:false}:{})},...(gesture==='zoom'?{toolbar:{autoSelected:'zoom'}}:{}),events:{[gesture==='zoom'?'zoomed':'selection']:'EVAL:function(c,r){globalThis.__ocNiceTupleGesture=r}'}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
  try{assert.deepEqual(o.yAxis.map(a=>[a.min,a.max]),[[0,100],[-200,200]]);r.render(m);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[10,40]]}]});const q=(globalThis as any).__ocNiceTupleGesture;assert.deepEqual(q.yaxis,[{min:60,max:90},{min:40,max:160}]);if(gesture==='zoom'){r.zoom('reset');assert.deepEqual((globalThis as any).__ocNiceTupleGesture.yaxis,[{min:0,max:100},{min:-200,max:200}]);}}finally{r.dispose();delete (globalThis as any).__ocNiceTupleGesture;}
 }
});

test('structured default nice density uses visible primary decimals rather than fractional hidden rows',async()=>{
 const rows='return [[start.getTime()+60000,[1,1.5]],[end.getTime(),[1,2]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:{forceNiceScale:true,min:1,max:2}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),opts:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){opts.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual(opts.at(-1).yAxis,[{min:1,max:2,interval:0.2}]);handlers.get('datazoom')({startValue:end.getTime()-30000,endValue:end.getTime()});assert.deepEqual(opts.at(-1).yAxis,[{min:1,max:2,interval:1}]);r.zoom('reset');assert.deepEqual(opts.at(-1).yAxis,[{min:1,max:2,interval:0.2}]);}finally{r.dispose();}
});

test('structured nice log selection uses the rounded native domain and raw ratio',async()=>{
 const rows='return [[start.getTime()+60000,[11,14]],[end.getTime(),[20,90]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',selection:{enabled:true,type:'xy'},events:{selection:'EVAL:function(c,r){globalThis.__ocNiceLogSelection=r}'}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:{logarithmic:true,logBase:10,forceNiceScale:true}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),o:any=toECharts(m),handlers=new Map(),r=new EChartsRenderer({setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(){}});
 try{assert.deepEqual([o.yAxis[0].min,o.yAxis[0].max,o.yAxis[0].type],[10,100,'log']);r.render(m);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[10*Math.pow(10,.25),10*Math.pow(10,.75)]]}]});const q=(globalThis as any).__ocNiceLogSelection;assert.ok(Math.abs(q.yaxis[0].min-32.5)<1e-8&&Math.abs(q.yaxis[0].max-77.5)<1e-8);}finally{r.dispose();delete (globalThis as any).__ocNiceLogSelection;}
});

test('structured nice log zoom retains raw callback windows separately from rounded visual ranges',async()=>{
 const rows='return [[start.getTime()+60000,[11,14]],[end.getTime(),[20,900]]];',series=[{entity:id,extend_to:false,data_generator:rows}],chart={type:'rangeArea',zoom:{enabled:true,type:'xy',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom'},events:{zoomed:'EVAL:function(c,r){globalThis.__ocNiceLogZoom=r}'}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:{logarithmic:true,logBase:10,forceNiceScale:true}}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),current:any={},r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){Object.assign(current,v)},getOption(){return current},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.deepEqual([current.yAxis[0].min,current.yAxis[0].max,current.yAxis[0].type],[10,1000,'log']);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[10*Math.pow(100,.25),10*Math.pow(100,.75)]]}]});const q=(globalThis as any).__ocNiceLogZoom;assert.ok(Math.abs(q.yaxis[0].min-257.5)<1e-8&&Math.abs(q.yaxis[0].max-752.5)<1e-8);assert.deepEqual(current.dataZoom,[{id:'opencharts-zoom-y',startValue:100,endValue:1000}]);handlers.get('datazoom')({dataZoomId:'opencharts-zoom-y',startValue:250,endValue:254});assert.equal(current.yAxis[0].type,'value');assert.deepEqual(current.dataZoom,[{id:'opencharts-zoom-y',startValue:250,endValue:254}]);assert.deepEqual((globalThis as any).__ocNiceLogZoom.yaxis,[{min:250,max:254}]);r.zoom('reset');assert.equal(current.yAxis[0].type,'log');assert.deepEqual(current.dataZoom,[{id:'opencharts-zoom-y',startValue:10,endValue:1000}]);assert.deepEqual((globalThis as any).__ocNiceLogZoom.yaxis,[{min:10,max:1000}]);}finally{r.dispose();delete (globalThis as any).__ocNiceLogZoom;}
});

test('structured initial XY selection uses full native Y domain and Y-only bounds do not preselect',async()=>{
 const rows='return [[start.getTime()+60000,[10,20]],[end.getTime(),[60,80]]];',series=[{entity:id,extend_to:false,data_generator:rows}],lo=start.getTime()+60000,hi=end.getTime()-60000,{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const type of ['y','xy']){const m=await new DataPipeline(yaml({series,apex_config:{chart:{type:'rangeArea',selection:{enabled:true,type,yaxis:{min:30,max:60},...(type==='xy'?{xaxis:{min:lo,max:hi}}:{})},events:{selection:'EVAL:function(c,r){globalThis.__ocInitialTupleSelection.push(r)}'}},yaxis:{min:0,max:100}}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a)}});
  try{(globalThis as any).__ocInitialTupleSelection=[];r.render(m);const events=(globalThis as any).__ocInitialTupleSelection;assert.deepEqual(events,type==='xy'?[{xaxis:{min:lo,max:hi},yaxis:{}}]:[]);const brushes=actions.filter(a=>a.type==='brush'&&a.areas.length);assert.equal(brushes.length,type==='xy'?1:0);if(type==='xy')assert.deepEqual(brushes[0].areas[0].coordRange,[[lo,hi],[0,100]]);r.render(m);assert.equal(events.length,type==='xy'?1:0);handlers.get('brushEnd')({areas:[type==='xy'?{brushType:'rect',coordRange:[[lo,hi],[25,75]]}:{brushType:'lineY',coordRange:[25,75]}]});assert.deepEqual(events.at(-1).yaxis,[{min:25,max:75}]);}finally{r.dispose();delete (globalThis as any).__ocInitialTupleSelection;}
 }
});

test('structured mapped logarithmic and linear X windows keep independent endpoints and raw tuples',async()=>{
 const rows=(v:number[][])=>'return [[start.getTime()+60000,'+JSON.stringify(v[0])+'],[end.getTime(),'+JSON.stringify(v[1])+']];',series=[{entity:id,name:'Log',extend_to:false,data_generator:rows([[11,14],[20,90]])},{entity:id,name:'Linear',extend_to:false,data_generator:rows([[-20,30],[40,80]])}],chart={type:'rangeArea',zoom:{enabled:true,type:'x',autoScaleYaxis:true}},yaxis=[{seriesName:'Log',logarithmic:true,logBase:10,forceNiceScale:true,tickAmount:5,reversed:true},{seriesName:'Linear',min:-50,max:100}],m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis}})).update(fake(),end),{EChartsRenderer}=await import('../src/adapters/echarts'),options:any[]=[],handlers=new Map(),r=new EChartsRenderer({getHeight(){return 400},setOption(v:any){options.push(v)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){handlers.get('datazoom')?.(a)}});
 try{r.render(m);const full=options.at(-1).yAxis;assert.deepEqual([full[0].min,full[0].max,full[0].type],[10,100,'log']);assert.deepEqual([full[1].min,full[1].max],[-50,100]);assert.equal(options[0].yAxis[0].inverse,true);handlers.get('datazoom')({startValue:start.getTime()+30000,endValue:start.getTime()+90000});const narrow=options.at(-1).yAxis;assert.equal(narrow[0].type,'value');assert.ok(narrow[0].min<=11&&narrow[0].max>=14);assert.deepEqual([narrow[1].min,narrow[1].max],[-50,100]);r.zoom('reset');assert.deepEqual(options.at(-1).yAxis,full);assert.deepEqual(m.series[0].structuredPoints!.map(p=>p[1]),[[11,14],[20,90]]);}finally{r.dispose();}
 await assert.rejects(()=>new DataPipeline(yaml({series:[{...series[0],data_generator:rows([[-1,14],[20,90]])},series[1]],apex_config:{chart,yaxis}})).update(fake(),end),/positive/i);
});

test('reversed logarithmic tuple gestures use physical bottom-up fraction for selection and zoom',async()=>{
 const rows='return [[start.getTime()+60000,[1,10]],[end.getTime(),[100,1000]]];',series=[{entity:id,extend_to:false,data_generator:rows}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const mode of ['selection','zoom']){const event=mode==='zoom'?'zoomed':'selection',chart={type:'rangeArea',[mode]:{enabled:true,type:'xy',...(mode==='zoom'?{allowMouseWheelZoom:false}:{})},...(mode==='zoom'?{toolbar:{autoSelected:'zoom'}}:{}),events:{[event]:'EVAL:function(c,r){globalThis.__ocReverseLog=r}'}},m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:{logarithmic:true,reversed:true,min:1,max:1000}}})).update(fake(),end),handlers=new Map(),current:any={},r=new EChartsRenderer({setOption(v:any){Object.assign(current,v)},getOption(){return current},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 try{r.render(m);assert.equal(current.yAxis[0].inverse,true);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[Math.pow(1000,.1),Math.pow(1000,.4)]]}]});const q=(globalThis as any).__ocReverseLog;assert.ok(Math.abs(q.yaxis[0].min-600.4)<1e-8&&Math.abs(q.yaxis[0].max-900.1)<1e-8);if(mode==='zoom'){r.zoom('reset');assert.deepEqual((globalThis as any).__ocReverseLog.yaxis,[{min:1,max:1000}]);}}finally{r.dispose();delete (globalThis as any).__ocReverseLog;}}
});

test('mixed structured logarithmic mapped gestures project independent raw callback windows',async()=>{
 const rows=(v:number[][])=>'return [[start.getTime()+60000,'+JSON.stringify(v[0])+'],[end.getTime(),'+JSON.stringify(v[1])+']];',series=[{entity:id,name:'Log',extend_to:false,data_generator:rows([[1,10],[100,1000]])},{entity:id,name:'Linear',extend_to:false,data_generator:rows([[-100,0],[100,200]])}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const mode of ['selection','zoom']){const event=mode==='zoom'?'zoomed':'selection',chart={type:'rangeArea',[mode]:{enabled:true,type:'xy',...(mode==='zoom'?{allowMouseWheelZoom:false}:{})},...(mode==='zoom'?{toolbar:{autoSelected:'zoom'}}:{}),events:{[event]:'EVAL:function(c,r){globalThis.__ocMixedLog=r}'}},yaxis=[{seriesName:'Log',logarithmic:true,logBase:10,min:1,max:1000,reversed:true},{seriesName:'Linear',min:-100,max:200}],m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),patches:any[]=[],r=new EChartsRenderer({setOption(v:any){patches.push(v)},getOption(){return o},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 try{assert.deepEqual(o.yAxis.map(a=>[a.type,a.min,a.max]),[['log',1,1000],['value',-100,200]]);r.render(m);handlers.get('brushEnd')({areas:[{brushType:'rect',coordRange:[[start.getTime()+60000,end.getTime()-60000],[Math.pow(1000,.1),Math.pow(1000,.4)]]}]});const q=(globalThis as any).__ocMixedLog;assert.ok(Math.abs(q.yaxis[0].min-600.4)<1e-8&&Math.abs(q.yaxis[0].max-900.1)<1e-8);assert.ok(Math.abs(q.yaxis[1].min-80)<1e-8&&Math.abs(q.yaxis[1].max-170)<1e-8);if(mode==='zoom'){assert.ok(patches.some(p=>p.dataZoom?.some(z=>z.id==='opencharts-zoom-y'&&Math.abs(z.startValue-600.4)<1e-8)));r.zoom('reset');assert.deepEqual((globalThis as any).__ocMixedLog.yaxis,[{min:1,max:1000},{min:-100,max:200}]);}}finally{r.dispose();delete (globalThis as any).__ocMixedLog;}}
});

test('responsive structured gestures rebuild changed axis topology and restore the active mode without stale Y windows',async()=>{
 const rows=(v:number[][])=>'return [[start.getTime()+60000,'+JSON.stringify(v[0])+'],[end.getTime(),'+JSON.stringify(v[1])+']];',series=[{entity:id,name:'First',extend_to:false,data_generator:rows([[1,10],[100,1000]])},{entity:id,name:'Second',extend_to:false,data_generator:rows([[10,20],[60,80]])}],desktopAxes=[{seriesName:'First',logarithmic:true,min:1,max:1000},{seriesName:'Second',min:0,max:100}],chart={type:'rangeArea',zoom:{enabled:true,type:'xy',allowMouseWheelZoom:false},toolbar:{autoSelected:'zoom',show:false}},responsive=[{breakpoint:800,options:{yaxis:{min:0,max:1000},chart:{zoom:{type:'y'}}}},{breakpoint:500,options:{chart:{zoom:{enabled:false},selection:{enabled:true,type:'y'},toolbar:{autoSelected:'selection'}}}}],m=await new DataPipeline(yaml({series,apex_config:{chart,yaxis:desktopAxes,responsive}})).update(fake(),end),{EChartsRenderer,responsiveModel}=await import('../src/adapters/echarts'),handlers=new Map(),actions:any[]=[],current:any={},r=new EChartsRenderer({setOption(v:any,o:any){if(o?.notMerge){for(const k of Object.keys(current))delete current[k];}Object.assign(current,v)},getOption(){return current},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a);if(a.type==='dataZoom')handlers.get('datazoom')?.(a)}});
 try{const modes=['rect','lineY','lineY','rect'];for(const [i,w] of [1000,700,400,1000].entries()){const active=responsiveModel(m,w);r.render(active);assert.equal(current.yAxis.length,w>=800?2:1);assert.equal(active.series[1].axis,active.axes[w>=800?1:0].id);assert.deepEqual(active.series.map(s=>s.structuredPoints),m.series.map(s=>s.structuredPoints));assert.equal(actions.filter(a=>a.type==='takeGlobalCursor').at(-1).brushOption.brushType,modes[i]);assert.equal((current.dataZoom??[]).some(z=>z.id==='opencharts-zoom-y-1'),w>=800);if(w>=800){for(const z of current.dataZoom){z.start=20;z.end=80;}}else if(w===700){assert.ok(current.dataZoom.every(z=>z.start===undefined||z.start===0));}}}finally{r.dispose();}
});


test('normal signed stacked columns retain independent distributed and range paint on raw members',async()=>{
 const rows=(v:number[])=>'return '+JSON.stringify(v)+'.map((n,i)=>[start.getTime()+(i+1)*60000,n]);',series=[{entity:id,type:'column',extend_to:false,data_generator:rows([2,-4,8])},{entity:id,type:'column',extend_to:false,data_generator:rows([3,-5,9])}],ranges=[{from:7,to:10,color:'#ff0000'},{from:8,to:8,color:'#ffff00'}],base={chart:{type:'bar',stacked:true},colors:['#aa0000','#00aa00','#0000aa'],stroke:{width:0},plotOptions:{bar:{distributed:true,colors:{ranges}}}};
 for(const fill of [{type:'gradient',colors:['#123456','#abcdef','#001122'],opacity:1,gradient:{inverseColors:false,opacityFrom:1,opacityTo:1}},{type:'pattern',colors:['#123456','#abcdef','#001122'],opacity:1,pattern:{style:'verticalLines'}}]){const m=await new DataPipeline(yaml({series,apex_config:{...base,fill}})).update(fake(),end),o:any=toECharts(m),paint=v=>fill.type==='gradient'?v.itemStyle.color.colorStops[0].color:v.itemStyle.decal.color;assert.equal(o.series[0].stack,o.series[1].stack);assert.deepEqual(o.series.map(s=>s.data.map(v=>v.value)),m.series.map(s=>s.points));assert.deepEqual(o.series.map(s=>s.data.map(paint)),[['rgba(18,52,86,1)','rgba(171,205,239,1)','rgba(255,255,0,1)'],['rgba(18,52,86,1)','rgba(171,205,239,1)','rgba(255,0,0,1)']]);const hidden:any=toECharts(m,undefined,{width:800,height:400},undefined,{'series-1':false});assert.deepEqual(hidden.series[0].data.map(paint),o.series[0].data.map(paint));}
 assert.throws(()=>new DataPipeline(yaml({series,apex_config:{...base,chart:{...base.chart,stackType:'100%'},fill:{type:'pattern',opacity:1}}})),/Unsupported/);const bordered:any=toECharts(await new DataPipeline(yaml({series,apex_config:{...base,stroke:{width:2},fill:{type:'gradient',opacity:1}}})).update(fake(),end));assert.equal(bordered.series[0].itemStyle.borderWidth,2);assert.deepEqual(bordered.series[0].data[2].itemStyle.borderColor,bordered.series[0].data[2].itemStyle.color);assert.deepEqual(bordered.series[1].data[2].itemStyle.borderColor,bordered.series[1].data[2].itemStyle.color);
});


test('area forecast preserves independent stroke paint and unchanged area opacity; column forecast uses fill opacity',async()=>{
 const rows='return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];',series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:rows},{entity:id,type:'area',color:'#556677',extend_to:false,data_generator:rows}],forecastDataPoints={count:1,fillOpacity:0.25,strokeWidth:3,dashArray:4};
 for(const kind of ['gradient','pattern']){const stroke={width:[0,8],fill:{type:kind,colors:['#123456','#e713a7'],...(kind==='gradient'?{gradient:{inverseColors:false,gradientToColors:['#123456','#00ff00']}}:{pattern:{style:'verticalLines'}})}},m=await new DataPipeline(yaml({series,apex_config:{fill:{type:['solid','solid'],colors:['#123456','#abcdef'],opacity:0.8},stroke,forecastDataPoints}})).update(fake(),end),o:any=toECharts(m),a=o.series[1],f=o.series[2];assert.equal(f.id,'forecast-series-1');assert.deepEqual(f.lineStyle.color,a.lineStyle.color);assert.equal(a.lineStyle.width,8);assert.equal(f.lineStyle.width,3);assert.deepEqual(f.lineStyle.type,[4,4]);assert.deepEqual(f.areaStyle,a.areaStyle);assert.equal(f.areaStyle.opacity,0.8);assert.equal(o.series[0].data[2].itemStyle.opacity,1);assert.equal(o.series[0].data[2].itemStyle.color,'rgba(18,52,86,0.2)');assert.equal(o.series[0].data[2].itemStyle.borderColor,'#112233');assert.deepEqual(m.series.map(s=>s.points.map(x=>x[1])),[[2,5,8],[2,5,8]]);}
 const m=await new DataPipeline(yaml({series:[series[1]],apex_config:{stroke:{show:false},forecastDataPoints}})).update(fake(),end),o:any=toECharts(m);assert.equal(o.series[1].lineStyle.width,0);
 const n=await new DataPipeline(yaml({series:[series[1]],apex_config:{stroke:{width:8},forecastDataPoints:{...forecastDataPoints,strokeWidth:0}}})).update(fake(),end);assert.equal((toECharts(n) as any).series[1].lineStyle.width,8);
});


test('radial selection owns ring ordinals, active paint, refresh and export without altering progress values',async()=>{
 const series=[{entity:id,name:'First',color:'#808080'},{entity:id,name:'Second',color:'#808080'}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const multiple of [false,true])for(const kind of ['solid','pattern','gradient']){const m=await new DataPipeline(yaml({chart_type:'radialBar',series,apex_config:{fill:{type:kind,opacity:1},states:{hover:{filter:{type:'lighten'}},active:{filter:{type:'darken'},allowMultipleDataPointsSelection:multiple}},chart:{events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocRadialSelection=o}'}}}})).update(fake(),end),handlers=new Map(),patches:any[]=[],r=new EChartsRenderer({setOption(o:any){patches.push(o)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)}});try{r.render(m);const base=patches[0].series,click=i=>handlers.get('mousedown')({componentType:'series',seriesType:'gauge',dataIndex:0,seriesId:m.series[i].id});click(0);assert.deepEqual((globalThis as any).__ocRadialSelection,{seriesIndex:0,dataPointIndex:0,selectedDataPoints:[[0]]});let a=patches.at(-1).series;assert.notDeepEqual(a[0].progress.itemStyle.color,base[0].progress.itemStyle.color);assert.deepEqual(a[0].emphasis.itemStyle.color,a[0].progress.itemStyle.color);click(1);assert.deepEqual((globalThis as any).__ocRadialSelection.selectedDataPoints,multiple?[[0,1]]:[[1]]);a=patches.at(-1).series;assert.deepEqual(a[0].progress.itemStyle.color,multiple?(toECharts(m,undefined,undefined,undefined,undefined,undefined,undefined,new Set([m.series[0].id])) as any).series[0].progress.itemStyle.color:base[0].progress.itemStyle.color);r.render(m);assert.deepEqual(patches.at(-1).series.map(s=>s.data),base.map(s=>s.data));assert.match(r.exportFile('svg').data,/<svg/);click(1);assert.deepEqual((globalThis as any).__ocRadialSelection.selectedDataPoints,multiple?[[0]]:[[]]);}finally{r.dispose();delete (globalThis as any).__ocRadialSelection;}}
});


test('ordinary and overview area thresholds retain independent stroke fill and column borders',async()=>{
 const rows='return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];',series=[{entity:id,type:'column',color:'#112233',stroke_width:2,show:{in_brush:true},extend_to:false,data_generator:rows},{entity:id,type:'area',color:'#556677',stroke_width:5,show:{in_brush:true},color_threshold:[{value:0,color:'#00ff00'},{value:10,color:'#ff0000'}],extend_to:false,data_generator:rows}],stroke=(color:string)=>({colors:['#332211','#334455'],fill:{type:'gradient',colors:['#abcdef',color],gradient:{inverseColors:false,gradientToColors:['#000000','#000000'],opacityFrom:1,opacityTo:1}}}),cfg={series,experimental:{brush:true,color_threshold:true},apex_config:{stroke:stroke('#e713a7')},brush:{apex_config:{stroke:stroke('#123456')}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m,(_axis,v)=>100-v*10),[col,area]=o.series,bc=o.series.find(s=>s.id==='brush-series-0'),ba=o.series.find(s=>s.id==='brush-series-1');assert.equal(col.itemStyle.borderWidth,2);assert.equal(col.itemStyle.borderColor,'#332211');assert.equal(bc.itemStyle.borderWidth,2);assert.equal(bc.itemStyle.borderColor,'#332211');assert.equal(area.areaStyle.color.global,true);assert.equal(ba.areaStyle.color.global,true);assert.equal(area.lineStyle.color.colorStops[0].color,'rgba(231,19,167,1)');assert.equal(ba.lineStyle.color.colorStops[0].color,'rgba(18,52,86,1)');assert.deepEqual(m.series.map(s=>s.points.map(v=>v[1])),[[2,5,8],[2,5,8]]);assert.throws(()=>new DataPipeline(yaml({...cfg,apex_config:{stroke:{fill:{type:'image',image:{src:'https://example.invalid/a.png'}}}}})),/image|raster|src/i);
});


test('single distributed threshold column honors callback, authored fill palette and last matching range precedence',async()=>{
 const rows='return [[start.getTime()+60000,2],[start.getTime()+120000,5],[start.getTime()+180000,8],[end.getTime(),10]];',series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:rows,color_threshold:[{value:0,color:'#00ff00'},{value:5,color:'#ff0000'}]}],bar={distributed:true,colors:{ranges:[{from:7,to:9,color:'#abcdef'},{from:8,to:8,color:'#fedcba'}]}},base={series,experimental:{color_threshold:true},apex_config:{chart:{type:'bar'},plotOptions:{bar}}};for(const colors of [undefined,['#123456','#334455']]){const m=await new DataPipeline(yaml({...base,apex_config:{...base.apex_config,...(colors?{fill:{type:'solid',colors,opacity:1}}:{})}})).update(fake(),end),o:any=toECharts(m);assert.deepEqual(o.series[0].data.map(v=>v.itemStyle.color),colors?['#123456','#334455','#fedcba','#334455']:['#00ff00','#00ff00','#fedcba','#ff0000']);assert.deepEqual(o.series[0].data.map(v=>v.value),m.series[0].points);}
 const multi=await new DataPipeline(yaml({...base,series:[series[0],{...series[0],color:'#aabbcc',color_threshold:[{value:0,color:'#111111'},{value:5,color:'#222222'}]}]})).update(fake(),end),q:any=toECharts(multi);assert.deepEqual(q.series.map(s=>s.data.map(v=>v.itemStyle.color)),[['#00ff00','#111111','#fedcba','#222222'],['#00ff00','#111111','#fedcba','#222222']]);assert.throws(()=>new DataPipeline(yaml({...base,apex_config:{...base.apex_config,chart:{type:'line'}}})),/Unsupported distributed/);
});


test('range and distributed outlines keep original paint before forecast fill-only opacity',async()=>{
 const series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:'return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];'}],base={chart:{type:'bar'},colors:['#a00000','#00a000','#0000a0'],stroke:{width:3,colors:['#123456','#abcdef','#334455']},plotOptions:{bar:{distributed:true,colors:{ranges:[{from:7,to:9,color:'#ff0000'}]}}},fill:{type:'gradient',opacity:1,gradient:{inverseColors:false,opacityFrom:0.8,opacityTo:0.4}}},m=await new DataPipeline(yaml({series,apex_config:base})).update(fake(),end),o:any=toECharts(m),d=o.series[0].data;assert.equal(o.series[0].itemStyle.borderWidth,3);assert.equal(d[0].itemStyle.borderColor,'#123456');assert.equal(d[1].itemStyle.borderColor,'#abcdef');assert.deepEqual(d[2].itemStyle.borderColor,d[2].itemStyle.color);assert.deepEqual(d.map(v=>v.value),m.series[0].points);const f=await new DataPipeline(yaml({series,apex_config:{...base,forecastDataPoints:{count:1,fillOpacity:0.25,strokeWidth:4,dashArray:3}}})).update(fake(),end),q:any=toECharts(f);assert.deepEqual(q.series[0].data[2].itemStyle.borderColor,d[2].itemStyle.color);assert.equal(q.series[0].data[2].itemStyle.color.colorStops[0].color,'rgba(255,0,0,0.2)');assert.equal(q.series[0].data[2].itemStyle.borderWidth,4);
});


test('circular threshold paint uses strict normalized radial values and explicit fill precedence',async()=>{
 const series=[{entity:id,color:'#808080',min:100,max:200,data_generator:'return [[end.getTime(),150]];',color_threshold:[{value:0,color:'#00ff00',opacity:0.1},{value:50,color:'#ff0000',opacity:0.2}]}],base={chart_type:'radialBar',series,experimental:{color_threshold:true}},m=await new DataPipeline(yaml(base)).update(fake(),end),o:any=toECharts(m);assert.equal(o.series[0].data[0].value,50);assert.equal(o.series[0].progress.itemStyle.color,'#00ff00');assert.equal(o.series[0].progress.itemStyle.opacity,m.series[0].opacity);const n=await new DataPipeline(yaml({...base,series:[{...series[0],data_generator:'return [[end.getTime(),151]];'}]})).update(fake(),end);assert.equal((toECharts(n) as any).series[0].progress.itemStyle.color,'#ff0000');const f=await new DataPipeline(yaml({...base,apex_config:{fill:{type:'pattern',colors:['#123456'],opacity:0.6},states:{active:{filter:{type:'darken'}}}}})).update(fake(),end),q:any=toECharts(f);assert.match(decodeURIComponent(q.series[0].progress.itemStyle.color.image),/stroke="rgb\(18,52,86\)" stroke-opacity="0.6"/);const pie=await new DataPipeline(yaml({chart_type:'donut',experimental:{color_threshold:true},series:[{entity:id,color:'#808080',data_generator:'return [[end.getTime(),50]];',color_threshold:series[0].color_threshold}],apex_config:{fill:{type:'solid',opacity:0.4}}})).update(fake(),end),v:any=toECharts(pie);assert.equal(v.series[0].data[0].itemStyle.color,'#00ff00');assert.equal(v.series[0].data[0].itemStyle.opacity,0.4);assert.equal(v.series[0].data[0].value,50);
});


test('solid threshold forecast applies opacity only to the fill, not its raw range outline',async()=>{
 const series=[{entity:id,type:'column',color:'#112233',extend_to:false,data_generator:'return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];',color_threshold:[{value:0,color:'#00ff00'},{value:5,color:'#ff0000'}]}],cfg={series,experimental:{color_threshold:true},apex_config:{chart:{type:'bar'},fill:{type:'solid',opacity:0.8},forecastDataPoints:{count:1,fillOpacity:0.25,strokeWidth:3},plotOptions:{bar:{colors:{ranges:[{from:7,to:9,color:'#abcdef'}]}}}}},m=await new DataPipeline(yaml(cfg)).update(fake(),end),o:any=toECharts(m),d=o.series[0].data;assert.equal(d[0].itemStyle.color,'#00ff00');assert.equal(d[1].itemStyle.color,'#00ff00');assert.equal(d[2].itemStyle.color,'rgba(171,205,239,0.2)');assert.equal(d[2].itemStyle.opacity,1);assert.equal(d[2].itemStyle.borderColor,'#abcdef');assert.equal(d[2].itemStyle.borderWidth,3);assert.deepEqual(d.map(v=>v.value),m.series[0].points);
});


test('legacy line selects top-level fill independently of area stroke.fill in main and overview',async()=>{
 const series=[{entity:id,type:'line',color:'#112233',show:{in_brush:true}},{entity:id,type:'area',color:'#556677',show:{in_brush:true}}],paint={fill:{type:['gradient','solid'],gradient:{inverseColors:false,gradientToColors:['#000000','#000000']}},stroke:{colors:['#112233','#556677'],fill:{type:'gradient',colors:['#abcdef','#e713a7'],gradient:{inverseColors:false,gradientToColors:['#000000','#000000']}}}},p=new DataPipeline(yaml({experimental:{brush:true},series,apex_config:paint,brush:{apex_config:paint}})),m=await p.update(fake(),end),o:any=toECharts(m);
 for(const x of [o.series[0],o.series.find(s=>s.id==='brush-series-0')]){assert.equal(x.lineStyle.color.type,'linear');assert.match(x.lineStyle.color.colorStops[0].color,/rgba\(17,34,51,/);}
 for(const x of [o.series[1],o.series.find(s=>s.id==='brush-series-1')]){assert.equal(x.lineStyle.color.type,'linear');assert.match(x.lineStyle.color.colorStops[0].color,/rgba\(231,19,167,/);}
});


test('heatmap categorical Y styling and reversal preserve source row IDs; radar fill uses independent polygon paint',async()=>{
 const rows='return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];',series=[{entity:id,name:'First',color:'#112233',extend_to:false,data_generator:rows},{entity:id,name:'Second',color:'#445566',extend_to:false,data_generator:rows}],make=(type:string,extra:any)=>new DataPipeline(yaml({series,apex_config:{chart:{type},...extra}})),h=await make('heatmap',{yaxis:{reversed:true,opposite:true,title:{text:'Rows'},labels:{style:{colors:['#123456','#abcdef'],fontSize:'16px'},formatter:'EVAL:function(v){return "Row "+v;}'},axisBorder:{show:false}}}).update(fake(),end),o:any=toECharts(h);assert.equal(o.yAxis.inverse,false);assert.equal(o.yAxis.position,'right');assert.equal(o.yAxis.name,'Rows');assert.equal(o.yAxis.axisLabel.fontSize,16);assert.match(o.yAxis.axisLabel.formatter('series-1',1),/Row Second/);assert.equal(o.yAxis.axisLine.show,false);assert.deepEqual(o.series.map(s=>s.data.map(v=>v.value[1])),[['series-0','series-0','series-0'],['series-1','series-1','series-1']]);assert.throws(()=>make('heatmap',{yaxis:{min:0,max:10}}),/Unsupported heatmap/);
 const m=await make('radar',{fill:{type:['gradient','pattern'],colors:['#123456','#abcdef'],opacity:0.6,gradient:{inverseColors:false,gradientToColors:['#000000','#000000']},pattern:{style:'verticalLines'}},stroke:{colors:['#112233','#445566']}}).update(fake(),end),r:any=toECharts(m);assert.equal(r.series[0].areaStyle.color.type,'linear');assert.match(r.series[0].areaStyle.color.colorStops[0].color,/rgba\(18,52,86,/);assert.equal(r.series[1].areaStyle.color.repeat,'repeat');assert.equal(r.series[0].lineStyle.color,'#112233');assert.deepEqual(r.series.map(s=>s.data[0].value),[[2,5,8],[2,5,8]]);
});


test('range and dumbbell multi-series selection preserves raw source ordinals and clears other series in single mode',async()=>{
 const series=[{entity:id,name:'First',extend_to:false,data_generator:'return [[start.getTime()+60000,[2,5]],[end.getTime(),[4,8]]];'},{entity:id,name:'Second',extend_to:false,data_generator:'return [[start.getTime()+60000,[3,7]],[end.getTime(),[5,9]]];'}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const multiple of [false,true])for(const horizontal of [false,true]){const m=await new DataPipeline(yaml({series,apex_config:{chart:{type:'rangeBar',events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocRangeSelect=o}'}},plotOptions:{bar:{horizontal,isDumbbell:true,rangeBarGroupRows:horizontal,rangeBarOverlap:false,dumbbellColors:[['#112233','#445566'],['#778899','#abcdef']]}},states:{active:{allowMultipleDataPointsSelection:multiple,filter:{type:'darken'}}}}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a)}});try{const node=o.series[0].renderItem({dataIndex:0},{coord:(v:any[])=>horizontal?[Number(v[0])*10,50]:[50,100-Number(v[1])*10],size:()=>[50,50]});assert.equal(node.children.length,3);assert.notEqual(node.children[1].select.style.fill,node.children[1].style.fill);assert.equal(o.series[0].selectedMode,multiple?'multiple':'single');r.render(m);handlers.get('selectchanged')({selected:[{seriesIndex:0,dataIndex:[0]},{seriesIndex:1,dataIndex:[1]}],fromActionPayload:{seriesIndex:1,dataIndex:1}});assert.deepEqual((globalThis as any).__ocRangeSelect,{seriesIndex:1,dataPointIndex:1,selectedDataPoints:multiple?[[0],[1]]:[[],[1]]});if(!multiple)assert.ok(actions.some(a=>a.type==='unselect'&&a.batch[0].seriesIndex===0));assert.deepEqual(m.series.map(s=>s.structuredPoints.map(v=>v[1])),[[[2,5],[4,8]],[[3,7],[5,9]]]);}finally{r.dispose();delete (globalThis as any).__ocRangeSelect;}}
});


test('treemap leaf selection uses source ordinals rather than flattened tree indexes',async()=>{
 const series=[{entity:id,name:'First',color:'#808080',extend_to:false,data_generator:'return [[start.getTime()+60000,2],[start.getTime()+120000,null],[end.getTime(),8]];'},{entity:id,name:'Second',color:'#808080',extend_to:false,data_generator:'return [[start.getTime()+60000,3],[end.getTime(),9]];'}],{EChartsRenderer}=await import('../src/adapters/echarts');
 for(const multiple of [false,true]){const m=await new DataPipeline(yaml({series,apex_config:{chart:{type:'treemap',events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocTreeSelection=o}'}},plotOptions:{treemap:{enableShades:false}},states:{active:{allowMultipleDataPointsSelection:multiple,filter:{type:'darken'}}}}})).update(fake(),end),handlers=new Map(),patches:any[]=[],r=new EChartsRenderer({setOption(o:any){patches.push(o)},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)}});try{r.render(m);const groups=patches[0].series[0].data,click=(d:any)=>handlers.get('mousedown')({componentType:'series',seriesType:'treemap',data:d});click(groups[0]);assert.equal((globalThis as any).__ocTreeSelection,undefined);const leaf=groups[0].children.at(-1),j=leaf.ocPoint;click(leaf);assert.deepEqual((globalThis as any).__ocTreeSelection,{seriesIndex:0,dataPointIndex:j,selectedDataPoints:[[j],[]]});assert.equal(patches.at(-1).series[0].data[0].children.at(-1).itemStyle.color,'rgba(72,72,72,1)');click(groups[1].children[0]);assert.deepEqual((globalThis as any).__ocTreeSelection.selectedDataPoints,multiple?[[j],[0]]:[[],[0]]);r.render(m);assert.equal(patches.at(-1).series[0].data[1].children[0].itemStyle.color,'rgba(72,72,72,1)');assert.match(r.exportFile('svg').data,/<svg/);click(groups[1].children[0]);assert.deepEqual((globalThis as any).__ocTreeSelection.selectedDataPoints,multiple?[[j],[]]:[[],[]]);}finally{r.dispose();delete (globalThis as any).__ocTreeSelection;}}
});


test('custom grouped bars keep goals and annotation overlays while supporting solid point selection',async()=>{
 const mid=Date.parse(at(30)),series=[{entity:id,type:'column',color:'#808080',extend_to:false},{entity:id,type:'column',color:'#808080',extend_to:false}],cfg={series,apex_config:{series:[{data:[{x:mid,y:4,goals:[{value:7,strokeColor:'#abcdef'}]}]}],plotOptions:{bar:{hideZeroBarsWhenGrouped:true}},annotations:{yaxis:[{y:6,label:{text:'Target line'}}]},states:{active:{filter:{type:'darken'}}},chart:{events:{dataPointSelection:'EVAL:function(e,c,o){globalThis.__ocCustomSelection=o}'}}}},m=await new DataPipeline(yaml(cfg)).update(fake(async()=>[[hist(0,'2'),hist(30,'4'),hist(60,'8')]]),end),o:any=toECharts(m),api={coord:([t,v])=>[100,200-v*10],size:()=>[80,80]},shape=o.series[0].renderItem({dataIndex:1},api);assert.equal(shape.children.length,2);assert.equal(shape.children[0].select.style.fill,'rgba(72,72,72,1)');assert.equal(shape.children[1].style.stroke,'#abcdef');assert.ok(o.series.some(s=>s.markLine?.data?.length));const {EChartsRenderer}=await import('../src/adapters/echarts'),handlers=new Map(),actions:any[]=[],r=new EChartsRenderer({setOption(){},getOption(){return {}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)},dispatchAction(a:any){actions.push(a)}});try{r.render(m);handlers.get('selectchanged')({selected:[{seriesIndex:0,dataIndex:[1]},{seriesIndex:1,dataIndex:[1]}],fromActionPayload:{seriesIndex:1,dataIndex:1}});assert.deepEqual((globalThis as any).__ocCustomSelection,{seriesIndex:1,dataPointIndex:1,selectedDataPoints:[[],[1]]});assert.ok(actions.some(a=>a.type==='unselect'));assert.match(r.exportFile('svg').data,/Target line/);}finally{r.dispose();delete (globalThis as any).__ocCustomSelection;}
});


test('radar marker events resolve native pointer geometry to the raw vertex ordinal',async()=>{
 const m=await new DataPipeline(yaml({series:[{entity:id,extend_to:false,data_generator:'return [[start.getTime()+60000,2],[start.getTime()+120000,5],[end.getTime(),8]];'}],apex_config:{chart:{type:'radar',events:{markerClick:'EVAL:function(e,c,o){globalThis.__ocRadarMarker=o}'}},plotOptions:{radar:{size:100}},markers:{size:8},yaxis:{min:0,max:10}}})).update(fake(),end),o:any=toECharts(m),handlers=new Map(),{EChartsRenderer}=await import('../src/adapters/echarts'),r=new EChartsRenderer({setOption(){},getOption(){return {...o,radar:[o.radar]}},resize(){},dispose(){},on(n:string,f:any){handlers.set(n,f)},off(n:string){handlers.delete(n)}});try{r.render(m);const [cx,cy]=o.radar.center;handlers.get('click')({componentType:'series',seriesId:m.series[0].id,event:{offsetX:cx,offsetY:cy}});assert.equal((globalThis as any).__ocRadarMarker,undefined);const a=Math.PI/2-2*Math.PI/3;handlers.get('click')({componentType:'series',seriesId:m.series[0].id,event:{offsetX:cx+50*Math.cos(a),offsetY:cy-50*Math.sin(a)}});assert.equal((globalThis as any).__ocRadarMarker.dataPointIndex,1);assert.equal((globalThis as any).__ocRadarMarker.value,5);assert.equal((globalThis as any).__ocRadarMarker.timestamp,m.series[0].points[1][0]);}finally{r.dispose();delete (globalThis as any).__ocRadarMarker;}
});
