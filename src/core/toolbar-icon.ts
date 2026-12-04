import type {ToolbarGraphic,ToolbarSvgNode} from './model.js';
const tags=new Set(['svg','g','path','circle','rect','line','polyline','polygon','ellipse']);
const numeric=/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const attrs=new Set(['xmlns','viewBox','width','height','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-miterlimit','opacity','fill-opacity','stroke-opacity','fill-rule','clip-rule','transform','d','cx','cy','r','x','y','x1','y1','x2','y2','rx','ry','points']);
function fail():never{throw Error('Unsafe or unsupported toolbar icon markup');}
function valid(key:string,v:string):boolean{
 if(v.length>2048)return false;
 if(key==='xmlns')return v==='http://www.w3.org/2000/svg';
 if(key==='viewBox'){const p=v.trim().split(/[\s,]+/).map(Number);return p.length===4&&p.every(Number.isFinite)&&p[2]!>0&&p[3]!>0;}
 if(key==='fill'||key==='stroke')return /^(?:#[0-9a-f]{3,8}|[a-z]{1,30}|rgba?\([0-9.,%\s]+\))$/i.test(v);
 if(key==='d')return /^[MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(v);
 if(key==='points')return /^[0-9eE+.,\s-]+$/.test(v);
 if(key==='transform')return /^(?:(?:translate|scale|rotate|matrix|skewX|skewY)\([0-9eE+.,\s-]+\)\s*)+$/.test(v);
 if(key==='stroke-linecap')return /^(?:butt|round|square)$/.test(v);
 if(key==='stroke-linejoin')return /^(?:miter|round|bevel)$/.test(v);
 if(key==='fill-rule'||key==='clip-rule')return /^(?:nonzero|evenodd)$/.test(v);
 if(key==='width'||key==='height'){const q=/^(\d+(?:\.\d+)?)(px|em|%)?$/.exec(v);return !!q&&Number(q[1])>0&&Number(q[1])<=(q[2]==='em'?4:q[2]==='%'?100:128);}
 return numeric.test(v)&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=100000;
}
// Small independent grammar: no raw HTML, external references, CSS, event
// attributes, links, scripts, foreignObject, or entity expansion.
export function parseToolbarGraphic(source:string):ToolbarGraphic{
 const input=source.trim();if(!input||input.length>4096)fail();
 if(!/[<>]/.test(input)){if(input.length>128)fail();return {text:input};}
 const stack:ToolbarSvgNode[]=[],token=/<(\/?)([A-Za-z][A-Za-z0-9]*)([^<>]*?)>/g;
 let root:ToolbarSvgNode|undefined,cursor=0,count=0,match:RegExpExecArray|null;
 while((match=token.exec(input))){
  if(input.slice(cursor,match.index).trim())fail();cursor=token.lastIndex;
  const closing=match[1]==='/',tag=match[2]!,body=match[3]!.trim();if(!tags.has(tag))fail();
  if(closing){if(body||stack.pop()?.tag!==tag)fail();continue;}
  if(++count>32||stack.length>8)fail();const self=body.endsWith('/'),raw=self?body.slice(0,-1).trim():body;
  const node:ToolbarSvgNode={tag,attrs:{},children:[]};
  const attr=/([A-Za-z][A-Za-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m:RegExpExecArray|null,at=0;
  while((m=attr.exec(raw))){if(raw.slice(at,m.index).trim())fail();at=attr.lastIndex;const key=m[1]!,value=m[2]??m[3]??'';if(!attrs.has(key)||Object.hasOwn(node.attrs,key)||!valid(key,value))fail();node.attrs[key]=value;}
  if(raw.slice(at).trim())fail();
  const parent=stack.at(-1);if(parent){if(tag==='svg'||parent.tag!=='svg'&&parent.tag!=='g')fail();parent.children.push(node);}
  else{if(root||tag!=='svg')fail();root=node;}
  if(!self)stack.push(node);
 }
 if(input.slice(cursor).trim()||stack.length||!root)fail();
 if(!root.attrs.width)root.attrs.width='24';if(!root.attrs.height)root.attrs.height='24';
 return {svg:root};
}
