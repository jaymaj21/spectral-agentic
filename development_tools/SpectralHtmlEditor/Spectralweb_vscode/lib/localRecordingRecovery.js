'use strict';
// Locally produced recording recovery only. A finite, fixed-purpose
// companion action with no caller-controlled path or extension.
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const MAX=32*1024*1024;
const sha=b=>createHash('sha256').update(b).digest('hex');
const equals=(b,offset,s)=>b.subarray(offset,offset+s.length).equals(Buffer.from(s,'ascii'));
function decodeRecording(dataUrl){
    if(typeof dataUrl!=='string'||dataUrl.length>Math.ceil(MAX/3)*4+128)throw Error('Recording recovery exceeds the 32 MiB byte budget.');
    const m=dataUrl.match(/^data:(audio\/(?:wav|wave|x-wav|webm|ogg|mp4)|video\/(?:webm|ogg|mp4))(?:;codecs=[A-Za-z0-9.,_+\-]+)?;base64,([A-Za-z0-9+/]+={0,2})$/i);
    if(!m||m[2].length%4!==0)throw Error('Recording recovery requires a supported media data URL.');
    const mime=m[1].toLowerCase(),bytes=Buffer.from(m[2],'base64');
    if(!bytes.length||bytes.length>MAX||bytes.toString('base64')!==m[2])throw Error('Recording recovery is not bounded canonical base64.');
    let ext,valid=false;
    if(/\/(?:wav|wave|x-wav)$/.test(mime)){ext='.wav';valid=bytes.length>=12&&equals(bytes,0,'RIFF')&&equals(bytes,8,'WAVE');}
    else if(mime.endsWith('/webm')){ext='.webm';valid=bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));}
    else if(mime.endsWith('/ogg')){ext='.ogg';valid=equals(bytes,0,'OggS');}
    else if(mime.endsWith('/mp4')){ext='.mp4';valid=bytes.length>=12&&equals(bytes,4,'ftyp');}
    if(!valid)throw Error('Recording recovery has an invalid media container.');
    return {mime,bytes,ext};
}
async function saveRecordingRecovery(sourcePath,dataUrl){
    if(typeof sourcePath!=='string'||!path.isAbsolute(sourcePath)||/^[\\/]{2}/.test(sourcePath))throw Error('Recording recovery requires a named local source.');
    const {bytes,ext}=decodeRecording(dataUrl);
    const dest=sourcePath+'.spectral-recording-recovery-'+randomUUID()+ext;
    const handle=await fs.open(dest,'wx+',0o600);
    try{
        await handle.writeFile(bytes);await handle.sync();
        const expected=await handle.stat({bigint:true}),observed=Buffer.alloc(bytes.length+1);
        let count=0;
        while(count<observed.length){
            const r=await handle.read(observed,count,observed.length-count,count);
            if(!r.bytesRead)break;count+=r.bytesRead;
        }
        const current=await fs.lstat(dest,{bigint:true});
        if(!current.isFile()||current.dev!==expected.dev||current.ino!==expected.ino||
            current.size!==BigInt(bytes.length)||count!==bytes.length||sha(observed.subarray(0,count))!==sha(bytes))
            throw Error('The new recording recovery could not be verified; keep the live recording open.');
        return {fileName:path.basename(dest),bytes:bytes.length,sha256:sha(bytes)};
    }finally{await handle.close();}
}
module.exports={decodeRecording,saveRecordingRecovery};
