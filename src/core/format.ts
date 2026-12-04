import type {ChartModel} from './model.js';
export function formatValue(value:number|null,locale?:string,precision=1):string {
 if(value===null||!Number.isFinite(value))return 'N/A';
 return new Intl.NumberFormat(locale,{maximumFractionDigits:precision}).format(value);
}
export function timeLabel(value:number,m:Pick<ChartModel,'locale'|'timeZone'|'hours12'|'start'|'end'>,full=false):string {
 const long=full||((m.end??0)-(m.start??0)>86400000);
 return new Intl.DateTimeFormat(m.locale,{timeZone:m.timeZone,hour:'2-digit',minute:'2-digit',hour12:m.hours12,...(long?{day:'2-digit',month:'2-digit'}:{})}).format(value);
}

const dateTokens=/yyyy|yy|MMMM|MMM|MM|M|dd|d|HH|H|hh|h|mm|m|ss|s|tt/g;
export function validDatePattern(pattern:string):boolean{
 return pattern.length>0&&pattern.length<=100&&!/[a-zA-Z]/.test(pattern.replace(dateTokens,''));
}
export function formatDatePattern(timestamp:number,pattern:string,m:Pick<ChartModel,'locale'|'timeZone'>):string{
 const parts=(options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(m.locale,{...options,timeZone:m.timeZone}).formatToParts(timestamp);
 const part=(type:string,options:Intl.DateTimeFormatOptions)=>parts(options).find(p=>p.type===type)?.value??'';
 return pattern.replace(dateTokens,t=>{
  if(t==='yyyy'||t==='yy')return part('year',{year:t==='yyyy'?'numeric':'2-digit'});
  if(t==='MMMM'||t==='MMM'||t==='MM'||t==='M')return part('month',{month:t==='MMMM'?'long':t==='MMM'?'short':t==='MM'?'2-digit':'numeric'});
  if(t==='dd'||t==='d')return part('day',{day:t==='dd'?'2-digit':'numeric'});
  if(t==='HH'||t==='H'||t==='hh'||t==='h')return part('hour',{hour:t.length===2?'2-digit':'numeric',hourCycle:t[0]==='H'?'h23':'h12'});
  if(t==='mm'||t==='m')return part('minute',{hour:'numeric',minute:t==='mm'?'2-digit':'numeric'});
  if(t==='ss'||t==='s')return part('second',{minute:'numeric',second:t==='ss'?'2-digit':'numeric'});
  return part('dayPeriod',{hour:'numeric',hour12:true});
 });
}

export function seriesValue(value:number|null,locale:string|undefined,precision:number|undefined,unit?:string,duration?:import('./model.js').DurationFormatter):string{
 return duration?duration(value):formatValue(value,locale,precision)+(unit?' '+unit:'');
}
