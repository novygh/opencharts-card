import type {ChartModel,ChartPresentation,ChartLocale,NumberLocale} from './model.js';
export function chartLocalePack(p:ChartPresentation|undefined):ChartLocale|undefined{return p?.locales?.find(l=>l.name===(p.defaultLocale??'en'));}
export function chartDateLocale(m:Pick<ChartModel,'locale'|'presentation'>):string|undefined{const locale=m.presentation?.defaultLocale;if(locale)try{if(Intl.DateTimeFormat.supportedLocalesOf([locale]).length)return locale;}catch{}return m.locale;}
// Intl construction is costly per point. Small FIFO caches are bounded across
// all card instances; implicit browser time zones remain uncached so device
// zone changes cannot leave a stale formatter in a long-lived dashboard.
const numberFormats=new Map<string,Intl.NumberFormat>(),dateFormats=new Map<string,Intl.DateTimeFormat>();
function bounded<T>(cache:Map<string,T>,key:string,limit:number,make:()=>T):T{
 const known=cache.get(key);if(known!==undefined)return known;
 const value=make();if(cache.size>=limit)cache.delete(cache.keys().next().value!);cache.set(key,value);return value;
}
function localeKey(locale?:string):string{return locale===undefined?'default:'+(typeof navigator!=='undefined'?navigator.language:''):'explicit:'+locale;}
function numberFormat(locale:string|string[]|undefined,precision:number):Intl.NumberFormat{
 const key=JSON.stringify([Array.isArray(locale)?locale:localeKey(locale),precision]);
 return bounded(numberFormats,key,64,()=>{try{return new Intl.NumberFormat(locale,{maximumFractionDigits:precision});}catch(error){if(!(error instanceof RangeError))throw error;return new Intl.NumberFormat(undefined,{maximumFractionDigits:precision});}});
}
function numberLocale(locale:string|NumberLocale|undefined):string|string[]|undefined{
 if(typeof locale==='string')return locale;
 if(!locale)return undefined;
 switch(locale.number_format){
  case 'comma_decimal':return ['en-US','en'];
  case 'decimal_comma':return ['de','es','it'];
  case 'space_comma':return ['fr','sv','cs'];
  case 'system':return undefined;
  default:return locale.language;
 }
}
function dateFormat(locale:string|undefined,options:Intl.DateTimeFormatOptions):Intl.DateTimeFormat{
 if(options.timeZone===undefined)return new Intl.DateTimeFormat(locale,options);
 return bounded(dateFormats,JSON.stringify([localeKey(locale),options]),96,()=>new Intl.DateTimeFormat(locale,options));
}
export function formatValue(value:number|null,locale?:string|NumberLocale,precision=1):string {
 if(value===null||!Number.isFinite(value))return 'N/A';
 // The pinned HA helper's 'none' mode rounds without grouping or localization.
 if(typeof locale==='object'&&locale.number_format==='none'){
  const factor=10**precision,rounded=Math.round(value*factor)/factor;
  return String(Number.isFinite(rounded)?rounded:value);
 }
 return numberFormat(numberLocale(locale),precision).format(value);
}
// HA explicit clock preference overrides language; the card's explicit setting overrides both.
export function resolveHours12(explicit:boolean|undefined,locale?:{language?:string;time_format?:string},cardLocale?:string):boolean{
 if(explicit!==undefined)return explicit;
 if(locale?.time_format==='12')return true;if(locale?.time_format==='24')return false;
 const lang=locale?.time_format==='system'?(typeof navigator==='undefined'?undefined:navigator.language):locale?.time_format==='language'?locale.language:cardLocale??locale?.language;
 try{return new Intl.DateTimeFormat(lang,{hour:'numeric'}).resolvedOptions().hour12??false;}catch{return false;}
}
export function timeLabel(value:number,m:Pick<ChartModel,'locale'|'timeZone'|'hours12'|'start'|'end'>,full=false):string {
 const long=full||((m.end??0)-(m.start??0)>86400000);
 return dateFormat(m.locale,{timeZone:m.timeZone,hour:'2-digit',minute:'2-digit',hour12:m.hours12,...(long?{day:'2-digit',month:'2-digit'}:{})}).format(value);
}

