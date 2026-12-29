'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {runPage,unpack}=require('./semantic-review-page-tests');
const {readHistoryBaseline}=require('../lib/gitReviewObjects');
const {readWorkingPair}=require('../lib/vscodeWorkingDiffInputs');
const hash=x=>createHash('sha256').update(x).digest('hex'),disp=()=>({dispose(){}});
const hostile='</script><img src="https://example.invalid/no" onerror="globalThis.PWNED=1">';
const layer=(s,n)=>'<html><body><div id="editor">'+s+'<button class="note-button" id="n" data-message="'+Buffer.from(n).toString('base64')+'">N</button><svg id="diagram" viewBox="0 0 40 20"><rect width="10" height="10"/></svg></div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const manyLayer=(s,n)=>layer(s,n).replace('<button class="note-button" id="n"',Array.from({length:200},(_,i)=>'<button class="note-button" id="work-'+i+'" data-message="'+Buffer.from(n+' note '+i).toString('base64')+'">N</button>').join('')+'<button class="note-button" id="n"');
async function fixture(fn,{sameSource=false,stale=false,many=false}={}){
    const sandbox=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-working-diff-')),dir=path.join(sandbox,'repo with space');fs.mkdirSync(dir);
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const source='nested dir/π program.js',companion=source+'.html',S=path.join(dir,source),H=path.join(dir,companion);fs.mkdirSync(path.dirname(S));
        const originalSource='x=1;',originalHtml=(many?manyLayer:layer)(originalSource,'old note'),currentSource=sameSource?originalSource:'x=2;',currentHtml=stale?originalHtml:(many?manyLayer:layer)(currentSource,hostile);
        fs.writeFileSync(S,originalSource);fs.writeFileSync(H,originalHtml);git('add','.');git('commit','-qm','baseline');const baseline=git('rev-parse','HEAD').trim();
        fs.writeFileSync(S,'x=3;');fs.writeFileSync(H,layer('x=3;','staged note'));git('add','--all');
        fs.writeFileSync(S,currentSource);fs.writeFileSync(H,currentHtml);
        const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p}),virtual=o=>({...o,authority:'',toString:()=>o.scheme+':'+o.path});
        const commands=new Map(),panels=[],providers=new Map(),warnings=[],opened=[],dialogs=[],inputs=[],saveQueue=[],subscriptions=[],documents=[];
        let trusted=true,change,providerRegistrations=0;
        const prompt=['HEAD',source,companion],folder=[uri(dir)];
        const mock={ViewColumn:{Beside:-2,One:1},Uri:{file:uri,from:virtual},Range:class{constructor(start,end){this.start=start;this.end=end;}},
            commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
            workspace:{get isTrusted(){return trusted;},getWorkspaceFolder:()=>({uri:uri(dir)}),textDocuments:documents,onDidSaveTextDocument:disp,onDidChangeTextDocument:f=>{change=f;return disp();},
                registerTextDocumentContentProvider(s,p){providerRegistrations++;providers.set(s,p);return {dispose(){providers.delete(s);}};},
                async openTextDocument(u){
                    const text=u.scheme==='spectral-history'?providers.get(u.scheme).provideTextDocumentContent(u):fs.readFileSync(u.fsPath,'utf8');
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
        const open=async(activeUri,mapped=false)=>{await commands.get(mapped?'spectralweb.openMappedWorkingDiffReview':'spectralweb.openWorkingDiffReview')(activeUri);return panels.at(-1);};
        const idx=fs.readFileSync(path.join(dir,'.git','index')),untouched=()=>{assert.deepEqual(fs.readFileSync(path.join(dir,'.git','index')),idx);assert.equal(fs.readFileSync(S,'utf8'),currentSource);assert.equal(fs.readFileSync(H,'utf8'),currentHtml);};
        try{await fn({dir,sandbox,git,baseline,source,companion,S,H,currentSource,currentHtml,originalSource,originalHtml,panels,providers,warnings,opened,dialogs,inputs,saveQueue,prompt,folder,uri,open,untouched,mock,documents,
            change:e=>change?.(e),setTrust:x=>trusted=x,providerRegistrations:()=>providerRegistrations});}
        finally{for(const p of panels)p.dispose();for(const s of subscriptions)s.dispose?.();}
    }finally{await fsp.rm(sandbox,{recursive:true,force:true});}
}
const data=p=>unpack(p.webview.html).data;
const msg=(d,type,more={})=>({type,session:d.session,revision:d.revision,...more});
module.exports=test=>{
    test('native mapped saved-working command captures separately selected path, navigation and dirty invalidation',()=>fixture(async f=>{
        const source='renamed source.js',companion='renamed companion.html',S=path.join(f.dir,source),H=path.join(f.dir,companion);
        fs.writeFileSync(S,f.currentSource);fs.writeFileSync(H,f.currentHtml);f.prompt.push(source,companion);
        const p=await f.open(f.uri(S),true);assert.ok(p,f.warnings.join(' '));const d=data(p);
        assert.equal(f.inputs.length,5);assert.equal(f.inputs[3].value,source);assert.equal(d.workingComparison.pathMapping,'explicitly-selected-working-pair');
        assert.equal(d.workingComparison.working.source.path,source);assert.equal(d.workingComparison.working.companion.path,companion);
        await p.webview.receive(msg(d,'openDiffSource',{side:'right',target:null}));assert.equal(f.opened.at(-1).doc.uri.fsPath,S);assert.equal(f.opened.at(-1).doc.getText(),f.currentSource);
        const doc={uri:f.uri(H),isDirty:true};f.documents.push(doc);f.change({document:doc});assert.match(p.webview.html,/Saved working-copy review is stale/);
        f.untouched();assert.equal(fs.readFileSync(S,'utf8'),f.currentSource);assert.equal(fs.readFileSync(H,'utf8'),f.currentHtml);
    }));
    test('native mapped working review refuses dirty selected working path and cancel without review',()=>fixture(async f=>{
        const source='renamed.js',companion='renamed.js.html',S=path.join(f.dir,source),H=path.join(f.dir,companion);fs.writeFileSync(S,f.currentSource);fs.writeFileSync(H,f.currentHtml);
        f.prompt.push(source,undefined);await f.open(undefined,true);assert.equal(f.panels.length,0);assert.equal(f.warnings.length,0);
        f.prompt.push(f.baseline,f.source,f.companion,source,companion);f.documents.push({uri:f.uri(S),isDirty:true});await f.open(undefined,true);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/unsaved/);f.untouched();
    }));
    test('actual working-copy command reads pinned baseline vs saved disk not index; distinct guarded navigation and no writes',()=>fixture(async f=>{
        const p=await f.open();assert.ok(p,f.warnings.join('\n'));const d=data(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(p.type,'spectralweb.workingDiffReview');assert.equal(f.inputs.length,3);assert.equal(f.dialogs.length,1);
        assert.equal(d.workingComparison.baseline.commit,f.baseline);assert.equal(d.workingComparison.working.source.sha256,hash(f.currentSource));
        assert.equal(d.branches.left.sourcePreview,'x=1;');assert.equal(d.branches.right.sourcePreview,'x=2;');assert.equal(d.source.count,1);
        assert.ok(u.find('h2','Committed baseline and saved working copy'));assert.equal(u.ctx.PWNED,undefined);
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===hostile));
        await p.webview.receive(u.messages[0]);assert.match(p.webview.sent.at(-1).message,/saved working files still match/);
        const tree=f.git('rev-parse',f.baseline+'^{tree}').trim(),later=f.git('commit-tree',tree,'-p',f.baseline,'-m','ref changed').trim();f.git('update-ref','HEAD',later);
        u.find('button','Open committed baseline source').click();await p.webview.receive(u.messages.at(-1));
        assert.equal(f.opened[0].doc.uri.scheme,'spectral-history');assert.equal(f.opened[0].doc.getText(),'x=1;');
        u.find('button','Open saved working source').click();await p.webview.receive(u.messages.at(-1));
        assert.equal(f.opened[1].doc.uri.scheme,'file');assert.equal(f.opened[1].doc.getText(),'x=2;');
        await p.webview.receive(msg(d,'openDiffSource',{side:'right',target:{kind:'source-hunk',index:0}}));
        assert.equal(f.opened[2].options.selection.start.offset,2);
        await p.webview.receive(msg(d,'openDiffSource',{side:'right',target:null,path:'/unselected'}));assert.equal(f.opened.length,3);
        assert.equal(data(p).workingComparison.baseline.commit,f.baseline);f.untouched();
    }));
    test('working-copy active companion suggests source and chosen workspace root without bypassing explicit confirmation',()=>fixture(async f=>{
        const p=await f.open(f.uri(f.H));assert.ok(p,f.warnings.join(' '));assert.equal(f.inputs[0].value,'HEAD');
        assert.equal(f.inputs[1].value,f.source);assert.equal(f.inputs[2].value,f.companion);assert.equal(f.dialogs[0].defaultUri.fsPath,f.dir);
        f.prompt.push('HEAD',f.source,f.companion);await f.open(f.uri(path.join(f.sandbox,'outside.js')));
        assert.equal(f.inputs[4].value,'');f.untouched();
    }));
    test('saved rich-only change yields exact new-only audit; later dirty document invalidates panel and virtual source',()=>fixture(async f=>{
        const p=await f.open(),d=data(p);assert.equal(d.source.status,'unchanged');assert.equal(d.rich.summary.modified,1);
        const A=path.join(f.sandbox,'audit.json');f.saveQueue.push(f.uri(A));await p.webview.receive(msg(d,'saveDiffAnnotationAudit'));
        const a=JSON.parse(fs.readFileSync(A,'utf8'));assert.equal(a.gitWorkingComparison.bindingSha256,d.workingComparison.bindingSha256);assert.equal(a.binding.comparisonId,d.inputId);assert.equal(a.diagnostics.sourceChanged,false);
        f.saveQueue.push(f.uri(A));const original=fs.readFileSync(A);await p.webview.receive(msg(d,'saveDiffAnnotationAudit'));assert.deepEqual(fs.readFileSync(A),original);assert.equal(p.webview.sent.at(-1).type,'diffAuditError');
        await p.webview.receive(msg(d,'openDiffSource',{side:'left',target:null}));const u=f.opened[0].doc.uri;
        const doc={uri:f.uri(f.H),isDirty:true};f.documents.push(doc);f.change({document:doc});
        assert.match(p.webview.html,/Saved working-copy review is stale/);assert.throws(()=>f.providers.get('spectral-history').provideTextDocumentContent(u));
        f.untouched();
    },{sameSource:true}));
    test('stale working HTML remains diagnostic only, audit unavailable; external edits invalidate before navigation',()=>fixture(async f=>{
        const p=await f.open(),d=data(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.source.status,'changed');assert.equal(d.diagnostics.classificationVerified,false);assert.equal(u.find('button','Save complete annotation audit'),undefined);
        await p.webview.receive(msg(d,'saveDiffAnnotationAudit'));assert.equal(f.saveQueue.length,0);
        fs.writeFileSync(f.S,'external later change');
        await p.webview.receive(msg(d,'openDiffSource',{side:'right',target:null}));
        assert.match(p.webview.html,/Saved working-copy review is stale/);assert.equal(f.opened.length,0);assert.equal(fs.readFileSync(f.S,'utf8'),'external later change');assert.equal(fs.readFileSync(f.H,'utf8'),f.originalHtml);
    },{stale:true}));
    test('working copy refuses initial dirty, symlink, missing or bare input, and root replacement invalidates',()=>fixture(async f=>{
        f.documents.push({uri:f.uri(f.S),isDirty:true});await f.open();assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/unsaved/);f.documents.length=0;
        const cap=readHistoryBaseline({repo:f.dir,left:f.baseline,source:f.source,companion:f.companion});
        if(process.platform!=='win32'){
            const saved=f.H+'.saved';fs.renameSync(f.H,saved);fs.symlinkSync(saved,f.H);
            assert.throws(()=>readWorkingPair(f.mock,cap),/symlink/);fs.unlinkSync(f.H);fs.renameSync(saved,f.H);
        }
        fs.renameSync(f.H,f.H+'.saved');assert.throws(()=>readWorkingPair(f.mock,cap));fs.renameSync(f.H+'.saved',f.H);
        const bare=path.join(f.sandbox,'bare.git');f.git('clone','-q','--bare','.',bare);
        assert.throws(()=>readHistoryBaseline({repo:bare,left:f.baseline,source:f.source,companion:f.companion}),/non-bare/);
        f.prompt.push(f.baseline,f.source,f.companion);const p=await f.open(),d=data(p);
        const moved=path.join(f.sandbox,'moved');fs.renameSync(f.dir,moved);fs.mkdirSync(f.dir);fs.mkdirSync(path.dirname(f.S));fs.writeFileSync(f.S,f.currentSource);fs.writeFileSync(f.H,f.currentHtml);
        await p.webview.receive(msg(d,'checkDiffInputs'));assert.match(p.webview.html,/Saved working-copy review is stale/);
        assert.equal(fs.readFileSync(f.S,'utf8'),f.currentSource);assert.equal(fs.readFileSync(f.H,'utf8'),f.currentHtml);
    }));
    test('working-copy complete rich paging binds committed baseline and saved bytes and invalidates on later edit',()=>fixture(async f=>{
        const p=await f.open(),d=data(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.richPaging.total,202);assert.ok(u.find('button','Search all 202 changes'));
        const request=msg(d,'requestDiffChangePage',{requestId:1,filter:'all',query:'work-199',page:0});
        await p.webview.receive(request);const pg=p.webview.sent.at(-1);assert.equal(pg.type,'diffChangePage');assert.equal(pg.page.matched,1);
        const r=pg.page.rows[0];assert.equal(r.after.id,'work-199');assert.ok(r.after.notePreview.includes('note 199'));assert.ok(r.after.notePreview.includes(hostile));
        await p.webview.receive(msg(d,'openDiffSource',{side:'left',target:{kind:'paged-annotation',requestId:1,ordinal:r.before.ordinal}}));
        assert.equal(f.opened.at(-1).doc.uri.scheme,'spectral-history');assert.equal(f.opened.at(-1).doc.getText(),'x=1;');
        await p.webview.receive(msg(d,'openDiffSource',{side:'right',target:{kind:'paged-annotation',requestId:1,ordinal:r.after.ordinal}}));
        assert.equal(f.opened.at(-1).doc.uri.scheme,'file');assert.equal(f.opened.at(-1).doc.getText(),'x=2;');assert.equal(f.opened.at(-1).options.selection.start.offset,4);
        const contextReq=msg(d,'requestDiffContextPage',{requestId:1,filter:'review',query:'work-199',page:0});
        await p.webview.receive(contextReq);const c=p.webview.sent.at(-1);assert.equal(c.type,'diffContextPage');assert.equal(c.page.matched,1);
        assert.equal(c.page.rows[0].rightId,'work-199');assert.equal(c.page.rows[0].status,'context-changed');
        await p.webview.receive(msg(d,'openDiffSource',{side:'left',target:{kind:'paged-context',requestId:1,ordinal:c.page.rows[0].leftOrdinal}}));
        assert.equal(f.opened.at(-1).doc.uri.scheme,'spectral-history');assert.equal(f.opened.at(-1).doc.getText(),'x=1;');
        await p.webview.receive(msg(d,'openDiffSource',{side:'right',target:{kind:'paged-context',requestId:1,ordinal:c.page.rows[0].rightOrdinal}}));
        assert.equal(f.opened.at(-1).doc.uri.scheme,'file');assert.equal(f.opened.at(-1).doc.getText(),'x=2;');assert.equal(f.opened.at(-1).options.selection.start.offset,4);
        const count=p.webview.sent.length,doc={uri:f.uri(f.H),isDirty:true};f.documents.push(doc);f.change({document:doc});
        assert.match(p.webview.html,/Saved working-copy review is stale/);
        await p.webview.receive({...contextReq,requestId:2});assert.equal(p.webview.sent.length,count);assert.equal(f.opened.length,4);f.untouched();
    },{many:true}));

};
