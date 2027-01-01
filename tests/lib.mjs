// Shared by the browser tests and the picture tour: serves public/ and opens the studio in a real browser.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(process.env.PLAYWRIGHT_DIR?process.env.PLAYWRIGHT_DIR+'/x.js':import.meta.url);
export const playwright=require('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
export async function serve(){
  const types={html:'text/html; charset=utf-8',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg'};
  const server=http.createServer(async(req,res)=>{
    const name=new URL(req.url,'http://x').pathname.slice(1);
    if(name.startsWith('silent/'))return; // a model server that never answers
    try{const body=await readFile(name==='studio.html'&&process.env.STUDIO_FILE||root+name.replace(/\.\./g,''));res.writeHead(200,{'content-type':types[name.split('.').pop()]||'application/octet-stream'});res.end(body)}
    catch{res.writeHead(404);res.end('not found')}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  return{url:`http://127.0.0.1:${server.address().port}/studio.html`,close:()=>{server.closeAllConnections();server.close()}};
}
export const sse=(...events)=>({status:200,headers:{'content-type':'text/event-stream','access-control-allow-origin':'*'},body:events.map(e=>`data: ${typeof e==='string'?e:JSON.stringify(e)}\n\n`).join('')});
export const say=text=>sse({choices:[{delta:{content:text.slice(0,9)}}]},{choices:[{delta:{content:text.slice(9)}}]},{choices:[{delta:{},finish_reason:'stop'}]},'[DONE]');
export const json=(data,status=200,headers={})=>({status,headers:{'content-type':'application/json','access-control-allow-origin':'*','access-control-expose-headers':'retry-after',...headers},body:JSON.stringify(data)});
