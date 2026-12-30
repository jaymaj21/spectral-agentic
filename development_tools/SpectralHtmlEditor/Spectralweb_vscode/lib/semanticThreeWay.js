'use strict';

// A read-only plan, not a serializer or a commit operation. Keep every
// decision traceable to the immutable ancestor and exact input fragments.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,compareInventories,itemView}=require('./semanticRichDiff');
const {mergeSourceHunks}=require('./mergeSourceHunks');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const preview=s=>s.slice(0,240);
const sameEdit=(a,b)=>a.start===b.start&&a.end===b.end&&a.text===b.text;
// Deliberately conservative at insertion/replacement boundaries; two
// adjacent non-empty replacements can commute, but an insertion exactly
// at a replacement boundary may be intended to attach to either side.
function overlaps(a,b){
    if(a.start===a.end)return a.start>=b.start&&a.start<=b.end;
    if(b.start===b.end)return b.start>=a.start&&b.start<=a.end;
    return a.start<b.end&&b.start<a.end;
}
function replay(base,edits){
    let end=0,out='';
    for(const e of edits){
        if(e.start<end||e.end<e.start||e.end>base.length)throw Error('inconsistent edit ranges');
        out+=base.slice(end,e.start)+e.text;end=e.end;
    }
    return out+base.slice(end);
}
function sourcePlan(B,L,R){
    const exact=[B,L,R].every(x=>x.sourceBytesVerified&&typeof x.authority==='string'&&hash(x.authority)===x.sourceHash);
    const mode=exact?'supplied-source-file-bytes':[B,L,R].some(x=>x.sourceOrigin==='projection')?'projection-only':'unverified-source-text';
    const base=B.authority,left=L.authority,right=R.authority;
    const report={mode,status:'unavailable',unit:'utf16-code-unit',edits:[],conflicts:[],candidate:null};
    if(typeof base!=='string'||typeof left!=='string'||typeof right!=='string')return report;
    // All inputs and output must round-trip UTF-8; external API callers can
    // supply JS strings that are not well-formed Unicode.
    if([base,left,right].some(s=>Buffer.from(s,'utf8').toString('utf8')!==s)){report.reason='input is not losslessly UTF-8 representable';return report;}
    const hunks=mergeSourceHunks(base,left,right);
    if(hunks===null){report.reason='bounded edit-script budget exceeded';return report;}
    const [A,C]=hunks;
    if(replay(base,A)!==left||replay(base,C)!==right){report.reason='input replay verification failed';return report;}
    const describe=e=>({start:e.start,end:e.end,deletedHash:hash(base.slice(e.start,e.end)),insertedHash:hash(e.text),deleted:preview(base.slice(e.start,e.end)),inserted:preview(e.text),insertedLength:e.text.length});
    const blockedA=new Set(),blockedC=new Set(),sameC=new Set(),accepted=[];
    for(const a of A)for(const c of C){
        if(sameEdit(a,c)){sameC.add(c);continue;}
        if(overlaps(a,c)){blockedA.add(a);blockedC.add(c);report.conflicts.push({type:'overlapping-source-edits',left:describe(a),right:describe(c)});}
    }
    for(const a of A)if(!blockedA.has(a)){
        const c=C.find(c=>sameEdit(a,c));
        if(c&&blockedC.has(c))continue;
        accepted.push({...a,side:c?'both':'left'});
    }
    for(const c of C)if(!blockedC.has(c)&&!sameC.has(c))accepted.push({...c,side:'right'});
    accepted.sort((a,b)=>a.start-b.start||a.end-b.end);
    report.edits=accepted.map(e=>({...describe(e),side:e.side}));
    if(report.conflicts.length){report.status='conflict';return report;}
    if(!exact){report.status='review';report.reason='three actual source files required before constructing a byte-fidelity candidate';return report;}
    const candidate=replay(base,accepted);
    if(Buffer.from(candidate,'utf8').toString('utf8')!==candidate){report.reason='merged text would contain invalid Unicode';return report;}
    report.status='candidate';report.candidate={text:candidate,sha256:hash(candidate),bytes:Buffer.byteLength(candidate,'utf8')};
    return report;
}
function pairing(B,S){
    if(B.editorHash===S.editorHash){
        // For byte-identical editor fragments only, ordinal identity is
        // exact even where anonymous duplicated notes would be ambiguous.
        return {matches:B.inventory.map(a=>({leftOrdinal:a.ordinal,rightOrdinal:a.ordinal,method:'identical-fragment',type:'unchanged'})),changes:[],ambiguous:[]};
    }
    return compareInventories(B.inventory,S.inventory,{includeMatches:true});
}
function sideStates(B,S,d){
    const byBase=new Map(),added=[],ambiguity=d.ambiguous;
    for(const p of d.matches){
        const item=S.inventory[p.rightOrdinal-1];
        byBase.set(p.leftOrdinal,{item,match:p,kind:'present'});
    }
    for(const x of d.changes){
        if(x.type==='removed')byBase.set(x.before.ordinal,{kind:'removed'});
        if(x.type==='added')added.push(S.inventory[x.after.ordinal-1]);
    }
    for(const a of ambiguity)for(const x of a.before)byBase.set(x.ordinal,{kind:'ambiguous'});
    return {byBase,added,ambiguity};
}
const payloadChanged=s=>s.kind==='removed'||(s.kind==='present'&&(s.match.contentChanged||s.match.serializationChanged||s.match.orderChanged));
const needsAnchorReview=s=>s.kind==='present'&&(s.match.anchorChanged||s.match.contextChanged||s.match.orderChanged);
const stateView=s=>s.kind==='present'?{kind:s.kind,method:s.match.method,change:s.match.type,item:itemView(s.item)}:{kind:s.kind};
function richPlan(B,L,R){
    if(![B,L,R].every(x=>x.analysisAvailable))return {status:'unavailable',reason:'one or more editor fragments could not be parsed',decisions:[],ambiguities:[],diagnostics:[]};
    const l=sideStates(B,L,pairing(B,L)),r=sideStates(B,R,pairing(B,R));
    const decisions=[],diagnostics=[];
    const allVerified=[B,L,R].every(x=>x.projectionVerified&&x.inventoryConfidence==='bounded-balanced'&&x.metadataMatchesFile!==false);
    const sourceDifferent=B.sourceHash!==L.sourceHash||B.sourceHash!==R.sourceHash;
    const emit=(type,status,base,left,right,reason)=>decisions.push({type,status,reason,...(base?{base:itemView(base)}:{}),left:stateView(left),right:stateView(right)});
    const absent={kind:'absent'};
    let unchanged=0;
    for(const b of B.inventory){
        const a=l.byBase.get(b.ordinal)||absent,c=r.byBase.get(b.ordinal)||absent;
        if(['absent','ambiguous'].includes(a.kind)||['absent','ambiguous'].includes(c.kind)){emit('ambiguous-base-identity','conflict',b,a,c,'no unique identity correspondence');continue;}
        const pa=payloadChanged(a),pc=payloadChanged(c),anchor=needsAnchorReview(a)||needsAnchorReview(c);
        if(!pa&&!pc&&!anchor){unchanged++;continue;}
        // Opaque and non-atomic wrapper changes need a review of nesting and
        // raw fragments, not a blind replacement of a subtree containing code.
        const uncertainIdentity=[a,c].some(s=>s.kind==='present'&&['unique-anchor','unique-context','unique-content','unique-subtree'].includes(s.match.method));
        const structural=b.category!=='annotation'||b.rawHashScope!=='subtree';
        if(a.kind==='removed'&&c.kind==='removed'){emit('same-removal',structural||!allVerified?'review':'compatible',b,a,c,'both sides removed the same ancestor record');continue;}
        if(a.kind==='removed'||c.kind==='removed'){
            const other=a.kind==='removed'?c:a;
            emit(payloadChanged(other)||needsAnchorReview(other)?'deletion-versus-change':'one-sided-removal',
                payloadChanged(other)||needsAnchorReview(other)?'conflict':structural||sourceDifferent||uncertainIdentity||!allVerified?'review':'compatible',b,a,c,'removal compared with the other side’s retained record');continue;
        }
        if(pa&&pc){
            const equal=a.item.rawHash===c.item.rawHash&&a.item.semanticHash===c.item.semanticHash&&
                a.item.anchor.key===c.item.anchor.key&&a.item.anchor.projectionStart===c.item.anchor.projectionStart&&
                a.item.anchor.projectionEnd===c.item.anchor.projectionEnd&&
                (!a.match.orderChanged&&!c.match.orderChanged||L.editorHash===R.editorHash);
            emit(equal?'same-rich-change':'competing-rich-changes',equal?(anchor||structural||sourceDifferent||uncertainIdentity||!allVerified?'review':'compatible'):'conflict',b,a,c,
                equal?'same own payload and anchor; placement still must be verified':'both branches changed the same base record differently');continue;
        }
        if(pa||pc){
            emit('one-sided-rich-change',anchor||structural||sourceDifferent||uncertainIdentity||!allVerified?'review':'compatible',b,a,c,'one side changed the rich record; inspect any source/anchor shift');continue;
        }
        emit('anchor-or-context-change','review',b,a,c,'source context or placement changed; not proof of correct reattachment');
    }
    // Additions have no ancestor identity. Pair only unique matching exact
    // subtree, kind, id and placement; competing additions at a shared point
    // or ID (even if distinct content) need an explicit order/identity choice.
    const addState=item=>({kind:'present',item,match:{method:'new-record',type:'added'}});
    const key=x=>JSON.stringify([x.kind,x.id,x.subtreeHash,x.anchor.key,x.anchor.projectionStart,x.anchor.projectionEnd]);
    const index=(items,fn)=>{const m=new Map();for(const x of items){const k=fn(x);if(k===null)continue;if(!m.has(k))m.set(k,[]);m.get(k).push(x);}return m;};
    const li=index(l.added,key),ri=index(r.added,key);
    const usedL=new Set(),usedR=new Set();
    for(const [k,A] of li){
        const C=ri.get(k);
        if(A.length===1&&C?.length===1){
            const a=A[0],c=C[0];usedL.add(a);usedR.add(c);
            emit('same-addition','review',null,addState(a),addState(c),'identical exact subtree and branch-local anchor; verify merged placement');
        }
    }
    const la=l.added.filter(x=>!usedL.has(x)),ra=r.added.filter(x=>!usedR.has(x));
    const point=x=>JSON.stringify([x.anchor.parentId,x.anchor.projectionStart,x.anchor.projectionEnd]);
    const lp=index(la,point),rp=index(ra,point),lid=index(la,x=>x.id),rid=index(ra,x=>x.id);
    // Group each side separately rather than making an unbounded Cartesian
    // product of a large collection of overlapping additions.
    for(const [items,otherPoints,otherIds,isLeft] of [[la,rp,rid,true],[ra,lp,lid,false]]){
        for(const x of items){
            const collision=(x.id&&otherIds.has(x.id))||otherPoints.has(point(x));
            emit(collision?'competing-addition':'one-sided-addition',collision?'conflict':'review',null,isLeft?addState(x):absent,isLeft?absent:addState(x),
                collision?'another branch adds at this position or uses this ID; choose identity/order explicitly':'new fragment needs placement and nesting verification');
        }
    }
    const ambiguities=[...l.ambiguity.map(x=>({...x,side:'left'})),...r.ambiguity.map(x=>({...x,side:'right'}))];
    if(!allVerified)diagnostics.push('projection, metadata or parser confidence is incomplete; no rich merge assurance');
    for(const [side,x] of [['base',B],['left',L],['right',R]]){
        if(x.warnings.some(w=>w.startsWith('duplicate editor ID')))diagnostics.push(side+': duplicate editor IDs require resolution');
    }
    if((B.editorHash!==L.editorHash||B.editorHash!==R.editorHash)&&decisions.length===0&&!sourceDifferent)
        diagnostics.push('unclassified editor markup change; inspect original fragments');
    // A classified annotation plan does not account for every raw markup
    // edit or cross-record nesting/order interaction. No clean HTML verdict.
    const counts={unchanged,compatible:0,review:0,conflict:0};
    for(const d of decisions)counts[d.status]++;
    return {status:counts.conflict||ambiguities.length?'conflict':counts.review||diagnostics.length||sourceDifferent||B.editorHash!==L.editorHash||B.editorHash!==R.editorHash?'review':'unchanged',
        counts,decisions,ambiguities,diagnostics,projectionsVerified:allVerified};
}
function planThreeWay(baseHtml,leftHtml,rightHtml,options={}){
    const inspect=(html,name)=>inspectEditorHtml(html,{sourceText:options[name+'Source'],sourceByteHash:options[name+'SourceHash']});
    const B=inspect(baseHtml,'base'),L=inspect(leftHtml,'left'),R=inspect(rightHtml,'right');
    const source=sourcePlan(B,L,R),rich=richPlan(B,L,R);
    const view=x=>({editorHash:x.editorHash,sourceHash:x.sourceHash,sourceOrigin:x.sourceOrigin,projectionVerified:x.projectionVerified,
        metadataMatchesFile:x.metadataMatchesFile,inventoryConfidence:x.inventoryConfidence,inventoryCount:x.inventory.length,warnings:x.warnings});
    // The candidate is strictly a source-only speculative result, never a
    // merged companion. Even a conflict-free plan requires human review.
    return {format:'spectral-three-way-plan-v1',readOnly:true,source,rich,inputs:{base:view(B),left:view(L),right:view(R)},
        status:source.status==='unavailable'||rich.status==='unavailable'?'unavailable':source.status==='conflict'||rich.status==='conflict'?'conflict':'review',
        editorMarkupChanged:{left:B.editorHash!==L.editorHash,right:B.editorHash!==R.editorHash},
        mergeReady:false};
}
module.exports={planThreeWay,sourcePlan,overlaps};
