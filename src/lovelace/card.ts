import {demoModel,validateDemoConfig} from '../core/demo.js';
import {EChartsRenderer,type EngineInstance} from '../adapters/echarts.js';
export function registerCard(factory:(el:HTMLElement)=>EngineInstance):void {
 if(customElements.get('opencharts-card'))return;
 class OpenChartsCard extends HTMLElement {
   private renderer?:EChartsRenderer; private observer?:ResizeObserver; private enabled=false;
   private graph:HTMLDivElement; private heading:HTMLDivElement;
   constructor(){super();const root=this.attachShadow({mode:'open'});const card=document.createElement('ha-card');this.heading=document.createElement('div');this.heading.textContent='OpenCharts 0.1 DEV — synthetic data';this.heading.style.padding='12px';this.graph=document.createElement('div');this.graph.style.cssText='width:100%;height:280px';card.append(this.heading,this.graph);root.append(card);}
   setConfig(config:unknown):void {this.enabled=false;this.stop();validateDemoConfig(config);this.enabled=true;this.start();}
   set hass(_hass:unknown){} // intentionally no HA history access in this milestone
   getCardSize():number{return 4;}
   connectedCallback():void{this.start();}
   disconnectedCallback():void{this.stop();}
   private stop():void{this.observer?.disconnect();this.observer=undefined;this.renderer?.dispose();this.renderer=undefined;}
   private start():void{if(!this.enabled||!this.isConnected||this.renderer)return;const color=getComputedStyle(this).getPropertyValue('--primary-text-color').trim()||getComputedStyle(this).color;this.renderer=new EChartsRenderer(factory(this.graph));this.renderer.render(demoModel(color));this.observer=new ResizeObserver(()=>this.renderer?.resize());this.observer.observe(this.graph);}
 }
 customElements.define('opencharts-card',OpenChartsCard);
}
