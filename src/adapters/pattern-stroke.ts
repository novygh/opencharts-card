import type {PatternFill} from '../core/model.js';
import {color as ecColor} from 'echarts';
// Engine-independent tile geometry, not raw user SVG. All interpolated values
// are bounded numbers or normalized color components. No network resources.
export function strokePattern(p:PatternFill|undefined,i:number,paint:string|undefined):Record<string,unknown>|undefined{
 if(!p)return;
 const w=Math.max(1,Math.min(128,p.width)),h=Math.max(1,Math.min(128,p.height)),style=Array.isArray(p.style)?p.style[i]??p.style[0]:p.style;
 if(![w,h,p.strokeWidth].every(Number.isFinite)||p.strokeWidth<0||p.strokeWidth>128)return;
 const rgba=ecColor.parse(paint??'#5470c6')??[84,112,198,1],rgb=rgba.slice(0,3).map(v=>Math.max(0,Math.min(255,Math.round(v)))).join(','),alpha=Math.max(0,Math.min(1,rgba[3]??1));
 const lineWidth=p.strokeWidth+(style==='horizontalLines'||style==='verticalLines'?1:0);
 let path:string;
 switch(style){
 case 'horizontalLines':path='M0 0 H'+h;break;
 case 'verticalLines':path='M0 0 V'+w;break;
 case 'slantedLines':path='M0 0 L'+w+' '+h;break;
 case 'circles':{const r=w/2;path='M'+r+' 0 A'+r+' '+r+' 0 1 1 '+r+' '+w+' A'+r+' '+r+' 0 1 1 '+r+' 0 Z';break;}
 default:path='M0 0 H'+w+' V'+h+' H0 Z';
 }
 // Synchronous CanvasPattern tile on the browser avoids async data-URL
 // image loads, CSP restrictions and stale cache entries on updates.
 if(typeof document!=='undefined'&&typeof Path2D!=='undefined'){
  const tile=document.createElement('canvas');tile.width=Math.ceil(w);tile.height=Math.ceil(h);const ctx=tile.getContext('2d');if(ctx){ctx.scale(tile.width/w,tile.height/h);ctx.strokeStyle='rgba('+rgb+','+alpha+')';ctx.lineWidth=lineWidth;if(lineWidth>0)ctx.stroke(new Path2D(path));return {image:tile,repeat:'repeat',imageWidth:tile.width,imageHeight:tile.height};}
 }
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><path d="'+path+'" fill="none" stroke="rgb('+rgb+')" stroke-opacity="'+alpha+'" stroke-width="'+lineWidth+'"/></svg>';
 return {image:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),repeat:'repeat',imageWidth:w,imageHeight:h};
}
