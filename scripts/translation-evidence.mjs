// Test-only instrumentation: records option paths, never configuration values.
// Successful translation is not a functional assertion or proof of parity.
import {readFileSync} from 'node:fs';
export function translationEvidence(suite){
 return {name:'translation-evidence',setup(build){
  build.onLoad({filter:/[/\\\\]src[/\\\\]legacy[/\\\\]apex-compat\.ts$/},args=>{
   let contents=readFileSync(args.path,'utf8');
   for(const name of ['translateAxis','translateApex']){
    const token='export function '+name+'(';
    if(!contents.includes(token))throw Error('Instrumentation entry missing: '+name);
    contents=contents.replace(token,'function '+name+'Impl(');
   }
   contents+=`
import {mkdirSync as evidenceMkdir,writeFileSync as evidenceWrite} from 'node:fs';
const evidence={accepted:new Set<string>(),rejected:new Set<string>()};
// Retain only one synthetic specimen per path and mutation type; never serialize configuration values.
type Probe={root:unknown;loc:(string|number)[];axis:boolean;axisPath:string};
const simplest=new Map<string,Probe>(),simpleSize=new Map<string,number>();
const invalidObject=new Map<string,Probe>(),invalidContainerType=new Map<string,Probe>(),unknownChild=new Map<string,Probe>();
let auditing=false;
const sentinel='__openchartsAuditUnexpected';
function remember(v:unknown,base:string,axis:boolean,axisPath:string){
 let root:unknown;try{root=structuredClone(v);}catch{return;}
 const size=JSON.stringify(root)?.length??Infinity;
 const record=(map:Map<string,Probe>,p:string,loc:(string|number)[])=>{if(!map.has(p))map.set(p,{root,loc,axis,axisPath});if(map===invalidObject&&size<(simpleSize.get(p)??Infinity)){simplest.set(p,{root,loc,axis,axisPath});simpleSize.set(p,size);}};
 function firstObject(value:unknown,loc:(string|number)[]):(string|number)[]|undefined{if(!value||typeof value!=='object')return undefined;if(!Array.isArray(value))return loc;for(const [i,item] of value.entries()){const found=firstObject(item,[...loc,i]);if(found)return found;}return undefined;}
 function walk(value:unknown,p:string,loc:(string|number)[],depth=0){if(depth>100||!value||typeof value!=='object')return;if(Array.isArray(value)){for(const [i,item] of value.entries())walk(item,p,[...loc,i],depth+1);return;}for(const [key,item] of Object.entries(value)){const path=p?p+'.'+key:key,at=[...loc,key];record(invalidObject,path,at);if(item&&typeof item==='object'){record(invalidContainerType,path,at);const obj=firstObject(item,at);if(obj)record(unknownChild,path,obj);}walk(item,path,at,depth+1);}}
 if(base&&root&&typeof root==='object'){record(invalidContainerType,base,[]);const obj=firstObject(root,[]);if(obj)record(unknownChild,base,obj);}
 walk(root,base,[]);
}
function runProbes(map:Map<string,Probe>,kind:'invalidObject'|'invalidContainerType'|'unknownChild'){
 const result:Record<string,'rejected'|'accepted'>={};
 for(const [path,p] of map){let root=structuredClone(p.root),target:any=root;
  if(kind==='unknownChild'){for(const k of p.loc)target=target[k];target[sentinel]=true;}
  else{const replacement=kind==='invalidObject'?{[sentinel]:true}:'__openchartsAuditInvalidType';if(!p.loc.length)root=replacement;else{for(const k of p.loc.slice(0,-1))target=target[k];target[p.loc[p.loc.length-1]!]=replacement;}}
  try{p.axis?translateAxisImpl(root,p.axisPath):translateApexImpl(root);result[path]='accepted';}catch{result[path]='rejected';}
 }return result;
}
// Remove a field, then try alternatives appropriate to the existing value type.
// This measures observable translator sensitivity, not native renderer equivalence.
function sensitivity(){
 const result:Record<string,{removal:string;alternative:string}>={};
 const signature=(x:unknown)=>JSON.stringify(x,(_k,v)=>typeof v==='function'?'[callback]':v);
 const invoke=(p:Probe,root:unknown)=>p.axis?translateAxisImpl(root,p.axisPath):translateApexImpl(root);
 for(const candidates of [invalidObject,simplest])for(const [path,p] of candidates){
  if(result[path]?.removal==='changed'||result[path]?.alternative==='changed')continue;
  const root=structuredClone(p.root);let target:any=root;for(const k of p.loc.slice(0,-1))target=target[k];const key=p.loc[p.loc.length-1]!,value=target[key],original=signature(invoke(p,root));delete target[key];
  let removal='required',alternative='no-valid-alternative';
  try{removal=signature(invoke(p,root))===original?'unchanged':'changed';}catch{}
  const variants:unknown[]=typeof value==='boolean'?[!value]:typeof value==='number'?[value+1,value-1,0,1,-1,value*2]:typeof value==='string'?(value.startsWith('EVAL:')?[]:[value+'-audit','#654321','left','right','top','bottom','light','dark','solid','gradient','straight','smooth','center','24px','50%','x','y','xy','horizontal','vertical','diagonal1','diagonal2','pattern']):Array.isArray(value)?[[],value.slice(0,-1),value.length?[...value,value[0]]:[]]:value&&typeof value==='object'?[{}]:value===null?[0,1]:[];
  for(const candidate of variants){if(signature(candidate)===signature(value))continue;target[key]=candidate;try{const changed=signature(invoke(p,root))!==original;if(changed){alternative='changed';break;}alternative='unchanged';}catch{}}
  if(removal==='changed'||alternative==='changed'||!result[path]||removal==='required'&&result[path].removal!=='required')result[path]={removal,alternative};
 }return result;
}
function collectEvidence(v:unknown,p:string,paths:Set<string>,depth=0){
 if(depth>100||!v||typeof v!=='object')return;
 if(Array.isArray(v)){for(const item of v)collectEvidence(item,p,paths,depth+1);return;}
 for(const key of Object.keys(v)){
  const path=p?p+'.'+key:key;paths.add(path);
  const d=Object.getOwnPropertyDescriptor(v,key);
  if(d&&'value' in d)collectEvidence(d.value,path,paths,depth+1);
 }
}
function capture<T>(v:unknown,p:string,fn:()=>T,axisPath=''):T{
 if(auditing)return fn();
 try{const result=fn();collectEvidence(v,p,evidence.accepted);remember(v,p,p==='yaxis',axisPath);return result;}
 catch(e){collectEvidence(v,p,evidence.rejected);throw e;}
}
export function translateApex(value:unknown){return capture(value,'',()=>translateApexImpl(value));}
export function translateAxis(value:unknown,path:string){return capture(value,'yaxis',()=>translateAxisImpl(value,path),path);}
process.once('exit',()=>{evidenceMkdir('.compiled/compatibility',{recursive:true});evidenceWrite('.compiled/compatibility/evidence-${suite}.json',JSON.stringify({accepted:[...evidence.accepted].sort(),rejected:[...evidence.rejected].sort(),probes:(()=>{auditing=true;return {invalidObject:runProbes(invalidObject,'invalidObject'),invalidContainerType:runProbes(invalidContainerType,'invalidContainerType'),unknownChild:runProbes(unknownChild,'unknownChild'),sensitivity:sensitivity()};})()},null,2)+'\\n');});
`;
   return {contents,loader:'ts'};
  });
 }};
}
