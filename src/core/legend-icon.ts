import type {ToolbarGraphic,ToolbarSvgNode} from './model.js';
import {parseToolbarGraphic} from './toolbar-icon.js';
import {escapeTooltipText,sanitizeTooltipHtml} from './tooltip-html.js';
export interface LegendGraphic {graphic:ToolbarGraphic;color?:string}
export function legendGraphic(raw:unknown):LegendGraphic|undefined{
 const source=typeof raw==='string'?raw:typeof Element!=='undefined'&&raw instanceof Element?raw.outerHTML:undefined;
 if(!source||source.length>4096)return;
 try{return {graphic:parseToolbarGraphic(source)};}catch{}
 // Only text/basic formatting from HTML is represented. Never embed raw HTML,
 // foreignObject, arbitrary styles, external resources, or DOM event attributes.
 const sanitized=sanitizeTooltipHtml(source),text=sanitized.replace(/<br\s*\/?>/gi,' ').replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_,name)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[name as 'amp']??'')).trim();
 if(!text||text.length>128)return;
 const color=/(?:^|[;"])color:([^;"]+)/i.exec(sanitized)?.[1];
 return {graphic:{text},color};
}
function node(n:ToolbarSvgNode):string{return '<'+n.tag+Object.entries(n.attrs).map(([k,v])=>' '+k+'="'+escapeTooltipText(v)+'"').join('')+'>'+n.children.map(node).join('')+'</'+n.tag+'>';}
function colorValue(value:string|undefined,fallback:string):string{return value&&/^(?:#[0-9a-f]{3,8}|[a-z]{1,30}|rgba?\([0-9.,%\s]+\))$/i.test(value)?value:fallback;}
export function legendIconUrl(custom:LegendGraphic|undefined,shape:string,size:number,ox:number,oy:number,fill:string|undefined,borderWidth:number):string{
 const width=Math.max(1,size+2*Math.abs(ox)),height=Math.max(1,size+2*Math.abs(oy)),x=Math.abs(ox)+ox,y=Math.abs(oy)+oy,c=colorValue(fill,'#5470c6');
 let content:string;
 if(custom&&'svg' in custom.graphic){const root=custom.graphic.svg,attrs=Object.entries(root.attrs).filter(([k])=>!['xmlns','width','height','viewBox'].includes(k)).map(([k,v])=>' '+k+'="'+escapeTooltipText(v)+'"').join('');content='<svg x="'+x+'" y="'+y+'" width="'+size+'" height="'+size+'" viewBox="'+escapeTooltipText(root.attrs.viewBox??'0 0 24 24')+'"'+attrs+'>'+root.children.map(node).join('')+'</svg>';}
 else if(custom&&'text' in custom.graphic){content='<text x="'+(x+size/2)+'" y="'+(y+size/2)+'" text-anchor="middle" dominant-baseline="central" font-size="'+Math.max(1,size*0.8)+'" fill="'+escapeTooltipText(colorValue(custom.color,c))+'">'+escapeTooltipText(custom.graphic.text)+'</text>';}
 else{
  const path=shape.startsWith('path://')?shape.slice(7):shape==='rect'?'M0 0 H10 V10 H0 Z':shape==='diamond'?'M5 0 L10 5 L5 10 L0 5 Z':shape==='triangle'?'M5 0 L10 10 H0 Z':'M5 0 A5 5 0 1 1 5 10 A5 5 0 1 1 5 0 Z';
  content='<svg x="'+x+'" y="'+y+'" width="'+size+'" height="'+size+'" viewBox="0 0 10 10"><path d="'+escapeTooltipText(path)+'" fill="'+escapeTooltipText(c)+'" stroke="'+escapeTooltipText(c)+'" stroke-width="'+Math.max(0,Math.min(4,borderWidth*10/Math.max(1,size)))+'"/></svg>';
 }
 return 'image://data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" color="'+escapeTooltipText(c)+'" fill="'+escapeTooltipText(c)+'">'+content+'</svg>');
}

// Serialize only the independently parsed, allowlisted SVG tree. No raw markup is used.
export function annotationSvgUrl(root:ToolbarSvgNode,width:number,height:number):string{
 const attrs={...root.attrs,xmlns:'http://www.w3.org/2000/svg',width:String(width),height:String(height),viewBox:root.attrs.viewBox??'0 0 '+width+' '+height};
 return 'image://data:image/svg+xml,'+encodeURIComponent(node({...root,attrs}));
}
