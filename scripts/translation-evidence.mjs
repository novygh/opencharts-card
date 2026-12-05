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
function collectEvidence(v:unknown,p:string,paths:Set<string>,depth=0){
 if(depth>100||!v||typeof v!=='object')return;
 if(Array.isArray(v)){for(const item of v)collectEvidence(item,p,paths,depth+1);return;}
 for(const key of Object.keys(v)){
  const path=p?p+'.'+key:key;paths.add(path);
  const d=Object.getOwnPropertyDescriptor(v,key);
  if(d&&'value' in d)collectEvidence(d.value,path,paths,depth+1);
 }
}
function capture<T>(v:unknown,p:string,fn:()=>T):T{
 try{const result=fn();collectEvidence(v,p,evidence.accepted);return result;}
 catch(e){collectEvidence(v,p,evidence.rejected);throw e;}
}
export function translateApex(value:unknown){return capture(value,'',()=>translateApexImpl(value));}
export function translateAxis(value:unknown,path:string){return capture(value,'yaxis',()=>translateAxisImpl(value,path));}
process.once('exit',()=>{evidenceMkdir('.compiled/compatibility',{recursive:true});evidenceWrite('.compiled/compatibility/evidence-${suite}.json',JSON.stringify({accepted:[...evidence.accepted].sort(),rejected:[...evidence.rejected].sort()},null,2)+'\\n');});
`;
   return {contents,loader:'ts'};
  });
 }};
}
