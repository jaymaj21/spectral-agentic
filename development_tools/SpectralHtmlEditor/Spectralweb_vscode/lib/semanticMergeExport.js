'use strict';
const {verifyAnonymousSlotEvidence}=require('./anonymousNoteSlotProof');

// Explicit export of a reviewed, recomputed snapshot into a NEW directory.
// Never overwrite a source or companion, and never interpret HTML as code.
// Publication marker is written last; absence means an incomplete export.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {file}=require('../spectral-diff.cjs');
const {reviewCombined}=require('./semanticCombinedReview');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {inspectEditorHtml}=require('./semanticRichDiff');
const hash=x=>createHash('sha256').update(x).digest('hex');
const sides=['base','left','right'];
const receiptName='spectral-merge-receipt.json';
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&JSON.stringify(Object.keys(x).sort())===JSON.stringify([...k].sort());
function nameCheck(name){
    if(typeof name!=='string'||!(/^[\p{L}\p{N}_][\p{L}\p{N}_. -]{0,199}$/u.test(name))||/[ .]$/.test(name)||
       /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)||name.toLowerCase()===receiptName)
        throw Error('source name must be a portable single filename (not a path or reserved name)');
    return name;
}
function absent(p,io=fs){
    try{io.lstatSync(p);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}
}
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const identity=s=>[s.dev,s.ino,s.birthtimeNs??s.birthtimeMs].map(String).join(':');
const stable=s=>[identity(s),s.size,s.mtimeNs??s.mtimeMs,s.ctimeNs??s.ctimeMs].map(String).join(':');
function destination(directory,name){
    nameCheck(name);
    if(typeof directory!=='string'||!directory||/^[\\/]{2}/.test(directory)||/[\x00-\x1f]/.test(directory))throw Error('new output directory required');
    const absolute=path.resolve(directory),parent=fs.realpathSync(path.dirname(absolute));
    if(/^[\\/]{2}/.test(parent)||!fs.statSync(parent).isDirectory())throw Error('output parent must be an existing directory');
    const dir=path.join(parent,path.basename(absolute));
    if(!absent(dir))throw Error('output directory already exists (including symlink); never overwritten');
    const parentInfo=fs.lstatSync(parent,{bigint:true});
    if(!parentInfo.isDirectory())throw Error('output parent is not a directory');
    return {directory:dir,sourceName:name,companionName:name+'.html',parent,parentIdentity:identity(parentInfo)};
}
function prepare(files,choices,directory,name){
    const dst=destination(directory,name);
    const opts={},htmls={},snapshots=[];
    for(const s of sides){
        for(const [kind,limit] of [['source',8*1024*1024],['html',32*1024*1024]]){
            const p=files[s]?.[kind];if(typeof p!=='string')throw Error('six original files are required');
            const absolute=path.resolve(p),x=file(absolute,limit);
            snapshots.push({path:absolute,hash:x.hash,limit});
            if(kind==='source'){opts[s+'Source']=x.text;opts[s+'SourceHash']=x.hash;}else htmls[s]=x.text;
        }
    }
    const p=reviewCombined(htmls.base,htmls.left,htmls.right,opts,choices);
    return prepareReviewedOutput(p,dst,name,{snapshots});
}
function prepareReviewedOutput(p,dst,name,{snapshots=[],verifyInputs=null,historical=null,indexConflict=null}={}){
    if(historical&&indexConflict)throw Error('Distinct historical and index export contracts required.');
    if(p.status!=='verified-combined-preview')return {status:'blocked',reason:p.reason??p.status,review:p};
    const source=Buffer.from(p.sourceCandidate,'utf8'),companion=Buffer.from(p.companionHtml,'utf8');
    if(hash(source)!==p.sourceSha256||hash(companion)!==p.companionSha256||
       source.length!==p.sourceBytes||companion.length!==p.companionBytes)throw Error('recomputed output digest or byte count mismatch');
    const env=splitEnvelope(p.companionHtml,p.sourceCandidate);
    if(env.metadata.sourceFileName!==undefined&&env.metadata.sourceFileName!==name)
        throw Error('output source name does not match preserved companion sourceFileName');
    const anonymousSlotEvidence=verifyAnonymousSlotEvidence(p);
    const approvalTemplate={format:indexConflict?'spectral-git-index-merge-export-approval-v1':historical?'spectral-git-merge-export-approval-v1':'spectral-merge-export-approval-v1',
        reviewId:p.reviewId,choicesSha256:hash(JSON.stringify(p.choicesTemplate)),
        sourceSha256:p.sourceSha256,companionSha256:p.companionSha256,directory:dst.directory,sourceName:dst.sourceName,
        companionName:dst.companionName,
        ...(p.proof?.explicitDeletionChoicesVerified?{explicitDeletionEvidenceSha256:p.proof.explicitDeletionEvidenceSha256}:{}),
        ...(p.proof?.explicitAdditionChoicesVerified?{explicitAdditionEvidenceSha256:p.proof.explicitAdditionEvidenceSha256}:{}),
        ...(p.proof?.explicitOrderedAdditionVerified?{explicitOrderedAdditionEvidenceSha256:p.proof.explicitOrderedAdditionEvidenceSha256}:{}),
        ...(p.proof?.explicitMixedOrderAtomicVerified?{explicitMixedOrderAtomicEvidenceSha256:p.proof.explicitMixedOrderAtomicEvidenceSha256}:{}),
        ...(anonymousSlotEvidence?{explicitAnonymousNoteSlotEvidenceSha256:anonymousSlotEvidence.evidenceSha256}:{}),
        ...(historical?{historyBindingSha256:historical.history.bindingSha256,historicalChoicesSha256:hash(JSON.stringify(historical.choicesTemplate)),
            annotationProvenanceSha256:p.outputAnnotationProvenance.evidenceSha256,parentIdentitySha256:hash(dst.parentIdentity),repositoryLocationSha256:historical.repositoryLocationSha256}:{}),
        ...(indexConflict?{indexBindingSha256:indexConflict.conflict.bindingSha256,indexEvidenceSha256:indexConflict.conflict.evidenceSha256,indexChoicesSha256:hash(JSON.stringify(indexConflict.choicesTemplate)),
            annotationProvenanceSha256:p.outputAnnotationProvenance.evidenceSha256,parentIdentitySha256:hash(dst.parentIdentity),
            repositoryIdentitySha256:indexConflict.repositoryIdentitySha256}:{}),approved:false};
    return {status:'ready',dst,approvalTemplate,source,companion,snapshots,review:p,verifyInputs,historical,indexConflict};
}
function authorize(expected,actual){
    if(!keys(actual,Object.keys(expected))||actual.approved!==true||
       Object.keys(expected).some(k=>k!=='approved'&&actual[k]!==expected[k]))
        throw Error('explicit export approval missing, stale, or does not match exact input/choice/output hashes and destination');
}
function recheck(snapshots){
    for(const x of snapshots)if(file(x.path,x.limit).hash!==x.hash)throw Error('original input changed after review: '+x.path);
}
function readExact(fd,len,io){
    const bytes=Buffer.alloc(len+1);let n=0;
    while(n<bytes.length){const count=io.readSync(fd,bytes,n,bytes.length-n,n);if(count===0)break;n+=count;}
    if(n!==len)throw Error('written length did not verify');
    return bytes.subarray(0,n);
}
function ownedStat(target,expected,io){
    const st=io.lstatSync(target,{bigint:true});
    if(!st.isFile()||identity(st)!==expected)throw Error('new output file identity changed: '+target);
    return st;
}
function writeVerified(target,bytes,created,io,guard){
    guard();
    const fd=io.openSync(target,'wx+',0o600);
    let id,entry,writeCompleted=false;
    try{
        const initial=io.fstatSync(fd,{bigint:true});id=identity(initial);
        // Record actual descriptor identity, not merely its pathname.
        entry={target,id,state:null};created.push(entry);
        if(!initial.isFile()||initial.size!==0n||stable(ownedStat(target,id,io))!==stable(initial))throw Error('new output file identity unverified');
        guard();io.writeFileSync(fd,bytes);writeCompleted=true;io.fsyncSync(fd);
        const written=io.fstatSync(fd,{bigint:true});
        if(identity(written)!==id||written.size!==BigInt(bytes.length)||!readExact(fd,bytes.length,io).equals(bytes)||
            stable(io.fstatSync(fd,{bigint:true}))!==stable(written)||stable(ownedStat(target,id,io))!==stable(written))
            throw Error('written bytes or identity did not verify: '+target);
        entry.state=stable(written);guard();
    }finally{
        if(entry&&!entry.state&&!writeCompleted)try{
            // Only a known prefix of the intended bytes is eligible for
            // cleanup after a thrown partial write. A verification mismatch
            // after a successful write is uncertain and remains intact.
            const partial=io.fstatSync(fd,{bigint:true});
            if(partial.size<=BigInt(bytes.length)&&readExact(fd,Number(partial.size),io).equals(bytes.subarray(0,Number(partial.size)))&&
                stable(io.fstatSync(fd,{bigint:true}))===stable(partial))entry.state=stable(partial);
        }catch{}
        io.closeSync(fd);
    }
    guard();if(stable(ownedStat(target,id,io))!==entry.state)throw Error('new output changed on close');
    return entry;
}
function readOwned(entry,bytes,io,guard){
    guard();const before=ownedStat(entry.target,entry.id,io);
    if(before.size!==BigInt(bytes.length))throw Error('written file length changed: '+entry.target);
    const fd=io.openSync(entry.target,'r');
    try{
        if(stable(io.fstatSync(fd,{bigint:true}))!==stable(before))throw Error('written file identity changed on reopen');
        const actual=readExact(fd,bytes.length,io);
        if(!actual.equals(bytes)||stable(io.fstatSync(fd,{bigint:true}))!==stable(before)||stable(ownedStat(entry.target,entry.id,io))!==stable(before))
            throw Error('written file changed during verification: '+entry.target);
        guard();return actual;
    }finally{io.closeSync(fd);}
}
// Shared internal publisher for independently verified new-only pairs.
// Callers assemble fixed approval/receipt types; approval data cannot
// supply a callback, arbitrary destination file or executable payload.
function writeReviewedPair(prepared,approval,io=fs){
    const {approvalTemplate,source,companion,sourceBytes,companionBytes,recheckInputs,receiptName,makeReceipt}=prepared;
    const dst=Object.freeze({...prepared.dst});
    authorize(approvalTemplate,approval);
    approval=Object.freeze({...approval});
    // The prepared destination itself is mutable host data, not authority.
    // Re-bind actual publish paths and parent identity to the approved fields
    // before opening anything, not just the separate approval template.
    if(!dst||dst.directory!==approval.directory||dst.sourceName!==approval.sourceName||
        dst.companionName!==approval.companionName||dst.companionName!==nameCheck(dst.sourceName)+'.html'||
        !path.isAbsolute(dst.directory)||path.dirname(dst.directory)!==dst.parent||
        (Object.hasOwn(approval,'parentIdentitySha256')&&hash(dst.parentIdentity)!==approval.parentIdentitySha256))
        throw Error('Prepared destination no longer matches exact export approval.');
    if(!['spectral-merge-receipt.json','spectral-source-insertion-receipt.json','spectral-note-identity-receipt.json','spectral-html-note-batch-receipt.json','spectral-html-annotation-batch-receipt.json'].includes(receiptName)||
        [dst.sourceName,dst.companionName].some(n=>n.toLowerCase()===receiptName)||
        typeof recheckInputs!=='function'||typeof makeReceipt!=='function')throw Error('Invalid reviewed pair publication contract.');
    recheckInputs();
    if(hash(source)!==approval.sourceSha256||hash(companion)!==approval.companionSha256||
        source.length!==sourceBytes||companion.length!==companionBytes)throw Error('prepared output no longer matches approved bytes');
    const {directory,sourceName,companionName,parent,parentIdentity}=dst;
    const parentMatches=()=>{const st=io.lstatSync(parent,{bigint:true});return st.isDirectory()&&identity(st)===parentIdentity&&comparable(io.realpathSync(parent))===comparable(parent);};
    if(!parentMatches())throw Error('output parent changed after review');
    // Exclusive directory creation is the no-clobber boundary. Never
    // recurse into a directory; never clean up an unverified replacement.
    io.mkdirSync(directory,{mode:0o700});
    const created=[];let directoryIdentity=null;
    const dirMatches=()=>{
        if(!directoryIdentity||!parentMatches())return false;
        const st=io.lstatSync(directory,{bigint:true});
        return st.isDirectory()&&identity(st)===directoryIdentity&&comparable(io.realpathSync(directory))===comparable(directory);
    };
    const guard=()=>{if(!dirMatches())throw Error('new output directory or parent identity changed');};
    try{
        const st=io.lstatSync(directory,{bigint:true});
        if(!st.isDirectory()||!parentMatches()||comparable(io.realpathSync(directory))!==comparable(directory))throw Error('new directory identity unverified');
        directoryIdentity=identity(st);guard();
        const S=writeVerified(path.join(directory,sourceName),source,created,io,guard);
        const H=writeVerified(path.join(directory,companionName),companion,created,io,guard);
        const checkedSource=readOwned(S,source,io,guard).toString('utf8'),checkedHtml=readOwned(H,companion,io,guard).toString('utf8');
        splitEnvelope(checkedHtml,checkedSource);
        const checked=inspectEditorHtml(checkedHtml,{sourceText:checkedSource,sourceByteHash:hash(checkedSource)});
        if(!checked.projectionVerified||checked.metadataMatchesFile!==true||checked.inventoryConfidence!=='bounded-balanced'||
            hash(checkedSource)!==approval.sourceSha256||hash(checkedHtml)!==approval.companionSha256)
            throw Error('written pair failed round-trip verification');
        recheckInputs();guard();
        const receipt=makeReceipt(approval);
        const receiptBytes=Buffer.from(JSON.stringify(receipt,null,2)+'\n','utf8'),R=writeVerified(path.join(directory,receiptName),receiptBytes,created,io,guard);
        readOwned(S,source,io,guard);readOwned(H,companion,io,guard);readOwned(R,receiptBytes,io,guard);
        recheckInputs();guard();
        return {status:'exported',directory,sourceName,companionName,receiptName,sourceSha256:approval.sourceSha256,companionSha256:approval.companionSha256};
    }catch(e){
        // Compare descriptor-based identities before any unlink. A
        // replaced path/directory belongs to someone else: leave it.
        // Portable Node path operations cannot eliminate all hostile
        // same-user rename races; refuse uncertain cleanup and retain
        // the incomplete private directory without a valid receipt.
        const failures=[];
        for(const entry of created.reverse())try{
            guard();if(!entry.state||stable(ownedStat(entry.target,entry.id,io))!==entry.state)throw Error('new file changed; preserved');io.unlinkSync(entry.target);
        }catch(err){failures.push(entry.target+': '+(err.code??err.message));}
        try{guard();io.rmdirSync(directory);}catch(err){failures.push(directory+': '+(err.code??err.message));}
        throw Error('export failed: '+e.message+(failures.length?'; incomplete output, inspect manually: '+failures.join('; '):'; new output rolled back'));
    }
}
function writePair(prepared,approval,io=fs){
    const {dst,approvalTemplate,source,companion,snapshots,review,verifyInputs,historical,indexConflict}=prepared;
    if(historical&&indexConflict)throw Error('Distinct historical and index export contracts required.');
    if(indexConflict){
        const {bindingSha256,evidenceSha256,...evidence}=indexConflict.conflict;
        if(approvalTemplate.format!=='spectral-git-index-merge-export-approval-v1'||
            bindingSha256!==approvalTemplate.indexBindingSha256||evidenceSha256!==approvalTemplate.indexEvidenceSha256||
            hash(JSON.stringify(evidence))!==evidenceSha256||
            indexConflict.choicesTemplate.indexBindingSha256!==bindingSha256||
            hash(JSON.stringify(indexConflict.choicesTemplate.choices))!==approvalTemplate.choicesSha256||
            hash(JSON.stringify(indexConflict.choicesTemplate))!==approvalTemplate.indexChoicesSha256||
            indexConflict.repositoryIdentitySha256!==approvalTemplate.repositoryIdentitySha256||
            review.outputAnnotationProvenance.evidenceSha256!==approvalTemplate.annotationProvenanceSha256||typeof verifyInputs!=='function')
            throw Error('Index export evidence changed after preparation.');
    }else if(approvalTemplate.format==='spectral-git-index-merge-export-approval-v1')throw Error('Index export evidence required.');
    const anonymousSlotEvidence=verifyAnonymousSlotEvidence(review);
    if(approvalTemplate.explicitAnonymousNoteSlotEvidenceSha256!==anonymousSlotEvidence?.evidenceSha256)throw Error('Anonymous note slot evidence changed after preparation.');
    return writeReviewedPair({dst,approvalTemplate,source,companion,sourceBytes:review.sourceBytes,companionBytes:review.companionBytes,
        recheckInputs:()=>{recheck(snapshots);if(verifyInputs)verifyInputs();},receiptName,
        makeReceipt:approved=>({format:indexConflict?'spectral-git-index-merge-export-receipt-v1':historical?'spectral-git-merge-export-receipt-v1':'spectral-merge-export-receipt-v1',approval:approved,inputs:review.inputs,
            ...(historical?{gitHistory:historical.history,historicalChoices:historical.choicesTemplate}:{}),
            ...(indexConflict?{gitIndexConflict:indexConflict.conflict,indexChoices:indexConflict.choicesTemplate,
                indexNotice:'Exact selected stage identity rechecked immediately before and after publication; no index or worktree application, no ancestor commit claim.'}:{}),
            sourceBytes:source.length,companionBytes:companion.length,
            annotationProvenanceSha256:review.outputAnnotationProvenance.evidenceSha256,
            ...(review.proof?.explicitDeletionChoicesVerified?{explicitDeletionEvidence:{evidenceSha256:review.proof.explicitDeletionEvidenceSha256,decisions:review.proof.explicitDeletionDecisions}}:{}),
            ...(review.proof?.explicitAdditionChoicesVerified?{explicitAdditionEvidence:{evidenceSha256:review.proof.explicitAdditionEvidenceSha256,decisions:review.proof.explicitAdditionDecisions}}:{}),
            ...(review.proof?.explicitMixedOrderAtomicVerified?{explicitMixedOrderAtomicEvidence:{evidenceSha256:review.proof.explicitMixedOrderAtomicEvidenceSha256,evidence:review.proof.explicitMixedOrderAtomicEvidence}}:{}),
            ...(anonymousSlotEvidence?{explicitAnonymousNoteSlotEvidence:anonymousSlotEvidence}:{}),
            ...(review.proof?.explicitOrderedAdditionVerified?{explicitOrderedAdditionEvidence:{evidenceSha256:review.proof.explicitOrderedAdditionEvidenceSha256,...(review.proof.explicitOrderedAdditionDecision?{decision:review.proof.explicitOrderedAdditionDecision}:{decisions:review.proof.explicitOrderedAdditionDecisions})}}:{}),
            status:'complete',notice:'New snapshot only, originals unchanged at verification. Existing active markup not sanitized; review before opening.'})},approval,io);
}
function previewExport(files,choices,directory,name,approval){
    const p=prepare(files,choices,directory,name);
    if(p.status!=='ready')return p;
    if(approval!==undefined)return writePair(p,approval);
    return {status:'approval-required',approvalTemplate:p.approvalTemplate,sourceBytes:p.source.length,companionBytes:p.companion.length,
        review:p.review,notice:'No files written. Inspect the exact source and companion preview, then approve the bound destination and both output hashes.'};
}
module.exports={previewExport,prepare,writePair,writeReviewedPair,destination,prepareReviewedOutput};
