// Local HA raster resources and bounded, signature-checked embedded raster images.
// No external requests, SVG payloads, query strings, or path traversal.
export function validAnnotationImage(path:string):boolean{
 if(/^\/(?:local|media\/local|api\/image\/serve)\/[a-zA-Z0-9._/-]+$/.test(path)&&!path.split('/').some(s=>s==='..'||s==='.')&&!path.includes('//'))return true;
 if(path.length>524288)return false;
 const match=/^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(path);if(!match)return false;
 try{const raw=atob(match[2]!);switch(match[1]){
  case 'png':return raw.startsWith('\x89PNG\r\n\x1a\n');
  case 'jpeg':return raw.startsWith('\xff\xd8\xff');
  case 'gif':return raw.startsWith('GIF87a')||raw.startsWith('GIF89a');
  case 'webp':return raw.startsWith('RIFF')&&raw.slice(8,12)==='WEBP';
 }}catch{}return false;
}
