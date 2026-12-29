'use strict';
// Fixed local bounded stdin/stdout bridge; only exact typed bytes, no
// paths, arbitrary evaluation, widget, listener or remote grant.
const {createHash}=require('node:crypto');
const {readJson,MAX_FRAME_BYTES}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/sipProtocol');
const {semanticPngPixels}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/semanticPngPixels');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function preflight(bytes){
    const q=readJson(bytes);
    if(!exact(q,['base64','sha256'])||typeof q.base64!=='string'||q.base64.length<4||q.base64.length>524288||
       !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(q.base64)||
       typeof q.sha256!=='string'||!(/^[0-9a-f]{64}$/.test(q.sha256)))throw Error('Invalid pixel proof request.');
    const raw=Buffer.from(q.base64,'base64');
    if(raw.length>393216||raw.toString('base64')!==q.base64||sha(raw)!==q.sha256)throw Error('PNG byte binding refused.');
    const result=semanticPngPixels(raw);
    return {format:result.format,originalSha256:q.sha256,originalBytes:raw.length,pixelSha256:result.pixelSha256,width:result.width,height:result.height,pixels:result.pixels};
}
function main(){
    if(process.argv.length!==2){process.exitCode=2;return;}
    let n=0,failed=false;const chunks=[];
    const timer=setTimeout(()=>{process.stderr.write('Local PNG pixel proof timed out.\n');process.exit(2);},10000);
    const refuse=()=>{if(!failed){failed=true;clearTimeout(timer);process.stderr.write('Local PNG pixel proof refused.\n');process.exitCode=2;}};
    process.stdin.on('data',b=>{if(failed)return;n+=b.length;if(n>MAX_FRAME_BYTES){refuse();process.stdin.destroy();}else chunks.push(b);});
    process.stdin.on('error',refuse);
    process.stdin.on('end',()=>{clearTimeout(timer);if(!failed)try{process.stdout.write(JSON.stringify(preflight(Buffer.concat(chunks)))+'\n');}catch{refuse();}});
}
if(require.main===module)main();
module.exports={preflight};
