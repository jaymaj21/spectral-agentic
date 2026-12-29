'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {createHash}=require('node:crypto');
const {parseRequest,readJson,canonical,isResponse,MAX_FRAME_BYTES}=require('../lib/sipProtocol');
const {createNoteSession}=require('../lib/sipSession');
const {startSipLoopback}=require('../lib/sipLoopback');
const protocol=path.join(__dirname,'../../../spectral-protocol');
const json=x=>Buffer.from(JSON.stringify(x));
const source='let x = 1;\r\n\tconst z = "🦉";';
const hash=s=>createHash('sha256').update(s).digest('hex');
function mockAdapter(){
    const m={notes:[],revision:'r0',source,identity:'bound',calls:0};
    m.getState=()=>({documentIdentity:m.identity,revision:m.revision,sourceHash:hash(m.source),name:'fixture.js'});
    m.insertNotes=async ({items,expectedRevision})=>{
        assert.equal(expectedRevision,m.revision);
        m.calls++;
        if(items.some(x=>x.target.kind!=='editor-edge'))return {rejected:'BAD_TARGET'};
        for(const i of items)m.notes.push({id:i.payload.id||'test_'+m.notes.length,text:i.payload.text});
        m.revision='r'+m.calls;
        return {revision:m.revision,insertedIds:m.notes.slice(-items.length).map(x=>x.id)};
    };
    return m;
}
const hello=(s,id='hello')=>({v:1,token:s.token,id,op:'hello'});
const note=(s,opts={})=>({...hello(s,'n1'),op:'insert',doc:s.doc,baseRevision:'r0',
    items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'note',text:'Inert [exec] ${data} <script>value</script> 🦉',id:'ai_note'}}],...opts});
