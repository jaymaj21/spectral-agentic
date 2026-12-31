'use strict';

// The live editor's stale-save path has three distinct logical sources.
// This module is a read-only review planner; it has no VS Code, network,
// script evaluation, source/companion publication or SIP capabilities.
const {createHash}=require('node:crypto');
const {editHunks,projectSource,reconcileSourceEdit,compactProjectionOrigins}=require('./sourceProjection');
const {sourceGroups,choicesFor}=require('./semanticMergeReview');
const {reconcileRichLayer,reconcileNativeLineOrigins}=require('./reconcileRichLayer');
const {mapRange,mapGap}=require('./nativeEditOrigins');
const {spliceInterior,verifySplice,canProveNativeSplice}=require('./nativeSectionSplice');
const {inspectEditorHtml}=require('./semanticRichDiff');

const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const MAX_SOURCE=2*1024*1024, MAX_RICH=8*1024*1024;
const exactText=(s,max)=>typeof s==='string'&&Buffer.byteLength(s,'utf8')<=max&&Buffer.from(s,'utf8').toString('utf8')===s;
const reverse=s=>Array.from(s).reverse().join('');
const sameEdits=(a,b)=>a.length===b.length&&a.every((x,i)=>x.start===b[i].start&&x.end===b[i].end&&x.text===b[i].text);

