import type {HeaderAction,HeaderActions,HeaderHaptic} from '../core/model.js';
export interface ActionHass {states?:Record<string,{state?:string}|undefined>;user?:{id:string};callService?(domain:string,service:string,data?:Record<string,unknown>):Promise<unknown>|unknown}
type Gesture='tap'|'hold'|'double_tap';
function error(path:string):never {throw Error('Unsupported or invalid '+path);}
const validEntity=(v:unknown)=>typeof v==='string'&&/^[a-z0-9_]+\.[a-z0-9_]+$/.test(v);
function validNavigation(v:unknown):v is string{
 if(typeof v!=='string'||!v.startsWith('/')||v.startsWith('//')||/[\x00-\x20\x7f\\]/.test(v))return false;
 try{return new URL(v,'https://opencharts.invalid').origin==='https://opencharts.invalid';}catch{return false;}
}
export function validateActions(value:unknown,path:string,defaultEntity?:string):HeaderActions|undefined{
 if(value===undefined)return undefined;
 if(!value||typeof value!=='object'||Array.isArray(value))error(path);
 const o=value as HeaderActions;
 for(const k of Object.keys(o))if(!['entity','tap_action','hold_action','double_tap_action'].includes(k))error(path+'.'+k);
 if(o.entity!==undefined&&!validEntity(o.entity))error(path+'.entity');
 for(const k of ['tap_action','hold_action','double_tap_action'] as const){
  const a=o[k],p=path+'.'+k;if(a===undefined)continue;
  if(!a||typeof a!=='object'||!['none','more-info','toggle','call-service','navigate','url','fire-dom-event','toggle-menu'].includes(a.action))error(p+'.action');
  const keys=['action','entity','confirmation','haptic',...(a.action==='call-service'?['service','service_data']:a.action==='navigate'?['navigation_path']:a.action==='url'?['url_path']:a.action==='fire-dom-event'?['browser_mod']:[])];
  for(const key of Object.keys(a))if(!keys.includes(key))error(p+'.'+key);
  if(a.haptic!==undefined&&!['success','warning','failure','light','medium','heavy','selection'].includes(a.haptic))error(p+'.haptic');
  if(a.entity!==undefined&&!validEntity(a.entity))error(p+'.entity');
  if(['more-info','toggle'].includes(a.action)&&!validEntity(a.entity??defaultEntity??o.entity))error(p+'.entity');
  if(a.action==='call-service'){
   if(!validEntity(a.service))error(p+'.service');
   if(a.service_data!==undefined&&(!a.service_data||typeof a.service_data!=='object'||Array.isArray(a.service_data)))error(p+'.service_data');
  }
  if(a.action==='navigate'&&!validNavigation(a.navigation_path))error(p+'.navigation_path');
  if(a.action==='url'){
   try{const u=new URL(a.url_path??'');if(!['https:','http:'].includes(u.protocol))error(p+'.url_path');}catch{error(p+'.url_path');}
  }
  if(a.action==='fire-dom-event'&&a.browser_mod!==undefined&&(!a.browser_mod||typeof a.browser_mod!=='object'||Array.isArray(a.browser_mod)))error(p+'.browser_mod');
  if(a.confirmation!==undefined){
   const c=a.confirmation;if(!c||typeof c!=='object'||Array.isArray(c))error(p+'.confirmation');
   for(const key of Object.keys(c))if(!['text','exemptions'].includes(key))error(p+'.confirmation.'+key);
   if(c.text!==undefined&&typeof c.text!=='string')error(p+'.confirmation.text');
   if(c.exemptions!==undefined&&(!Array.isArray(c.exemptions)||c.exemptions.some(e=>!e||typeof e.user!=='string'||Object.keys(e).some(k=>k!=='user'))))error(p+'.confirmation.exemptions');
  }
 }
 return o;
}
export function actionFor(actions:HeaderActions|undefined,gesture:Gesture,entity?:string):HeaderAction|undefined{
 const a=actions?.[gesture+'_action' as 'tap_action'|'hold_action'|'double_tap_action'];
 return a??(gesture==='tap'&&entity?{action:'more-info',entity}:undefined);
}
function haptic(value:HeaderHaptic):void{window.dispatchEvent(new CustomEvent('haptic',{detail:value,bubbles:true,composed:true}));}
export async function executeAction(host:HTMLElement,hass:ActionHass,actions:HeaderActions|undefined,gesture:Gesture,defaultEntity?:string):Promise<void>{
 const a=actionFor(actions,gesture,defaultEntity);if(!a)return;
 // The pinned MIT card selects the per-gesture entity, otherwise the series entity.
 const entity=a.entity??defaultEntity??actions?.entity;
 if(a.confirmation&&!a.confirmation.exemptions?.some(x=>x.user===hass.user?.id)){
  haptic('warning');if(!window.confirm(a.confirmation.text||'Are you sure you want to '+a.action+'?'))return;
 }
 // Accepted by the pinned card schema but has no dispatch case in custom-card-helpers 1.9.0.
 // Preserve its confirmation contract without inventing a menu or sending a service call.
 if(a.action==='toggle-menu'||a.action==='none')return;
 try{
 if(a.action==='more-info'){if(!entity)throw Error('Missing entity for more-info');host.dispatchEvent(new CustomEvent('hass-more-info',{detail:{entityId:entity},bubbles:true,composed:true}));}
 else if(a.action==='fire-dom-event'){host.dispatchEvent(new CustomEvent('ll-custom',{detail:structuredClone(a),bubbles:true,composed:true}));}
 else if(a.action==='navigate'){history.pushState(null,'',a.navigation_path);window.dispatchEvent(new CustomEvent('location-changed',{detail:{replace:false},bubbles:true,composed:true}));}
 else if(a.action==='url')window.open(a.url_path,'_blank','noopener,noreferrer');
 else {
  if(!hass.callService)throw Error('Home Assistant service API unavailable');
  if(a.action==='toggle'){
   if(!entity)throw Error('Missing entity for toggle');
   const state=hass.states?.[entity]?.state;if(state===undefined)throw Error('Missing state for toggle: '+entity);
   const domain=entity.split('.')[0]!,turnOn=['closed','locked','off'].includes(state);
   const service=domain==='lock'?(turnOn?'unlock':'lock'):domain==='cover'?(turnOn?'open_cover':'close_cover'):(turnOn?'turn_on':'turn_off');
   await hass.callService(domain==='group'?'homeassistant':domain,service,{entity_id:entity});
  }
  else if(a.action==='call-service'){const [domain,service]=a.service!.split('.');await hass.callService(domain!,service!,structuredClone(a.service_data??{}));}
 }
 if(a.haptic)haptic(a.haptic);else if(a.action==='toggle'||a.action==='call-service')haptic('success');
 }catch(e){haptic('failure');throw e;}
}
// Arm a hold at 500 ms, but never execute it before a valid release.
export function bindGestures(button:HTMLButtonElement,actions:HeaderActions|undefined,entity:string|undefined,invoke:(g:Gesture)=>void):()=>void{
 const hold=actionFor(actions,'hold',entity)?.action, dbl=actionFor(actions,'double_tap',entity)?.action;
 const controller=new AbortController(),signal=controller.signal;
 let press:ReturnType<typeof setTimeout>|undefined,tap:ReturnType<typeof setTimeout>|undefined;
 let origin:{x:number;y:number;id:number}|undefined,held=false,suppressClick=false;
 const clearPress=()=>{if(press!==undefined)clearTimeout(press);press=undefined;};
 const clearTap=()=>{if(tap!==undefined)clearTimeout(tap);tap=undefined;};
 const cancel=()=>{if(!origin)return;clearPress();origin=undefined;held=false;suppressClick=true;};
 button.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary)return;
  clearPress();held=false;suppressClick=false;origin={x:e.clientX,y:e.clientY,id:e.pointerId};
  if(hold&&hold!=='none')press=setTimeout(()=>{if(!origin)return;held=true;press=undefined;clearTap();},500);
 },{signal});
 button.addEventListener('pointermove',e=>{if(origin?.id===e.pointerId&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>10)cancel();},{signal});
 button.addEventListener('pointerup',e=>{
  if(!origin||origin.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>10){cancel();return;}
  clearPress();origin=undefined;
  if(held){held=false;suppressClick=true;clearTap();invoke('hold');}
 },{signal});
 for(const event of ['pointercancel','pointerleave','lostpointercapture'] as const)button.addEventListener(event,e=>{if(origin?.id===e.pointerId)cancel();},{signal});
 button.addEventListener('contextmenu',e=>{if(hold&&hold!=='none')e.preventDefault();},{signal});
 button.addEventListener('click',e=>{
  e.stopPropagation();
  if(suppressClick){suppressClick=false;return;}
  if(!dbl||dbl==='none'||e.detail===0){clearTap();invoke('tap');return;}
  if(tap!==undefined){clearTap();invoke('double_tap');}else tap=setTimeout(()=>{tap=undefined;invoke('tap');},250);
 },{signal});
 return ()=>{controller.abort();clearPress();clearTap();origin=undefined;};
}
