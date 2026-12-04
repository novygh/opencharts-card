import type {ChartModel} from './model.js';
export function formatValue(value:number|null,locale?:string,precision=1):string {
 if(value===null||!Number.isFinite(value))return 'N/A';
 return new Intl.NumberFormat(locale,{maximumFractionDigits:precision}).format(value);
}
export function timeLabel(value:number,m:Pick<ChartModel,'locale'|'timeZone'|'hours12'|'start'|'end'>,full=false):string {
 const long=full||((m.end??0)-(m.start??0)>86400000);
 return new Intl.DateTimeFormat(m.locale,{timeZone:m.timeZone,hour:'2-digit',minute:'2-digit',hour12:m.hours12,...(long?{day:'2-digit',month:'2-digit'}:{})}).format(value);
}
