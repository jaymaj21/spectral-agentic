'use strict';

// Diagnostic evidence only: compare each branch's exact authoritative
// source neighbourhood with its own reversible rebase. No inference
// about correctness, creation time, authorship or selected merge side.
const {createHash}=require('node:crypto');
const {summarizeNoteContexts,summarizeMediaContexts,summarizeRasterAudioContexts,captureContextRisk}=require('./noteContextReview');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const MAX_CONTEXT=8192,MAX_ROWS=180;
function lineStarts(source){
    const starts=[0];for(let i=0;i<source.length;i++){
        if(source[i]==='\r'){if(source[i+1]==='\n')i++;starts.push(i+1);}
        else if(source[i]==='\n')starts.push(i+1);
    }
    return starts;
}
function lineAt(starts,n){
    let lo=0,hi=starts.length;while(lo+1<hi){const mid=(lo+hi)>>1;if(starts[mid]<=n)lo=mid;else hi=mid;}return lo;
}
function context(source,starts,anchor){
    const a=anchor.sourceStartRange,b=anchor.sourceEndRange;
    if(!Array.isArray(a)||!Array.isArray(b)||a.length!==2||b.length!==2||
        ![...a,...b].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=source.length)||
        a[0]>a[1]||b[0]>b[1]||a[0]>b[0]||a[1]>b[1])return null;
    // Entire potentially anchored range, plus previous and next raw
    // source line. Including omitted whitespace and EOLs is intentional.
    const first=lineAt(starts,a[0]),last=lineAt(starts,b[1]);
    const i=Math.max(0,first-1),j=Math.min(starts.length-1,last+1);
    const start=starts[i],end=starts[j+1]??source.length;
    // Do not pretend an oversized region was checked; do not silently
    // truncate it and compare hashes of misleading previews.
    if(end-start>MAX_CONTEXT)return null;
    const text=source.slice(start,end),relative=[...a,...b].map(n=>n-start);
    return {sha256:hash(JSON.stringify([text,relative])),firstLine:i+1,lastLine:j+1,
        sourceStartRange:a,sourceEndRange:b,mappingUnique:anchor.sourceMappingUnique===true,
        // Previews are always inert display hints, not the hashed extent.
        preview:text.length<=240?text:text.slice(0,116)+'\n…\n'+text.slice(-116),
        previewTruncated:text.length>240};
}
function compareAnnotationContexts(old,next,{includeAll=false}={}){
    if(!old.projectionVerified||!next.projectionVerified||!old.sourceBytesVerified||!next.sourceBytesVerified||
        old.inventoryConfidence!=='bounded-balanced'||next.inventoryConfidence!=='bounded-balanced'||
        old.inventory.length!==next.inventory.length)throw Error('unverified annotation context inventory');
    const A=lineStarts(old.authority),B=lineStarts(next.authority);
    const sourceChanged=old.sourceHash!==next.sourceHash,records=[],byKind=Object.create(null);
    const summary={annotations:0,contextChanged:0,mappingUncertain:0,shiftOnly:0,unchangedLocal:0,sourceUnchanged:0};
    for(let i=0;i<old.inventory.length;i++){
        const x=old.inventory[i],y=next.inventory[i];
        // A reversible literal rebase preserves *ordered* payloads, so
        // even identical anonymous notes do not require heuristic pairing.
        if(x.ordinal!==y.ordinal||x.id!==y.id||x.kind!==y.kind||x.category!==y.category||
            x.rawHash!==y.rawHash||x.semanticHash!==y.semanticHash||
            (x.rawHashScope==='subtree'&&x.subtreeHash!==y.subtreeHash))throw Error('annotation context payload identity changed');
        // The optional styled subtype is derived mechanically from the
        // same exact raw subtree; it is not a freshness judgment.
        if(JSON.stringify(x.styledExplanation??null)!==JSON.stringify(y.styledExplanation??null))
            throw Error('annotation context styled evidence changed');
        if(x.category!=='annotation')continue;
        summary.annotations++;
        byKind[x.kind]=(byKind[x.kind]||0)+1;
        const before=context(old.authority,A,x.anchor),after=context(next.authority,B,y.anchor);
        const projectedChanged=x.anchor.contextKey!==y.anchor.contextKey;
        const rawChanged=before&&after?before.sha256!==after.sha256:null;
        const shifted=x.anchor.projectionStart!==y.anchor.projectionStart||x.anchor.projectionEnd!==y.anchor.projectionEnd||
            JSON.stringify(x.anchor.sourceStartRange)!==JSON.stringify(y.anchor.sourceStartRange)||
            JSON.stringify(x.anchor.sourceEndRange)!==JSON.stringify(y.anchor.sourceEndRange);
        const uncertain=!before||!after||!before.mappingUnique||!after.mappingUnique;
        let status;
        if(!sourceChanged){status='source-unchanged';summary.sourceUnchanged++;}
        else if(projectedChanged||rawChanged===true){status='context-changed';summary.contextChanged++;}
        else if(uncertain){status='mapping-uncertain';summary.mappingUncertain++;}
        else if(shifted){status='shift-only';summary.shiftOnly++;}
        else{status='local-unchanged';summary.unchangedLocal++;}
        records.push({ordinal:x.ordinal,id:x.id,kind:x.kind,payloadSha256:x.rawHash,payloadScope:x.rawHashScope,payloadUnchanged:true,
            ...(x.styledExplanation?{styledExplanation:x.styledExplanation}:{}),...(x.noteContext||y.noteContext?{noteContextBefore:x.noteContext??null,noteContextAfter:y.noteContext??null}:{}),...(x.mediaContext||y.mediaContext?{mediaContextBefore:x.mediaContext??null,mediaContextAfter:y.mediaContext??null}:{}),...(x.kind==='note'&&x.notePreview!==undefined?{notePreview:x.notePreview}:{}),status,flags:{projectedChanged,rawChanged,shifted,mappingUncertain:uncertain},
            before,after});
    }
    const priority={'context-changed':0,'mapping-uncertain':1,'shift-only':2,'local-unchanged':3,'source-unchanged':4};
    // Hash all diagnostics, even when the UI only lists a bounded subset.
    const evidenceSha256=hash(JSON.stringify({originalSourceSha256:old.sourceHash,candidateSourceSha256:next.sourceHash,originalEditorSha256:old.editorHash,candidateEditorSha256:next.editorHash,records}));
    const rank=r=>captureContextRisk({kind:r.kind,noteContext:r.noteContextAfter,mediaContext:r.mediaContextAfter})?Math.min(priority[r.status],1):priority[r.status];
    const ordered=[...records].sort((a,b)=>rank(a)-rank(b)||Number(a.kind==='formatting')-Number(b.kind==='formatting')||a.ordinal-b.ordinal);
    return {originalSourceSha256:old.sourceHash,candidateSourceSha256:next.sourceHash,originalEditorSha256:old.editorHash,
        candidateEditorSha256:next.editorHash,evidenceSha256,summary,byKind,noteContextSummary:{before:summarizeNoteContexts(old.inventory),after:summarizeNoteContexts(next.inventory)},mediaContextSummary:{before:summarizeMediaContexts(old.inventory),after:summarizeMediaContexts(next.inventory)},rasterAudioContextSummary:{before:summarizeRasterAudioContexts(old.inventory),after:summarizeRasterAudioContexts(next.inventory)},records:ordered.slice(0,MAX_ROWS),omitted:Math.max(0,records.length-MAX_ROWS),...(includeAll?{allRecords:records}:{})};
}
module.exports={compareAnnotationContexts,lineStarts,lineAt,context};
