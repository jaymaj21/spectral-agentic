'use strict';
// Fixed local sample-grid proof for Tk's existing copy -subsample 3 3
// overview photo. No file path, renderer, widget or listener.
const {createHash}=require('node:crypto');
const {readJson,MAX_FRAME_BYTES}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/sipProtocol');
const {semanticPngPixels}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/semanticPngPixels');
const sha=b=>createHash('sha256').update(b).digest('hex');
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function decode(o){
    if(!exact(o,['base64','sha256'])||typeof o.base64!=='string'||o.base64.length<4||o.base64.length>524288||
       !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(o.base64)||typeof o.sha256!=='string'||!(/^[0-9a-f]{64}$/.test(o.sha256)))throw Error('Invalid overview bytes.');
    const b=Buffer.from(o.base64,'base64');
    if(b.length>393216||b.toString('base64')!==o.base64||sha(b)!==o.sha256)throw Error('Overview byte identity mismatch.');
    return b;
}
function preflight(bytes){
    const q=readJson(bytes);
    if(!exact(q,['original','thumbnail']))throw Error('Invalid overview proof request.');
    const ob=decode(q.original),tb=decode(q.thumbnail);
    if(ob.length+tb.length>655360)throw Error('Overview byte budget.');
    const original=semanticPngPixels(ob),thumbnail=semanticPngPixels(tb);
    const w=Math.ceil(original.width/3),h=Math.ceil(original.height/3);
    if(thumbnail.width!==w||thumbnail.height!==h)throw Error('Overview dimensions mismatch.');
    const expected=Buffer.alloc(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const start=(y*3*original.width+x*3)*4;
        original.rgba.copy(expected,(y*w+x)*4,start,start+4);
    }
    if(!thumbnail.rgba.equals(expected))throw Error('Overview decoded sample mismatch.');
    return {format:'spectral-native-overview-3x-v1',originalSha256:q.original.sha256,thumbnailSha256:q.thumbnail.sha256,
        originalWidth:original.width,originalHeight:original.height,thumbnailWidth:w,thumbnailHeight:h,
        originalPixelSha256:original.pixelSha256,thumbnailPixelSha256:thumbnail.pixelSha256};
}
function main(){
    if(process.argv.length!==2){process.exitCode=2;return;}
    let n=0,failed=false;const chunks=[];
    const timeout=setTimeout(()=>{process.stderr.write('Local overview proof timed out.\n');process.exit(2);},10000);
    const refuse=()=>{if(!failed){failed=true;clearTimeout(timeout);process.stderr.write('Local overview proof refused.\n');process.exitCode=2;}};
    process.stdin.on('data',b=>{if(failed)return;n+=b.length;if(n>MAX_FRAME_BYTES){refuse();process.stdin.destroy();}else chunks.push(b);});
    process.stdin.on('error',refuse);
    process.stdin.on('end',()=>{clearTimeout(timeout);if(!failed)try{process.stdout.write(JSON.stringify(preflight(Buffer.concat(chunks)))+'\n');}catch{refuse();}});
}
if(require.main===module)main();
module.exports={preflight};
