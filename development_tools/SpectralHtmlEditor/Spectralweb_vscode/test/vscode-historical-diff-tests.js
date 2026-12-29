'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {runPage,unpack}=require('./semantic-review-page-tests');
const {readHistoryPairs}=require('../lib/gitReviewObjects');
const {buildHistoricalVisualDiff}=require('../lib/vscodeHistoricalDiff');
const hash=x=>createHash('sha256').update(x).digest('hex');
const attack='</script><img src="https://example.invalid/no" onerror="globalThis.PWNED=1">';
const layer=(s,n)=>'<html><body><div id="editor">'+s+'<button class="note-button" id="n" data-message="'+Buffer.from(n).toString('base64')+'">N</button><svg id="chart" viewBox="0 0 40 20"><rect width="20" height="10"/></svg></div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const disp=()=>({dispose(){}});
const manyLayer=(s,n)=>layer(s,n).replace('<button class="note-button" id="n"',Array.from({length:200},(_,i)=>'<button class="note-button" id="hist-'+i+'" data-message="'+Buffer.from(n+' note '+i).toString('base64')+'">N</button>').join('')+'<button class="note-button" id="n"');
async function fixture(fn,{many=false,mapped=false}={}){
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-historical-ui-'));
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Spectral fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const source='program space.js',companion=source+'.html',S=path.join(dir,source),H=path.join(dir,companion);
        fs.writeFileSync(S,'x=1;');fs.writeFileSync(H,(many?manyLayer:layer)('x=1;','old note'));
        git('add','.');git('commit','-qm','before');const a=git('rev-parse','HEAD').trim();
        fs.writeFileSync(S,'x=2;');fs.writeFileSync(H,(many?manyLayer:layer)('x=2;',attack));
        if(mapped){fs.mkdirSync(path.join(dir,'new folder'));git('mv','--',source,'new folder/renamed.js');git('mv','--',companion,'new folder/renamed.js.html');}
        git('add','.');git('commit','-qm','after');const b=git('rev-parse','HEAD').trim();git('branch','review-right',b);
        fs.writeFileSync(S,'DIRTY SOURCE');fs.writeFileSync(H,'DIRTY COMPANION');
        const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p}),virtual=o=>({...o,authority:'',toString:()=>o.scheme+':'+o.path});
        const commands=new Map(),panels=[],providers=new Map(),warnings=[],opened=[],dialogs=[],inputs=[],saveQueue=[],subscriptions=[];
        let trusted=true,providerRegistrations=0,rewriteText=null;
        const prompt=[''+a,'refs/heads/review-right',source,companion],folder=[uri(dir)];
        const mock={ViewColumn:{Beside:-2,One:1},Uri:{file:uri,from:virtual},Range:class{constructor(start,end){this.start=start;this.end=end;}},
            commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
            workspace:{get isTrusted(){return trusted;},textDocuments:[],onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,
                registerTextDocumentContentProvider(s,p){providerRegistrations++;providers.set(s,p);return {dispose(){providers.delete(s);}};},
                async openTextDocument(u){
                    assert.equal(u.scheme,'spectral-history','never open the current working tree');
                    const content=providers.get(u.scheme).provideTextDocumentContent(u),text=rewriteText??content;
                    return {uri:u,isDirty:false,getText:()=>text,positionAt:offset=>({offset}),offsetAt:p=>p.offset};
                }},
            window:{registerCustomEditorProvider:disp,showWarningMessage:m=>warnings.push(m),showOpenDialog:async o=>{dialogs.push(o);return o.canSelectFolders?folder:undefined;},
                showInputBox:async o=>{inputs.push(o);return prompt.shift();},showSaveDialog:async()=>saveQueue.shift(),
                showTextDocument:async(doc,options)=>opened.push({doc,options}),
                createWebviewPanel(type,title,column,options){
                    const panel={type,title,column,options,visible:true,webview:{html:'',sent:[],onDidReceiveMessage(f){this.receive=f;return disp();},async postMessage(m){this.sent.push(m);return true;}},
                        onDidDispose(f){this.close=f;return disp();},onDidChangeViewState(f){this.show=f;return disp();},dispose(){this.close?.();}};
                    panels.push(panel);return panel;
                }}
        };
        const entry=path.resolve(__dirname,'../extension.js'),localRequire=Module.createRequire(entry);
        const load=new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};');
        load(n=>n==='vscode'?mock:localRequire(n),{exports:{}}).activate({extensionUri:uri(path.dirname(entry)),subscriptions});
        const open=async(mapped=false)=>{await commands.get(mapped?'spectralweb.openMappedHistoricalDiffReview':'spectralweb.openHistoricalDiffReview')();return panels.at(-1);};
        const idx=fs.readFileSync(path.join(dir,'.git','index')),head=git('rev-parse','HEAD');
        const untouched=()=>{assert.equal(fs.readFileSync(S,'utf8'),'DIRTY SOURCE');assert.equal(fs.readFileSync(H,'utf8'),'DIRTY COMPANION');assert.deepEqual(fs.readFileSync(path.join(dir,'.git','index')),idx);assert.equal(git('rev-parse','HEAD'),head);};
        try{await fn({dir,git,a,b,source,companion,panels,providers,warnings,opened,dialogs,inputs,saveQueue,prompt,folder,uri,open,untouched,
            setTrust:x=>trusted=x,providerRegistrations:()=>providerRegistrations,setRewriteText:x=>rewriteText=x});}
        finally{for(const p of panels)p.dispose();for(const s of subscriptions)s.dispose?.();}
    }finally{await fsp.rm(dir,{recursive:true,force:true});}
}
const message=(d,type,more={})=>({type,session:d.session,revision:d.revision,...more});
module.exports=test=>{
    test('native mapped historical command independently selects both right paths and opens pinned renamed source',()=>fixture(async f=>{
        f.prompt.push('new folder/renamed.js','new folder/renamed.js.html');
        const p=await f.open(true);assert.ok(p,f.warnings.join(' '));const d=unpack(p.webview.html).data;
        assert.equal(f.inputs.length,6);assert.equal(d.history.pathMapping,'explicitly-selected-right-pair');
        assert.equal(d.history.right.source.path,'new folder/renamed.js');assert.equal(d.history.right.companion.path,'new folder/renamed.js.html');
        await p.webview.receive(message(d,'openDiffSource',{side:'right',target:null}));assert.equal(f.opened.at(-1).doc.getText(),'x=2;');f.untouched();
    },{mapped:true}));
    test('native mapped historical prompt cancellation or missing pair creates no review panel',()=>fixture(async f=>{
        f.prompt.push('renamed.js',undefined);await f.open(true);assert.equal(f.panels.length,0);assert.equal(f.warnings.length,0);
        f.prompt.push(f.a,f.b,f.source,f.companion,'absent.js','other.html');await f.open(true);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/exact tree entry/);f.untouched();
    }));
    test('actual native historical palette path uses real Git worker, inert visual review, and only virtual committed navigation',()=>fixture(async f=>{
        const p=await f.open();assert.ok(p,f.warnings.join('\n'));const d=unpack(p.webview.html).data,u=runPage(p.webview.html,{webview:true});
        assert.equal(p.type,'spectralweb.historicalDiffReview');assert.equal(p.options.enableCommandUris,false);assert.deepEqual(p.options.localResourceRoots,[]);
        assert.equal(f.dialogs.length,1);assert.equal(f.inputs.length,4);assert.ok(f.dialogs[0].canSelectFolders&&!f.dialogs[0].canSelectFiles);
        assert.equal(f.providerRegistrations(),1);assert.equal(d.history.left.commit,f.a);assert.equal(d.history.right.commit,f.b);assert.equal(d.history.evidenceSha256,hash(JSON.stringify((({evidenceSha256,...e})=>e)(d.history))));
        assert.equal(d.branches.right.sourcePreview,'x=2;');assert.equal(d.source.count,1);assert.ok(u.find('h2','Pinned Git history'));assert.ok(u.find('button','Recheck captured blobs'));assert.ok(u.all().some(n=>n.tagName==='pre'&&n.textContent===attack));assert.equal(u.ctx.PWNED,undefined);
        await p.webview.receive(u.messages[0]);assert.match(p.webview.sent.at(-1).message,/captured committed blobs/);
        // Move the local ref after capture, current worktree still dirty.
        f.git('update-ref','refs/heads/review-right',f.a);
        u.find('button','Open right committed source').click();await p.webview.receive(u.messages.at(-1));
        assert.equal(f.opened.length,1);assert.equal(f.opened[0].doc.getText(),'x=2;');assert.equal(f.opened[0].doc.uri.scheme,'spectral-history');assert.ok(f.opened[0].doc.uri.path.includes(f.b.slice(0,12)));
        await p.webview.receive(message(d,'openDiffSource',{side:'left',target:{kind:'source-hunk',index:0}}));
        assert.equal(f.opened.at(-1).doc.getText(),'x=1;');assert.equal(f.opened.at(-1).options.selection.start.offset,2);
        assert.match(p.webview.sent.at(-1).message,/exact read-only/);
        await p.webview.receive({...message(d,'openDiffSource',{side:'left',target:null}),path:f.source});
        await p.webview.receive({...message(d,'openDiffSource',{side:'left',target:null}),session:'wrong'});
        assert.equal(f.opened.length,2);f.untouched();
    }));
    test('historical full audit export includes exact history while original content-binding remains compatible',()=>fixture(async f=>{
        const p=await f.open(),d=unpack(p.webview.html).data;const out=path.join(f.dir,'audit.json');
        f.saveQueue.push(f.uri(out));await p.webview.receive(message(d,'saveDiffAnnotationAudit'));
        const audit=JSON.parse(fs.readFileSync(out,'utf8'));assert.equal(audit.gitHistory.right.commit,f.b);assert.equal(audit.gitHistory.evidenceSha256,d.history.evidenceSha256);
        assert.equal(audit.binding.comparisonId,d.inputId);assert.ok(audit.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));
        const capture=readHistoryPairs({repo:f.dir,left:f.a,right:f.b,source:f.source,companion:f.companion});
        const direct=require('../lib/diffAnnotationReviewAudit').buildDiffAnnotationAudit(capture.inputs);
        assert.deepEqual(audit.binding,direct.binding);
        const prior=fs.readFileSync(out);f.saveQueue.push(f.uri(out));await p.webview.receive(message(d,'saveDiffAnnotationAudit'));
        assert.deepEqual(fs.readFileSync(out),prior);assert.equal(p.webview.sent.at(-1).type,'diffAuditError');
        f.untouched();
    }));
    test('historical virtual document isolation, cancellation, trust revocation and exact text mismatch refusal',()=>fixture(async f=>{
        const p=await f.open(),d=unpack(p.webview.html).data;const firstProvider=f.providers.get('spectral-history');
        f.setRewriteText('not captured');await p.webview.receive(message(d,'openDiffSource',{side:'right',target:null}));assert.equal(f.opened.length,0);
        f.setRewriteText(null);await p.webview.receive(message(d,'openDiffSource',{side:'right',target:null}));assert.equal(f.opened.length,1);const u=f.opened[0].doc.uri;
        assert.throws(()=>firstProvider.provideTextDocumentContent({toString:()=> 'spectral-history:/unknown'}));
        p.dispose();assert.throws(()=>firstProvider.provideTextDocumentContent(u));
        f.prompt.push(f.a,f.b,f.source,f.companion);const p2=await f.open();assert.notEqual(p2,p);assert.equal(f.providerRegistrations(),1);
        const d2=unpack(p2.webview.html).data;f.setTrust(false);await p2.webview.receive(message(d2,'checkDiffInputs'));assert.match(p2.webview.html,/Historical review unavailable/);
        const previous=f.dialogs.length;await f.open();assert.equal(f.dialogs.length,previous);
        f.setTrust(true);await f.open();assert.equal(f.panels.length,2); // cancelled at first input
        f.untouched();
    }));
    test('historical visual builder refuses altered captured bytes and renders offline pinned evidence',()=>fixture(f=>{
        const c=readHistoryPairs({repo:f.dir,left:f.a,right:f.b,source:f.source,companion:f.companion});
        const a=buildHistoricalVisualDiff(c);assert.equal(a.history.right.commit,f.b);assert.equal(a.session,null);
        c.inputs.right.source='tamper';assert.throws(()=>buildHistoricalVisualDiff(c),/byte evidence/);
    }));
    test('historical complete rich page uses pinned commits and exact virtual navigation after ref movement',()=>fixture(async f=>{
        const p=await f.open(),d=unpack(p.webview.html).data,u=runPage(p.webview.html,{webview:true});
        assert.ok(d.richPaging);assert.equal(d.richPaging.total,202);assert.equal(d.rich.changes.length,180);
        assert.ok(!d.rich.changes.some(c=>c.after?.id==='hist-199'));assert.ok(u.find('button','Search all 202 changes'));
        f.git('update-ref','refs/heads/review-right',f.a);
        const request=message(d,'requestDiffChangePage',{requestId:1,filter:'all',query:'hist-199',page:0});
        await p.webview.receive(request);const pg=p.webview.sent.at(-1);assert.equal(pg.type,'diffChangePage');assert.equal(pg.page.matched,1);
        const r=pg.page.rows[0].after;assert.equal(r.id,'hist-199');assert.ok(r.notePreview.includes('note 199'));
        await p.webview.receive(message(d,'openDiffSource',{side:'right',target:{kind:'paged-annotation',requestId:1,ordinal:r.ordinal}}));
        assert.equal(f.opened.at(-1).doc.getText(),'x=2;');assert.equal(f.opened.at(-1).doc.uri.scheme,'spectral-history');
        assert.equal(f.opened.at(-1).options.selection.start.offset,4);assert.ok(f.opened.at(-1).doc.uri.path.includes(f.b.slice(0,12)));
        assert.equal(d.contextPaging.total,202);
        const contextReq=message(d,'requestDiffContextPage',{requestId:1,filter:'review',query:'hist-199',page:0});
        await p.webview.receive(contextReq);const c=p.webview.sent.at(-1);assert.equal(c.type,'diffContextPage');assert.equal(c.page.matched,1);
        assert.equal(c.page.rows[0].rightId,'hist-199');assert.equal(c.page.rows[0].status,'context-changed');
        await p.webview.receive(message(d,'openDiffSource',{side:'right',target:{kind:'paged-context',requestId:1,ordinal:c.page.rows[0].rightOrdinal}}));
        assert.equal(f.opened.at(-1).doc.uri.scheme,'spectral-history');assert.equal(f.opened.at(-1).doc.getText(),'x=2;');assert.equal(f.opened.at(-1).options.selection.start.offset,4);
        f.setTrust(false);await p.webview.receive({...contextReq,requestId:2});assert.match(p.webview.html,/Historical review unavailable/);
        assert.equal(f.opened.length,2);f.untouched();
    },{many:true}));

};
