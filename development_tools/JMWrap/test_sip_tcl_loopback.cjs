'use strict';
const assert=require('node:assert/strict'),net=require('node:net'),path=require('node:path'),{spawn}=require('node:child_process');
const {parseRequest,isResponse}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/sipProtocol');
const nodeCli=path.resolve(__dirname,'../SpectralHtmlEditor/Spectralweb_vscode/sip_client.cjs');
const tclCli=path.join(__dirname,'sip_client.tcl');
const tcl=process.env.TCLSH||'tclsh';
const json=o=>Buffer.from(JSON.stringify(o),'utf8'),frame=o=>Buffer.concat([json(o),Buffer.from([0])]);
let checks=0;
async function fixture(){
    const child=spawn(tcl,[path.join(__dirname,'test_sip_loopback_driver.tcl')],{windowsHide:true});
    let stderr='',out='';child.stderr.setEncoding('utf8');child.stderr.on('data',x=>stderr+=x);
    child.stdout.setEncoding('ascii');
    const ready=new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Tcl fixture did not start')),10000);
        child.stdout.on('data',x=>{out+=x;const i=out.indexOf('\n');if(i<0)return;clearTimeout(timer);
            const m=/^([A-Za-z0-9_-]{43}) ([0-9a-f]{32}) ([0-9]+)$/.exec(out.slice(0,i).trim());
            if(!m)reject(Error('Invalid fixture handshake'));else resolve({token:m[1],doc:m[2],port:Number(m[3])});});
        child.once('error',e=>{clearTimeout(timer);reject(e);});
        child.once('exit',()=>{clearTimeout(timer);reject(Error('Fixture exited before ready'));});
    });
    let state;
    try{state=await ready;}catch(e){child.kill();throw e;}
    let stopped=false;
    return {...state,stop:async()=>{
        if(stopped)return;stopped=true;
        if(child.exitCode!==null){assert.equal(child.exitCode,0,stderr);return;}
        await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>{child.kill();reject(Error('Tcl fixture shutdown timed out'));},5000);
            child.once('close',code=>{clearTimeout(timer);try{assert.equal(code,0,stderr);assert.equal(stderr,'');resolve();}catch(e){reject(e);}});
            child.stdin.on('error',()=>{});child.stdin.end('stop\n');
        });
    }};
}
function cli(s,req,useTcl=false,expected=0){
    return new Promise((resolve,reject)=>{
        const p=spawn(useTcl?tcl:process.execPath,[useTcl?tclCli:nodeCli,String(s.port),'--json','-','--timeout-ms','5000'],
            {windowsHide:true,env:{...process.env,SPECTRAL_SESSION_TOKEN:s.token}});
        let out='',err='';p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);
        const timer=setTimeout(()=>{p.kill();reject(Error('CLI timeout'));},10000);
        p.stdin.on('error',()=>{});p.stdin.end(json(req));
        p.once('error',e=>{clearTimeout(timer);reject(e);});p.once('close',code=>{clearTimeout(timer);try{
            assert.equal(code,expected,err);assert.equal(err,'');assert.ok(!out.includes(s.token));const r=JSON.parse(out);assert.ok(isResponse(r));checks++;resolve(r);
        }catch(e){reject(e);}});
    });
}
function raw(s,chunks,replyExpected=true,maxMs=0){
    const start=Date.now();
    return new Promise((resolve,reject)=>{
        const c=net.connect({host:'127.0.0.1',port:s.port});let b=Buffer.alloc(0),settled=false;
        const timer=setTimeout(()=>{c.destroy();if(!settled){settled=true;reject(Error('Raw transport failed to close'));}},6000);
        c.on('error',e=>{if(replyExpected&&!settled){settled=true;clearTimeout(timer);reject(e);}});
        c.on('data',d=>{b=Buffer.concat([b,d]);});
        c.once('close',()=>{clearTimeout(timer);if(settled)return;settled=true;try{
            if(replyExpected){assert.equal(b.at(-1),0);const r=JSON.parse(b.subarray(0,-1).toString());assert.ok(isResponse(r));assert.ok(!JSON.stringify(r).includes(s.token));checks++;resolve(r);}
            else{assert.equal(b.length,0);if(maxMs)assert.ok(Date.now()-start<maxMs,'refusal waited for connection timeout');checks++;resolve(null);}
        }catch(e){reject(e);}});
        c.once('connect',async()=>{for(const chunk of chunks){if(c.destroyed)break;c.write(chunk);await new Promise(r=>setTimeout(r,10));}});
    });
}
const h=(id='hello')=>({v:1,id,op:'hello'});
const note=(s,rev,id='note',text='literal [exec] 🦉')=>({v:1,id,op:'insert',doc:s.doc,baseRevision:rev,
    items:[{target:{kind:'index',index:'1.0',space:'source',affinity:'after-rich'},payload:{kind:'note',id:'note_'+id,text}}]});
