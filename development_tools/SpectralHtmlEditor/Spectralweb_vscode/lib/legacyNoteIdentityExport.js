'use strict';
// Exact snapshot preparation, explicitly approved new-only separate pair.
// Never overwrites the ancestor or edits a live editor.
const path=require('node:path'),{createHash}=require('node:crypto');
const {destination,writeReviewedPair}=require('./semanticMergeExport');
const {guardLocalExportLocations}=require('./literalSourceExport');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./vscodeReviewInputs');
const {parseChoiceManifest}=require('./semanticMergeReview');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {reviewLegacyNoteIdentity}=require('./legacyNoteIdentityPromotion');
const receiptName='spectral-note-identity-receipt.json',hash=x=>createHash('sha256').update(x).digest('hex');
function prepareIdentityExport(options,nativeSelection){
    const name=path.basename(path.resolve(options.source)),dst=destination(options.outputDir,name);
    const native=nativeSelection!==undefined;
    if(native&&(options.choices!==undefined||options.approvalPath!==undefined||typeof nativeSelection.recheck!=='function'))throw Error('Invalid native identity selection contract.');
    const inputPaths=native?[options.source,options.companion]:[options.source,options.companion,options.choices];
    if([dst.sourceName,dst.companionName].some(n=>n.toLowerCase()===receiptName))throw Error('Source filename conflicts with fixed receipt.');
    const checkLocations=()=>guardLocalExportLocations(inputPaths,dst,options.outputDir,options.approvalPath);
    const initial=checkLocations();
    const S=readLocalReviewSnapshot(initial[0].file,'source'),H=readLocalReviewSnapshot(initial[1].file,'html'),C=native?null:readLocalReviewSnapshot(initial[2].file,'source');
    const snapshots=C?[S,H,C]:[S,H];
    if(C&&C.bytes>1024*1024)throw Error('Choice manifest exceeds byte budget.');
    if(native&&(S.sha256!==nativeSelection.sourceSha256||H.sha256!==nativeSelection.companionSha256))throw Error('Native selection no longer matches exact original bytes.');
    const manifest=native?nativeSelection.manifest:parseChoiceManifest(C.text.startsWith('\uFEFF')?C.text.slice(1):C.text);
    const review=reviewLegacyNoteIdentity(H.text,S.text,S.sha256,manifest);
    if(review.status!=='verified-identity-promotion-preview'||!review.assigned.length||!review.proof.exactInverse)throw Error('A verified non-empty explicit note promotion is required: '+(review.reason??review.status));
    const env=splitEnvelope(review.companionHtml,review.sourceCandidate);
    if(env.metadata.sourceFileName!==name)throw Error('Preserved sourceFileName must exactly match original source basename.');
    const source=Buffer.from(review.sourceCandidate,'utf8'),companion=Buffer.from(review.companionHtml,'utf8');
    if(hash(source)!==S.sha256||!source.equals(Buffer.from(S.text,'utf8'))||hash(companion)!==review.companionSha256||review.originalCompanionSha256!==H.sha256)throw Error('Exact byte evidence mismatch.');
    const evidence={bindingSha256:review.bindingSha256,assigned:review.assigned.map(({notePreview,...record})=>record),proof:review.proof};
    const approvalTemplate={format:'spectral-note-identity-export-approval-v1',bindingSha256:review.bindingSha256,originalSourceSha256:S.sha256,originalCompanionSha256:H.sha256,
        choiceOrigin:native?'native-selection':'manifest-file',choicesFileSha256:C?.sha256??null,choicesSha256:hash(JSON.stringify(manifest)),promotionEvidenceSha256:hash(JSON.stringify(evidence)),sourceSha256:hash(source),companionSha256:hash(companion),
        sourceBytes:source.length,companionBytes:companion.length,directory:dst.directory,sourceName:dst.sourceName,companionName:dst.companionName,parentIdentitySha256:hash(dst.parentIdentity),approved:false};
    const recheckInputs=()=>{
        const now=checkLocations();
        if(now.some((v,i)=>v.canonical!==initial[i].canonical||v.physical!==initial[i].physical))throw Error('Original input identity changed.');
        verifyLocalSnapshots(snapshots);if(native)nativeSelection.recheck();if(options.verifyAdditional)options.verifyAdditional();
    };
    recheckInputs();
    return {evidence,prepared:{dst,approvalTemplate,source,companion,sourceBytes:source.length,companionBytes:companion.length,recheckInputs,receiptName,
        makeReceipt:approval=>({format:'spectral-note-identity-export-receipt-v1',approval,evidence,status:'complete',
            notice:'New ancestor snapshot only. Original markup, source URI and save provenance retained; not sanitized. Review before opening. Use the same prepared ancestor as the common base for future branches.'})}};
}
function previewIdentityExport(options,approval){
    const {evidence,prepared}=prepareIdentityExport(options);
    if(approval!==undefined)return writeReviewedPair(prepared,approval);
    return {status:'approval-required',approvalTemplate:prepared.approvalTemplate,evidence,notice:'No files written; explicitly approve these exact new-only output bytes and destination after reviewing the promotion.'};
}
module.exports={prepareIdentityExport,previewIdentityExport};
