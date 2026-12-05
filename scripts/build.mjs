import {build} from 'esbuild';
import {readFile,mkdir,appendFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import './audit-licenses.mjs';
const licenses=['OpenCharts Card/LICENSE\n'+await readFile('LICENSE','utf8'),'Upstream ApexCharts Card/LICENSE\n'+await readFile('docs/UPSTREAM-LICENSE.txt','utf8')];
const root='.compiled/license-audit';
const inventory=JSON.parse(await readFile(join(root,'inventory.json'),'utf8'));
for(const p of inventory){
 const dir=join(root,p.path.replaceAll('/','__'));
 for(const file of (await readdir(dir)).sort()){
  licenses.push(p.path+'@'+p.version+'/'+file+'\n'+await readFile(join(dir,file),'utf8'));
 }
}
await mkdir('dist',{recursive:true});
const buildResult=await build({metafile:true,entryPoints:['src/entry.mjs'],bundle:true,format:'esm',target:'es2022',outfile:'dist/opencharts-card.js',legalComments:'inline'});
const allowed=inventory.map(p=>p.path.replace(/\\/g,'/')).sort((a,b)=>b.length-a.length);
const inputs=Object.keys(buildResult.metafile.inputs).sort();
const unapproved=[];
for(const p of inputs){
 if(p==='package.json'||p.startsWith('src/')||allowed.some(root=>p.startsWith(root+'/')))continue;
 if(/^\.compiled\/(?:adapters|core|lovelace)\/[^.\/]+\.js$/.test(p)){
  try{await readFile(p.replace(/^\.compiled\//,'src/').replace(/\.js$/,'.ts'));continue;}catch{}
 }
 unapproved.push(p);
}
if(unapproved.length)throw Error('Unapproved bundled inputs: '+unapproved.join(', '));
await mkdir('.compiled/compatibility',{recursive:true});
await writeFile('.compiled/compatibility/bundle-inputs.json',JSON.stringify({inputs,packages:allowed,unapproved},null,2)+'\n');
const notice=licenses.join('\n\n');
await writeFile('dist/THIRD-PARTY-NOTICES.txt',notice+'\n');
await appendFile('dist/opencharts-card.js','\n/*!\n'+notice.replaceAll('*/','* /')+'\n*/\n');
