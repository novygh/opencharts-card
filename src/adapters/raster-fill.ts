import type {RasterFill} from '../core/model.js';
export type RasterResolver=(path:string,width:number,height:number)=>HTMLCanvasElement|undefined;
export function rasterPattern(fill:RasterFill|undefined,i:number,resolve?:RasterResolver):Record<string,unknown>|undefined{
 if(!fill)return;const path=typeof fill.sources==='string'?fill.sources:fill.sources[i];if(!path)return;
 const image=resolve?resolve(path,fill.width,fill.height):path;
 return image?{image,repeat:'repeat',imageWidth:fill.width,imageHeight:fill.height}:undefined;
}
// A renderer owns its tile cache. Canvas pattern dimensions are actual image
// dimensions, so resize into bounded tiles instead of relying on SSR-only hints.
export class RasterTiles{
 private entries=new Map<string,{image:HTMLImageElement;tile?:HTMLCanvasElement}>();
 private disposed=false;
 constructor(private readonly changed:()=>void){}
 readonly resolve:RasterResolver=(path,width,height)=>{
  if(this.disposed||typeof Image==='undefined'||typeof document==='undefined')return;
  const key=JSON.stringify([path,width,height]),old=this.entries.get(key);if(old)return old.tile;
  if(this.entries.size>=64)return;
  const image=new Image(),entry:{image:HTMLImageElement;tile?:HTMLCanvasElement}={image};this.entries.set(key,entry);
  image.onload=()=>{if(this.disposed||this.entries.get(key)!==entry)return;try{const tile=document.createElement('canvas');tile.width=width;tile.height=height;const ctx=tile.getContext('2d');if(!ctx)return;ctx.drawImage(image,0,0,width,height);entry.tile=tile;this.changed();}catch(e){console.warn('OpenCharts raster tile failed',e);}};
  image.onerror=()=>console.warn('OpenCharts raster tile could not be loaded');image.src=path;return undefined;
 };
 dispose():void{this.disposed=true;for(const {image} of this.entries.values()){image.onload=null;image.onerror=null;}this.entries.clear();}
}

// Only renderer-owned, already decoded bounded tiles can be filtered. Never
// read remote images, interpret user markup, or mutate the normal-state tile.
const filteredTiles=new WeakMap<HTMLCanvasElement,Map<string,HTMLCanvasElement>>();
const brightnessTables=new Map<string,Uint8ClampedArray>();
function brightnessTable(filter:'lighten'|'darken'):Uint8ClampedArray{
 let table=brightnessTables.get(filter);if(table)return table;const factor=filter==='lighten'?2:0.3;
 table=Uint8ClampedArray.from({length:256},(_,i)=>{const s=i/255,l=s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4),n=Math.min(1,l*factor);return Math.round(255*(n<=0.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-0.055));});brightnessTables.set(filter,table);return table;
}
export function filterRasterPaint(paint:Record<string,unknown>,filter:'lighten'|'darken'):Record<string,unknown>{
 const source=paint.image;if(typeof HTMLCanvasElement==='undefined'||!(source instanceof HTMLCanvasElement)||source.width<1||source.height<1||source.width*source.height>4194304)return paint;
 let variants=filteredTiles.get(source);if(!variants){variants=new Map();filteredTiles.set(source,variants);}const cached=variants.get(filter);if(cached)return {...paint,image:cached};
 try{const ctx=source.getContext('2d');if(!ctx)return paint;const pixels=ctx.getImageData(0,0,source.width,source.height),lut=brightnessTable(filter),d=pixels.data;for(let i=0;i<d.length;i+=4){d[i]=lut[d[i]!]!;d[i+1]=lut[d[i+1]!]!;d[i+2]=lut[d[i+2]!]!;}
 const tile=document.createElement('canvas');tile.width=source.width;tile.height=source.height;const out=tile.getContext('2d');if(!out)return paint;out.putImageData(pixels,0,0);variants.set(filter,tile);return {...paint,image:tile};}catch{return paint;}
}
