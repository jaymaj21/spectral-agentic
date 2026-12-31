'use strict';
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const MAX_SNAPSHOT=16*1024*1024;
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const {nativeNoteMarkup}=require('./sipNativeNote');
const {declareNoteContext}=require('./noteContextEvidence');
const {declareNoteAnchorContext}=require('./noteAnchorContext');
const {declareMediaContext,declareMediaAnchorContext,capturedMediaMarkup}=require('./mediaContextEvidence');
const {lineStarts}=require('./annotationContextReview');
const {prepareStaticSvg}=require('./sipStaticSvg');
const {prepareMediaItem,LARGER_STAGED_WAV}=require('./sipInlineMedia');
const {prepareStyledText}=require('./sipStyledText');
const {previewStaticRichBatch}=require('./sipStaticSvgPreview');
const {createSourceAnchorPlanner}=require('./sipSourceAnchors');
const {createEditorBoundaryIndex,catalogReusableReferences}=require('./semanticRichDiff');
const {planPassiveLinks,verifyPassiveLinkReceipt}=require('./sipLinkTransaction');
// Only host-computed serializable anchors reach the webview. All offsets
// belong to the same immutable, freshly authenticated snapshot.
function planNoteTransaction(source,fragment,items){
    if(items.every(x=>x.target.kind==='editor-edge'))return null;
    const planner=createSourceAnchorPlanner(source,fragment);
    const ids=new Set();
    return items.map(item=>{
        if(item.payload.id!==undefined){
            if(ids.has(item.payload.id)||planner.hasId(item.payload.id)||item.payload.id==='editor')
                throw Object.assign(Error('Note ID collision.'),{code:'BAD_TARGET'});
            ids.add(item.payload.id);
        }
        const t=item.target;
        if(t.kind==='editor-edge')return {kind:'edge',at:t.at,rawHtmlOffset:t.at==='start'?0:fragment.length};
        return planner.resolve(t);
    });
}
function expectedNoteHtml(fragment,items,ids,anchors){
    const list=items.map((item,i)=>{
        const id=ids[i];
        if(item.payload.id!==undefined&&id!==item.payload.id)throw Error('Note identity mismatch.');
        return {i,at:anchors?anchors[i].rawHtmlOffset:item.target.at==='start'?0:fragment.length,
            html:item.payload.kind==='media'?capturedMediaMarkup(prepareMediaItem(item,id).markup,item.mediaContext,item.mediaAnchorContext):item.payload.kind==='svg'?capturedMediaMarkup(prepareStaticSvg(item.payload,id).markup,item.mediaContext,item.mediaAnchorContext):
                item.payload.kind==='styled-text'?capturedMediaMarkup(prepareStyledText(item.payload,id).markup,item.mediaContext,item.mediaAnchorContext):nativeNoteMarkup(id,item.payload.text,item.noteContext,item.noteAnchorContext)};
    }).sort((a,b)=>a.at-b.at||(!anchors&&items[a.i].target.at!==items[b.i].target.at?
        (items[a.i].target.at==='start'?-1:1):a.i-b.i));
    let cursor=0,out='';
    for(const p of list){
        if(!Number.isSafeInteger(p.at)||p.at<cursor||p.at>fragment.length)throw Error('Invalid note plan.');
        out+=fragment.slice(cursor,p.at)+p.html;cursor=p.at;
    }
    return out+fragment.slice(cursor);
}
function validSnapshot(s){
    if(!s||!Number.isSafeInteger(s.epoch)||s.epoch<0||typeof s.plainText!=='string'||typeof s.editorHtml!=='string'||
        Buffer.byteLength(s.plainText,'utf8')+Buffer.byteLength(s.editorHtml,'utf8')>MAX_SNAPSHOT)
        throw Error('Invalid or oversized editor snapshot.');
    return {epoch:s.epoch,plainText:s.plainText,editorHtml:s.editorHtml};
}
// This dedicated bridge has no general message/RPC dispatch surface.
// Result messages are correlated to the individual panel, nonce and kind.
function createSipEditorBridge(webview,{timeoutMs=5000,onLateInsert=()=>{}}={}){
    const pending=new Map(),late=new Map();let disposed=false;
    function request(type,fields,signal,context){
        if(disposed||signal?.aborted||pending.size)throw Error('SIP bridge unavailable or busy.');
        const requestId=randomUUID();
        return new Promise((resolve,reject)=>{
            let timer;
            const finish=(error,result)=>{
                if(!pending.delete(requestId))return;
                clearTimeout(timer);signal?.removeEventListener('abort',onAbort);
                if(error){
                    if(type==='sipInsertNotes'){
                        // A delivered transaction can finish after the caller
                        // stops or times out. Retain only bounded local proof
                        // context, and route a late receipt to recovery.
                        if(late.size>=8)late.delete(late.keys().next().value);
                        late.set(requestId,{fields,context,expires:Date.now()+30000});
                    }
                    reject(error);
                }else resolve(result);
            };
            const onAbort=()=>finish(Error('SIP bridge aborted.'));
            pending.set(requestId,{type:type+'Result',finish});
            signal?.addEventListener('abort',onAbort,{once:true});
            timer=setTimeout(()=>finish(Error('SIP editor reply timed out.')),timeoutMs);
            Promise.resolve().then(()=>pending.has(requestId)?webview.postMessage({type,requestId,...fields}):false).then(ok=>{
                if(ok===false)finish(Error('SIP editor unavailable.'));
            },()=>finish(Error('SIP editor reply unavailable.')));
        });
    }
    return {
        snapshot:signal=>request('sipSnapshot',{},signal),
        probePreview:(fields,signal)=>request('richRefreshProbe',fields,signal),
        refreshPreview:(fields,signal)=>request('richRefreshApply',fields,signal),
        insert:(expected,items,signal,context,anchors=null)=>request('sipInsertNotes',{expected,items,anchors},signal,context),
        receive(message){
            const p=pending.get(message.requestId);
            if(!p){
                const old=late.get(message.requestId);
                if(old&&message.type==='sipInsertNotesResult'){
                    late.delete(message.requestId);
                    if(old.expires>Date.now()&&message.ok)
                        Promise.resolve().then(()=>onLateInsert(old.fields,old.context,message)).catch(()=>{});
                    return true;
                }
                return false;
            }
            if(message.type!==p.type)return false;
            p.finish(null,message);return true;
        },
        dispose(){disposed=true;for(const p of pending.values())p.finish(Error('SIP editor disposed.'));}
    };
}
function verifyNoteReceipt(before,items,reply,anchors=null){
    const s=validSnapshot(before),after=validSnapshot(reply.snapshot);
    if(!reply.ok||!Array.isArray(reply.insertedIds)||reply.insertedIds.length!==items.length||
        new Set(reply.insertedIds).size!==items.length||after.epoch<=s.epoch||after.plainText!==s.plainText)
        throw Error('Invalid note receipt.');
    const expected=expectedNoteHtml(s.editorHtml,items,reply.insertedIds,anchors);
    if(after.editorHtml!==expected)throw Error('Unexpected rich markup change.');
    if(anchors){
        const old=createEditorBoundaryIndex(s.editorHtml),updated=createEditorBoundaryIndex(expected);
        if(old.raw!==updated.raw||reply.insertedIds.some(id=>old.ids.has(id)))throw Error('Note insertion changed raw source projection or collided with an existing ID.');
    }
    return after;
}
// Local VS Code adapter. All state and mutations are serialized through
// the provider's own per-panel edit queue. No WorkspaceEdit or generic evaluator. Optional
// current-name Save uses only a fixed local provider callback.
function createSipEditorAdapter({document,identity,name,bridge,enqueueEdit,getHostState,projectSource,isCurrent,acceptSnapshot,recoverSnapshot=async()=>{},saveBoundDocument=null}){
    let prior=null;
    function live(){
        const state=getHostState(),source=document.getText(),version=document.version;
        if(!isCurrent()||!state||state.conflicted||state.plainText!==source||!Number.isSafeInteger(version))
            throw Error('Current source and rich view are not synchronized.');
        return {state,source,version,sourceHash:digest(source)};
    }
    function revision(h,s){return digest(JSON.stringify([identity,h.version,h.sourceHash,s.epoch,digest(s.editorHtml),digest(s.plainText)]));}
    function confirm(h,s){
        const current=live();
        if(current.state!==h.state||current.source!==h.source||current.version!==h.version||
            s.plainText!==projectSource(h.source))throw Error('Source or projection changed during SIP operation.');
        return {documentIdentity:identity,name,sourceHash:h.sourceHash,revision:revision(h,s)};
    }
    async function snapshot(signal){
        if(signal?.aborted)throw Error('SIP session stopped.');
        const h=live(),reply=await bridge.snapshot(signal);
        if(!reply.ok)throw Error('Cannot obtain live editor snapshot.');
        const s=validSnapshot(reply.snapshot),state=confirm(h,s);
        if(signal?.aborted)throw Error('SIP session stopped.');
        return {h,s,state};
    }
    return {
        getState({signal}){return enqueueEdit(async()=>{
            prior=await snapshot(signal);return prior.state;
        });},
        // Local native picker only. Existing SIP wire operations never
        // enumerate or retrieve authored reference data.
        getReusablePassiveReferences({signal}){return enqueueEdit(async()=>{
            const observed=await snapshot(signal);
            const catalog=catalogReusableReferences(observed.s.editorHtml,observed.s.plainText);
            confirm(observed.h,observed.s);
            if(signal?.aborted)throw Error('Local reference picker stopped.');
            prior=observed;
            return {revision:observed.state.revision,...catalog};
        });},
        ...(typeof saveBoundDocument==='function'?{
            saveCurrent({expectedRevision,signal}){return enqueueEdit(async()=>{
                if(signal?.aborted||!prior||prior.state.revision!==expectedRevision)throw Error('Save snapshot unavailable.');
                const {h,s}=prior;
                const sameRevision=()=>{
                    if(signal?.aborted)return false;
                    try{return confirm(h,s).revision===expectedRevision;}
                    catch(_){return false;}
                };
                const recheck=async()=>{
                    if(!sameRevision())return false;
                    try{return (await snapshot(signal)).state.revision===expectedRevision;}
                    catch(_){return false;}
                };
                if(!await recheck())throw Error('Save revision changed before dispatch.');
                // Same exact live projection and authoritative source.
                // Accept the requested rich draft locally, never apply
                // a general source edit or synthesize a saveAll message.
                acceptSnapshot(h.state,s);
                const result=await saveBoundDocument({state:h.state,source:h.source,snapshot:s,
                    recheck,stillCurrent:sameRevision,signal});
                if(signal?.aborted)throw Error('Save no longer authorized.');
                return result;
            });}
        }:{}),
        // Separate local-only link operation. Existing SIP session
        // adapters never call this method and cannot grant link or open
        // authority. The native operator command is its only caller.
        insertPassiveLinks({expectedRevision,items,signal}){return enqueueEdit(async()=>{
            if(signal?.aborted||!prior||prior.state.revision!==expectedRevision)throw Error('Reference source snapshot unavailable.');
            const {h,s}=prior;confirm(h,s);
            if(!Array.isArray(items)||items.length<1||items.length>128)throw Error('Invalid local passive reference batch.');
            const confirmed=items.map(x=>{
                if(x?.payload?.kind!=='link')throw Error('Expected a passive reference.');
                const id=x.payload.id??'spectral-link-'+randomBytes(16).toString('hex');
                return {target:x.target,payload:{...x.payload,id}};
            });
            let plan;
            try{plan=planPassiveLinks(h.source,s,confirmed);}catch(error){return {rejected:'BAD_TARGET'};}
            const anchors=plan.plans.map(x=>x.anchor);
            const reply=await bridge.insert(s,confirmed,signal,{kind:'passive-links',source:h.source,items:confirmed},anchors);
            const after=validSnapshot(reply.snapshot);
            if(!reply.ok){
                if(after.epoch>=s.epoch&&after.editorHtml===s.editorHtml&&after.plainText===s.plainText){
                    // A DOM attempt can increment its epoch before verified
                    // rollback. Keep the exact restored snapshot, but retire
                    // the old revision; this is a refusal, not a successful edit.
                    try{
                        const restored=confirm(h,after);
                        if(after.epoch!==s.epoch)acceptSnapshot(h.state,after);
                        prior={h,s:after,state:restored};
                        return {rejected:reply.rejected??'SOURCE_CONFLICT'};
                    }catch(error){await recoverSnapshot(h.source,after).catch(()=>{});throw error;}
                }
                await recoverSnapshot(h.source,after).catch(()=>{});throw Error('Unverified reference rejection.');
            }
            try{
                verifyPassiveLinkReceipt(h.source,s,confirmed,reply);
                const state=confirm(h,after);
                if(signal?.aborted)throw Error('Local reference action stopped.');
                acceptSnapshot(h.state,after);prior={h,s:after,state};
                return {revision:state.revision,insertedIds:reply.insertedIds};
            }catch(error){await recoverSnapshot(h.source,after).catch(()=>{});throw error;}
        });},
        insertNotes({expectedRevision,items,signal}){return enqueueEdit(async()=>{
            // Never authorize from stale cached host HTML. The last
            // authenticated fresh webview snapshot is rechecked by both ends.
            if(signal?.aborted||!prior||prior.state.revision!==expectedRevision)throw Error('Snapshot unavailable.');
            const {h,s}=prior;
            confirm(h,s);
            if(items.some(x=>!['editor-edge','source','index'].includes(x.target.kind)||
                (x.target.kind==='editor-edge'&&!['start','end'].includes(x.target.at))||
                (x.target.kind==='index'&&x.target.space!=='source')||
                !['note','svg','styled-text','media'].includes(x.payload.kind)||(x.payload.kind==='note'&&x.payload.label!==undefined&&x.payload.label!=='N')))
                return {rejected:'UNSUPPORTED_CONTENT'};
            let anchors,wireItems,confirmedItems;
            try{
                // Only the local host knows the authenticated, live source
                // text snapshot. No external request field supplies this
                // declaration. Preassign IDs so each note binding is exact.
                const used=new Set(items.map(x=>x.payload.id).filter(Boolean));
                if(Buffer.from(h.source,'utf8').toString('utf8')!==h.source)return {rejected:'SOURCE_CONFLICT'};
                confirmedItems=items.map(x=>{
                    let id=x.payload.id;
                    if(id===undefined){
                        do{id=(x.payload.kind!=='note'?'spectral-media-':'spectral-note-')+randomBytes(16).toString('hex');}while(used.has(id));
                        used.add(id);
                    }
                    return {target:x.target,payload:{...x.payload,id},
                        ...(x[LARGER_STAGED_WAV]===true?{[LARGER_STAGED_WAV]:true}:{}),
                        ...(x.payload.kind==='note'?{noteContext:declareNoteContext(h.sourceHash,id,x.payload.text)}:{})};
                });
                let plan=null;
                if(items.some(x=>x.payload.kind==='svg'||x.payload.kind==='styled-text'||x.payload.kind==='media')){
                    plan=previewStaticRichBatch(h.source,s.editorHtml,confirmedItems);
                    anchors=plan.plans.map(x=>x.anchor);
                }else anchors=planNoteTransaction(h.source,s.editorHtml,confirmedItems);
                if(anchors){
                    const starts=lineStarts(h.source);
                    confirmedItems=confirmedItems.map((x,i)=>{
                        const a=anchors[i];
                        // Editor edges and exact-raw insertions into normalized
                        // hidden gaps cannot be verified from a later ordinary
                        // semantic inventory. Capture no local claim there.
                        if(x.payload.kind!=='note'||a.kind==='edge'||!Number.isSafeInteger(a.projectionOffset))return x;
                        const captured=declareNoteAnchorContext(x.noteContext,h.source,a.utf16Offset,starts);
                        return captured?{...x,noteAnchorContext:captured}:x;
                    });
                }
                if(plan){
                    const starts=lineStarts(h.source);
                    confirmedItems=confirmedItems.map((x,i)=>{
                        if(!['svg','styled-text','media'].includes(x.payload.kind))return x;
                        const kind=x.payload.kind==='media'?(x.payload.presentation==='audio'?'wav':'png'):x.payload.kind;
                        const mediaContext=declareMediaContext(h.sourceHash,x.payload.id,kind,plan.plans[i].markup),a=anchors[i];
                        const local=a.kind!=='edge'&&Number.isSafeInteger(a.projectionOffset)?declareMediaAnchorContext(mediaContext,h.source,a.utf16Offset,starts):null;
                        return {...x,mediaContext,...(local?{mediaAnchorContext:local}:{})};
                    });
                }
                // Keep the exact existing mixed-media budget, including any
                // new declarative markup. The receipt independently checks
                // the full final raw projection and exact insertion bytes.
                if(plan&&plan.plans.reduce((n,p,i)=>n+Buffer.byteLength(confirmedItems[i].payload.kind==='note'?
                    nativeNoteMarkup(p.id,confirmedItems[i].payload.text,confirmedItems[i].noteContext,confirmedItems[i].noteAnchorContext):capturedMediaMarkup(p.markup,confirmedItems[i].mediaContext,confirmedItems[i].mediaAnchorContext),'utf8'),0)>2*1024*1024)
                    return {rejected:'LIMIT'};
                // Only trusted typed SVG trees or locally validated PNG/PCM WAV
                // descriptors cross the host/webview bridge; no arbitrary media.
                wireItems=confirmedItems.map((x,i)=>plan&&x.payload.kind==='media'?{target:x.target,payload:plan.plans[i].descriptor,mediaContext:x.mediaContext,...(x.mediaAnchorContext?{mediaAnchorContext:x.mediaAnchorContext}:{})}:plan&&x.payload.kind!=='note'?
                    {target:x.target,payload:{kind:'svg',id:x.payload.id,tree:plan.plans[i].tree},mediaContext:x.mediaContext,...(x.mediaAnchorContext?{mediaAnchorContext:x.mediaAnchorContext}:{})}:x);
            }catch(error){
                if(['BAD_TARGET','UNMAPPABLE_TARGET','UNSAFE_CONTENT','UNSUPPORTED_CONTENT','SOURCE_CONFLICT','LIMIT'].includes(error.code))return {rejected:error.code};
                throw error;
            }
            const reply=await bridge.insert(s,wireItems,signal,{source:h.source,items:confirmedItems},anchors);
            const after=validSnapshot(reply.snapshot);
            if(!reply.ok){
                if(after.epoch===s.epoch&&after.editorHtml===s.editorHtml&&after.plainText===s.plainText)
                    return {rejected:['BAD_TARGET','UNMAPPABLE_TARGET','UNSAFE_CONTENT','UNSUPPORTED_CONTENT','LIMIT'].includes(reply.rejected)?reply.rejected:'SOURCE_CONFLICT'};
                throw Error('Unverified note rejection.');
            }
            let state;
            try{
                verifyNoteReceipt(s,confirmedItems,reply,anchors);
                state=confirm(h,after);
                if(signal?.aborted)throw Error('SIP session stopped.');
                acceptSnapshot(h.state,after); // annotation only, no source write
            }catch(error){
                // Never send an uncertain note result through the general
                // source-edit path. Preserve separately, with original source.
                await recoverSnapshot(h.source,after).catch(()=>{});
                throw error;
            }
            prior={h,s:after,state};
            return {revision:state.revision,insertedIds:reply.insertedIds};
        });}
    };
}
module.exports={createSipEditorBridge,createSipEditorAdapter,nativeNoteMarkup,verifyNoteReceipt,validSnapshot,planNoteTransaction,expectedNoteHtml};
