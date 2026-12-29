'use strict';

// Deliberately bounded merge construction: one branch already contains the
// proposed source. The other may replace, add or remove independently edited atomic rich
// fragments, but every byte of that branch's editor delta must be explained.
const {createHash}=require('node:crypto');
const {extractEditorInnerHtml}=require('./spectralwebCore');
const {inspectEditorHtml,compareInventories}=require('./semanticRichDiff');
const {planThreeWay}=require('./semanticThreeWay');
const {reversibleLiteralRebase}=require('./literalSourceRebase');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const blocked=(code,reason)=>({status:'blocked',code,reason,editorFragment:null,requiresReview:true,mergeReady:false});
const point=a=>JSON.stringify([a.anchor.parentId,a.anchor.projectionStart,a.anchor.projectionEnd]);
function sliceVerified(fragment,item){
    const r=item.editorRange;
    if(!r||r.start<0||r.end>fragment.length||r.start>=r.end||r.unit!=='utf16-code-unit')throw Error('invalid fragment range');
    const raw=fragment.slice(r.start,r.end);
    if(hash(raw)!==item.subtreeHash)throw Error('fragment digest mismatch');
    return raw;
}
function replaceVerified(fragment,ops){
    const edits=[...ops].sort((a,b)=>a.start-b.start||a.end-b.end);
    let cursor=0,result='',prev=null;
    for(const e of edits){
        if(e.start<cursor||e.end<e.start||e.end>fragment.length||
           (prev&&e.start===prev.start))throw Error('overlapping or invalid fragment edits');
        if(hash(fragment.slice(e.start,e.end))!==e.beforeHash)throw Error('replacement origin digest mismatch');
        result+=fragment.slice(cursor,e.start)+e.text;cursor=e.end;prev=e;
    }
    return result+fragment.slice(cursor);
}
function correspondence(base,other){
    if(base.editorHash===other.editorHash)return {
        map:new Map(base.inventory.map(a=>[a.ordinal,{item:other.inventory[a.ordinal-1],match:{method:'identical-fragment'}}])),
        diff:{changes:[],ambiguous:[]}};
    const diff=compareInventories(base.inventory,other.inventory,{includeMatches:true});
    return {diff,map:new Map(diff.matches.map(p=>[p.leftOrdinal,{item:other.inventory[p.rightOrdinal-1],match:p}]))};
}
const atomic=a=>a?.category==='annotation'&&a.rawHashScope==='subtree'&&a.anchor.projectionStart===a.anchor.projectionEnd;
// Map a gap of the skeleton (base after donor replacements/removals) to
// the ancestor. Refuse the inside/boundary of any modified interval: a
// human must decide attachment affinity there.
function ancestorGap(offset,ops){
    let delta=0;
    for(const e of [...ops].sort((a,b)=>a.start-b.start)){
        const start=e.start+delta,end=start+e.text.length;
        if(offset>=start&&offset<=end)return null;
        if(offset<start)break;
        delta+=e.text.length-(e.end-e.start);
    }
    return offset-delta;
}
function uniqueGap(base,carrier,offset){
    // Exact, uniquely occurring two-sided context, including end-of-file
    // affinity. No nearest line or arbitrary first match.
    for(const n of [8,16,32,64,128,256]){
        const begin=Math.max(0,offset-n),end=Math.min(base.length,offset+n);
        const context=base.slice(begin,end);
        if(!context)continue;
        function locate(text){
            const first=text.indexOf(context);
            if(first<0||text.indexOf(context,first+1)>=0)return null;
            if(begin===0&&first!==0)return null;
            if(end===base.length&&first+context.length!==text.length)return null;
            return first+offset-begin;
        }
        if(locate(base)!==offset)continue;
        const c=locate(carrier);
        if(c!==null)return c;
    }
    return null;
}
function outputStart(offset,ops){
    let delta=0;
    for(const e of ops)if(e.start<offset)delta+=e.text.length-(e.end-e.start);
    return offset+delta;
}
function attempt(B,C,D,source,carrierName,donorName,traceAnnotationOrigins=false){
    if(D.authority!==B.authority)return blocked('donor-source-changed','the donor branch must leave base source bytes unchanged');
    if(C.authority!==source.text)return blocked('carrier-source-mismatch','the carrier branch must already contain the exact source candidate');
    const base=B.fragment,carrier=C.fragment,donor=D.fragment;
    if([base,carrier,donor].some(x=>Buffer.from(x,'utf8').toString('utf8')!==x))
        return blocked('unsupported-encoding','editor fragment is not losslessly UTF-8 representable');
    const bm=correspondence(B,D),cm=correspondence(B,C);
    if(bm.diff.ambiguous.length||cm.diff.ambiguous.length)return blocked('ambiguous-identity','one or more base identities are ambiguous');
    // A whole raw replay of the donor is stronger than assuming that the
    // diff inventory accounts for all edits. Any wrapper, comment, hidden
    // whitespace, br serialization, or reorder not accounted for by
    // independently verified atomic edits causes refusal.
    const donorOps=[],carrierOps=[],selections=[],additions=[];
    const changed=bm.diff.changes.filter(x=>x.type!=='context-changed-review');
    if(changed.length>128)return blocked('assembly-budget','more than 128 changed donor records require a separate review');
    for(const change of changed){
        if(change.type==='added'){
            const d=D.inventory[change.after.ordinal-1];
            if(!atomic(d)||!d.id||B.inventory.some(a=>a.id===d.id))
                return blocked('unsupported-addition','new annotation must be atomic with a unique new stable ID');
            additions.push(d);continue;
        }
        if(change.type==='removed'){
            const a=B.inventory[change.before.ordinal-1];
            if(!atomic(a)||!a.id)return blocked('unsupported-removal','removed annotation must be atomic with a stable ID');
            const raw=sliceVerified(base,a);
            donorOps.push({start:a.editorRange.start,end:a.editorRange.end,beforeHash:hash(raw),text:''});
            const c=cm.map.get(a.ordinal);
            if(!c){
                if(C.inventory.some(x=>x.id===a.id)||!cm.diff.changes.some(x=>x.type==='removed'&&x.before.ordinal===a.ordinal))
                    return blocked('missing-carrier-removal-identity','removed record is not unambiguously absent from carrier');
                selections.push({baseOrdinal:a.ordinal,kind:a.kind,id:a.id,action:'already-removed',beforeHash:a.subtreeHash,afterHash:null,anchorReview:false});
                continue;
            }
            const old=c.item;
            if(!atomic(old)||old.id!==a.id||old.subtreeHash!==a.subtreeHash||c.match.orderChanged||c.match.anchorChanged||c.match.contextChanged)
                return blocked('removal-versus-carrier-change','carrier record content or context changed; deletion needs a choice');
            const bytes=sliceVerified(carrier,old);
            carrierOps.push({start:old.editorRange.start,end:old.editorRange.end,beforeHash:hash(bytes),text:'',ordinal:old.ordinal,remove:true});
            selections.push({baseOrdinal:a.ordinal,carrierOrdinal:old.ordinal,kind:a.kind,id:a.id,action:'removed',beforeHash:old.subtreeHash,afterHash:null,anchorReview:false});
            continue;
        }
        if(!change.before||!change.after)return blocked('unsupported-change','donor has an unsupported rich record change');
        const a=B.inventory[change.before.ordinal-1],d=D.inventory[change.after.ordinal-1];
        if(!atomic(a)||!atomic(d)||a.kind!==d.kind||a.id!==d.id||
           point(a)!==point(d)||change.anchorChanged||change.orderChanged||change.contextChanged)
            return blocked('unsupported-donor-change','donor changes non-atomic markup, identity, order or placement');
        if(a.rawHash===d.rawHash)continue;
        const rawBase=sliceVerified(base,a),rawDonor=sliceVerified(donor,d);
        donorOps.push({start:a.editorRange.start,end:a.editorRange.end,beforeHash:hash(rawBase),text:rawDonor});
        const c=cm.map.get(a.ordinal);
        if(!c||!atomic(c.item)||a.kind!==c.item.kind||a.id!==c.item.id)
            return blocked('missing-carrier-identity','the donor record has no retained atomic carrier correspondence');
        // For anonymous records require a unique exact carrier payload or
        // a unique exact ancestor/content anchor match. Do not transplant
        // merely because the line text or a weak position matched.
        const old=c.item;
        if(!a.id&&old.subtreeHash!==a.subtreeHash&&old.subtreeHash!==d.subtreeHash)
            return blocked('weak-carrier-identity','anonymous carrier payload is no longer exact');
        if(c.match.orderChanged)return blocked('carrier-order-changed','the carrier reordered the affected annotation');
        if(old.subtreeHash===d.subtreeHash){
            selections.push({baseOrdinal:a.ordinal,carrierOrdinal:old.ordinal,kind:a.kind,id:a.id,action:'already-present',
                beforeHash:old.subtreeHash,afterHash:d.subtreeHash,anchorReview:!!(c.match.anchorChanged||c.match.contextChanged)});
            continue;
        }
        if(old.subtreeHash!==a.subtreeHash)return blocked('competing-carrier-content','carrier has a different payload for this donor record');
        const bytes=sliceVerified(carrier,old);
        carrierOps.push({start:old.editorRange.start,end:old.editorRange.end,beforeHash:hash(bytes),text:rawDonor,ordinal:old.ordinal,newItem:d});
        selections.push({baseOrdinal:a.ordinal,carrierOrdinal:old.ordinal,kind:a.kind,id:a.id,action:'transplanted',
            beforeHash:old.subtreeHash,afterHash:d.subtreeHash,anchorReview:!!(c.match.anchorChanged||c.match.contextChanged)});
    }
    // Remove the new atomic spans from donor and verify its resulting
    // skeleton byte-for-byte against base with all known edits applied.
    // This also gives exact insertion gaps independent of HTML diff guesses.
    if(additions.length>32)return blocked('assembly-budget','more than 32 new donor annotations require a separate review');
    additions.sort((a,b)=>a.editorRange.start-b.editorRange.start);
    const stripOps=[],groups=new Map();
    let removed=0;
    for(const d of additions){
        const raw=sliceVerified(donor,d),offset=d.editorRange.start-removed;
        stripOps.push({start:d.editorRange.start,end:d.editorRange.end,beforeHash:hash(raw),text:''});
        if(!groups.has(offset))groups.set(offset,[]);
        groups.get(offset).push({item:d,raw});
        removed+=d.editorRange.end-d.editorRange.start;
    }
    const skeleton=replaceVerified(base,donorOps);
    if(replaceVerified(donor,stripOps)!==skeleton)return blocked('unexplained-donor-bytes','exact donor replay does not account for every editor byte');
    const inserted=[];
    for(const [gap,group] of groups){
        const bpos=ancestorGap(gap,donorOps);
        if(bpos===null)return blocked('ambiguous-insertion-affinity','new annotation touches a changed donor fragment boundary');
        const present=group.map(({item:d})=>C.inventory.find(x=>x.id===d.id));
        if(present.some(Boolean)){
            if(!present.every((x,i)=>x&&atomic(x)&&x.subtreeHash===group[i].item.subtreeHash&&x.anchor.key===group[i].item.anchor.key)||
                present.some((x,i)=>i&&present[i-1].editorRange.end!==x.editorRange.start))
                return blocked('competing-carrier-addition','part of the new annotation group already exists differently');
            for(const x of present)selections.push({kind:x.kind,id:x.id,carrierOrdinal:x.ordinal,action:'already-present-addition',beforeHash:x.subtreeHash,afterHash:x.subtreeHash,anchorReview:false});
            continue;
        }
        const cpos=uniqueGap(base,carrier,bpos);
        if(cpos===null)return blocked('unverified-insertion-gap','new annotation lacks a unique exact raw carrier gap');
        if(carrierOps.some(e=>cpos>=e.start&&cpos<=e.end))return blocked('overlapping-insertion-gap','new annotation touches another carrier replacement');
        const text=group.map(x=>x.raw).join('');
        carrierOps.push({start:cpos,end:cpos,beforeHash:hash(''),text,insert:true});
        let shift=0;
        for(const {item:d,raw} of group){
            inserted.push({offset:cpos,shift,item:d});shift+=raw.length;
            selections.push({kind:d.kind,id:d.id,action:'inserted',beforeHash:null,afterHash:d.subtreeHash,anchorReview:true});
        }
    }
    const candidate=replaceVerified(carrier,carrierOps);
    // Parse as inert data in the same framing convention. Verify exact
    // extraction and every inventory record, not only projection.
    const wrapped='<html><body><div id="editor" data-source-file="preview">\n'+candidate+'\n</div></body></html>';
    if(extractEditorInnerHtml(wrapped)!==candidate)return blocked('framing-mismatch','candidate extraction changed the editor fragment');
    const check=inspectEditorHtml(wrapped,{sourceText:source.text,sourceByteHash:source.sha256});
    if(!check.projectionVerified||check.inventoryConfidence!=='bounded-balanced'||check.inventory.length!==C.inventory.length-carrierOps.filter(x=>x.remove).length+inserted.length||
       check.warnings.some(w=>w.startsWith('duplicate editor ID')))
        return blocked('candidate-verification-failed','candidate projection, inventory or unique IDs did not verify');
    const replacements=new Map(carrierOps.filter(x=>!x.insert).map(x=>[x.ordinal,x]));
    const newIds=new Set(inserted.map(x=>x.item.id));
    const retained=check.inventory.filter(x=>!newIds.has(x.id));
    const expected=C.inventory.filter(x=>!replacements.get(x.ordinal)?.remove);
    if(retained.length!==expected.length)return blocked('candidate-record-mismatch','candidate lost an unintended inventory record');
    const assemblyOrigins=[];
    for(let i=0;i<expected.length;i++){
        const old=expected[i],actual=retained[i],wanted=replacements.get(old.ordinal)?.newItem||old;
        if(old.kind!==actual.kind||old.id!==actual.id||old.category!==actual.category||
           point(old)!==point(actual)||old.anchor.key!==actual.anchor.key||
           wanted.rawHash!==actual.rawHash||wanted.semanticHash!==actual.semanticHash)
            return blocked('candidate-record-mismatch','verified candidate changed an unintended record or anchor');
        if(wanted.rawHashScope==='subtree'&&wanted.subtreeHash!==actual.subtreeHash)
            return blocked('candidate-subtree-mismatch','verified candidate changed an unintended atomic subtree');
        if(traceAnnotationOrigins&&actual.category==='annotation'){
            const replacement=replacements.get(old.ordinal)?.newItem;
            assemblyOrigins.push({outputOrdinal:actual.ordinal,side:replacement?donorName:carrierName,
                ordinal:wanted.ordinal,rule:replacement?'donor-replacement':'carrier-retained',payloadSha256:actual.rawHash});
        }
    }
    for(const {offset,shift,item} of inserted){
        const actual=check.inventory.find(x=>x.id===item.id);
        if(!actual||!atomic(actual)||actual.kind!==item.kind||actual.subtreeHash!==item.subtreeHash||
            actual.anchor.key!==item.anchor.key||actual.editorRange.start!==outputStart(offset,carrierOps)+shift)
            return blocked('candidate-insertion-mismatch','new annotation did not retain its exact subtree and proven anchor');
        if(traceAnnotationOrigins)assemblyOrigins.push({outputOrdinal:actual.ordinal,side:donorName,
            ordinal:item.ordinal,rule:'donor-insertion',payloadSha256:actual.rawHash});
    }
    return {status:'verified-preview',carrier:carrierName,donor:donorName,editorFragment:candidate,editorSha256:hash(candidate),
        editorBytes:Buffer.byteLength(candidate,'utf8'),sourceSha256:source.sha256,sourceBytes:source.bytes,
        proof:{donorReplayExact:true,carrierOutsideSelectedFragmentsUnchanged:true,projectionVerified:true,
            inventoryRecords:check.inventory.length,selected:selections.length,transplanted:carrierOps.filter(x=>!x.insert&&!x.remove).length,
            inserted:inserted.length,removed:carrierOps.filter(x=>x.remove).length},
        selections,...(traceAnnotationOrigins?{assemblyOrigins:assemblyOrigins.sort((a,b)=>a.outputOrdinal-b.outputOrdinal)}:{}),requiresReview:true,mergeReady:false,
        notice:'Inert editor-div fragment only. Not a complete HTML companion or a sanitizer. Review context and original inputs; no files modified.'};
}
function previewThreeWay(baseHtml,leftHtml,rightHtml,options={}){
    const plan=planThreeWay(baseHtml,leftHtml,rightHtml,options);
    if(plan.status==='conflict'||plan.status==='unavailable')return blocked('plan-conflict-or-unavailable','resolve the three-way plan conflicts or analysis failures first');
    if(!plan.source.candidate)return blocked('unverified-source','three actual verified source files and a source candidate are required');
    if(!plan.rich.projectionsVerified||Object.values(plan.inputs).some(x=>x.warnings.some(w=>w.startsWith('duplicate editor ID'))))
        return blocked('unverified-rich-input','all three editor projections, metadata and IDs must verify');
    const prepare=(html,side)=>({...inspectEditorHtml(html,{sourceText:options[side+'Source'],sourceByteHash:options[side+'SourceHash']}),fragment:extractEditorInnerHtml(html)});
    const B=prepare(baseHtml,'base'),L=prepare(leftHtml,'left'),R=prepare(rightHtml,'right');
    const choices=[[L,R,'left','right'],[R,L,'right','left']];
    const refusals=[];
    for(const [C,D,c,d] of choices){
        try{
            const p=attempt(B,C,D,plan.source.candidate,c,d,options.traceAnnotationOrigins===true);
            if(p.status==='verified-preview')return p;
            refusals.push({carrier:c,code:p.code,reason:p.reason});
        }catch(e){refusals.push({carrier:c,code:'verification-error',reason:e.message});}
    }
    // When both branches independently change source, align all three
    // editor fragments to the exact composed source before applying the
    // same atomic proof. Each rebase must round-trip to its original raw
    // bytes, retain every inventory payload and touch only literal text.
    if(L.authority!==B.authority&&R.authority!==B.authority){
        try{
            const source=plan.source.candidate;
            const rb=reversibleLiteralRebase(B,source.text),rl=reversibleLiteralRebase(L,source.text),rr=reversibleLiteralRebase(R,source.text);
            for(const [C,D,c,d] of [[rl.value,rr.value,'left','right'],[rr.value,rl.value,'right','left']]){
                const p=attempt(rb.value,C,D,source,c,d,options.traceAnnotationOrigins===true);
                if(p.status==='verified-preview'){
                    for(const selection of p.selections)selection.anchorReview=true;
                    return {...p,sourceCandidate:source.text,
                        proof:{...p.proof,carrierOutsideSelectedFragmentsUnchanged:false,
                            rebasedCarrierOutsideSelectedFragmentsUnchanged:true,literalSourceRebaseReversible:true},
                        sourceRebase:{base:rb.edits,left:rl.edits,right:rr.edits},
                        notice:'Composed source and inert editor fragment only. All literal rebases reversed to exact input bytes; review source and all annotation context. No files modified.'};
                }
                refusals.push({carrier:'rebased-'+c,code:p.code,reason:p.reason});
            }
        }catch(e){refusals.push({carrier:'rebased',code:'literal-rebase-refused',reason:e.message});}
    }
    return {...blocked('no-safe-assembly','neither branch can serve as a proven carrier for the bounded preview'),refusals};
}
module.exports={previewThreeWay,replaceVerified,uniqueGap};
