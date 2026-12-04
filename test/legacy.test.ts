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
