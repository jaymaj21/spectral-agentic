'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),net=require('node:net');
async function port(){
    const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function fixture(fn,{enabled=true}={}){
    const old=process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;if(enabled)process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY="1";else delete process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;
    const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry),m={exports:{}};
    let trusted=true,choose=async()=>undefined;const warnings=[],messages=[],other={postMessage:async()=>true};
    const mock={workspace:{get isTrusted(){return trusted;}},window:{showWarningMessage:async(text,options,button)=>{warnings.push({text,options,button});return choose();},showErrorMessage(){}}};
    new Function('require','module',fs.readFileSync(entry,'utf8'))(n=>n==='vscode'?mock:req(n),m);
    const provider=new m.exports.SpectralWebEditorProvider({}),doc={uri:{scheme:'file',toString:()=> 'file:///fixture.js'}};
    const web={async postMessage(message){messages.push(message);return true;}},panel={active:true,webview:web};provider.panelsByDocument.set(doc.uri.toString(),panel);
    try{await fn({provider,doc,web,panel,other,warnings,messages,setTrust:x=>trusted=x,setChoose:x=>choose=x});}
    finally{for(const [k,v] of provider.commandServers)await provider.closeCommandServer(k,v);if(old===undefined)delete process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;else process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY=old;}
}
const start=(f,p,id)=>f.provider.handleStartCmdServer(f.web,f.doc,{port:p,requestId:id});
module.exports=test=>{
    test('default-disabled legacy network evaluator cannot be enabled by a received request or native modal',()=>fixture(async f=>{
        const p=await port();f.setChoose(async()=> 'Start unsafe prototype');
        await f.provider.handleStartCmdServer(f.web,f.doc,{port:p,requestId:'forged-opt-in',unsafe:true,environment:{SPECTRAL_ENABLE_UNSAFE_LEGACY:'1'}});
        assert.equal(f.messages.at(-1).ok,false);assert.match(f.messages.at(-1).error,/disabled by default/);
        assert.equal(f.warnings.length,0);assert.equal(f.provider.commandServers.size,0);
        const probe=net.createServer();await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(p,'127.0.0.1',resolve)});await new Promise(r=>probe.close(r));
    },{enabled:false}));
    test('removing explicit legacy gate during modal or before any next command revokes listener',()=>fixture(async f=>{
        const p=await port();f.setChoose(async()=>{delete process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;return 'Start unsafe prototype'});
        await start(f,p,'revoked-modal');assert.equal(f.provider.commandServers.size,0);assert.match(f.messages.at(-1).error,/changed/);
        process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY='1';f.setChoose(async()=> 'Start unsafe prototype');await start(f,p,'approved');
        const entry=[...f.provider.commandServers.values()][0];assert.ok(entry.server.listening);
        const peer=net.createConnection(p,'127.0.0.1');await new Promise((r,j)=>{peer.once('connect',r);peer.once('error',j)});
        delete process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;
        const closed=new Promise((r,j)=>{peer.once('close',r);peer.once('error',j)});peer.write('1+1\0');await closed;
        assert.equal(f.messages.filter(m=>m.type==='cmdServerCommand').length,0);assert.equal(f.provider.commandServers.size,0);
    }));
    test('legacy eval listener refuses absent native consent, inactive/untrusted editor, and active SIP',()=>fixture(async f=>{
        const p=await port();await start(f,p,'declined');
        assert.equal(f.provider.commandServers.size,0);assert.equal(f.messages.at(-1).ok,false);assert.match(f.messages.at(-1).error,/declined/);
        assert.equal(f.warnings[0].options.modal,true);assert.match(f.warnings[0].options.detail,/unauthenticated/);assert.match(f.warnings[0].options.detail,/SIP\/1/);
        f.setTrust(false);await start(f,p,'untrusted');assert.equal(f.warnings.length,1);assert.equal(f.messages.at(-1).ok,false);
        f.setTrust(true);f.panel.active=false;await start(f,p,'inactive');assert.equal(f.warnings.length,1);assert.equal(f.messages.at(-1).ok,false);
        f.panel.active=true;f.provider.sipControls.set('fixture',{session:{}});await start(f,p,'sip');assert.equal(f.warnings.length,1);assert.equal(f.provider.commandServers.size,0);
    }));
    test('pending native prototype confirmation cannot be reused, raced or accepted after panel replacement',()=>fixture(async f=>{
        const p=await port();let release;f.setChoose(()=>new Promise(r=>release=r));
        const first=start(f,p,'first');assert.equal(f.provider.legacyStarting,true);
        await start(f,p,'second');assert.equal(f.warnings.length,1);assert.equal(f.messages.at(-1).ok,false);
        f.provider.panelsByDocument.set(f.doc.uri.toString(),{active:true,webview:f.other});release('Start unsafe prototype');await first;
        assert.equal(f.provider.commandServers.size,0);assert.equal(f.provider.legacyStarting,false);assert.match(f.messages.at(-1).error,/changed/);
    }));
    test('explicit temporary unsafe prototype consent binds socket to the current trusted webview and expires',()=>fixture(async f=>{
        const p=await port();f.setChoose(async()=> 'Start unsafe prototype');await start(f,p,'approved');assert.equal(f.messages.at(-1).ok,true);
        const [key,entry]=[...f.provider.commandServers.entries()][0];assert.equal(entry.server.address().address,'127.0.0.1');assert.ok(entry.expiresAt>Date.now()&&entry.expiresAt<=Date.now()+600000);assert.ok(entry.timer);
        const s=net.createConnection(p,'127.0.0.1');await new Promise((resolve,reject)=>{s.once('connect',resolve);s.once('error',reject);});
        try{
            const dispatched=new Promise(resolve=>{const previous=f.web.postMessage;f.web.postMessage=async m=>{await previous(m);if(m.type==='cmdServerCommand')resolve(m);return true;};});
            s.write('1+1\0');const m=await dispatched;assert.equal(m.command,'1+1');
            f.provider.handleCmdServerEvalResult(f.other,{requestId:m.requestId,ok:true,result:'forged'});
            assert.ok(f.provider.pendingCommandExecutions.has(m.requestId));
            const received=new Promise((resolve,reject)=>{s.once('data',resolve);s.once('error',reject);});
            f.provider.handleCmdServerEvalResult(f.web,{requestId:m.requestId,ok:true,result:'fixture-only'});
            assert.equal((await received).toString(),'Result: fixture-only\0');
            const closed=new Promise(resolve=>s.once('close',resolve));entry.expiresAt=Date.now()-1;s.write('1+1\0');await closed;
            assert.equal(f.messages.filter(x=>x.type==='cmdServerCommand').length,1);
        }finally{s.destroy();}
        await f.provider.closeCommandServer(key,entry);assert.equal(f.provider.commandServers.size,0);
    }));
    test('native startup acknowledgement rejection closes approved prototype immediately',()=>fixture(async f=>{
        const p=await port();f.setChoose(async()=> 'Start unsafe prototype');
        f.web.postMessage=async m=>{if(m.ok)throw Error('disposed webview');return true;};
        await start(f,p,'rejected');
        assert.equal(f.provider.commandServers.size,0);
        const probe=net.createServer();await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(p,'127.0.0.1',resolve);});await new Promise(r=>probe.close(r));
    }));
    test('same-document editor replacement closes previous approved native prototype',()=>fixture(async f=>{
        const p=await port();f.setChoose(async()=> 'Start unsafe prototype');await start(f,p,'approved');
        const entry=[...f.provider.commandServers.values()][0];assert.ok(entry.server.listening);
        // Enter actual provider replacement, then deliberately stop at the
        // fixture's unimplemented VS Code Uri API, before creating new DOM.
        await assert.rejects(f.provider.resolveCustomTextEditor(f.doc,{active:true,webview:f.other}),/joinPath/);
        assert.equal(f.provider.commandServers.size,0);
        assert.equal(entry.server.listening,false);
    }));

    test('failed legacy command delivery closes socket, pending request and listener',()=>fixture(async f=>{
        const p=await port();f.setChoose(async()=> 'Start unsafe prototype');await start(f,p,'approved');
        f.web.postMessage=async m=>{if(m.type==='cmdServerCommand')throw Error('disposed webview');return true;};
        const s=net.createConnection(p,'127.0.0.1');await new Promise((resolve,reject)=>{s.once('connect',resolve);s.once('error',reject);});
        try{
            const closed=new Promise((resolve,reject)=>{s.once('close',resolve);s.once('error',reject);});
            s.write('1+1\0');await closed;
            assert.equal(f.provider.pendingCommandExecutions.size,0);
            assert.equal(f.provider.commandServers.size,0);
        }finally{s.destroy();}
    }));

};
