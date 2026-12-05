import {translationEvidence} from './translation-evidence.mjs';
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
await build({plugins:[translationEvidence('upstream-config')],entryPoints:['test/upstream-audit.ts'],bundle:true,platform:'node',format:'cjs',outfile:'.compiled/upstream-audit.cjs'});
const r=spawnSync(process.execPath,['.compiled/upstream-audit.cjs'],{stdio:'inherit'});
if(r.error)throw r.error;
process.exitCode=r.status??1;
