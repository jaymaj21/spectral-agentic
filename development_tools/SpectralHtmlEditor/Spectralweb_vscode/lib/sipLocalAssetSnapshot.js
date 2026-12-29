'use strict';
// Local CLI helper only. Select one bounded regular input, record exact
// identity and hash, refuse mutation. No socket, writes or evaluator.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String).join(':');
const fail=message=>{throw Error(message);};
const local=p=>typeof p==='string'&&p.length>0&&!/^[\\/]{2}/.test(p)&&!p.includes('\0');
function readLocalAssetSnapshot(filename,{maxBytes,label}){
    if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>1048576||!['Image','Audio','Asset'].includes(label))fail('Invalid local asset reader limits.');
    if(!local(filename))fail('Select one named regular local non-UNC file.');
    const file=path.resolve(filename);
    if(!local(file))fail('Select one named regular local non-UNC file.');
    const before=fs.lstatSync(file,{bigint:true});
    if(!before.isFile()||before.size<1n||before.size>BigInt(maxBytes))fail(label+' must be a regular file of 1–'+maxBytes+' bytes.');
    const canon=fs.realpathSync(file);
    if(!local(canon))fail('Select one named regular local non-UNC file.');
    const flags=fs.constants.O_RDONLY|(process.platform==='win32'?0:(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
    const fd=fs.openSync(file,flags);
    try{
        const opened=fs.fstatSync(fd,{bigint:true});
        if(!opened.isFile()||identity(opened)!==identity(before))fail(label+' changed while opening.');
        const buffer=Buffer.alloc(Number(opened.size)+1);let n=0;
        while(n<buffer.length){const count=fs.readSync(fd,buffer,n,buffer.length-n,null);if(!count)break;n+=count;}
        if(n!==Number(opened.size)||identity(fs.fstatSync(fd,{bigint:true}))!==identity(opened)||
            identity(fs.lstatSync(file,{bigint:true}))!==identity(opened)||fs.realpathSync(file)!==canon)
            fail(label+' changed while reading.');
        const bytes=buffer.subarray(0,n);return {bytes,sha256:sha(bytes),identity:identity(opened),canonical:canon};
    }finally{fs.closeSync(fd);}
}
function requireSameAsset(original,current,label){
    if(!['Image','Audio','Asset'].includes(label))fail('Invalid local asset identity label.');
    if(current.identity!==original.identity||current.canonical!==original.canonical||current.sha256!==original.sha256)
        fail(label+' changed during preparation.');
}
module.exports={readLocalAssetSnapshot,requireSameAsset};
