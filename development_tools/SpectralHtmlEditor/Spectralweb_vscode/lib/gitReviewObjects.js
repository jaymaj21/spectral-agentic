'use strict';
// Bounded read-only Git history evidence. No working-tree content, checkout,
// textconv, shell, git config changes, or remote object retrieval.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const oid=/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const limits={source:2*1024*1024,companion:8*1024*1024},TOTAL=20*1024*1024;
const utf8=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
const hash=b=>createHash('sha256').update(b).digest('hex');
const validUnicode=s=>typeof s==='string'&&Buffer.from(s,'utf8').toString('utf8')===s;
const fail=m=>{throw Error(m);};
function literalPath(p){
    if(!validUnicode(p)||!p.length||Buffer.byteLength(p)>4096||p.includes('\0')||p.includes('\\')||
        p.startsWith('/')||/^[A-Za-z]:[\/\\]/.test(p)||p.split('/').some(x=>!x||x==='.'||x==='..'))
        fail('Expected a literal UTF-8 repository-relative path, without traversal or backslashes.');
    return p;
}
function revision(r){
    if(!validUnicode(r)||Buffer.byteLength(r)>512)fail('Expected HEAD, a full object ID or fully qualified ref.');
    if(r==='HEAD'||oid.test(r))return r;
    if(!/^refs\/(heads|tags|remotes)\/.+$/u.test(r)||/[\x00-\x20\x7f~^:?*\[\\]/u.test(r)||
        r.includes('..')||r.includes('@{')||r.endsWith('.')||r.split('/').some(x=>!x||x.startsWith('.')||x.endsWith('.lock')))
        fail('Expected HEAD, a full object ID or fully qualified ref, not a revision expression.');
    return r;
}
function gitEnv(){
    const env={};
    for(const [k,v] of Object.entries(process.env))if(!/^GIT_/i.test(k))env[k]=v;
    return {...env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:os.devNull,GIT_OPTIONAL_LOCKS:'0',
        GIT_NO_REPLACE_OBJECTS:'1',GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0',
        GIT_CONFIG_COUNT:'0',GIT_PAGER:'cat',GIT_PROTOCOL_FROM_USER:'0',LC_ALL:'C'};
}
function repoPath(p){
    if(!validUnicode(p)||!p.length||p.includes('\0')||/^[\\/]{2}/.test(p))fail('Expected an explicit local repository directory.');
    const absolute=fs.realpathSync(path.resolve(p));
    if(/^[\\/]{2}/.test(absolute)||!fs.statSync(absolute).isDirectory())fail('Expected an explicit local repository directory.');
    return absolute;
}
function repositoryDirectoryIdentity(root){
    const st=fs.lstatSync(root,{bigint:true});
    if(!st.isDirectory()||fs.realpathSync(root)!==root)fail('Local repository root identity could not be verified.');
    return hash([st.dev,st.ino,st.birthtimeNs??st.birthtimeMs].map(String).join(':'));
}
// Index review accepts exactly the two conventional paths and six complete
// unmerged regular-blob entries. It never infers stage 0, moved names, or
// a missing base/side. NUL delimiting keeps tabs/newlines in filenames literal.
function indexPaths(source,companion){
    source=literalPath(source);companion=literalPath(companion);
    if(companion!==source+'.html')fail('Choose the exact conventional source and its .html companion.');
    return {source,companion};
}
const indexSides=Object.freeze(['base','left','right']),indexKinds=Object.freeze(['source','companion']);
const stageFor=side=>indexSides.indexOf(side)+1;
function parseIndexEntries(raw,format,source,companion){
    const paths=indexPaths(source,companion);
    if(!['sha1','sha256'].includes(format)||!Buffer.isBuffer(raw)||raw.length>32768||!raw.length||raw.at(-1)!==0)
        fail('Expected exactly six NUL-delimited unmerged index entries.');
    const entries={base:{},left:{},right:{}},records=[];
    let start=0;
    while(start<raw.length){
        const end=raw.indexOf(0,start),tab=raw.indexOf(9,start);
        if(end<0||tab<start||tab>=end)fail('Malformed unmerged index entry.');
        const m=/^(100644|100755) ([0-9a-f]+) ([123])$/.exec(utf8(raw.subarray(start,tab)));
        if(!m||m[2].length!==(format==='sha1'?40:64)||/^0+$/.test(m[2]))fail('Expected a regular nonzero unmerged index blob at stage 1, 2 or 3.');
        const name=raw.subarray(tab+1,end),kind=indexKinds.find(k=>name.equals(Buffer.from(paths[k],'utf8')));
        if(!kind)fail('Index returned an unexpected path: no renamed or directory entries are inferred.');
        const stage=Number(m[3]),side=indexSides[stage-1];
        if(entries[side][kind])fail('Duplicate unmerged index path and stage.');
        const e={path:paths[kind],mode:m[1],blob:m[2],stage};entries[side][kind]=e;records.push(e);start=end+1;
        if(records.length>6)fail('Too many unmerged index entries.');
    }
    if(records.length!==6||indexSides.some(side=>indexKinds.some(kind=>!entries[side][kind])))
        fail('Both selected files need all three unmerged stages (base, ours, theirs); no missing or stage-0 input is guessed.');
    return {entries,entriesSha256:indexEntriesDigest(entries)};
}
function indexEntriesDigest(entries){
    // Canonical selected-stage identity, independent of Git's output order.
    return hash(JSON.stringify(indexSides.map(side=>indexKinds.map(kind=>{
        const e=entries[side][kind];return [e.path,e.mode,e.blob,e.stage];
    }))));
}
function makeReader(repo){
    const root=repoPath(repo),env=gitEnv(),rootIdentity=repositoryDirectoryIdentity(root);
    function execute(args,maxBuffer=16384,allowNegative=false){
        const p=spawnSync('git',['--no-pager','--no-replace-objects','--no-optional-locks','--literal-pathspecs',
            '-C',root,'-c','protocol.allow=never',...args],{env,encoding:null,timeout:5000,maxBuffer,windowsHide:true,stdio:['ignore','pipe','pipe']});
        if(p.error||!(p.status===0||(allowNegative&&p.status===1))||p.stderr?.length)fail('Git '+args[0]+' failed/refused (missing, ambiguous, inaccessible, or oversized local object).');
        return p;
    }
    const run=(args,maxBuffer)=>execute(args,maxBuffer).stdout;
    function line(args){
        const s=utf8(run(args));
        if(!s.endsWith('\n'))fail('Unexpected Git response.');
        return s.slice(0,-1).replace(/\r$/,'');
    }
    const bare=line(['rev-parse','--is-bare-repository']);
    if(!['true','false'].includes(bare))fail('Cannot determine repository type.');
    const location=line(['rev-parse',bare==='true'?'--absolute-git-dir':'--show-toplevel']);
    if(fs.realpathSync(location)!==root)fail('Choose the repository root explicitly, not a directory beneath it.');
    const format=line(['rev-parse','--show-object-format']),pinned=new Set();
    let authorizedIndexEntries=null;
    // Private host-local paths, never included in portable history evidence.
    const localLocations={root,gitDir:fs.realpathSync(line(['rev-parse','--absolute-git-dir'])),commonDir:fs.realpathSync(line(['rev-parse','--path-format=absolute','--git-common-dir']))};
    if(!['sha1','sha256'].includes(format))fail('Unsupported Git object format.');
    const exactOid=x=>oid.test(x)&&x.length===(format==='sha1'?40:64);
    function pin(ref){
        const input=revision(ref);
        // Fully qualified ref lookup must not use the DWIM revision parser.
        const target=input.startsWith('refs/')?line(['show-ref','--verify','--hash','--',input]):input;
        if(target!=='HEAD'&&!exactOid(target))fail('Object ID does not match repository hash format.');
        const commit=line(['rev-parse','--verify','--end-of-options',target+'^{commit}']);
        if(!exactOid(commit)||line(['cat-file','-t',commit])!=='commit')fail('Revision is not a verified commit.');
        pinned.add(commit);return {requested:input,commit};
    }
    function readBlob(commit,p,kind){
        if(!pinned.has(commit)||!Object.hasOwn(limits,kind))fail('Invalid immutable commit or file kind.');
        p=literalPath(p);
        const raw=run(['ls-tree','-z','--full-tree',commit,'--',p],8192);
        const tab=raw.indexOf(9),nul=raw.indexOf(0);
        if(tab<0||nul!==raw.length-1||nul<=tab||!raw.subarray(tab+1,nul).equals(Buffer.from(p,'utf8')))
            fail('No unique exact tree entry for requested path.');
        const meta=/^(100644|100755) blob ([0-9a-f]+)$/.exec(utf8(raw.subarray(0,tab)));
        if(!meta||!exactOid(meta[2]))fail('Expected regular committed blob, not symlink, tree or submodule.');
        return readVerifiedBlob({path:p,blob:meta[2],mode:meta[1]},kind,'Committed');
    }
    function readVerifiedBlob(entry,kind,label){
        const {blob}=entry;
        if(!exactOid(blob)||!Object.hasOwn(limits,kind)||!['100644','100755'].includes(entry.mode))fail('Invalid exact regular blob entry.');
        const size=line(['cat-file','-s',blob]);
        if(!/^\d{1,10}$/.test(size)||Number(size)>limits[kind])fail(label+' blob exceeds review byte budget.');
        const bytes=run(['cat-file','blob',blob],limits[kind]+1024);
        if(bytes.length!==Number(size)||createHash(format).update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==blob)
            fail(label+' blob identity or length could not be verified.');
        const text=utf8(bytes);
        if(!Buffer.from(text,'utf8').equals(bytes))fail(label+' blob is not exact UTF-8.');
        return {...entry,bytes:bytes.length,sha256:hash(bytes),text};
    }
    function readIndexEntries(source,companion){
        authorizedIndexEntries=null;
        if(bare==='true')fail('Unmerged index review requires a non-bare local worktree.');
        const pair=indexPaths(source,companion);
        // Do not permit a configured fsmonitor hook to execute while reading
        // the index. The outer reader also disables optional locks/fetches.
        const raw=run(['-c','core.fsmonitor=false','-c','core.untrackedCache=false','ls-files','--unmerged','--stage','-z','--',pair.source,pair.companion],32768);
        const parsed=parseIndexEntries(raw,format,pair.source,pair.companion);
        // Keep a separate private copy; mutating the returned selection
        // must not authorize another path/object.
        authorizedIndexEntries=JSON.parse(JSON.stringify(parsed.entries));
        return parsed;
    }
    function readIndexBlob(entry,kind){
        const authorized=entry&&indexKinds.includes(kind)&&[1,2,3].includes(entry.stage)?authorizedIndexEntries?.[indexSides[entry.stage-1]]?.[kind]:null;
        if(!authorized||entry.path!==authorized.path||entry.mode!==authorized.mode||entry.blob!==authorized.blob||entry.stage!==authorized.stage||
            !exactOid(entry.blob)||!['100644','100755'].includes(entry.mode)||line(['cat-file','-t',entry.blob])!=='blob')
            fail('Expected exact regular unmerged index blob.');
        literalPath(authorized.path);return readVerifiedBlob(authorized,kind,'Index');
    }
    function isAncestor(base,branch){
        if(!pinned.has(base)||!pinned.has(branch))fail('Ancestry requires pinned commits.');
        return execute(['merge-base','--is-ancestor',base,branch],16384,true).status===0;
    }
    return {format,pin,readBlob,isAncestor,readIndexEntries,readIndexBlob,localLocations,rootIdentity,isBare:bare==='true'};
}
// Explicit user-selected literal pairs, no automatic rename detection
// or inference from similarity. Both right paths or neither.
function explicitReviewPaths(source,companion){
    if(source===undefined&&companion===undefined)return null;
    if(typeof source!=='string'||typeof companion!=='string')fail('Choose both explicit source and companion paths.');
    source=literalPath(source);companion=literalPath(companion);
    if(source===companion)fail('Choose distinct explicit source and companion paths.');
    return Object.freeze({source,companion});
}
function readHistory({repo,revisions,source,companion,leftPaths=null,rightPaths=null},three,single=false){
    if(literalPath(source)===literalPath(companion))fail('Choose distinct source and companion paths.');
    const reader=makeReader(repo),sides=single?['left']:three?['base','left','right']:['left','right'];
    if(single&&reader.isBare)fail('Saved working-copy review requires a non-bare local worktree.');
    const pins=Object.fromEntries(sides.map(side=>[side,reader.pin(revisions[side])]));
    const inputs={},evidence={objectFormat:reader.format,mode:'immutable-committed-blobs'};
    if(three&&leftPaths&&rightPaths)evidence.pathMapping='explicitly-selected-three-pairs';
    else if(rightPaths)evidence.pathMapping='explicitly-selected-right-pair';
    if(three){
        if(!reader.isAncestor(pins.base.commit,pins.left.commit)||!reader.isAncestor(pins.base.commit,pins.right.commit))
            fail('The selected base must be a verified common ancestor of both pinned branches.');
        evidence.ancestry={baseAncestorOfLeft:true,baseAncestorOfRight:true,scope:'local Git ancestry; explicit base, not automatic best merge base'};
    }
    let total=0;
    for(const side of sides){
        const pick=side==='right'&&rightPaths?rightPaths:side==='left'&&leftPaths?leftPaths:{source,companion};
        const pin=pins[side],s=reader.readBlob(pin.commit,pick.source,'source'),h=reader.readBlob(pin.commit,pick.companion,'companion');
        total+=s.bytes+h.bytes;if(total>(three?30*1024*1024:TOTAL))fail('Combined committed blobs exceed review byte budget.');
        inputs[side]={source:s.text,sourceSha256:s.sha256,html:h.text,htmlSha256:h.sha256};
        const {text:st,...sourceEvidence}=s,{text:ht,...companionEvidence}=h;
        evidence[side]={...pin,source:sourceEvidence,companion:companionEvidence};
    }
    if(repositoryDirectoryIdentity(reader.localLocations.root)!==reader.rootIdentity)fail('Repository root changed during capture.');
    return {inputs,evidence,localLocations:reader.localLocations,...(single?{localRootIdentity:reader.rootIdentity}:{})};
}
function readHistoryPairs({repo,left,right,source,companion,rightSource,rightCompanion}){
    return readHistory({repo,revisions:{left,right},source,companion,rightPaths:explicitReviewPaths(rightSource,rightCompanion)},false);
}
function explicitMergePaths(leftSource,leftCompanion,rightSource,rightCompanion){
    const leftPaths=explicitReviewPaths(leftSource,leftCompanion),rightPaths=explicitReviewPaths(rightSource,rightCompanion);
    if(Boolean(leftPaths)!==Boolean(rightPaths))fail('Choose both complete explicit branch pairs for mapped three-way review.');
    return {leftPaths,rightPaths};
}
function readHistoryTriples({repo,base,left,right,source,companion,leftSource,leftCompanion,rightSource,rightCompanion}){
    return readHistory({repo,revisions:{base,left,right},source,companion,...explicitMergePaths(leftSource,leftCompanion,rightSource,rightCompanion)},true);
}
function readHistoryBaseline({repo,left,source,companion}){
    return readHistory({repo,revisions:{left},source,companion},false,true);
}
function verifyHistoryCapture(capture,sides,digest){
    try{
        if(capture.evidence.mode!=='immutable-committed-blobs'||(digest&&hash(JSON.stringify(capture.evidence))!==digest))return false;
        return sides.every(side=>{
            const e=capture.evidence[side],i=capture.inputs[side];
            return validUnicode(i.source)&&validUnicode(i.html)&&hash(i.source)===e.source.sha256&&hash(i.html)===e.companion.sha256&&i.sourceSha256===e.source.sha256&&i.htmlSha256===e.companion.sha256&&
                Buffer.byteLength(i.source)===e.source.bytes&&Buffer.byteLength(i.html)===e.companion.bytes;
        });
    }catch{return false;}
}
function indexLocalIdentity(reader){
    return Object.fromEntries(['root','gitDir','commonDir'].map(k=>[k,repositoryDirectoryIdentity(reader.localLocations[k])]));
}
function sameLocalIdentity(reader,capture){
    return ['root','gitDir','commonDir'].every(k=>reader.localLocations[k]===capture.localLocations[k]&&
        repositoryDirectoryIdentity(reader.localLocations[k])===capture.localIdentity[k]);
}
function readIndexTriples({repo,source,companion}){
    const pair=indexPaths(source,companion),reader=makeReader(repo);
    if(reader.isBare)fail('Unmerged index review requires a non-bare local worktree.');
    const localIdentity=indexLocalIdentity(reader),before=reader.readIndexEntries(pair.source,pair.companion),inputs={};
    const evidence={objectFormat:reader.format,mode:'unmerged-index-regular-blobs',entriesSha256:before.entriesSha256,sourcePath:pair.source,companionPath:pair.companion};
    let total=0;
    for(const side of indexSides){
        const s=reader.readIndexBlob(before.entries[side].source,'source'),h=reader.readIndexBlob(before.entries[side].companion,'companion');
        total+=s.bytes+h.bytes;if(total>30*1024*1024)fail('Combined index blobs exceed review byte budget.');
        const {text:st,...sourceEvidence}=s,{text:ht,...companionEvidence}=h;
        evidence[side]={stage:stageFor(side),source:sourceEvidence,companion:companionEvidence};
        inputs[side]={source:st,sourceSha256:s.sha256,html:ht,htmlSha256:h.sha256};
    }
    const capture={inputs,evidence,localLocations:reader.localLocations,localIdentity};
    // Fresh reader verifies both selected index entries and actual local
    // repository/worktree/common identities after reading all six immutable blobs.
    if(!recheckIndexCapture(capture,repo))fail('Selected unmerged index stages or repository identity changed during capture.');
    return capture;
}
const exactIndexKeys=(x,keys)=>Boolean(x)&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function verifyIndexCapture(capture,digest){
    try{
        const e=capture.evidence,f=e.objectFormat;
        if(!exactIndexKeys(e,['objectFormat','mode','entriesSha256','sourcePath','companionPath',...indexSides])||
            !exactIndexKeys(capture.inputs,indexSides))return false;
        if(e.mode!=='unmerged-index-regular-blobs'||!['sha1','sha256'].includes(f)||(digest&&hash(JSON.stringify(e))!==digest))return false;
        const pair=indexPaths(e.sourcePath,e.companionPath),entries={};let total=0;
        for(const side of indexSides){
            const row=e[side],i=capture.inputs[side],stage=stageFor(side);
            if(!exactIndexKeys(row,['stage','source','companion'])||row.stage!==stage||
                !exactIndexKeys(i,['source','sourceSha256','html','htmlSha256']))return false;entries[side]={};
            for(const kind of indexKinds){
                const r=row[kind],text=kind==='source'?i.source:i.html,digestText=kind==='source'?i.sourceSha256:i.htmlSha256;
                if(!exactIndexKeys(r,['path','mode','blob','stage','bytes','sha256'])||r.path!==pair[kind]||r.stage!==stage||!['100644','100755'].includes(r.mode)||
                    !oid.test(r.blob)||r.blob.length!==(f==='sha1'?40:64)||/^0+$/.test(r.blob)||
                    !validUnicode(text)||!Number.isSafeInteger(r.bytes)||r.bytes<0||r.bytes>limits[kind]||
                    Buffer.byteLength(text)!==r.bytes||hash(text)!==r.sha256||digestText!==r.sha256||
                    createHash(f).update('blob '+r.bytes+'\0').update(text,'utf8').digest('hex')!==r.blob)return false;
                total+=r.bytes;entries[side][kind]=r;
            }
        }
        return total<=30*1024*1024&&indexEntriesDigest(entries)===e.entriesSha256;
    }catch{return false;}
}
// Lightweight recheck for a host-owned, already byte-verified capture.
// The worker needs only the exact selected stage identity and private local
// directory identities, not six possibly large source/HTML payloads.
function recheckIndexIdentity(identity,repo){
    try{
        const e=identity.evidence;
        if(e.mode!=='unmerged-index-regular-blobs'||!hashPattern.test(e.entriesSha256)||!['sha1','sha256'].includes(e.objectFormat))return false;
        const pair=indexPaths(e.sourcePath,e.companionPath),reader=makeReader(repo);
        if(reader.isBare||reader.format!==e.objectFormat||!sameLocalIdentity(reader,identity))return false;
        const now=reader.readIndexEntries(pair.source,pair.companion);
        return now.entriesSha256===e.entriesSha256&&sameLocalIdentity(reader,identity);
    }catch{return false;}
}
const hashPattern=/^[0-9a-f]{64}$/;
function recheckIndexCapture(capture,repo){
    return verifyIndexCapture(capture)&&recheckIndexIdentity(capture,repo);
}
module.exports={makeReader,explicitReviewPaths,explicitMergePaths,readHistoryPairs,readHistoryTriples,readHistoryBaseline,literalPath,revision,verifyHistoryCapture,repositoryDirectoryIdentity,parseIndexEntries,readIndexTriples,verifyIndexCapture,recheckIndexCapture,recheckIndexIdentity};
