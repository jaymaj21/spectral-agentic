'use strict';
// Bounded, entirely in-memory store. One instance belongs to one trusted
// authenticated session, never a global cache. No path, URL or filesystem.
// Only staged PCM WAV may use the larger individual limit; PNG remains
// subject to the inline cap and existing canonical raster limits.
const {randomBytes,createHash}=require('node:crypto'),{performance}=require('node:perf_hooks');
const {prepareInlineMedia}=require('./sipInlineMedia');
const {prepareStagedWav}=require('./sipInlineWav');
const {MAX_BYTES:MAX_PNG_BYTES}=require('../media/sipInlinePng');
const {MAX_STAGED_BYTES}=require('../media/sipInlineWav');
const MAX_ASSET_BYTES=MAX_STAGED_BYTES,MAX_SESSION_BYTES=1572864,MAX_HANDLES=8,MAX_TTL_MS=300000,MAX_CHUNK_BYTES=393216;
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const validHash=s=>typeof s==='string'&&s.length===64&&/^[0-9a-f]{64}$/.test(s);
const sha=b=>createHash('sha256').update(b).digest('hex');
const presentation=mime=>mime==='image/png'?'image':mime==='audio/wav'?'audio':null;
const exactKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const validInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function createAssetStore({now=()=>performance.now(),ttlMs=MAX_TTL_MS,maxAssetBytes=MAX_ASSET_BYTES,maxSessionBytes=MAX_SESSION_BYTES,maxHandles=MAX_HANDLES}={}){
    if(typeof now!=='function'||!validInt(ttlMs,1,MAX_TTL_MS)||!validInt(maxAssetBytes,1,MAX_ASSET_BYTES)||
        !validInt(maxSessionBytes,maxAssetBytes,MAX_SESSION_BYTES)||!validInt(maxHandles,1,MAX_HANDLES))
        throw Error('Invalid local staged asset limits.');
    const records=new Map();let reserved=0,closed=false;
    function remove(handle,r){r.bytes.fill(0);records.delete(handle);reserved-=r.length;}
    function purge(){const t=now();for(const [h,r] of records)if(t>=r.expires)remove(h,r);}
    function active(){if(closed)fail('SESSION_EXPIRED','Asset store is closed.');purge();}
    function find(handle){active();const r=records.get(handle);if(!r)fail('BAD_ASSET','Unknown or expired asset handle.');return r;}
    function metadata(handle,r){return {handle,mime:r.mime,bytes:r.length,sha256:r.digest};}
    function inline(r){return {kind:'inline',mime:r.mime,base64:r.bytes.toString('base64'),sha256:r.digest};}
    function begin(d){
        active();
        if(!exactKeys(d,['mime','bytes','sha256'])||!presentation(d.mime)||!validHash(d.sha256)||!validInt(d.bytes,1,MAX_ASSET_BYTES))
            fail('BAD_ASSET','Invalid typed asset declaration.');
        if((d.mime==='image/png'&&d.bytes>MAX_PNG_BYTES)||d.bytes>maxAssetBytes||d.bytes>maxSessionBytes-reserved||records.size>=maxHandles)
            fail('LIMIT','Staged asset reservation exceeds local limits.');
        let handle;do{handle=randomBytes(24).toString('base64url');}while(records.has(handle));
        const r={mime:d.mime,length:d.bytes,digest:d.sha256,expires:now()+ttlMs,offset:0,sealed:false,bytes:Buffer.alloc(d.bytes)};
        records.set(handle,r);reserved+=r.length;
        return {handle,nextOffset:0,expiresInSeconds:Math.ceil(ttlMs/1000)};
    }
    function chunk(d){
        if(!exactKeys(d,['handle','offset','base64']))fail('BAD_ASSET','Invalid asset chunk.');
        const r=find(d.handle);
        if(r.sealed||d.offset!==r.offset||!Number.isSafeInteger(d.offset)||d.offset<0)
            fail('BAD_ASSET','Asset chunk is sealed or offset is not the next exact byte.');
        const s=d.base64;
        if(typeof s!=='string'||s.length<4||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||/[\r\n]/.test(s))
            fail('BAD_ASSET','Asset chunk must be canonical padded base64.');
        if(s.length>4*Math.ceil(MAX_CHUNK_BYTES/3))fail('LIMIT','Asset chunk exceeds local byte limit.');
        const n=s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0);
        if(n<1||n>MAX_CHUNK_BYTES||n>r.length-r.offset)fail('BAD_ASSET','Asset chunk exceeds declared remaining bytes.');
        const b=Buffer.from(s,'base64');
        if(b.length!==n||b.toString('base64')!==s){b.fill(0);fail('BAD_ASSET','Noncanonical base64 asset chunk.');}
        b.copy(r.bytes,r.offset);b.fill(0);r.offset+=n;
        return {handle:d.handle,nextOffset:r.offset};
    }
    function seal(d){
        if(!exactKeys(d,['handle']))fail('BAD_ASSET','Invalid asset seal.');
        const r=find(d.handle);
        if(r.sealed)return metadata(d.handle,r);
        if(r.offset!==r.length)fail('BAD_ASSET','Asset is incomplete.');
        if(sha(r.bytes)!==r.digest){remove(d.handle,r);fail('BAD_ASSET','Asset digest mismatch; declaration discarded.');}
        try{
            // Use the actual established typed validators, not a new
            // weaker MIME sniffer. No content or canonical bytes returned
            // to a caller; on insert the actual adapter validates again.
            const prepare=r.mime==='audio/wav'?prepareStagedWav:prepareInlineMedia;
            prepare({kind:'media',presentation:presentation(r.mime),alt:'',asset:inline(r)},'staged-validation');
        }catch(e){
            remove(d.handle,r);
            fail(e.code==='LIMIT'?'LIMIT':'UNSAFE_CONTENT','Staged asset did not pass bounded typed validation; declaration discarded.');
        }
        if(now()>=r.expires){remove(d.handle,r);fail('BAD_ASSET','Asset expired during validation.');}
        r.sealed=true;return metadata(d.handle,r);
    }
    function resolve(d){
        if(!exactKeys(d,['handle','presentation']))fail('BAD_ASSET','Invalid staged asset reference.');
        const r=find(d.handle);
        if(!r.sealed||d.presentation!==presentation(r.mime))fail('BAD_ASSET','Asset is not sealed or presentation does not match.');
        return inline(r); // fresh object and string, never mutable buffer
    }
    function clear(){closed=true;for(const [h,r] of records)remove(h,r);}
    function stats(){purge();return {handles:records.size,reservedBytes:reserved,sealed:[...records.values()].filter(r=>r.sealed).length};}
    return Object.freeze({begin,chunk,seal,resolve,purge,clear,stats});
}
module.exports={createAssetStore,MAX_ASSET_BYTES,MAX_SESSION_BYTES,MAX_HANDLES,MAX_TTL_MS,MAX_CHUNK_BYTES};
