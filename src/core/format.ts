import type {ChartModel} from './model.js';
export function formatValue(value:number|null,locale?:string,precision=1):string {
 if(value===null||!Number.isFinite(value))return 'N/A';
 return new Intl.NumberFormat(locale,{maximumFractionDigits:precision}).format(value);
}
export function timeLabel(value:number,m:Pick<ChartModel,'locale'|'timeZone'|'hours12'|'start'|'end'>,full=false):string {
 const long=full||((m.end??0)-(m.start??0)>86400000);
 return new Intl.DateTimeFormat(m.locale,{timeZone:m.timeZone,hour:'2-digit',minute:'2-digit',hour12:m.hours12,...(long?{day:'2-digit',month:'2-digit'}:{})}).format(value);
}

const dateTokens=/\\.|yyyy|yy|y|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|fff|ff|f|TT|T|tt|t|K/g;
export function validDatePattern(pattern:string):boolean{
 return pattern.length>0&&pattern.length<=100&&!pattern.endsWith('\\')&&!/[a-zA-Z]/.test(pattern.replace(dateTokens,''));
}
export function formatDatePattern(timestamp:number,pattern:string,m:Pick<ChartModel,'locale'|'timeZone'>):string{
 const parts=(options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(m.locale,{...options,timeZone:m.timeZone}).formatToParts(timestamp);
 const part=(type:string,options:Intl.DateTimeFormatOptions)=>parts(options).find(p=>p.type===type)?.value??'';
 const clock=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:m.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(timestamp).map(p=>[p.type,p.value]));
 const h=Number(clock.hour),ms=new Date(timestamp).getUTCMilliseconds(),period=h<12?'AM':'PM';
 const pad=(v:number,n=2)=>String(v).padStart(n,'0');
 return pattern.replace(dateTokens,t=>{
  if(t.startsWith('\\'))return t.slice(1);
  if(t==='yyyy'||t==='y')return clock.year??'';if(t==='yy')return (clock.year??'').slice(-2);
  if(t==='MMMM'||t==='MMM')return part('month',{month:t==='MMMM'?'long':'short'});
  if(t==='MM'||t==='M')return t==='MM'?clock.month??'':String(Number(clock.month));
  if(t==='dddd'||t==='ddd')return part('weekday',{weekday:t==='dddd'?'long':'short'});
  if(t==='dd'||t==='d')return t==='dd'?clock.day??'':String(Number(clock.day));
  if(t==='HH'||t==='H')return t==='HH'?pad(h):String(h);
  if(t==='hh'||t==='h')return t==='hh'?pad(h%12||12):String(h%12||12);
  if(t==='mm'||t==='m')return t==='mm'?clock.minute??'':String(Number(clock.minute));
  if(t==='ss'||t==='s')return t==='ss'?clock.second??'':String(Number(clock.second));
  if(t==='fff')return pad(ms,3);if(t==='ff')return pad(Math.round(ms/10));if(t==='f')return String(Math.round(Math.round(ms/10)/10));
  if(t==='TT')return period;if(t==='T')return period[0]!;if(t==='tt')return period.toLowerCase();if(t==='t')return period[0]!.toLowerCase();
  const zone=new Intl.DateTimeFormat('en-GB',{timeZone:m.timeZone,timeZoneName:'longOffset'}).formatToParts(timestamp).find(p=>p.type==='timeZoneName')?.value??'GMT';
  return m.timeZone==='UTC'||zone==='GMT'||zone==='GMT+00:00'||zone==='GMT-00:00'?'Z':zone.replace(/^GMT/,'');
 });
}

export function seriesValue(value:number|null,locale:string|undefined,precision:number|undefined,unit?:string,duration?:import('./model.js').DurationFormatter):string{
 return duration?duration(value):formatValue(value,locale,precision)+(unit?' '+unit:'');
}
