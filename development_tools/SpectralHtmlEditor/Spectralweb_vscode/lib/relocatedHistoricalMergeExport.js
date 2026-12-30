'use strict';
const {verifyAnonymousSlotEvidence}=require('./anonymousNoteSlotProof');
// New-only publication proof for the explicitly selected native identity
// and completed source/rich choices. Does not apply a merge to Git. The
// selected sourceUri is historical identity data, never dereferenced or
// used as the output path. A separate approval binds exact bytes/location.
const {createHash}=require('node:crypto');
const {verifyHistoryCapture}=require('./gitReviewObjects');
const {reviewRelocatedHistoricalMerge}=require('./relocatedHistoricalMergeReview');
const {checkOutside}=require('./historicalMergeExport');
const {destination,writeReviewedPair}=require('./semanticMergeExport');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {inspectEditorHtml}=require('./semanticRichDiff');
const sides=['base','left','right'],hash=x=>createHash('sha256').update(x).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
function prepareRelocationExport(capture,manifest,directory,name,{verifyAdditional=null}={}){
    const dst=destination(directory,name);
    checkOutside(capture,dst.directory);
    const result=reviewRelocatedHistoricalMerge(capture,manifest);
    if(result.status!=='verified-combined-preview')return {status:'blocked',reason:result.reason??result.review?.reason??result.status};
    const r=result.review,n=result.normalization;
    const source=Buffer.from(r.sourceCandidate,'utf8'),companion=Buffer.from(r.companionHtml,'utf8');
    const env=splitEnvelope(r.companionHtml,r.sourceCandidate),inv=inspectEditorHtml(r.companionHtml,{sourceText:r.sourceCandidate,sourceByteHash:r.sourceSha256});
    if(name!==n.targetName||env.metadata.sourceFileName!==name||hash(env.metadata.sourceUri)!==n.targetUriSha256)
        throw Error('Output name must exactly match the explicitly selected native filename; historical identity is not rebound to a filesystem path.');
    if(hash(source)!==r.sourceSha256||hash(companion)!==r.companionSha256||source.length!==r.sourceBytes||companion.length!==r.companionBytes||
       !inv.projectionVerified||inv.metadataMatchesFile!==true||inv.inventoryConfidence!=='bounded-balanced')
        throw Error('Exact relocated output source and editor evidence not verified.');
    // Snapshot all receipt material locally; neither posted choice nor
    // the caller's mutable capture object is used as write authority.
    const history=clone(result.history),choices=clone(result.choicesTemplate),normalization=clone(n),normalizedInputs=clone(r.inputs),
        repositoryLocationSha256=hash(JSON.stringify(capture.localLocations));
    const anonymousSlotEvidence=verifyAnonymousSlotEvidence(r);
    const approvalTemplate={format:'spectral-git-relocation-export-approval-v1',historyBindingSha256:history.bindingSha256,
        historyEvidenceSha256:history.evidenceSha256,identityBindingSha256:normalization.identityBindingSha256,normalizationSha256:hash(JSON.stringify(normalization)),
        relocationChoicesSha256:hash(JSON.stringify(choices)),reviewId:r.reviewId,normalizedInputsSha256:hash(JSON.stringify(normalizedInputs)),
        annotationProvenanceSha256:r.outputAnnotationProvenance.evidenceSha256,sourceSha256:r.sourceSha256,companionSha256:r.companionSha256,
        ...(r.proof?.explicitDeletionChoicesVerified?{explicitDeletionEvidenceSha256:r.proof.explicitDeletionEvidenceSha256}:{}),
        ...(r.proof?.explicitAdditionChoicesVerified?{explicitAdditionEvidenceSha256:r.proof.explicitAdditionEvidenceSha256}:{}),
        ...(r.proof?.explicitOrderedAdditionVerified?{explicitOrderedAdditionEvidenceSha256:r.proof.explicitOrderedAdditionEvidenceSha256}:{}),
        ...(r.proof?.explicitMixedOrderAtomicVerified?{explicitMixedOrderAtomicEvidenceSha256:r.proof.explicitMixedOrderAtomicEvidenceSha256}:{}),
        ...(anonymousSlotEvidence?{explicitAnonymousNoteSlotEvidenceSha256:anonymousSlotEvidence.evidenceSha256}:{}),
        directory:dst.directory,sourceName:dst.sourceName,companionName:dst.companionName,parentIdentitySha256:hash(dst.parentIdentity),
        repositoryLocationSha256,approved:false};
    const check=()=>{
        if(!verifyHistoryCapture(capture,sides,history.evidenceSha256)||hash(JSON.stringify(capture.localLocations))!==repositoryLocationSha256)
            throw Error('Original pinned history or repository location changed after relocation review.');
        checkOutside(capture,dst.directory);if(verifyAdditional)verifyAdditional();
    };
    check();
    return {status:'ready',publication:{dst,approvalTemplate,source,companion,sourceBytes:source.length,companionBytes:companion.length,
        recheckInputs:check,receiptName:'spectral-merge-receipt.json',makeReceipt:approved=>({
            format:'spectral-git-relocation-export-receipt-v1',approval:approved,gitHistory:history,relocationChoices:choices,identityNormalization:normalization,
            normalizedInputs,sourceBytes:source.length,companionBytes:companion.length,
            annotationProvenanceSha256:r.outputAnnotationProvenance.evidenceSha256,
            ...(r.proof?.explicitDeletionChoicesVerified?{explicitDeletionEvidence:{evidenceSha256:r.proof.explicitDeletionEvidenceSha256,decisions:r.proof.explicitDeletionDecisions}}:{}),
            ...(r.proof?.explicitAdditionChoicesVerified?{explicitAdditionEvidence:{evidenceSha256:r.proof.explicitAdditionEvidenceSha256,decisions:r.proof.explicitAdditionDecisions}}:{}),
            ...(r.proof?.explicitMixedOrderAtomicVerified?{explicitMixedOrderAtomicEvidence:{evidenceSha256:r.proof.explicitMixedOrderAtomicEvidenceSha256,evidence:r.proof.explicitMixedOrderAtomicEvidence}}:{}),
            ...(anonymousSlotEvidence?{explicitAnonymousNoteSlotEvidence:anonymousSlotEvidence}:{}),
            ...(r.proof?.explicitOrderedAdditionVerified?{explicitOrderedAdditionEvidence:{evidenceSha256:r.proof.explicitOrderedAdditionEvidenceSha256,...(r.proof.explicitOrderedAdditionDecision?{decision:r.proof.explicitOrderedAdditionDecision}:{decisions:r.proof.explicitOrderedAdditionDecisions})}}:{}),status:'complete',
            notice:'New isolated pair only. Historical source URI is preserved as identity data, not dereferenced. Active markup preserved, not sanitized; inspect before opening.'
        })},normalization,history,choices};
}
function previewRelocationExport(capture,manifest,directory,name,approval,options){
    const p=prepareRelocationExport(capture,manifest,directory,name,options);
    if(p.status!=='ready')return p;
    if(approval!==undefined)return writeReviewedPair(p.publication,approval);
    const q=p.publication;
    return {status:'approval-required',approvalTemplate:q.approvalTemplate,sourceBytes:q.sourceBytes,companionBytes:q.companionBytes,
        history:p.history,normalization:p.normalization,relocationChoices:p.choices,
        notice:'No output created. Verify exact chosen native identity and both output hashes, then separately approve this new outside-repository destination.'};
}
module.exports={prepareRelocationExport,previewRelocationExport};
