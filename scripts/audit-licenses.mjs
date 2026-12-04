import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const {packages}=JSON.parse(await readFile('package-lock.json','utf8'));
const allow=new Set(['MIT','ISC','Apache-2.0','BSD-3-Clause','0BSD','Unlicense','(WTFPL OR MIT)']);
const report=[];
const target='.compiled/license-audit';
await mkdir(target,{recursive:true});
for(const [path,p] of Object.entries(packages)){
 if(!path||p.dev)continue;
 if(!allow.has(p.license)||!p.integrity||!p.resolved?.startsWith('https://registry.npmjs.org/'))throw Error('Unapproved metadata: '+path);
 const names=(await readdir(resolve(path),{withFileTypes:true})).filter(f=>f.isFile()&&/^(licen[cs]e|copying|unlicense|notice|copyright)(?:[._-].*)?$/i.test(f.name)).map(f=>f.name);
 const fallback=path==='node_modules/moment-range'&&p.version==='4.0.2'&&p.license==='Unlicense'?'docs/licenses/moment-range-4.0.2-UNLICENSE.txt':undefined;
 if(!names.length&&!fallback)throw Error('No license text located for '+path);
 const meta={path,version:p.version,license:p.license,files:names,...(!names.length&&fallback?{fallback,source:'https://github.com/rotaready/moment-range/blob/9c7108c28531e60cdf2d1839f894b0e7ea2e1510/UNLICENSE'}:{})};
 report.push(meta);
 const dest=join(target,path.replaceAll('/','__'));
 await mkdir(dest,{recursive:true});
 for(const name of names)await writeFile(join(dest,name),await readFile(join(path,name)));
 if(!names.length&&fallback)await writeFile(join(dest,'UNLICENSE'),await readFile(fallback));
}
await writeFile(join(target,'inventory.json'),JSON.stringify(report,null,2));
console.log('Collected runtime licenses:',report.length);
