// Deliberately bounded, independent HTML subset for data-derived tooltip content.
const tags=new Set(['div','span','p','b','strong','i','em','u','s','small','sub','sup','br','hr','ul','ol','li','table','thead','tbody','tr','th','td']);
const voidTags=new Set(['br','hr']);
const color=/^(?:#[0-9a-f]{3,8}|[a-z]{1,30}|rgba?\([0-9.,%\s]+\))$/i;
const length=/^(?:0|(?:\d{1,3}(?:\.\d{1,2})?|\.\d{1,2})(?:px|em|rem|%))$/;
export function escapeTooltipText(text:string):string{return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function safeText(text:string):string{return text.replace(/&(?!(?:amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});)/gi,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
export function tooltipClasses(value:string):string|undefined{const tokens=value.trim().split(/\s+/);return value.length<=256&&tokens.length<=16&&tokens.every(v=>/^[-_a-zA-Z0-9]{1,64}$/.test(v))?tokens.join(' '):undefined;}
function safeStyle(raw:string):string{
 if(raw.length>1024)return '';
 const result:string[]=[];
 for(const declaration of raw.split(';')){
  const colon=declaration.indexOf(':');if(colon<0)continue;
  const key=declaration.slice(0,colon).trim().toLowerCase(),v=declaration.slice(colon+1).trim();
  let ok=false;
  if(['color','background-color','border-color'].includes(key))ok=color.test(v);
  else if(['font-size','border-width','border-radius','gap'].includes(key))ok=length.test(v);
  else if(['padding','margin','padding-left','padding-right','padding-top','padding-bottom'].includes(key)){const parts=v.split(/\s+/);ok=parts.length<=4&&parts.every(x=>length.test(x));}
  else if(key==='font-weight')ok=/^(?:normal|bold|[1-9]00)$/.test(v);
  else if(key==='font-style')ok=/^(?:normal|italic|oblique)$/.test(v);
  else if(key==='text-align')ok=/^(?:left|right|center|start|end)$/.test(v);
  else if(key==='white-space')ok=/^(?:normal|nowrap|pre|pre-wrap|pre-line)$/.test(v);
  else if(key==='border-style')ok=/^(?:none|solid|dashed|dotted)$/.test(v);
  else if(key==='display')ok=/^(?:block|inline|inline-block|flex|inline-flex|grid|none)$/.test(v);
  else if(key==='align-items')ok=/^(?:start|end|center|baseline|stretch|flex-start|flex-end)$/.test(v);
  else if(key==='justify-content')ok=/^(?:start|end|center|space-between|space-around|flex-start|flex-end)$/.test(v);
  if(ok)result.push(key+':'+v);
 }
 return result.join(';');
}
export function sanitizeTooltipHtml(source:string):string{
 if(source.length>16384)return escapeTooltipText(source.slice(0,16384));
 const token=/<(\/?)([A-Za-z][A-Za-z0-9]*)([^<>]*?)>/g,stack:string[]=[];
 let output='',cursor=0,count=0,match:RegExpExecArray|null;
 while((match=token.exec(source))){
  output+=safeText(source.slice(cursor,match.index));cursor=token.lastIndex;
  const tag=match[2]!.toLowerCase(),body=match[3]!.trim(),closing=match[1]==='/';
  // Never emit any unsupported element or unchecked attribute.
  if(!tags.has(tag))continue;
  if(closing){if(body||voidTags.has(tag))continue;const i=stack.lastIndexOf(tag);if(i<0)continue;while(stack.length>i)output+='</'+stack.pop()+'>';continue;}
  if(++count>256||stack.length>=24)continue;
  const self=body.endsWith('/'),raw=self?body.slice(0,-1).trim():body;
  const attr=/([A-Za-z][A-Za-z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const safe:Record<string,string>={};
  let a:RegExpExecArray|null;
  while((a=attr.exec(raw))){
   const key=a[1]!.toLowerCase(),v=a[2]??a[3]??'';
   if(key==='class'){const cls=tooltipClasses(v);if(cls)safe.class=cls;}
   else if(key==='style'){const style=safeStyle(v);if(style)safe.style=style;}
   else if((key==='colspan'||key==='rowspan')&&(tag==='td'||tag==='th')&&/^[1-9]\d?$/.test(v))safe[key]=v;
  }
  output+='<'+tag+Object.entries(safe).map(([k,v])=>' '+k+'="'+escapeTooltipText(v)+'"').join('')+'>';
  if(!voidTags.has(tag)){if(self)output+='</'+tag+'>';else stack.push(tag);}
 }
 output+=safeText(source.slice(cursor));while(stack.length)output+='</'+stack.pop()+'>';
 return output;
}
export function tooltipResultHtml(value:unknown):string|undefined{
 if(typeof value==='string')return sanitizeTooltipHtml(value);
 if(typeof value==='number'&&Number.isFinite(value))return String(value);
 if(typeof Element!=='undefined'&&value instanceof Element)return sanitizeTooltipHtml(value.outerHTML);
 return undefined;
}
