import {build} from 'esbuild';
import {readFile,mkdir,appendFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
// Resolve npm-installed package roots directly; exports can hide package.json.
const root=name=>resolve('node_modules',name);
const licenses=['OpenCharts Card/LICENSE\n'+await readFile('LICENSE','utf8')];
for(const [name,files] of [['echarts',['LICENSE','NOTICE']],['zrender',['LICENSE']],['tslib',['LICENSE.txt','CopyrightNotice.txt']]]){
 for(const file of files){licenses.push(name+'/'+file+'\n'+await readFile(join(root(name),file),'utf8'));}
}
await mkdir('dist',{recursive:true});
await build({entryPoints:['src/entry.mjs'],bundle:true,format:'esm',target:'es2022',outfile:'dist/opencharts-card.js',legalComments:'inline'});
await appendFile('dist/opencharts-card.js','\n/*!\n'+licenses.join('\n\n').replaceAll('*/','* /')+'\n*/\n');
