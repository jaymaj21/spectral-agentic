'use strict';
// Inert proof of an explicit ordering choice for DISTINCT new stable-ID
// atomic annotations at one uniquely verified common ancestor raw gap.
// No default ordering, live editor changes, file writes or new choice
// authority in the ordinary merge controller. Deliberately one collision
// group; additional conflicting groups/moved/unknown records fail closed.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,compareInventories,itemView}=require('./semanticRichDiff');
const {splitEnvelope,previewCompanion}=require('./semanticCompanionEnvelope');
const {planThreeWay}=require('./semanticThreeWay');
const {replaceVerified,uniqueGap}=require('./semanticMergePreview');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const sides=['base','left','right'],choices=['left-then-right','right-then-left','left-only','right-only','omit-both'];
const point=a=>JSON.stringify([a.anchor.key,a.anchor.parentId,a.anchor.projectionStart,a.anchor.projectionEnd]);
const atomic=a=>a?.category==='annotation'&&a.rawHashScope==='subtree'&&a.id&&a.anchor.projectionStart===a.anchor.projectionEnd&&a.anchor.sourceMappingUnique===true;
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
const valid=x=>x.projectionVerified&&x.metadataMatchesFile===true&&x.inventoryConfidence==='bounded-balanced'&&!x.warnings.some(w=>w.startsWith('duplicate editor ID'));
function raw(fragment,a){
    const r=a.editorRange;
    if(!r||r.unit!=='utf16-code-unit'||r.start<0||r.end<=r.start||r.end>fragment.length||hash(fragment.slice(r.start,r.end))!==a.subtreeHash)
        throw Error('Exact new annotation raw range did not verify.');
    return fragment.slice(r.start,r.end);
}
function analyze(baseHtml,leftHtml,rightHtml,options){
    const source=options.baseSource;
    if(typeof source!=='string'||source!==options.leftSource||source!==options.rightSource||sides.some(s=>options[s+'SourceHash']!==hash(source)))
        throw Error('Resolve exact authoritative source bytes before ordered addition review.');
    const html={base:baseHtml,left:leftHtml,right:rightHtml},env={},inv={};
    for(const s of sides){
        env[s]=splitEnvelope(html[s],source);inv[s]=inspectEditorHtml(html[s],{sourceText:source,sourceByteHash:hash(source)});
        if(!valid(inv[s])||env[s].shellHash!==env.base.shellHash)throw Error('Unverified input or outer shell difference.');
    }
    const plan=planThreeWay(baseHtml,leftHtml,rightHtml,options),conflicts=plan.rich.decisions.filter(d=>d.status==='conflict');
    if(plan.rich.ambiguities.length||conflicts.length===0||conflicts.length>32||conflicts.some(d=>d.type!=='competing-addition'||d.base))
        throw Error('Only one bounded distinct-new-annotation collision group without other conflicts is supported.');
    const groups={left:[],right:[]},baseIds=new Set(inv.base.inventory.map(a=>a.id).filter(Boolean));
    for(const d of conflicts){
        const present=['left','right'].filter(s=>d[s].kind==='present');
        if(present.length!==1)throw Error('New branch identity was not a single addition.');
        const s=present[0],a=inv[s].inventory[d[s].item.ordinal-1];
        if(!atomic(a)||baseIds.has(a.id))throw Error('New record must be source-neutral, atomic, input-unique and absent from ancestor.');
        groups[s].push(a);
    }
    if(!groups.left.length||!groups.right.length||groups.left.length>16||groups.right.length>16)throw Error('Both branches require 1–16 new records.');
    const pointKey=point(groups.left[0]),all=[...groups.left,...groups.right];
    if(all.some(a=>point(a)!==pointKey)||new Set(all.map(a=>a.id)).size!==all.length)
        throw Error('All records must have disjoint new stable IDs at the same unique projected point.');
    const blocks={};
    for(const s of ['left','right']){
        groups[s].sort((a,b)=>a.editorRange.start-b.editorRange.start);
        const items=groups[s],start=items[0].editorRange.start,end=items.at(-1).editorRange.end;
        if(items.some((a,i)=>i>0&&a.editorRange.start!==items[i-1].editorRange.end))
            throw Error('Branch addition records are not one contiguous raw group.');
        const d=compareInventories(inv.base.inventory,inv[s].inventory,{includeMatches:true});
        if(d.ambiguous.length||items.some(a=>!d.changes.some(c=>c.type==='added'&&c.after.ordinal===a.ordinal))||
            d.changes.filter(c=>c.type==='added').map(c=>inv[s].inventory[c.after.ordinal-1]).some(a=>point(a)===pointKey&&!items.some(x=>x.id===a.id)))
            throw Error('Unaccounted new records occupy the collision point.');
        const fragment=env[s].fragment,bytes=items.map(a=>raw(fragment,a)).join('');
        if(fragment.slice(start,end)!==bytes)throw Error('Contiguous addition block did not verify.');
        const stripped=replaceVerified(fragment,[{start,end,beforeHash:hash(bytes),text:''}]),gap=stripped===env.base.fragment?start:uniqueGap(stripped,env.base.fragment,start);
        if(gap===null)throw Error('Addition ancestor gap is not exact and unique.');
        blocks[s]={start,end,bytes,gap,items};
    }
    if(blocks.left.gap!==blocks.right.gap)throw Error('Two new groups occupy different raw ancestor gaps.');
    const evidence={inputs:Object.fromEntries(sides.map(s=>[s,{htmlSha256:hash(html[s]),sourceSha256:hash(source)}])),
        group:{ancestorRawGap:blocks.left.gap,left:blocks.left.items.map(a=>({id:a.id,subtreeSha256:a.subtreeHash})),right:blocks.right.items.map(a=>({id:a.id,subtreeSha256:a.subtreeHash}))}};
    const binding=hash(JSON.stringify({format:'spectral-ordered-addition-choice-v1',...evidence}));
    return {source,html,env,inv,blocks,groups,evidence,binding};
}
function orderedAdditionReview(base,left,right,options,manifest){
    let a;try{a=analyze(base,left,right,options);}catch(e){return {format:'spectral-ordered-addition-review-v1',status:'blocked',reason:e.message};}
    const common={format:'spectral-ordered-addition-review-v1',bindingSha256:a.binding,evidence:a.evidence,alternatives:choices,
        groups:Object.fromEntries(['left','right'].map(s=>[s,a.groups[s].map(itemView)])),requiresReview:true,mergeReady:false};
    const template={format:'spectral-ordered-addition-choice-v1',bindingSha256:a.binding,choose:null};
    if(manifest===undefined)return {...common,status:'needs-order-choice',choiceTemplate:template};
    if(!exact(manifest,['format','bindingSha256','choose'])||manifest.format!==template.format||manifest.bindingSha256!==a.binding||!choices.includes(manifest.choose))
        throw Error('Explicit stable addition order choice is missing or belongs to different exact inputs.');
    try{
        const order=({'left-then-right':['left','right'],'right-then-left':['right','left'],'left-only':['left'],'right-only':['right'],'omit-both':[]})[manifest.choose];
        const selected=order.flatMap(s=>a.groups[s].map(x=>({side:s,item:x,bytes:raw(a.env[s].fragment,x)}))),text=selected.map(x=>x.bytes).join(''),newIds=new Set([...a.groups.left,...a.groups.right].map(x=>x.id)),normalized={base:a.html.base},originalOrdinals={base:new Map(a.inv.base.inventory.map(x=>[x.ordinal,x])),left:new Map(),right:new Map()};
        for(const s of ['left','right']){
            const b=a.blocks[s],e=a.env[s],f=replaceVerified(e.fragment,[{start:b.start,end:b.end,beforeHash:hash(b.bytes),text}]);
            normalized[s]=e.html.slice(0,e.editor.start)+f+e.html.slice(e.editor.end);
            const check=inspectEditorHtml(normalized[s],{sourceText:a.source,sourceByteHash:hash(a.source)}),envelope=splitEnvelope(normalized[s],a.source),
                old=a.inv[s].inventory.filter(x=>!newIds.has(x.id)),kept=check.inventory.filter(x=>!newIds.has(x.id)),added=check.inventory.filter(x=>newIds.has(x.id));
            if(!valid(check)||envelope.shellHash!==e.shellHash||envelope.fragment!==f||old.length!==kept.length||added.length!==selected.length)throw Error('Normalized branch source or inventory proof failed.');
            for(let i=0;i<old.length;i++){
                const orig=old[i],now=kept[i];if(orig.id!==now.id||orig.kind!==now.kind||orig.category!==now.category||point(orig)!==point(now)||orig.rawHash!==now.rawHash||
                    orig.semanticHash!==now.semanticHash||(orig.rawHashScope==='subtree'&&orig.subtreeHash!==now.subtreeHash))throw Error('An unrelated original record or anchor changed.');
                originalOrdinals[s].set(now.ordinal,orig);
            }
            let at=b.start;for(const [i,record] of selected.entries()){
                const actual=added[i],want=record.item;if(!atomic(actual)||actual.id!==want.id||point(actual)!==point(want)||actual.subtreeHash!==want.subtreeHash||actual.editorRange.start!==at)
                    throw Error('Explicit ordered addition placement/payload did not verify.');
                at+=record.bytes.length;
            }
        }
        const result=previewCompanion(normalized.base,normalized.left,normalized.right,{...options,traceAnnotationOrigins:true});
        if(result.status!=='verified-companion-preview')throw Error('Bounded assembly refused: '+result.reason);
        const final=inspectEditorHtml(result.companionHtml,{sourceText:a.source,sourceByteHash:hash(a.source)}),added=final.inventory.filter(x=>newIds.has(x.id));
        if(!valid(final)||result.sourceCandidate!==a.source||added.length!==selected.length||added.some((x,i)=>x.id!==selected[i].item.id||point(x)!==point(selected[i].item)||x.subtreeHash!==selected[i].item.subtreeHash))throw Error('Final ordered addition projection or inventory failed.');
        const chosenById=new Map(selected.map(x=>[x.item.id,x])),annotations=final.inventory.filter(x=>x.category==='annotation'),origins=[];
        if(!Array.isArray(result.assemblyOrigins)||result.assemblyOrigins.length!==annotations.length)throw Error('Complete construction trace unavailable.');
        for(const [i,actual] of annotations.entries()){
            const r=result.assemblyOrigins[i],chosen=chosenById.get(actual.id),side=chosen?.side??r.side,old=chosen?.item??originalOrdinals[side]?.get(r.ordinal);
            if(r.outputOrdinal!==actual.ordinal||r.payloadSha256!==actual.rawHash||!old||old.rawHash!==actual.rawHash||old.semanticHash!==actual.semanticHash||old.id!==actual.id||old.kind!==actual.kind)throw Error('Original ordered annotation trace failed.');
            origins.push({outputOrdinal:actual.ordinal,side,ordinal:old.ordinal,rule:chosen?'explicit-rich-choice':r.rule,payloadSha256:actual.rawHash});
        }
        return {...common,status:'verified-ordered-addition-preview',choiceTemplate:{...template,choose:manifest.choose},sourceCandidate:a.source,
            sourceSha256:result.sourceSha256,sourceBytes:result.sourceBytes,companionHtml:result.companionHtml,companionSha256:result.companionSha256,companionBytes:result.companionBytes,
            selections:result.selections,selectedOrder:selected.map(x=>x.item.id),omittedIds:[...newIds].filter(id=>!chosenById.has(id)),originalAnnotationOrigins:origins,
            proof:{...result.proof,exactProjection:true,exactOriginalPayloads:true,explicitOrderVerified:true,normalizedHtmlHashes:Object.fromEntries(sides.map(s=>[s,hash(normalized[s])]))},
            notice:'Inert verified candidate only; no file save, publication, or interaction with ordinary review controller.'};
    }catch(e){return {...common,status:'blocked',reason:e.message};}
}
module.exports={orderedAdditionReview};
