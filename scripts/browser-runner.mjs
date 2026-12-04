import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const url=process.argv[2];if(!url)throw Error('Missing fixture URL');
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
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method))},5000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});}
 await send('Runtime.enable');await send('Page.enable');await send('Page.navigate',{url});
 let last;
 for(let i=0;i<250;i++){
  const result=await send('Runtime.evaluate',{expression:"JSON.stringify({result:document.body?.dataset.testResult,text:document.body?.innerText})",returnByValue:true});
  if(result.result?.value){last=JSON.parse(result.result.value);if(last.result==='pass'&&last.text.startsWith('PASS:')){console.log(last.text);break;}if(last.result==='fail')throw Error(last.text);}
  await delay(100);
 }
 if(last?.result!=='pass'||!last.text.startsWith('PASS:'))throw Error('Browser fixture did not finish: '+JSON.stringify({last,exceptions}));
}catch(e){console.error(stderr);throw e;}finally{socket?.close();for(const p of pending.values())clearTimeout(p.timer);child.kill();await new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null||launchError)r();else{child.once('exit',r);setTimeout(r,1500).unref();}});await rm(profile,{recursive:true,force:true}).catch(()=>{});}
