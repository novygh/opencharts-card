import {color as ecColor} from 'echarts';
import {demoModel,validateDemoConfig} from '../core/demo.js';
import {projectClassStyles} from './class-styles.js';
import {actionFor,bindGestures,executeAction,type ActionHass} from './actions.js';
import {formatValue,seriesValue,timeLabel,chartLocalePack} from '../core/format.js';
import type {ChartModel,ChartPresentation,HeaderActions,HeaderValue,ZoomAction,ExportFormat,ToolbarGraphic,ToolbarSvgNode} from '../core/model.js';
import {EChartsRenderer,thresholdColor,responsivePresentation,responsiveModel,type EngineInstance} from '../adapters/echarts.js';
interface HassLike extends ActionHass {
 states:Record<string,{last_updated?:string;state?:string;attributes?:unknown}|undefined>;
 locale?:{time_zone?:string;language?:string;time_format?:string;number_format?:string};config?:{time_zone?:string};
}
interface LivePipeline {
 presentation?:ChartPresentation;
 normalized:{config:{show?:{loading?:boolean};section_mode?:boolean;chart_type?:string;series:{entity:string;data_generator?:string;transform?:string;show?:{in_header?:boolean|string}}[]};updateDelay:number;updateInterval?:number};
 update(hass:HassLike,now:Date,serverZone?:string):Promise<ChartModel>;
 refreshRawHeader?(model:ChartModel,hass:HassLike):ChartModel;
 setEditorMode?(editMode:boolean):void;
}
type PipelineFactory=(config:unknown,templates?:Record<string,unknown>)=>LivePipeline;
function findLovelace():{config?:{apexcharts_card_templates?:Record<string,unknown>};editMode?:boolean}|undefined{
 // Legacy dashboard template storage; explicit error if the requested template cannot be resolved.
 let root: any=document.querySelector('home-assistant')?.shadowRoot?.querySelector('home-assistant-main')?.shadowRoot;
 root=root?.querySelector('app-drawer-layout partial-panel-resolver, ha-drawer partial-panel-resolver');
 root=root?.shadowRoot??root;
 root=root?.querySelector('ha-panel-lovelace')?.shadowRoot?.querySelector('hui-root');
 return root?.lovelace;
}
function toolbarSvg(node:ToolbarSvgNode):SVGElement{const el=document.createElementNS('http://www.w3.org/2000/svg',node.tag);for(const [key,value] of Object.entries(node.attrs))if(key!=='xmlns')el.setAttribute(key,value);for(const child of node.children)el.append(toolbarSvg(child));return el;}
function showToolbarGraphic(button:HTMLButtonElement,graphic:ToolbarGraphic|undefined,fallback:string,appendFallback=false):void{if(!graphic){button.textContent=fallback;return;}if('text' in graphic)button.textContent=graphic.text;else{const svg=toolbarSvg(graphic.svg);svg.setAttribute('aria-hidden','true');svg.style.verticalAlign='middle';button.append(svg);}if(appendFallback)button.append(document.createTextNode(' '+fallback));}
export function registerCard(factory:(el:HTMLElement)=>EngineInstance,createPipeline:PipelineFactory):void {
 if(customElements.get('opencharts-card'))return;
 class OpenChartsCard extends HTMLElement {
   private renderer?:EChartsRenderer;private observer?:ResizeObserver;
   private mode:'demo'|'live'|undefined;private pipeline?:LivePipeline;
   private latestHass?:HassLike;private delayTimer?:ReturnType<typeof setTimeout>;private intervalTimer?:ReturnType<typeof setInterval>;
   private lastModel?:ChartModel;private lastResponsiveWidth=-1;
   private generation=0;private activeUpdates=new Set<LivePipeline>();private pending=false;private blockedByEntities=false;
   private actionCleanup:(()=>void)[]=[];
   private graph:HTMLDivElement;private heading:HTMLDivElement;private header:HTMLDivElement;private footer:HTMLDivElement;private toolbar:HTMLDivElement;private container:HTMLElement;
   constructor(){
    super();const root=this.attachShadow({mode:'open'});const card=document.createElement('ha-card');this.container=card;card.style.position='relative';
    this.heading=document.createElement('div');this.heading.style.padding='12px';this.heading.setAttribute('role','status');
    this.header=document.createElement('div');this.header.style.cssText='padding:12px 16px 0;display:none';this.header.dataset.role='chart-header';
    this.graph=document.createElement('div');this.graph.style.cssText='width:100%;height:280px';this.graph.dataset.role='chart-plot';
    this.footer=document.createElement('div');this.footer.dataset.role='chart-footer';this.footer.style.cssText='font-size:11px;color:var(--secondary-text-color);text-align:right;padding:0 12px 6px;display:none';
    this.toolbar=document.createElement('div');this.toolbar.dataset.role='chart-toolbar';this.toolbar.style.cssText='display:none;justify-content:flex-end;gap:4px;padding:4px 8px';
    card.append(this.header,this.heading,this.toolbar,this.graph,this.footer);root.append(card);
   }
   setConfig(config:unknown):void {
    this.stop();this.lastModel=undefined;this.mode=undefined;this.pipeline=undefined;this.header.replaceChildren();this.header.style.display='none';this.footer.style.display='none';this.toolbar.replaceChildren();this.toolbar.style.display='none';this.container.removeAttribute('header');this.container.style.height='';this.container.style.display='';this.container.style.flexDirection='';this.graph.style.flex='';this.graph.style.minHeight='';
    if(config&&typeof config==='object'&&'demo' in config){
     validateDemoConfig(config);this.mode='demo';
    }else{
     this.pipeline=createPipeline(config,findLovelace()?.config?.apexcharts_card_templates??{});this.mode='live';
    }
    if(this.pipeline?.normalized.config.section_mode){this.container.style.height='100%';this.container.style.display='flex';this.container.style.flexDirection='column';this.graph.style.minHeight='0';}
    this.applyHeight(this.pipeline?.presentation);
    this.start();
   }
   set hass(hass:HassLike){
    const previous=this.latestHass;this.latestHass=hass;
    if(this.mode!=='live'||!this.pipeline||!this.isConnected||!this.renderer)return;
    const n=this.pipeline.normalized;
    const wasBlocked=this.blockedByEntities;if(!this.checkEntities(hass))return;
    if(wasBlocked){this.queue(0);return;}
    if(!previous){this.queue(0);return;}
    if(n.config.series.some(s=>s.show?.in_header==='raw'&&previous.states?.[s.entity]!==hass.states?.[s.entity]))this.updateRawHeader(hass);
    // HA can change language or server-timezone without replacing any entity state.
    // Rebuild the model even for interval-driven cards: grouping and calendar bounds may change.
    const effectiveZone=(h:HassLike)=>h.locale?.time_zone==='server'?h.config?.time_zone:undefined;
    if(previous.locale?.language!==hass.locale?.language||previous.locale?.time_format!==hass.locale?.time_format||previous.locale?.number_format!==hass.locale?.number_format||effectiveZone(previous)!==effectiveZone(hass)){this.queue(0);return;}
    if(n.updateInterval!==undefined)return;
    const changed=n.config.series.some(s=>s.data_generator||s.transform||previous.states?.[s.entity]!==hass.states?.[s.entity]);
    if(changed)this.queue(n.updateDelay);
   }
   getCardSize():number{return 3;}
   getGridOptions():{rows?:number;columns?:number;min_rows?:number;min_columns?:number}{return this.pipeline?.normalized.config.section_mode?{rows:6,columns:12,min_rows:2,min_columns:6}:{};}
   connectedCallback():void{this.start();}
   disconnectedCallback():void{this.stop();}
   private stop():void{
    this.clearActions();this.generation++;this.pending=false;this.blockedByEntities=false;this.graph.style.display='';
    if(this.delayTimer!==undefined)clearTimeout(this.delayTimer);
    if(this.intervalTimer!==undefined)clearInterval(this.intervalTimer);
    this.delayTimer=undefined;this.intervalTimer=undefined;
    this.observer?.disconnect();this.observer=undefined;window.removeEventListener('resize',this.windowResize);this.renderer?.dispose();this.renderer=undefined;
   }
   private checkEntities(hass:HassLike):boolean{
    const missing=[...new Set(this.pipeline?.normalized.config.series.filter(s=>!hass.states?.[s.entity]).map(s=>s.entity)??[])];
    if(missing.length){
     if(!this.blockedByEntities){
      this.blockedByEntities=true;this.generation++;this.pending=false;
      if(this.delayTimer!==undefined)clearTimeout(this.delayTimer);this.delayTimer=undefined;
      this.clearActions();this.header.style.display='none';this.toolbar.style.display='none';this.footer.style.display='none';this.graph.style.display='none';this.container.removeAttribute('header');
     }
     this.heading.style.display='';this.heading.textContent='OpenCharts DEV — Entity not available: '+missing.join(', ');
     return false;
    }
    if(this.blockedByEntities){
     this.blockedByEntities=false;this.heading.textContent='OpenCharts DEV — loading';this.heading.style.display=this.pipeline?.normalized.config.show?.loading===false?'none':'';
    }
    return true;
   }
   private color(value?:string):string|undefined{
    if(!value)return undefined;
    const m=/^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    return m?getComputedStyle(this).getPropertyValue(m[1]!).trim()||undefined:value;
   }
   private clearActions():void{for(const cleanup of this.actionCleanup)cleanup();this.actionCleanup=[];}
   private actionElement(actions:HeaderActions|undefined,entity:string|undefined,disabled:boolean):HTMLElement{
    const active=!disabled&&(['tap','hold','double_tap'] as const).some(g=>{const a=actionFor(actions,g,entity);return a&&a.action!=='none';});
    if(!active)return document.createElement('div');
    const button=document.createElement('button');button.type='button';button.style.cssText='all:unset;display:block;cursor:pointer;outline-offset:3px';
    this.actionCleanup.push(bindGestures(button,actions,entity,g=>{if(!this.isConnected||!this.latestHass)return;void executeAction(this,this.latestHass,actions,g,entity).catch(e=>{this.heading.style.display='';this.heading.textContent='OpenCharts DEV — '+String(e);});}));return button;
   }
   private paintHeaderValue(item:HTMLElement,v:HeaderValue,model:ChartModel):void{
    const value=item.querySelector<HTMLElement>('[data-role=header-value]')!;
    value.style.color=v.value!==null&&v.thresholds?.length?thresholdColor(v.value,v.thresholds.map(t=>({...t,color:this.color(t.color)})),this.color(v.color)??'#5470c6',v.stepped):this.color(v.color)??'var(--primary-text-color)';
    value.textContent=seriesValue(v.value,model.numberLocale??model.locale,v.precision,v.unit,v.durationFormatter);
    const label=item.querySelector<HTMLElement>('[data-role=header-name]');if(label)label.textContent=v.name;
   }
   private updateRawHeader(hass:HassLike):void{
    const model=this.lastModel;if(!model||this.graph.style.display==='none'||!this.pipeline?.refreshRawHeader)return;
    const updated=this.pipeline.refreshRawHeader(model,hass);if(updated===model)return;this.lastModel=updated;
    const values=updated.header?.values??[],items=Array.from(this.header.querySelectorAll<HTMLElement>('[data-header-index]'));
    if(items.length===values.length&&items.every((item,i)=>item.dataset.headerIndex===String(values[i]?.sourceIndex))){
     // Keep the bound action control alive when only value/name/unit changed.
     for(const [i,item] of items.entries())if(values[i]!==model.header?.values[i])this.paintHeaderValue(item,values[i]!,updated);
    }else this.renderHeader(updated);
   }
   private renderHeader(model:ChartModel):void{
    this.clearActions();
    this.header.replaceChildren();this.header.style.display=model.header?'block':'none';
    this.container.removeAttribute('header');this.header.style.position='';this.header.style.zIndex='';this.header.style.top='';this.header.style.left='';
    if(!model.header)return;
    const h=model.header;
    if(h.standard&&h.title)this.container.setAttribute('header',h.title);
    if(h.floating){this.header.style.position='absolute';this.header.style.zIndex='2';this.header.style.top='0';this.header.style.left='0';}
    if(h.title&&!h.standard){const title=this.actionElement(h.actions,undefined,!!h.disableActions);title.textContent=h.title;title.style.fontSize='20px';title.style.fontWeight='500';title.style.marginBottom='8px';this.header.append(title);}
    const row=document.createElement('div');row.style.cssText='display:flex;flex-wrap:wrap;gap:16px';
    for(const v of h.values){
     const item=this.actionElement(v.actions,v.entity,!!h.disableActions),value=document.createElement('div');
     if(v.sourceIndex!==undefined)item.dataset.headerIndex=String(v.sourceIndex);
     value.style.fontSize='24px';value.dataset.role='header-value';item.append(value);
     if(v.showName){const label=document.createElement('div');label.dataset.role='header-name';label.style.cssText='font-size:12px;color:var(--secondary-text-color)';item.append(label);}
     this.paintHeaderValue(item,v,model);row.append(item);
    }
    this.header.append(row);
   }
   private renderToolbar(model:ChartModel):void{
    this.toolbar.replaceChildren();const p=responsivePresentation(model.presentation,window.innerWidth),labels=chartLocalePack(p)?.toolbar,tools=p?.zoom?.tools,download=p?.download,selection=p?.selection?.toolbar,custom=p?.customToolbarIcons;
    if(labels?.menu!==undefined){this.toolbar.setAttribute('role','group');this.toolbar.setAttribute('aria-label',labels.menu);}else{this.toolbar.removeAttribute('role');this.toolbar.removeAttribute('aria-label');}
    this.toolbar.style.display=tools||download||selection||custom?.length?'flex':'none';const offset=p?.toolbarOffset;this.toolbar.style.position=offset?'relative':'';this.toolbar.style.left=offset?offset[0]+'px':'';this.toolbar.style.top=offset?offset[1]+'px':'';if(!tools&&!download&&!selection&&!custom?.length)return;
    const items:[ZoomAction,string,string][]=[['zoom',labels?.selectionZoom??'Zoom mode','↔'],['zoomin',labels?.zoomIn??'Zoom in','+'],['zoomout',labels?.zoomOut??'Zoom out','−'],['pan',labels?.pan??'Pan mode',labels?.pan??'↔ Pan'],['reset',labels?.reset??'Reset zoom',labels?.reset??'Reset'],['selection',labels?.selection??'Select range',labels?.selection??'Select']];
    for(const [action,label,text] of items)if(action==='selection'?selection:tools?.[action]){
     const button=document.createElement('button');button.type='button';showToolbarGraphic(button,p?.toolbarGraphics?.[action],text);button.title=label;button.setAttribute('aria-label',label);button.style.cssText='font:inherit;color:var(--primary-text-color);background:var(--secondary-background-color,transparent);border:1px solid var(--divider-color,#888);border-radius:4px;padding:2px 6px;cursor:pointer';button.addEventListener('click',()=>this.renderer?.zoom(action));this.toolbar.append(button);
    }
    if(download)for(const format of ['csv','png','svg'] as ExportFormat[]){
     const button=document.createElement('button');button.type='button';showToolbarGraphic(button,p?.toolbarGraphics?.download,format.toUpperCase(),true);const label=labels?.[format==='csv'?'exportToCSV':format==='png'?'exportToPNG':'exportToSVG']??(labels?.download??'Download')+' '+format.toUpperCase();button.setAttribute('aria-label',label);button.title=label;button.addEventListener('click',()=>{try{
      const result=this.renderer?.exportFile(format);if(!result)return;const a=document.createElement('a'),url=result.dataUrl?result.data:URL.createObjectURL(new Blob([result.data],{type:result.mime}));a.href=url;a.download=result.filename;document.body.append(a);a.click();a.remove();if(!result.dataUrl)setTimeout(()=>URL.revokeObjectURL(url),1000);
     }catch(e){this.heading.style.display='';this.heading.textContent='OpenCharts DEV — '+String(e);}});this.toolbar.append(button);
    }
    for(const [i,item] of (custom??[]).entries()){const button=document.createElement('button');button.type='button';const label=item.title??'Custom action '+(i+1);button.title=label;button.setAttribute('aria-label',label);button.style.cssText='font:inherit;color:var(--primary-text-color);background:var(--secondary-background-color,transparent);border:1px solid var(--divider-color,#888);border-radius:4px;padding:2px 6px;cursor:pointer';showToolbarGraphic(button,item.graphic,label);if(item.classes?.length)button.classList.add(...item.classes);button.disabled=!item.click;if(item.click)button.addEventListener('click',e=>{try{this.renderer?.invokeToolbar(item.click!,e);}catch(error){this.heading.style.display='';this.heading.textContent='OpenCharts DEV — '+String(error);}});this.toolbar.insertBefore(button,this.toolbar.children[item.index??this.toolbar.children.length]??null);}
   }
   private renderFooter(model:ChartModel):void{
    const s=model.status;const parts:string[]=[];if(s?.lastUpdated!==undefined)parts.push(timeLabel(s.lastUpdated,model,true));if(s?.version)parts.push(s.version);this.footer.textContent=parts.join(' · ');this.footer.style.display=parts.length?'block':'none';
   }
   private applyHeight(p:ChartPresentation|undefined,brushHeight=0):void{
    const q=responsivePresentation(p,window.innerWidth),h=q?.height;
    this.graph.style.width=q?.width??'100%';const measured=this.graph.clientWidth||this.clientWidth||480;
    // Apex auto maps to proportional chart width, with a usable minimum.
    const height=typeof h==='number'?h:h==='auto'?Math.max(180,Math.round(measured/1.618)):280;
    const section=!!this.pipeline?.normalized.config.section_mode;
    this.graph.style.flex=section&&h===undefined?'1 1 0px':'';
    this.graph.style.height=section&&h===undefined?'auto':(height+brushHeight)+'px';
    const circular=['pie','donut','radialBar'].includes(this.pipeline?.normalized.config.chart_type??'');
    this.graph.style.marginBottom=q?.parentHeightOffset!==undefined&&!q.sparkline&&!circular?Math.max(0,q.parentHeightOffset)+'px':'';
    this.graph.style.transform=q?.chartOffsetX!==undefined||q?.chartOffsetY!==undefined?'translate('+(q.chartOffsetX??0)+'px, '+(q.chartOffsetY??0)+'px)':'';
   }
   private themed(source:ChartModel):ChartModel{
    const model=projectClassStyles(responsiveModel(source,window.innerWidth),this.graph),computed=getComputedStyle(this),cache=new Map<string,string>();
    // Resolve only color-bearing properties of the validated presentation.
    // Never traverse callbacks, arbitrary point metadata or resource URLs.
    const color=(value:string):string=>{const key=/^var\(\s*(--[\w-]+)\s*\)$/.exec(value);if(!key)return value;const old=cache.get(value);if(old!==undefined)return old;const candidate=computed.getPropertyValue(key[1]!).trim(),resolved=ecColor.parse(candidate)?candidate:'#5470c6';cache.set(value,resolved);return resolved;};
    const colorKey=(key:string)=>/(?:color|colors)$/i.test(key)||['foreground','background','fill','stroke','upward','downward','upper','lower'].includes(key);
    const paint=<T>(value:T,key=''):T=>{
     if(typeof value==='string')return (colorKey(key)?color(value):value) as T;
     if(Array.isArray(value)){const next=value.map(v=>paint(v,key));return (next.some((v,i)=>v!==value[i])?next:value) as T;}
     if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype){const entries=Object.entries(value),next=entries.map(([k,v])=>[k,k==='meta'||k==='responsive'||k==='data'?v:paint(v,k)] as const);return (next.some((e,i)=>e[1]!==entries[i]![1])?Object.fromEntries(next):value) as T;}
     return value;
    };
    const series=(s:ChartModel['series'][number]):ChartModel['series'][number]=>({...s,color:s.color===undefined?undefined:color(s.color),strokeColor:s.strokeColor===undefined?undefined:color(s.strokeColor),thresholds:s.thresholds?.map(t=>paint(t)),thresholdBase:paint(s.thresholdBase),pointAppearance:s.pointAppearance?Object.fromEntries(Object.entries(s.pointAppearance).map(([t,d])=>[t,paint(d)])):undefined});
    return {...model,presentation:paint(model.presentation),axes:model.axes.map(a=>paint(a)),brush:model.brush?{...model.brush,paint:paint(model.brush.paint),layout:paint(model.brush.layout),structured:paint(model.brush.structured),series:model.brush.series.map(series)}:undefined,textColor:computed.getPropertyValue('--primary-text-color').trim()||computed.color,series:model.series.map(series),nowMarker:paint(model.nowMarker)};
   }
   private readonly windowResize=()=>this.handleResize('window');
   private handleResize(origin:'window'|'parent'):void{
    const renderer=this.renderer;if(!renderer||this.blockedByEntities||this.graph.style.display==='none')return;const model=this.lastModel,base=model?.presentation??this.pipeline?.presentation,p=responsivePresentation(base,window.innerWidth);
    if(origin==='window'&&p?.redrawOnWindowResize===false||origin==='parent'&&p?.redrawOnParentResize===false)return;
    const changed=this.lastResponsiveWidth!==window.innerWidth;this.lastResponsiveWidth=window.innerWidth;
    this.applyHeight(base,model?.brush?model.brush.height+38:0);renderer.resize();if(changed&&model){renderer.render(this.themed(model));this.renderToolbar(model);}
   }
   private start():void{
    if(!this.mode||!this.isConnected||this.renderer)return;
    this.lastResponsiveWidth=window.innerWidth;this.applyHeight(this.pipeline?.presentation,this.lastModel?.brush?this.lastModel.brush.height+38:0);
    this.renderer=new EChartsRenderer(factory(this.graph));
    this.observer=new ResizeObserver(()=>this.handleResize('parent'));this.observer.observe(this.graph);this.observer.observe(this);
    window.addEventListener('resize',this.windowResize);
    if(this.mode==='demo'){
     this.heading.style.display='';this.heading.textContent='OpenCharts 0.1 DEV — synthetic data';
     this.renderer.render(this.themed(demoModel()));return;
    }
    this.heading.textContent='OpenCharts DEV — loading';this.heading.style.display=this.pipeline?.normalized.config.show?.loading===false?'none':'';
    if(this.latestHass&&this.checkEntities(this.latestHass))this.queue(0);
    const interval=this.pipeline?.normalized.updateInterval;
    if(interval!==undefined)this.intervalTimer=setInterval(()=>this.queue(0),interval);
   }
   private queue(delay:number):void{
    if(this.mode!=='live'||!this.renderer||!this.latestHass||this.blockedByEntities)return;
    if(this.delayTimer!==undefined)return; // coalesce frequent state notifications without starvation
    const generation=this.generation;
    this.delayTimer=setTimeout(()=>{
     if(generation!==this.generation)return;
     this.delayTimer=undefined;void this.refresh(generation);
    },delay);
   }
   private async refresh(generation:number):Promise<void>{
    if(generation!==this.generation||!this.pipeline||!this.latestHass||!this.renderer||this.blockedByEntities)return;
    const pipeline=this.pipeline,hass=this.latestHass,renderer=this.renderer;
    if(this.activeUpdates.has(pipeline)){this.pending=true;return;}
    this.activeUpdates.add(pipeline);
    try{
     const zone=hass.locale?.time_zone==='server'?hass.config?.time_zone:undefined;
     pipeline.setEditorMode?.(findLovelace()?.editMode===true);
     let model=await pipeline.update(hass,new Date(),zone);
     if(generation!==this.generation||renderer!==this.renderer)return;
     // A raw state can change while the recorder request is in flight.
     if(this.latestHass&&this.latestHass!==hass)model=pipeline.refreshRawHeader?.(model,this.latestHass)??model;
     const recovering=this.graph.style.display==='none';this.graph.style.display='';this.lastModel=model;this.lastResponsiveWidth=window.innerWidth;this.applyHeight(model.presentation,model.brush?model.brush.height+38:0);if(recovering)renderer.resize();renderer.render(this.themed(model));this.renderHeader(model);this.renderFooter(model);this.renderToolbar(model);this.heading.textContent='OpenCharts DEV — data loaded';this.heading.style.display='none';
    }catch(error){
     if(generation===this.generation){this.heading.style.display='';this.heading.textContent='OpenCharts DEV — '+(error instanceof Error?error.message:String(error));}
    }finally{
     this.activeUpdates.delete(pipeline);
     if(this.pipeline===pipeline&&this.pending){this.pending=false;this.queue(0);}
    }
   }
 }
 customElements.define('opencharts-card',OpenChartsCard);
 const registry=window as unknown as {customCards?:Array<{type:string;name:string;description:string;preview?:boolean}>};
 registry.customCards=registry.customCards??[];
 if(!registry.customCards.some(c=>c.type==='opencharts-card'))registry.customCards.push({type:'opencharts-card',name:'OpenCharts Card (DEV)',description:'Experimental ECharts-based chart card; configure manually using YAML.',preview:false});
}
