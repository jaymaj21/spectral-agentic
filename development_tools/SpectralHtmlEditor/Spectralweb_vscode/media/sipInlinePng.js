'use strict';
// Closed host-to-webview descriptor for a locally validated, re-encoded
// static PNG. Never accept URLs, raw HTML, arbitrary attributes or media
// paths here. The host separately checks all PNG chunks and decompression.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SIPInlinePng=api;})(globalThis,()=>{
    const MAX_BYTES=393216,MAX_BASE64=524288,MAX_SIDE=2048,MAX_PIXELS=1500000,MAX_BATCH_PIXELS=3000000;
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const fail=()=>{throw Error('Invalid closed inline PNG descriptor.');};
    function validAlt(t){
        // Restrict HTML attribute serialization to characters with stable
        // browser representation; preserve accepted text literally.
        return typeof t==='string'&&Array.from(t).length<=1024&&!/[\x00-\x1f\x7f-\x9f\u00a0<>]/.test(t)&&
            Array.from(t).every(x=>{const n=x.codePointAt(0);return n<0xd800||n>0xdfff;});
    }
    function validBase64(s){
        if(typeof s!=='string'||s.length<48||s.length>MAX_BASE64||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||/[\r\n]/.test(s))return false;
        if(s.endsWith('=='))return (alphabet.indexOf(s[s.length-3])&15)===0;
        if(s.endsWith('='))return (alphabet.indexOf(s[s.length-2])&3)===0;
        return true;
    }
    const CRC=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?(0xedb88320^(i>>>1)):(i>>>1);return i>>>0;});
    const lookup=new Int16Array(128).fill(-1);for(let i=0;i<alphabet.length;i++)lookup[alphabet.charCodeAt(i)]=i;
    function inspectCanonical(s){
        const length=s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0),b=new Uint8Array(length);
        let at=0;
        for(let i=0;i<s.length;i+=4){
            const a=lookup[s.charCodeAt(i)],c=lookup[s.charCodeAt(i+1)],d=lookup[s.charCodeAt(i+2)],e=lookup[s.charCodeAt(i+3)];
            b[at++]=(a<<2)|(c>>4);if(at<length)b[at++]=((c&15)<<4)|(d>>2);if(at<length)b[at++]=((d&3)<<6)|e;
        }
        const read=i=>((b[i]*256+b[i+1])*256+b[i+2])*256+b[i+3];
        if(![137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))fail();
        let i=8,result;
        for(const type of ['IHDR','IDAT','IEND']){
            if(i+12>b.length)fail();
            const n=read(i),end=i+12+n;
            if(end>b.length||String.fromCharCode(...b.subarray(i+4,i+8))!==type)fail();
            let crc=0xffffffff;for(let k=i+4;k<end-4;k++)crc=CRC[(crc^b[k])&255]^(crc>>>8);
            if(((crc^0xffffffff)>>>0)!==read(end-4))fail();
            if(type==='IHDR'){
                if(n!==13||b[i+16]!==8||![2,6].includes(b[i+17])||b[i+18]!==0||b[i+19]!==0||b[i+20]!==0)fail();
                result={width:read(i+8),height:read(i+12)};
            }else if(type==='IDAT'?n===0:n!==0||end!==b.length)fail();
            i=end;
        }
        if(i!==b.length)fail();return result;
    }
    function validate(p){
        const keys=['kind','id','base64','width','height','alt'];
        if(!p||Object.keys(p).length!==keys.length||!keys.every(k=>Object.prototype.hasOwnProperty.call(p,k))||
            p.kind!=='png'||typeof p.id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(p.id)||/[\r\n]/.test(p.id)||
            !validBase64(p.base64)||!validAlt(p.alt)||!Number.isSafeInteger(p.width)||!Number.isSafeInteger(p.height)||
            p.width<1||p.height<1||p.width>MAX_SIDE||p.height>MAX_SIDE||p.width*p.height>MAX_PIXELS)fail();
        const h=inspectCanonical(p.base64);if(h.width!==p.width||h.height!==p.height)fail();
        return p;
    }
    function attributes(p){validate(p);return [['id',p.id],['src','data:image/png;base64,'+p.base64],['alt',p.alt],['width',String(p.width)],['height',String(p.height)],['contenteditable','false']];}
    const escape=t=>t.replace(/&/g,'&amp;').replace(/"/g,'&quot;');
    function markup(p){return '<img'+attributes(p).map(([k,v])=>' '+k+'="'+escape(v)+'"').join('')+'>';}
    function createNode(document,p){const attrs=attributes(p),node=document.createElement('img');for(const [k,v] of attrs)node.setAttribute(k,v);return node;}
    return {MAX_BYTES,MAX_BASE64,MAX_SIDE,MAX_PIXELS,MAX_BATCH_PIXELS,validAlt,validBase64,validate,markup,createNode};
});