async function main(){
    const s=await fixture();
    try{
        const hello=await cli(s,h());assert.equal(hello.result.doc,s.doc);assert.equal(hello.result.name,'fixture🦉.js');
        assert.deepEqual(hello.result.grants,['rich.insert']);
        const n=note(s,hello.result.revision);
        const a=await cli(s,n,true);assert.equal(a.result.sourceChanged,false);assert.equal(a.result.revision,'r1');
        assert.deepEqual(await cli(s,n),a); // cross-language replay
        const stale=await cli(s,note(s,'r0','stale'),true,2);assert.equal(stale.error.code,'STALE_REVISION');
        const conflict=await cli(s,{...n,baseRevision:'r1'},false,2);assert.equal(conflict.error.code,'ID_CONFLICT');
        const denied=await cli(s,{v:1,id:'save',op:'save',doc:s.doc,baseRevision:'r1'},true,2);assert.equal(denied.error.code,'FORBIDDEN');
        const proposal=await cli(s,{v:1,id:'source-proposal',op:'source.propose',doc:s.doc,baseRevision:'r1',items:[{target:{kind:'index',index:'1.0',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'literal',eol:'verbatim'}}]},false,2);assert.equal(proposal.error.code,'FORBIDDEN');
        const tclProposal=await cli(s,{v:1,id:'tcl-source-proposal',op:'source.propose',doc:s.doc,baseRevision:'r1',items:[{target:{kind:'index',index:'1.0',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'literal',eol:'verbatim'}}]},true,2);assert.equal(tclProposal.error.code,'FORBIDDEN');
        const wrong=await raw(s,[frame({...h('wrong'),token:'A'.repeat(43)})]);assert.equal(wrong.error.code,'UNAUTHORIZED');
        const malformed=await raw(s,[Buffer.from([0xc0,0xaf,0])]);assert.equal(malformed.error.code,'BAD_JSON');
        const secret=await raw(s,[frame({...note(s,'r1','secret',s.token),token:s.token})]);assert.equal(secret.error.code,'BAD_REQUEST');
        const r=note(s,'r1','fragment');const f=frame({...r,token:s.token});parseRequest(f.subarray(0,-1));
        const i=f.indexOf(Buffer.from('🦉'));const fragmented=await raw(s,[f.subarray(0,i+1),f.subarray(i+1,-1),f.subarray(-1)]);assert.equal(fragmented.result.revision,'r2');
        // Multiple frames in one read: reject entirely. No second dispatch.
        const p=frame({...note(s,'r2','pipelined'),token:s.token});
        await raw(s,[Buffer.concat([p,p])],false,2200);
        await raw(s,[Buffer.alloc(1048577,65)],false,2200);
        // Truncated frame and silent/slow clients expire absolutely.
        await raw(s,[Buffer.from('{"v":1')],false);
        // Progress cannot extend the absolute connection deadline.
        const start=Date.now();
        await new Promise((resolve,reject)=>{
            const c=net.connect({host:'127.0.0.1',port:s.port});
            const stop=setTimeout(()=>{c.destroy();reject(Error('slow trickle bypassed absolute timeout'));},4500);
            const tick=setInterval(()=>{if(!c.destroyed)c.write(' ');},180);
            c.on('error',()=>{});c.on('data',()=>reject(Error('unexpected trickle reply')));
            c.once('close',()=>{clearInterval(tick);clearTimeout(stop);resolve();});
        });
        assert.ok(Date.now()-start<4200);checks++;
        const last=await cli(s,h('after'));
        assert.equal(last.result.revision,'r2');
        // Four held connections consume the cap; fifth is refused.
        const held=[];
        try{
            for(let j=0;j<4;j++){const c=net.connect({host:'127.0.0.1',port:s.port});c.on('error',()=>{});await new Promise(res=>c.once('connect',res));held.push(c);await new Promise(r=>setTimeout(r,25));}
            await raw(s,[frame({...h('overcap'),token:s.token})],false,2200);
        }finally{for(const c of held)c.destroy();}
        await new Promise(r=>setTimeout(r,50));
        // Aggregate request capacity: hold 2x 900 KiB, refuse third
        // > remaining aggregate. All sockets are local and disposable.
        const partial=[];
        try{
            for(let j=0;j<2;j++){const c=net.connect({host:'127.0.0.1',port:s.port});c.on('error',()=>{});await new Promise(res=>c.once('connect',res));partial.push(c);await new Promise((res,rej)=>c.write(Buffer.alloc(900000,65),e=>e?rej(e):res()));}
            await new Promise(r=>setTimeout(r,100));
            await raw(s,[Buffer.alloc(400000,65)],false,2200);
        }finally{for(const c of partial)c.destroy();}
        await new Promise(r=>setTimeout(r,50));
        assert.equal((await cli(s,h('final'),true)).result.revision,'r2');
    }finally{await s.stop();}
    const refused=await new Promise(res=>{const c=net.connect({host:'127.0.0.1',port:s.port});c.once('error',()=>res(true));c.once('connect',()=>{c.destroy();res(false);});});
    assert.ok(refused);checks++;
    console.log('Tcl SIP loopback: '+checks+' real TCP checks; Node/Tcl CLI, cross-language replay, limits, refusal and shutdown.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
