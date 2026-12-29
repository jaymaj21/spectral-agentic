'use strict';
// Complete ordered context evidence, not a source edit or semantic
// correctness claim. No original/candidate HTML or media body.
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const fail=()=>{throw Object.assign(Error('Complete ordered impact evidence could not be verified.'),{code:'IMPACT_AUDIT_UNVERIFIED'});};
function buildLiteralImpactAudit(full,proposal,itemsSha256){
    if(full?.status!=='verified-complete-candidate'||!full.proof?.richInventoryPreserved||
        !full.proof.completeCompanionRoundTrip||!full.proof.fullCompanionInverseVerified||
        proposal?.status!=='verified-preview'||!Array.isArray(full.impactRows?.allRecords)||
        typeof itemsSha256!=='string'||!/^[a-f0-9]{64}$/.test(itemsSha256))fail();
    const context=full.annotationContext,rows=full.impactRows.allRecords,summary=context.summary;
    if(rows.length!==summary.annotations||rows.length>full.proof.inventoryRecords||
        proposal.sourceBeforeFileSha256!==full.proof.originalSourceSha256||
        proposal.sourceCandidateFileSha256!==full.sourceSha256||proposal.companionBeforeFileSha256!==full.proof.originalCompanionSha256||
        proposal.editorBeforeSha256!==full.proof.editorBeforeSha256||proposal.editorAfterSha256!==full.proof.editorAfterSha256)fail();
    const sourceEvidence={originalSourceSha256:proposal.sourceBeforeFileSha256,candidateSourceSha256:full.sourceSha256,
        originalEditorSha256:proposal.editorBeforeSha256,candidateEditorSha256:proposal.editorAfterSha256};
    if(sha(JSON.stringify({...sourceEvidence,records:rows}))!==context.evidenceSha256)fail();
    const statusKey={'context-changed':'contextChanged','mapping-uncertain':'mappingUncertain','shift-only':'shiftOnly','local-unchanged':'unchangedLocal','source-unchanged':'sourceUnchanged'};
    const counted={annotations:0,contextChanged:0,mappingUncertain:0,shiftOnly:0,unchangedLocal:0,sourceUnchanged:0},byKind=Object.create(null);
    let ordinal=0;
    for(const row of rows){
        if(!Number.isSafeInteger(row.ordinal)||row.ordinal<=ordinal||row.ordinal>full.proof.inventoryRecords||
            row.payloadUnchanged!==true||!Object.hasOwn(statusKey,row.status))fail();
        ordinal=row.ordinal;counted.annotations++;counted[statusKey[row.status]]++;byKind[row.kind]=(byKind[row.kind]??0)+1;
    }
    if(Object.keys(counted).some(k=>counted[k]!==summary[k])||Object.keys(byKind).length!==Object.keys(context.byKind).length||
        Object.keys(byKind).some(k=>byKind[k]!==context.byKind[k]))fail();
    const binding={format:'spectral-literal-impact-audit-v1',...sourceEvidence,
        originalCompanionSha256:proposal.companionBeforeFileSha256,candidateCompanionSha256:full.companionSha256,itemsSha256,
        richInventorySha256:full.proof.richInventorySha256,contextEvidenceSha256:context.evidenceSha256,mappingMode:proposal.mappingMode,
        sourceEncoding:proposal.sourceEncoding,sourceBeforeBytes:proposal.sourceBeforeBytes,sourceCandidateBytes:proposal.sourceCandidateBytes};
    return {format:binding.format,status:'verified-complete-read-only-impact-audit',binding,bindingSha256:sha(JSON.stringify(binding)),
        proof:full.proof,annotationContext:context,recordCount:rows.length,records:rows,
        notice:'All annotation context evidence records in original ordinal order. Payload unchanged is not explanation correctness. Source neighborhood previews may be clipped or unavailable; no native edit, Save, export approval or raw companion/media body.'};
}
module.exports={buildLiteralImpactAudit};
