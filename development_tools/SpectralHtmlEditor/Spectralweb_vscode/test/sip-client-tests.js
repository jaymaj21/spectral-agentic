'use strict';
const assert=require('node:assert/strict'),net=require('node:net'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{randomBytes,createHash}=require('node:crypto');
const {createNoteSession}=require('../lib/sipSession'),{startSipLoopback}=require('../lib/sipLoopback');
const {parseArgs,prepareRequest,validateReply,main}=require('../sip_client.cjs');
const {MAX_FRAME_BYTES}=require('../lib/sipProtocol');
const cli=path.join(__dirname,'../sip_client.cjs'),alias=path.join(__dirname,'../cmd_client.js');
const token=()=>randomBytes(32).toString('base64url');
const json=o=>Buffer.from(JSON.stringify(o),'utf8');
const hello={v:1,id:'hello',op:'hello'};
const note=(doc,rev,id='note')=>({v:1,id,op:'insert',doc,baseRevision:rev,items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'note',text:'🦉 <script>text</script> [exec] ${literal}',id:'test_note'}}]});
function run(args,t,input,script=cli){
    return new Promise((resolve,reject)=>{
        const env={...process.env};
        delete env.SPECTRAL_SESSION_TOKEN;
        if(t!==undefined)env.SPECTRAL_SESSION_TOKEN=t;
        const p=spawn(process.execPath,[script,...args],{env,windowsHide:true});
        let stdout='',stderr='';const timer=setTimeout(()=>{p.kill();reject(Error('CLI test hung.'));},10000);
        p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');
        p.stdout.on('data',c=>stdout+=c);p.stderr.on('data',c=>stderr+=c);
        p.stdin.on('error',()=>{});p.stdin.end(input);
        p.once('error',e=>{clearTimeout(timer);reject(e);});
        p.once('close',(code,signal)=>{clearTimeout(timer);if(signal)reject(Error('CLI killed: '+signal));else resolve({code,stdout,stderr});});
    });
}
function replyFor(r){
    return {v:1,id:r.id,op:r.op,ok:true,result:{doc:'d',revision:'r0',name:'fixture.js',grants:['rich.insert'],
        payloadKinds:['note'],positionKinds:['editor-edge'],indexSpaces:[],limits:{frameBytes:MAX_FRAME_BYTES,assetBytes:0,sessionAssetBytes:0}}};
}
const frame=o=>Buffer.concat([json(o),Buffer.from([0])]);
function safeResult(result,t,code){
    assert.equal(result.code,code,JSON.stringify(result));
    assert.ok(!result.stdout.includes(t)&&!result.stderr.includes(t),'credential leaked');
    if(code===0||code===2){assert.equal(result.stderr,'');return JSON.parse(result.stdout);}
    assert.equal(result.stdout,'');assert.ok(result.stderr.trim());
    return result;
}
async function scriptedServer(handler){
    const sockets=new Set();let connections=0,requests=0;
    const server=net.createServer(socket=>{
        connections++;sockets.add(socket);
        socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));
        let buf=Buffer.alloc(0);
        socket.on('data',chunk=>{
            buf=Buffer.concat([buf,chunk]);const end=buf.indexOf(0);
            if(end<0)return;
            requests++;
            let r;try{r=JSON.parse(buf.subarray(0,end).toString('utf8'));}catch(_){socket.destroy();return;}
            buf=buf.subarray(end+1);handler(socket,r);
        });
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    return {port:server.address().port,counts:()=>({connections,requests}),stop:async()=>{
        for(const s of sockets)s.destroy();
        await new Promise(resolve=>server.close(resolve));
    }};
}
module.exports=function(test){
    test('dedicated CLI parses only fixed loopback JSON syntax; token-free strict templates',()=>{
        for(const a of [['-c','hi'],['123','--host','x'],['001','--json','-'],['123\n','--json','-'],['65536','--json','-'],
            ['123','--json','-','--timeout-ms','99'],['123','--json','-','--timeout-ms','60001'],['123','--json','-','--timeout-ms','100\n']])
            assert.throws(()=>parseArgs(a),e=>e.exitCode===3);
        assert.deepEqual(parseArgs(['--help']),{help:true});
        assert.deepEqual(parseArgs(['123','--json','-','--timeout-ms','100']),{port:123,input:'-',timeoutMs:100});
        const t=token(),r=prepareRequest(json(hello),t);assert.equal(r.token,t);assert.equal(r.id,hello.id);
        for(const x of [{...hello,token:t},{...hello,token:'A'.repeat(43)},{...hello,id:t},{...hello,op:'eval'},{...hello,unknown:'x'}])
            assert.throws(()=>prepareRequest(json(x),t),e=>e.exitCode===3&&!e.message.includes(t));
        const noncanonical=t.slice(0,-1)+'B';assert.throws(()=>prepareRequest(json(hello),noncanonical),e=>e.exitCode===3);
    });
    test('offline template check runs actual CLI without port or token and never emits request content',async()=>{
        const expected={ok:true,mode:'offline-template-check',sent:false,authorizationChecked:false,documentChecked:false};
        const args=['--check-json','-'],secret=token(),r=note('d','r0'),dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-check-json-'));
        const examples=require('./fixtures/sip-v1.examples.json'),proposal={...examples.find(e=>e.request.op==='source.propose').request};delete proposal.token;
        try{
            const file=path.join(dir,'literal file.json');await fs.writeFile(file,json(r));
            for(const [a,t,input] of [[args,undefined,json(hello)],[args,'invalid-env-token',json(r)],[['--check-json',file],secret,undefined],[args,undefined,json(proposal)],[args,undefined,json({v:1,id:'save-x',op:'save',doc:'d',baseRevision:'r0'})]]){
                const out=await run(a,t,input);assert.deepEqual(safeResult(out,t??secret,0),expected);
                assert.ok(!out.stdout.includes('test_note')&&!out.stdout.includes('revision'));
            }
            assert.deepEqual(await fs.readFile(file),json(r));
            for(const input of [json({...hello,token:secret}),json({...hello,op:'eval'}),json({...hello,port:123}),Buffer.from([0xc0,0xaf]),Buffer.from('{"v":1,"id":"x","id":"y","op":"hello"}'),Buffer.alloc(MAX_FRAME_BYTES+1,32)]){
                safeResult(await run(args,secret,input),secret,3);
            }
            for(const a of [['--check-json'],['--check-json','-','--timeout-ms','100'],['123','--check-json','-']])
                safeResult(await run(a,secret,json(hello)),secret,3);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
    test('offline in-process command never reads the real environment or calls the transport',async()=>{
        const {Readable,Writable}=require('node:stream');
        let stdout='',stderr='',envReads=0,socketCalls=0;
        const env=new Proxy({}, {get(){envReads++;throw Error('no environment allowed');}});
        const sink=fn=>new Writable({write(chunk,encoding,done){fn(chunk.toString());done();}});
        const saved=net.createConnection;
        net.createConnection=()=>{socketCalls++;throw Error('no network allowed');};
        try{
            const code=await main(['--check-json','-'],env,{stdin:Readable.from([json(hello)]),stdout:sink(x=>stdout+=x),stderr:sink(x=>stderr+=x)});
            assert.equal(code,0);assert.equal(envReads,0);assert.equal(socketCalls,0);assert.equal(stderr,'');
            assert.deepEqual(JSON.parse(stdout),{ok:true,mode:'offline-template-check',sent:false,authorizationChecked:false,documentChecked:false});
        }finally{net.createConnection=saved;}
    });
    test('client validates every published request/response pair and rejects inconsistent insertion, Save and asset receipts',()=>{
        const examples=require('./fixtures/sip-v1.examples.json');
        for(const example of examples)assert.deepEqual(JSON.parse(JSON.stringify(validateReply(json(example.response),example.request))),example.response);
        const n=examples.find(e=>e.request.id==='insert-note');
        for(const patch of [{doc:'other'},{revision:n.request.baseRevision},{applied:2},{richItemsAdded:2},{insertedIds:['wrong']},{sourceChanged:true},{sourceBytesAdded:1}]){
            const response={...n.response,result:{...n.response.result,...patch}};
            assert.throws(()=>validateReply(json(response),n.request),e=>e.exitCode===4);
        }
        const s=examples.find(e=>e.request.id==='save-1');
        assert.throws(()=>validateReply(json({...s.response,result:{...s.response.result,savedRevision:'other'}}),s.request),e=>e.exitCode===4);
        assert.throws(()=>validateReply(json({...s.response,result:{...s.response.result,status:'already-saved'}}),s.request),e=>e.exitCode===4);
        const a=examples.find(e=>e.request.op==='asset.chunk');
        assert.throws(()=>validateReply(json({...a.response,result:{...a.response.result,nextOffset:a.response.result.nextOffset+1}}),a.request),e=>e.exitCode===4);
    });
    test('styled explanation success receipt must include the generated ID and confirm zero source bytes',()=>{
        const r={v:1,id:'style',op:'insert',token:token(),doc:'d',baseRevision:'r0',items:[
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'styled-text',text:'literal',style:{bold:true}}}]};
        const result={doc:'d',revision:'r1',applied:1,sourceBytesAdded:0,richItemsAdded:1,insertedIds:['generated'],saveRequested:false,sourceChanged:false};
        const reply={v:1,id:r.id,op:r.op,ok:true,result};
        assert.equal(validateReply(json(reply),r).ok,true);
        for(const patch of [{insertedIds:[]},{insertedIds:['generated','extra']},{sourceChanged:true},{sourceBytesAdded:1}])
            assert.throws(()=>validateReply(json({...reply,result:{...result,...patch}}),r),e=>e.exitCode===4);
    });
    test('inline PNG success receipt proves generated identity count and zero compiler-visible source changes',()=>{
        const bytes=require('./review-png-thumbnail-tests').png();
        const request={v:1,id:'png',op:'insert',token:token(),doc:'d',baseRevision:'r0',items:[{target:{kind:'editor-edge',at:'end'},
            payload:{kind:'media',presentation:'image',alt:'diagram',asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:createHash('sha256').update(bytes).digest('hex')}}}]};
        const result={doc:'d',revision:'r1',applied:1,sourceBytesAdded:0,richItemsAdded:1,insertedIds:['generated'],saveRequested:false,sourceChanged:false};
        const reply={v:1,id:request.id,op:request.op,ok:true,result};assert.equal(validateReply(json(reply),request).ok,true);
        for(const patch of [{insertedIds:[]},{insertedIds:['generated','extra']},{sourceChanged:true},{sourceBytesAdded:1}])
            assert.throws(()=>validateReply(json({...reply,result:{...result,...patch}}),request),e=>e.exitCode===4);
    });
    test('actual dedicated CLI stdin and file plus cmd_client --json alias interoperate with real note session',async()=>{
        let revision='r0',notes=[],calls=0;
        const before='\tlet x = "🦉";  \r\n',hash=createHash('sha256').update(before).digest('hex');
        const adapter={getState:()=>({documentIdentity:'docIdentity',revision,sourceHash:hash,name:'fixture.js'}),
            async insertNotes({items,expectedRevision}){assert.equal(expectedRevision,revision);calls++;notes.push(...items.map(x=>x.payload));
                revision='r'+calls;return {revision,insertedIds:items.map(x=>x.payload.id)};}};
        const session=await createNoteSession(adapter),listener=await startSipLoopback(session);
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-sip-client-'));
        try{
            const h=safeResult(await run([String(listener.port),'--json','-'],session.token,json(hello)),session.token,0);
            assert.equal(h.result.doc,session.doc);assert.deepEqual(h.result.positionKinds,['editor-edge']);
            const request=note(h.result.doc,h.result.revision),file=path.join(dir,'batch with spaces.json');
            await fs.writeFile(file,json(request));
            const result=safeResult(await run([String(listener.port),'--json',file],session.token,undefined,alias),session.token,0);
            assert.equal(result.result.sourceChanged,false);assert.equal(result.result.sourceBytesAdded,0);
            assert.equal(notes[0].text,request.items[0].payload.text);assert.equal(calls,1);
            const replay=safeResult(await run([String(listener.port),'--json','-'],session.token,json(request)),session.token,0);
            assert.deepEqual(replay,result);assert.equal(calls,1);
            const stale=note(h.result.doc,h.result.revision,'stale');
            const denial=safeResult(await run([String(listener.port),'--json','-'],session.token,json(stale)),session.token,2);
            assert.equal(denial.error.code,'STALE_REVISION');assert.equal(calls,1);
            const forbidden={v:1,id:'save',op:'save',doc:h.result.doc,baseRevision:result.result.revision};
            const denied=safeResult(await run([String(listener.port),'--json','-'],session.token,json(forbidden)),session.token,2);
            assert.equal(denied.error.code,'FORBIDDEN');assert.equal(calls,1);
            assert.equal(await fs.readFile(file,'utf8'),JSON.stringify(request),'template was modified');
        }finally{await listener.stop();await fs.rm(dir,{recursive:true,force:true});}
    });
    test('malformed, oversized or secret-bearing input cannot open a socket or fall back through legacy alias',async()=>{
        const server=await scriptedServer((s,r)=>s.end(frame(replyFor(r)))),t=token();
        const args=[String(server.port),'--json','-'],dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-sip-client-input-'));
        try{
            for(const input of [Buffer.from([0xc0,0xaf]),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),json(hello)]),
                Buffer.from('{"v":1,"id":"a","\\u0069d":"b","op":"hello"}'),json({...hello,token:t}),json({...hello,id:t}),
                json({...hello,op:'eval',code:'1+1'}),Buffer.from('getIndex()'),Buffer.alloc(MAX_FRAME_BYTES+1,0x20)]){
                safeResult(await run(args,t,input),t,3);
            }
            safeResult(await run(args,undefined,json(hello)),t,3);
            safeResult(await run([String(server.port),'--json','-','--timeout-ms','bad'],t,json(hello),alias),t,3);
            safeResult(await run([String(server.port),'--json',dir],t),t,3);
            const big=path.join(dir,'big.json');await fs.writeFile(big,Buffer.alloc(MAX_FRAME_BYTES+1));
            safeResult(await run([String(server.port),'--json',big],t),t,3);
            assert.deepEqual(server.counts(),{connections:0,requests:0});
        }finally{await server.stop();await fs.rm(dir,{recursive:true,force:true});}
    });
    test('real TCP client accepts one fragmented UTF-8 response and prints exactly one JSON line',async()=>{
        const t=token();const server=await scriptedServer((s,r)=>{
            const a=replyFor(r);a.result.name='fixture🦉.js';const b=frame(a),at=b.indexOf(Buffer.from('🦉'));
            s.write(b.subarray(0,at+1));setTimeout(()=>s.write(b.subarray(at+1)),5);
        });
        try{
            const result=await run([String(server.port),'--json','-'],t,json(hello));
            assert.equal(result.stdout.trimEnd().split('\n').length,1);
            assert.equal(safeResult(result,t,0).result.name,'fixture🦉.js');assert.equal(server.counts().requests,1);
        }finally{await server.stop();}
    });
    test('real TCP client refuses incompatible, malformed, uncorrelated, credential-bearing and multiple replies without retry',async()=>{
        const t=token();const cases=[
            (s,r)=>s.end('Result: legacy\0'),
            (s,r)=>s.end(Buffer.from([0xc0,0xaf,0])),
            (s,r)=>s.end(Buffer.from(JSON.stringify(replyFor(r)).replace('"id":"hello"','"id":"hello","\\u0069d":"other"')+'\0')),
            (s,r)=>s.end(frame({...replyFor(r),id:'other'})),
            (s,r)=>s.end(frame({...replyFor(r),op:'insert'})),
            (s,r)=>s.end(frame({v:1,id:null,op:null,ok:false,error:{code:'UNAUTHORIZED',message:'Invalid session credential.',retryable:false}})),
            (s,r)=>s.end(frame({v:1,id:r.id,op:r.op,ok:false,error:{code:'BAD_REQUEST',message:t,retryable:false}})),
            (s,r)=>s.end(Buffer.from(JSON.stringify({...replyFor(r),result:{...replyFor(r).result,name:t}}).replace(t,t.split('').map(c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join(''))+'\0')),
            (s,r)=>s.end(Buffer.concat([frame(replyFor(r)),frame(replyFor(r))])),
            (s,r)=>s.end(Buffer.alloc(MAX_FRAME_BYTES+1,0x41)),
            (s,r)=>s.end(json(replyFor(r))) // no delimiter
        ];
        for(const handler of cases){
            const server=await scriptedServer(handler);
            try{
                const a=await run([String(server.port),'--json','-'],t,json(hello));
                safeResult(a,t,4);assert.deepEqual(server.counts(),{connections:1,requests:1});
            }finally{await server.stop();}
        }
    });
    test('absolute deadline for slow response and lost insert reply does not retry; closed port is before-send failure',async()=>{
        const t=token();
        const slow=await scriptedServer((s,r)=>{
            const timer=setInterval(()=>{if(!s.destroyed)s.write(' ');},20);
            s.once('close',()=>clearInterval(timer));
        });
        try{
            const result=await run([String(slow.port),'--json','-','--timeout-ms','100'],t,json(note('d','r')));
            safeResult(result,t,4);assert.match(result.stderr,/deadline/i);assert.equal(slow.counts().requests,1);
        }finally{await slow.stop();}
        safeResult(await run([String(slow.port),'--json','-','--timeout-ms','500'],t,json(hello)),t,3);
    });
};
