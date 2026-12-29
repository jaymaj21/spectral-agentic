'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),net=require('node:net'),{createHash}=require('node:crypto');
const {createSourceProposalSession}=require('../lib/sipSourceProposalSession'),{canonical,isResponse}=require('../lib/sipProtocol');
const lib=path.resolve(__dirname,'../lib');
const {validateLocalLiteralSourceItems}=require(path.join(lib,'sipLiteralSourcePreview')),{makeProof}=require(path.join(lib,'literalAnchorTransport')),{startSipLoopback}=require(path.join(lib,'sipLoopback'));
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const item=(index='1.1',text='/* literal */',affinity='before-rich',eol='verbatim')=>({target:{kind:'index',space:'source',index,affinity},payload:{kind:'source',text,eol}});
const source='a🦉b\r\ncd',fragment='a<button class="note-button" data-message="bm90ZQ==">N</button>🦉b<br>cd';
async function fixture(options={}){
    let tick=10,calls=0,current={documentIdentity:'identity',revision:'r0',name:'fixture.js',sourceHash:digest(source)},lastItems;
    const adapter={async getState(){return {...current};},async prepareProposal({expectedRevision,items,itemsSha256,signal}){
        calls++;lastItems=items;assert.ok(Object.isFrozen(items)&&Object.isFrozen(items[0])&&Object.isFrozen(items[0].payload));assert.equal(itemsSha256,digest(canonical(items)));assert.equal(expectedRevision,current.revision);assert.equal(signal.aborted,false);
        if(options.gate)await options.gate;
        if(options.change)current={...current,revision:'r1',sourceHash:digest(source+'!')};
        if(options.rejected)return {rejected:options.rejected};
        try{validateLocalLiteralSourceItems(source,items,'\r\n');const p=makeProof(source,fragment,items,{documentEol:'\r\n'});return {...current,itemsSha256,candidateSourceSha256:digest('\uFEFF'+p.proposal.sourceText),proposedSourceBytesAdded:p.proposal.sourceBytesAdded,mappingMode:p.proposal.mappingMode,mode:'exact',documentEol:'crlf',inputBindingSha256:digest(source+fragment),editorCandidateSha256:p.proposal.editorAfterSha256,...options.receiptPatch};}catch(e){return {rejected:['BAD_TARGET','UNMAPPABLE_TARGET','SOURCE_CONFLICT','UNSUPPORTED_CONTENT','UNSAFE_CONTENT','LIMIT'].includes(e.code)?e.code:'SOURCE_CONFLICT'};}
    }};
    const session=await createSourceProposalSession(adapter,{now:()=>tick,...options.limits});
    const request=(id,op,fields={})=>({v:1,id,op,token:session.token,...fields});
    const send=async r=>{const resp=await session.handle(Buffer.isBuffer(r)?r:Buffer.from(JSON.stringify(r)));assert.ok(isResponse(resp),JSON.stringify(resp));assert.ok(!JSON.stringify(resp).includes(session.token));return resp;};
    const hello=()=>send(request('hello','hello'));const proposal=(id='p',items=[item()])=>request(id,'source.propose',{doc:session.doc,baseRevision:'r0',items});
    return {session,request,send,hello,proposal,calls:()=>calls,items:()=>lastItems,change:()=>{current={...current,revision:'r9',sourceHash:digest(source+'!')};},time:n=>tick+=n,state:()=>({...current})};
}
function error(r,code){assert.equal(r.ok,false);assert.equal(r.error.code,code);}
async function loopbackRequest(port,value){return new Promise((resolve,reject)=>{const client=net.createConnection({host:'127.0.0.1',port});let bytes=Buffer.alloc(0);client.setTimeout(5000,()=>{client.destroy();reject(Error('loopback timeout'));});client.once('error',reject);client.once('connect',()=>client.write(Buffer.from(JSON.stringify(value)+'\0')));client.on('data',b=>{bytes=Buffer.concat([bytes,b]);const i=bytes.indexOf(0);if(i>=0){client.end();resolve(JSON.parse(bytes.subarray(0,i).toString('utf8')));}});});}
async function audit(){
    {const f=await fixture(),h=await f.hello();assert.deepEqual(h.result.grants,['source.propose']);assert.deepEqual(h.result.payloadKinds,['source']);assert.deepEqual(h.result.indexSpaces,['source']);
        const r=f.proposal('p',[item('1.1','/* [exec nope] eval data */'),item('2.1','\nZ','after-rich','document')]);const p=await f.send(r);assert.equal(p.ok,true);assert.equal(p.result.status,'pending-local-review');assert.equal(p.result.sourceChanged,false);assert.equal(p.result.applied,false);assert.equal(p.result.saveRequested,false);assert.equal(p.result.revision,'r0');assert.equal(p.result.itemsSha256,digest(canonical(r.items)));assert.equal(f.calls(),1);assert.equal(f.state().sourceHash,digest(source));
        assert.deepEqual(await f.send(r),p);assert.equal(f.calls(),1);error(await f.send({...r,items:[item('1.1','different')]}),'ID_CONFLICT');error(await f.send(f.proposal('p2')),'BUSY');assert.equal(f.calls(),1);
        for(const [id,op,fields] of [['save','save',{doc:f.session.doc,baseRevision:'r0'}],['insert','insert',{doc:f.session.doc,baseRevision:'r0',items:[item()]}],['inspect','inspect',{doc:f.session.doc,view:'source'}],['asset','asset.begin',{doc:f.session.doc,mime:'image/png',bytes:1,sha256:digest('x')}]])error(await f.send(f.request(id,op,fields)),'FORBIDDEN');
        assert.deepEqual(Object.keys(f.session.peekLocalPending()).sort(),['expiresAt','itemCount','mappingMode','proposalId'].sort());
        const local=await f.session.takeForLocalReview();assert.equal(local.status,'requires-local-approval');assert.equal(local.proposalId,p.result.proposalId);assert.deepEqual(local.items,r.items);assert.equal(local.candidateSourceSha256,p.result.candidateSourceSha256);assert.equal(local.documentEol,'crlf');assert.equal(local.inputBindingSha256,digest(source+fragment));assert.equal(p.result.inputBindingSha256,undefined);assert.equal(p.result.editorCandidateSha256,undefined);assert.ok(Object.isFrozen(local)&&Object.isFrozen(local.items[0]));assert.equal(f.session.isRevoked(),true);assert.equal(f.session.peekLocalPending(),null);error(await f.send(r),'SESSION_EXPIRED');assert.equal((await f.session.takeForLocalReview()).status,'none');assert.equal(f.state().revision,'r0');}
    {const f=await fixture();let r=f.proposal();error(await f.send({...r,token:'A'.repeat(43)}),'UNAUTHORIZED');error(await f.send({...r,id:'wrongdoc',doc:'other'}),'UNKNOWN_DOC');error(await f.send({...r,id:'stale',baseRevision:'r8'}),'STALE_REVISION');
        const invalid=[{...r,id:'wrongspace',items:[{...item(),target:{...item().target,space:'editor'}}]}, {...r,id:'decorate',items:[{...item(),payload:{...item().payload,decorations:[]}}]}, {...r,id:'mixed',items:[{target:item().target,payload:{kind:'note',text:'x'}}]}, {...r,id:'path',path:'/tmp/no'}, {...r,id:'count',items:Array.from({length:17},()=>item())}, {...r,id:'command',op:'eval'}, {...r,id:'edge',items:[{...item(),target:{kind:'editor-edge',at:'end'}}]}];for(const v of invalid)error(await f.send(v),'BAD_REQUEST');
        error(await f.send(Buffer.from(JSON.stringify(r).replace('"op":"source.propose"','"op":"source.propose","op":"source.propose"'))),'BAD_JSON');
        error(await f.send({...r,id:'bytes',items:[item('1.1','é'.repeat(2050))]}),'LIMIT');error(await f.send({...r,id:'ctrl',items:[item('1.1','x\u0001y')]}),'UNSAFE_CONTENT');error(await f.send({...r,id:'smuggle',items:[item('1.1',f.session.token)]}),'BAD_REQUEST');assert.equal(f.calls(),0);f.session.revoke();}
    {const f=await fixture();const r=f.proposal();assert.equal((await f.send(r)).ok,true);f.change();error(await f.send(r),'STALE_REVISION');assert.equal(f.session.peekLocalPending(),null);assert.equal(f.session.isRevoked(),true);}
    {const f=await fixture();await f.send(f.proposal());f.change();assert.equal((await f.session.takeForLocalReview()).status,'stale');assert.equal(f.session.isRevoked(),true);}
    {const f=await fixture({limits:{pendingMs:50}});const r=f.proposal();await f.send(r);f.time(51);assert.equal(f.session.peekLocalPending(),null);assert.equal((await f.session.takeForLocalReview()).status,'none');error(await f.send(r),'SESSION_EXPIRED');}
    {const f=await fixture({rejected:'UNMAPPABLE_TARGET'});error(await f.send(f.proposal()),'UNMAPPABLE_TARGET');assert.equal(f.session.peekLocalPending(),null);assert.equal(f.session.isRevoked(),false);f.session.revoke();}
    {const f=await fixture({change:true});error(await f.send(f.proposal()),'STATE_UNCERTAIN');assert.equal(f.session.isRevoked(),true);assert.equal(f.session.peekLocalPending(),null);}
    for(const receiptPatch of [{itemsSha256:'0'.repeat(64)},{candidateSourceSha256:'bad'},{proposedSourceBytesAdded:1},{documentEol:'bad'},{mappingMode:'other'},{inputBindingSha256:'bad'},{editorCandidateSha256:'bad'},{mode:'legacy'}]){const f=await fixture({receiptPatch});error(await f.send(f.proposal()),'STATE_UNCERTAIN');assert.equal(f.session.isRevoked(),true);assert.equal(f.session.peekLocalPending(),null);}
    {let release;const gate=new Promise(r=>release=r),f=await fixture({gate});const first=f.send(f.proposal());await new Promise(r=>setImmediate(r));error(await f.send(f.proposal('second')),'BUSY');release();assert.equal((await first).ok,true);assert.equal(f.calls(),1);f.session.revoke();}
    {const f=await fixture(),listener=await startSipLoopback(f.session,{timeoutMs:5000});try{
        const h=await loopbackRequest(listener.port,f.request('hello-tcp','hello'));assert.equal(h.ok,true);assert.deepEqual(h.result.grants,['source.propose']);
        const p=await loopbackRequest(listener.port,f.proposal('tcp',[item('1.1','X')]));assert.equal(p.result.status,'pending-local-review');assert.equal(p.result.applied,false);
        const local=await f.session.takeForLocalReview();assert.equal(local.status,'requires-local-approval');assert.equal(local.items[0].payload.text,'X');assert.ok(f.session.isRevoked());assert.equal(f.state().revision,'r0');
    }finally{await listener.stop();}}
}
module.exports=test=>{
    test('source proposal-only authenticated session: strict grant, immutable pending replay, expiry, one-shot local take, real TCP and no mutation',audit);
    test('existing rich-only SIP note grants cannot stage or apply source proposals even with valid additive schema',async()=>{
        const {createNoteSession}=require('../lib/sipSession');let insert=0;
        const s=await createNoteSession({getState:async()=>({documentIdentity:'d',revision:'r0',name:'fixture.js',sourceHash:digest(source)}),insertNotes:async()=>{insert++;throw Error('Unexpected mutation');}});
        try{const r=await s.handle(Buffer.from(JSON.stringify({v:1,id:'source',token:s.token,op:'source.propose',doc:s.doc,baseRevision:'r0',items:[item()]})));assert.equal(r.error.code,'FORBIDDEN');assert.equal(insert,0);}finally{s.revoke();}
    });
};
