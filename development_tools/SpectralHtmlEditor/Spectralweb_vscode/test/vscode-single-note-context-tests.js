'use strict';
// Actual registered command + authored DOM and host handlers, real
// disposable filesystem. Native Electron display is tested separately.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {createHash}=require('node:crypto');
const {runPage,unpack}=require('./semantic-review-page-tests');
const {declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
const {buildSingleNoteContextAudit,buildSingleExplanationContextAudit}=require('../lib/singleNoteContextAudit');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex'),html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const hostile='literal </script><img onerror="globalThis.PWNED=1"> 🦉';
const capture=(id,text,s,old=text)=>nativeNoteMarkup(id,text,declareNoteContext(sha(s),id,old));
const defaultSource='code;',defaultHtml=html(defaultSource,defaultSource+capture('stale',hostile,'older;')+nativeNoteMarkup('legacy','manual'));
const disp=()=>({dispose(){}});
async function fixture(fn,{source=defaultSource,companion=defaultHtml}={}){
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-current-note-'));
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p});
    const sourcePath=path.join(dir,'source file.js'),companionPath=sourcePath+'.html';
    fs.writeFileSync(sourcePath,source);fs.writeFileSync(companionPath,companion);
    const paths=[sourcePath,companionPath],original=paths.map(p=>fs.readFileSync(p));
    const files={source:uri(sourcePath),html:uri(companionPath)},pick=[[files.source],[files.html]],queue=[...pick],saveQueue=[],dialogs=[],saveDialogs=[],warnings=[],panels=[],documents=[],opened=[],commands=new Map();
    let trusted=true,change,save,openHook,beforeSavePick,provider,confirmHook;
    const confirmations=[];
    const mock={ViewColumn:{Beside:-2,One:1},Uri:{file:uri},Range:class{constructor(start,end){this.start=start;this.end=end;}},
        commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments:documents,onDidSaveTextDocument:f=>{save=f;return disp();},onDidChangeTextDocument:f=>{change=f;return disp();},
            async openTextDocument(u){openHook?.();const text=fs.readFileSync(u.fsPath,'utf8').replace(/^\uFEFF/,'');return {uri:u,isDirty:false,getText:()=>text,positionAt:offset=>({offset}),offsetAt:p=>p.offset};}},
        window:{activeTextEditor:{document:{uri:files.source}},registerCustomEditorProvider:(_type,p)=>{provider=p;return disp();},
            showOpenDialog:async options=>{dialogs.push(options);return queue.shift();},
            showSaveDialog:async options=>{saveDialogs.push(options);beforeSavePick?.();return saveQueue.shift();},
            showWarningMessage:(m,options,choice)=>{if(options?.modal){confirmations.push({m,options,choice});return confirmHook?.(choice);}warnings.push(m);},async showTextDocument(doc,options){opened.push({doc,options});},
            createWebviewPanel(type,title,column,options){const p={type,title,column,options,visible:true,webview:{html:'',sent:[],onDidReceiveMessage(f){this.receive=f;return disp();},async postMessage(m){this.sent.push(m);return true;}},
                onDidDispose(f){this.close=f;return disp();},onDidChangeViewState(f){this.show=f;return disp();},dispose(){this.close?.();}};
                panels.push(p);return p;}
        }};
    const entry=path.resolve(__dirname,'../extension.js'),localRequire=Module.createRequire(entry),load=new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};');
    load(n=>n==='vscode'?mock:localRequire(n),{exports:{}}).activate({extensionUri:uri(path.dirname(entry)),subscriptions:[]});
    const command=commands.get('spectralweb.inspectCapturedNotes');
    const open=async arg=>{await command(arg);return panels.at(-1);};
    const openExplanations=async arg=>{await commands.get('spectralweb.inspectCapturedExplanations')(arg);return panels.at(-1);};
    const openActive=async (...args)=>{await commands.get('spectralweb.inspectActiveExplanations')(...args);return panels.at(-1);};
    const unchanged=()=>assert.deepEqual(paths.map(p=>fs.readFileSync(p)),original);
    try{await fn({dir,files,paths,original,pick,queue,saveQueue,dialogs,saveDialogs,warnings,panels,documents,opened,mock,commands,open,openExplanations,unchanged,uri,
        provider,confirmations,openActive,confirm:f=>confirmHook=f,setTrust:x=>trusted=x,change:e=>change?.(e),saved:d=>save?.(d),setOpenHook:f=>openHook=f,beforeSavePick:f=>beforeSavePick=f});}
    finally{for(const p of panels)p.dispose();await fsp.rm(dir,{recursive:true,force:true});}
}
const read=p=>unpack(p.webview.html).data;
const msg=(d,type,extra={})=>({type,session:d.webview.session,revision:d.webview.revision,...extra});
async function initial(p){const u=runPage(p.webview.html,{webview:true});assert.equal(u.messages[0].type,p.type==='spectralweb.singleExplanationContext'?'checkSingleExplanationInputs':'checkSingleNoteInputs');await p.webview.receive(u.messages[0]);u.hostMessage(p.webview.sent.at(-1));return u;}
module.exports=test=>{
    test('actual captured-note palette command selects two saved files explicitly, suggests active/sibling only and displays bounded inert data',()=>fixture(async f=>{
        const pkg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../package.json'),'utf8'));
        assert.ok(pkg.activationEvents.includes('onCommand:spectralweb.inspectCapturedNotes'));
        assert.equal(pkg.contributes.commands.find(x=>x.command==='spectralweb.inspectCapturedNotes').title,'Spectral Web: Inspect Captured Notes');
        const p=await f.open(),d=read(p);
        assert.equal(f.dialogs.length,2);assert.equal(f.dialogs[0].defaultUri.fsPath,f.files.source.fsPath);assert.equal(f.dialogs[1].defaultUri.fsPath,f.files.html.fsPath);
        assert.ok(f.dialogs.every(x=>x.canSelectFiles&&!x.canSelectMany&&!x.canSelectFolders));
        assert.equal(p.type,'spectralweb.singleNoteContext');assert.deepEqual(p.options.localResourceRoots,[]);assert.equal(p.options.enableCommandUris,false);
        assert.equal(d.binding.recordCount,2);assert.equal(d.queue.summary.needsInspection,1);assert.equal(d.queue.summary.noDeclaration,1);assert.equal(d.allRecords,undefined);
        const u=await initial(p);assert.ok(u.find('h2','Exact saved-file inspection'));
        assert.ok(u.find('pre',hostile));assert.equal(u.ctx.PWNED,undefined);assert.equal(u.all().filter(x=>x.tagName==='img').length,0);
        assert.ok(u.find('button','Save complete note inspection'));assert.equal(u.find('button','Check review declarations'),undefined);assert.equal(u.find('button','Export verified merge'),undefined);
        assert.ok(u.find('p','Both saved originals still match.'));f.unchanged();
    }));
    test('actual native captured-note navigation resolves a displayed ordinal and BOM-adjusted exact selected source offset',async()=>{
        const s='code;',disk='\uFEFF'+s,g=declareNoteContext(sha(s),'n','context'),a=declareNoteAnchorContext(g,s,s.length);
        await fixture(async f=>{
            const p=await f.open(),d=read(p),u=await initial(p),row=d.queue.rows[0];
            assert.equal(d.queue.summary.bomAmbiguous,1);assert.equal(row.sourceOffset,disk.length);
            u.find('button','Inspect source anchor').click();const m=u.messages.at(-1);
            assert.deepEqual(m.target,{kind:'note',ordinal:row.ordinal});await p.webview.receive(m);u.hostMessage(p.webview.sent.at(-1));
            assert.equal(f.opened.at(-1).doc.uri.fsPath,f.files.source.fsPath);assert.equal(f.opened.at(-1).options.selection.start.offset,s.length);
            u.find('button','Open selected source').click();await p.webview.receive(u.messages.at(-1));u.hostMessage(p.webview.sent.at(-1));
            assert.equal(f.opened.at(-1).options.selection,undefined);assert.equal(f.opened.length,2);f.unchanged();
        },{source:disk,companion:html(disk,s+nativeNoteMarkup('n','context',g,a))});
    });
    test('actual native complete note inspection export is new-only, includes all 207 notes beyond the 120 queue and no review decisions',async()=>{
        const s='code;',n=Array.from({length:205},(_,i)=>capture('n'+i,'why '+i,'earlier')).join('')+capture('edited','new',s,'old')+nativeNoteMarkup('legacy','manual');
        await fixture(async f=>{
            const p=await f.open(),d=read(p),u=await initial(p),target=path.join(f.dir,'current audit.json');
            assert.equal(d.queue.rows.length,120);assert.equal(d.queue.summary.notes,207);assert.equal(d.queue.omitted,86);
            assert.ok(d.queue.rows.some(x=>x.id==='edited'));assert.equal(d.allRecords,undefined);
            f.saveQueue.push(f.uri(target));u.find('button','Save complete note inspection').click();const m=u.messages.at(-1);
            assert.deepEqual(Object.keys(m).sort(),['revision','session','type']);await p.webview.receive(m);u.hostMessage(p.webview.sent.at(-1));
            const audit=JSON.parse(fs.readFileSync(target,'utf8')),expected=buildSingleNoteContextAudit({source:s,sourceSha256:sha(s),html:html(s,s+n),htmlSha256:sha(html(s,s+n))});
            assert.deepEqual(audit,expected);assert.deepEqual(audit.binding,d.binding);assert.equal(audit.allRecords.length,207);assert.equal(audit.reviewTemplate,undefined);
            assert.ok(u.all().some(x=>x.textContent.startsWith('Saved complete current note inspection: 207 note records.')));
            assert.ok(f.saveDialogs[0].title.includes('NEW JSON file'));f.unchanged();
        },{source:s,companion:html(s,s+n)});
    });
    test('single-note host discards forged paths, hidden ordinals, stale session/revision and merge/checklist commands',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),row=d.queue.rows[0],legacy=row.ordinal+1;
        const save=msg(d,'saveSingleNoteAudit'),nav=msg(d,'openSingleNoteSource',{target:{kind:'note',ordinal:row.ordinal}});
        for(const m of [{...save,path:'/forged'},{...save,session:'other'},{...save,revision:2},msg(d,'checkDiffAnnotationDeclarations'),
            msg(d,'prepareExport'),{...nav,rawOffset:5},{...nav,target:{kind:'note',ordinal:legacy}},
            {...nav,target:{kind:'note',ordinal:row.ordinal,offset:5}},{...nav,target:{kind:'source-hunk',index:0}}])await p.webview.receive(m);
        assert.equal(f.saveDialogs.length,0);assert.equal(f.opened.length,0);f.unchanged();
    }));
    test('single-note native audit cancellation, occupied destination, source destination and wrong extension preserve files',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),m=msg(d,'saveSingleNoteAudit'),occupied=path.join(f.dir,'occupied.json');
        fs.writeFileSync(occupied,'existing');f.saveQueue.push(undefined,f.uri(occupied),f.files.source,f.uri(path.join(f.dir,'bad.txt')));
        await p.webview.receive(m);assert.match(p.webview.sent.at(-1).message,/cancelled/);
        await p.webview.receive(m);assert.match(p.webview.sent.at(-1).message,/exists/);
        await p.webview.receive(m);assert.match(p.webview.sent.at(-1).message,/NEW local .json/);
        await p.webview.receive(m);assert.match(p.webview.sent.at(-1).message,/NEW local .json/);
        assert.equal(fs.readFileSync(occupied,'utf8'),'existing');assert.equal(fs.existsSync(path.join(f.dir,'bad.txt')),false);
        f.unchanged();
    }));
    test('single-note native audit picker rechecks late external edit and dirty selected documents before any write',async()=>{
        await fixture(async f=>{
            const p=await f.open(),d=read(p),target=path.join(f.dir,'never.json');
            f.saveQueue.push(f.uri(target));f.beforeSavePick(()=>fs.writeFileSync(f.files.source.fsPath,'changed;'));
            await p.webview.receive(msg(d,'saveSingleNoteAudit'));assert.match(p.webview.html,/Note inspection is stale/);
            assert.equal(fs.existsSync(target),false);assert.equal(fs.readFileSync(f.files.source.fsPath,'utf8'),'changed;');
        });
        await fixture(async f=>{
            const p=await f.open(),d=read(p),target=path.join(f.dir,'never.json');
            f.saveQueue.push(f.uri(target));f.beforeSavePick(()=>f.documents.push({uri:f.files.html,isDirty:true}));
            await p.webview.receive(msg(d,'saveSingleNoteAudit'));assert.match(p.webview.html,/Note inspection is stale/);
            assert.equal(fs.existsSync(target),false);f.unchanged();
        });
    });
    test('single-note stale navigation after native open, focus recheck, dirty event and disposed panels are safe',async()=>{
        await fixture(async f=>{
            const p=await f.open(),d=read(p);f.setOpenHook(()=>fs.writeFileSync(f.files.source.fsPath,'later;'));
            await p.webview.receive(msg(d,'openSingleNoteSource',{target:null}));assert.match(p.webview.html,/stale/);assert.equal(f.opened.length,0);
        });
        await fixture(async f=>{
            const p=await f.open(),d=read(p),before=p.webview.html;p.dispose();await p.webview.receive(msg(d,'saveSingleNoteAudit'));assert.equal(p.webview.html,before);assert.equal(f.saveDialogs.length,0);
            f.queue.push(...f.pick);const q=await f.open();const dirty={uri:f.files.source,isDirty:true};f.documents.push(dirty);f.change({document:dirty});assert.match(q.webview.html,/stale/);
            dirty.isDirty=false;f.queue.push(...f.pick);const w=await f.open();fs.writeFileSync(f.files.html.fsPath,defaultHtml+' ');w.show({webviewPanel:w});assert.match(w.webview.html,/stale/);
        });
    });
    test('single-note native selection rejects cancellation, untrusted workspace, dirty or stale metadata, same file, nonlocal/symlink inputs',async()=>{
        await fixture(async f=>{
            f.queue.splice(0,2,undefined);await f.open();assert.equal(f.panels.length,0);
            f.setTrust(false);f.queue.push(...f.pick);const n=f.dialogs.length;await f.open();assert.equal(f.dialogs.length,n);f.setTrust(true);
            const dirty={uri:f.files.source,isDirty:true};f.documents.push(dirty);await f.open();dirty.isDirty=false;
            f.queue.push([f.files.source],[f.files.source]);await f.open();
            f.queue.push([{...f.files.source,scheme:'vscode-remote'}]);await f.open();
            f.queue.push([f.files.source],[{...f.files.html,authority:'server'}]);await f.open();
            if(process.platform!=='win32'){const link=path.join(f.dir,'link.js');fs.symlinkSync(f.files.source.fsPath,link);f.queue.push([f.uri(link)],[f.files.html]);await f.open();}
            fs.writeFileSync(f.files.html.fsPath,html('other;',defaultSource));f.queue.push(...f.pick);await f.open();assert.equal(f.panels.length,0);
            assert.ok(f.warnings.length>=5);
        });
    });
    test('active saved-pair command confirms exact conventional paths/hashes and uses zero file pickers',()=>fixture(async f=>{
        const pkg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../package.json'),'utf8'));
        assert.ok(pkg.activationEvents.includes('onCommand:spectralweb.inspectActiveExplanations'));
        assert.equal(pkg.contributes.commands.find(x=>x.command==='spectralweb.inspectActiveExplanations').title,'Spectral Web: Inspect Saved Explanations for Active Pair');
        f.confirm(choice=>choice);
        const p=await f.openActive(f.uri('/forged.js')),d=read(p),u=await initial(p);
        assert.equal(f.dialogs.length,0);assert.equal(f.confirmations.length,1);
        const c=f.confirmations[0];assert.equal(c.options.modal,true);assert.equal(c.choice,'Inspect saved pair');
        for(let i=0;i<2;i++){assert.ok(c.options.detail.includes(JSON.stringify(f.paths[i])));assert.ok(c.options.detail.includes(sha(f.original[i])));}
        assert.match(c.options.detail,/not unsaved rich drafts/);assert.equal(d.binding.recordCount,2);
        assert.ok(u.find('p','Both saved originals still match.'));f.unchanged();
    }));
    test('active saved-pair command uses the actual ready rich editor instead of unrelated plain selection',()=>fixture(async f=>{
        const panel={active:true},document={uri:f.files.source,isDirty:false},key=f.files.source.toString();
        f.provider.panelsByDocument.set(key,panel);
        f.provider.sipControls.set(key,{panel,document,current:()=>true});
        f.mock.window.activeTextEditor={document:{uri:f.uri(path.join(f.dir,'different.js'))}};
        f.confirm(choice=>choice);
        const p=await f.openActive();assert.equal(read(p).binding.recordCount,2);
        assert.equal(f.dialogs.length,0);f.unchanged();
    }));
    test('active saved-pair confirmation never recaptures a changed original and cancellation has no side effects',async()=>{
        for(const mode of ['cancel','source','companion','dirty','trust'])await fixture(async f=>{
            f.confirm(choice=>{
                if(mode==='cancel')return undefined;
                if(mode==='source'||mode==='companion')fs.appendFileSync(f.paths[mode==='source'?0:1],' ');
                if(mode==='dirty')f.documents.push({uri:f.files.html,isDirty:true});
                if(mode==='trust')f.setTrust(false);
                return choice;
            });
            await f.openActive();assert.equal(f.confirmations.length,1);assert.equal(f.panels.length,0);assert.equal(f.dialogs.length,0);
            if(mode==='cancel'||mode==='dirty'||mode==='trust')f.unchanged();
            if(mode!=='cancel')assert.ok(f.warnings.length>0);
            assert.deepEqual(fs.readdirSync(f.dir).sort(),f.paths.map(p=>path.basename(p)).sort());
        });
    });
    test('active saved-pair refuses missing, aliased, dirty, nonlocal, untitled and unready inputs before confirmation',async()=>{
        for(const mode of ['missing','alias','dirty','remote','untitled','no-focus','unready-rich','html-first','ambiguous-rich'])await fixture(async f=>{
            const doc=f.mock.window.activeTextEditor.document;
            if(mode==='missing')fs.unlinkSync(f.paths[1]);
            if(mode==='alias'){fs.unlinkSync(f.paths[1]);fs.linkSync(f.paths[0],f.paths[1]);}
            if(mode==='dirty')doc.isDirty=true;
            if(mode==='remote')doc.uri={...doc.uri,scheme:'vscode-remote'};
            if(mode==='untitled')doc.isUntitled=true;
            if(mode==='no-focus')f.mock.window.activeTextEditor=undefined;
            if(mode==='unready-rich'||mode==='ambiguous-rich')f.provider.panelsByDocument.set('unready',{active:true});
            if(mode==='ambiguous-rich')f.provider.panelsByDocument.set('another',{active:true});
            if(mode==='html-first')f.provider.htmlFirstPanels.set('html',{panel:{active:true}});
            f.confirm(choice=>choice);
            await f.openActive();assert.equal(f.confirmations.length,0,mode);assert.equal(f.panels.length,0,mode);
            assert.equal(f.dialogs.length,0,mode);assert.ok(f.warnings.length>0,mode);
            if(!['missing','alias'].includes(mode))f.unchanged();
        });
    });
    test('actual combined palette command exposes separate note and SVG queues, verified kind/ordinal navigation and complete new-only audit',async()=>{
        const {crowded,source,pair}=require('./single-explanation-context-tests').combinedFixture,h=crowded();
        await fixture(async f=>{
            const pkg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../package.json'),'utf8'));
            assert.ok(pkg.activationEvents.includes('onCommand:spectralweb.inspectCapturedExplanations'));
            assert.equal(pkg.contributes.commands.find(x=>x.command==='spectralweb.inspectCapturedExplanations').title,'Spectral Web: Inspect Captured Explanations');
            const p=await f.openExplanations(),d=read(p),u=await initial(p);
            assert.equal(p.title,'Spectral Captured Explanations');assert.equal(p.type,'spectralweb.singleExplanationContext');
            assert.equal(f.dialogs.length,2);assert.deepEqual(p.options.localResourceRoots,[]);assert.equal(p.options.enableCommandUris,false);
            assert.equal(d.binding.recordCount,260);assert.equal(d.queue.omitted,11);assert.equal(d.mediaQueue.omitted,6);
            const media=d.mediaQueue.rows.find(x=>x.id==='edited-card'),note=d.queue.rows.find(x=>x.id==='edited-note');
            for(const row of [media,note]){
                const node=u.all().find(x=>x.className==='decision'&&x.children.some(c=>c.tagName==='h3'&&c.textContent.includes(row.id)));
                assert.ok(node);node.children.find(c=>c.tagName==='button').click();
                const m=u.messages.at(-1);assert.equal(m.type,'openSingleExplanationSource');assert.deepEqual(m.target,{kind:row.kind,ordinal:row.ordinal});
                await p.webview.receive(m);u.hostMessage(p.webview.sent.at(-1));assert.equal(f.opened.at(-1).options.selection.start.offset,source.length);
            }
            assert.equal(f.opened.length,2);
            const target=path.join(f.dir,'complete explanations.json');f.saveQueue.push(f.uri(target));
            u.find('button','Save complete explanation inspection').click();const m=u.messages.at(-1);assert.equal(m.type,'saveSingleExplanationAudit');
            await p.webview.receive(m);u.hostMessage(p.webview.sent.at(-1));
            const expected=buildSingleExplanationContextAudit(pair(source,h)),saved=JSON.parse(fs.readFileSync(target,'utf8'));
            assert.deepEqual(saved,expected);assert.deepEqual(saved.binding,d.binding);assert.equal(saved.allRecords.length,260);assert.equal(saved.reviewTemplate,undefined);
            assert.ok(u.all().some(x=>x.textContent.startsWith('Saved complete current explanation inspection: 260 explanation records.')));f.unchanged();
        },{source,companion:h});
    });
    test('combined current v2 host navigates exact image/audio row kinds and exports complete inert evidence without original writes',async()=>{
        const {source,typed,pair}=require('./all-media-inspector-tests').typedFixture,h=pair(typed()).html;
        await fixture(async f=>{
            const p=await f.openExplanations(),d=read(p),u=await initial(p);
            assert.equal(d.format,'spectral-single-captured-explanations-view-v2');assert.equal(d.mediaQueue.summary.mediaAnnotations,5);
            for(const row of d.mediaQueue.rows){
                assert.ok(['img','audio'].includes(row.kind));
                await p.webview.receive(msg(d,'openSingleExplanationSource',{target:{kind:row.kind==='img'?'audio':'img',ordinal:row.ordinal}}));
                assert.equal(f.opened.length,row===d.mediaQueue.rows[0]?0:1);
                const node=u.all().find(x=>x.className==='decision'&&x.children.some(c=>c.tagName==='h3'&&c.textContent.includes(row.id)));
                assert.ok(node);node.children.find(c=>c.tagName==='button').click();
                const m=u.messages.at(-1);assert.deepEqual(m.target,{kind:row.kind,ordinal:row.ordinal});await p.webview.receive(m);u.hostMessage(p.webview.sent.at(-1));
                assert.equal(f.opened.at(-1).options.selection.start.offset,source.length);
            }
            assert.equal(f.opened.length,2);const target=path.join(f.dir,'all media audit.json');f.saveQueue.push(f.uri(target));
            await p.webview.receive(msg(d,'saveSingleExplanationAudit'));
            const saved=JSON.parse(fs.readFileSync(target,'utf8'));assert.deepEqual(saved,buildSingleExplanationContextAudit(pair(typed())));
            assert.ok(!JSON.stringify(saved).includes('data:audio/wav'));f.unchanged();
        },{source,companion:h});
    });
    test('combined native host refuses mismatched kind, hidden media ordinal, cross-mode/session and forged path; cancellation and occupied destinations safe',async()=>{
        const {basic,source}=require('./single-explanation-context-tests').combinedFixture,h=basic();
        await fixture(async f=>{
            const p=await f.openExplanations(),d=read(p),row=d.mediaQueue.rows[0],n=d.queue.rows[0],s=msg(d,'saveSingleExplanationAudit');
            const hidden=buildSingleExplanationContextAudit({source,html:h,sourceSha256:sha(source),htmlSha256:sha(h)}).allRecords.find(x=>x.evidence.id==='legacy-svg').evidence.ordinal;
            for(const m of [{...s,path:'/forged'},{...s,session:'wrong'},{...s,revision:8},msg(d,'saveSingleNoteAudit'),
                msg(d,'openSingleExplanationSource',{target:{kind:'note',ordinal:row.ordinal}}),
                msg(d,'openSingleExplanationSource',{target:{kind:'svg',ordinal:n.ordinal}}),
                msg(d,'openSingleExplanationSource',{target:{kind:'svg',ordinal:hidden}}),
                msg(d,'openSingleNoteSource',{target:{kind:'note',ordinal:n.ordinal}}),
                msg(d,'openSingleExplanationSource',{target:{kind:'svg',ordinal:row.ordinal,offset:0}})])await p.webview.receive(m);
            assert.equal(f.opened.length,0);assert.equal(f.saveDialogs.length,0);
            const occupied=path.join(f.dir,'occupied.json');fs.writeFileSync(occupied,'existing');
            f.saveQueue.push(undefined,f.uri(occupied),f.files.html);
            await p.webview.receive(s);assert.match(p.webview.sent.at(-1).message,/cancelled/);
            await p.webview.receive(s);assert.match(p.webview.sent.at(-1).message,/exists/);
            await p.webview.receive(s);assert.match(p.webview.sent.at(-1).message,/NEW local .json/);
            assert.equal(fs.readFileSync(occupied,'utf8'),'existing');f.unchanged();
        },{source,companion:h});
    });
    test('combined native inspection invalidates late source or companion changes and dirty inputs with no audit write',async()=>{
        const {basic,source}=require('./single-explanation-context-tests').combinedFixture,h=basic();
        for(const mode of ['source','companion','dirty'])await fixture(async f=>{
            const p=await f.openExplanations(),d=read(p),target=path.join(f.dir,'never.json');f.saveQueue.push(f.uri(target));
            f.beforeSavePick(()=>{if(mode==='dirty')f.documents.push({uri:f.files.html,isDirty:true});else fs.appendFileSync(mode==='source'?f.files.source.fsPath:f.files.html.fsPath,' ');});
            await p.webview.receive(msg(d,'saveSingleExplanationAudit'));
            assert.match(p.webview.html,/Explanation inspection is stale/);assert.equal(fs.existsSync(target),false);
            if(mode==='dirty')f.unchanged();
        },{source,companion:h});
    });
};
