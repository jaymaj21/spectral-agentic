'use strict';

// Explicit competing atomic payload choices. This pass deliberately requires
// equal source bytes across all inputs. No choice may authorize a source
// edit, an anchor move, a wrapper or an unknown raw change. Explicit
// deletion is limited to a stable atomic record with verified absence.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,compareInventories,itemView}=require('./semanticRichDiff');
const {reviewMerge}=require('./semanticMergeReview');
const {splitEnvelope,previewCompanion}=require('./semanticCompanionEnvelope');
const {replaceVerified,uniqueGap}=require('./semanticMergePreview');
const {orderedAdditionReview}=require('./semanticOrderedAdditions');
const {reviewMultiOrderedAdditions}=require('./semanticMultiOrderedAdditions');
const {reviewMixedOrderAtomic}=require('./semanticMixedOrderAtomic');
const {proveAnonymousNoteSlots}=require('./anonymousNoteSlotProof');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const sides=['base','left','right'];
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&JSON.stringify(Object.keys(x).sort())===JSON.stringify([...k].sort());
const atomic=x=>x?.category==='annotation'&&x.rawHashScope==='subtree'&&x.anchor.projectionStart===x.anchor.projectionEnd;
const anchor=x=>JSON.stringify([x.anchor.key,x.anchor.parentId,x.anchor.projectionStart,x.anchor.projectionEnd]);
const stable=(a,b)=>atomic(a)&&atomic(b)&&a.id&&a.id===b.id&&a.kind===b.kind&&anchor(a)===anchor(b);
const raw=(f,a)=>{
    const r=a.editorRange;
    if(r.unit!=='utf16-code-unit'||r.start<0||r.end>f.length||r.start>=r.end||hash(f.slice(r.start,r.end))!==a.subtreeHash)
        throw Error('unverified annotation span');
    return f.slice(r.start,r.end);
};
function choicesFor(manifest,id,groups){
    const chosen=new Map(),valid=new Map(groups.map(x=>[x.id,x]));
    if(manifest===undefined)return chosen;
    if(!keys(manifest,['format','reviewId','choices'])||manifest.format!=='spectral-rich-choices-v1'||manifest.reviewId!==id||!Array.isArray(manifest.choices))
        throw Error('rich choice manifest invalid or belongs to different input bytes');
    for(const c of manifest.choices){
        if(!keys(c,['id','choose'])||!valid.has(c.id)||chosen.has(c.id)||![null,...(valid.get(c.id).allowedChoices??sides)].includes(c.choose))
            throw Error('unknown, duplicate or invalid rich conflict choice');
        chosen.set(c.id,c.choose);
    }
    return chosen;
}
// This narrowly scoped ordered-group path is used only if the independent
// gap proof accepts exactly one collision group and no other conflict.
// It has no default ordering and retains the existing choice schema and
// original input review ID. Only this host-generated group ID accepts both
// orders; other groups retain the original three choices.
const orderChoices=['base','left','right','left-then-right','right-then-left'];
const orderMap={base:'omit-both',left:'left-only',right:'right-only','left-then-right':'left-then-right','right-then-left':'right-then-left'};
function reviewOrderedGroup(base,left,right,options,manifest,common){
    const p=orderedAdditionReview(base,left,right,options);
    if(p.status!=='needs-order-choice')return null; // ordinary path fails closed
    const group={id:'rich-order-'+p.bindingSha256,recordId:'Independent new annotations',type:'ordered-distinct-additions',allowedChoices:orderChoices.slice(),
        alternatives:{base:{notAdded:true},left:{records:p.groups.left},right:{records:p.groups.right}},ancestorRawGap:p.evidence.group.ancestorRawGap};
    const chosen=choicesFor(manifest,common.reviewId,[group]),choose=chosen.get(group.id)??null;
    const choicesTemplate={format:'spectral-rich-choices-v1',reviewId:common.reviewId,choices:[{id:group.id,choose}]};
    const report={...common,groups:[{...group,choose}],choicesTemplate,unsupported:[],ambiguities:[]};
    if(choose===null)return {...report,status:'needs-rich-choices'};
    const q=orderedAdditionReview(base,left,right,options,{...p.choiceTemplate,choose:orderMap[choose]});
    if(q.status!=='verified-ordered-addition-preview')return {...report,status:'blocked',code:'ordered-addition-verification-failed',reason:q.reason};
    const decision={groupId:group.id,chosenOrder:choose,ancestorRawGap:group.ancestorRawGap,selectedOrder:q.selectedOrder,omittedIds:q.omittedIds,
        inputs:p.evidence.group,orderBindingSha256:p.bindingSha256};
    return {...report,status:'verified-rich-choice-preview',sourceCandidate:q.sourceCandidate,sourceSha256:q.sourceSha256,sourceBytes:q.sourceBytes,
        companionHtml:q.companionHtml,companionSha256:q.companionSha256,companionBytes:q.companionBytes,selections:q.selections,
        normalizedHtmlHashes:q.proof.normalizedHtmlHashes,...(options.traceAnnotationOrigins===true?{annotationOrigins:q.originalAnnotationOrigins}:{}),
        proof:{...q.proof,explicitRichChoicesVerified:true,originalSourceUnchanged:true,explicitOrderedAdditionVerified:true,
            explicitOrderedAdditionDecision:decision,explicitOrderedAdditionEvidenceSha256:hash(JSON.stringify(decision))},
        notice:'Explicit contiguous new annotation order verified against original input hashes; inert complete companion only, no file writes.'};
}
function reviewMultipleOrderedGroups(base,left,right,options,manifest,common){
    const p=reviewMultiOrderedAdditions(base,left,right,options);
    if(p.status!=='needs-order-choices'||p.groups.length<2)return null;
    const groups=p.groups.map((g,i)=>({id:g.id,recordId:'Independent new annotations · group '+(i+1),type:'ordered-distinct-additions',
        allowedChoices:orderChoices.slice(),ancestorRawGap:g.ancestorRawGap,alternatives:{base:{notAdded:true},left:{records:g.alternatives.left},right:{records:g.alternatives.right}}}));
    const chosen=choicesFor(manifest,common.reviewId,groups),choicesTemplate={format:'spectral-rich-choices-v1',reviewId:common.reviewId,choices:groups.map(g=>({id:g.id,choose:chosen.get(g.id)??null}))};
    const report={...common,groups:groups.map(g=>({...g,choose:chosen.get(g.id)??null})),choicesTemplate,unsupported:[],ambiguities:[]};
    if(choicesTemplate.choices.some(c=>c.choose===null))return {...report,status:'needs-rich-choices'};
    const q=reviewMultiOrderedAdditions(base,left,right,options,{...p.choiceTemplate,choices:choicesTemplate.choices.map(c=>({id:c.id,choose:orderMap[c.choose]}))});
    if(q.status!=='verified-multi-ordered-addition-preview')return {...report,status:'blocked',code:'multi-ordered-addition-verification-failed',reason:q.reason};
    const decisions=q.decisions.map((d,i)=>({groupId:d.id,chosenOrder:choicesTemplate.choices[i].choose,ancestorRawGap:d.ancestorRawGap,selectedOrder:d.selectedOrder,omittedIds:d.omittedIds,
        inputs:{ancestorRawGap:p.groups[i].ancestorRawGap,left:p.groups[i].left,right:p.groups[i].right},orderBindingSha256:d.id.slice('multi-order-'.length),multiGroupBindingSha256:p.bindingSha256}));
    return {...report,status:'verified-rich-choice-preview',sourceCandidate:q.sourceCandidate,sourceSha256:q.sourceSha256,sourceBytes:q.sourceBytes,
        companionHtml:q.companionHtml,companionSha256:q.companionSha256,companionBytes:q.companionBytes,selections:q.selections,
        normalizedHtmlHashes:q.proof.normalizedHtmlHashes,...(options.traceAnnotationOrigins===true?{annotationOrigins:q.originalAnnotationOrigins}:{}),
        proof:{...q.proof,explicitRichChoicesVerified:true,originalSourceUnchanged:true,explicitOrderedAdditionVerified:true,
            explicitOrderedAdditionDecisions:decisions,explicitOrderedAdditionEvidenceSha256:hash(JSON.stringify(decisions))},
        notice:'Explicit multiple disjoint group orders verified against original input hashes; inert companion only, no files written.'};
}
// Mixed decisions deliberately reveal ordinary choices only after all
// disjoint order groups are selected. Outer ordinary IDs bind that exact
// normalized stage; a changed order can never reuse a previous choice.
function reviewMixedGroups(base,left,right,options,manifest,common){
    const p=reviewMixedOrderAtomic(base,left,right,options);
    if(p.status!=='needs-order-choices')return null;
    const ordered=p.groups.map((g,i)=>({id:g.id,recordId:'Independent new annotations · group '+(i+1),type:'ordered-distinct-additions',
        allowedChoices:orderChoices.slice(),ancestorRawGap:g.ancestorRawGap,alternatives:{base:{notAdded:true},left:{records:g.alternatives.left},right:{records:g.alternatives.right}}}));
    if(manifest!==undefined&&(!keys(manifest,['format','reviewId','choices'])||manifest.format!=='spectral-rich-choices-v1'||manifest.reviewId!==common.reviewId||!Array.isArray(manifest.choices)))
        throw Error('Mixed rich choice manifest invalid or belongs to different input bytes.');
    const orderIds=new Set(ordered.map(g=>g.id)),orderSubset=manifest?.choices.filter(c=>orderIds.has(c?.id));
    const orderSelected=choicesFor(manifest===undefined?undefined:{...manifest,choices:orderSubset},common.reviewId,ordered);
    const inputOrder=ordered.map(g=>({id:g.id,choose:orderSelected.get(g.id)??null}));
    const template=groups=>({format:'spectral-rich-choices-v1',reviewId:common.reviewId,choices:groups.map(g=>({id:g.id,choose:g.choose??null}))});
    const orderGroups=ordered.map(g=>({...g,choose:orderSelected.get(g.id)??null}));
    const report={...common,groups:orderGroups,choicesTemplate:template(orderGroups),unsupported:[],ambiguities:[],mixedStage:'order'};
    if(inputOrder.some(c=>c.choose===null)){
        choicesFor(manifest,common.reviewId,ordered); // no earlier ordinary choices allowed
        return {...report,status:'needs-rich-choices'};
    }
    const orderManifest={...p.choiceTemplate,choices:inputOrder.map(c=>({id:c.id,choose:orderMap[c.choose]}))};
    const stage=reviewMixedOrderAtomic(base,left,right,options,orderManifest);
    if(stage.status!=='needs-atomic-choices')return {...report,status:'blocked',code:'mixed-order-verification-failed',reason:stage.reason};
    const stageBindingSha256=hash(JSON.stringify(['spectral-mixed-atomic-stage-v1',p.bindingSha256,orderManifest.choices,stage.ordinaryReviewId,stage.normalizedHtmlHashes]));
    const atomic=stage.atomicGroups.map(g=>({...g,innerGroupId:g.id,id:'mixed-atomic-'+hash(JSON.stringify([stageBindingSha256,g.id])),mixedAtomic:true}));
    const all=[...ordered,...atomic],chosen=choicesFor(manifest,common.reviewId,all),groups=all.map(g=>({...g,choose:chosen.get(g.id)??null}));
    const atomicReport={...report,groups,choicesTemplate:template(groups),mixedStage:'atomic',stageBindingSha256};
    if(groups.some(g=>g.choose===null))return {...atomicReport,status:'needs-rich-choices'};
    const ordinaryManifest={...stage.choiceTemplate.atomicChoices,choices:atomic.map(g=>({id:g.innerGroupId,choose:chosen.get(g.id)}))};
    const q=reviewMixedOrderAtomic(base,left,right,options,{...orderManifest,atomicChoices:ordinaryManifest});
    if(q.status!=='verified-mixed-order-atomic-preview')return {...atomicReport,status:'blocked',code:'mixed-order-atomic-verification-failed',reason:q.reason};
    const decisions=q.decisions.map((d,i)=>({groupId:d.id,chosenOrder:inputOrder[i].choose,ancestorRawGap:d.ancestorRawGap,selectedOrder:d.selectedOrder,omittedIds:d.omittedIds,
        inputs:{ancestorRawGap:p.groups[i].ancestorRawGap,left:p.groups[i].left,right:p.groups[i].right},orderBindingSha256:d.id.slice('multi-order-'.length),multiGroupBindingSha256:p.bindingSha256}));
    const atomicDecisions=atomic.map(g=>({groupId:g.id,innerGroupId:g.innerGroupId,recordId:g.recordId,chosenSide:chosen.get(g.id),
        alternatives:sides.map(s=>g.alternatives[s].subtreeHash??null)}));
    const evidence={mixedBindingSha256:p.bindingSha256,stageBindingSha256,orderChoices:orderManifest.choices,ordinaryReviewId:stage.ordinaryReviewId,
        orderNormalizedHtmlHashes:stage.normalizedHtmlHashes,ordinaryNormalizedHtmlHashes:q.ordinaryNormalizedHtmlHashes,
        ordinaryChoicesSha256:hash(JSON.stringify(ordinaryManifest)),otherIds:stage.otherIds,atomicDecisions};
    const deletion=q.proof.explicitDeletionChoicesVerified?q.proof.explicitDeletionDecisions.map(d=>({...d,groupId:atomic.find(g=>g.innerGroupId===d.groupId).id})):null;
    return {...atomicReport,mixedStage:'verified',status:'verified-rich-choice-preview',sourceCandidate:q.sourceCandidate,sourceSha256:q.sourceSha256,sourceBytes:q.sourceBytes,
        companionHtml:q.companionHtml,companionSha256:q.companionSha256,companionBytes:q.companionBytes,selections:q.selections,
        normalizedHtmlHashes:q.ordinaryNormalizedHtmlHashes,...(options.traceAnnotationOrigins===true?{annotationOrigins:q.originalAnnotationOrigins}:{}),
        proof:{...q.proof,explicitRichChoicesVerified:true,originalSourceUnchanged:true,explicitOrderedAdditionVerified:true,
            explicitOrderedAdditionDecisions:decisions,explicitOrderedAdditionEvidenceSha256:hash(JSON.stringify(decisions)),
            ...(deletion?{explicitDeletionDecisions:deletion,explicitDeletionEvidenceSha256:hash(JSON.stringify(deletion))}:{}),
            explicitMixedOrderAtomicEvidence:evidence,explicitMixedOrderAtomicEvidenceSha256:hash(JSON.stringify(evidence))},
        notice:'Explicit disjoint order and stable atomic choices verified in two bound stages against original input hashes; inert companion only, no files written.'};
}
// Exact legacy note payload-slot exception, strictly separate from
// ordinary stable-ID, moved, order, deletion or mixed record handling.
function reviewAnonymousSlots(base,left,right,options,manifest,common,conflicts){
    const p=proveAnonymousNoteSlots(base,left,right,options);
    if(p.status!=='needs-slot-choices'||p.groups.length!==conflicts.length)return null;
    const groups=[];
    for(const g of p.groups){
        const d=conflicts.find(x=>x.base?.ordinal===g.ordinal);
        if(!d)return null;
        const alternatives={base:d.base,left:d.left.item,right:d.right.item};
        if(!sides.every(k=>alternatives[k]?.id===null&&alternatives[k]?.kind==='note'&&alternatives[k].ordinal===g.ordinal&&alternatives[k].rawHash===g.alternatives[k].rawHash))return null;
        groups.push({id:g.id,recordId:'Legacy anonymous note · source offset '+g.sourceOffset,type:'anonymous-exact-payload-slot',
            anonymousExactSlot:true,sourceOffset:g.sourceOffset,slotOrdinal:g.ordinal,alternatives});
    }
    const chosen=choicesFor(manifest,common.reviewId,groups);
    const choicesTemplate={format:'spectral-rich-choices-v1',reviewId:common.reviewId,choices:groups.map(g=>({id:g.id,choose:chosen.get(g.id)??null}))};
    const report={...common,groups:groups.map(g=>({...g,choose:chosen.get(g.id)??null})),choicesTemplate,unsupported:[],ambiguities:[]};
    if(groups.some(g=>!chosen.get(g.id)))return {...report,status:'needs-rich-choices'};
    const q=proveAnonymousNoteSlots(base,left,right,options,{...p.choicesTemplate,choices:choicesTemplate.choices});
    if(q.status!=='verified-slot-preview')return {...report,status:'blocked',code:'anonymous-slot-verification-failed',reason:q.reason};
    const decisions=groups.map(g=>({groupId:g.id,ordinal:g.slotOrdinal,sourceOffset:g.sourceOffset,choice:chosen.get(g.id),
        rawHash:g.alternatives[chosen.get(g.id)].rawHash,alternatives:sides.map(k=>g.alternatives[k].rawHash)}));
    const evidence={slotProofReviewId:q.reviewId,maskedSha256:q.maskedSha256,slotCount:q.slotCount,decisions};
    return {...report,status:'verified-rich-choice-preview',sourceCandidate:q.sourceCandidate,sourceSha256:q.sourceSha256,sourceBytes:Buffer.byteLength(q.sourceCandidate),
        companionHtml:q.companionHtml,companionSha256:q.companionSha256,companionBytes:Buffer.byteLength(q.companionHtml),
        selections:q.selected,normalizedHtmlHashes:{base:hash(base),left:hash(left),right:hash(right)},
        ...(options.traceAnnotationOrigins===true?{annotationOrigins:q.annotationOrigins}:{}),
        proof:{explicitRichChoicesVerified:true,originalSourceUnchanged:true,outerBytesPreserved:true,commonShellVerified:true,metadataExact:true,companionRoundTrip:true,
            explicitAnonymousNoteSlotsVerified:true,anonymousNoteSlotEvidence:evidence,anonymousNoteSlotEvidenceSha256:hash(JSON.stringify(evidence))},
        notice:'Legacy anonymous note payload choices verified by complete exact source-neutral slot skeleton. Original note IDs remain absent; no file writes.'};
}
function reviewRich(baseHtml,leftHtml,rightHtml,options={},manifest){
    const original=reviewMerge(baseHtml,leftHtml,rightHtml,options);
    const common={format:'spectral-rich-review-v1',reviewId:original.reviewId,inputs:original.inputs,requiresReview:true,mergeReady:false};
    const blocked=(code,reason,extra={})=>({...common,status:'blocked',code,reason,...extra});
    const src=options.baseSource,sha=options.baseSourceHash;
    if(src!==options.leftSource||src!==options.rightSource)
        return blocked('source-differs','this review operates only on three identical authoritative source files; resolve source separately');
    const primitiveConflicts=original.rich.decisions.filter(d=>d.status==='conflict');
    if(primitiveConflicts.length&&!original.rich.ambiguities.length&&primitiveConflicts.every(d=>d.type==='competing-rich-changes'&&d.base?.id===null&&d.base.kind==='note'&&d.left.item?.id===null&&d.right.item?.id===null)){
        const anonymous=reviewAnonymousSlots(baseHtml,leftHtml,rightHtml,options,manifest,common,primitiveConflicts);
        if(anonymous)return anonymous;
    }
    if(primitiveConflicts.length&&primitiveConflicts.every(d=>d.type==='competing-addition')){
        const ordered=reviewOrderedGroup(baseHtml,leftHtml,rightHtml,options,manifest,common);
        if(ordered)return ordered;
        const multiple=reviewMultipleOrderedGroups(baseHtml,leftHtml,rightHtml,options,manifest,common);
        if(multiple)return multiple;
    }else if(primitiveConflicts.some(d=>d.type==='competing-addition')&&primitiveConflicts.some(d=>['competing-rich-changes','deletion-versus-change'].includes(d.type))){
        const mixed=reviewMixedGroups(baseHtml,leftHtml,rightHtml,options,manifest,common);
        if(mixed)return mixed;
    }
    const htmls={base:baseHtml,left:leftHtml,right:rightHtml},env={},inv={};
    const inspect=h=>inspectEditorHtml(h,{sourceText:src,sourceByteHash:sha});
    const valid=x=>x.projectionVerified&&x.metadataMatchesFile===true&&x.inventoryConfidence==='bounded-balanced'&&!x.warnings.some(w=>w.startsWith('duplicate editor ID'));
    try{
        for(const s of sides){
            env[s]=splitEnvelope(htmls[s],src);inv[s]=inspect(htmls[s]);
            if(!valid(inv[s]))throw Error(s+': projection, metadata, inventory or IDs not verified');
            if(env[s].shellHash!==env.base.shellHash)throw Error('outer shell differs');
        }
    }catch(e){return blocked('unverified-input',e.message);}
    const diffs=Object.fromEntries(['left','right'].map(s=>[s,compareInventories(inv.base.inventory,inv[s].inventory,{includeMatches:true})]));
    const groups=[],unsupported=[],conflicts=original.rich.decisions.filter(x=>x.status==='conflict'),pairedNew=new Set();
    if(conflicts.length>256)return blocked('choice-budget','more than 256 primitive conflicts require separate review');
    // Only pair same-ID additions at the same exact ancestor gap. Distinct
    // IDs at a shared point need their own explicit ordering policy; never
    // silently deduplicate or choose an independent author's contribution.
    const additions={left:new Map(),right:new Map()},baseIds=new Set(inv.base.inventory.map(x=>x.id).filter(Boolean));
    for(const d of conflicts)if(d.type==='competing-addition'&&!d.base){
        for(const s of ['left','right']){
            const item=d[s].item&&inv[s].inventory[d[s].item.ordinal-1];
            if(d[s].kind==='present'&&item?.id){
                if(!additions[s].has(item.id))additions[s].set(item.id,[]);
                additions[s].get(item.id).push({d,item});
            }
        }
    }
    const baseGap=(record,s)=>{
        const bytes=raw(env[s].fragment,record),gap=record.editorRange.start;
        const stripped=replaceVerified(env[s].fragment,[{start:gap,end:record.editorRange.end,beforeHash:hash(bytes),text:''}]);
        return stripped===env.base.fragment?gap:uniqueGap(stripped,env.base.fragment,gap);
    };
    for(const [recordId,ls] of additions.left){
        const rs=additions.right.get(recordId);
        if(ls.length!==1||rs?.length!==1||baseIds.has(recordId))continue;
        const a=ls[0].item,b=rs[0].item;
        if(!stable(a,b)||!a.anchor.sourceMappingUnique||!b.anchor.sourceMappingUnique||a.subtreeHash===b.subtreeHash)continue;
        // Reject if another new record in either side occupies this gap's
        // projection point: order/affinity cannot be inferred from an ID.
        const at=x=>JSON.stringify([x.anchor.parentId,x.anchor.projectionStart,x.anchor.projectionEnd]);
        if(['left','right'].some(s=>diffs[s].changes.filter(x=>x.type==='added').map(x=>inv[s].inventory[x.after.ordinal-1]).some(x=>x.id!==recordId&&at(x)===at(a))))continue;
        let g1,g2;try{g1=baseGap(a,'left');g2=baseGap(b,'right');}catch{continue;}
        if(g1===null||g2===null||g1!==g2)continue;
        const records={base:null,left:a,right:b},alternatives={base:{id:recordId,kind:'absent',notAdded:true},left:itemView(a),right:itemView(b)};
        const id='rich-add-'+hash(JSON.stringify([recordId,g1,anchor(a),a.subtreeHash,b.subtreeHash]));
        if(groups.length>=32)return blocked('choice-budget','more than 32 competing addition choices require separate review');
        groups.push({id,recordId,type:'same-id-competing-addition',ancestorGap:g1,alternatives,records});
        pairedNew.add(ls[0].d);pairedNew.add(rs[0].d);
    }
    for(const d of conflicts){
        if(pairedNew.has(d))continue;
        const b=d.base&&inv.base.inventory[d.base.ordinal-1];
        const records={base:b,left:d.left.item&&inv.left.inventory[d.left.item.ordinal-1],right:d.right.item&&inv.right.inventory[d.right.item.ordinal-1]};
        const pairs=['left','right'].map(s=>diffs[s].matches.find(p=>p.leftOrdinal===b?.ordinal&&p.rightOrdinal===records[s]?.ordinal));
        const goodMatch=p=>p&&p.method==='stable-id'&&!p.anchorChanged&&!p.contextChanged&&!p.orderChanged;
        const missing=['left','right'].filter(s=>d[s].kind==='removed');
        const deletion=d.type==='deletion-versus-change'&&missing.length===1&&b?.id&&atomic(b)&&
            !inv[missing[0]].inventory.some(x=>x.id===b.id)&&diffs[missing[0]].changes.some(x=>x.type==='removed'&&x.before.ordinal===b.ordinal)&&
            ['left','right'].filter(s=>s!==missing[0]).every(s=>stable(b,records[s])&&goodMatch(pairs[s==='left'?0:1]));
        if(!deletion&&(d.type!=='competing-rich-changes'||!b?.id||!['left','right'].every(s=>stable(b,records[s]))||pairs.some(p=>!goodMatch(p)))){
            unsupported.push(d);continue;
        }
        const alternatives=Object.fromEntries(sides.map(s=>[s,records[s]?itemView(records[s]):{id:b.id,kind:'removed',deleted:true}]));
        const id='rich-'+hash(JSON.stringify([b.id,anchor(b),...sides.map(s=>records[s]?.subtreeHash??null)]));
        groups.push({id,recordId:b.id,alternatives,records,...(deletion?{type:'deletion-versus-change',missingSide:missing[0]}:{})});
    }
    if(groups.length>128)return blocked('choice-budget','more than 128 conflicts need separate review');
    const chosen=choicesFor(manifest,original.reviewId,groups);
    const choicesTemplate={format:'spectral-rich-choices-v1',reviewId:original.reviewId,choices:groups.map(g=>({id:g.id,choose:chosen.get(g.id)??null}))};
    const report={groups:groups.map(({records,...g})=>({...g,choose:chosen.get(g.id)??null})),choicesTemplate,unsupported,ambiguities:original.rich.ambiguities};
    if(unsupported.length||original.rich.ambiguities.length)return blocked('unsupported-conflict','unresolved conflicts include ambiguous, moved, unverified removal or non-atomic records',report);
    if(groups.some(g=>!chosen.get(g.id)))return {...common,...report,status:'needs-rich-choices'};
    try{
        const sideEdits={left:[],right:[]},inserted={left:new Map(),right:new Map()},selected=new Map(),selectedSides=new Map();
        // Inverse restoration is restricted to a uniquely proven raw gap in
        // the missing branch, after stripping exactly the missing ancestor
        // spans. No guessed line, nearest match, wrapper or ordinal insertion.
        const restorationProof={};
        for(const t of ['left','right'])if(groups.filter(g=>g.missingSide===t&&g.records[chosen.get(g.id)]).length>32)
            throw Error('more than 32 deleted annotation restorations require separate review');
        const gapFor=(g,t)=>{
            if(!restorationProof[t]){
                const missing=groups.filter(x=>x.missingSide===t).map(x=>x.records.base).sort((a,b)=>a.editorRange.start-b.editorRange.start);
                const removals=missing.map(a=>{const bytes=raw(env.base.fragment,a);return {start:a.editorRange.start,end:a.editorRange.end,beforeHash:hash(bytes),text:''};});
                let removed=0;const offsets=new Map();for(const a of missing){offsets.set(a.id,a.editorRange.start-removed);removed+=a.editorRange.end-a.editorRange.start;}
                restorationProof[t]={skeleton:replaceVerified(env.base.fragment,removals),offsets};
            }
            const {skeleton,offsets}=restorationProof[t],offset=offsets.get(g.recordId);
            const found=skeleton===env[t].fragment?offset:uniqueGap(skeleton,env[t].fragment,offset);
            if(found===null)throw Error('deleted annotation restoration gap is not unique or exact');
            return {at:found,ancestorGap:offset};
        };
        for(const g of groups){
            const s=chosen.get(g.id),item=g.records[s]??null,text=item?raw(env[s].fragment,item):'';
            selected.set(g.recordId,item);selectedSides.set(g.recordId,s);
            for(const t of ['left','right']){
                const a=g.records[t];
                if(a){
                    raw(env[t].fragment,a);
                    if(!item||a.subtreeHash!==item.subtreeHash)sideEdits[t].push({start:a.editorRange.start,end:a.editorRange.end,beforeHash:a.subtreeHash,text});
                }else if(item){
                    const gap=gapFor(g,t);
                    inserted[t].set(g.recordId,{...gap,item,text,base:g.records.base,shift:0});
                }
            }
        }
        const normalized={base:baseHtml},originalOrdinals={base:new Map(inv.base.inventory.map(x=>[x.ordinal,x])),left:new Map(),right:new Map()};
        for(const s of ['left','right']){
            const ops=sideEdits[s],e=env[s],atGroups=new Map();
            // Same-gap restoration of adjacent missing ancestor records is
            // ordered by their proven original raw ranges. Never infer an
            // order from branches or let a restoration touch another edit.
            for(const x of inserted[s].values()){if(!atGroups.has(x.at))atGroups.set(x.at,[]);atGroups.get(x.at).push(x);}
            for(const [at,records] of atGroups){
                if(ops.some(op=>op.start<=at&&at<=op.end))throw Error('deleted annotation restoration touches another rich edit');
                if(records.some(x=>x.ancestorGap!==records[0].ancestorGap))throw Error('distinct ancestor restoration gaps converged ambiguously');
                records.sort((a,b)=>a.base.editorRange.start-b.base.editorRange.start);
                let shift=0;for(const x of records){x.shift=shift;shift+=x.text.length;}
                ops.push({start:at,end:at,beforeHash:hash(''),text:records.map(x=>x.text).join('')});
            }
            const f=replaceVerified(e.fragment,ops);
            normalized[s]=e.html.slice(0,e.editor.start)+f+e.html.slice(e.editor.end);
            const check=inspect(normalized[s]),newEnv=splitEnvelope(normalized[s],src),
                old=inv[s].inventory.filter(x=>!(selected.has(x.id)&&selected.get(x.id)===null)),retained=check.inventory.filter(x=>!inserted[s].has(x.id));
            if(!valid(check)||newEnv.fragment!==f||newEnv.shellHash!==e.shellHash||check.inventory.length!==old.length+inserted[s].size||retained.length!==old.length)
                throw Error('normalized branch did not verify');
            for(let i=0;i<old.length;i++){
                const a=old[i],v=retained[i],want=selected.get(a.id)||a;
                if(a.id!==v.id||a.kind!==v.kind||a.category!==v.category||anchor(a)!==anchor(v)||want.rawHash!==v.rawHash||
                    want.semanticHash!==v.semanticHash||(want.rawHashScope==='subtree'&&want.subtreeHash!==v.subtreeHash))
                    throw Error('normalization changed unintended record or anchor');
                originalOrdinals[s].set(v.ordinal,a);
            }
            const currentById=new Map(check.inventory.filter(v=>v.id).map(v=>[v.id,v]));
            for(const [id,x] of inserted[s]){
                const current=currentById.get(id),at=x.at+x.shift+ops.filter(op=>op.start<x.at).reduce((n,op)=>n+op.text.length-(op.end-op.start),0);
                if(!current||!stable(x.base,current)||current.subtreeHash!==x.item.subtreeHash||current.editorRange.start!==at)
                    throw Error('restored annotation payload or exact anchor was not verified');
                // Retained stable ancestor identities may not cross the
                // restored record even when projected source offsets agree.
                const crossing=inv.base.inventory.filter(v=>v.id&&v.id!==id).some(v=>{
                    const other=currentById.get(v.id);return other&&((v.ordinal<x.base.ordinal)!==(other.ordinal<current.ordinal));
                });if(crossing)throw Error('restored annotation would reorder ancestor identities');
            }
        }
        const p=previewCompanion(normalized.base,normalized.left,normalized.right,options);
        if(p.status!=='verified-companion-preview')return blocked('assembly-refused',p.reason,{...report,assembly:p});
        const final=inspect(p.companionHtml);
        if(!valid(final)||p.sourceCandidate!==src)throw Error('final source or inventory failed verification');
        for(const [id,want] of selected){
            const found=final.inventory.filter(x=>x.id===id);
            if(want===null){if(found.length)throw Error('explicitly omitted or deleted annotation reappeared');continue;}
            if(found.length!==1||!stable(want,found[0])||want.subtreeHash!==found[0].subtreeHash)throw Error('selected rich payload not retained at exact anchor');
        }
        const annotationOrigins=[];
        if(options.traceAnnotationOrigins===true){
            const finalAnnotations=final.inventory.filter(x=>x.category==='annotation');
            if(!Array.isArray(p.assemblyOrigins)||p.assemblyOrigins.length!==finalAnnotations.length)throw Error('incomplete annotation construction trace');
            for(let i=0;i<finalAnnotations.length;i++){
                const actual=finalAnnotations[i],route=p.assemblyOrigins[i];
                if(route.outputOrdinal!==actual.ordinal||route.payloadSha256!==actual.rawHash||!sides.includes(route.side))
                    throw Error('annotation assembly trace diverged from output');
                // Explicit choice normalization replaced both branch
                // payloads. Trace through that replacement to the real
                // selected original branch, never to the normalized copy.
                const chosenSide=selectedSides.get(actual.id);
                const side=chosenSide??route.side;
                const old=chosenSide?selected.get(actual.id):originalOrdinals[side].get(route.ordinal);
                if(!old||old.category!=='annotation'||old.kind!==actual.kind||old.id!==actual.id||
                    old.rawHashScope!==actual.rawHashScope||old.rawHash!==actual.rawHash||old.semanticHash!==actual.semanticHash||
                    (old.rawHashScope==='subtree'&&old.subtreeHash!==actual.subtreeHash))
                    throw Error('original branch payload trace failed');
                annotationOrigins.push({outputOrdinal:actual.ordinal,side,ordinal:old.ordinal,
                    rule:chosenSide?'explicit-rich-choice':route.rule,payloadSha256:actual.rawHash});
            }
        }
        const additionDecisions=groups.filter(g=>g.type==='same-id-competing-addition').map(g=>{const side=chosen.get(g.id),item=selected.get(g.recordId);return {
            groupId:g.id,recordId:g.recordId,chosenSide:side,outcome:item===null?'omit':'retain',ancestorGap:g.ancestorGap,
            leftSubtreeSha256:g.records.left.subtreeHash,rightSubtreeSha256:g.records.right.subtreeHash,selectedSubtreeSha256:item?.subtreeHash??null};});
        const deletionDecisions=groups.filter(g=>g.missingSide).map(g=>{const side=chosen.get(g.id),item=selected.get(g.recordId);return {
            groupId:g.id,recordId:g.recordId,missingSide:g.missingSide,chosenSide:side,outcome:item===null?'delete':'retain',
            ancestorSubtreeSha256:g.records.base.subtreeHash,selectedSubtreeSha256:item?.subtreeHash??null};});
        const {assemblyOrigins,...publicPreview}=p;
        return {...publicPreview,...common,...report,status:'verified-rich-choice-preview',
            ...(options.traceAnnotationOrigins===true?{annotationOrigins}:{}),
            proof:{...p.proof,explicitRichChoicesVerified:true,originalSourceUnchanged:true,...(deletionDecisions.length?{explicitDeletionChoicesVerified:true,selectedDeletedIds:deletionDecisions.filter(d=>d.outcome==='delete').map(d=>d.recordId),explicitDeletionDecisions:deletionDecisions,explicitDeletionEvidenceSha256:hash(JSON.stringify(deletionDecisions))}:{}),...(additionDecisions.length?{explicitAdditionChoicesVerified:true,explicitAdditionDecisions:additionDecisions,explicitAdditionEvidenceSha256:hash(JSON.stringify(additionDecisions))}:{})},
            normalizedHtmlHashes:Object.fromEntries(sides.map(s=>[s,hash(normalized[s])])),
            notice:'Explicit rich choices verified against original six input hashes. Inert complete companion and unchanged source text only; no files written.'};
    }catch(e){return blocked('choice-verification-failed',e.message,report);}
}
module.exports={reviewRich};
