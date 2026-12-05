import type {DataParsing} from './model.js';
// A field path can address an own property only. No prototypes, getters or
// evaluation of expressions supplied in YAML.
function field(row:unknown,path:string):unknown{
 let value=row;
 for(const key of path.split('.')){
  if(!key||['__proto__','prototype','constructor'].includes(key)||value===null||typeof value!=='object')throw Error('Invalid parsing field: '+path);
  const own=Object.getOwnPropertyDescriptor(value,key);
  if(!own||!('value' in own))throw Error('Missing parsing field: '+path);
  value=own.value;
 }
 return value;
}
export function parseGeneratorRows(raw:unknown,mapping:DataParsing):unknown[]{
 if(!Array.isArray(raw)||raw.length>20000)throw Error('Parsed data_generator requires at most 20000 rows');
 return raw.map((row,i)=>{
  if(Array.isArray(row))return row;
  if(!row||typeof row!=='object')throw Error('Invalid parsing row '+i);
  const x=field(row,mapping.x??'x'),keys=mapping.y??'y';
  const y=typeof keys==='string'?field(row,keys):keys.map(k=>field(row,k));
  const t=x instanceof Date?x.getTime():typeof x==='number'?x:typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(x)?Date.parse(x):NaN;
  if(!Number.isFinite(t)||Math.abs(t)>8.64e15)throw Error('Invalid parsing timestamp at row '+i);
  const value=mapping.z===undefined?y:[...(Array.isArray(y)?y:[y]),field(row,mapping.z)];
  if(value!==null&&(Array.isArray(value)?value.some(v=>typeof v!=='number'||!Number.isFinite(v)):typeof value!=='number'||!Number.isFinite(value)))throw Error('Invalid parsing value at row '+i);
  return [t,value];
 });
}
