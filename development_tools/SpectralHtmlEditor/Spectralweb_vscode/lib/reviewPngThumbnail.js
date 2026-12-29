'use strict';

// Read-only PNG preview. The original img markup, metadata and compressed
// bytes never reach a browser. Strictly parse bounded non-interlaced RGB/
// RGBA PNG, validate every CRC and exact inflated scanline length, strip
// ancillary metadata, then re-encode a new canonical preview. No SVG
// data URI, network, srcset, CSS, events, animation or external references.
const {createHash}=require('node:crypto');
const {inflateSync,deflateSync}=require('node:zlib');
const hash=x=>createHash('sha256').update(x).digest('hex');
const SIG=Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_INPUT=1024*1024,MAX_PREVIEW=512*1024,MAX_SIDE=2048,MAX_PIXELS=1500000;
const B64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const LAYOUT=new Set(['width:100%;height:auto;display:block','width:100%;height:auto;display:block;border:1px solid #d2ded7;border-radius:17px;box-sizing:border-box']);
const CRC=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?(0xedb88320^(i>>>1)):(i>>>1);return i>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=CRC[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
function requirePreview(ok){if(!ok)throw Error('Unsupported or unsafe PNG thumbnail.');}
function makeChunk(type,data){
    const result=Buffer.alloc(data.length+12);result.writeUInt32BE(data.length,0);result.write(type,4,4,'ascii');
    data.copy(result,8);result.writeUInt32BE(crc32(result.subarray(4,8+data.length)),8+data.length);return result;
}
function canonicalPng(bytes){
    requirePreview(Buffer.isBuffer(bytes)&&bytes.length<=MAX_INPUT&&bytes.length>=45&&bytes.subarray(0,8).equals(SIG));
    let i=8,header=null,finished=false,phase=0,width,height,expected,stride;
    const idat=[];
    while(i<bytes.length){
        requirePreview(i+12<=bytes.length);
        const n=bytes.readUInt32BE(i),end=i+12+n;
        requirePreview(n<=MAX_INPUT&&end<=bytes.length);
        const type=bytes.toString('ascii',i+4,i+8);
        requirePreview(/^[A-Za-z]{4}$/.test(type)&&Buffer.from(type,'ascii').equals(bytes.subarray(i+4,i+8))&&type[2]===type[2].toUpperCase()&&
            crc32(bytes.subarray(i+4,end-4))===bytes.readUInt32BE(end-4));
        const body=bytes.subarray(i+8,end-4);
        if(!header){
            requirePreview(type==='IHDR'&&n===13);
            header=Buffer.from(body);width=body.readUInt32BE(0);height=body.readUInt32BE(4);
            requirePreview(width>0&&height>0&&width<=MAX_SIDE&&height<=MAX_SIDE&&width*height<=MAX_PIXELS&&
                body[8]===8&&(body[9]===2||body[9]===6)&&body[10]===0&&body[11]===0&&body[12]===0);
            stride=width*(body[9]===2?3:4)+1;expected=stride*height;
        }else if(type==='IDAT'){
            requirePreview(phase!==2&&n>0);phase=1;idat.push(body);
        }else if(type==='IEND'){
            requirePreview(phase!==0&&n===0&&end===bytes.length);finished=true;break;
        }else{
            // Ignore ancillary chunks after CRC/length proof, never copy
            // palettes, profiles, metadata or animation to browser.
            // APNG specifically refused. Unknown critical chunks refused.
            requirePreview(type[0]===type[0].toLowerCase()&&!['acTL','fcTL','fdAT','tRNS'].includes(type));
            if(phase===1)phase=2;
        }
        i=end;
    }
    requirePreview(finished&&idat.length>0);
    const compressed=Buffer.concat(idat);
    const result=inflateSync(compressed,{maxOutputLength:expected+1,info:true});
    const raw=result.buffer;
    requirePreview(raw.length===expected&&result.engine.bytesWritten===compressed.length);
    for(let offset=0;offset<raw.length;offset+=stride)requirePreview(raw[offset]<=4);
    const canonical=Buffer.concat([SIG,makeChunk('IHDR',header),makeChunk('IDAT',deflateSync(raw,{level:6})),makeChunk('IEND',Buffer.alloc(0))]);
    requirePreview(canonical.length<=MAX_PREVIEW);
    return {png:canonical,width,height};
}
function imgAttributes(raw){
    requirePreview(/^<img(?:\s|\/?>)/.test(raw)&&raw.length<=2*MAX_INPUT);
    let i=4,closed=false;const attrs=new Map();
    while(i<raw.length){
        const end=/^\s*\/?>/.exec(raw.slice(i));
        if(end){i+=end[0].length;closed=true;break;}
        const a=/^\s+([a-z][a-z0-9-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/.exec(raw.slice(i));
        requirePreview(!!a&&!attrs.has(a[1])&&attrs.size<16);
        const k=a[1],v=a[2]??a[3];
        requirePreview(['src','alt','title','id','width','height','style','contenteditable'].includes(k));
        if(k==='style')requirePreview(LAYOUT.has(v));
        if(k==='contenteditable')requirePreview(v==='false');
        if(k!=='src')requirePreview(v.length<=2048);
        attrs.set(k,v);i+=a[0].length;
    }
    requirePreview(closed&&i===raw.length);
    return attrs;
}
function previewPngThumbnail(fragment,item){
    try{
        requirePreview(item?.kind==='img'&&item.rawHashScope==='subtree'&&item.editorRange?.unit==='utf16-code-unit');
        const {start,end}=item.editorRange;
        requirePreview(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=fragment.length&&end-start<=2*MAX_INPUT);
        const raw=fragment.slice(start,end);
        requirePreview(hash(raw)===item.subtreeHash&&item.rawHash===item.subtreeHash);
        const stripped=raw.includes(' data-spectral-media-context="')?require('./mediaContextEvidence').stripMediaContextSuffix(raw):null;
        if(raw.includes(' data-spectral-media-context="'))requirePreview(stripped&&require('./mediaContextEvidence').parseMediaContext(stripped.declaration)?.kind==='png');
        const attrs=imgAttributes(stripped?stripped.markup:raw),src=attrs.get('src'),prefix='data:image/png;base64,';
        requirePreview(typeof src==='string'&&src.startsWith(prefix));
        const b64=src.slice(prefix.length);
        requirePreview(b64.length>0&&b64.length<=Math.ceil(MAX_INPUT/3)*4&&B64.test(b64));
        const bytes=Buffer.from(b64,'base64');requirePreview(bytes.toString('base64')===b64);
        const p=canonicalPng(bytes);
        const alt=item.attributeSummary?.find(x=>x.name==='alt')?.preview;
        return {state:'raster',mime:'image/png',sourceHash:item.rawHash,previewHash:hash(p.png),encodedBytes:p.png.length,
            width:p.width,height:p.height,pngBase64:p.png.toString('base64'),alt:typeof alt==='string'?alt.slice(0,240):'Embedded PNG preview'};
    }catch{return {state:'unavailable'};}
}
module.exports={previewPngThumbnail,canonicalPng};
