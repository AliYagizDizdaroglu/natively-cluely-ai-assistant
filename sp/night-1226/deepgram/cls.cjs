// The app's compiled DeepgramStreamingSTT + real SDK against a LOCAL server. Backoff timers run 100x faster. Dummy key.
const {createRequire}=require('module');const W='C:/Users/sotka/natively-wt/llama-b';const req=createRequire(W+'/package.json');
const http=require('http');const sdk=req('@deepgram/sdk');let url='';const orig=sdk.createClient;
const p=req.resolve('@deepgram/sdk');require.cache[p].exports={...sdk,createClient:(k)=>orig('dummy',{global:{websocket:{options:{url}}}})};
const {WebSocketServer}=req('ws');const ST=global.setTimeout;const real=(f,ms)=>ST(f,ms);
const {DeepgramStreamingSTT}=req(W+'/dist-electron/electron/audio/DeepgramStreamingSTT.js');
const lg=console.log;const say=(...a)=>lg(...a);
async function run(name,mk,ms,fast=true){let up=0;const s=http.createServer();mk(s,()=>up++);await new Promise(r=>s.listen(0,'127.0.0.1',r));url=`ws://127.0.0.1:${s.address().port}`;
 const lines={};console.log=(...a)=>{const k=String(a[0]).replace(/\d+/g,'N').slice(0,70);lines[k]=(lines[k]??0)+1;};console.error=console.log;
 global.setTimeout=(f,m,...r)=>ST(f,fast&&m>=1000?m/100:m,...r);
 const d=new DeepgramStreamingSTT('dummy');const errs={};d.on('error',e=>{errs[e.message]=(errs[e.message]??0)+1;});let tr=0;d.on('transcript',()=>tr++);
 d.start();const iv=setInterval(()=>d.write(Buffer.alloc(640)),20);await new Promise(r=>real(r,ms));
 const at=up;await new Promise(r=>real(r,1000));clearInterval(iv);
 console.log=lg;say('==',name,JSON.stringify({connectsTotal:up,connectsInLastSecond:up-at,errs,isOpen:d.isOpen,isConnecting:d.isConnecting,attempts:d.reconnectAttempts,buffered:d.buffer.length,transcripts:tr}));say(JSON.stringify(lines,null,0).slice(0,900));
 d.stop();s.closeAllConnections?.();s.close();}
(async()=>{
 await run('401-refused',(s,c)=>s.on('upgrade',(q,k)=>{c();k.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');}),4000);
 await run('handshake-hangs',(s,c)=>s.on('upgrade',()=>c()),5000);
 await run('open-but-silent',(s,c)=>{new WebSocketServer({server:s}).on('connection',()=>c());},5000);
 await run('server-closes-1000',(s,c)=>{let n=0;new WebSocketServer({server:s}).on('connection',w=>{c();if(n++===0)ST(()=>w.close(1000),500);});},3000);
 process.exit(0);})();