// A deterministic Myers script is not necessarily a uniquely located edit.
// Compare left-to-right and right-to-left alignments (Unicode scalar safe).
// If they differ, a repeated/ambiguous edit is not suitable for this guarded
// live merge. This is a conservative ambiguity screen, not a uniqueness
// theorem; it does not replace explicit review of the exact source result.
function checkedHunks(base,branch){
    const a=editHunks(base,branch), b=editHunks(reverse(base),reverse(branch));
    if(a===null||b===null)throw Error('Source edit exceeds the live review budget.');
    const mirrored=b.map(h=>({start:base.length-h.end,end:base.length-h.start,text:reverse(h.text)})).reverse();
    if(!sameEdits(a,mirrored))throw Error('Repeated or ambiguous source edit alignment; review the original versions separately.');
    return a;
}
function replay(base,edits){
    let at=0,out='';
    for(const e of [...edits].sort((a,b)=>a.start-b.start||a.end-b.end)){
        if(!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<at||e.end<e.start||e.end>base.length)
            throw Error('Inconsistent source edit ranges.');
        out+=base.slice(at,e.start)+e.text;at=e.end;
    }
    return out+base.slice(at);
}
function inspectLive(source,fragment){
    // This is not a browser document. The existing bounded inert parser
    // verifies the actual editor fragment against the exact logical source.
    const metadata=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/</g,'\\u003c');
    const envelope='<div id="editor" class="editor">\n'+fragment+'\n</div>\n<script id="spectralweb-metadata" type="application/json">'+metadata+'</script>';
    const result=inspectEditorHtml(envelope,{sourceText:source,sourceByteHash:hash(source)});
    if(!result.projectionVerified||!result.analysisAvailable)throw Error('Rich fragment does not have a verified source projection.');
    return result;
}
function inventory(source,fragment){
    const result=inspectLive(source,fragment);
    const atoms=result.inventory.filter(a=>a.category==='annotation'||a.category==='opaque');
    const atomKey=a=>[a.category,a.kind,a.id??null,a.rawHash];
    const keys=atoms.map(a=>JSON.stringify(atomKey(a))).sort();
    // For detached browser preparation of the SAME exact source, anchors
    // must remain exactly where the reviewed candidate placed them. A raw
    // payload multiset alone would accept a relocated identical note.
    const anchorKeys=atoms.map(a=>JSON.stringify([...atomKey(a),
        a.anchor?.projectionStart??null,a.anchor?.projectionEnd??null,
        a.anchor?.sourceStartRange??null,a.anchor?.sourceEndRange??null,
        a.anchor?.parentId??null,a.anchor?.contextKey??null])).sort();
    return {keys,anchorKeys,count:keys.length};
}
function createLiveMergePlan({base,plain,richProjection,richHtml,eol}){
    if(![base,plain,richProjection].every(s=>exactText(s,MAX_SOURCE))||!exactText(richHtml,MAX_RICH))
        throw Error('Live review inputs exceed the bounded UTF-8 review budget.');
    // Preserve hidden formatting: this is a raw logical source reconstructed
    // from the last synchronised source, never raw text scraped from markup.
    const rich=reconcileSourceEdit(base,richProjection,eol).text;
    if(!exactText(rich,MAX_SOURCE)||projectSource(rich)!==richProjection)
        throw Error('Rich source cannot be reconstructed exactly enough for review.');
    const originalInventory=inventory(rich,richHtml);
    const hashes={base:hash(base),plain:hash(plain),rich:hash(rich),richHtml:hash(richHtml)};
    const reviewId=hash(JSON.stringify(['spectral-live-merge-v1',hashes]));
    const plan={base,plain,rich,richHtml,eol,hashes,reviewId,originalInventory,groups:[],independent:[]};
    try{
        const a=checkedHunks(base,plain),b=checkedHunks(base,rich);
        if(replay(base,a)!==plain||replay(base,b)!==rich)throw Error('Source edit replay mismatch.');
        Object.assign(plan,sourceGroups(base,plain,rich));
        if(plan.groups.length>32)throw Error('Too many source conflicts for this live review; review isolated versions separately.');
        return {...plan,status:plan.groups.length?'source-conflicts':'source-candidate'};
    }catch(e){return {...plan,status:'blocked',reason:e.message};}
}
function groupAlternatives(plan,g){
    const base=plan.base.slice(g.start,g.end);
    const local=ops=>ops.map(e=>({...e,start:e.start-g.start,end:e.end-g.start}));
    return {base,left:replay(base,local(g.leftOps)),right:replay(base,local(g.rightOps))};
}
function sourceReview(plan){
    return {format:'spectral-live-source-review-v1',reviewId:plan.reviewId,status:plan.status,
        reason:plan.reason??null,inputs:plan.hashes,
        notice:'Exact captured logical source versions. Left = saved plain source; right = independent rich draft. Source and rich candidate are separate, no originals were written.',
        unit:'utf16-code-unit',conflicts:plan.groups.map(g=>({id:g.id,start:g.start,end:g.end,alternatives:groupAlternatives(plan,g)}))};
}
function resolveLiveMerge(plan,manifest){
    if(plan.status==='blocked')return {status:'blocked',reason:plan.reason};
    const chosen=choicesFor(manifest,plan.reviewId,plan.groups);
    if(plan.groups.some(g=>!chosen.get(g.id)))return {status:'source-conflicts',reviewId:plan.reviewId};
    const edits=[...plan.independent];
    for(const g of plan.groups){
        if(chosen.get(g.id)==='left')edits.push(...g.leftOps);
        if(chosen.get(g.id)==='right')edits.push(...g.rightOps);
    }
    const candidate=replay(plan.base,edits);
    if(!exactText(candidate,MAX_SOURCE))return {status:'blocked',reason:'Combined source exceeds UTF-8 review limits.'};
    // Starting from the live rich draft preserves independent annotations,
    // including existing media and opaque markup, rather than rebuilding
    // from either source branch's plain-text representation.
    let result=candidate===plan.rich
        ? {html:plan.richHtml,unresolved:0,conflicts:[],retained:plan.originalInventory.count}
        : reconcileRichLayer(plan.richHtml,plan.rich,candidate);
    // A live renderer can already have projected harmless hidden whitespace
    // out of its HTML. An isolated preview may use projected anchors ONLY
    // when the inverse projection guard independently reconstructs the exact
    // combined raw candidate. An invisible plain-source edit is not hidden
    // from annotation review by this fallback.
    if(result.html===null&&result.reason==='saved HTML projection does not match companion source'){
        try{
            const before=projectSource(plan.rich),after=projectSource(candidate);
            if(before!==after&&reconcileSourceEdit(plan.rich,after,plan.eol).text===candidate)
                result=reconcileRichLayer(plan.richHtml,before,after);
        }catch(_){ /* exact inverse proof failed: retain the original refusal */ }
    }
    if(result.html===null||result.unresolved!==0||(result.conflicts||[]).some(c=>c.status==='retained-needs-review'))
        return {status:'rich-review-required',reason:result.reason||'An annotation anchor or its semantic context needs review.',reconciliation:result};
    try{
        if(!exactText(result.html,MAX_RICH))throw Error('Combined rich layer exceeds review limits.');
        const after=inventory(candidate,result.html);
        if(after.count!==plan.originalInventory.count||after.keys.some((k,i)=>k!==plan.originalInventory.keys[i]))
            throw Error('Rich annotation or opaque markup inventory changed during reconciliation.');
        return {status:'verified-preview',source:candidate,editorHtml:result.html,sourceSha256:hash(candidate),
            editorSha256:hash(result.html),annotationAndOpaqueCount:after.count,reviewId:plan.reviewId,choices:manifest?.choices??[]};
    }catch(e){return {status:'rich-review-required',reason:e.message,reconciliation:result};}
}
// Live DOM serializers may omit formatting hidden by the legacy source
// projection. Recover only when the exact raw branch can be reconstructed
// independently AND the complete annotation/opaque inventory is preserved.
function appendIdentity(source,fragment){
    if(!exactText(source,MAX_SOURCE)||!exactText(fragment,MAX_RICH))throw Error('Native append proof exceeds the bounded UTF-8 budget.');
    const result=inspectLive(source,fragment);
    if(result.inventoryConfidence!=='bounded-balanced'||result.warnings.some(w=>w.startsWith('duplicate editor ID')))
        throw Error('Native append has an unverified or duplicate structural identity.');
    const atoms=result.inventory.filter(a=>a.category==='annotation'||a.category==='opaque'||
        ['source-line','source-container'].includes(a.kind)||a.id!==null&&a.id!==undefined);
    const projectionLength=projectSource(source).length;
    return atoms.map(a=>{
        const x=a.anchor;
        if(!Number.isSafeInteger(x?.projectionStart)||!Number.isSafeInteger(x?.projectionEnd)||
            !Array.isArray(x.sourceStartRange)||!Array.isArray(x.sourceEndRange))
            throw Error('Native append cannot certify an existing source/annotation anchor.');
        // An explicitly declared source container may extend to enclose
        // appended lines. Its beginning and exact raw tags still bind it;
        // only a container already ending at EOF may extend in this way.
        const tailContainer=a.kind==='source-container'&&x.projectionEnd===projectionLength;
        return JSON.stringify([a.category,a.kind,a.id??null,a.rawHash,x.projectionStart,
            tailContainer?'source-container-eof':x.projectionEnd,x.parentId??null,x.sourceStartRange,
            tailContainer?'source-container-eof':x.sourceEndRange]);
    }).sort();
}
function verifyLiveAppendMarkup(oldSource,oldFragment,newSource,newFragment){
    if(!newSource.startsWith(oldSource)||!projectSource(newSource).startsWith(projectSource(oldSource)+'\n'))
        throw Error('Native append does not retain the same original source prefix.');
    const before=appendIdentity(oldSource,oldFragment),after=appendIdentity(newSource,newFragment);
    if(before.length!==after.length||before.some((k,i)=>k!==after[i]))
        throw Error('Native append moved, added, or removed an existing annotation or line identity.');
    return after.length;
}
function verifyLiveNativeLineMarkup(oldSource,oldFragment,newSource,newFragment,plan){
    if(!plan||plan.evidence.base!==oldSource||plan.evidence.current!==newSource||
        ![oldSource,newSource].every(s=>exactText(s,MAX_SOURCE))||
        ![oldFragment,newFragment].every(s=>exactText(s,MAX_RICH)))throw Error('Unverified native line origin inputs.');
    const parsed=[inspectLive(oldSource,oldFragment),inspectLive(newSource,newFragment)];
    const include=a=>a.category==='annotation'||a.category==='opaque'||['source-line','source-container'].includes(a.kind)||a.id!==null&&a.id!==undefined;
    const inventories=parsed.map(r=>{
        if(r.inventoryConfidence!=='bounded-balanced'||r.warnings.some(w=>w.startsWith('duplicate editor ID')))throw Error('Unverified or duplicate native line identity.');
        return r.inventory.filter(include);
    });
    if(inventories[0].length!==inventories[1].length||inventories[0].length*plan.evidence.runs.length>2000000)
        throw Error('Native line identity inventory changed or exceeded budget.');
    const rawBoundary=(range)=>Array.isArray(range)&&range.length===2&&range[0]===range[1]&&Number.isSafeInteger(range[0])?range[0]:null;
    // The former per-character object map and raw->projected Map were
    // expensive for 1–2 MiB source. Exact checked monotone typed origins
    // give the same unique boundary proof, queried only at atom endpoints.
    const newOrigins=compactProjectionOrigins(newSource,parsed[1].projection);
    const projectionAt=raw=>{
        if(!Number.isSafeInteger(raw)||raw<0||raw>newSource.length)return null;
        let lo=0,hi=newOrigins.length;
        while(lo<hi){const m=(lo+hi)>>>1;if(newOrigins.starts[m]<raw)lo=m+1;else hi=m;}
        const a=lo?newOrigins.ends[lo-1]:0,b=lo<newOrigins.length?newOrigins.starts[lo]:newSource.length;
        return a===raw&&b===raw?lo:null;
    };
    // The observed candidate must retain the entire raw atom and its
    // original parent. Unique projected/raw boundaries are verified
    // independently; hidden formatting gaps and touched zero-width
    // anchors are not assigned a speculative side.
    const token=(a,start,end,ps,pe)=>JSON.stringify([a.category,a.kind,a.id??null,a.rawHash,a.anchor.parentId??null,start,end,ps,pe]);
    const localStatus=a=>[a.noteContext?.localAnchor?.sourceNeighborhood??null,a.mediaContext?.localAnchor?.sourceNeighborhood??null];
    const observed=new Map();
    for(const a of inventories[1]){
        const start=rawBoundary(a.anchor?.sourceStartRange),end=rawBoundary(a.anchor?.sourceEndRange);
        if(start===null||end===null)throw Error('Candidate has an ambiguous native line source anchor.');
        const k=token(a,start,end,a.anchor.projectionStart,a.anchor.projectionEnd);
        const statuses=observed.get(k)||[];statuses.push(localStatus(a));observed.set(k,statuses);
    }
    for(const a of inventories[0]){
        const start=rawBoundary(a.anchor?.sourceStartRange),end=rawBoundary(a.anchor?.sourceEndRange);
        if(start===null||end===null||start>end)throw Error('Existing native line source anchor is ambiguous.');
        let expectedStart,expectedEnd;
        if(a.kind==='source-container'||start===end){
            expectedStart=mapGap(plan.evidence,start);expectedEnd=mapGap(plan.evidence,end);
        }else{
            const moved=mapRange(plan.evidence,start,end);
            expectedStart=moved?.start??null;expectedEnd=moved?.end??null;
        }
        const ps=projectionAt(expectedStart),pe=projectionAt(expectedEnd);
        if(ps===null||pe===null)
            throw Error('Native line annotation identity or context boundary changed; review required.');
        const k=token(a,expectedStart,expectedEnd,ps,pe);
        const statuses=observed.get(k)||[],old=localStatus(a);
        const matching=statuses.findIndex(now=>old.every((value,i)=>value!=='matches-declaration'||now[i]===value));
        if(matching<0)throw Error('Native line identity moved, changed, or lost its verified local context.');
        statuses.splice(matching,1);if(!statuses.length)observed.delete(k);
    }
    if(observed.size)throw Error('Native line candidate contains extra rich identities.');
    return inventories[0].length;
}
function reconcileLiveSourcePreview(fragment,oldSource,newSource,eol,appendProof=false,nativePlan=null){
    // A successful exact native line proof never consumes the ordinary
    // textual candidate. Defer that expensive whole-document fallback until
    // the native path actually needs it. The append route retains its
    // previous ordinary-first policy.
    let original;
    const ordinary=()=>original??=reconcileRichLayer(fragment,oldSource,newSource);
    const clean=r=>r.html!==null&&r.unresolved===0&&!(r.conflicts||[]).some(c=>c.status==='retained-needs-review');
    if(appendProof&&!clean(ordinary())){
        try{
            const candidate=reconcileRichLayer(fragment,oldSource,newSource,0,true);
            if(clean(candidate)){
                verifyLiveAppendMarkup(oldSource,fragment,newSource,candidate.html);
                return {...candidate,verifiedNativeAppend:true};
            }
        }catch(_){ /* never override a conservative refusal without complete proof */ }
    }
    if(nativePlan&&!appendProof){
        const candidate=reconcileNativeLineOrigins(fragment,oldSource,newSource,nativePlan);
        if(candidate){
            if(!clean(candidate))return candidate;
            try{
                verifyLiveNativeLineMarkup(oldSource,fragment,newSource,candidate.html,nativePlan);
                return {...candidate,verifiedNativeLines:true};
            }catch(error){
                // Native evidence must not be ignored in a supported layout
                // merely because a textual guess would yield a clean result.
                return {html:null,retained:0,unresolved:1,conflicts:[],reason:error.message};
            }
        }
        // The exact flat renderer path cannot represent layout padding
        // across multiple structural sections. Prefer an original-HTML
        // surgical proof for bounded pure native whole-line insertions.
        // Each cut resolves independently against the original editor, and
        // the assembled candidate must preserve the transported inventory.
        if(canProveNativeSplice(oldSource,fragment,newSource,nativePlan.evidence,nativePlan.evidence.version)){
            try{
                const inserted=spliceInterior(oldSource,fragment,newSource,nativePlan.evidence,nativePlan.evidence.version);
                return {html:inserted.candidate,retained:inserted.identities,unresolved:0,conflicts:[],verifiedNativeSplice:true};
            }catch(error){
                // If a cut is not uniquely editable, the ordinary candidate
                // may still be usable, but ONLY when the independent native
                // atom transport proof verifies it. Do not let a textual
                // guess bypass a changed identity or declared neighborhood.
                if(error.code==='NATIVE_SPLICE_REVIEW_REQUIRED')
                    return {html:null,retained:0,unresolved:1,conflicts:[],reason:error.message};
                if(clean(ordinary())){
                    try{
                        verifySplice(oldSource,fragment,newSource,original.html,nativePlan.evidence);
                        return {...original,verifiedNativeSplice:true};
                    }catch(proofError){
                        return {html:null,retained:0,unresolved:1,conflicts:[],reason:proofError.message};
                    }
                }
            }
        }
    }
    ordinary();
    if(original.html!==null||original.reason!=='saved HTML projection does not match companion source')return original;
    try{
        const before=projectSource(oldSource),after=projectSource(newSource);
        if(before===after||reconcileSourceEdit(oldSource,after,eol).text!==newSource)return original;
        const candidate=reconcileRichLayer(fragment,before,after);
        if(candidate.html===null||candidate.unresolved!==0||(candidate.conflicts||[]).some(c=>c.status==='retained-needs-review'))return original;
        const a=inventory(oldSource,fragment),b=inventory(newSource,candidate.html);
        if(a.count!==b.count||a.keys.some((key,i)=>key!==b.keys[i]))return original;
        return candidate;
    }catch(_){return original;}
}
function verifyLiveCandidateMarkup(source,expectedFragment,observedFragment){
    if(!exactText(source,MAX_SOURCE)||!exactText(expectedFragment,MAX_RICH)||!exactText(observedFragment,MAX_RICH))
        throw Error('Prepared rich preview exceeds its UTF-8 review budget.');
    const before=inventory(source,expectedFragment),after=inventory(source,observedFragment);
    if(after.count!==before.count||after.keys.some((key,i)=>key!==before.keys[i]))
        throw Error('Browser preparation changed rich annotation or opaque markup inventory.');
    if(after.anchorKeys.some((key,i)=>key!==before.anchorKeys[i]))
        throw Error('Browser preparation moved a reviewed rich annotation or opaque markup anchor.');
    return after.count;
}
// Native source editor edits use the document's single EOL convention.
function nativeEolCompatible(source,eol){
    if(typeof source!=='string'||!['\n','\r\n'].includes(eol)||/\r(?!\n)/.test(source))return false;
    const crlf=source.includes('\r\n'),lf=/(^|[^\r])\n/.test(source);
    return !crlf&&!lf||crlf&&!lf&&eol==='\r\n'||lf&&!crlf&&eol==='\n';
}
module.exports={createLiveMergePlan,resolveLiveMerge,sourceReview,checkedHunks,verifyLiveCandidateMarkup,nativeEolCompatible,reconcileLiveSourcePreview,verifyLiveAppendMarkup,verifyLiveNativeLineMarkup,verifyLiveNativeSpliceMarkup:verifySplice};
