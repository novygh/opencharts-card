import type {Point,StructuredKind,StructuredPoint} from './model.js';
export function structuredKind(value:unknown):value is StructuredKind{return value==='candlestick'||value==='boxPlot'||value==='bubble'||value==='rangeBar'||value==='rangeArea';}
export const structuredFields:Record<StructuredKind,readonly string[]>={candlestick:['Open','High','Low','Close'],boxPlot:['Min','Q1','Median','Q3','Max'],bubble:['Y','Z'],rangeBar:['Low','High'],rangeArea:['Low','High']};
export function structuredPrimary(kind:StructuredKind,v:readonly number[]|null):number|null{return v===null?null:v[kind==='candlestick'?3:kind==='boxPlot'?2:kind==='rangeBar'||kind==='rangeArea'?1:0]!;}
export function structuredExtent(kind:StructuredKind,v:readonly number[]):readonly [number,number]{return kind==='bubble'?[v[0]!,v[0]!]:kind==='candlestick'?[v[2]!,v[1]!]:kind==='boxPlot'?[v[0]!,v[4]!]:[v[0]!,v[1]!];}
export function structuredRows(raw:unknown,kind:StructuredKind,offset=0):StructuredPoint[]{
 if(!Array.isArray(raw)||raw.length>20000)throw Error('Structured data_generator requires an array of at most 20000 points');
 let last=-Infinity;const n=structuredFields[kind].length;
 return raw.map((entry,i)=>{const path='Structured '+kind+' data_generator point '+i;let x:unknown,v:unknown;
  if(Array.isArray(entry)){x=entry[0];v=entry.length===2?entry[1]:entry.slice(1);}
  else if(entry&&typeof entry==='object'){const row=entry as Record<string,unknown>;x=row.x;v=kind==='bubble'&&row.z!==undefined?[row.y,row.z]:row.y;}
  else throw Error(path+' must be a tuple or an x/y object');
  const timestamp=(x instanceof Date?x.getTime():typeof x==='number'?x:NaN)-offset;
  if(!Number.isFinite(timestamp)||timestamp<=last||Math.abs(timestamp)>8.64e15)throw Error(path+' requires distinct ascending finite epoch timestamps');last=timestamp;
  if(v===null)return [timestamp,null];
  if(!Array.isArray(v)||v.length!==n||v.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error(path+' requires '+n+' finite values');
  const a=v as number[];
  if(kind==='candlestick'&&(a[1]!<Math.max(a[0]!,a[2]!,a[3]!)||a[2]!>Math.min(a[0]!,a[1]!,a[3]!)))throw Error(path+' has invalid OHLC bounds');
  if(kind==='boxPlot'&&a.some((x,j)=>j>0&&x<a[j-1]!))throw Error(path+' requires ordered quartiles');
  if((kind==='rangeBar'||kind==='rangeArea')&&a[0]!>a[1]!)throw Error(path+' requires low <= high');
  if(kind==='bubble'&&a[1]!<0)throw Error(path+' requires nonnegative Z size');
  return [timestamp,[...a]];
 });
}

// Window membership follows the reference Range.getMinYMaxY endpoint
// contract: clamp the first and last row indices to an inclusive interval.
// In an empty gap this retains the next row (or the final row beyond the
// series), rather than fabricating a scalar value or discarding tuple fields.
export function structuredWindowExtent(kind:StructuredKind,rows:readonly StructuredPoint[],min:number,max:number):readonly [number,number]|undefined{
 if(!rows.length||!Number.isFinite(min)||!Number.isFinite(max)||min>max)return undefined;
 let left=0,right=rows.length-1;
 while(left<right){const mid=Math.floor((left+right)/2);if(rows[mid]![0]<min)left=mid+1;else right=mid;}
 const first=left;right=rows.length-1;
 while(left<right){const mid=Math.ceil((left+right)/2);if(rows[mid]![0]>max)right=mid-1;else left=mid;}
 let lo=Infinity,hi=-Infinity;
 for(let i=first;i<=left;i++){const value=rows[i]![1];if(value===null)continue;const [a,b]=structuredExtent(kind,value);lo=Math.min(lo,a);hi=Math.max(hi,b);}
 return Number.isFinite(lo)&&Number.isFinite(hi)?[lo,hi]:undefined;
}

// Inclusive first/last endpoint scan from the pinned scalar Range.getMinYMaxY.
// Scalar data_generator rows may repeat timestamps; retain source order.
export function scalarWindowExtent(rows:readonly Point[],min:number,max:number):readonly [number,number]|undefined{
 if(!rows.length||!Number.isFinite(min)||!Number.isFinite(max)||min>max)return undefined;
 let first=0,last=rows.length-1;
 while(first<last&&rows[first]![0]<min)first++;
 while(last>first&&rows[last]![0]>max)last--;
 let lo=Infinity,hi=-Infinity;
 for(let i=first;i<=last;i++){const value=rows[i]![1];if(value===null||!Number.isFinite(value))continue;lo=Math.min(lo,value);hi=Math.max(hi,value);}
 return Number.isFinite(lo)&&Number.isFinite(hi)?[lo,hi]:undefined;
}
