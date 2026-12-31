'use strict';
const assert=require('node:assert/strict'),net=require('node:net'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{randomBytes,createHash}=require('node:crypto');
const web=path.resolve(__dirname,'../SpectralHtmlEditor/Spectralweb_vscode');
const {createNoteSession}=require(path.join(web,'lib/sipSession'));
const {startSipLoopback}=require(path.join(web,'lib/sipLoopback'));
const cli=path.join(__dirname,'sip_client.tcl');
const hello={v:1,id:'hello',op:'hello'},json=o=>Buffer.from(JSON.stringify(o),'utf8'),frame=o=>Buffer.concat([json(o),Buffer.from([0])]);
const token=()=>randomBytes(32).toString('base64url');
let checks=0;
function run(args,t,input,cwd=__dirname,script=cli){
    return new Promise((resolve,reject)=>{
        const env={...process.env};delete env.SPECTRAL_SESSION_TOKEN;if(t!==undefined)env.SPECTRAL_SESSION_TOKEN=t;
        const p=spawn(process.env.TCLSH||'tclsh',[script,...args],{env,cwd,windowsHide:true});
        let stdout='',stderr='';const timeout=setTimeout(()=>{p.kill();reject(Error('Tcl client hung'));},10000);
        p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',c=>stdout+=c);p.stderr.on('data',c=>stderr+=c);
        p.stdin.on('error',()=>{});p.stdin.end(input);
        p.once('error',e=>{clearTimeout(timeout);reject(e);});
        p.once('close',(code,signal)=>{clearTimeout(timeout);if(signal)reject(Error('CLI killed '+signal));else resolve({code,stdout,stderr});});
    });
}
function verify(r,t,code){checks++;assert.equal(r.code,code,JSON.stringify(r));if(t)assert.ok(!r.stdout.includes(t)&&!r.stderr.includes(t),'secret leaked');
    if(code===0||code===2){assert.equal(r.stderr,'');assert.equal(r.stdout.trimEnd().split(/\r?\n/).length,1);return JSON.parse(r.stdout);}
    assert.equal(r.stdout,'');assert.ok(r.stderr.trim());return r;
}
function reply(r){return {v:1,id:r.id,op:'hello',ok:true,result:{doc:'d',revision:'r0',name:'fixture🦉.js',grants:['rich.insert'],
    payloadKinds:['note'],positionKinds:['editor-edge'],indexSpaces:[],limits:{frameBytes:1048576,assetBytes:0,sessionAssetBytes:0}}};}
async function server(handler){
    const sockets=new Set();let connections=0,requests=0;
    const s=net.createServer(c=>{connections++;sockets.add(c);c.on('error',()=>{});c.on('close',()=>sockets.delete(c));let b=Buffer.alloc(0);
        c.on('data',d=>{b=Buffer.concat([b,d]);const i=b.indexOf(0);if(i<0)return;requests++;const r=JSON.parse(b.subarray(0,i).toString());b=b.subarray(i+1);handler(c,r);});});
    await new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res);});
    return {port:s.address().port,counts:()=>[connections,requests],stop:async()=>{for(const c of sockets)c.destroy();await new Promise(res=>s.close(res));}};
}
function request(doc,rev,id='batch'){
    return {v:1,id,op:'insert',doc,baseRevision:rev,items:[
        {target:{kind:'index',index:'2.end',space:'source',affinity:'after-rich'},payload:{kind:'note',text:'🦉 [error EXECUTED] $env(HOME)',id:'note_1'}},
        {target:{kind:'editor-edge',at:'end'},payload:{kind:'svg',svg:'<svg xmlns="http://www.w3.org/2000/svg"><text x="4" y="5">label</text></svg>',id:'svg_1',alt:'diagram'}}
    ]};
}
async function main(){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-tcl-sip-'));
    // Actual offline CLI contract: same parser/support checks without any
    // port or credential. The exact fixed status is deliberately not a SIP
    // response (no doc/revision/grant and no claim of a live insertion).
    const offlineArgs=['--check-json','-'],offlineExpected={ok:true,mode:'offline-template-check',sent:false,authorizationChecked:false,documentChecked:false},fake=token();
    const offlineTemplate=request('d','r0'),offlineFile=path.join(dir,'check request.json');
    await fs.writeFile(offlineFile,json(offlineTemplate));
    try{
        for(const [args,secret,input] of [[offlineArgs,undefined,json(hello)],[offlineArgs,'not-a-session-token',json(offlineTemplate)],[['--check-json',offlineFile],fake,undefined],
            [offlineArgs,undefined,json({v:1,id:'s',op:'save',doc:'d',baseRevision:'r0'})]]){
            assert.deepEqual(verify(await run(args,secret,input),secret,0),offlineExpected);
        }
        const examples=require(path.join(web,'test/fixtures/sip-v1.examples.json')),proposal={...examples.find(e=>e.request.op==='source.propose').request};delete proposal.token;
        assert.deepEqual(verify(await run(offlineArgs,undefined,json(proposal)),undefined,0),offlineExpected);
        assert.deepEqual(await fs.readFile(offlineFile),json(offlineTemplate));
        // Load the actual client, then make any actual credential read or
        // socket opening fail. Offline main must still work.
        const wrapper=path.join(dir,'offline guard.tcl');
        await fs.writeFile(wrapper,`source [lindex $argv 0]
proc rejectCredentialRead args {error {unexpected session credential read}}
trace add variable ::env(SPECTRAL_SESSION_TOKEN) read rejectCredentialRead
rename socket originalSocket
proc socket args {error {unexpected socket invocation}}
exit [::spectral_sip_client::main [list --check-json [lindex $argv 1]]]
`);
        assert.deepEqual(verify(await run([cli,offlineFile],fake,undefined,dir,wrapper),fake,0),offlineExpected);
        for(const input of [json({...hello,token:fake}),json({...hello,op:'eval'}),json({...hello,port:123}),Buffer.from([0xc0,0xaf]),Buffer.from('{"v":1,"id":"x","id":"y","op":"hello"}'),Buffer.alloc(1048577,32),
            json({v:1,id:'inspect',op:'inspect',doc:'d',view:'source'}),json({...offlineTemplate,items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'rich-html',html:'x'}}]})]){
            verify(await run(offlineArgs,fake,input),fake,3);
        }
        for(const args of [['--check-json'],['--check-json','-','--timeout-ms','100'],['123','--check-json','-']])verify(await run(args,fake,json(hello)),fake,3);
    }catch(e){await fs.rm(dir,{recursive:true,force:true});throw e;}
    let notes=[],revision='r0',saves=0;
    const source='\tconst owl = "🦉";\r\n',sourceHash=createHash('sha256').update(source).digest('hex');
    const adapter={getState:()=>({documentIdentity:'bound',revision,sourceHash,name:'fixture🦉.js'}),
        async insertNotes({items,expectedRevision}){assert.equal(expectedRevision,revision);notes.push(...items);revision='r1';return {revision,insertedIds:items.map(i=>i.payload.id)};},
        async saveCurrent({expectedRevision}){assert.equal(expectedRevision,revision);saves++;return {source:'already-current',rich:'saved',status:'saved'};}};
    const session=await createNoteSession(adapter,{allowSvg:true,allowSave:true,positionKinds:['index','editor-edge'],indexSpaces:['source']});
    const listener=await startSipLoopback(session),t=session.token;
    try{
        const args=[String(listener.port),'--json','-'];
        const h=verify(await run(args,t,json(hello)),t,0);assert.deepEqual(h.result.payloadKinds,['note','svg']);
        const r=request(h.result.doc,h.result.revision),file=path.join(dir,'batch with spaces.json');await fs.writeFile(file,json(r));
        const a=verify(await run([String(listener.port),'--json',file],t),t,0);
        assert.equal(a.result.sourceChanged,false);assert.deepEqual(JSON.parse(JSON.stringify(notes)),r.items);assert.equal(a.result.richItemsAdded,2);
        assert.deepEqual(verify(await run(args,t,json(r)),t,0),a);assert.equal(notes.length,2);
        assert.equal(verify(await run(args,t,json({...r,id:'stale'})),t,2).error.code,'STALE_REVISION');
        const save={v:1,id:'save',op:'save',doc:h.result.doc,baseRevision:a.result.revision};
        assert.equal(verify(await run(args,t,json(save)),t,0).result.savedRevision,'r1');
        assert.equal(saves,1);verify(await run(args,t,json(save)),t,0);assert.equal(saves,1);
        assert.deepEqual(await fs.readFile(file),json(r));
        if(process.platform!=='win32'){
            // A literal path beginning | is a file, never Tcl's pipeline syntax.
            await fs.writeFile(path.join(dir,'|literal-request.json'),json(hello));
            verify(await run([String(listener.port),'--json','|literal-request.json'],t,undefined,dir),t,0);
        }
    }finally{await listener.stop();await fs.rm(dir,{recursive:true,force:true});}
    const s=await server((c,r)=>c.end(frame(reply(r)))),secret=token(),args=[String(s.port),'--json','-'];
    try{
        for(const raw of [Buffer.from([0xc0,0xaf]),Buffer.from('{"v":1,"id":"a","\\u0069d":"b","op":"hello"}'),
            json({...hello,token:secret}),json({...hello,id:secret}),json({...hello,op:'eval'}),Buffer.alloc(1048577,32),
            json({v:1,id:'inspect',op:'inspect',doc:'d',view:'source'}),json({...request('d','r0'),items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'rich-html',html:'x'}}]})])
            verify(await run(args,secret,raw),secret,3);
        verify(await run(args,undefined,json(hello)),undefined,3);
        verify(await run(args,secret.slice(0,-1)+'B',json(hello)),secret,3);
        for(const a of [['001','--json','-'],['123','--host','x'],[String(s.port),'--json','-','--timeout-ms','99']])
            verify(await run(a,secret,json(hello)),secret,3);
        assert.deepEqual(s.counts(),[0,0]);
    }finally{await s.stop();}
    const frag=await server((c,r)=>{const b=frame(reply(r)),i=b.indexOf(Buffer.from('🦉'));c.write(b.subarray(0,i+1));setTimeout(()=>c.write(b.subarray(i+1)),5);});
    try{assert.equal(verify(await run([String(frag.port),'--json','-'],secret,json(hello)),secret,0).result.name,'fixture🦉.js');}finally{await frag.stop();}
    for(const handler of [
        (c,r)=>c.end('Result: legacy\0'),
        (c,r)=>c.end(Buffer.from([0xc0,0xaf,0])),
        (c,r)=>c.end(Buffer.from(JSON.stringify(reply(r)).replace('"id":"hello"','"id":"hello","\\u0069d":"other"')+'\0')),
        (c,r)=>c.end(frame({...reply(r),id:'other'})),
        (c,r)=>c.end(frame({...reply(r),op:'insert'})),
        (c,r)=>c.end(frame({v:1,id:null,op:null,ok:false,error:{code:'UNAUTHORIZED',message:'no',retryable:false}})),
        (c,r)=>c.end(frame({v:1,id:r.id,op:r.op,ok:false,error:{code:'BAD_REQUEST',message:secret,retryable:false}})),
        (c,r)=>c.end(Buffer.from(JSON.stringify({...reply(r),result:{...reply(r).result,name:secret}}).replace(secret,secret.split('').map(x=>'\\u'+x.charCodeAt(0).toString(16).padStart(4,'0')).join(''))+'\0')),
        (c,r)=>c.end(frame({...reply(r),result:{...reply(r).result,grants:['rich.insert','rich.insert']}})),
        (c,r)=>c.end(Buffer.concat([frame(reply(r)),frame(reply(r))])),
        (c,r)=>c.end(Buffer.alloc(1048577,65)),
        (c,r)=>c.end(json(reply(r)))
    ]){
        const bad=await server(handler);try{verify(await run([String(bad.port),'--json','-'],secret,json(hello)),secret,4);assert.deepEqual(bad.counts(),[1,1]);}finally{await bad.stop();}
    }
    const insert=request('d','r0');
    const result={doc:'d',revision:'r1',applied:2,sourceBytesAdded:0,richItemsAdded:2,insertedIds:['note_1','svg_1'],saveRequested:false,sourceChanged:false};
    for(const patch of [{doc:'other'},{revision:'r0'},{applied:1},{richItemsAdded:1},{insertedIds:['note_1','note_1']},{insertedIds:['note_1','wrong']},{sourceChanged:true},{sourceBytesAdded:1}]){
        const b=await server((c,r)=>c.end(frame({v:1,id:r.id,op:r.op,ok:true,result:{...result,...patch}})));
        try{verify(await run([String(b.port),'--json','-'],secret,json(insert)),secret,4);}finally{await b.stop();}
    }
    const styled={v:1,id:'styled',op:'insert',doc:'d',baseRevision:'r0',items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'styled-text',text:'  Literal 日本語 🦉  ',style:{bold:true}}}]};
    const imageBytes=require(path.join(web,'test/review-png-thumbnail-tests.js')).png();
    const image={...styled,id:'png',items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'media',presentation:'image',alt:'literal 🦉',asset:{kind:'inline',mime:'image/png',base64:imageBytes.toString('base64'),sha256:createHash('sha256').update(imageBytes).digest('hex')}}}]};
    for(const p of [styled,image])for(const ids of [[],['extra','other']]){
        const b=await server((c,r)=>c.end(frame({v:1,id:r.id,op:r.op,ok:true,result:{doc:'d',revision:'r1',applied:1,sourceBytesAdded:0,richItemsAdded:1,insertedIds:ids,saveRequested:false,sourceChanged:false}})));
        try{verify(await run([String(b.port),'--json','-'],secret,json(p)),secret,4);}finally{await b.stop();}
    }
    for(const patch of [{doc:'other'},{revision:'r1'},{savedRevision:'r1'},{status:'already-saved'},{source:'not-applicable'}]){
        const b=await server((c,r)=>c.end(frame({v:1,id:r.id,op:r.op,ok:true,result:{doc:'d',revision:'r0',savedRevision:'r0',name:'x',source:'already-current',rich:'saved',status:'saved',...patch}})));
        try{verify(await run([String(b.port),'--json','-'],secret,json({v:1,id:'save',op:'save',doc:'d',baseRevision:'r0'})),secret,4);}finally{await b.stop();}
    }
    const stageChunk={v:1,id:'chunk',op:'asset.chunk',doc:'d',handle:'h',offset:3,base64:'AAE='};
    const stageSeal={v:1,id:'seal',op:'asset.seal',doc:'d',handle:'h'};
    for(const [request,receipt] of [[stageChunk,{handle:'wrong',nextOffset:5}],[stageChunk,{handle:'h',nextOffset:6}],
        [stageSeal,{handle:'wrong',mime:'audio/wav',bytes:60,sha256:'0'.repeat(64)}]]){
        const target=await server((c,r)=>c.end(frame({v:1,id:r.id,op:r.op,ok:true,result:receipt})));
        try{verify(await run([String(target.port),'--json','-'],secret,json(request)),secret,4);}finally{await target.stop();}
    }
    const slow=await server(c=>{const timer=setInterval(()=>{if(!c.destroyed)c.write(' ');},15);c.once('close',()=>clearInterval(timer));});
    try{const r=verify(await run([String(slow.port),'--json','-','--timeout-ms','100'],secret,json(insert)),secret,4);
        assert.match(r.stderr,/deadline/i);assert.deepEqual(slow.counts(),[1,1]);}finally{await slow.stop();}
    verify(await run([String(slow.port),'--json','-','--timeout-ms','500'],secret,json(hello)),secret,3);
    console.log('Tcl SIP CLI: '+checks+' real child process checks, actual Node session and hostile loopback receipts; no fallback or retry.');
    // Exercise actual provider/host/VM bridge + persistence, not merely
    // the session's mock adapter. Default web tests still use Node.
    const selected=[];
    require(path.join(web,'test/sip-editor-adapter-tests.js'))((name,fn)=>{
        if(name.startsWith('actual indexed host/session/') ||
           name.startsWith('mixed live static SVG and notes') ||
           name.startsWith('explicit styled grant') ||
           name.startsWith('explicit inline PNG grant') ||
           name.startsWith('explicit inline WAV grant') ||
           name.startsWith('explicit staged media grant') ||
           name.startsWith('explicit larger staged WAV grant') ||
           name.startsWith('actual provider separately granted Save') ||
           name.startsWith('separate locally granted passive-reference TCP session'))selected.push([name,fn]);
    });
    assert.equal(selected.length,9);
    process.env.SPECTRAL_TEST_TCL_CLIENT='1';
    try{for(const [name,fn] of selected){await fn();console.log('Tcl CLI actual adapter: '+name);}}
    finally{delete process.env.SPECTRAL_TEST_TCL_CLIENT;}

}
main().catch(e=>{console.error(e);process.exitCode=1;});
