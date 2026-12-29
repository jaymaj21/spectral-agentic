'use strict';

// A review checklist is a declaration by the reviewer about a
// verified output, not authorship, a semantic proof, an electronic
// signature or export permission. Recompute from exact originals;
// no caller-supplied report is itself verification authority.
const {createHash}=require('node:crypto');
const {parseChoiceManifest}=require('./semanticMergeReview');
const {summarizeNoteContexts,summarizeMediaContexts,summarizeAllMediaContexts}=require('./noteContextReview');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
    Object.keys(x).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(x,k));
const MAX_RECORDS=10000,MAX_REPORT_BYTES=32*1024*1024,MAX_REVIEW_BYTES=16*1024*1024,MAX_COMMENT=1024;
const bindingKeys=['reviewId','choicesSha256','sourceSha256','companionSha256','evidenceSha256','recordCount'];
const states=['unreviewed','reviewed','needs-rework'];
const recordStatuses=['context-review','uncertain','shift-only','local-unchanged','source-unchanged'];
const disclaimer='Reviewer-declared checklist only. No claim of authorship, correctness, freshness, identity, or approval to export. Local unchanged context is not proof of semantic validity.';

function buildAnnotationReviewAudit(review){
    if(review?.status!=='verified-combined-preview')throw Error('A complete verified combined merge preview is required.');
    const p=review.outputAnnotationProvenance;
    if(!p||p.format!=='spectral-output-annotation-provenance-v1'||!Array.isArray(p.allRecords))
        throw Error('Complete output annotation evidence is unavailable; recompute with all records enabled.');
    if(!exact(review.inputs,['base','left','right'])||!Object.values(review.inputs).every(x=>exact(x,['htmlSha256','sourceSha256'])&&sha(x.htmlSha256)&&sha(x.sourceSha256))||
        hash(JSON.stringify(['spectral-merge-review-v1',review.inputs]))!==review.reviewId)
        throw Error('Original six input fingerprints are not bound to this review.');
    if(![review.reviewId,review.sourceSha256,review.companionSha256,p.choicesSha256,p.evidenceSha256].every(sha)||
        p.reviewId!==review.reviewId||p.sourceSha256!==review.sourceSha256||p.companionSha256!==review.companionSha256||
        typeof review.sourceCandidate!=='string'||typeof review.companionHtml!=='string'||
        hash(review.sourceCandidate)!==review.sourceSha256||hash(review.companionHtml)!==review.companionSha256||
        hash(JSON.stringify(review.choicesTemplate))!==p.choicesSha256)
        throw Error('Output source, companion, review or choice evidence does not verify.');
    const records=p.allRecords;
    if(!Number.isSafeInteger(p.summary?.annotations)||records.length!==p.summary.annotations||
        !Array.isArray(p.records)||p.records.length+p.omitted!==records.length)
        throw Error('Incomplete output annotation count; no partial checklist.');
    if(records.length>MAX_RECORDS)throw Error('Annotation audit exceeds complete record limit; no truncated checklist was produced.');
    if(!exact(p.branchEvidence,['base','left','right'])||!Object.values(p.branchEvidence).every(sha))
        throw Error('Branch context proof is unavailable.');
    // Same complete evidence hash, order and bindings as construction trace.
    const digest=hash(JSON.stringify({reviewId:p.reviewId,choicesSha256:p.choicesSha256,sourceSha256:p.sourceSha256,
        companionSha256:p.companionSha256,branchEvidence:p.branchEvidence,records}));
    if(digest!==p.evidenceSha256)throw Error('Full annotation evidence digest mismatch.');
    const binding={reviewId:p.reviewId,choicesSha256:p.choicesSha256,sourceSha256:p.sourceSha256,
        companionSha256:p.companionSha256,evidenceSha256:p.evidenceSha256,recordCount:records.length};
    let last=0;
    const entries=records.map(record=>{
        if(!record||!Number.isSafeInteger(record.outputOrdinal)||record.outputOrdinal<=last||
            !sha(record.payloadSha256)||!recordStatuses.includes(record.status))
            throw Error('Invalid or non-unique output annotation ordinal/evidence.');
        last=record.outputOrdinal;
        // The complete evidence digest already binds source/companion
        // and all siblings. Identical anonymous payloads get distinct
        // record IDs through their exact proven output ordinals.
        const recordId=hash(JSON.stringify(['spectral-annotation-review-record-v1',digest,record]));
        return {recordId,evidence:record};
    });
    // Explicit deletion is not an output annotation to check off. Preserve
    // its already-bound choice and verified construction evidence separately.
    let deletionEvidence=null;
    if(review.proof?.explicitDeletionChoicesVerified){
        const ds=review.proof.explicitDeletionDecisions,groups=review.richReview?.groups,choices=review.choicesTemplate?.rich?.choices;
        if(!Array.isArray(ds)||!ds.length||!Array.isArray(groups)||groups.filter(g=>g.type==='deletion-versus-change').length!==ds.length||!Array.isArray(choices)||
           hash(JSON.stringify(ds))!==review.proof.explicitDeletionEvidenceSha256||JSON.stringify(ds.filter(d=>d.outcome==='delete').map(d=>d.recordId))!==JSON.stringify(review.proof.selectedDeletedIds))
            throw Error('Explicit deletion choice evidence inconsistent.');
        const seen=new Set();
        for(const d of ds){
            const g=groups.find(x=>x.id===d.groupId),c=choices.find(x=>x.id===d.groupId);
            if(!['delete','retain'].includes(d.outcome)||!['left','right'].includes(d.missingSide)||!['base','left','right'].includes(d.chosenSide)||!sha(d.ancestorSubtreeSha256)||(d.outcome==='delete'?d.selectedSubtreeSha256!==null:!sha(d.selectedSubtreeSha256))||seen.has(d.groupId)||!g||g.type!=='deletion-versus-change'||g.recordId!==d.recordId||g.missingSide!==d.missingSide||g.choose!==d.chosenSide||c?.choose!==d.chosenSide||
               g.alternatives.base.subtreeHash!==d.ancestorSubtreeSha256||(g.alternatives[d.chosenSide]?.deleted===true)!==(d.outcome==='delete')||
               (g.alternatives[d.chosenSide]?.subtreeHash??null)!==d.selectedSubtreeSha256)
                throw Error('Explicit deletion choice is not bound to the verified rich decision.');
            seen.add(d.groupId);
        }
        deletionEvidence={evidenceSha256:review.proof.explicitDeletionEvidenceSha256,decisions:ds};
    }
    let additionEvidence=null;
    if(review.proof?.explicitAdditionChoicesVerified){
        const ds=review.proof.explicitAdditionDecisions,groups=review.richReview?.groups,choices=review.choicesTemplate?.rich?.choices;
        if(!Array.isArray(ds)||!ds.length||!Array.isArray(groups)||groups.filter(g=>g.type==='same-id-competing-addition').length!==ds.length||!Array.isArray(choices)||
           hash(JSON.stringify(ds))!==review.proof.explicitAdditionEvidenceSha256)throw Error('Explicit competing-addition choice evidence inconsistent.');
        const seen=new Set();for(const d of ds){
            const g=groups.find(x=>x.id===d.groupId),c=choices.find(x=>x.id===d.groupId);
            if(!['omit','retain'].includes(d.outcome)||!['base','left','right'].includes(d.chosenSide)||!Number.isSafeInteger(d.ancestorGap)||d.ancestorGap<0||
               !sha(d.leftSubtreeSha256)||!sha(d.rightSubtreeSha256)||(d.outcome==='omit'?d.selectedSubtreeSha256!==null:!sha(d.selectedSubtreeSha256))||
               seen.has(d.groupId)||!g||g.type!=='same-id-competing-addition'||g.recordId!==d.recordId||g.ancestorGap!==d.ancestorGap||g.choose!==d.chosenSide||c?.choose!==d.chosenSide||
               g.alternatives.left.subtreeHash!==d.leftSubtreeSha256||g.alternatives.right.subtreeHash!==d.rightSubtreeSha256||
               (g.alternatives[d.chosenSide]?.notAdded===true)!==(d.outcome==='omit')||(g.alternatives[d.chosenSide]?.subtreeHash??null)!==d.selectedSubtreeSha256)
                throw Error('Explicit competing-addition choice is not bound to the verified rich decision.');
            seen.add(d.groupId);
        }
        additionEvidence={evidenceSha256:review.proof.explicitAdditionEvidenceSha256,decisions:ds};
    }
    let orderedAdditionEvidence=null;
    if(review.proof?.explicitOrderedAdditionVerified){
        const single=review.proof.explicitOrderedAdditionDecision??null,multiple=review.proof.explicitOrderedAdditionDecisions??null,
            ds=single?[single]:multiple,groups=review.richReview?.groups,choices=review.choicesTemplate?.rich?.choices;
        if(!Array.isArray(ds)||!ds.length||(single&&multiple)||groups?.filter(g=>g.type==='ordered-distinct-additions').length!==ds.length||
           hash(JSON.stringify(single??multiple))!==review.proof.explicitOrderedAdditionEvidenceSha256)throw Error('Explicit ordered-addition evidence not bound to review.');
        const richInputs=review.richReview?.inputs;
        if(!exact(richInputs,['base','left','right'])||!Object.values(richInputs).every(x=>exact(x,['htmlSha256','sourceSha256'])&&sha(x.htmlSha256)&&sha(x.sourceSha256)))throw Error('Ordered-addition rebased input evidence unavailable.');
        const multiBinding=single?null:hash(JSON.stringify({format:'spectral-multi-ordered-addition-choice-v1',inputs:richInputs,groups:ds.map(d=>({id:d.groupId,...d.inputs}))}));
        const seen=new Set();
        for(const d of ds){
            const g=groups.find(x=>x.id===d?.groupId),c=choices?.find(x=>x.id===d?.groupId);
            const expectedBinding=single?hash(JSON.stringify({format:'spectral-ordered-addition-choice-v1',inputs:richInputs,group:d.inputs})):hash(JSON.stringify({inputs:richInputs,group:d.inputs}));
            if(d.orderBindingSha256!==expectedBinding||(!single&&d.multiGroupBindingSha256!==multiBinding))throw Error('Explicit order group digest does not match normalized input evidence.');
            if(seen.has(d.groupId)||!g||g.type!=='ordered-distinct-additions'||g.choose!==d.chosenOrder||c?.choose!==d.chosenOrder||
               !sha(d.orderBindingSha256)||d.groupId!==(single?'rich-order-':'multi-order-')+d.orderBindingSha256||(!single&&!sha(d.multiGroupBindingSha256))||
               !Number.isSafeInteger(d.ancestorRawGap)||d.ancestorRawGap!==g.ancestorRawGap||d.inputs?.ancestorRawGap!==g.ancestorRawGap)
                throw Error('Explicit ordered-addition evidence not bound to this choice.');
            const left=g.alternatives.left.records.map(a=>({id:a.id,subtreeSha256:a.subtreeHash})),right=g.alternatives.right.records.map(a=>({id:a.id,subtreeSha256:a.subtreeHash}));
            const validOrder={base:[],left:left,right:right,'left-then-right':[...left,...right],'right-then-left':[...right,...left]};
            const selected=Object.hasOwn(validOrder,d.chosenOrder)?validOrder[d.chosenOrder].map(a=>a.id):null,all=[...left,...right].map(a=>a.id);
            if(!selected||JSON.stringify(d.inputs.left)!==JSON.stringify(left)||JSON.stringify(d.inputs.right)!==JSON.stringify(right)||
               JSON.stringify(d.selectedOrder)!==JSON.stringify(selected)||JSON.stringify(d.omittedIds)!==JSON.stringify(all.filter(id=>!selected.includes(id))))
                throw Error('Explicit ordered-addition selected or omitted records mismatch.');
            seen.add(d.groupId);
        }
        orderedAdditionEvidence={evidenceSha256:review.proof.explicitOrderedAdditionEvidenceSha256,...(single?{decision:single}:{decisions:ds})};
    }
    const reviewTemplate={format:'spectral-annotation-review-v1',binding,
        decisions:entries.map(x=>({recordId:x.recordId,outputOrdinal:x.evidence.outputOrdinal,status:'unreviewed',comment:''}))};
    return {format:'spectral-annotation-audit-v1',binding,inputFingerprints:review.inputs,choicesManifest:review.choicesTemplate,
        branchEvidence:p.branchEvidence,summary:p.summary,noteContextSummary:summarizeNoteContexts(records),mediaContextSummary:summarizeMediaContexts(records),allMediaContextSummary:summarizeAllMediaContexts(records),allRecords:entries,reviewTemplate,
        ...(deletionEvidence?{explicitDeletionEvidence:deletionEvidence}:{}),...(additionEvidence?{explicitAdditionEvidence:additionEvidence}:{}),...(orderedAdditionEvidence?{explicitOrderedAdditionEvidence:orderedAdditionEvidence}:{}),displayOmitted:p.omitted,notice:disclaimer+' All construction records are included; source/payload previews within evidence remain bounded hints, not the original full content.'};
}

