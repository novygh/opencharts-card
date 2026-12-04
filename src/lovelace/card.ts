import {demoModel,validateDemoConfig} from '../core/demo.js';
import type {ChartModel} from '../core/model.js';
import {EChartsRenderer,type EngineInstance} from '../adapters/echarts.js';
interface HassLike {
 states:Record<string,{last_updated?:string;state?:string;attributes?:unknown}|undefined>;
 locale?:{time_zone?:string};config?:{time_zone?:string};
}
interface LivePipeline {
 normalized:{config:{series:{entity:string;data_generator?:string;transform?:string}[]};updateDelay:number;updateInterval?:number};
 update(hass:HassLike,now:Date,serverZone?:string):Promise<ChartModel>;
}
type PipelineFactory=(config:unknown,templates?:Record<string,unknown>)=>LivePipeline;
function findTemplates():Record<string,unknown>{
 // Legacy dashboard template storage; explicit error if the requested template cannot be resolved.
 let root: any=document.querySelector('home-assistant')?.shadowRoot?.querySelector('home-assistant-main')?.shadowRoot;
 root=root?.querySelector('app-drawer-layout partial-panel-resolver, ha-drawer partial-panel-resolver');
 root=root?.shadowRoot??root;
 root=root?.querySelector('ha-panel-lovelace')?.shadowRoot?.querySelector('hui-root');
 return root?.lovelace?.config?.apexcharts_card_templates??{};
}
export function registerCard(factory:(el:HTMLElement)=>EngineInstance,createPipeline:PipelineFactory):void {
 if(customElements.get('opencharts-card'))return;
 class OpenChartsCard extends HTMLElement {
   private renderer?:EChartsRenderer;private observer?:ResizeObserver;
   private mode:'demo'|'live'|undefined;private pipeline?:LivePipeline;
   private latestHass?:HassLike;private delayTimer?:ReturnType<typeof setTimeout>;private intervalTimer?:ReturnType<typeof setInterval>;
   private generation=0;private inFlight=false;private pending=false;
   private graph:HTMLDivElement;private heading:HTMLDivElement;
   constructor(){
    super();const root=this.attachShadow({mode:'open'});const card=document.createElement('ha-card');
    this.heading=document.createElement('div');this.heading.style.padding='12px';this.heading.setAttribute('role','status');
    this.graph=document.createElement('div');this.graph.style.cssText='width:100%;height:280px';
    card.append(this.heading,this.graph);root.append(card);
   }
   setConfig(config:unknown):void {
    this.stop();this.mode=undefined;this.pipeline=undefined;
    if(config&&typeof config==='object'&&'demo' in config){
     validateDemoConfig(config);this.mode='demo';
    }else{
     this.pipeline=createPipeline(config,findTemplates());this.mode='live';
    }
    this.start();
   }
   set hass(hass:HassLike){
    const previous=this.latestHass;this.latestHass=hass;
    if(this.mode!=='live'||!this.pipeline||!this.isConnected||!this.renderer)return;
    const n=this.pipeline.normalized;
    if(!previous){this.queue(0);return;}
    if(n.updateInterval!==undefined)return;
    const changed=n.config.series.some(s=>s.data_generator||s.transform||previous.states?.[s.entity]!==hass.states?.[s.entity]);
    if(changed)this.queue(n.updateDelay);
   }
   getCardSize():number{return 4;}
   connectedCallback():void{this.start();}
   disconnectedCallback():void{this.stop();}
   private stop():void{
    this.generation++;this.inFlight=false;this.pending=false;
    if(this.delayTimer!==undefined)clearTimeout(this.delayTimer);
    if(this.intervalTimer!==undefined)clearInterval(this.intervalTimer);
    this.delayTimer=undefined;this.intervalTimer=undefined;
    this.observer?.disconnect();this.observer=undefined;this.renderer?.dispose();this.renderer=undefined;
   }
   private color(value?:string):string|undefined{
    if(!value)return undefined;
    const m=/^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    return m?getComputedStyle(this).getPropertyValue(m[1]!).trim()||undefined:value;
   }
   private themed(model:ChartModel):ChartModel{
    return {...model,textColor:getComputedStyle(this).getPropertyValue('--primary-text-color').trim()||getComputedStyle(this).color,
     series:model.series.map(s=>({...s,color:this.color(s.color)}))};
   }
   private start():void{
    if(!this.mode||!this.isConnected||this.renderer)return;
    this.renderer=new EChartsRenderer(factory(this.graph));
    this.observer=new ResizeObserver(()=>this.renderer?.resize());this.observer.observe(this.graph);
    if(this.mode==='demo'){
     this.heading.textContent='OpenCharts 0.1 DEV — synthetic data';
     this.renderer.render(this.themed(demoModel()));return;
    }
    this.heading.textContent='OpenCharts DEV — loading';
    if(this.latestHass)this.queue(0);
    const interval=this.pipeline?.normalized.updateInterval;
    if(interval!==undefined)this.intervalTimer=setInterval(()=>this.queue(0),interval);
   }
   private queue(delay:number):void{
    if(this.mode!=='live'||!this.renderer||!this.latestHass)return;
    if(this.delayTimer!==undefined)return; // coalesce frequent state notifications without starvation
    const generation=this.generation;
    this.delayTimer=setTimeout(()=>{
     if(generation!==this.generation)return;
     this.delayTimer=undefined;void this.refresh(generation);
    },delay);
   }
   private async refresh(generation:number):Promise<void>{
    if(generation!==this.generation||!this.pipeline||!this.latestHass||!this.renderer)return;
    if(this.inFlight){this.pending=true;return;}
    this.inFlight=true;
    const pipeline=this.pipeline,hass=this.latestHass,renderer=this.renderer;
    try{
     const zone=hass.locale?.time_zone==='server'?hass.config?.time_zone:undefined;
     const model=await pipeline.update(hass,new Date(),zone);
     if(generation!==this.generation||renderer!==this.renderer)return;
     renderer.render(this.themed(model));this.heading.textContent='OpenCharts DEV — data loaded';
    }catch(error){
     if(generation===this.generation)this.heading.textContent='OpenCharts DEV — '+(error instanceof Error?error.message:String(error));
    }finally{
     if(generation===this.generation){
      this.inFlight=false;if(this.pending){this.pending=false;this.queue(0);}
     }
    }
   }
 }
 customElements.define('opencharts-card',OpenChartsCard);
}
