import {translationEvidence} from './translation-evidence.mjs';
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
await build({plugins:[translationEvidence('upstream-runtime')],entryPoints:['test/upstream-runtime.ts'],bundle:true,external:['echarts'],platform:'node',format:'cjs',outfile:'.compiled/upstream-runtime.cjs'});
const r=spawnSync(process.execPath,['.compiled/upstream-runtime.cjs'],{stdio:'inherit',timeout:120000,env:{...process.env,TZ:'UTC'}});
if(r.error)throw r.error;
process.exitCode=r.status??1;
