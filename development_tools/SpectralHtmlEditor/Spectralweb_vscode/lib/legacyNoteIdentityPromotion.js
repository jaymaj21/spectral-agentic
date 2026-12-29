'use strict';
// Explicit, inert ancestry preparation: assign stable IDs to old native
// anonymous notes in one exact snapshot before diverging branches. Never
// silently change existing editor content or guess identity across edits.
// Deterministic domain-separated IDs for exact same ancestor bytes only.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,createEditorBoundaryIndex,legacyNoteIdentityOpening}=require('./semanticRichDiff');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {replaceVerified}=require('./semanticMergePreview');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
const valid=x=>x.projectionVerified&&x.metadataMatchesFile===true&&x.inventoryConfidence==='bounded-balanced'&&!x.warnings.some(w=>w.startsWith('duplicate editor ID'));
const anchor=x=>JSON.stringify([x.anchor.key,x.anchor.contextKey,x.anchor.parentId,x.anchor.projectionStart,x.anchor.projectionEnd]);
function analyze(html,source,sourceSha256){
    if(typeof html!=='string'||typeof source!=='string'||Buffer.from(html,'utf8').toString('utf8')!==html||Buffer.from(source,'utf8').toString('utf8')!==source||hash(source)!==sourceSha256)
        throw Error('Exact original UTF-8 source and companion required.');
    const env=splitEnvelope(html,source),inventory=inspectEditorHtml(html,{sourceText:source,sourceByteHash:sourceSha256});
    if(!valid(inventory))throw Error('Original source projection/metadata/inventory not verified.');
    const used=createEditorBoundaryIndex(env.fragment).ids; // includes hidden descendant IDs
    const htmlSha256=hash(html),records=[],uneligible=[];
    for(const a of inventory.inventory){
        if(a.kind!=='note'||a.id!==null)continue;
        if(a.category!=='annotation'||a.rawHashScope!=='subtree'||a.anchor.projectionStart!==a.anchor.projectionEnd){uneligible.push(a.ordinal);continue;}
        const range=a.editorRange,raw=env.fragment.slice(range.start,range.end),tag=legacyNoteIdentityOpening(raw);
        if(!tag||hash(raw)!==a.subtreeHash){uneligible.push(a.ordinal);continue;}
        let id=null;
        for(let i=0;i<32;i++){
            const candidate='spectral-note-'+hash(JSON.stringify(['spectral-note-identity-promotion-v1',sourceSha256,htmlSha256,a.ordinal,a.subtreeHash,anchor(a),i])).slice(0,32);
            if(!used.has(candidate)){id=candidate;used.add(id);break;}
        }
        if(!id)throw Error('Could not allocate unique stable note identity.');
        records.push({ordinal:a.ordinal,proposedId:id,subtreeSha256:a.subtreeHash,payloadSha256:tag.payloadSha256,
            sourceLine:a.anchor.line,notePreview:String(a.notePreview??'').slice(0,240),sourceMappingUnique:a.anchor.sourceMappingUnique===true,offset:range.start+tag.insertOffset});
        if(records.length>512)throw Error('Too many legacy notes for one promotion preview.');
    }
    const publicRecords=records.map(({offset,...r})=>r),binding=hash(JSON.stringify({format:'spectral-note-identity-promotion-v1',sourceSha256,htmlSha256,records:publicRecords}));
    return {env,inventory,records,publicRecords,uneligible,binding,sourceSha256,htmlSha256};
}
function reviewLegacyNoteIdentity(html,source,sourceSha256,manifest){
    let a;try{a=analyze(html,source,sourceSha256);}catch(e){return {format:'spectral-note-identity-review-v1',status:'blocked',reason:e.message};}
    const template={format:'spectral-note-identity-promotion-v1',bindingSha256:a.binding,choices:a.records.map(r=>({ordinal:r.ordinal,assign:false}))};
    const common={format:'spectral-note-identity-review-v1',bindingSha256:a.binding,sourceSha256:a.sourceSha256,originalCompanionSha256:a.htmlSha256,
        candidates:a.publicRecords,skippedAnonymousOrdinals:a.uneligible,notice:'Explicit identity preparation of one exact ancestor snapshot only. IDs do not establish identity across already diverged snapshots. No file or live editor writes.'};
    if(manifest===undefined)return {...common,status:a.records.length?'needs-identity-promotion-choice':'no-eligible-anonymous-notes',choiceTemplate:template};
    if(!exact(manifest,['format','bindingSha256','choices'])||manifest.format!==template.format||manifest.bindingSha256!==a.binding||!Array.isArray(manifest.choices)||manifest.choices.length!==a.records.length)
        throw Error('Stable identity promotion manifest is invalid or stale.');
    for(const [i,c] of manifest.choices.entries())if(!exact(c,['ordinal','assign'])||c.ordinal!==a.records[i].ordinal||typeof c.assign!=='boolean')throw Error('Unknown, duplicate, reordered or invalid note promotion choice.');
    const selected=a.records.filter((r,i)=>manifest.choices[i].assign),ops=selected.map(r=>({start:r.offset,end:r.offset,beforeHash:hash(''),text:' id="'+r.proposedId+'"'}));
    try{
        const f=replaceVerified(a.env.fragment,ops),out=html.slice(0,a.env.editor.start)+f+html.slice(a.env.editor.end),
            after=splitEnvelope(out,source),inv=inspectEditorHtml(out,{sourceText:source,sourceByteHash:sourceSha256}),old=a.inventory.inventory,selectedMap=new Map(selected.map(r=>[r.ordinal,r]));
        if(!valid(inv)||after.shellHash!==a.env.shellHash||after.fragment!==f||inv.inventory.length!==old.length)throw Error('Promoted exact source/editor inventory did not verify.');
        for(let i=0;i<old.length;i++){
            const x=old[i],y=inv.inventory[i],r=selectedMap.get(x.ordinal);
            if(x.kind!==y.kind||x.category!==y.category||anchor(x)!==anchor(y))throw Error('Promotion changed an annotation placement or inventory kind.');
            if(r){
                const raw=f.slice(y.editorRange.start,y.editorRange.end),expected=' id="'+r.proposedId+'"',offset=r.offset-x.editorRange.start;
                if(y.id!==r.proposedId||raw.slice(offset,offset+expected.length)!==expected||hash(raw.slice(0,offset)+raw.slice(offset+expected.length))!==x.subtreeHash||y.notePreview!==x.notePreview)
                    throw Error('Promoted note changed beyond its exact ID attribute.');
            }else if(x.id!==y.id||x.rawHash!==y.rawHash||x.semanticHash!==y.semanticHash||(x.rawHashScope==="subtree"&&x.subtreeHash!==y.subtreeHash))throw Error('Unselected annotation or editor record changed.');
        }
        let shift=0;const inverse=ops.map(op=>{const start=op.start+shift;shift+=op.text.length;return {start,end:start+op.text.length,beforeHash:hash(op.text),text:''};});
        if(replaceVerified(f,inverse)!==a.env.fragment)throw Error('Exact inverse of promotion failed.');
        return {...common,status:'verified-identity-promotion-preview',choiceTemplate:manifest,assigned:selected.map(({offset,...r})=>r),sourceCandidate:source,sourceSha256,
            companionHtml:out,companionSha256:hash(out),proof:{exactSource:true,exactNonIdBytes:true,exactInverse:true,originalInventoryCount:old.length,assignedCount:selected.length},
            notice:'Inert exact companion preview only; explicit separate save/export is not authorized.'};
    }catch(e){return {...common,status:'blocked',reason:e.message};}
}
module.exports={reviewLegacyNoteIdentity};
