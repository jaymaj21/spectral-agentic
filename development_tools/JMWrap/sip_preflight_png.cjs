'use strict';
// Fixed local stdin/stdout typed preflight. No editor, grant, path, token,
// network, execution of supplied strings or file creation.
const {readJson,MAX_FRAME_BYTES}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/sipProtocol');
const {prepareInlinePng}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/sipInlinePng');
const exact=(o,k)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function preflight(bytes){
    const q=readJson(bytes);
    if(!exact(q,['id','payload'])||typeof q.id!=='string')throw Error('Invalid local image request.');
    const p=prepareInlinePng(q.payload,q.id),d=p.descriptor;
    return {format:'spectral-local-png-preflight-v1',id:d.id,alt:d.alt,base64:d.base64,width:d.width,height:d.height,
        originalSha256:p.originalSha256,canonicalSha256:p.canonicalSha256,canonicalBytes:Buffer.from(d.base64,'base64').length,pixels:p.pixels};
}
function main(){
    if(process.argv.length!==2){process.exitCode=2;return;}
    let n=0,failed=false;const chunks=[];
    const timer=setTimeout(()=>{process.stderr.write('Local PNG preflight timed out.\n');process.exit(2);},10000);
    const refuse=()=>{if(!failed){failed=true;clearTimeout(timer);process.stderr.write('Local PNG preflight refused.\n');process.exitCode=2;}};
    process.stdin.on('data',b=>{if(failed)return;n+=b.length;if(n>MAX_FRAME_BYTES){refuse();process.stdin.destroy();}else chunks.push(b);});
    process.stdin.on('error',refuse);
    process.stdin.on('end',()=>{clearTimeout(timer);if(!failed)try{process.stdout.write(JSON.stringify(preflight(Buffer.concat(chunks)))+'\n');}catch{refuse();}});
}
if(require.main===module)main();
module.exports={preflight};
