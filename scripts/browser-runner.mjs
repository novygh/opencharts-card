import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const url=process.argv[2],soak=process.argv.includes('--soak'),fixtures=process.argv.includes('--fixtures');if(!url)throw Error('Missing fixture URL');
const profile=await mkdtemp(join(tmpdir(),'opencharts-chrome-'));
const child=spawn(process.env.CHROMIUM||'google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='',launchError;child.stderr.on('data',v=>{stderr=(stderr+v).slice(-6000)});child.on('error',e=>{launchError=e});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let socket,seq=0;const pending=new Map(),exceptions=[];
try{
 let port;
 for(let i=0;i<300;i++){if(launchError)throw launchError;if(child.exitCode!==null)throw Error('Chrome exited '+child.exitCode);try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{}await delay(100);}
 if(!port)throw Error('DevTools port missing after 30s startup deadline');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const target=targets.find(t=>t.type==='page');if(!target)throw Error('No Chrome page');
 socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){const {resolve,reject,timer}=pending.get(m.id);clearTimeout(timer);pending.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);}});
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method))},soak||fixtures?20000:5000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});}
 await send('Runtime.enable');await send('Page.enable');await send('Page.navigate',{url});
 if(fixtures){
  const evaluate=async(expression,awaitPromise=false)=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
  for(let i=0;i<200;i++){if(await evaluate('typeof window.openchartsFixture === "function"'))break;if(i===199)throw Error('Upstream browser fixture not ready');await delay(100);}
  const results=[];for(let i=0;i<51;i++)results.push(await evaluate('window.openchartsFixture('+i+')',true));
  const rendered=results.filter(r=>r.status==='rendered').length;
  await mkdir('.compiled/compatibility',{recursive:true});await writeFile('.compiled/compatibility/upstream-browser.json',JSON.stringify({rendered,results,method:'Pinned 51 configurations, root tag only, synthetic HA states/REST/WS, actual custom element and Chrome canvas; no original renderer comparison'},null,2)+'\n');
  console.log('UPSTREAM_BROWSER '+JSON.stringify({rendered,failed:results.filter(r=>r.status!=='rendered')}));if(rendered!==51||exceptions.length)throw Error('Upstream browser regressions: '+JSON.stringify({failed:results.filter(r=>r.status!=='rendered'),exceptions}));
 }else if(soak){
  const evaluate=async(expression,awaitPromise=false)=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
  for(let i=0;i<200;i++){if(await evaluate('typeof window.openchartsSoak === "function"'))break;if(i===199)throw Error('Soak fixture not ready');await delay(100);}
  const metrics=[];
  const measure=async(label)=>{await send('HeapProfiler.collectGarbage');const heap=await send('Runtime.getHeapUsage'),dom=await send('Memory.getDOMCounters');metrics.push({label,usedHeap:heap.usedSize,totalHeap:heap.totalSize,documents:dom.documents,nodes:dom.nodes,listeners:dom.jsEventListeners});};
  // Warm up compiled chart code and browser caches, then compare repeated detached batches.
  await evaluate('window.openchartsSoak(0)',true);await measure('warmup');
  for(let cycle=1;cycle<=12;cycle++){const result=await evaluate('window.openchartsSoak('+cycle+')',true);if(result!==true)throw Error('Unexpected soak result');if(cycle%3===0)await measure('cycle-'+cycle);}
  const first=metrics[0],last=metrics.at(-1),delta={heap:last.usedHeap-first.usedHeap,nodes:last.nodes-first.nodes,listeners:last.listeners-first.listeners,documents:last.documents-first.documents};
  // Broad deterministic leak guards, not a proof of leak absence or production heap ceiling.
  if(delta.nodes>500||delta.listeners>100||delta.documents>2||delta.heap>32*1024*1024)throw Error('Soak retention exceeded guard: '+JSON.stringify(delta));
  // Keep a heterogeneous dashboard mounted for 90 measured seconds by default.
  const intervals=Number(process.env.OPENCHARTS_SOAK_INTERVALS??6);
  if(!Number.isInteger(intervals)||intervals<3||intervals>120)throw Error('Invalid OPENCHARTS_SOAK_INTERVALS (3..120)');
  await evaluate('window.openchartsSustainedStart()',true);
  await delay(5000);
  const mounted=[];
  const measureMounted=async()=>{const sample=await evaluate('window.openchartsSustainedSample()');await send('HeapProfiler.collectGarbage');const heap=await send('Runtime.getHeapUsage'),dom=await send('Memory.getDOMCounters');mounted.push({...sample,usedHeap:heap.usedSize,nodes:dom.nodes,listeners:dom.jsEventListeners,documents:dom.documents});};
  await measureMounted();
  for(let i=0;i<intervals;i++){await delay(15000);await measureMounted();const prev=mounted.at(-2),now=mounted.at(-1);if(now.counts.some((n,j)=>n-prev.counts[j]<3))throw Error('Sustained refresh stalled: '+JSON.stringify(mounted));}
  const mf=mounted[0],ml=mounted.at(-1),mountedDelta={heap:ml.usedHeap-mf.usedHeap,nodes:ml.nodes-mf.nodes,listeners:ml.listeners-mf.listeners,documents:ml.documents-mf.documents};
  if(mountedDelta.nodes>500||mountedDelta.listeners>100||mountedDelta.documents>2||mountedDelta.heap>32*1024*1024)throw Error('Sustained mounted retention exceeded guard: '+JSON.stringify(mountedDelta));
  const finalCounts=await evaluate('window.openchartsSustainedStop()',true);
  if(exceptions.length)throw Error('Uncaught browser errors: '+exceptions.join('; '));
  console.log('BROWSER_SUSTAINED '+JSON.stringify({mounted,delta:mountedDelta,finalCounts}));
  await mkdir('.compiled/compatibility',{recursive:true});await writeFile('.compiled/compatibility/browser-soak.json',JSON.stringify({cycles:13,cardInstances:52,metrics,delta,sustained:{mounted,delta:mountedDelta,finalCounts,requestedIntervals:intervals},meaning:'Synthetic Chrome repeated mount/refresh/detach with forced GC. Broad regression guard, not a long-term HA leak certification.'},null,2)+'\n');
  console.log('BROWSER_SOAK '+JSON.stringify({cycles:13,cardInstances:52,metrics,delta}));console.log('PASS: repeated native browser chart lifecycle and timer cleanup');
 }else{
 let last;
 for(let i=0;i<350;i++){
  const result=await send('Runtime.evaluate',{expression:"JSON.stringify({result:document.body?.dataset.testResult,text:document.body?.innerText})",returnByValue:true});
  if(result.result?.value){last=JSON.parse(result.result.value);if(last.result==='pass'&&last.text.startsWith('PASS:')){console.log(last.text);break;}if(last.result==='fail')throw Error(last.text);}
  await delay(100);
 }
 if(last?.result!=='pass'||!last.text.startsWith('PASS:'))throw Error('Browser fixture did not finish: '+JSON.stringify({last,exceptions}));
 }
}catch(e){console.error(stderr);throw e;}finally{socket?.close();for(const p of pending.values())clearTimeout(p.timer);child.kill();await new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null||launchError)r();else{child.once('exit',r);setTimeout(r,1500).unref();}});await rm(profile,{recursive:true,force:true}).catch(()=>{});}
