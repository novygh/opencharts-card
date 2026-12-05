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
