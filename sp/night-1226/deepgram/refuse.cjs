// Local only: the app's Deepgram SDK against a local server that refuses / resets / opens-and-says-nothing. No key, no outside traffic.
const {createRequire}=require('module');const req=createRequire('C:/Users/sotka/natively-wt/llama-b/package.json');
const http=require('http');const {createClient,LiveTranscriptionEvents:E}=req('@deepgram/sdk');
console.log('node',process.versions.node,'electron',process.versions.electron,'nativeWS',typeof WebSocket);
async function run(name,handler){const s=http.createServer();s.on('upgrade',handler);await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const url=`ws://127.0.0.1:${s.address().port}`;const c=createClient('dummy',{global:{websocket:{options:{url}}}});
 const t=Date.now(),l=c.listen.live({model:'nova-3'});
 l.on(E.Open,()=>console.log(name,'OPEN',Date.now()-t));
 l.on(E.Error,e=>console.log(name,'ERROR',Date.now()-t,'isError',e instanceof Error,'String=',String(e),'message=',e?.message,'status=',e?.status??e?.statusCode??e?.error?.statusCode));
 l.on(E.Close,e=>console.log(name,'CLOSE',Date.now()-t,'code',e?.code,'reason',e?.reason));
 await new Promise(r=>setTimeout(r,1500));s.closeAllConnections?.();s.close();}
(async()=>{await run('401',(q,k)=>k.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
await run('402',(q,k)=>k.end('HTTP/1.1 402 Payment Required\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
await run('hang',()=>{});process.exit(0);})();
