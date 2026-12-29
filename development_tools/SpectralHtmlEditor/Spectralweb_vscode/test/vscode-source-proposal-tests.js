'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {createHash}=require('node:crypto'),{previewLocal}=require('../spectral-source-insertion-preview.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex'),disp=()=>({dispose(){}});
const request=(text='/* literal */',eol='verbatim')=>[{target:{kind:'index',index:'1.end',space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol}}];
const wrap=body=>'<html><body><div id="editor">\n'+body+'\n</div></body></html>';
async function fixture(fn){
    const d=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-proposal-host-'));
    const S=path.join(d,'x.js'),H=S+'.html',R=path.join(d,'items.json'),source=Buffer.from('\uFEFFx🦉','utf8'),html=wrap('x🦉'),items=JSON.stringify(request('\n<script>bad</script>','document'));
    fs.writeFileSync(S,source);fs.writeFileSync(H,html);fs.writeFileSync(R,items);
    const commands=new Map(),panels=[],warnings=[],dialogs=[],picks=[],subscriptions=[],docs=[],groups=[],queue=[],choices=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p,toString:()=>p});
    let trusted=true,provider,afterCreate,afterPick,afterOpen,nativeDoc;const loaded=[];
    const mock={Uri:{file:uri,parse:uri},ViewColumn:{Beside:-2},EndOfLine:{LF:1,CRLF:2},commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments:docs,async openTextDocument(u){
            loaded.push(u);const bytes=fs.readFileSync(u.fsPath,'utf8'),text=bytes.startsWith('\uFEFF')?bytes.slice(1):bytes,eol=text.includes('\r\n')?'\r\n':'\n';
            nativeDoc={uri:u,version:9,eol:eol==='\n'?1:2,isDirty:false,isClosed:false,isUntitled:false,getText:()=>text,
                positionAt(offset){const lines=text.slice(0,offset).split(eol);return {line:lines.length-1,character:lines.at(-1).length};},
                offsetAt(p){return text.split(eol).slice(0,p.line).map(x=>x+eol).join('').length+p.character;}};
            afterOpen?.(nativeDoc);return nativeDoc;
        },onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp},
        window:{tabGroups:{all:groups},registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},
            showWarningMessage:m=>warnings.push(m),showOpenDialog:async o=>{dialogs.push(o);return queue.shift();},
            showQuickPick:async (items,options)=>{picks.push(options);const v=choices.shift(),result=v===undefined?undefined:items.find(i=>i.value===v);afterPick?.(picks.length);return result;},
            createWebviewPanel(type,title,column,options){const p={type,title,column,options,webview:{html:''},dispose(){this.disposed=true;}};panels.push(p);afterCreate?.();return p;}}};
    try{
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?mock:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        const open=async({files=[S,H,R],mode='exact',eol='crlf',readiness=false,impact=false}={})=>{queue.push(...files.map(p=>p===undefined?undefined:[typeof p==='string'?uri(p):p]));choices.push(mode,eol);try{await commands.get(impact?'spectralweb.reviewLiteralAnnotationImpact':readiness?'spectralweb.reviewNativeSourceReadiness':'spectralweb.reviewSourceProposal')();}finally{queue.length=0;choices.length=0;}return panels.at(-1);};
        const untouched=()=>{assert.deepEqual(fs.readFileSync(S),source);assert.equal(fs.readFileSync(H,'utf8'),html);assert.equal(fs.readFileSync(R,'utf8'),items);};
        await fn({d,S,H,R,source,html,items,provider,docs,groups,panels,picks,warnings,dialogs,uri,open,untouched,setTrust:x=>trusted=x,setAfterCreate:x=>afterCreate=x,setAfterPick:x=>afterPick=x,loaded,nativeDoc:()=>nativeDoc,setAfterOpen:x=>afterOpen=x});
    }finally{for(const p of panels)p.dispose();for(const sub of subscriptions)sub.dispose?.();fs.rmSync(d,{recursive:true,force:true});}
}
module.exports=test=>{
    test('actual contributed native source proposal command opens exact inert CLI page and does not write',()=>fixture(async f=>{
        const config=require('../package.json');assert.ok(config.activationEvents.includes('onCommand:spectralweb.reviewSourceProposal'));assert.ok(config.contributes.commands.some(c=>c.command==='spectralweb.reviewSourceProposal'));
        const p=await f.open();assert.ok(p,f.warnings.join(' '));assert.equal(f.dialogs.length,3);assert.equal(f.picks.length,2);
        assert.equal(p.type,'spectralweb.sourceProposalReview');assert.equal(p.options.enableScripts,false);assert.equal(p.options.enableCommandUris,false);assert.deepEqual(p.options.localResourceRoots,[]);
        assert.deepEqual(Object.keys(p.webview),['html']);assert.equal(p.webview.html,previewLocal({'--source':f.S,'--companion':f.H,'--items':f.R,'--document-eol':'crlf','--page':true}));
        assert.ok(p.webview.html.includes(hash(f.source))&&p.webview.html.includes('&lt;script&gt;bad&lt;/script&gt;')&&!p.webview.html.includes('<script>'));
        f.untouched();
    }));
    test('native source proposal refuses untrusted, modal cancellation, dirty aliases and open rich source/tab',()=>fixture(async f=>{
        f.setTrust(false);await f.open();assert.equal(f.dialogs.length,0);assert.equal(f.panels.length,0);f.setTrust(true);
        await f.open({files:[f.S,undefined]});assert.equal(f.panels.length,0);
        await f.open({files:[f.S,f.H,undefined]});assert.equal(f.panels.length,0);
        await f.open({mode:'cancel'});assert.equal(f.panels.length,0);
        await f.open({eol:'cancel'});assert.equal(f.panels.length,0);
        for(const filename of [f.S,f.H,f.R]){
            f.docs.push({uri:f.uri(filename),isDirty:true});await f.open();assert.match(f.warnings.at(-1),/unsaved/);f.docs.length=0;
        }
        f.provider.panelsByDocument.set(f.S,{});await f.open();assert.match(f.warnings.at(-1),/open rich editor/);f.provider.panelsByDocument.clear();
        f.groups.push({tabs:[{input:{viewType:'spectralweb.richEditor',uri:f.uri(f.S)}}]});await f.open();assert.match(f.warnings.at(-1),/open rich editor tab/);f.groups.length=0;
        if(process.platform!=='win32'){const alias=path.join(f.d,'alias');fs.linkSync(f.R,alias);f.docs.push({uri:f.uri(alias),isDirty:true});await f.open();assert.match(f.warnings.at(-1),/unsaved/);f.docs.length=0;}
        assert.equal(f.panels.length,0);f.untouched();
    }));
    test('native source proposal refuses symlink/alias/remote and exact-only ambiguity without fallback',()=>fixture(async f=>{
        await f.open({files:[f.S,f.S,f.R]});assert.match(f.warnings.at(-1),/distinct/);
        await f.open({files:[{scheme:'vscode-remote',fsPath:f.S},f.H,f.R]});assert.match(f.warnings.at(-1),/local/);
        if(process.platform!=='win32'){
            const hard=path.join(f.d,'hardlink');fs.linkSync(f.S,hard);await f.open({files:[f.S,hard,f.R]});assert.match(f.warnings.at(-1),/distinct/);
            const a=path.join(f.d,'linked');fs.symlinkSync(f.S,a);await f.open({files:[a,f.H,f.R]});assert.equal(f.panels.length,0);
            const parent=path.join(f.d,'alias-parent');fs.symlinkSync(f.d,parent);await f.open({files:[path.join(parent,'x.js'),f.H,f.R]});assert.equal(f.panels.length,0);
        }
        // Actual legacy kdtree input; CLI and same native panel exact mode refuse, explicit legacy succeeds.
        const root=path.resolve(__dirname,'../../../'),s=path.join(root,'kdtree.js'),h=s+'.html';
        const originals=[fs.readFileSync(s),fs.readFileSync(h)],r=path.join(f.d,'kd.json');
        fs.writeFileSync(r,JSON.stringify([{target:{kind:'index',index:'4.3',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'/* proposal */ ',eol:'verbatim'}}]));
        await f.open({files:[s,h,r],mode:'exact',eol:null});assert.equal(f.panels.length,0);
        const p=await f.open({files:[s,h,r],mode:'legacy',eol:null});assert.ok(p,f.warnings.join(' '));assert.match(p.webview.html,/Legacy normalized projection/);
        assert.equal(p.webview.html,previewLocal({'--source':s,'--companion':h,'--items':r,'--legacy':true,'--page':true}));
        const readiness=await f.open({files:[s,h,r],mode:'legacy',eol:null,readiness:true});assert.ok(readiness,f.warnings.join(' '));
        assert.match(readiness.webview.html,/Verified read-only native range plan/);assert.match(readiness.webview.html,/Native position 3:3/);
        assert.match(readiness.webview.html,/Legacy normalized projection/);
        assert.deepEqual(fs.readFileSync(s),originals[0]);assert.deepEqual(fs.readFileSync(h),originals[1]);f.untouched();
    }));
    test('native source proposal publishes nothing if trust/drafts/files change during confirmation or panel creation',()=>fixture(async f=>{
        f.setAfterPick(()=>f.setTrust(false));await f.open();assert.equal(f.panels.length,0);f.setTrust(true);f.setAfterPick(null);
        f.setAfterCreate(()=>f.docs.push({uri:f.uri(f.H),isDirty:true}));let p=await f.open();assert.ok(p.disposed);assert.equal(p.webview.html,'');f.docs.length=0;
        f.setAfterCreate(()=>{fs.writeFileSync(f.R,JSON.stringify(request('changed')));});p=await f.open();assert.ok(p.disposed);assert.equal(p.webview.html,'');
        f.setAfterCreate(null);fs.writeFileSync(f.R,f.items);
        f.setAfterCreate(()=>{fs.renameSync(f.S,f.S+'.old');fs.writeFileSync(f.S,f.source);});p=await f.open();assert.ok(p.disposed);assert.equal(p.webview.html,'');
        assert.equal(fs.readFileSync(f.R,'utf8'),f.items);assert.deepEqual(fs.readFileSync(f.S),f.source);assert.equal(fs.readFileSync(f.H,'utf8'),f.html);
    }));
    test('actual native readiness command binds verified static proposal to the selected clean TextDocument and zero-based coordinates',()=>fixture(async f=>{
        const config=require('../package.json');assert.ok(config.activationEvents.includes('onCommand:spectralweb.reviewNativeSourceReadiness'));assert.ok(config.contributes.commands.some(c=>c.command==='spectralweb.reviewNativeSourceReadiness'));
        const p=await f.open({readiness:true,eol:'lf'});assert.ok(p,f.warnings.join(' '));
        assert.equal(p.type,'spectralweb.nativeSourceReadiness');assert.equal(f.loaded.length,1);assert.equal(f.loaded[0].fsPath,f.S);
        assert.match(p.webview.html,/Verified read-only native range plan/);assert.match(p.webview.html,/Native position 0:3 · physical byte offset 8/);
        assert.match(p.webview.html,/captured/i);assert.ok(!p.webview.html.includes('<script>')&&!p.webview.html.includes(f.d));
        assert.equal(p.options.enableScripts,false);assert.equal(p.options.enableCommandUris,false);assert.deepEqual(p.options.localResourceRoots,[]);
        assert.equal(f.nativeDoc().version,9);assert.equal(f.nativeDoc().getText(),'x🦉');f.untouched();
        const ordinary=await f.open({eol:'lf'});assert.equal(f.loaded.length,1);assert.ok(!ordinary.webview.html.includes('Native source edit readiness (captured)'));
    }));
    test('native readiness distinctly refuses mismatched chosen EOL and native normalized text while offline proposal is verified',()=>fixture(async f=>{
        let p=await f.open({readiness:true,eol:'crlf'});assert.ok(p,f.warnings.join(' '));assert.match(p.webview.html,/Native readiness refused. Offline proposal remains verified/);assert.match(p.webview.html,/different candidate/);
        f.setAfterOpen(d=>{d.getText=()=> 'normalized';});p=await f.open({readiness:true,eol:'lf'});assert.ok(p,f.warnings.join(' '));assert.match(p.webview.html,/Native buffer text or EOL does not exactly match/);assert.ok(!p.webview.html.includes('Verified read-only native range plan'));f.untouched();
    }));
    test('native readiness aborts publication on captured input replacement during native load or native document version/dirty/trust change',()=>fixture(async f=>{
        f.setAfterOpen(()=>{fs.writeFileSync(f.R,JSON.stringify(request('changed')));});await f.open({readiness:true,eol:'lf'});assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed/);
        fs.writeFileSync(f.R,f.items);f.setAfterOpen(d=>{d.uri=f.uri(f.H);});await f.open({readiness:true,eol:'lf'});assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/identity/);f.setAfterOpen(null);
        f.setAfterCreate(()=>{f.nativeDoc().version++;});let p=await f.open({readiness:true,eol:'lf'});assert.ok(p.disposed);assert.equal(p.webview.html,'');
        f.setAfterCreate(()=>{f.nativeDoc().isDirty=true;});p=await f.open({readiness:true,eol:'lf'});assert.ok(p.disposed);assert.equal(p.webview.html,'');
        f.setAfterCreate(()=>f.setTrust(false));p=await f.open({readiness:true,eol:'lf'});assert.ok(p.disposed);assert.equal(p.webview.html,'');f.setTrust(true);f.untouched();
    }));

    test('actual native explanation impact command opens the identical bounded inert CLI page; stale/dirty/changed snapshot refuses',()=>fixture(async f=>{
        const cfg=require('../package.json');assert.ok(cfg.activationEvents.includes('onCommand:spectralweb.reviewLiteralAnnotationImpact'));assert.ok(cfg.contributes.commands.some(c=>c.command==='spectralweb.reviewLiteralAnnotationImpact'));
        const root=path.resolve(__dirname,'../../../'),s=path.join(root,'kdtree.js'),h=s+'.html',r=path.join(f.d,'impact.json'),source=fs.readFileSync(s),html=fs.readFileSync(h);
        fs.writeFileSync(r,JSON.stringify([{target:{kind:'index',index:'4.3',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'/* impact */ ',eol:'verbatim'}}]));
        await f.open({files:[s,h,r],mode:'exact',eol:null,impact:true});assert.equal(f.panels.length,0);
        const p=await f.open({files:[s,h,r],mode:'legacy',eol:null,impact:true});assert.ok(p,f.warnings.join(' '));assert.equal(p.type,'spectralweb.literalAnnotationImpact');
        assert.equal(p.options.enableScripts,false);assert.equal(p.options.enableCommandUris,false);assert.deepEqual(p.options.localResourceRoots,[]);
        assert.deepEqual(Object.keys(p.webview),['html']);assert.equal(p.webview.html,previewLocal({'--source':s,'--companion':h,'--items':r,'--legacy':true,'--impact-page':true}));
        assert.match(p.webview.html,/Preservation is not correctness/);assert.equal(f.loaded.length,0);assert.ok(!p.webview.html.includes('<script>'));
        f.docs.push({uri:f.uri(h),isDirty:true});await f.open({files:[s,h,r],mode:'legacy',eol:null,impact:true});assert.equal(f.panels.length,1);f.docs.length=0;
        f.setAfterCreate(()=>fs.writeFileSync(r,JSON.stringify(request('changed'))));
        const stale=await f.open({files:[s,h,r],mode:'legacy',eol:null,impact:true});assert.ok(stale.disposed);assert.equal(stale.webview.html,'');
        assert.deepEqual(fs.readFileSync(s),source);assert.deepEqual(fs.readFileSync(h),html);f.untouched();
    }));

};
