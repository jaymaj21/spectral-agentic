'use strict';
// Independent tiny PNG writer, plus explicit expected hash construction.
// Tests all five filter rules, compression and chunk boundaries,
// RGB/RGBA equivalence, exact alpha and invisible RGB identity.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{deflateSync}=require('node:zlib');
const {semanticPngPixels}=require('../lib/semanticPngPixels'),{canonicalPng}=require('../lib/reviewPngThumbnail');
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c&1)?(c>>>1)^0xedb88320:c>>>1;}return (c^0xffffffff)>>>0;};
const chunk=(type,data)=>{const body=Buffer.concat([Buffer.from(type,'ascii'),data]),out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length,0);body.copy(out,4);out.writeUInt32BE(crc32(body),out.length-4);return out;};
function png(w,h,rgba,channels,filters,level=6,split=false){
    const header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=channels===3?2:6;
    const raw=Buffer.alloc((w*channels+1)*h);
    const prior=Buffer.alloc(w*channels);
    for(let y=0;y<h;y++){
        const row=Buffer.alloc(w*channels);
        for(let x=0;x<w;x++)rgba.copy(row,x*channels,(y*w+x)*4,(y*w+x)*4+channels);
        const f=filters[y%filters.length],off=y*(w*channels+1);raw[off]=f;
        for(let x=0;x<row.length;x++){
            const a=x<channels?0:row[x-channels],b=prior[x],c=x<channels?0:prior[x-channels];
            const select=[0,a,b,Math.floor((a+b)/2),[a,b,c].map((v,i)=>({v,i,d:Math.abs(a+b-c-v)})).sort((u,v)=>u.d-v.d||u.i-v.i)[0].v][f];
            raw[off+x+1]=(row[x]-select+256)&255;
        }
        row.copy(prior);
    }
    const compressed=deflateSync(raw,{level});
    const chunks=split?[chunk('IDAT',compressed.subarray(0,3)),chunk('IDAT',compressed.subarray(3))]:[chunk('IDAT',compressed)];
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),...chunks,chunk('IEND',Buffer.alloc(0))]);
}
const sha=b=>createHash('sha256').update(b).digest('hex');
const expected=(w,h,rgba)=>{const dims=Buffer.alloc(8);dims.writeUInt32BE(w,0);dims.writeUInt32BE(h,4);return sha(Buffer.concat([Buffer.from('spectral-png-rgba-v2\0','ascii'),dims,rgba]));};
let checks=0;
function check(f){f();checks++;}
const literal=Buffer.from('112233ff445566ff778899ffaabbccff','hex');
const f0=png(2,2,literal,4,[0]),f1=png(2,2,literal,4,[1]);
check(()=>assert.notEqual(sha(canonicalPng(f0).png),sha(canonicalPng(f1).png))); // actual prior limitation
check(()=>assert.equal(semanticPngPixels(f0).pixelSha256,semanticPngPixels(f1).pixelSha256));
check(()=>assert.equal(semanticPngPixels(f0).pixelSha256,expected(2,2,literal)));
let seed=0x6a09e667;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;};
for(let i=0;i<48;i++){
    const w=1+(i%11),h=1+(i%7),rgba=Buffer.from(Array.from({length:w*h*4},(_,k)=>k%4===3?255:random()));
    const want=expected(w,h,rgba);
    for(const channels of [3,4])for(const filters of [[0],[1],[2],[3],[4],[4,3,2,1,0]]){
        const bytes=png(w,h,rgba,channels,filters,(i%9)+1,(i%2)===0),p=semanticPngPixels(bytes);
        check(()=>{assert.equal(p.pixelSha256,want);assert.deepEqual(p.rgba,rgba);assert.equal(p.width,w);assert.equal(p.height,h);});
    }
    const alternate=Buffer.from(rgba);alternate[0]^=1;
    check(()=>assert.notEqual(semanticPngPixels(png(w,h,alternate,4,[4])).pixelSha256,want));
}
const hidden=Buffer.from([1,2,3,0]),hidden2=Buffer.from([1,2,4,0]);
check(()=>assert.notEqual(semanticPngPixels(png(1,1,hidden,4,[0])).pixelSha256,semanticPngPixels(png(1,1,hidden2,4,[0])).pixelSha256));
const a=Buffer.from([50,100,150,128]);
check(()=>assert.deepEqual(semanticPngPixels(png(1,1,a,4,[4])).rgba,a));
const broken=Buffer.from(f0);broken[50]^=128;
check(()=>assert.throws(()=>semanticPngPixels(broken)));
check(()=>assert.throws(()=>semanticPngPixels(f0.subarray(0,-1))));
console.log('Semantic PNG RGBA identity:',checks,'independent assertions; prior transport hash difference reproduced without altering wire.');
