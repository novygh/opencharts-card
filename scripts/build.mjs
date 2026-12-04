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
await build({entryPoints:['src/entry.mjs'],bundle:true,format:'esm',target:'es2022',outfile:'dist/opencharts-card.js',legalComments:'inline'});
const notice=licenses.join('\n\n');
await writeFile('dist/THIRD-PARTY-NOTICES.txt',notice+'\n');
await appendFile('dist/opencharts-card.js','\n/*!\n'+notice.replaceAll('*/','* /')+'\n*/\n');