// Original extrema labels include seconds and omit the date on same-day windows.
export function extremaTimeLabel(value:number,m:Pick<ChartModel,'locale'|'timeZone'|'hours12'|'start'|'end'>):string{
 const day=(t:number)=>dateFormat('en-CA',{timeZone:m.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
 const same=m.start!==undefined&&m.end!==undefined&&day(m.start)===day(m.end);
 return dateFormat(m.locale,{timeZone:m.timeZone,timeStyle:'medium',...(same?{}:{dateStyle:'medium'}),...(m.hours12?{hour12:true}:{hourCycle:'h23'})}).format(value);
}

const dateTokens=/\\.|yyyy|yy|y|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|fff|ff|f|TT|T|tt|t|K/g;
export function validDatePattern(pattern:string):boolean{
 return pattern.length>0&&pattern.length<=100&&!pattern.endsWith('\\')&&!/[a-zA-Z]/.test(pattern.replace(dateTokens,''));
}
export function formatDatePattern(timestamp:number,pattern:string,m:Pick<ChartModel,'locale'|'timeZone'|'presentation'>):string{
 const pack=chartLocalePack(m.presentation),locale=chartDateLocale(m);
 const parts=(options:Intl.DateTimeFormatOptions)=>dateFormat(locale,{...options,timeZone:m.timeZone}).formatToParts(timestamp);
 const part=(type:string,options:Intl.DateTimeFormatOptions)=>parts(options).find(p=>p.type===type)?.value??'';
 const clock=Object.fromEntries(dateFormat('en-GB',{timeZone:m.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(timestamp).map(p=>[p.type,p.value]));
 const h=Number(clock.hour),ms=new Date(timestamp).getUTCMilliseconds(),period=h<12?'AM':'PM';
 const pad=(v:number,n=2)=>String(v).padStart(n,'0');
 return pattern.replace(dateTokens,t=>{
  if(t.startsWith('\\'))return t.slice(1);
  if(t==='yyyy'||t==='y')return clock.year??'';if(t==='yy')return (clock.year??'').slice(-2);
  if(t==='MMMM'||t==='MMM')return (t==='MMMM'?pack?.months:pack?.shortMonths)?.[Number(clock.month)-1]??part('month',{month:t==='MMMM'?'long':'short'});
  if(t==='MM'||t==='M')return t==='MM'?clock.month??'':String(Number(clock.month));
  if(t==='dddd'||t==='ddd'){const weekday=new Date(Date.UTC(Number(clock.year),Number(clock.month)-1,Number(clock.day))).getUTCDay();return (t==='dddd'?pack?.days:pack?.shortDays)?.[weekday]??part('weekday',{weekday:t==='dddd'?'long':'short'});}
  if(t==='dd'||t==='d')return t==='dd'?clock.day??'':String(Number(clock.day));
  if(t==='HH'||t==='H')return t==='HH'?pad(h):String(h);
  if(t==='hh'||t==='h')return t==='hh'?pad(h%12||12):String(h%12||12);
  if(t==='mm'||t==='m')return t==='mm'?clock.minute??'':String(Number(clock.minute));
  if(t==='ss'||t==='s')return t==='ss'?clock.second??'':String(Number(clock.second));
  if(t==='fff')return pad(ms,3);if(t==='ff')return pad(Math.round(ms/10));if(t==='f')return String(Math.round(Math.round(ms/10)/10));
  if(t==='TT')return period;if(t==='T')return period[0]!;if(t==='tt')return period.toLowerCase();if(t==='t')return period[0]!.toLowerCase();
  const zone=dateFormat('en-GB',{timeZone:m.timeZone,timeZoneName:'longOffset'}).formatToParts(timestamp).find(p=>p.type==='timeZoneName')?.value??'GMT';
  return m.timeZone==='UTC'||zone==='GMT'||zone==='GMT+00:00'||zone==='GMT-00:00'?'Z':zone.replace(/^GMT/,'');
 });
}

export function seriesValue(value:number|null,locale:string|NumberLocale|undefined,precision:number|undefined,unit?:string,duration?:import('./model.js').DurationFormatter):string{
 return duration?duration(value):formatValue(value,locale,precision)+(unit?' '+unit:'');
}
