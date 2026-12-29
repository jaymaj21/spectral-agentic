'use strict';

// Current saved-file inspection, not a two-way comparison or human review
// declaration. No matching, merge choices, author claims or write authority.
const {createHash}=require('node:crypto');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {summarizeNoteContexts,buildNoteContextQueue,summarizeMediaContexts,buildMediaContextQueue,summarizeAllMediaContexts,buildAllMediaContextQueue}=require('./noteContextReview');
const {MAX_RECORDS,MAX_REPORT_BYTES}=require('./annotationReviewAudit');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const sha=x=>typeof x==='string'&&x.length===64&&/^[0-9a-f]{64}$/.test(x);
const FORMAT='spectral-single-note-context-audit-v1';
const EXPLANATION_FORMAT_V1='spectral-single-captured-explanations-audit-v1',EXPLANATION_FORMAT='spectral-single-captured-explanations-audit-v2';
const mediaKinds=['svg','img','audio'];
const explanationNoticeV1='Read-only current captured explanation inspection. Complete classified native note and SVG/styled annotation records only; other annotation types are excluded. Missing capture is unknown. Observations describe exact saved source/companion bytes, not a human review declaration, proof of correctness or authorship, or permission to write.';
const explanationNotice='Read-only current captured explanation inspection. Complete classified native note, SVG/styled, image and audio annotation records only; other annotation types are excluded. Missing capture is unknown. Observations describe exact saved source/companion bytes, not a human review declaration, proof of correctness or authorship, or permission to write.';
const notice='Read-only current note inspection. Complete classified note records only; not a review declaration, proof of correctness or authorship, permission to write, or certification of all rich annotations. Missing capture is unknown. Evidence describes these exact saved source/companion bytes.';
function buildAudit(input,allExplanations,legacy=false){
    const wider=allExplanations&&!legacy,format=allExplanations?(legacy?EXPLANATION_FORMAT_V1:EXPLANATION_FORMAT):FORMAT,subject=allExplanations?'captured explanation':'note';
    if(!input||typeof input.source!=='string'||typeof input.html!=='string'||
        !sha(input.sourceSha256)||!sha(input.htmlSha256)||Buffer.byteLength(input.source,'utf8')>2*1024*1024||Buffer.byteLength(input.html,'utf8')>8*1024*1024||
        Buffer.from(input.source,'utf8').toString('utf8')!==input.source||Buffer.from(input.html,'utf8').toString('utf8')!==input.html||
        hash(input.source)!==input.sourceSha256||hash(input.html)!==input.htmlSha256)
        throw Error('Exact bounded UTF-8 source and companion fingerprints required.');
    const inv=inspectEditorHtml(input.html,{sourceText:input.source,sourceByteHash:input.sourceSha256});
    if(!inv.projectionVerified||!inv.sourceBytesVerified||inv.inventoryConfidence!=='bounded-balanced'||inv.metadataMatchesFile===false||
        inv.warnings.some(w=>w.startsWith('duplicate editor ID')))
        throw Error('Complete '+subject+' inspection needs verified source projection, balanced inventory and non-stale metadata/unique IDs.');
    const notes=inv.inventory.filter(x=>(x.kind==='note'||allExplanations&&(wider?mediaKinds.includes(x.kind):x.kind==='svg'))&&x.category==='annotation');
    if(notes.length>MAX_RECORDS)throw Error('Complete '+subject+' inspection exceeds record limit; no partial report.');
    const records=notes.map(n=>({ordinal:n.ordinal,id:n.id??null,kind:n.kind,category:'annotation',rawHash:n.rawHash,
        semanticSha256:n.semanticHash,subtreeSha256:n.subtreeHash,payloadScope:n.rawHashScope,
        ...(n.kind!=='note'?{...(n.kind==='svg'?{styledExplanation:n.styledExplanation??null}:{}),mediaContext:n.mediaContext??null}:{notePreview:n.notePreview??null,noteContext:n.noteContext??null}),
        anchor:{line:n.anchor.line,column:n.anchor.column,projectionStart:n.anchor.projectionStart,projectionEnd:n.anchor.projectionEnd,
            parentId:n.anchor.parentId,sourceStartRange:n.anchor.sourceStartRange,sourceEndRange:n.anchor.sourceEndRange,
            sourceMappingUnique:n.anchor.sourceMappingUnique===true,sourceStartLocation:n.anchor.sourceStartLocation,
            sourceByteStartRange:n.anchor.sourceByteStartRange,sourceByteEndRange:n.anchor.sourceByteEndRange}}));
    const summary=allExplanations?{noteContextSummary:summarizeNoteContexts(records),mediaContextSummary:(wider?summarizeAllMediaContexts:summarizeMediaContexts)(records)}:summarizeNoteContexts(records),metadata={declaredSourceMatches:inv.metadataMatchesFile};
    const diagnostics={projectionVerified:true,inventoryConfidence:inv.inventoryConfidence,inventoryRecords:inv.inventory.length,
        annotationRecords:inv.inventory.filter(x=>x.category==='annotation').length,editorSha256:inv.editorHash,
        ...(allExplanations?{excludedAnnotationRecords:inv.inventory.filter(x=>x.category==='annotation'&&x.kind!=='note'&&!(wider?mediaKinds.includes(x.kind):x.kind==='svg')).length}:{})};
    const inputFingerprints={sourceSha256:input.sourceSha256,companionSha256:input.htmlSha256};
    const baseBinding={inspectionId:hash(JSON.stringify([format,inputFingerprints])),...inputFingerprints,recordCount:records.length};
    const evidenceSha256=hash(JSON.stringify({binding:baseBinding,metadata,diagnostics,summary,records}));
    const result={format,binding:{...baseBinding,evidenceSha256},inputFingerprints,metadata,diagnostics,summary,
        allRecords:records.map(evidence=>({recordId:hash(JSON.stringify([format,evidenceSha256,evidence.ordinal,evidence])),evidence})),notice:allExplanations?(legacy?explanationNoticeV1:explanationNotice):notice};
    if(Buffer.byteLength(JSON.stringify(result),'utf8')>MAX_REPORT_BYTES)throw Error('Complete '+subject+' inspection exceeds byte limit; no partial report.');
    return result;
}
function buildSingleNoteContextAudit(input){return buildAudit(input,false);}
function buildSingleExplanationContextAudit(input){return buildAudit(input,true);}
function buildSingleExplanationContextAuditV1(input){return buildAudit(input,true,true);}
function auditView(audit,allExplanations){
    const legacy=allExplanations&&audit?.format===EXPLANATION_FORMAT_V1,wider=allExplanations&&!legacy;
    const format=allExplanations?(legacy?EXPLANATION_FORMAT_V1:EXPLANATION_FORMAT):FORMAT;
    if(audit?.format!==format||!Array.isArray(audit.allRecords)||audit.allRecords.length!==audit.binding?.recordCount)
        throw Error('Expected complete current '+(allExplanations?'explanation':'note')+' inspection.');
    const records=audit.allRecords.map(x=>x.evidence),queue=buildNoteContextQueue(records);
    const mediaQueue=allExplanations?(wider?buildAllMediaContextQueue:buildMediaContextQueue)(records):null;
    const summary=allExplanations?{noteContextSummary:queue.summary,mediaContextSummary:mediaQueue.summary}:queue.summary;
    const {evidenceSha256,...binding}=audit.binding;
    if(!sha(evidenceSha256)||!sha(binding.sourceSha256)||!sha(binding.companionSha256)||
        audit.inputFingerprints?.sourceSha256!==binding.sourceSha256||audit.inputFingerprints?.companionSha256!==binding.companionSha256||
        binding.inspectionId!==hash(JSON.stringify([format,audit.inputFingerprints]))||
        evidenceSha256!==hash(JSON.stringify({binding,metadata:audit.metadata,diagnostics:audit.diagnostics,summary:audit.summary,records}))||
        JSON.stringify(summary)!==JSON.stringify(audit.summary)||allExplanations&&(
            queue.summary.notes+(wider?mediaQueue.summary.mediaAnnotations:mediaQueue.summary.svgAnnotations)!==records.length||
            audit.diagnostics?.annotationRecords!==records.length+audit.diagnostics?.excludedAnnotationRecords))throw Error('Inconsistent '+(allExplanations?'explanation':'note')+' inspection evidence/summary.');
    let last=0;
    for(const {recordId,evidence} of audit.allRecords){
        if((evidence?.kind!=='note'&&(!allExplanations||!(wider?mediaKinds.includes(evidence?.kind):evidence?.kind==='svg')))||!Number.isSafeInteger(evidence.ordinal)||evidence.ordinal<=last||
            recordId!==hash(JSON.stringify([format,evidenceSha256,evidence.ordinal,evidence])))throw Error('Inconsistent '+(allExplanations?'explanation':'note')+' record identity.');
        last=evidence.ordinal;
    }
    // No full inventory, source, raw HTML or active resources are included
    // in the bounded page. The JSON CLI report contains every exact row.
    return {format:allExplanations?(legacy?'spectral-single-captured-explanations-view-v1':'spectral-single-captured-explanations-view-v2'):'spectral-single-note-context-view-v1',binding:audit.binding,metadata:audit.metadata,diagnostics:audit.diagnostics,
        queue,...(allExplanations?{mediaQueue}:{}),notice:allExplanations?(legacy?explanationNoticeV1:explanationNotice):notice};
}
function noteContextAuditView(audit){return auditView(audit,false);}
function explanationContextAuditView(audit){return auditView(audit,true);}
module.exports={FORMAT,EXPLANATION_FORMAT,buildSingleNoteContextAudit,noteContextAuditView,buildSingleExplanationContextAudit,buildSingleExplanationContextAuditV1,explanationContextAuditView};
