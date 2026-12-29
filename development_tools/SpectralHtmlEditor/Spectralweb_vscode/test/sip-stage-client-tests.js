'use strict';
const assert=require('node:assert/strict'),net=require('node:net'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process'),{createHash,randomBytes}=require('node:crypto');
const {createNoteSession}=require('../lib/sipSession'),{startSipLoopback}=require('../lib/sipLoopback');
const {wav}=require('./sip-inline-wav-tests'),{png}=require('./review-png-thumbnail-tests'),{prepareInlinePng}=require('../lib/sipInlinePng');
const cli=path.join(__dirname,'../sip_stage_asset.cjs'),sha=b=>createHash('sha256').update(b).digest('hex');
const asset=(b,mime='audio/wav')=>({kind:'inline',mime,base64:b.toString('base64'),sha256:sha(b)});
const opts={allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowStage:true};
const wire=o=>Buffer.from(JSON.stringify(o),'utf8');
function run(port,doc,input,token,file='-',mode='--asset-json'){
    return new Promise((resolve,reject)=>{
        const env={...process.env};delete env.SPECTRAL_SESSION_TOKEN;if(token!==undefined)env.SPECTRAL_SESSION_TOKEN=token;
        const p=spawn(process.execPath,[cli,String(port),'--doc',doc,mode,file],{env,windowsHide:true});
        let stdout='',stderr='';p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',c=>stdout+=c);p.stderr.on('data',c=>stderr+=c);
        p.stdin.on('error',()=>{});p.stdin.end(input);p.once('error',reject);p.once('close',code=>resolve({code,stdout,stderr}));
    });
}
function checked(r,token,code){
    assert.equal(r.code,code,JSON.stringify(r));if(token)assert.ok(!r.stdout.includes(token)&&!r.stderr.includes(token));
    if(code===0){assert.equal(r.stderr,'');return JSON.parse(r.stdout);}
    assert.equal(r.stdout,'');assert.ok(r.stderr);return r;
}
async function hostile(handler){
    const seen=[],sockets=new Set(),srv=net.createServer(c=>{sockets.add(c);c.on('error',()=>{});c.on('close',()=>sockets.delete(c));let b=Buffer.alloc(0);
        c.on('data',d=>{b=Buffer.concat([b,d]);const i=b.indexOf(0);if(i<0)return;const r=JSON.parse(b.subarray(0,i));seen.push(r.op);handler(c,r);});});
    await new Promise((resolve,reject)=>{srv.once('error',reject);srv.listen(0,'127.0.0.1',resolve);});
    return {port:srv.address().port,seen,stop:async()=>{for(const c of sockets)c.destroy();await new Promise(r=>srv.close(r));}};
}
const send=(c,r,result)=>c.end(JSON.stringify({v:1,id:r.id,op:r.op,ok:true,result})+'\0');
const hello={doc:'target',revision:'r0',name:'document.js',grants:['rich.insert','asset.stage'],payloadKinds:['note','svg','styled-text','media'],positionKinds:['editor-edge'],indexSpaces:[],limits:{frameBytes:1048576,assetBytes:393216,sessionAssetBytes:1572864}};
module.exports=test=>{
    test('safe stage uploader verifies complete real loopback PNG/WAV transfers without inserting, then manual authorized insert works',async()=>{
        const source='\tconst owl = "🦉";\r\n',state={name:'fixture.js',documentIdentity:'bound',revision:'r0',sourceHash:sha(source)},seen=[];
        const adapter={getState:async()=>({...state}),insertNotes:async({items})=>{seen.push(...items);state.revision='r1';return {revision:'r1',insertedIds:items.map(x=>x.payload.id)};}};
        const s=await createNoteSession(adapter,opts),listener=await startSipLoopback(s),dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-stage-helper-'));
        try{
            const pcm=wav({channels:2,sampleRate:48000,frames:98000}),a=asset(pcm);
            const r=checked(await run(listener.port,s.doc,wire(a),s.token),s.token,0);
            assert.equal(r.doc,s.doc);assert.equal(r.mime,a.mime);assert.equal(r.sha256,a.sha256);assert.equal(r.bytes,pcm.length);assert.match(r.asset.handle,/^[A-Za-z0-9_-]+$/);
            assert.equal(r.asset.kind,'staged');assert.ok(Number.isInteger(r.expiresInSeconds)&&r.expiresInSeconds>0&&r.expiresInSeconds<=300);
            assert.equal(seen.length,0);assert.equal(state.revision,'r0');
            const original=png(),prepared=prepareInlinePng({kind:'media',presentation:'image',asset:asset(original,'image/png'),alt:''},'png');
            const image={kind:'inline',mime:'image/png',base64:prepared.descriptor.base64,sha256:prepared.canonicalSha256},file=path.join(dir,'prepared image.json');
            await fs.writeFile(file,wire(image));
            const ri=checked(await run(listener.port,s.doc,undefined,s.token,file),s.token,0);assert.equal(ri.sha256,image.sha256);assert.notEqual(ri.asset.handle,r.asset.handle);assert.equal(seen.length,0);
            assert.deepEqual(await fs.readFile(file),wire(image));
            const t={kind:'editor-edge',at:'end'},reply=await s.handle(wire({v:1,id:'manual',token:s.token,op:'insert',doc:s.doc,baseRevision:'r0',
                items:[{target:t,payload:{kind:'media',presentation:'audio',asset:r.asset,alt:'audio',id:'a'}},{target:t,payload:{kind:'media',presentation:'image',asset:ri.asset,alt:'image',id:'i'}}]}));
            assert.equal(reply.ok,true);assert.equal(reply.result.sourceBytesAdded,0);assert.deepEqual(seen.map(x=>x.payload.asset),[a,image]);assert.equal(state.sourceHash,sha(source));
        }finally{await listener.stop();await fs.rm(dir,{recursive:true,force:true});}
    });
    test('safe raw WAV uploader stages longer local PCM through real loopback, validates file before contacting listener',async()=>{
        const source='audio only',state={name:'raw.js',documentIdentity:'bound',revision:'r0',sourceHash:sha(source)},seen=[];
        const adapter={getState:async()=>({...state}),insertNotes:async({items})=>{seen.push(...items);state.revision='r1';return {revision:'r1',insertedIds:items.map(x=>x.payload.id)};}};
        const s=await createNoteSession(adapter,opts),listener=await startSipLoopback(s),dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-stage-long-'));
        try{
            const bytes=wav({sampleRate:16000,frames:480000}),file=path.join(dir,'30 seconds.wav');await fs.writeFile(file,bytes);
            const r=checked(await run(listener.port,s.doc,undefined,s.token,file,'--wav-file'),s.token,0);
            assert.equal(r.bytes,960044);assert.equal(r.sha256,sha(bytes));assert.equal(seen.length,0);assert.deepEqual(await fs.readFile(file),bytes);
            const reply=await s.handle(wire({v:1,id:'manual',token:s.token,op:'insert',doc:s.doc,baseRevision:'r0',items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'media',presentation:'audio',asset:r.asset,alt:'long',id:'audio'}}]}));
            assert.equal(reply.ok,true);assert.equal(reply.result.sourceBytesAdded,0);assert.equal(seen[0].payload.asset.base64,bytes.toString('base64'));
            assert.equal(seen[0][require('../lib/sipInlineMedia').LARGER_STAGED_WAV],true);
            const bad=path.join(dir,'too long.wav');await fs.writeFile(bad,wav({sampleRate:16000,frames:480001}));
            const secret=randomBytes(32).toString('base64url'),host=await hostile((c,r)=>send(c,r,hello));
            try{
                checked(await run(host.port,'target',undefined,secret,bad,'--wav-file'),secret,3);
                checked(await run(host.port,'target',undefined,secret,'-','--wav-file'),secret,3);
                assert.deepEqual(host.seen,[]);
            }finally{await host.stop();}
        }finally{await listener.stop();await fs.rm(dir,{recursive:true,force:true});}
    });
    test('safe stage uploader refuses local malformed/forged asset and wrong document or missing stage grant before reservation',async()=>{
        const t=randomBytes(32).toString('base64url'),a=asset(wav()),s=await hostile((c,r)=>send(c,r,hello)),dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-stage-refuse-'));
        try{
            for(const bad of [{...a,mime:'audio/mpeg'},{...a,sha256:'0'.repeat(64)},{...a,base64:'AA=='},{...a,path:'x'}, {kind:'staged',handle:'x'}])
                checked(await run(s.port,'target',wire(bad),t),t,3);
            checked(await run(s.port,'target',Buffer.from('{"kind":"inline","kind":"inline"}'),t),t,3);
            checked(await run(s.port,'target',wire(a),undefined),undefined,3);
            const f=path.join(dir,'asset.json');await fs.writeFile(f,wire(a));
            const locals=[dir,path.join(dir,'missing.json'),'\\\\server\\asset.json'];
            if(process.platform!=='win32'){const symlink=path.join(dir,'link.json');await fs.symlink(f,symlink);locals.push(symlink);}
            for(const candidate of locals){const r=checked(await run(s.port,'target',undefined,t,candidate),t,3);assert.ok(!r.stderr.includes(dir));}
            assert.deepEqual(s.seen,[]);
            checked(await run(s.port,'wrong',wire(a),t),t,2);assert.deepEqual(s.seen,['hello']);
        }finally{await s.stop();await fs.rm(dir,{recursive:true,force:true});}
        const denied=await hostile((c,r)=>send(c,r,{...hello,grants:['rich.insert'],limits:{...hello.limits,sessionAssetBytes:0}}));
        try{checked(await run(denied.port,'target',wire(a),t),t,2);assert.deepEqual(denied.seen,['hello']);}finally{await denied.stop();}
    });
    test('safe stage uploader rejects mismatched chunk/seal and lost reply without automatic retry or insertion',async()=>{
        const t=randomBytes(32).toString('base64url'),a=asset(wav()),length=Buffer.from(a.base64,'base64').length;
        for(const failure of ['begin','chunk','seal','lost','denial']){
            const s=await hostile((c,r)=>{
                if(r.op==='hello')return send(c,r,hello);
                if(r.op==='asset.begin')return failure==='begin'?send(c,r,{handle:'h',nextOffset:0,expiresInSeconds:301}):send(c,r,{handle:'h',nextOffset:0,expiresInSeconds:300});
                if(r.op==='asset.chunk'){
                    if(failure==='lost')return c.end();
                    if(failure==='denial')return c.end(JSON.stringify({v:1,id:r.id,op:r.op,ok:false,error:{code:'LIMIT',message:'capacity',retryable:false}})+'\0');
                    return send(c,r,{handle:'h',nextOffset:failure==='chunk'?length+1:length});
                }
                if(r.op==='asset.seal')return send(c,r,{handle:'h',mime:a.mime,bytes:length,sha256:'0'.repeat(64)});
                assert.fail('unexpected operation');
            });
            try{
                checked(await run(s.port,'target',wire(a),t),t,failure==='denial'?2:4);
                assert.deepEqual(s.seen,failure==='begin'?['hello','asset.begin']:failure==='seal'?['hello','asset.begin','asset.chunk','asset.seal']:['hello','asset.begin','asset.chunk']);
            }finally{await s.stop();}
        }
    });
};
