import type {ChartModel} from './model.js';
export function demoModel(textColor?:string): ChartModel {
 const t=Date.UTC(2026,0,1);const h=3600000;
 return {start:t,end:t+5*h,textColor,axes:[{id:'temperature',min:18,max:25},{id:'power',opposite:true,min:0,max:4}],series:[
 {id:'temperature',name:'Demo temperature',kind:'line',curve:'stepline',color:'#ca6635',axis:'temperature',points:[[t,20],[t+h,21],[t+2*h,null],[t+3*h,22],[t+4*h,21],[t+5*h,22]]},
 {id:'power',name:'Demo power',kind:'column',color:'#5189c5',axis:'power',points:[[t,0],[t+h,1],[t+2*h,2],[t+3*h,3],[t+4*h,1],[t+5*h,0]]}]};
}
export function validateDemoConfig(config:unknown):void {
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Expected card configuration');
 const c=config as Record<string,unknown>;
 if(c.type!=='custom:opencharts-card'||c.demo!==true)throw Error('0.1 DEV is a synthetic demo only; requires demo: true. Existing charts are not supported yet.');
 for(const k of Object.keys(c))if(!['type','demo'].includes(k))throw Error('Unsupported in 0.1 DEV: '+k);
}
