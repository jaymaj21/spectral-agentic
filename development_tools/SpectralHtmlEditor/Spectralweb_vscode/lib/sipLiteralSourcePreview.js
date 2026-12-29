'use strict';

// Offline proposal only. No writes, DOM mutation, session grant, source
// replacement or remote evaluation. First narrow slice of source.insert:
// exact raw authority, literal source only, existing rich bytes untouched.
const {createHash}=require('node:crypto');
const {createSourceAnchorPlanner,exactCoordinates}=require('./sipSourceAnchors');
const {createEditorBoundaryIndex}=require('./semanticRichDiff');
const {inspectFragment}=require('./literalSourceRebase');
const {projectSource}=require('./sourceProjection');
const MAX_SOURCE_UNITS=500000,MAX_BATCH_BYTES=1048576,MAX_SNAPSHOT_BYTES=16*1024*1024,MAX_ITEM_SCALARS=262144;
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const byteLength=s=>Buffer.byteLength(s,'utf8');
const normalizeEol=s=>s.replace(/\r\n?/g,'\n');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const exactKeys=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function literalMarkup(text){
    // Native HTML text node serialization, not executable rich HTML.
    // Quote/apostrophe are literal in text, not attribute contexts.
    return normalizeEol(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\u00a0/g,'&nbsp;');
}
function validTarget(t){
    if(!t||!['before-rich','after-rich'].includes(t.affinity))return false;
    if(t.kind==='index')return exactKeys(t,['kind','index','space','affinity'])&&t.space==='source';
    if(t.kind==='source')return exactKeys(t,['kind','line','column','affinity']);
    if(t.kind==='source-byte')return exactKeys(t,['kind','offset','affinity']);
    return false;
}
function prepareText(p,documentEol){
    if(!exactKeys(p,['kind','text','eol'])||p.kind!=='source'||!['verbatim','document'].includes(p.eol)||typeof p.text!=='string'||!p.text.length)
        fail('UNSUPPORTED_CONTENT','Only plain literal source inserts, without decorations or enrichments, are previewed.');
    if(p.text.length>MAX_ITEM_SCALARS*2||Array.from(p.text).length>MAX_ITEM_SCALARS)fail('LIMIT','Literal source item exceeds scalar budget.');
    if(Buffer.from(p.text,'utf8').toString('utf8')!==p.text||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(p.text))
        fail('UNSAFE_CONTENT','Literal source contains invalid Unicode or unsupported control characters.');
    if(p.eol==='document'){
        if(!['\n','\r\n','\r'].includes(documentEol))fail('BAD_TARGET','Document EOL must be supplied explicitly by the local editor.');
        return normalizeEol(p.text).replace(/\n/g,documentEol);
    }
    return p.text;
}
// Local UI preflight independent of any legacy renderer. Refuse malformed,
// oversized or native-EOL-incompatible JSON before offering a broader mode.
function validateLocalLiteralSourceItems(source,items,documentEol){
    if(!Array.isArray(items)||items.length<1||items.length>16||!['\n','\r\n'].includes(documentEol))
        fail('BAD_TARGET','Live insertion requires 1–16 source-only items and a verified native EOL.');
    const coords=exactCoordinates(source);let bytes=0;
    for(const x of items){
        if(!exactKeys(x,['target','payload'])||!validTarget(x.target))fail('BAD_TARGET','Expected an exact source-space insertion target only.');
        coords.resolve(x.target);const text=prepareText(x.payload,documentEol);
        if(documentEol==='\n'?text.includes('\r'):/[\r\n]/.test(text.replace(/\r\n/g,'')))
            fail('SOURCE_CONFLICT','Inserted literal text is incompatible with the native document EOL.');
        bytes+=byteLength(text);if(bytes>4096)fail('LIMIT','Live insertion review exceeds 4096 added UTF-8 bytes. Use isolated review.');
    }
    return Object.freeze({items:items.length,addedBytes:bytes});
}
function checkedInspection(fragment,source){
    try{return inspectFragment(fragment,source);}
    catch(_){fail('UNMAPPABLE_TARGET','Editor structure or source inventory cannot be certified.');}
}
function sameInventory(a,b){
    return a.length===b.length&&a.every((x,i)=>{
        const y=b[i];
        return x.kind===y.kind&&x.category===y.category&&x.id===y.id&&x.rawHashScope===y.rawHashScope&&
            x.rawHash===y.rawHash&&x.semanticHash===y.semanticHash&&(x.rawHashScope!=='subtree'||x.subtreeHash===y.subtreeHash);
    });
}
function splice(input,plans,offsetKey,textKey){
    let cursor=0,length=0;const pieces=[],inverse=[];
    for(const p of plans){
        const at=p[offsetKey],text=p[textKey];
        if(!Number.isSafeInteger(at)||at<cursor||at>input.length||typeof text!=='string')fail('UNMAPPABLE_TARGET','Invalid insertion boundary order.');
        const retained=input.slice(cursor,at);pieces.push(retained,text);length+=retained.length;
        inverse.push({start:length,end:length+text.length,text});length+=text.length;cursor=at;
    }
    pieces.push(input.slice(cursor));return {value:pieces.join(''),inverse};
}
function reverse(value,inverse){
    if(!Array.isArray(inverse)||inverse.length<1||inverse.length>128)fail('SOURCE_CONFLICT','Invalid inverse proposal.');
    // Reconstruct without relying on any text search or ambiguous match.
    let cursor=0;const parts=[];
    for(const op of inverse){
        if(!op||!Number.isSafeInteger(op.start)||!Number.isSafeInteger(op.end)||op.start<cursor||op.end>value.length||
            typeof op.text!=='string'||!op.text.length||op.end!==op.start+op.text.length||value.slice(op.start,op.end)!==op.text)
            fail('SOURCE_CONFLICT','Inserted literal no longer matches the inverse proof.');
        parts.push(value.slice(cursor,op.start));cursor=op.end;
    }
    parts.push(value.slice(cursor));return parts.join('');
}
const wellFormed=s=>typeof s==='string'&&Buffer.from(s,'utf8').toString('utf8')===s;
function preview(source,fragment,items,{documentEol}={},allowLegacy=false){
    if(typeof source!=='string'||typeof fragment!=='string'||source.length>MAX_SOURCE_UNITS||
        byteLength(source)+byteLength(fragment)>MAX_SNAPSHOT_BYTES)fail('LIMIT','Source proposal snapshot exceeds local budget.');
    if(!wellFormed(source)||!wellFormed(fragment))fail('UNMAPPABLE_TARGET','Source or editor contains invalid Unicode.');
    const existingBytes=byteLength(source)+byteLength(fragment);
    if(!Array.isArray(items)||items.length<1||items.length>128)fail('BAD_TARGET','Expected a bounded source-only insertion batch.');
    const planner=createSourceAnchorPlanner(source,fragment);
    const exactRaw=planner.raw===normalizeEol(source);
    if(!exactRaw&&!allowLegacy)fail('UNMAPPABLE_TARGET','Literal source insertion requires the exact raw editor projection (EOL-only normalization).');
    const before=checkedInspection(fragment,source);
    let addedBytes=0,addedUnits=0,markupBytes=0;
    const plans=items.map((x,ordinal)=>{
        if(!exactKeys(x,['target','payload'])||!validTarget(x.target))fail('BAD_TARGET','Expected an exact source-space insertion target only.');
        const text=prepareText(x.payload,documentEol),markup=literalMarkup(text);
        addedBytes+=byteLength(text);addedUnits+=text.length;markupBytes+=byteLength(markup);
        if(addedBytes>MAX_BATCH_BYTES||source.length+addedUnits>MAX_SOURCE_UNITS||
            existingBytes+addedBytes+markupBytes>MAX_SNAPSHOT_BYTES)
            fail('LIMIT','Source proposal batch exceeds local budget.');
        const anchor=planner.resolve(x.target);
        if(anchor.mappingMode!==(exactRaw?'exact-raw-eol':'unique-normalized-origin'))fail('UNMAPPABLE_TARGET','Source anchor is not uniquely verified.');
        return {ordinal,sourceOffset:anchor.utf16Offset,rawEditorOffset:anchor.editorProjectionOffset,htmlOffset:anchor.rawHtmlOffset,anchor,text,rawText:normalizeEol(text),markup};
    }).sort((a,b)=>a.sourceOffset-b.sourceOffset||a.htmlOffset-b.htmlOffset||a.ordinal-b.ordinal);
    for(let i=1;i<plans.length;i++)if(plans[i].htmlOffset<plans[i-1].htmlOffset||plans[i].rawEditorOffset<plans[i-1].rawEditorOffset||
        plans[i].sourceOffset!==plans[i-1].sourceOffset&&(plans[i].htmlOffset===plans[i-1].htmlOffset||plans[i].rawEditorOffset===plans[i-1].rawEditorOffset))
        fail('UNMAPPABLE_TARGET','Source, raw editor and rich insertion order do not agree.');
    const sourceSplice=splice(source,plans,'sourceOffset','text'),htmlSplice=splice(fragment,plans,'htmlOffset','markup'),
        rawSplice=splice(planner.raw,plans,'rawEditorOffset','rawText');
    const sourceText=sourceSplice.value,editorHtml=htmlSplice.value;
    let candidate;
    try{candidate=createEditorBoundaryIndex(editorHtml);}catch(_){fail('SOURCE_CONFLICT','Proposed editor projection is not certified.');}
    // Legacy paths are not raw authority. First prove the exact raw
    // editor stream independently, then normalized agreement against the
    // independently spliced exact authority. No hidden source is rewritten.
    if(candidate.raw!==rawSplice.value||projectSource(candidate.raw)!==projectSource(sourceText)||
        exactRaw&&candidate.raw!==normalizeEol(sourceText))
        fail('SOURCE_CONFLICT','Proposed literal text does not preserve the independently planned raw and authoritative projections.');
    const after=checkedInspection(editorHtml,sourceText);
    if(!sameInventory(before.inventory,after.inventory))fail('SOURCE_CONFLICT','Proposed literal text changes an existing rich payload or inventory.');
    if(byteLength(sourceText)-byteLength(source)!==addedBytes||
        reverse(sourceText,sourceSplice.inverse)!==source||reverse(editorHtml,htmlSplice.inverse)!==fragment||
        reverse(candidate.raw,rawSplice.inverse)!==planner.raw)
        fail('SOURCE_CONFLICT','Exact insertion/inverse proof failed.');
    return {sourceText,editorHtml,sourceBeforeSha256:sha(source),sourceAfterSha256:sha(sourceText),
        editorBeforeSha256:sha(fragment),editorAfterSha256:sha(editorHtml),sourceBytesAdded:addedBytes,richInventoryPreserved:true,
        mappingMode:exactRaw?'exact-raw-eol':'unique-normalized-origin',rawProjectionExact:candidate.raw===normalizeEol(sourceText),
        rawEditorSpliceExact:true,normalizedProjectionVerified:true,editorRawAfter:candidate.raw,
        editorRawBeforeSha256:sha(planner.raw),editorRawAfterSha256:sha(candidate.raw),
        plans,sourceInverse:sourceSplice.inverse,editorInverse:htmlSplice.inverse,rawEditorInverse:rawSplice.inverse};
}
// The default remains exact-only. The separate local function is
// explicitly named for a legacy normalized representation; not a wire flag.
const previewLiteralSourceBatch=(source,fragment,items,opts)=>preview(source,fragment,items,opts,false);
const previewLegacyLiteralSourceBatch=(source,fragment,items,opts)=>preview(source,fragment,items,opts,true);
function undoLiteralSourcePreview(source,fragment,proposal){
    if(!wellFormed(source)||!wellFormed(fragment)||!proposal||sha(source)!==proposal.sourceAfterSha256||sha(fragment)!==proposal.editorAfterSha256)
        fail('SOURCE_CONFLICT','Current source or rich snapshot no longer matches the proposal.');
    const sourceText=reverse(source,proposal.sourceInverse),editorHtml=reverse(fragment,proposal.editorInverse);
    if(proposal.rawEditorInverse!==undefined){
        let afterRaw,beforeRaw;
        try{afterRaw=createEditorBoundaryIndex(fragment).raw;beforeRaw=createEditorBoundaryIndex(editorHtml).raw;}
        catch(_){fail('SOURCE_CONFLICT','Inverse raw editor stream cannot be certified.');}
        if(sha(afterRaw)!==proposal.editorRawAfterSha256||sha(beforeRaw)!==proposal.editorRawBeforeSha256||
            reverse(afterRaw,proposal.rawEditorInverse)!==beforeRaw)
            fail('SOURCE_CONFLICT','Inverse raw editor stream differs from proof.');
    }
    if(sha(sourceText)!==proposal.sourceBeforeSha256||sha(editorHtml)!==proposal.editorBeforeSha256)
        fail('SOURCE_CONFLICT','Reconstructed inverse does not match its original snapshot.');
    return {sourceText,editorHtml};
}
module.exports={previewLiteralSourceBatch,previewLegacyLiteralSourceBatch,undoLiteralSourcePreview,literalMarkup,validateLocalLiteralSourceItems};