async function send(s,r){const a=await s.handle(json(r));assert.ok(isResponse(a),JSON.stringify(a));assert.ok(!JSON.stringify(a).includes(s.token));return a;}
function code(a,c){assert.equal(a.ok,false);assert.equal(a.error.code,c);}
function tcp(port){
    return new Promise((resolve,reject)=>{
        const socket=net.connect({host:'127.0.0.1',port});
        socket.once('error',reject);
        let buf=Buffer.alloc(0),pending=[],ready=[],ended=false;
        socket.on('data',data=>{
            buf=Buffer.concat([buf,data]);let i;
            while((i=buf.indexOf(0))>=0){
                const response=JSON.parse(buf.subarray(0,i).toString('utf8'));
                assert.ok(isResponse(response));buf=buf.subarray(i+1);
                const waiter=pending.shift();if(waiter)waiter.resolve(response);else ready.push(response);
            }
        });
        socket.on('close',()=>{ended=true;for(const p of pending)p.reject(Error('socket closed'));pending=[];});
        socket.on('connect',()=>resolve({socket,read(){if(ready.length)return Promise.resolve(ready.shift());if(ended)return Promise.reject(Error('socket closed'));return new Promise((resolve,reject)=>pending.push({resolve,reject}));},close(){socket.destroy();}}));
    });
}
module.exports=function(test){
    test('SIP runtime schema and embedded published example pairs match and validate',()=>{
        const embeddedExamples=fs.readFileSync(path.join(__dirname,'fixtures/sip-v1.examples.json'));
        if(fs.existsSync(protocol)){
            assert.deepEqual(fs.readFileSync(path.join(__dirname,'../lib/sip-v1.schema.json')),fs.readFileSync(path.join(protocol,'spectral-insert-v1.schema.json')));
            assert.deepEqual(embeddedExamples,fs.readFileSync(path.join(protocol,'spectral-insert-v1.examples.json')));
        }
        const examples=JSON.parse(embeddedExamples);
        let count=0;
        for(const e of examples){if(e.request){parseRequest(json(e.request));count++;}if(e.response){assert.ok(isResponse(e.response));count++;}}
        assert.equal(count,examples.length*2);
        assert.ok(examples.some(e=>e.request?.op==='source.propose'&&e.response?.result?.status==='pending-local-review'));
    });
    test('byte parser rejects malformed UTF-8/BOM, duplicate decoded keys, NULs, surrogate and numeric ambiguity',()=>{
        const bad=[Buffer.from([0xc0,0xaf]),Buffer.from([0xed,0xa0,0x80]),Buffer.from([0xef,0xbb,0xbf,0x7b,0x7d]),
            ...['{"x":1,"x":2}','{"x":1,"\\u0078":2}','{"a":{"x":1,"x":2}}','{"x":"\\u0000"}','{"x":"\\ud800"}','{"x":"\\udc00"}','{"x":1.0}','{"x":-0}','{"x":1e0}','{"x":9007199254740993}','{"x":01}','{}{}','{"x":true,}','[1,]','{"x":"\\q"}','{"x":"\0"}'].map(x=>Buffer.from(x))];
        for(const b of bad)assert.throws(()=>readJson(b),e=>e.code==='BAD_JSON',b.toString('hex'));
        const x=readJson(Buffer.from('{"__proto__":{"polluted":true},"t":"\\ud83e\\udd89"}'));assert.equal(Object.getPrototypeOf(x),null);
        assert.equal({}.polluted,undefined);assert.equal(x.t,'🦉');
        assert.throws(()=>readJson(Buffer.alloc(MAX_FRAME_BYTES+1)),e=>e.code==='LIMIT');
        assert.throws(()=>readJson(Buffer.from('['.repeat(34)+'0'+']'.repeat(34))),e=>e.code==='LIMIT');
        assert.throws(()=>readJson(Buffer.from('['+'0,'.repeat(50001)+'0]')),e=>e.code==='LIMIT');
    });
    test('strict request schema rejects unknown commands, properties, extra save path, newline token and index injection',async()=>{
        const s=await createNoteSession(mockAdapter());
        const base=note(s), target={kind:'index',index:'2.3',space:'source',affinity:'after-rich'};
        for(const x of [{...hello(s),op:'eval',code:'1+2'},{...hello(s),version:1},{...hello(s),token:s.token+'\n'},
            {...hello(s),id:'bad\n'},{...hello(s),op:'save',doc:s.doc,baseRevision:'r0',path:'secret.txt'},
            {...base,items:[{...base.items[0],target:{...target,index:'2.3 + 1c'}}]},
            {...base,items:[{...base.items[0],target:{...target,index:'2.3\n'}}]},
            {...base,items:[{...base.items[0],extra:true}]},{...base,items:[]},
            JSON.parse(JSON.stringify(hello(s)).replace('}',',"__proto__":{}}'))]){
            assert.throws(()=>parseRequest(json(x)),e=>e.code==='BAD_REQUEST');
        }
        assert.throws(()=>parseRequest(json({...hello(s),v:2})),e=>e.code==='BAD_VERSION');
        for(const index of ['2.3','2.end','1.0','end'])assert.equal(parseRequest(json({...base,items:[{...base.items[0],target:{...target,index}}]})).items[0].target.index,index);
        assert.equal(canonical(readJson(Buffer.from('{"b":1,"a":2}'))),'{"a":2,"b":1}');
    });
    test('credential, bound document, grant and revision gates reject without adapter mutation',async()=>{
        const m=mockAdapter(),s=await createNoteSession(m);
        const a=await send(s,hello(s));assert.equal(a.result.doc,s.doc);assert.deepEqual(a.result.grants,['rich.insert']);assert.deepEqual(a.result.payloadKinds,['note']);
        code(await send(s,{...note(s),token:'A'.repeat(43)}),'UNAUTHORIZED');
        code(await send(s,note(s,{id:'wrongdoc',doc:'other'})),'UNKNOWN_DOC');
        code(await send(s,{...hello(s,'save'),op:'save',doc:s.doc,baseRevision:'r0'}),'FORBIDDEN');
        code(await send(s,{...hello(s,'inspect'),op:'inspect',doc:s.doc,view:'source'}),'FORBIDDEN');
        code(await send(s,note(s,{id:'stale',baseRevision:'old'})),'STALE_REVISION');
        const r=note(s,{id:'html'});r.items[0].payload={kind:'rich-html',html:'<script>alert(1)</script>'};
        code(await send(s,r),'UNSUPPORTED_CONTENT');
        const leak=note(s,{id:'secret'});leak.items[0].payload.text=s.token;
        code(await send(s,leak),'BAD_REQUEST');
        const invalid=note(s,{id:'point'});invalid.items[0].target={kind:'point',handle:'p'};
        code(await send(s,invalid),'BAD_TARGET');
        assert.equal(m.calls,0);assert.equal(m.source,source);
    });
    test('authenticated insertion exact replay is idempotent; stale/new payload conflicts do not reinsert',async()=>{
        const m=mockAdapter(),s=await createNoteSession(m),r=note(s);
        const a=await send(s,r);assert.equal(a.ok,true);assert.equal(a.result.revision,'r1');assert.equal(a.result.sourceBytesAdded,0);
        assert.equal(m.notes[0].text,r.items[0].payload.text);assert.equal(m.source,source);
        const reordered={items:r.items,baseRevision:r.baseRevision,doc:r.doc,op:r.op,token:r.token,id:r.id,v:r.v};
        assert.deepEqual(await send(s,reordered),a);
        code(await send(s,{...r,baseRevision:'r1'}),'ID_CONFLICT');
        code(await send(s,{...r,id:'new'}),'STALE_REVISION');
        assert.equal(m.calls,1);
    });
    test('session mutation busy gate, expiry, revocation and bounded ledger never permit unverified retry',async()=>{
        let t=0,release;const m=mockAdapter(),orig=m.insertNotes;
        m.insertNotes=async x=>{await new Promise(resolve=>release=resolve);return orig(x);};
        const s=await createNoteSession(m,{now:()=>t,idleMs:500,lifetimeMs:1000});
        const r=note(s),p=send(s,r);code(await send(s,r),'BUSY');
        while(!release)await new Promise(resolve=>setImmediate(resolve));release();
        assert.equal((await p).ok,true);t=501;code(await send(s,r),'SESSION_EXPIRED');assert.equal(m.calls,1);
        const b=await createNoteSession(mockAdapter(),{maxRequests:1});
        assert.equal((await send(b,hello(b))).ok,true);code(await send(b,hello(b,'other')),'SESSION_EXPIRED');
        assert.equal(b.isRevoked(),true);
    });
    test('async fresh-state bridge is invoked only after authentication and revocation blocks dispatch',async()=>{
        const m=mockAdapter(),original=m.getState;let calls=0,release,signal;
        m.getState=async options=>{
            calls++;signal=options.signal;
            if(calls>1)await new Promise(resolve=>release=resolve);
            return original();
        };
        const s=await createNoteSession(m);
        code(await send(s,{...note(s),token:'A'.repeat(43)}),'UNAUTHORIZED');assert.equal(calls,1);
        const pending=send(s,note(s));
        while(!release)await new Promise(resolve=>setImmediate(resolve));
        s.revoke();assert.equal(signal.aborted,true);release();
        code(await pending,'SESSION_EXPIRED');assert.equal(m.calls,0);
    });
    test('session rate gate bounds even unauthenticated frames without changing grants',async()=>{
        let t=0;const m=mockAdapter(),s=await createNoteSession(m,{now:()=>t});
        for(let i=0;i<64;i++)code(await send(s,{...hello(s),token:'A'.repeat(43)}),'UNAUTHORIZED');
        code(await send(s,hello(s)),'BUSY');t=1001;
        assert.equal((await send(s,hello(s))).ok,true);assert.equal(m.calls,0);
    });
    test('adapter failure or source drift revokes session; explicit proven unchanged rejection returns safe error',async()=>{
        const m=mockAdapter(),s=await createNoteSession(m,{positionKinds:['index'],indexSpaces:['source']});
        const r=note(s);r.items[0].target={kind:'index',index:'2.end',space:'source',affinity:'before-rich'};
        code(await send(s,r),'BAD_TARGET');assert.equal(s.isRevoked(),false);
        const n=mockAdapter(),orig=n.insertNotes;n.insertNotes=async x=>{const a=await orig(x);n.source+='!';return a;};
        const b=await createNoteSession(n);code(await send(b,note(b)),'STATE_UNCERTAIN');code(await send(b,note(b)),'SESSION_EXPIRED');
        const c=mockAdapter(),z=await createNoteSession(c);c.identity='same-name-other-document';
        code(await send(z,hello(z)),'SESSION_EXPIRED');
    });
    test('loopback SIP/1 real TCP rejects executable strings, fragmented invalid bytes and accepts inert note once',async()=>{
        const m=mockAdapter(),s=await createNoteSession(m),srv=await startSipLoopback(s);
        assert.equal(srv.host,'127.0.0.1');let client;
        try{
            client=await tcp(srv.port);
            client.socket.write('process.exit()\0');code(await client.read(),'BAD_JSON');
            client.socket.write(Buffer.from([0xc0,0xaf,0]));code(await client.read(),'BAD_JSON');
            const h=Buffer.concat([json(hello(s)),Buffer.from([0])]),r=Buffer.concat([json(note(s)),Buffer.from([0])]);
            // A multibyte scalar is split across TCP chunks; no lossy decoder.
            const owl=r.indexOf(Buffer.from('🦉'));assert.ok(owl>0);
            client.socket.write(h.subarray(0,12));client.socket.write(h.subarray(12));
            assert.equal((await client.read()).ok,true);
            client.socket.write(r.subarray(0,owl+1));
            await new Promise(resolve=>setTimeout(resolve,5));
            client.socket.write(r.subarray(owl+1));
            const a=await client.read();assert.equal(a.ok,true);
            client.socket.write(Buffer.concat([r,r]));assert.deepEqual(await client.read(),a);assert.deepEqual(await client.read(),a);
            assert.equal(m.calls,1);assert.ok(m.notes[0].text.includes('🦉'));assert.equal(m.source,source);
        }finally{if(client)client.close();await srv.stop();}
        assert.equal(s.isRevoked(),true);
    });
    test('loopback oversized frame closes socket without touching document',async()=>{
        const m=mockAdapter(),s=await createNoteSession(m),srv=await startSipLoopback(s);let client;
        try{
            client=await tcp(srv.port);const closed=new Promise(resolve=>client.socket.once('close',resolve));
            client.socket.write(Buffer.alloc(MAX_FRAME_BYTES+1,0x41));
            await closed;assert.equal(m.calls,0);
        }finally{if(client)client.close();await srv.stop();}
    });
};