// Shared validation for distinct, explicitly selected checklist
// schemas. Schema is trusted code, never taken from a declaration.
function checkDeclaredChecklist(expected,declared,{templateFormat,bindingKeys,ordinalKey,receiptFormat}){
    const binding=expected?.binding;
    if(!expected||expected.format!==templateFormat||!exact(binding,bindingKeys)||
        !exact(declared,['format','binding','decisions'])||declared.format!==templateFormat||
        !exact(declared.binding,bindingKeys)||!bindingKeys.every(k=>declared.binding[k]===binding[k]))
        throw Error('Annotation checklist is stale or not bound to this recomputed exact output.');
    if(!Array.isArray(declared.decisions)||declared.decisions.length!==expected.decisions.length)
        throw Error('Exactly one decision for every annotation is required; no missing or extra records.');
    const summary={unreviewed:0,reviewed:0,needsRework:0};
    const decisions=declared.decisions.map((d,i)=>{
        const e=expected.decisions[i];
        if(!exact(d,['recordId',ordinalKey,'status','comment'])||d.recordId!==e.recordId||
            d[ordinalKey]!==e[ordinalKey]||!states.includes(d.status)||typeof d.comment!=='string'||
            d.comment.length>MAX_COMMENT||d.comment.includes('\0')||Buffer.from(d.comment,'utf8').toString('utf8')!==d.comment)
            throw Error('Invalid, duplicate, reordered or stale annotation decision at row '+(i+1)+'.');
        summary[d.status==='needs-rework'?'needsRework':d.status]++;
        return {recordId:d.recordId,[ordinalKey]:d[ordinalKey],status:d.status,comment:d.comment};
    });
    const status=decisions.length===0?'no-annotation-records':summary.needsRework?'needs-rework':
        summary.unreviewed?'review-incomplete':'all-records-marked-reviewed';
    const receipt={format:receiptFormat,binding,summary,status,decisions};
    return {...receipt,receiptSha256:hash(JSON.stringify(receipt)),notice:disclaimer};
}
function checkAnnotationReview(audit,declared){
    if(audit?.format!=='spectral-annotation-audit-v1')throw Error('Expected freshly recomputed merge annotation audit.');
    return checkDeclaredChecklist(audit.reviewTemplate,declared,{templateFormat:'spectral-annotation-review-v1',bindingKeys,
        ordinalKey:'outputOrdinal',receiptFormat:'spectral-annotation-review-receipt-v1'});
}
function parseAnnotationReview(raw){
    if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX_REVIEW_BYTES)throw Error('Annotation review file exceeds complete byte limit.');
    // UTF-8 BOM belongs to a JSON file envelope, not a declaration key.
    return parseChoiceManifest(raw.charCodeAt(0)===0xfeff?raw.slice(1):raw);
}
function serializeAudit(value){
    const json=JSON.stringify(value,null,2);
    if(Buffer.byteLength(json,'utf8')>MAX_REPORT_BYTES)throw Error('Complete annotation report exceeds byte limit; no truncated audit was emitted.');
    return json;
}
module.exports={buildAnnotationReviewAudit,checkAnnotationReview,checkDeclaredChecklist,parseAnnotationReview,serializeAudit,MAX_RECORDS,MAX_REPORT_BYTES,MAX_REVIEW_BYTES,MAX_COMMENT};
