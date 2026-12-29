'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module'),{createHash}=require('node:crypto');
const {createSipEditorAdapter}=require('../lib/sipEditorAdapter'),{projectSource}=require('../lib/sourceProjection'),{nativeNoteMarkup}=require('../lib/sipNativeNote'),{extractEditorInnerHtml}=require('../lib/spectralwebCore'),{sendRequest,prepareRequest,validateReply}=require('../sip_client.cjs'),{canonical}=require('../lib/sipProtocol');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex'),item=(index,text,affinity='after-rich')=>({target:{kind:'index',space:'source',index,affinity},payload:{kind:'source',text,eol:'verbatim'}});
async function fixture(mode){
    const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-source-proposal-host-')),S=path.join(dir,'fixture.js'),H=S+'.html',root=path.resolve(__dirname,'../../../'),recoveries=new Set();
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p,with:v=>uri(v.path??p)}),disp=()=>({dispose(){}});
    const legacy=mode==='legacy',source=legacy?fs.readFileSync(path.join(root,'kdtree.js'),'utf8'):'abc',note=nativeNoteMarkup('original','Keep this note'),fragment=legacy?extractEditorInnerHtml(fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8')):'a'+note+'bc',eol=legacy?'\r\n':'\n';
    const html=legacy?fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'):'<html><body><div id="editor">'+fragment+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:source})+'</script></body></html>';
    const items=legacy?[item('4.3','/*A*/ '),item('5.3','/*B*/ ')]:[item('1.1','X','before-rich'),item('1.1','Y','after-rich')],lines=source.split(eol);if(legacy){lines[3]=lines[3].slice(0,3)+'/*A*/ '+lines[3].slice(3);lines[4]=lines[4].slice(0,3)+'/*B*/ '+lines[4].slice(3);}else lines[0]='aXYbc';const expected=lines.join(eol);
    let current=source,rich={epoch:4,plainText:projectSource(source),editorHtml:fragment},token,provider,nativeCalls=0,swaps=0,modalCount=0,modePicks=0,recoveryNotes=0,port;
    const commands=new Map(),subs=[],notices=[],warnings=[];
    const doc={uri:uri(S),isDirty:false,isClosed:false,isUntitled:false,version:7,eol:legacy?2:1,getText:()=>current,
        positionAt(n){const ls=current.split(eol);let line=0;while(line<ls.length-1&&n>ls[line].length){n-=ls[line].length+eol.length;line++;}return {line,character:n};},offsetAt(p){return current.split(eol).slice(0,p.line).reduce((n,x)=>n+x.length+eol.length,0)+p.character;}};
    const state={refreshGeneration:'g',refreshReady:true,conflicted:false,plainText:source,editorHtml:fragment,lastSavedEditorHtml:fragment,cleanLiveHtml:fragment,cleanLivePlain:projectSource(source),companionFingerprint:sha(html)};
    const target={document:doc,async edit(fn,opts){nativeCalls++;assert.equal(provider.applyingEdit.get(S),expected);assert.deepEqual(opts,{undoStopBefore:true,undoStopAfter:true});const edits=[];fn({insert:(p,t)=>edits.push([doc.offsetAt(p),t])});for(const [at,t] of edits.slice().reverse())current=current.slice(0,at)+t+current.slice(at);assert.equal(current,expected);doc.version++;doc.isDirty=true;return true;}};
    const panel={active:true,visible:true,webview:{postMessage:async m=>{notices.push(m);return true;}}},bridge={snapshot:async()=>({ok:true,snapshot:{...rich}}),probePreview:async f=>({ok:true,generation:'g',epoch:rich.epoch,preparedHtml:f.candidate,plainText:f.expectedProjection}),refreshPreview:async f=>{swaps++;rich={epoch:5,plainText:f.expectedProjection,editorHtml:f.candidate};if(mode==='lost-cas')throw Error('lost');return {ok:true,generation:f.nextGeneration,preparedHtml:f.candidate,snapshot:{...rich}};}};
    // Actual production queue/state adapter, actual loopback server and Node client.
    let queue=Promise.resolve();const enqueueEdit=fn=>{const q=queue.then(fn);queue=q.catch(()=>{});return q;};
    const control={document:doc,panel,current:()=>true,bridge,enqueueEdit,session:null,listener:null};
    class Position{constructor(line,character){this.line=line;this.character=character;}}
    const collect=m=>{const x=String(m).match(/Recovery: ("(?:[^"\\]|\\.)*")/);if(x)recoveries.add(JSON.parse(x[1]));};
    const vscode={Uri:{file:uri,parse:uri,joinPath:(u,n)=>uri(path.join(u.fsPath,n))},EndOfLine:{LF:1,CRLF:2},Position,ViewColumn:{Beside:-2},env:{clipboard:{writeText:async t=>{token=t;}}},commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{isTrusted:true,textDocuments:[doc],getConfiguration:()=>({get:()=> 'off'}),onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp,fs:{readFile:async u=>fs.readFileSync(u.fsPath),writeFile:async(u,b)=>fs.writeFileSync(u.fsPath,b)}},window:{registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},
        showInformationMessage:m=>{collect(m);notices.push(m);},showWarningMessage:async(m,opt,button)=>{collect(m);if(opt?.modal){if(button==='Start source proposal session')return mode==='start-cancel'?undefined:button;modalCount++;assert.match(opt.detail,/Incoming staged proposal/);assert.match(opt.detail,legacy?/unique-normalized-origin/:/exact-raw-eol/);if(mode==='review-cancel')return undefined;return button;}warnings.push(m);},
        showQuickPick:async offers=>{modePicks++;assert.ok(legacy);assert.match(offers[0].label,/legacy/);return offers[0];},showOpenDialog(){throw Error('Incoming proposal must not open a file picker.');},showTextDocument:async()=>target}};
    let result;
    try{
        fs.writeFileSync(S,source);fs.writeFileSync(H,html);const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?vscode:req(n),{exports:{}}).activate({subscriptions:subs,extensionUri:uri(path.dirname(entry))});
        provider.sipControls.set(S,control);provider.stateByDocument.set(S,state);provider.panelsByDocument.set(S,panel);
        control.adapter=createSipEditorAdapter({document:doc,identity:'fixture-identity',name:'fixture.js',bridge,enqueueEdit,getHostState:()=>state,projectSource,isCurrent:control.current,acceptSnapshot:()=>{throw Error('Proposal must not accept/modify snapshot.');}});
        const preserve=provider.preserveRefreshDraft.bind(provider);provider.preserveRefreshDraft=async(...args)=>{recoveryNotes++;return preserve(...args);};
        if(mode==='start-dirty-rich')rich={...rich,epoch:5,editorHtml:fragment+'<b></b>'};
        await commands.get('spectralweb.startSipSourceProposalSession')();
        if(mode==='start-cancel'||mode==='start-dirty-rich'){assert.equal(control.session,null);assert.equal(token,undefined);assert.equal(nativeCalls,0);return;}
        assert.equal(control.sessionKind,'source-proposal');assert.equal(typeof token,'string');port=control.listener.port;
        const send=(id,op,fields={})=>sendRequest({port,request:prepareRequest(Buffer.from(JSON.stringify({v:1,id,op,...fields})),token)});
        const h=await send('hello','hello');assert.deepEqual(h.result.grants,['source.propose']);assert.deepEqual(h.result.payloadKinds,['source']);
        const r={doc:h.result.doc,baseRevision:h.result.revision,items};const p=await send('p','source.propose',r);assert.equal(p.result.status,'pending-local-review');assert.equal(p.result.applied,false);assert.equal(p.result.sourceChanged,false);assert.equal(p.result.sourceChanged,false);assert.equal(p.result.itemsSha256,sha(canonical(items)));assert.equal(nativeCalls,0);assert.equal(swaps,0);assert.equal(doc.isDirty,false);assert.equal(current,source);assert.equal(state.editorHtml,fragment);assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);
        assert.deepEqual(await send('p','source.propose',r),p);assert.equal((await send('insert','insert',r)).error.code,'FORBIDDEN');assert.equal((await send('save','save',{doc:h.result.doc,baseRevision:h.result.revision})).error.code,'FORBIDDEN');
        await provider.startActiveSipNoteSession();assert.equal(control.sessionKind,'source-proposal');await provider.handleStartCmdServer(panel.webview,doc,{port:35414,requestId:'legacy-blocked'});assert.ok(notices.some(m=>m?.requestId==='legacy-blocked'&&!m.ok));
        if(mode==='replace-file'){fs.renameSync(H,H+'.old');fs.writeFileSync(H,html);}
        if(mode==='stale')doc.version++;
        if(mode==='wrong-tab')panel.active=false;
        result=await commands.get('spectralweb.reviewIncomingSourceProposal')();if(result?.recoveryDirectory)recoveries.add(result.recoveryDirectory);
        assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);
        if(mode==='wrong-tab'){assert.ok(control.session);assert.equal(nativeCalls,0);panel.active=true;await commands.get('spectralweb.stopSipSourceProposalSession')();assert.equal(control.session,null);return;}
        assert.equal(control.session,null);assert.equal(control.listener,null);assert.equal(control.sessionKind,undefined);
        if(['ok','legacy'].includes(mode)){assert.equal(result?.status,'verified-unsaved-editors',warnings.join(' '));assert.equal(nativeCalls,1);assert.equal(swaps,1);assert.equal(current,expected);assert.equal(doc.isDirty,true);assert.equal(state.sipSaveRequiresReview,true);assert.equal(modalCount,1);assert.equal(modePicks,legacy?1:0);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(result.recoveryDirectory,'insertion-items.json'),'utf8')),items);if(legacy){assert.equal((rich.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((rich.editorHtml.match(/<svg\b/g)||[]).length,21);}}
        else if(mode==='lost-cas'){assert.equal(result?.status,'uncertain');assert.equal(nativeCalls,1);assert.equal(swaps,1);assert.equal(state.conflicted,true);assert.equal(state.combinedAdoptionUncertain,true);assert.equal(recoveryNotes,1);}
        else{assert.equal(nativeCalls,0);assert.equal(swaps,0);assert.equal(current,source);assert.equal(state.conflicted,false);assert.equal(modalCount,mode==='review-cancel'?1:0);}
        await assert.rejects(send('replay-after-take','source.propose',r),e=>e.exitCode===3);
    }finally{if(provider){if(control.session||control.listener)await provider.stopSipControl(control);provider.sipControls.clear();}for(const s of subs)s.dispose?.();for(const d of recoveries){assert.ok(path.basename(d).startsWith('spectral-literal-adoption-'));fs.rmSync(d,{recursive:true,force:true});}fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    for(const mode of ['ok','legacy','start-cancel','start-dirty-rich','review-cancel','replace-file','stale','wrong-tab','lost-cas'])test('actual local source proposal start/TCP/handoff command: '+mode,()=>fixture(mode));
    test('Node client validates source proposal receipt as pending and exact unchanged revision/items digest/byte count',()=>{
        const ex=require('../../../spectral-protocol/spectral-insert-v1.examples.json').find(x=>x.request.op==='source.propose');const r=ex.request,reply=ex.response;
        assert.deepEqual(JSON.parse(JSON.stringify(validateReply(Buffer.from(JSON.stringify(reply)),r))),reply);
        for(const patch of [{revision:'new'},{itemsSha256:'0'.repeat(64)},{proposedSourceBytesAdded:1},{applied:true},{sourceChanged:true},{saveRequested:true},{status:'saved'}])
            assert.throws(()=>validateReply(Buffer.from(JSON.stringify({...reply,result:{...reply.result,...patch}})),r),e=>e.exitCode===4);
    });
};
