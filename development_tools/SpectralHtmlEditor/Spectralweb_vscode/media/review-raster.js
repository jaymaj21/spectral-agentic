'use strict';
const SpectralReviewRaster=(()=>{
// Revalidate the host's closed three-chunk canonical PNG representation
// and its bounded dimensions before creating a fresh local img element.
// Browser decoding is only of the re-encoded PNG, no original markup.
const CRC=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?(0xedb88320^(i>>>1)):(i>>>1);return i>>>0;});
const signature=[137,80,78,71,13,10,26,10];
const B64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
function check(ok){if(!ok)throw Error('Unsafe raster preview.');}
function verify(p,sourceHash){
    check(p?.state==='raster'&&p.mime==='image/png'&&p.sourceHash===sourceHash&&/^[a-f0-9]{64}$/.test(p.previewHash??'')&&
        Number.isSafeInteger(p.encodedBytes)&&p.encodedBytes>0&&p.encodedBytes<=512*1024&&typeof p.pngBase64==='string'&&
        p.pngBase64.length<=Math.ceil(512*1024/3)*4&&B64.test(p.pngBase64)&&typeof p.alt==='string'&&p.alt.length<=240);
    const raw=atob(p.pngBase64);check(btoa(raw)===p.pngBase64&&raw.length===p.encodedBytes);
    const b=Uint8Array.from(raw,c=>c.charCodeAt(0)),u32=i=>(b[i]*0x1000000+(b[i+1]<<16)+(b[i+2]<<8)+b[i+3])>>>0;
    check(signature.every((v,i)=>b[i]===v));
    let i=8;
    for(const type of ['IHDR','IDAT','IEND']){
        check(i+12<=b.length);
        const n=u32(i),end=i+12+n;check(end<=b.length&&String.fromCharCode(...b.subarray(i+4,i+8))===type);
        let crc=0xffffffff;for(let k=i+4;k<end-4;k++)crc=CRC[(crc^b[k])&255]^(crc>>>8);
        check(((crc^0xffffffff)>>>0)===u32(end-4));
        if(type==='IHDR'){
            const w=u32(i+8),h=u32(i+12);
            check(n===13&&w>0&&h>0&&w<=2048&&h<=2048&&w*h<=1500000&&w===p.width&&h===p.height&&b[i+16]===8&&
                (b[i+17]===2||b[i+17]===6)&&b[i+18]===0&&b[i+19]===0&&b[i+20]===0);
        }else if(type==='IDAT')check(n>0);
        else check(n===0&&end===b.length);
        i=end;
    }
    check(i===b.length);return true;
}
function createNode(doc,p,sourceHash){
    verify(p,sourceHash);
    const node=doc.createElement('img');
    node.setAttribute('alt',p.alt);node.setAttribute('loading','lazy');node.setAttribute('decoding','async');
    node.setAttribute('src','data:image/png;base64,'+p.pngBase64);
    return node;
}
return Object.freeze({verify,createNode});
})();
if(typeof module==='object'&&module.exports)module.exports=SpectralReviewRaster;
