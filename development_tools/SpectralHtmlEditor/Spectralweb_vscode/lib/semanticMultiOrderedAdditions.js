'use strict';
// Independent multiple-group ordering proof. All new groups have distinct
// authoritative source points and exact ancestor raw gaps; a local ordering
// choice for one group cannot retarget any other. Does not yet change ordinary
// merge choice manifests/UI/export. Source conflict resolution precedes this.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,compareInventories,itemView}=require('./semanticRichDiff');
const {splitEnvelope,previewCompanion}=require('./semanticCompanionEnvelope');
const {planThreeWay}=require('./semanticThreeWay');
const {replaceVerified,uniqueGap}=require('./semanticMergePreview');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const sides=['base','left','right'],optionsOrder=['left-then-right','right-then-left','left-only','right-only','omit-both'];
const point=a=>JSON.stringify([a.anchor.key,a.anchor.parentId,a.anchor.projectionStart,a.anchor.projectionEnd]);
const atomic=a=>a?.category==='annotation'&&a.rawHashScope==='subtree'&&a.id&&a.anchor.projectionStart===a.anchor.projectionEnd&&a.anchor.sourceMappingUnique===true;
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
const valid=x=>x.projectionVerified&&x.metadataMatchesFile===true&&x.inventoryConfidence==='bounded-balanced'&&!x.warnings.some(w=>w.startsWith('duplicate editor ID'));
function raw(f,a){
    const r=a.editorRange;if(!r||r.unit!=='utf16-code-unit'||r.start<0||r.end<=r.start||r.end>f.length||hash(f.slice(r.start,r.end))!==a.subtreeHash)throw Error('Exact addition raw range did not verify.');
    return f.slice(r.start,r.end);
}
function analyze(base,left,right,options){
    const source=options.baseSource;
    if(typeof source!=='string'||sides.some(s=>options[s+'Source']!==source||options[s+'SourceHash']!==hash(source)))throw Error('Review exact source bytes first.');
    const html={base,left,right},env={},inv={};
    for(const s of sides){env[s]=splitEnvelope(html[s],source);inv[s]=inspectEditorHtml(html[s],{sourceText:source,sourceByteHash:hash(source)});
        if(!valid(inv[s])||env[s].shellHash!==env.base.shellHash)throw Error('Unverified source/outer shell.');}
    const plan=planThreeWay(base,left,right,options),conflicts=plan.rich.decisions.filter(d=>d.status==='conflict');
    if(plan.rich.ambiguities.length||!conflicts.length||conflicts.length>64||conflicts.some(d=>d.type!=='competing-addition'||d.base))
        throw Error('Only bounded distinct new addition conflicts supported, without other competing rich records.');
    const points=new Map(),ids=new Set(),baseIds=new Set(inv.base.inventory.map(a=>a.id).filter(Boolean));
    for(const d of conflicts){
        const present=['left','right'].filter(s=>d[s].kind==='present');
        if(present.length!==1)throw Error('Expected one new branch record.');
        const s=present[0],a=inv[s].inventory[d[s].item.ordinal-1];
        if(!atomic(a)||baseIds.has(a.id)||ids.has(a.id))throw Error('New groups require disjoint atomic stable IDs absent from ancestor.');
        ids.add(a.id);
        const k=point(a);if(!points.has(k))points.set(k,{left:[],right:[]});
        points.get(k)[s].push(a);
    }
    if(points.size>16)throw Error('More than 16 independently ordered groups.');
    const ds=Object.fromEntries(['left','right'].map(s=>[s,compareInventories(inv.base.inventory,inv[s].inventory,{includeMatches:true})])),groups=[];
    // Strip ALL recognized colliding blocks in each branch to find gaps
    // relative to the same ancestor, not a shifted branch ordinal. Other
    // byte changes remain in the skeleton and must not fake exact gaps.
    const skeletons={};
    for(const s of ['left','right']){
        const ops=[],byPoint=new Map();
        for(const [k,g] of points){
            const items=g[s];items.sort((a,b)=>a.editorRange.start-b.editorRange.start);
            if(!items.length||items.length>16||items.some((x,i)=>i&&x.editorRange.start!==items[i-1].editorRange.end))throw Error('Each point requires contiguous groups of 1–16 records on both branches.');
            if(ds[s].ambiguous.length||items.some(a=>!ds[s].changes.some(c=>c.type==='added'&&c.after.ordinal===a.ordinal))||
                ds[s].changes.filter(c=>c.type==='added').map(c=>inv[s].inventory[c.after.ordinal-1]).some(a=>point(a)===k&&!items.some(x=>x.id===a.id)))throw Error('Unaccounted addition at a collision point.');
            const start=items[0].editorRange.start,end=items.at(-1).editorRange.end,bytes=items.map(a=>raw(env[s].fragment,a)).join('');
            if(env[s].fragment.slice(start,end)!==bytes)throw Error('Noncontiguous or unverified raw added block.');
            const op={start,end,beforeHash:hash(bytes),text:'',items,bytes,k};ops.push(op);byPoint.set(k,op);
        }
        ops.sort((a,b)=>a.start-b.start);
        const skeleton=replaceVerified(env[s].fragment,ops);
        let shift=0;for(const op of ops){op.offset=op.start-shift;shift+=op.end-op.start;}
        skeletons[s]={skeleton,byPoint};
    }
    const ancestorGaps=new Set();
    for(const [k,g] of points){
        const blocks=Object.fromEntries(['left','right'].map(s=>[s,skeletons[s].byPoint.get(k)])),gaps=['left','right'].map(s=>{
            const {skeleton}=skeletons[s],offset=blocks[s].offset;
            return skeleton===env.base.fragment?offset:uniqueGap(skeleton,env.base.fragment,offset);
        });
        if(gaps[0]===null||gaps[0]!==gaps[1]||ancestorGaps.has(gaps[0]))throw Error('Distinct group raw ancestor gaps are not uniquely proven or converge.');
        ancestorGaps.add(gaps[0]);groups.push({key:k,ancestorGap:gaps[0],blocks,items:g});
    }
    groups.sort((a,b)=>a.ancestorGap-b.ancestorGap);
    // A branch must carry groups in ancestor raw order. Otherwise
    // independent choices do not establish cross-group ordering.
    for(const s of ['left','right'])if(groups.some((g,i)=>i>0&&g.blocks[s].start<=groups[i-1].blocks[s].start))throw Error('Branch group ordering differs from common ancestor gaps.');
    const inputs=Object.fromEntries(sides.map(s=>[s,{htmlSha256:hash(html[s]),sourceSha256:hash(source)}]));
    for(const g of groups){
        g.evidence={ancestorRawGap:g.ancestorGap,left:g.items.left.map(a=>({id:a.id,subtreeSha256:a.subtreeHash})),right:g.items.right.map(a=>({id:a.id,subtreeSha256:a.subtreeHash}))};
        g.id='multi-order-'+hash(JSON.stringify({inputs,group:g.evidence}));
    }
    const binding=hash(JSON.stringify({format:'spectral-multi-ordered-addition-choice-v1',inputs,groups:groups.map(g=>({id:g.id,...g.evidence}))}));
    return {source,html,env,inv,groups,ids,inputs,binding};
}
function reviewMultiOrderedAdditions(base,left,right,options,manifest){
    let a;try{a=analyze(base,left,right,options);}catch(e){return {format:'spectral-multi-ordered-addition-review-v1',status:'blocked',reason:e.message};}
    const template={format:'spectral-multi-ordered-addition-choice-v1',bindingSha256:a.binding,choices:a.groups.map(g=>({id:g.id,choose:null}))};
    const common={format:'spectral-multi-ordered-addition-review-v1',bindingSha256:a.binding,inputFingerprints:a.inputs,groups:a.groups.map(g=>({id:g.id,...g.evidence,
        alternatives:Object.fromEntries(['left','right'].map(s=>[s,g.items[s].map(itemView)]))})),requiresReview:true,mergeReady:false};
    const selectedChoices=new Map();
    if(manifest!==undefined){
        if(!exact(manifest,['format','bindingSha256','choices'])||manifest.format!==template.format||manifest.bindingSha256!==a.binding||!Array.isArray(manifest.choices)||manifest.choices.length!==a.groups.length)throw Error('Invalid or stale ordered group choices.');
        for(const [i,c] of manifest.choices.entries()){if(!exact(c,['id','choose'])||c.id!==a.groups[i].id||![null,...optionsOrder].includes(c.choose))throw Error('Unknown, duplicate or reordered group choice.');selectedChoices.set(c.id,c.choose);}
    }
    const choiceTemplate={...template,choices:template.choices.map(c=>({...c,choose:selectedChoices.get(c.id)??null}))};
    if(choiceTemplate.choices.some(c=>c.choose===null))return {...common,status:'needs-order-choices',choiceTemplate};
    try{
        const orderMap={'left-then-right':['left','right'],'right-then-left':['right','left'],'left-only':['left'],'right-only':['right'],'omit-both':[]},selectedById=new Map(),decisions=[];
        for(const g of a.groups){
            const choose=selectedChoices.get(g.id);g.selected=orderMap[choose].flatMap(s=>g.items[s].map(item=>({side:s,item,bytes:raw(a.env[s].fragment,item)})));
            g.text=g.selected.map(x=>x.bytes).join('');for(const x of g.selected)selectedById.set(x.item.id,x);
            decisions.push({id:g.id,choice:choose,ancestorRawGap:g.ancestorGap,selectedOrder:g.selected.map(x=>x.item.id),omittedIds:[...g.items.left,...g.items.right].map(x=>x.id).filter(id=>!g.selected.some(y=>y.item.id===id))});
        }
        const normalized={base:a.html.base},orig={base:new Map(a.inv.base.inventory.map(x=>[x.ordinal,x])),left:new Map(),right:new Map()};
        for(const s of ['left','right']){
            const edits=a.groups.map(g=>({...g.blocks[s],text:g.text})),e=a.env[s],f=replaceVerified(e.fragment,edits);
            normalized[s]=e.html.slice(0,e.editor.start)+f+e.html.slice(e.editor.end);
            const check=inspectEditorHtml(normalized[s],{sourceText:a.source,sourceByteHash:hash(a.source)}),env=splitEnvelope(normalized[s],a.source),
                old=a.inv[s].inventory.filter(x=>!a.ids.has(x.id)),kept=check.inventory.filter(x=>!a.ids.has(x.id)),added=check.inventory.filter(x=>a.ids.has(x.id));
            if(!valid(check)||env.shellHash!==e.shellHash||env.fragment!==f||old.length!==kept.length||added.length!==selectedById.size)throw Error('Normalized group inventory proof failed.');
            for(const [i,v] of kept.entries()){
                const x=old[i];if(x.id!==v.id||x.kind!==v.kind||x.category!==v.category||point(x)!==point(v)||x.rawHash!==v.rawHash||x.semanticHash!==v.semanticHash||(x.rawHashScope==='subtree'&&x.subtreeHash!==v.subtreeHash))throw Error('Unrelated retained record changed.');
                orig[s].set(v.ordinal,x);
            }
            let index=0,shift=0;
            for(const g of a.groups){
                let pos=g.blocks[s].start+shift;
                for(const x of g.selected){const v=added[index++];if(!atomic(v)||v.id!==x.item.id||point(v)!==point(x.item)||v.subtreeHash!==x.item.subtreeHash||v.editorRange.start!==pos)throw Error('Verified normalized group payload/order/placement failed.');pos+=x.bytes.length;}
                shift+=g.text.length-(g.blocks[s].end-g.blocks[s].start);
            }
        }
        const r=previewCompanion(normalized.base,normalized.left,normalized.right,{...options,traceAnnotationOrigins:true});
        if(r.status!=='verified-companion-preview')throw Error('Bounded merge assembly refused: '+r.reason);
        const final=inspectEditorHtml(r.companionHtml,{sourceText:a.source,sourceByteHash:hash(a.source)}),actual=final.inventory.filter(x=>a.ids.has(x.id)),expected=a.groups.flatMap(g=>g.selected);
        if(!valid(final)||r.sourceCandidate!==a.source||actual.length!==expected.length||actual.some((v,i)=>v.id!==expected[i].item.id||v.subtreeHash!==expected[i].item.subtreeHash||point(v)!==point(expected[i].item)))throw Error('Final multi-group projection or ordering failed.');
        const annotations=final.inventory.filter(x=>x.category==='annotation'),origins=[];
        if(!Array.isArray(r.assemblyOrigins)||r.assemblyOrigins.length!==annotations.length)throw Error('Complete annotation construction trace required.');
        for(const [i,v] of annotations.entries()){
            const route=r.assemblyOrigins[i],chosen=selectedById.get(v.id),side=chosen?.side??route.side,old=chosen?.item??orig[side]?.get(route.ordinal);
            if(route.outputOrdinal!==v.ordinal||route.payloadSha256!==v.rawHash||!old||old.rawHash!==v.rawHash||old.id!==v.id||old.kind!==v.kind||old.semanticHash!==v.semanticHash)throw Error('Original annotation trace failed.');
            origins.push({outputOrdinal:v.ordinal,side,ordinal:old.ordinal,rule:chosen?'explicit-rich-choice':route.rule,payloadSha256:v.rawHash});
        }
        return {...common,status:'verified-multi-ordered-addition-preview',choiceTemplate,decisions,sourceCandidate:a.source,companionHtml:r.companionHtml,sourceSha256:r.sourceSha256,sourceBytes:r.sourceBytes,companionSha256:r.companionSha256,companionBytes:r.companionBytes,selections:r.selections,originalAnnotationOrigins:origins,
            proof:{...r.proof,exactProjection:true,explicitGroupOrderVerified:true,groupCount:a.groups.length,normalizedHtmlHashes:Object.fromEntries(sides.map(s=>[s,hash(normalized[s])]))},
            notice:'Inert preview; no original writes, publication or live authority.'};
    }catch(e){return {...common,status:'blocked',reason:e.message};}
}
module.exports={reviewMultiOrderedAdditions};
