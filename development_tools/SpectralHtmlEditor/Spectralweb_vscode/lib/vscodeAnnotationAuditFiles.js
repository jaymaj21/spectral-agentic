'use strict';

// The host alone obtains a local path via a native picker. A webview
// never supplies a path, raw bytes, command or write authority.
const fs=require('node:fs'),path=require('node:path');
const {TextDecoder}=require('node:util');
const {localPath,hash,MAX_HTML}=require('./vscodeReviewInputs');
const {MAX_REPORT_BYTES,MAX_REVIEW_BYTES}=require('./annotationReviewAudit');
const id=s=>[s.dev,s.ino,s.size,s.mtimeNs??s.mtimeMs,s.ctimeNs??s.ctimeMs].map(String).join(':');
const inode=s=>[s.dev,s.ino].map(String).join(':');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
function readExact(fd,size,io){
    const out=Buffer.alloc(size+1);let n=0;
    while(n<out.length){const count=io.readSync(fd,out,n,out.length-n,n);if(!count)break;n+=count;}
    if(n!==size)throw Error('File length changed during bounded read.');
    return out.subarray(0,n);
}
function readDeclaredReview(uri,io=fs){
    const filename=localPath(uri),before=io.lstatSync(filename,{bigint:true});
    if(!before.isFile()||before.size>BigInt(MAX_REVIEW_BYTES))throw Error('Select an existing bounded regular review JSON file.');
    const flags=fs.constants.O_RDONLY|(process.platform==='win32'?0:(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
    const fd=io.openSync(filename,flags);
    try{
        const opened=io.fstatSync(fd,{bigint:true});
        if(!opened.isFile()||id(before)!==id(opened))throw Error('Review file changed while opening.');
        const bytes=readExact(fd,Number(opened.size),io);
        if(id(io.fstatSync(fd,{bigint:true}))!==id(opened)||id(io.lstatSync(filename,{bigint:true}))!==id(opened))
            throw Error('Review file changed while reading.');
        const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
        if(!Buffer.from(text,'utf8').equals(bytes))throw Error('Review file is not lossless UTF-8.');
        return {uri,filename,canonical:comparable(io.realpathSync(filename)),text,sha256:hash(bytes),identity:id(opened)};
    }finally{io.closeSync(fd);}
}
function verifyDeclaredReview(original,io=fs){
    const now=readDeclaredReview(original.uri,io);
    if(now.sha256!==original.sha256||now.identity!==original.identity||now.canonical!==original.canonical)
        throw Error('Review file changed after reading; select it again.');
    return now;
}
function writeNewReport(uri,content,io,{verifyInputs=()=>{},canonicalParent=false},format){
    const html=format==='html',ext=html?'.html':'.json',label=html?'report':'audit',title=html?'Report':'Audit',limit=html?MAX_HTML:MAX_REPORT_BYTES;
    const filename=localPath(uri);
    if(path.extname(filename).toLowerCase()!==ext)throw Error('Choose a NEW local '+ext+' file.');
    // Alternate streams and Windows device names do not denote a new
    // ordinary JSON file. Enforce a portable leaf in the strict mode.
    const leaf=path.basename(filename);
    if(canonicalParent&&(/[<>:"|?*\\\x00-\x1f]/.test(leaf)||/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:[ .]|$)/i.test(leaf)))
        throw Error('Choose a NEW ordinary local '+ext+' filename.');
    if(typeof content!=='string'||Buffer.byteLength(content,'utf8')>limit)throw Error('Complete '+label+' exceeds byte limit.');
    const bytes=Buffer.from(content,'utf8'),parent=path.dirname(filename);
    const parentBefore=io.lstatSync(parent,{bigint:true});
    if(!parentBefore.isDirectory())throw Error('Choose an existing local parent directory, not a final-component link.');
    const parentReal=comparable(io.realpathSync(parent));
    if(canonicalParent&&(parentReal!==comparable(parent)||/^[\\/]{2}/.test(parentReal)))throw Error('Choose a canonical local parent directory, not an alias.');
    const parentMatches=()=>inode(io.lstatSync(parent,{bigint:true}))===inode(parentBefore)&&comparable(io.realpathSync(parent))===parentReal;
    // Exclusive final path creation never opens or overwrites an
    // existing file, symlink, hardlink, source or companion.
    let fd,created=false;
    try{
        verifyInputs();
        if(!parentMatches())throw Error(title+' parent changed before opening.');
        fd=io.openSync(filename,'wx+',0o600);created=true;
        const initial=io.fstatSync(fd,{bigint:true});
        if(!initial.isFile()||initial.size!==0n||inode(io.lstatSync(filename,{bigint:true}))!==inode(initial)||!parentMatches())
            throw Error('New '+label+' destination identity is unverified.');
        io.writeFileSync(fd,bytes);io.fsyncSync(fd);
        const written=io.fstatSync(fd,{bigint:true});
        if(!written.isFile()||written.size!==BigInt(bytes.length)||inode(written)!==inode(initial)||
            !readExact(fd,bytes.length,io).equals(bytes)||
            id(io.fstatSync(fd,{bigint:true}))!==id(written)||id(io.lstatSync(filename,{bigint:true}))!==id(written)||!parentMatches())
            throw Error('New '+label+' bytes or identity did not verify.');
        verifyInputs();
        io.closeSync(fd);fd=undefined;
        verifyInputs();
        if(id(io.lstatSync(filename,{bigint:true}))!==id(written)||!parentMatches())throw Error('New '+label+' changed on close.');
        return {filename,bytes:bytes.length,sha256:hash(bytes)};
    }catch(e){
        // No unlink on failure: another process could have replaced
        // the just-created path; never delete a now-unowned file.
        // A partial file is explicit, never reported as a valid audit.
        if(fd!==undefined)try{io.closeSync(fd);}catch{}
        if(created)throw Error(title+' was not verified; a new incomplete or changed file may remain at '+filename+'. Inspect or choose a different filename. '+(e?.message??'Write failed.'));
        if(e?.code==='EEXIST')throw Error('Destination already exists; choose a NEW '+ext+' file. No existing file was overwritten.');
        throw e;
    }
}
function writeNewAudit(uri,json,io=fs,options={}){
    return writeNewReport(uri,json,io,options,'json');
}
function writeNewHtmlReview(uri,html,io=fs,{verifyInputs=()=>{}}={}){
    return writeNewReport(uri,html,io,{verifyInputs,canonicalParent:true},'html');
}
module.exports={readDeclaredReview,verifyDeclaredReview,writeNewAudit,writeNewHtmlReview};
