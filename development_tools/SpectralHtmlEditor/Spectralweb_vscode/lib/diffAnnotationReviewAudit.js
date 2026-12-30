'use strict';

// Complete two-way annotation review is different from proving merge
// construction. These records describe exact earlier/later inputs and
// mechanical correspondence only. Ambiguity is never an invented pair.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,compareInspections}=require('./semanticRichDiff');
const {lineStarts,context}=require('./annotationContextReview');
const {summarizeNoteContexts,summarizeMediaContexts,summarizeAllMediaContexts}=require('./noteContextReview');
const {checkDeclaredChecklist,MAX_RECORDS}=require('./annotationReviewAudit');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const strongMethods=new Set(['identical-fragment','stable-id','exact-subtree-and-anchor','exact-content-and-anchor']);
const bindingKeys=['comparisonId','leftSourceSha256','leftCompanionSha256','rightSourceSha256','rightCompanionSha256','evidenceSha256','recordCount'];
const notice='Exact saved-file comparison evidence only. Match methods are diagnostic (weak matches are candidates); unpaired and ambiguous rows have no invented correspondence. Reviewer declarations do not certify authorship, semantic correctness, freshness or approval to write. Local unchanged context is not proof of correctness. Coverage is of annotation records, not a certification of all structural/opaque records or outer HTML behavior.';
function inspectInput(input,side){
    if(!input||typeof input.source!=='string'||typeof input.html!=='string'||
        !sha(input.sourceSha256)||!sha(input.htmlSha256)||
        Buffer.from(input.source,'utf8').toString('utf8')!==input.source||Buffer.from(input.html,'utf8').toString('utf8')!==input.html||
        hash(input.source)!==input.sourceSha256||hash(input.html)!==input.htmlSha256)
        throw Error('Exact four UTF-8 source/companion fingerprints required; invalid '+side+' input.');
    const x=inspectEditorHtml(input.html,{sourceText:input.source,sourceByteHash:input.sourceSha256});
    if(!x.projectionVerified||!x.sourceBytesVerified||x.inventoryConfidence!=='bounded-balanced'||x.metadataMatchesFile===false||
        x.warnings.some(w=>w.startsWith('duplicate editor ID')))
        throw Error('Complete annotation audit needs verified source projection, bounded balanced inventory and non-stale metadata/unique IDs on '+side+'.');
    return x;
}
function matchItems(report,L,R){
    const left=new Map(),right=new Map();
    for(const m of report.rich.matches){
        if(!Number.isSafeInteger(m.leftOrdinal)||!Number.isSafeInteger(m.rightOrdinal)||
            L.inventory[m.leftOrdinal-1]?.ordinal!==m.leftOrdinal||R.inventory[m.rightOrdinal-1]?.ordinal!==m.rightOrdinal||
            left.has(m.leftOrdinal)||right.has(m.rightOrdinal))throw Error('Unverified or duplicate comparison match.');
        left.set(m.leftOrdinal,m);right.set(m.rightOrdinal,m);
    }
    const groups=[],leftAmbiguous=new Map(),rightAmbiguous=new Map();
    for(const g of report.rich.ambiguous){
        const before=g.before.map(a=>a.ordinal),after=g.after.map(a=>a.ordinal);
        // Retain whole candidate group, not an arbitrary matching pair.
        const group={reason:g.reason,kind:g.kind,leftOrdinals:before,rightOrdinals:after};
        const groupId=hash(JSON.stringify(['spectral-diff-ambiguity-v1',group]));
        for(const [side,items,map,matched,inv] of [['left',g.before,leftAmbiguous,left,L.inventory],['right',g.after,rightAmbiguous,right,R.inventory]]){
            for(const a of items){
                const item=inv[a.ordinal-1];
                if(!item||item.ordinal!==a.ordinal||item.rawHash!==a.rawHash||map.has(a.ordinal)||matched.has(a.ordinal))
                    throw Error('Unverified or duplicate ambiguity member: '+side);
                map.set(a.ordinal,groupId);
            }
        }
        if(g.before.some(a=>a.category==='annotation')||g.after.some(a=>a.category==='annotation'))groups.push({groupId,...group});
    }
    return {left,right,leftAmbiguous,rightAmbiguous,groups};
}
function itemEvidence(item,ctx){
    if(!item)return null;
    return {ordinal:item.ordinal,id:item.id,category:item.category,kind:item.kind,payloadScope:item.rawHashScope,
        payloadSha256:item.rawHash,semanticSha256:item.semanticHash,subtreeSha256:item.rawHashScope==='subtree'?item.subtreeHash:null,
        notePreview:item.notePreview??null,...(item.styledExplanation?{styledExplanation:item.styledExplanation}:{}),...(item.typedLink?{typedLink:item.typedLink}:{}),...(item.noteContext?{noteContext:item.noteContext}:{}),...(item.mediaContext?{mediaContext:item.mediaContext}:{}),
        anchor:{projectionStart:item.anchor.projectionStart,projectionEnd:item.anchor.projectionEnd,line:item.anchor.line,column:item.anchor.column,
            parentId:item.anchor.parentId,key:item.anchor.key,contextKey:item.anchor.contextKey,
            sourceStartRange:item.anchor.sourceStartRange,sourceEndRange:item.anchor.sourceEndRange,sourceMappingUnique:item.anchor.sourceMappingUnique===true,
            sourceByteStartRange:item.anchor.sourceByteStartRange,sourceByteEndRange:item.anchor.sourceByteEndRange},
        context:ctx};
}
function buildDiffAnnotationAudit({left,right}){
    const L=inspectInput(left,'left'),R=inspectInput(right,'right');
    const comparisonId=hash(JSON.stringify([left.sourceSha256,left.htmlSha256,right.sourceSha256,right.htmlSha256]));
    const leftCount=L.inventory.filter(x=>x.category==='annotation').length,rightCount=R.inventory.filter(x=>x.category==='annotation').length;
    if(leftCount+rightCount>2*MAX_RECORDS)throw Error('Complete diff annotation audit exceeds record limit.');
    const report=compareInspections(L,R,{includeMatches:true});
    if(!report.rich||!report.projectionsVerified||!Array.isArray(report.rich.matches))throw Error('Complete comparison match evidence unavailable.');
    const matches=matchItems(report,L,R);
    const startsL=lineStarts(L.authority),startsR=lineStarts(R.authority),sameSource=L.sourceHash===R.sourceHash;
    const seenL=new Set(),seenR=new Set(),records=[],byStatus=Object.create(null),byKind=Object.create(null);
    const counts={leftAnnotations:leftCount,rightAnnotations:rightCount,rows:0,pairedAnnotations:0,categoryTransitions:0,leftUnpaired:0,rightUnpaired:0,
        ambiguousLeft:0,ambiguousRight:0,added:0,removed:0};
    function emit(a,b,m,ambiguityId){
        if(!a&&!b)throw Error('Missing diff annotation evidence.');
        if(a?.category==='annotation'){if(seenL.has(a.ordinal))throw Error('Repeated left annotation audit row.');seenL.add(a.ordinal);}
        if(b?.category==='annotation'){if(seenR.has(b.ordinal))throw Error('Repeated right annotation audit row.');seenR.add(b.ordinal);}
        if(records.length>=MAX_RECORDS)throw Error('Complete diff annotation audit exceeds record limit; no truncated checklist.');
        const before=a?context(L.authority,startsL,a.anchor):null,after=b?context(R.authority,startsR,b.anchor):null;
        let status,flags={},correspondence;
        if(m){
            const transition=a.kind!==b.kind||a.category!==b.category;
            const payloadChanged=a.semanticHash!==b.semanticHash||transition;
            const serializationChanged=a.rawHash!==b.rawHash||a.rawHashScope!==b.rawHashScope;
            const candidateCorrespondence=!strongMethods.has(m.method);
            const projectedChanged=a.anchor.contextKey!==b.anchor.contextKey;
            const rawChanged=before&&after?before.sha256!==after.sha256:null;
            const mappingUncertain=!before||!after||!before.mappingUnique||!after.mappingUnique;
            const shifted=a.anchor.projectionStart!==b.anchor.projectionStart||a.anchor.projectionEnd!==b.anchor.projectionEnd||
                JSON.stringify(a.anchor.sourceStartRange)!==JSON.stringify(b.anchor.sourceStartRange)||JSON.stringify(a.anchor.sourceEndRange)!==JSON.stringify(b.anchor.sourceEndRange);
            flags={payloadChanged,serializationChanged,projectedChanged,rawChanged,mappingUncertain,candidateCorrespondence,
                shifted,anchorChanged:m.anchorChanged===true,orderChanged:m.orderChanged===true};
            status=transition?'kind-or-category-changed':payloadChanged?'payload-changed':serializationChanged?'serialization-changed':
                projectedChanged||rawChanged===true?'context-review':candidateCorrespondence||mappingUncertain?'uncertain':
                flags.orderChanged?'order-changed':shifted?'shift-only':sameSource?'source-unchanged':'local-unchanged';
            correspondence={kind:'reported-match',method:m.method,strength:candidateCorrespondence?'candidate':'strong-identity-clue'};
            if(a.category==='annotation'&&b.category==='annotation')counts.pairedAnnotations++;
            else counts.categoryTransitions++;
        }else{
            const side=b?'right':'left';
            if(ambiguityId){status=b?'ambiguous-right':'ambiguous-left';counts[b?'ambiguousRight':'ambiguousLeft']++;}
            else {status=b?'added':'removed';counts[b?'added':'removed']++;}
            counts[b?'rightUnpaired':'leftUnpaired']++;
            correspondence={kind:ambiguityId?'unpaired-ambiguity':'unpaired',side,...(ambiguityId?{groupId:ambiguityId}:{})};
            flags={mappingUncertain:b?!after||!after.mappingUnique:!before||!before.mappingUnique,candidateCorrespondence:false};
        }
        byStatus[status]=(byStatus[status]||0)+1;
        const kind=(b?.category==='annotation'?b:a).kind;byKind[kind]=(byKind[kind]||0)+1;
        records.push({recordOrdinal:records.length+1,kind,status,correspondence,flags,left:itemEvidence(a,before),right:itemEvidence(b,after)});
    }
    // Every right annotation exactly once; afterwards every as-yet
    // unrepresented left annotation (including deletion/ambiguity).
    for(const b of R.inventory){
        if(b.category!=='annotation')continue;
        const m=matches.right.get(b.ordinal);
        emit(m?L.inventory[m.leftOrdinal-1]:null,b,m,m?null:matches.rightAmbiguous.get(b.ordinal));
    }
    for(const a of L.inventory){
        if(a.category!=='annotation'||seenL.has(a.ordinal))continue;
        const m=matches.left.get(a.ordinal);
        emit(a,m?R.inventory[m.rightOrdinal-1]:null,m,m?null:matches.leftAmbiguous.get(a.ordinal));
    }
    if(seenL.size!==leftCount||seenR.size!==rightCount)throw Error('Incomplete annotation coverage in diff audit.');
    counts.rows=records.length;
    if(counts.rows!==counts.pairedAnnotations+counts.categoryTransitions+counts.leftUnpaired+counts.rightUnpaired)
        throw Error('Annotation comparison coverage counts do not verify.');
    const inputFingerprints={left:{sourceSha256:left.sourceSha256,htmlSha256:left.htmlSha256},right:{sourceSha256:right.sourceSha256,htmlSha256:right.htmlSha256}};
    const metadata={leftDeclaredSourceMatches:L.metadataMatchesFile,rightDeclaredSourceMatches:R.metadataMatchesFile};
    const baseBinding={comparisonId,leftSourceSha256:left.sourceSha256,leftCompanionSha256:left.htmlSha256,
        rightSourceSha256:right.sourceSha256,rightCompanionSha256:right.htmlSha256,recordCount:records.length};
    const summary={...counts,byStatus,byKind};
    const diagnostics={sourceChanged:!sameSource,companionBytesChanged:left.htmlSha256!==right.htmlSha256,
        editorMarkupChanged:report.editorMarkupChanged,unclassifiedMarkupChange:report.unclassifiedMarkupChange,
        allRichRecordSummary:report.rich.summary};
    const evidenceSha256=hash(JSON.stringify({binding:baseBinding,metadata,diagnostics,summary,groups:matches.groups,records}));
    const binding={...baseBinding,evidenceSha256};
    const allRecords=records.map(r=>({recordId:hash(JSON.stringify(['spectral-diff-annotation-record-v1',evidenceSha256,r])),evidence:r}));
    const reviewTemplate={format:'spectral-diff-annotation-review-v1',binding,decisions:allRecords.map(x=>({
        recordId:x.recordId,recordOrdinal:x.evidence.recordOrdinal,status:'unreviewed',comment:''}))};
    return {format:'spectral-diff-annotation-audit-v1',binding,inputFingerprints,metadata,diagnostics,summary,
        noteContextSummary:{left:summarizeNoteContexts(records.map(x=>x.left)),right:summarizeNoteContexts(records.map(x=>x.right))},
        mediaContextSummary:{left:summarizeMediaContexts(records.map(x=>x.left)),right:summarizeMediaContexts(records.map(x=>x.right))},
        allMediaContextSummary:{left:summarizeAllMediaContexts(records.map(x=>x.left)),right:summarizeAllMediaContexts(records.map(x=>x.right))},
        ambiguityGroups:matches.groups,allRecords,reviewTemplate,notice};
}
function checkDiffAnnotationReview(audit,declared){
    if(audit?.format!=='spectral-diff-annotation-audit-v1')throw Error('Expected freshly recomputed two-way annotation audit.');
    return checkDeclaredChecklist(audit.reviewTemplate,declared,{templateFormat:'spectral-diff-annotation-review-v1',bindingKeys,
        ordinalKey:'recordOrdinal',receiptFormat:'spectral-diff-annotation-review-receipt-v1'});
}
module.exports={buildDiffAnnotationAudit,checkDiffAnnotationReview};
