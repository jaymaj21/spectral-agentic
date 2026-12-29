'use strict';
// Explicitly granted source-proposal-only session. Never
// mutates editor, saves files, executes code or invokes local review itself.
const {randomBytes,timingSafeEqual,createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {parseRequest,canonical,isResponse,ProtocolError,MAX_FRAME_BYTES}=require('./sipProtocol');
const hex=s=>typeof s==='string'&&s.length===64&&/^[0-9a-f]{64}$/.test(s);
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s)&&!/[\r\n]/.test(s);
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const same=(a,b)=>a.name===b.name&&a.documentIdentity===b.documentIdentity&&a.revision===b.revision&&a.sourceHash===b.sourceHash;
const deepFreeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;};
const err=(id,op,code,message,extra={})=>({v:1,id,op,ok:false,error:{code,message,retryable:false,...extra}});
const success=(r,result)=>({v:1,id:r.id,op:r.op,ok:true,result});
const allowedRejects={BAD_TARGET:'Invalid source target.',UNMAPPABLE_TARGET:'Source position cannot be mapped uniquely.',SOURCE_CONFLICT:'Source integrity review refused the proposal.',UNSUPPORTED_CONTENT:'Only literal source items are supported.',UNSAFE_CONTENT:'Literal text failed the content validator.',LIMIT:'Proposal exceeds the bounded review.'};
async function createSourceProposalSession(adapter,{now=()=>performance.now(),idleMs=300000,lifetimeMs=600000,pendingMs=300000,maxRequests=64}={}){
    if(typeof adapter?.getState!=='function'||typeof adapter?.prepareProposal!=='function'||typeof now!=='function' ||
        !Number.isSafeInteger(idleMs)||idleMs<1||idleMs>600000||!Number.isSafeInteger(lifetimeMs)||lifetimeMs<1||lifetimeMs>600000||
        !Number.isSafeInteger(pendingMs)||pendingMs<1||pendingMs>300000||!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>128)
        throw Error('Invalid local source-proposal capability or limits.');
    const token=randomBytes(32).toString('base64url'),tokenBytes=Buffer.from(token),doc=randomBytes(16).toString('hex'),created=now();
    const abort=new AbortController(),ledger=new Map();let last=created,pending=null,revoked=false,busy=false,attemptBucket=created,attempts=0;
    async function getState(){
        const s=await adapter.getState({signal:abort.signal});
        if(!s||!opaque(s.documentIdentity)||!opaque(s.revision)||!hex(s.sourceHash)||typeof s.name!=='string'||!s.name.length||Array.from(s.name).length>255||/[\\/\x00-\x1f\x7f]/.test(s.name))
            throw Error('Invalid local bound state.');
        return {documentIdentity:s.documentIdentity,revision:s.revision,sourceHash:s.sourceHash,name:s.name};
    }
    const initial=await getState();
    function revoke(){revoked=true;pending=null;ledger.clear();abort.abort();}
    function expired(t=now()){
        if(revoked||t-created>=lifetimeMs||t-last>=idleMs||(pending&&t>=pending.expiresAt)){revoke();return true;}
        return false;
    }
    const replySafe=r=>{if(!isResponse(r)||canonical(r).includes(token))throw Error('Invalid response.');return r;};
    function auth(r){const b=Buffer.from(r.token);return b.length===tokenBytes.length&&timingSafeEqual(b,tokenBytes);}
    async function handle(bytes){
        const t=now();if(t-attemptBucket>=1000){attemptBucket=t;attempts=0;}
        if(++attempts>32)return err(null,null,'BUSY','Session request rate exceeded.',{retryable:true});
        let r;try{r=parseRequest(bytes);}catch(e){return err(null,null,e instanceof ProtocolError?e.code:'INTERNAL',e instanceof ProtocolError?e.message:'Protocol failure.');}
        if(!auth(r))return err(null,null,'UNAUTHORIZED','Invalid session credential.');
        if(canonical({...r,token:''}).includes(token))return err(null,null,'BAD_REQUEST','Credential may appear only in token field.');
        if(expired(t))return err(r.id,r.op,'SESSION_EXPIRED','Source proposal session expired.');
        last=t;const key=digest(canonical(r)),prev=ledger.get(r.id);
        // Replays of a successfully staged request must still represent the
        // same live pending revision. Do not blindly replay a stale acceptance.
        if(prev&&prev.key!==key)return err(r.id,r.op,'ID_CONFLICT','Request ID already used for another payload.');
        if(busy)return err(r.id,r.op,'BUSY','Local proposal review operation is in progress.',{retryable:true});
        if(!prev&&ledger.size>=maxRequests){revoke();return err(r.id,r.op,'SESSION_EXPIRED','Request limit reached.');}
        busy=true;
        try{
            const before=await getState();if(expired())return err(r.id,r.op,'SESSION_EXPIRED','Source proposal session expired.');
            if(before.documentIdentity!==initial.documentIdentity||before.name!==initial.name){revoke();return err(r.id,r.op,'SESSION_EXPIRED','Bound document changed.');}
            if(pending&&!same(pending.binding,before)){revoke();return err(r.id,r.op,'STALE_REVISION','Pending proposal is stale; start a fresh local session.');}
            if(prev)return JSON.parse(prev.reply);
            let answer;
            if(r.op==='hello')answer=success(r,{doc,revision:before.revision,name:before.name,grants:['source.propose'],payloadKinds:['source'],positionKinds:['index','source','source-byte'],indexSpaces:['source'],limits:{frameBytes:MAX_FRAME_BYTES,assetBytes:0,sessionAssetBytes:0}});
            else if(r.doc!==doc)answer=err(r.id,r.op,'UNKNOWN_DOC','This source proposal session is bound to another document.');
            else if(r.op!=='source.propose')answer=err(r.id,r.op,'FORBIDDEN','This session can only submit a literal source proposal for local review.');
            else if(r.baseRevision!==before.revision)answer=err(r.id,r.op,'STALE_REVISION','Document changed; obtain a fresh revision.',{currentRevision:before.revision});
            else if(pending)answer=err(r.id,r.op,'BUSY','A proposal awaits local review; no replacement is accepted.');
            else{
                const items=deepFreeze(JSON.parse(canonical(r.items))),itemsSha256=digest(canonical(items));
                const total=items.reduce((n,x)=>n+Buffer.byteLength(x.payload.text,'utf8'),0);
                if(total>4096)answer=err(r.id,r.op,'LIMIT','Literal proposal exceeds 4096 UTF-8 input bytes.');
                else if(items.some(x=>/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(x.payload.text)))answer=err(r.id,r.op,'UNSAFE_CONTENT','Literal proposal contains unsupported controls.');
                else{
                    const p=await adapter.prepareProposal({expectedRevision:before.revision,items,itemsSha256,signal:abort.signal});
                    if(expired())return err(r.id,r.op,'SESSION_EXPIRED','Source proposal session expired.');
                    const after=await getState();if(expired())return err(r.id,r.op,'SESSION_EXPIRED','Source proposal session expired.');
                    if(!same(before,after)){revoke();return err(r.id,r.op,'STATE_UNCERTAIN','The source or rich revision changed during preparation; no proposal is pending.');}
                    if(typeof p?.rejected==='string'&&Object.hasOwn(allowedRejects,p.rejected))answer=err(r.id,r.op,p.rejected,allowedRejects[p.rejected]);
                    else{
                        if(!p||!same(before,p)||p.itemsSha256!==itemsSha256||!hex(p.candidateSourceSha256)||
                            !Number.isSafeInteger(p.proposedSourceBytesAdded)||p.proposedSourceBytesAdded<1||p.proposedSourceBytesAdded>4096||
                            !['exact-raw-eol','unique-normalized-origin'].includes(p.mappingMode)||!['lf','crlf'].includes(p.documentEol)||
                            !hex(p.inputBindingSha256)||!hex(p.editorCandidateSha256)||!['exact','scope','legacy'].includes(p.mode)||
                            (p.mode==='legacy'?p.mappingMode!=='unique-normalized-origin':p.mappingMode!=='exact-raw-eol'))throw Error('Unverified local preview receipt.');
                        const eol=p.documentEol==='crlf'?'\r\n':'\n';let count=0;
                        for(const x of items){const text=x.payload.eol==='document'?x.payload.text.replace(/\r\n?/g,'\n').replace(/\n/g,eol):x.payload.text;
                            if(eol==='\n'?text.includes('\r'):/[\r\n]/.test(text.replace(/\r\n/g,'')))throw Error('Adapter accepted incompatible native line endings.');
                            count+=Buffer.byteLength(text,'utf8');}
                        if(count!==p.proposedSourceBytesAdded||p.candidateSourceSha256===before.sourceHash)throw Error('Unverified candidate byte delta.');
                        const proposalId=randomBytes(16).toString('hex'),expiresAt=Math.min(now()+pendingMs,created+lifetimeMs,last+idleMs);
                        if(expiresAt<=now()){revoke();return err(r.id,r.op,'SESSION_EXPIRED','Source proposal session expired.');}
                        pending=deepFreeze({proposalId,binding:before,items,itemsSha256,candidateSourceSha256:p.candidateSourceSha256,
                            proposedSourceBytesAdded:p.proposedSourceBytesAdded,mappingMode:p.mappingMode,mode:p.mode,documentEol:p.documentEol,
                            inputBindingSha256:p.inputBindingSha256,editorCandidateSha256:p.editorCandidateSha256,expiresAt});
                        answer=success(r,{doc,revision:before.revision,proposalId,status:'pending-local-review',itemCount:items.length,itemsSha256,
                            candidateSourceSha256:p.candidateSourceSha256,proposedSourceBytesAdded:p.proposedSourceBytesAdded,mappingMode:p.mappingMode,
                            expiresInSeconds:Math.max(1,Math.ceil((expiresAt-now())/1000)),sourceChanged:false,applied:false,saveRequested:false});
                    }
                }
            }
            answer=replySafe(answer);ledger.set(r.id,{key,reply:JSON.stringify(answer)});return answer;
        }catch(_){revoke();return err(r.id,r.op,'STATE_UNCERTAIN','Source proposal could not be verified; no pending local review retained.');}
        finally{busy=false;}
    }
    // Local-only metadata: never part of request dispatch. Source text and
    // items can only be taken through a separate explicitly invoked local UI.
    function peekLocalPending(){
        if(expired()||!pending)return null;
        return Object.freeze({proposalId:pending.proposalId,itemCount:pending.items.length,expiresAt:pending.expiresAt,mappingMode:pending.mappingMode});
    }
    async function takeForLocalReview(){
        if(expired()||!pending)return {status:'none'};
        if(busy)return {status:'busy'};
        busy=true;
        try{
            const current=await getState();if(expired()||!pending)return {status:'none'};
            if(!same(pending.binding,current)){revoke();return {status:'stale'};}
            const review=deepFreeze({status:'requires-local-approval',proposalId:pending.proposalId,binding:pending.binding,items:pending.items,
                itemsSha256:pending.itemsSha256,candidateSourceSha256:pending.candidateSourceSha256,proposedSourceBytesAdded:pending.proposedSourceBytesAdded,mappingMode:pending.mappingMode,mode:pending.mode,documentEol:pending.documentEol,
                inputBindingSha256:pending.inputBindingSha256,editorCandidateSha256:pending.editorCandidateSha256,expiresAt:pending.expiresAt});
            // One-shot handoff revokes the token before the local UI even
            // asks permission. The caller must stop the listener separately.
            revoke();return review;
        }catch{revoke();return {status:'stale'};}
        finally{busy=false;}
    }
    return Object.freeze({token,doc,handle,revoke,isRevoked:()=>expired(),peekLocalPending,takeForLocalReview});
}
module.exports={createSourceProposalSession};
