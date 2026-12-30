'use strict';
const {randomBytes,timingSafeEqual,createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {MAX_BYTES:MAX_INLINE_PNG}=require('../media/sipInlinePng');
const {createAssetStore,MAX_SESSION_BYTES,MAX_ASSET_BYTES}=require('./sipAssetStore');
const {LARGER_STAGED_WAV}=require('./sipInlineMedia');
const stageOps=new Set(['asset.begin','asset.chunk','asset.seal']);
const {parseRequest,canonical,isResponse,ProtocolError,MAX_FRAME_BYTES}=require('./sipProtocol');
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s)&&!/[\r\n]/.test(s);
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)&&s.length===64;
const error=(id,op,code,message,extra={})=>({v:1,id,op,ok:false,error:{code,message,retryable:false,...extra}});
const success=(r,result)=>({v:1,id:r.id,op:r.op,ok:true,result});
const digest=r=>createHash('sha256').update(canonical(r)).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
const identifier=()=>randomBytes(16).toString('hex');
// Local-only session creation. A caller cannot choose or extend grants,
// token, expiration, document or adapter over the network. The typed
// rich-only subset and optional bounded staging are locally granted; raw
// HTML, source mutation and inspection remain unimplemented. Save is
// separately granted and only the fixed local adapter can perform it.
async function createNoteSession(adapter,{positionKinds=['editor-edge'],indexSpaces=[],allowSave=false,allowSvg=false,allowStyledText=false,allowPng=false,allowWav=false,allowStage=false,allowPassiveLinksOnly=false,now=()=>performance.now(),idleMs=10*60*1000,lifetimeMs=60*60*1000,maxRequests=512}={}){
    if(typeof adapter?.getState!=='function'||typeof adapter?.insertNotes!=='function')
        throw Error('A local transactional note adapter is required.');
    if(typeof allowSave!=='boolean'||allowSave&&typeof adapter.saveCurrent!=='function')throw Error('Invalid local Save capability.');
    if(typeof allowPassiveLinksOnly!=='boolean'||allowPassiveLinksOnly&&(
        typeof adapter.insertPassiveLinks!=='function'||allowSave||allowSvg||allowStyledText||allowPng||allowWav||allowStage))
        throw Error('Passive reference sessions need an explicit separate insert-only local adapter.');

    if(typeof allowSvg!=='boolean')throw Error('Invalid local SVG capability.');
    if(typeof allowStyledText!=='boolean'||allowStyledText&&!allowSvg)throw Error('Invalid local styled explanation capability.');
    if(typeof allowPng!=='boolean'||allowPng&&!allowStyledText)throw Error('Invalid local inline PNG capability.');
    if(typeof allowWav!=='boolean'||allowWav&&!allowPng)throw Error('Invalid local inline WAV capability.');
    if(typeof allowStage!=='boolean'||allowStage&&!allowWav)throw Error('Invalid local staged media capability.');
    const assetStore=allowStage?createAssetStore({now}):null;
    const payloadKinds=Object.freeze(allowPassiveLinksOnly?['link']:allowPng?['note','svg','styled-text','media']:allowStyledText?['note','svg','styled-text']:allowSvg?['note','svg']:['note']);
    const allowedTargets=new Set(['editor-edge','index','source','source-byte','element','point','rich-text']);
    if(!Array.isArray(positionKinds)||!positionKinds.length||positionKinds.some(x=>!allowedTargets.has(x))||
       new Set(positionKinds).size!==positionKinds.length||!Array.isArray(indexSpaces)||
       indexSpaces.some(x=>x!=='source')||new Set(indexSpaces).size!==indexSpaces.length||
       (positionKinds.includes('index')!==Boolean(indexSpaces.length)))throw Error('Invalid local position capabilities.');
    if(!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>512||
       !Number.isSafeInteger(idleMs)||idleMs<1||idleMs>600000||
       !Number.isSafeInteger(lifetimeMs)||lifetimeMs<1||lifetimeMs>3600000)throw Error('Invalid local session limits.');
    // Copy capability arrays; callers cannot accidentally widen them later.
    positionKinds=Object.freeze([...positionKinds]);indexSpaces=Object.freeze([...indexSpaces]);
    const token=secret(),tokenBytes=Buffer.from(token),doc=identifier(),created=now();
    const abort=new AbortController();
    const ledger=new Map();let last=created,revoked=false,busy=false,attemptBucket=created,attempts=0;
    const getState=async()=>{
        const s=await adapter.getState({signal:abort.signal});
        if(!s||!opaque(s.documentIdentity)||!opaque(s.revision)||!hash(s.sourceHash)||typeof s.name!=='string'||
            !s.name.length||Array.from(s.name).length>255||/[\\/\x00-\x1f\x7f]/.test(s.name))throw Error('Adapter state invalid.');
        return {...s};
    };
    const state0=await getState(); // refuse unavailable document before offering token
    const name=state0.name,identity=state0.documentIdentity;
    function revoke(){revoked=true;abort.abort();ledger.clear();assetStore?.clear();}
    function authenticated(r){
        const b=Buffer.from(r.token);
        return b.length===tokenBytes.length&&timingSafeEqual(b,tokenBytes);
    }
    function contentSafeResponse(result){
        if(!isResponse(result)||JSON.stringify(result).includes(token))
            throw Error('Invalid adapter response.');
        return result;
    }
    function allowedMedia(p){
        return p.filename===undefined&&(
            p.asset.kind==='inline'&&((p.presentation==='image'&&p.asset.mime==='image/png')||(allowWav&&p.presentation==='audio'&&p.asset.mime==='audio/wav'))||
            allowStage&&p.asset.kind==='staged'&&['image','audio'].includes(p.presentation));
    }
    function resolvedItems(items){
        if(!assetStore)return items;
        // Bound repeated handles and expanded base64 before allocating an
        // entire rich batch. Host preview enforces full markup size again.
        let total=0;
        return items.map(x=>{
            if(x.payload.kind!=='media')return x;
            const p=x.payload,a=p.asset.kind==='staged'?assetStore.resolve({handle:p.asset.handle,presentation:p.presentation}):p.asset;
            total+=a.base64.length;
            if(total>2*1024*1024)throw Object.assign(Error('Resolved media batch exceeds markup limit.'),{code:'LIMIT'});
            const larger=p.asset.kind==='staged'&&p.presentation==='audio'&&a.base64.length>4*Math.ceil(MAX_INLINE_PNG/3);
            return {...x,payload:{...p,asset:a},...(larger?{[LARGER_STAGED_WAV]:true}:{})};
        });
    }
    async function handle(bytes){
        const arrival=now();
        if(arrival-attemptBucket>=1000){attemptBucket=arrival;attempts=0;}
        if(++attempts>64)return error(null,null,'BUSY','Session request rate exceeded.',{retryable:true});
        let r;
        try{r=parseRequest(bytes);}catch(e){
            return error(null,null,e instanceof ProtocolError?e.code:'INTERNAL',e instanceof ProtocolError?e.message:'Protocol failure.');
        }
        if(!authenticated(r))return error(null,null,'UNAUTHORIZED','Invalid session credential.');
        // Even authenticated callers cannot smuggle the secret into IDs
        // or payloads that may be persisted or returned.
        if(canonical({...r,token:''}).includes(token))return error(null,null,'BAD_REQUEST','Session credential must appear only in the token field.');
        const t=now();
        if(revoked||t-created>=lifetimeMs||t-last>=idleMs){
            revoke();return error(r.id,r.op,'SESSION_EXPIRED','Session is no longer active.');
        }
        last=t;assetStore?.purge();
        const key=digest(r),prev=ledger.get(r.id);
        if(prev)return prev.key===key?JSON.parse(prev.reply):error(r.id,r.op,'ID_CONFLICT','Request ID already used for a different payload.');
        if(busy)return error(r.id,r.op,'BUSY','A document operation is already in progress.',{retryable:true});
        // Never evict a used id and permit a duplicate mutation.
        if(ledger.size>=maxRequests){revoke();return error(r.id,r.op,'SESSION_EXPIRED','Session request limit reached; open a fresh local session.');}
        busy=true;
        let answer;
        try{
            const before=await getState();
            if(revoked)return error(r.id,r.op,'SESSION_EXPIRED','Session revoked before dispatch.');
            if(now()-created>=lifetimeMs){revoke();return error(r.id,r.op,'SESSION_EXPIRED','Session expired before dispatch.');}
            if(before.name!==name||before.documentIdentity!==identity){revoke();return error(r.id,r.op,'SESSION_EXPIRED','Bound document changed.');}
            if(r.op==='hello'){
                answer=success(r,{doc,revision:before.revision,name,grants:['rich.insert',...(allowSave?['document.save']:[]),...(allowStage?['asset.stage']:[])],payloadKinds,
                    positionKinds:[...positionKinds],indexSpaces:[...indexSpaces],limits:{frameBytes:MAX_FRAME_BYTES,assetBytes:allowStage?MAX_ASSET_BYTES:allowPng?MAX_INLINE_PNG:0,sessionAssetBytes:allowStage?MAX_SESSION_BYTES:0}});
            }else if(r.doc!==doc)answer=error(r.id,r.op,'UNKNOWN_DOC','This session is bound to a different document.');
            else if(stageOps.has(r.op)){
                if(!assetStore)answer=error(r.id,r.op,'FORBIDDEN','Asset staging is not granted in this session.');
                else try{
                    const result=r.op==='asset.begin'?assetStore.begin({mime:r.mime,bytes:r.bytes,sha256:r.sha256}):
                        r.op==='asset.chunk'?assetStore.chunk({handle:r.handle,offset:r.offset,base64:r.base64}):assetStore.seal({handle:r.handle});
                    answer=success(r,result);
                }catch(e){
                    if(!['BAD_ASSET','UNSAFE_CONTENT','LIMIT'].includes(e.code))throw e;
                    answer=error(r.id,r.op,e.code,e.message);
                }
            }
            else if(r.op!=='insert'&&(r.op!=='save'||!allowSave))answer=error(r.id,r.op,'FORBIDDEN','Operation is not implemented or granted in this session.');
            else if(r.baseRevision!==before.revision)answer=error(r.id,r.op,'STALE_REVISION','Document changed; obtain a fresh revision.',{currentRevision:before.revision});
            else if(r.op==='save'){
                const result=await adapter.saveCurrent({expectedRevision:before.revision,signal:abort.signal});
                if(revoked)return error(r.id,r.op,'STATE_UNCERTAIN','Save session revoked; inspect current document before retrying.');
                const after=await getState();
                if(revoked||after.documentIdentity!==identity||after.name!==name||
                    after.revision!==before.revision||after.sourceHash!==before.sourceHash)throw Error('Save revision changed.');
                const messages={SAVE_REQUIRES_USER:'Review or save the current document locally before using remote Save.',
                    SAVE_UNCONFIRMED:'Source persistence could not be confirmed; no confirmed companion save.',
                    SAVE_PARTIAL:'The complete source and companion persistence could not be confirmed; inspect the current document.',
                    STATE_UNCERTAIN:'Save outcome is uncertain; inspect the current document before restarting.'};
                if(result?.errorCode&&Object.hasOwn(messages,result.errorCode)){
                    // Only the fixed local adapter may report explicit
                    // persistence states; the request cannot supply them.
                    const ss=result.saveState,states=['confirmed','not-attempted','unconfirmed','not-applicable'];
                    if(!ss||!states.includes(ss.source)||!states.includes(ss.rich)||typeof ss.recoveryAvailable!=='boolean')
                        throw Error('Unverified Save failure receipt.');
                    answer=error(r.id,r.op,result.errorCode,messages[result.errorCode],
                        {currentRevision:after.revision,saveState:ss});
                    if(result.errorCode==='STATE_UNCERTAIN'){revoke();return contentSafeResponse(answer);}
                }else{
                    if(!result||!['saved','already-current'].includes(result.source)||
                        !['saved','already-current'].includes(result.rich)||
                        result.status!==((result.source==='saved'||result.rich==='saved')?'saved':'already-saved'))
                        throw Error('Unverified Save receipt.');
                    answer=success(r,{doc,revision:after.revision,savedRevision:before.revision,name,
                        source:result.source,rich:result.rich,status:result.status});
                }
            }
            else if(r.items.some(x=>!payloadKinds.includes(x.payload.kind)))answer=error(r.id,r.op,'UNSUPPORTED_CONTENT','Payload kind is not enabled for this session.');
            else if(r.items.some(x=>x.payload.kind==='media'&&!allowedMedia(x.payload)))
                answer=error(r.id,r.op,'UNSUPPORTED_CONTENT',allowStage?'Only bounded PNG images or PCM WAV audio (inline or staged) are enabled; filenames and other media are not granted.':allowWav?'Only bounded inline PNG images and PCM WAV audio are enabled; staged assets, filenames and other media are not granted.':'Only bounded inline PNG images are enabled; staged assets, filenames and other media are not granted.');
            else if(r.items.some(x=>!positionKinds.includes(x.target.kind)||(x.target.kind==='index'&&!indexSpaces.includes(x.target.space))))
                answer=error(r.id,r.op,'BAD_TARGET','Position kind or index space not supported.');
            else {
                const requested=r.items.map(x=>x.payload.id).filter(x=>x!==undefined);
                if(new Set(requested).size!==requested.length)answer=error(r.id,r.op,'BAD_REQUEST','Duplicate requested note ID.');
                else {
                    let items;
                    try{items=resolvedItems(r.items);}catch(e){
                        if(!['BAD_ASSET','LIMIT'].includes(e.code))throw e;
                        answer=error(r.id,r.op,e.code,e.message);
                    }
                    if(!answer){
                        // Trusted local adapter must preflight all targets and
                        // atomically commit a note-only undo transaction. A
                        // thrown/unconfirmed result is NOT safe to replay.
                        const applied=await (allowPassiveLinksOnly?adapter.insertPassiveLinks({expectedRevision:before.revision,items,signal:abort.signal}):adapter.insertNotes({expectedRevision:before.revision,items,signal:abort.signal}));
                        if(revoked)return error(r.id,r.op,'STATE_UNCERTAIN','Session revoked during operation; inspect document before retrying.');
                        const after=await getState();
                        if(revoked)return error(r.id,r.op,'STATE_UNCERTAIN','Session revoked during verification; inspect document before retrying.');
                        const rejected=applied?.rejected;
                        const rejectionMessages={BAD_TARGET:'Invalid target.',UNMAPPABLE_TARGET:'Target cannot be mapped uniquely.',
                            SOURCE_CONFLICT:'Source integrity check refused the insertion.',UNSUPPORTED_CONTENT:'Content is not supported.',
                            UNSAFE_CONTENT:'Rich content did not pass the static safety validator.',LIMIT:'Insertion exceeds the bounded content limits.'};
                        if(typeof rejected==='string'&&Object.hasOwn(rejectionMessages,rejected)&&
                            after.name===name&&after.documentIdentity===identity&&after.sourceHash===before.sourceHash&&after.revision===before.revision){
                            answer=error(r.id,r.op,rejected,rejectionMessages[rejected]);
                        }else{
                            if(after.name!==name||after.documentIdentity!==identity||after.sourceHash!==before.sourceHash||after.revision===before.revision||
                                applied?.revision!==after.revision||!Array.isArray(applied.insertedIds)||
                                applied.insertedIds.length!==r.items.length||new Set(applied.insertedIds).size!==r.items.length||
                                !requested.every(id=>applied.insertedIds.includes(id)))throw Error('Transaction proof failed.');
                            answer=success(r,{doc,revision:after.revision,applied:r.items.length,sourceBytesAdded:0,
                                richItemsAdded:r.items.length,insertedIds:applied.insertedIds,saveRequested:false,sourceChanged:false});
                        }
                    }
                }
            }
            answer=contentSafeResponse(answer);
            ledger.set(r.id,{key,reply:JSON.stringify(answer)});
            return answer;
        }catch(_){
            revoke();return error(r.id,r.op,'STATE_UNCERTAIN','Operation could not be verified; inspect the document before starting another session.');
        }finally{busy=false;}
    }
    return Object.freeze({token,doc,handle,revoke,isRevoked:()=>{const t=now();if(t-created>=lifetimeMs||t-last>=idleMs)revoke();else assetStore?.purge();return revoked;}});
}
module.exports={createNoteSession};
