'use strict';
// Local named-file Save guard. Remote note-only sessions never write
// source bytes. The caller supplies the same normal companion candidate
// built by the explicit rich Save, never a network-controlled path.
const fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto');
const MAX_BYTES=32*1024*1024;
const fingerprint=bytes=>bytes===null?null:createHash('sha256').update(bytes).digest('hex');
const sameStat=(a,b)=>a&&b&&['dev','ino','size','mtimeNs','ctimeNs','nlink'].every(k=>a[k]===b[k]);
const regular=s=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size<=BigInt(MAX_BYTES);
const missing=e=>e?.code==='ENOENT';
async function statOrMissing(file){
    try{return await fs.promises.lstat(file,{bigint:true});}
    catch(e){if(missing(e))return null;throw e;}
}
async function readRegular(file){
    const initial=await statOrMissing(file);
    if(!initial)return null;
    if(!regular(initial))throw Error('Save target is not a bounded unaliased regular file.');
    const handle=await fs.promises.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
    try{
        const opened=await handle.stat({bigint:true});
        if(!regular(opened)||!sameStat(initial,opened))throw Error('Save target changed.');
        // Fixed-size allocation and one extra byte detect file growth.
        const data=Buffer.alloc(Number(opened.size)+1);
        let size=0;
        while(size<data.length){
            const r=await handle.read(data,size,data.length-size,size);
            if(!r.bytesRead)break;
            size+=r.bytesRead;
        }
        if(size!==Number(opened.size)||!sameStat(opened,await handle.stat({bigint:true}))||
            !sameStat(opened,await statOrMissing(file)))throw Error('Save target changed while reading.');
        return {bytes:data.subarray(0,size),stat:opened};
    }finally{await handle.close();}
}
function exactSource(record,source){
    if(!record||typeof source!=='string')return false;
    const bytes=Buffer.from(source,'utf8');
    if(bytes.toString('utf8')!==source)return false;
    return record.bytes.equals(bytes)||record.bytes.equals(Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),bytes]));
}
function failed(code,source,rich,recoveryAvailable=false){
    return {errorCode:code,saveState:{source,rich,recoveryAvailable}};
}
// Use an exclusive temporary file in the established companion directory,
// then publish complete contents. New companion uses an exclusive hard-link
// publish to avoid clobbering a concurrently created file. Existing companion
// uses same-directory atomic rename only after a second exact identity/content
// check; no portable filesystem compare-and-swap exists across external writers.
async function saveCurrentCompanion({sourcePath,companionPath,source,expectedBytes,expectedCompanion,matchesExisting=()=>false,recheck,stillCurrent=()=>true,recover=async()=>false}){
    let sourceRecord,old,sourceConfirmed=false,attempted=false,temp=null;
    async function recovery(){try{return Boolean(await recover());}catch(_){return false;}}
    try{
        if(typeof sourcePath!=='string'||typeof companionPath!=='string'||!path.isAbsolute(sourcePath)||
           companionPath!==sourcePath+'.html'||typeof recheck!=='function'||
           !Buffer.isBuffer(expectedBytes)||expectedBytes.length>MAX_BYTES||
           (expectedCompanion!==null&&!/^[a-f0-9]{64}$/.test(expectedCompanion||'')))
            return failed('SAVE_REQUIRES_USER','unconfirmed','not-attempted');
        if(!await recheck())return failed('SAVE_REQUIRES_USER','unconfirmed','not-attempted');
        sourceRecord=await readRegular(sourcePath);
        if(!exactSource(sourceRecord,source))return failed('SAVE_UNCONFIRMED','unconfirmed','not-attempted',await recovery());
        sourceConfirmed=true;
        old=await readRegular(companionPath);
        if(fingerprint(old?.bytes??null)!==expectedCompanion)
            return failed('SAVE_PARTIAL','confirmed','not-attempted',await recovery());
        const already=Boolean(old&&(old.bytes.equals(expectedBytes)||matchesExisting(old.bytes)));
        const persistedBytes=already?old.bytes:expectedBytes;
        if(!already){
            const candidate=path.join(path.dirname(companionPath),'.spectral-save-'+randomUUID()+'.tmp');
            // Preserve existing permission bits on replacement; new file
            // follows the normal umask. Temp stays private until publication.
            const handle=await fs.promises.open(candidate,'wx',old?0o600:0o666);
            temp=candidate; // only unlink a file we actually created
            try{await handle.writeFile(expectedBytes);if(old)await handle.chmod(Number(old.stat.mode&0o777n));await handle.sync();}
            finally{await handle.close();}
        }
        // Re-read both targets after writing candidate and immediately
        // before publication, including exact source bytes, file identity
        // and live document revision. Never save an unacknowledged source.
        if(!await recheck())return failed('SAVE_PARTIAL','confirmed','not-attempted',await recovery());
        sourceConfirmed=false;
        const finalSource=await readRegular(sourcePath);
        if(!sameStat(sourceRecord.stat,finalSource?.stat)||!exactSource(finalSource,source)){
            sourceConfirmed=false;
            return failed('SAVE_UNCONFIRMED','unconfirmed','not-attempted',await recovery());
        }
        sourceConfirmed=true;
        const finalOld=await readRegular(companionPath);
        if(old?(!sameStat(old.stat,finalOld?.stat)||!old.bytes.equals(finalOld.bytes)):finalOld!==null)
            return failed('SAVE_PARTIAL','confirmed','not-attempted',await recovery());
        if(!stillCurrent())return failed('SAVE_PARTIAL','confirmed','not-attempted',await recovery());
        if(!already){
            attempted=true;
            if(old)await fs.promises.rename(temp,companionPath);
            else await fs.promises.link(temp,companionPath);
            // For exclusive link publication, remove the temporary name
            // before checking nlink and readback. Renamed temp is absent.
            if(!old)await fs.promises.unlink(temp);
            temp=null;
        }
        // Verify live revision after publication, then read both disk
        // layers back (not the temp or cached candidate). The final sync
        // check catches a known host/permission change during readback.
        const liveConfirmed=await recheck();
        sourceConfirmed=false;
        const actualSource=await readRegular(sourcePath);
        sourceConfirmed=Boolean(exactSource(actualSource,source)&&sameStat(sourceRecord.stat,actualSource?.stat));
        const actualRich=await readRegular(companionPath);
        const richConfirmed=Boolean(actualRich?.bytes.equals(persistedBytes));
        if(!sourceConfirmed||!richConfirmed||!liveConfirmed||!stillCurrent()){
            if(!sourceConfirmed&&!attempted)return failed('SAVE_UNCONFIRMED','unconfirmed','not-attempted',await recovery());
            const code=sourceConfirmed||richConfirmed?'SAVE_PARTIAL':'STATE_UNCERTAIN';
            return failed(code,sourceConfirmed?'confirmed':'unconfirmed',richConfirmed&&liveConfirmed&&stillCurrent()?'confirmed':'unconfirmed',await recovery());
        }
        return {source:'already-current',rich:already?'already-current':'saved',status:already?'already-saved':'saved',companionFingerprint:fingerprint(actualRich.bytes)};
    }catch(_){
        return failed(sourceConfirmed?'SAVE_PARTIAL':attempted?'STATE_UNCERTAIN':'SAVE_UNCONFIRMED',sourceConfirmed?'confirmed':'unconfirmed',
            attempted?'unconfirmed':'not-attempted',await recovery());

    }finally{
        if(temp)await fs.promises.unlink(temp).catch(()=>{});
    }
}
module.exports={fingerprint,readRegular,exactSource,saveCurrentCompanion,failed};
