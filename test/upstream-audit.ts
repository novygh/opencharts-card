import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {DataPipeline} from '../src/legacy/pipeline';
const input=JSON.parse(readFileSync('.compiled/upstream-fixtures.json','utf8'));
const results=input.cards.map(({line,path,config})=>{
 const migrated={...config,type:'custom:opencharts-card'};
 try{
  new DataPipeline(migrated,input.templates);
  return {line,path,status:'accepted'};
 }catch(e){return {line,path,status:'rejected',error:e instanceof Error?e.message:String(e)};}
});
const accepted=results.filter(r=>r.status==='accepted').length;
const rejected=results.length-accepted;
if(results.length!==51)throw Error('Missing fixture results');
const counts={};
for(const r of results)if(r.error)counts[r.error]=(counts[r.error]??0)+1;
const report={upstreamBlob:input.blob,method:'constructor-only: change card type; preserve all other YAML options; no HA requests or data generator execution',accepted,rejected,duplicateKeys:input.duplicates,results,rejectionCounts:counts};
mkdirSync('.compiled/compatibility',{recursive:true});
writeFileSync('.compiled/compatibility/upstream-audit.json',JSON.stringify(report,null,2)+'\n');
const lines=['# Upstream v2.2.4 migration audit','','Constructor-only; acceptance is NOT rendering or behavioral parity.','','Accepted: '+accepted+'/'+results.length,'Rejected: '+rejected,'Duplicate YAML keys (last wins): '+input.duplicates.length,'','| Source line | Status | First diagnostic |','|---:|---|---|',...results.map(r=>'| '+r.line+' | '+r.status+' | '+(r.error??'—').replaceAll('|','\\|').replaceAll('\n',' ')+' |')];
writeFileSync('.compiled/compatibility/upstream-audit.md',lines.join('\n')+'\n');
console.log('UPSTREAM_AUDIT '+JSON.stringify(report));
const baseline=JSON.parse(readFileSync('test/fixtures/upstream-v2.2.4/baseline.json','utf8'));
if(baseline.upstreamBlob!==input.blob)throw Error('Baseline source mismatch');
const byLine=new Map(results.map(r=>[r.line,r]));
const regressions=baseline.results.filter(r=>r.status==='accepted'&&byLine.get(r.line)?.status!=='accepted');
if(regressions.length)throw Error('Previously accepted upstream cards regressed: '+regressions.map(r=>r.line).join(', '));
console.log('UPSTREAM_REGRESSION_GATE PASS: '+baseline.accepted+' previously accepted cards remain accepted');
