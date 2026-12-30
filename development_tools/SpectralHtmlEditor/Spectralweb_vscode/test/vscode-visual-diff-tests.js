'use strict';
// Actual contributed command through host adapter, real disposable
// files and authored browser UI executed in an inert VM DOM model.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {runPage,unpack}=require('./semantic-review-page-tests');
const note=(id,t)=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const svg=(id,w)=>'<svg id="'+id+'" viewBox="0 0 60 30"><rect width="'+w+'" height="10" fill="#abc"/><text x="2" y="20">diagram</text></svg>';
const html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const hostile='</script><img src="https://example.invalid/no" onerror="globalThis.PWNED=1">';
const disp=()=>({dispose(){}});
const defaultSource=['x=1;\nlast;','x=2;\nlast;'];
const defaultHtml=[html(defaultSource[0],'x=1;'+note('note','old')+svg('diagram',10)+'<br>last;'+note('removed','gone')),
    html(defaultSource[1],'x=2;'+note('note',hostile)+svg('diagram',20)+'<br>last;'+note('added','new'))];
async function fixture(fn,{sources=defaultSource,companions=defaultHtml}={}){
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-vscode-diff-'));
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p});
    const files={},paths=[],pick=[];
    for(const [i,side] of ['left','right'].entries()){
        files[side]={};
        for(const [kind,bytes] of [['source',sources[i]],['html',companions[i]]]){
            // Conventional sibling path supports picker suggestion test.
            const p=path.join(dir,side+'.js'+(kind==='html'?'.html':''));
            fs.writeFileSync(p,bytes);paths.push(p);const u=uri(p);files[side][kind]=u;pick.push([u]);
        }
    }
    const original=paths.map(p=>fs.readFileSync(p)),commands=new Map(),dialogs=[],warnings=[],panels=[],queue=[...pick],saveQueue=[],saveDialogs=[],documents=[];
    let trusted=true,change,confirmationCalls=0,openHook=null,beforeSavePick=null,beforeOpenPick=null;const opened=[];
    const mock={ViewColumn:{Beside:-2,One:1},Uri:{file:uri},Range:class{constructor(start,end){this.start=start;this.end=end;}},
        commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments:documents,onDidSaveTextDocument:disp,onDidChangeTextDocument:f=>{change=f;return disp();},
            async openTextDocument(u){
                openHook?.();const text=fs.readFileSync(u.fsPath,'utf8').replace(/^\uFEFF/,'');
                return {uri:u,isDirty:false,getText:()=>text,positionAt:offset=>({offset}),offsetAt:p=>p.offset};
            }},
        window:{registerCustomEditorProvider:disp,async showTextDocument(doc,options){opened.push({doc,options});},showOpenDialog:async options=>{dialogs.push(options);beforeOpenPick?.();return queue.shift();},
            showSaveDialog:async options=>{saveDialogs.push(options);beforeSavePick?.();return saveQueue.shift();},
            showWarningMessage:m=>{warnings.push(m);confirmationCalls++;},
            createWebviewPanel(type,title,column,options){
                const p={type,title,column,options,visible:true,webview:{html:'',sent:[],onDidReceiveMessage(f){this.receive=f;return disp();},async postMessage(m){this.sent.push(m);return true;}},
                    onDidDispose(f){this.close=f;return disp();},onDidChangeViewState(f){this.show=f;return disp();},dispose(){this.close?.();}};
                panels.push(p);return p;
            }
        }
    };
    const entry=path.resolve(__dirname,'../extension.js'),localRequire=Module.createRequire(entry);
    const load=new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};');
    const api=load(n=>n==='vscode'?mock:localRequire(n),{exports:{}});api.activate({extensionUri:uri(path.dirname(entry)),subscriptions:[]});
    const command=commands.get('spectralweb.openVisualDiffReview');
    async function open(){await command({path:'/unselected'});return panels.at(-1);}
    const unchanged=()=>assert.deepEqual(paths.map(p=>fs.readFileSync(p)),original);
    try{await fn({dir,files,paths,original,pick,queue,dialogs,warnings,panels,mock,documents,change:e=>change?.(e),setTrust:x=>trusted=x,setOpenHook:f=>openHook=f,opened,open,unchanged,uri,saveQueue,saveDialogs,beforeSavePick:f=>beforeSavePick=f,beforeOpenPick:f=>beforeOpenPick=f,confirmationCalls:()=>confirmationCalls});}
    finally{for(const p of panels)p.dispose();await fsp.rm(dir,{recursive:true,force:true});}
}
const read=p=>unpack(p.webview.html).data;
const check=d=>({type:'checkDiffInputs',session:d.session,revision:d.revision});
module.exports=test=>{
    test('actual two-way Visual Diff palette command opens four explicit local saved files, companion picker only suggests sibling',()=>fixture(async f=>{
        const p=await f.open(),d=read(p);
        assert.equal(f.dialogs.length,4);assert.equal(f.dialogs[1].defaultUri.fsPath,f.files.left.html.fsPath);assert.equal(f.dialogs[3].defaultUri.fsPath,f.files.right.html.fsPath);
        assert.ok(f.dialogs.every(x=>x.canSelectFiles&&!x.canSelectMany&&!x.canSelectFolders));
        assert.equal(p.type,'spectralweb.diffReview');assert.deepEqual(p.options.localResourceRoots,[]);assert.equal(p.options.enableCommandUris,false);
        assert.equal(d.format,'spectral-visual-diff-v1');assert.equal(d.source.count,1);
        assert.deepEqual(d.source.hunks.map(h=>[h.before.preview,h.after.preview]),[['1','2']]);
        assert.equal(d.source.hunks[0].beforeContext.line,1);
        assert.equal(d.rich.summary.modified,2);assert.equal(d.rich.summary.added,1);assert.equal(d.rich.summary.removed,1);
        assert.equal(d.diagnostics.classificationVerified,true);
        assert.equal(d.branches.left.diagramThumbnails,1);assert.equal(d.branches.right.diagramThumbnails,1);f.unchanged();
    }));
    test('actual diff UI safe diagram/source filters, only navigation and explicit JSON audit actions',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(u.messages.length,1);assert.deepEqual(u.messages[0],check(d));p.webview.receive(u.messages[0]);u.hostMessage(p.webview.sent.at(-1));
        assert.ok(u.find('h2','Source-only differences'));assert.ok(u.find('h2','Rich-layer changes'));
        assert.equal(u.all().filter(n=>n.tagName==='svg').length,4);
        assert.ok(u.all().some(n=>n.tagName==='pre'&&n.textContent===hostile));assert.equal(u.ctx.PWNED,undefined);
        const filter=u.all().find(x=>x.tagName==='select'&&x['aria-label']==='Filter rich differences'),
            search=u.all().find(x=>x.type==='search'),panel=u.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Rich-layer changes'),
            rows=panel.children.filter(x=>x.className==='decision');
        filter.value='modified';filter.change();assert.equal(rows.filter(x=>!x.hidden).length,2);
        search.value='review note impossible';search.events.input();assert.equal(rows.filter(x=>!x.hidden).length,0);
        search.value='diagram';search.events.input();assert.equal(rows.filter(x=>!x.hidden).length,1);
        assert.ok(u.find('button','Recheck original files'));assert.ok(u.all().filter(x=>x.tagName==='button').every(x=>/^(Recheck original files|Open (left|right) (source|hunk)|Inspect source anchor|Save complete annotation audit|Check review declarations|Open source-aligned preview|Open rich layout comparison \(experimental\))$/.test(x.textContent)));
        assert.ok(!unpack(p.webview.html).raw.includes('<'));f.unchanged();
    }));
    test('explicit rich layout button opens a separate restricted no-write panel bound to exact saved input',()=>fixture(async f=>{
        const technical=await f.open(),d=read(technical),ui=runPage(technical.webview.html,{webview:true});
        assert.equal(d.fidelityReviewAvailable,true);
        assert.match(technical.webview.html,/style-src 'sha256-/);assert.match(technical.webview.html,/frame-src 'none'/);
        const btn=ui.find('button','Open rich layout comparison (experimental)');assert.ok(btn);btn.click();
        const req=ui.messages.at(-1);assert.deepEqual(req,{type:'openFidelityDiff',session:d.session,revision:d.revision});
        await technical.webview.receive({...req,path:f.paths[0]});assert.equal(f.panels.length,1);
        await technical.webview.receive({...req,revision:d.revision+1});assert.equal(f.panels.length,1);
        await technical.webview.receive(req);assert.equal(f.panels.length,2);
        const view=f.panels.at(-1);assert.equal(view.type,'spectralweb.fidelityDiff');assert.deepEqual(view.options.localResourceRoots,[]);assert.equal(view.options.enableCommandUris,false);
        assert.equal(view.webview.receive,undefined);assert.match(view.webview.html,/script-src 'sha256-/);assert.doesNotMatch(view.webview.html,/unsafe-eval/);
        const data=view.webview.html.match(/<script type="application\/json" id="fidelity-data">([\s\S]*?)<\/script>/)[1];
        assert.ok(!data.includes('<'));const pair=JSON.parse(data);
        assert.ok(pair.verifiedCorrespondence);assert.equal(pair.left.sourceHash,d.branches.left.sourceSha256);
        assert.ok(pair.reviewStops.every(x=>typeof x.navigation?.label==='string'));assert.match(view.webview.html,/Jump to change/);
        assert.ok(pair.right.records.some(x=>x.notePreview?.includes('PWNED')));
        f.unchanged();f.documents.push({uri:f.files.right.source,isDirty:true});view.show({webviewPanel:{visible:true}});
        assert.match(view.webview.html,/preview is stale/);assert.doesNotMatch(view.webview.html,/id="fidelity-data"/);f.unchanged();
    }));
    test('native saved-file diff source-aligned renderer pages exact inputs and rejects forged/stale requests',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),ui=runPage(p.webview.html,{webview:true});
        assert.equal(d.renderedLanePaging,true);
        const open=ui.find('button','Open source-aligned preview');assert.ok(open);open.click();
        const reqs=ui.messages.filter(x=>x.type==='diffRenderedLanePage');assert.equal(reqs.length,2);
        for(const req of reqs){
            await p.webview.receive(req);const reply=p.webview.sent.at(-1);
            assert.equal(reply.type,'diffRenderedLaneResult');assert.equal(reply.page.scope,req.side);
            assert.equal(reply.page.verified,true);
            assert.equal(reply.page.sourceHash,d.branches[req.side].sourceSha256);
            assert.equal(reply.page.rows.map(r=>r.text+r.eol).join(''),defaultSource[req.side==='left'?0:1]);
            ui.hostMessage(reply);
        }
        assert.ok(ui.all().some(n=>n.tagName==='h3'&&n.textContent==='Verified source-aligned rich preview'));
        assert.ok(ui.all().some(n=>n.tagName==='pre'&&n.textContent===hostile));assert.equal(ui.ctx.PWNED,undefined);
        const count=p.webview.sent.length;
        await p.webview.receive({...reqs[0],path:'/unselected'});assert.equal(p.webview.sent.length,count);
        await p.webview.receive({...reqs[0],session:'forged'});assert.equal(p.webview.sent.length,count);
        await p.webview.receive(reqs[0]);assert.equal(p.webview.sent.at(-1).type,'diffRenderedLaneError');
        f.unchanged();
        fs.appendFileSync(f.paths[0],'changed');
        await p.webview.receive({...reqs[0],requestId:99});assert.ok(p.webview.html.includes('stale'));
        assert.notEqual(p.webview.sent.at(-1).requestId,99);
    }));
    test('native visual diff renders canonical styled literal text safely and searches explanation content, with source unchanged',()=>{
        const {prepareStyledText}=require('../lib/sipStyledText'),source='x=1;';
        const old='  A literal <script> & 🦉  \nOld explanation.',current='  A literal <script> & 🦉  \nSearchable new invariant.';
        const card=(text,style)=>prepareStyledText({kind:'styled-text',text,style},'styled').markup;
        return fixture(async f=>{
            const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
            assert.equal(d.source.status,'unchanged');assert.equal(d.rich.summary.modified,1);
            assert.equal(d.branches.left.richItems[0].styledExplanation.text,old);
            assert.equal(d.branches.right.richItems[0].styledExplanation.text,current);
            assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===old));
            assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===current));
            assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.includes('Verified canonical styled explanation')));
            assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.includes('literal text changed')&&x.textContent.includes('style changed: bold, underline')));
            assert.equal(u.all().filter(x=>x.tagName==='svg').length,4);
            assert.equal(u.all().filter(x=>x.tagName==='script').length,0);
            const search=u.all().find(x=>x.type==='search'),panel=u.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Rich-layer changes');
            const rows=panel.children.filter(x=>x.className==='decision');
            search.value='Searchable new invariant';search.events.input();assert.equal(rows.filter(x=>!x.hidden).length,1);
            search.value='unrelated';search.events.input();assert.equal(rows.filter(x=>!x.hidden).length,0);
            f.unchanged();
        },{sources:[source,source],companions:[html(source,source+card(old,{})),html(source,source+card(current,{bold:true,underline:true}))]});
    });
    test('two-way visual diff renders only re-encoded embedded PNG thumbnails on both sides',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.branches.left.rasterThumbnails,1);assert.equal(d.branches.right.rasterThumbnails,1);
        const images=u.all().filter(x=>x.tagName==='img');assert.equal(images.length,4);
        assert.ok(images.every(x=>x.src.startsWith('data:image/png;base64,')&&!x.onerror));
        assert.ok(p.webview.html.includes('img-src data:'));f.unchanged();
    },{sources:['x','x'],companions:[html('x','x'+require('./review-png-thumbnail-tests').img(require('./review-png-thumbnail-tests').png({pixel:1}))),
        html('x','x'+require('./review-png-thumbnail-tests').img(require('./review-png-thumbnail-tests').png({pixel:2}))) ]}));
    test('native two-way visual diff renders only validated local PCM waveform and playback',()=>{
        const {wav,payload}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav');
        const a=wav({frames:80}),b=Buffer.from(a);b.writeInt16LE(2000,44);
        return fixture(async f=>{
            const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
            assert.equal(d.branches.left.audioPreviews,1);assert.equal(d.branches.right.audioPreviews,1);
            const clips=u.all().filter(x=>x.tagName==='audio');assert.equal(clips.length,4);
            assert.ok(clips.every(x=>x.src.startsWith('data:audio/wav;base64,')&&x.preload==='none'&&!x.autoplay&&!x.onerror));
            assert.ok(p.webview.html.includes('media-src data:'));
            f.unchanged();
        },{sources:['x','x'],companions:[html('x','x'+prepareInlineWav(payload(a),'audio').markup),html('x','x'+prepareInlineWav(payload(b),'audio').markup)]});
    });
    test('native two-way diff safely plays decoded actual Java recorder voice WAV without executing legacy markup',()=>{
        const {wav,payload}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav'),{voiceMarkup}=require('./review-audio-preview-tests');
        const clip=voiceMarkup('audio');
        return fixture(async f=>{
            const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true}),r=d.branches.right.richItems.find(x=>x.kind==='audio').audioPreview;
            assert.equal(r.encoding,'ulaw8-java');assert.equal(r.pcmHash,'43856b39bd9eac26b78ca45d6a12ea6aa604cebce98268fbaf57ab59625a7f57');
            assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.includes('decoded PCM envelope')));
            assert.ok(u.all().some(x=>x.tagName==='audio'&&x.src==='data:audio/wav;base64,'+r.pcmBase64&&x.preload==='none'));
            assert.ok(u.all().filter(x=>x.tagName==='audio').every(x=>!x.autoplay&&!x.onerror));f.unchanged();
        },{sources:['x','x'],companions:[html('x','x'+prepareInlineWav(payload(wav({frames:80})),'audio').markup),html('x','x'+clip)]});
    });
    test('two-way raw CRLF context change flags unchanged identical rich fragment, no invented payload modification',()=>fixture(async f=>{
        const d=read(await f.open());
        assert.equal(d.rich.changes.length,0);assert.equal(d.source.status,'changed');
        const m=d.rawContext.records.find(x=>x.leftId==='equal');
        assert.equal(m.method,'identical-fragment');assert.equal(m.status,'context-changed');assert.equal(m.flags.payloadUnchanged,true);
        assert.equal(m.flags.rawChanged,true);assert.equal(m.flags.projectedChanged,false);
        assert.equal(d.diagnostics.outer.status,'same-shell');f.unchanged();
    },{sources:['x;\r\ny;','x;\ny;'],companions:[html('x;\r\ny;','x;<br>y;'+note('equal','same')),html('x;\ny;','x;<br>y;'+note('equal','same'))]}));
    test('two-way duplicate anonymous annotation ambiguity shown as unpaired branch lists, never fake context matches',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.rich.ambiguous.length,1);assert.equal(d.rich.ambiguous[0].beforeCount,2);assert.equal(d.rich.ambiguous[0].afterCount,2);
        assert.equal(d.rawContext.summary.matchedAnnotations,0);assert.ok(u.find('h2','Ambiguous rich identities'));f.unchanged();
    },{sources:['x','x'],companions:[html('x','x'+note(null,'old')+note(null,'old')),html('x','x'+note(null,'new')+note(null,'new'))]}));
    test('two-way outer shell drift is explicit, never executes HTML; stale metadata cannot certify context',()=>fixture(async f=>{
        const p=await f.open(),d=read(p);assert.equal(d.diagnostics.outer.status,'different-shell');
        assert.equal(d.diagnostics.editorMarkupChanged,false);assert.equal(d.diagnostics.companionBytesChanged,true);assert.equal(d.source.status,'unchanged');
        const u=runPage(p.webview.html,{webview:true});assert.equal(u.ctx.PWNED,undefined);assert.ok(!unpack(p.webview.html).raw.includes('<'));f.unchanged();
    },{sources:['x','x'],companions:[html('x','x'),html('x','x').replace('</body>','<script>globalThis.PWNED=1</script></body>')]}));
    test('two-way malformed or stale companion still shows authoritative raw source but not rich certainty',()=>fixture(async f=>{
        const d=read(await f.open());assert.equal(d.diagnostics.classificationVerified,false);assert.equal(d.source.status,'changed');
        assert.equal(d.rawContext.reliable,false);assert.equal(d.diagnostics.outer.status,'unavailable');
        assert.equal(d.diagnostics.right.metadataMatchesFile,false);f.unchanged();
    },{sources:['x','z'],companions:[html('x','x'+note('a','one')),html('stale','stale'+note('a','two'))]}));
    test('two-way message surface cannot merge, export, choose or write; forged paths and stale IDs ignored',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),before=p.webview.html;
        for(const m of [{...check(d),path:f.paths[0]},{...check(d),session:'wrong'},{...check(d),revision:0},
            {...check(d),type:'applyChoices',choices:{}},{...check(d),type:'confirmExport',approved:true},
            {...check(d),type:'writeFile',path:f.paths[0],contents:'bad'}])p.webview.receive(m);
        assert.equal(p.webview.sent.length,0);assert.equal(p.webview.html,before);assert.equal(f.dialogs.length,4);
        p.webview.receive(check(d));assert.equal(p.webview.sent[0].type,'diffInputsChecked');f.unchanged();
    }));

    test('two-way native audit actions generate complete exact review rows and check declarations without changing originals',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        const out=path.join(f.dir,'diff-audit.json'),save=u.find('button','Save complete annotation audit'),checker=u.find('button','Check review declarations');
        assert.ok(save&&checker);f.saveQueue.push(f.uri(out));save.click();assert.equal(save.disabled,true);
        const m=u.messages.at(-1);assert.deepEqual(Object.keys(m).sort(),['revision','session','type']);assert.equal(m.type,'saveDiffAnnotationAudit');
        await p.webview.receive(m);const a=JSON.parse(fs.readFileSync(out,'utf8'));
        assert.equal(a.format,'spectral-diff-annotation-audit-v1');assert.equal(a.binding.comparisonId,d.inputId);
        assert.equal(a.summary.leftAnnotations,3);assert.equal(a.summary.rightAnnotations,3);assert.equal(a.summary.rows,4);
        assert.equal(a.summary.added,1);assert.equal(a.summary.removed,1);assert.equal(a.reviewTemplate.decisions.length,4);
        assert.equal(p.webview.sent.at(-1).type,'diffAuditResult');u.hostMessage(p.webview.sent.at(-1));assert.equal(save.disabled,false);
        assert.ok(u.all().some(x=>x.textContent.includes('Saved complete audit: 4 records')));
        const declared=a.reviewTemplate;declared.decisions[0].status='reviewed';declared.decisions[0].comment=hostile;
        const file=path.join(f.dir,'review.json');fs.writeFileSync(file,JSON.stringify(declared));const before=fs.readdirSync(f.dir);
        f.queue.push([f.uri(file)]);checker.click();assert.equal(u.messages.at(-1).type,'checkDiffAnnotationDeclarations');
        await p.webview.receive(u.messages.at(-1));const result=p.webview.sent.at(-1);
        assert.equal(result.type,'diffAuditResult');assert.match(result.message,/1 marked reviewed, 3 unreviewed/);assert.match(result.message,/Receipt SHA-256 [0-9a-f]{64}/);
        assert.ok(!result.message.includes(hostile));u.hostMessage(result);assert.equal(u.ctx.PWNED,undefined);
        assert.deepEqual(fs.readdirSync(f.dir),before);f.unchanged();
    }));
    test('two-way audit requests with extra fields, stale revision, cancellation or existing destination do not write files',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),m={type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision};
        await p.webview.receive({...m,path:f.dir});await p.webview.receive({...m,session:'wrong'});
        await p.webview.receive({...m,revision:0});assert.equal(f.saveDialogs.length,0);
        const before=fs.readdirSync(f.dir);f.saveQueue.push(undefined);
        await p.webview.receive(m);assert.deepEqual(fs.readdirSync(f.dir),before);
        const old=path.join(f.dir,'old.json');fs.writeFileSync(old,'keep');f.saveQueue.push(f.uri(old));
        await p.webview.receive(m);assert.equal(fs.readFileSync(old,'utf8'),'keep');assert.match(p.webview.sent.at(-1).message,/already exists/);
        f.unchanged();
    }));
    test('two-way native audit picker late input change invalidates and creates no JSON',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),out=path.join(f.dir,'never.json');
        f.saveQueue.push(f.uri(out));f.beforeSavePick(()=>fs.writeFileSync(f.files.right.html.fsPath,'changed inside picker'));
        await p.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
        assert.ok(!fs.existsSync(out));assert.match(p.webview.html,/Diff review is stale/);
    }));
    test('two-way declaration check refuses stale comparison, dirty review file and malformed declarations',()=>fixture(async f=>{
        let p=await f.open(),d=read(p),out=path.join(f.dir,'audit.json');
        const m=x=>({type:x,session:d.session,revision:d.revision});
        f.saveQueue.push(f.uri(out));await p.webview.receive(m('saveDiffAnnotationAudit'));
        const declared=JSON.parse(fs.readFileSync(out,'utf8')).reviewTemplate,file=path.join(f.dir,'decl.json');
        fs.writeFileSync(file,JSON.stringify(declared));f.documents.push({uri:f.uri(file),isDirty:true});
        f.queue.push([f.uri(file)]);await p.webview.receive(m('checkDiffAnnotationDeclarations'));assert.match(p.webview.sent.at(-1).message,/unsaved/);
        f.documents.pop();fs.writeFileSync(file,JSON.stringify(declared).replace('"status":"unreviewed"','"status":"unreviewed","status":"reviewed"'));
        f.queue.push([f.uri(file)]);await p.webview.receive(m('checkDiffAnnotationDeclarations'));assert.match(p.webview.sent.at(-1).message,/duplicate/);
        fs.writeFileSync(file,JSON.stringify(declared));
        fs.writeFileSync(f.files.right.html.fsPath,defaultHtml[1].replace(note('added','new'),note('added','updated')));
        f.queue.push(...f.pick);p=await f.open();d=read(p);f.queue.push([f.uri(file)]);
        await p.webview.receive(m('checkDiffAnnotationDeclarations'));assert.match(p.webview.sent.at(-1).message,/stale/);
    }));
    test('unverified two-way comparison exposes no audit actions and forged message cannot open picker',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.diagnostics.classificationVerified,false);
        assert.equal(u.find('button','Save complete annotation audit'),undefined);
        assert.equal(u.find('button','Check review declarations'),undefined);
        await p.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
        await p.webview.receive({type:'checkDiffAnnotationDeclarations',session:d.session,revision:d.revision});
        assert.equal(f.saveDialogs.length,0);assert.equal(f.dialogs.length,4);f.unchanged();
    },{sources:['x','z'],companions:[html('x','x'+note('a','one')),html('stale','stale'+note('a','two'))]}));
    test('two-way native audit writes every ambiguous candidate row when displayed records are bounded',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),dest=path.join(f.dir,'all.json');
        assert.equal(d.rich.ambiguous[0].beforeCount,200);assert.equal(d.rich.ambiguous[0].afterCount,200);
        assert.equal(d.rich.ambiguous[0].before.length,12);
        f.saveQueue.push(f.uri(dest));await p.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
        const a=JSON.parse(fs.readFileSync(dest,'utf8'));
        assert.equal(a.summary.rows,400);assert.equal(a.summary.ambiguousLeft,200);assert.equal(a.summary.ambiguousRight,200);
        assert.equal(a.ambiguityGroups[0].leftOrdinals.length,200);assert.equal(a.reviewTemplate.decisions.length,400);
        f.unchanged();
    },{sources:['x','x'],companions:[html('x','x'+note(null,'old').repeat(200)),html('x','x'+note(null,'new').repeat(200))]}));
    test('two-way recheck, focus and dirty input edits invalidate stale review independently',()=>fixture(async f=>{
        const p=await f.open(),d=read(p);fs.writeFileSync(f.files.right.source.fsPath,'external');p.webview.receive(check(d));
        assert.match(p.webview.html,/Diff review is stale/);assert.equal(fs.readFileSync(f.files.right.source.fsPath,'utf8'),'external');
        fs.writeFileSync(f.files.right.source.fsPath,f.original[2]);f.queue.push(...f.pick);
        const q=await f.open();const dirty={uri:f.files.left.html,isDirty:true};f.documents.push(dirty);f.change({document:dirty});
        assert.match(q.webview.html,/Diff review is stale/);
        dirty.isDirty=false;f.queue.push(...f.pick);const t=await f.open();fs.writeFileSync(f.files.right.html.fsPath,defaultHtml[1]+' ');
        t.show({webviewPanel:t});assert.match(t.webview.html,/Diff review is stale/);
    }));
    test('two-way source navigation opens only selected originals at exact host-resolved hunk/annotation offsets',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        u.find('button','Open right hunk').click();const m=u.messages.at(-1);
        assert.deepEqual(m.target,{kind:'source-hunk',index:0});
        await p.webview.receive(m);assert.equal(f.opened.at(-1).doc.uri.fsPath,f.files.right.source.fsPath);assert.equal(f.opened.at(-1).options.selection.start.offset,d.source.hunks[0].targetStart);
        const note=d.branches.left.richItems.find(x=>x.id==='note');
        await p.webview.receive({type:'openDiffSource',session:d.session,revision:d.revision,side:'left',target:{kind:'annotation',ordinal:note.ordinal}});
        assert.equal(f.opened.at(-1).options.selection.start.offset,note.sourceOffset);
        const n=f.opened.length;
        for(const bad of [{...m,side:'base'},{...m,path:'/not/selected'},{...m,target:{kind:'source-hunk',index:999}},{...m,target:{kind:'annotation',ordinal:9999}}])await p.webview.receive(bad);
        assert.equal(f.opened.length,n);f.unchanged();
    }));
    test('two-way BOM-aware navigation offsets roundtrip, late source edit refuses native open',()=>fixture(async f=>{
        const p=await f.open(),d=read(p),m={type:'openDiffSource',session:d.session,revision:d.revision,side:'left',target:{kind:'source-hunk',index:0}};
        await p.webview.receive(m);assert.equal(f.opened[0].options.selection.start.offset,d.source.hunks[0].start-1);
        f.setOpenHook(()=>fs.writeFileSync(f.files.left.source.fsPath,'changed while opening'));
        await p.webview.receive(m);assert.equal(f.opened.length,1);assert.match(p.webview.html,/Diff review is stale/);
    },{sources:['\uFEFFx=1;','\uFEFFx=2;'],companions:[html('\uFEFFx=1;','x=1;'),html('\uFEFFx=2;','x=2;')]}));
    test('bounded two-way display prioritizes changed late notes, counts all changes and never hides omissions',()=>fixture(async f=>{
        const d=read(await f.open());assert.equal(d.rich.summary.modified,200);assert.equal(d.rich.changes.length,180);assert.equal(d.rich.omitted,20);
        assert.equal(d.branches.left.richItems.length,120);assert.equal(d.branches.left.richItemsOmitted,80);
        assert.equal(d.rawContext.summary.matchedAnnotations,200);assert.equal(d.rawContext.records.length,180);assert.equal(d.rawContext.omitted,20);f.unchanged();
    },{sources:['x','x'],companions:[html('x','x'+Array.from({length:200},(_,i)=>note('n'+i,'old')).join('')),html('x','x'+Array.from({length:200},(_,i)=>note('n'+i,'new')).join(''))]}));
    test('native Visual Diff capture queue exposes an unchanged late note despite full rich-change budget; exact guarded navigation and audit',async()=>{
        const {declareNoteContext}=require('../lib/noteContextEvidence'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
        const sha=s=>require('node:crypto').createHash('sha256').update(s,'utf8').digest('hex');
        const l='first=1;\na;\nb;\nc;\nd;\ne;\nf;\nlast;',r=l.replace('=1','=2');
        const capture=nativeNoteMarkup('late_capture','Context <script> 🦉',declareNoteContext(sha(l),'late_capture','Context <script> 🦉'));
        const companions=[l,r].map((src,i)=>html(src,src.slice(0,src.indexOf('\n'))+
            Array.from({length:205},(_,j)=>note('legacy'+j,i?'new':'old')).join('')+src.slice(src.indexOf('\n')).replace(/\n/g,'<br>')+capture));
        await fixture(async f=>{
            const p=await f.open(),d=read(p),right=d.branches.right;
            assert.equal(d.rich.summary.modified,205);assert.equal(d.rich.changes.length,180);
            assert.equal(right.richItems.length,120);assert.equal(right.richItems.some(x=>x.id==='late_capture'),false);
            assert.equal(d.branches.left.noteContextReview.summary.bothMatch,1);
            assert.equal(right.noteContextReview.summary.notes,206);assert.equal(right.noteContextReview.summary.noDeclaration,205);
            assert.equal(right.noteContextReview.summary.sourceDrift,1);assert.equal(right.noteContextReview.summary.identityPayloadDrift,0);
            const queued=right.noteContextReview.rows[0];assert.equal(queued.id,'late_capture');assert.equal(queued.sourceOffset,r.length);
            const u=runPage(p.webview.html,{webview:true}),panel=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right / later captured note context · 1 flagged');
            assert.ok(panel);const filter=panel.children.find(x=>x.tagName==='label').children.find(x=>x.tagName==='select');
            filter.value='source';filter.change();
            assert.ok(panel.children.some(x=>x.textContent.startsWith('1 of 1 displayed match filter')));
            const search=panel.children.find(x=>x.type==='search');search.value='not here';search.events.input();
            assert.ok(panel.children.some(x=>x.textContent.startsWith('0 of 1 displayed match filter')));
            search.value='context';search.events.input();
            const row=panel.children.find(x=>x.className==='decision');assert.equal(row.hidden,false);
            assert.ok(row.children.some(x=>x.tagName==='pre'&&x.textContent==='Context <script> 🦉'));
            row.children.find(x=>x.tagName==='button').click();const m=u.messages.at(-1);
            assert.deepEqual(m.target,{kind:'annotation',ordinal:queued.ordinal});
            await p.webview.receive(m);assert.equal(f.opened.at(-1).doc.uri.fsPath,f.files.right.source.fsPath);
            assert.equal(f.opened.at(-1).options.selection.start.offset,r.length);
            const output=path.join(f.dir,'capture-audit.json');f.saveQueue.push(f.uri(output));
            await p.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
            const a=JSON.parse(fs.readFileSync(output,'utf8'));assert.equal(a.allRecords.length,206);
            assert.deepEqual(a.noteContextSummary.right,right.noteContextReview.summary);
            f.unchanged();
            fs.writeFileSync(f.files.right.source.fsPath,r+' changed');
            await p.webview.receive(m);assert.match(p.webview.html,/Diff review is stale/);
            assert.equal(f.opened.length,1);
        },{sources:[l,r],companions});
    });
    test('native Visual Diff BOM ambiguity remains an advisory flag; exact file hashes and document navigation are unchanged',async()=>{
        const {declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
        const sha=s=>require('node:crypto').createHash('sha256').update(s,'utf8').digest('hex'),s='code;',disk='\uFEFF'+s;
        const g=declareNoteContext(sha(s),'n','context'),a=declareNoteAnchorContext(g,s,s.length),n=nativeNoteMarkup('n','context',g,a);
        await fixture(async f=>{
            const p=await f.open(),d=read(p),q=d.branches.right.noteContextReview;
            assert.equal(d.diagnostics.classificationVerified,true);
            assert.equal(d.branches.left.noteContextReview.summary.bothMatch,1);assert.equal(q.summary.bomAmbiguous,1);
            assert.equal(q.summary.sourceDrift,0);assert.equal(q.summary.localUnverified,1);
            assert.equal(d.branches.right.sourceSha256,sha(disk));assert.equal(q.rows[0].sourceOffset,disk.length);
            const u=runPage(p.webview.html,{webview:true}),section=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right / later captured note context · 1 flagged');
            assert.ok(section);const ctl=section.children.find(x=>x.tagName==='label').children.find(x=>x.tagName==='select');
            ctl.value='bom';ctl.change();assert.ok(section.children.some(x=>x.textContent.startsWith('1 of 1 displayed match filter')));
            const row=section.children.find(x=>x.className==='decision');assert.ok(row.children.some(x=>x.textContent.startsWith('Leading UTF-8 BOM ambiguity:')));
            row.children.find(x=>x.tagName==='button').click();await p.webview.receive(u.messages.at(-1));
            assert.equal(f.opened.at(-1).options.selection.start.offset,s.length);
            f.unchanged();
        },{sources:[s,disk],companions:[html(s,s+n),html(disk,s+n)]});
    });
    test('native SVG/styled capture queue exposes unchanged late card beyond generic change budget, exact guarded navigation and full audit',async()=>{
        const {prepareStyledText}=require('../lib/sipStyledText'),{declareMediaContext,capturedMediaMarkup}=require('../lib/mediaContextEvidence');
        const sha=s=>require('node:crypto').createHash('sha256').update(s,'utf8').digest('hex');
        const l='first=1;\na;\nb;\nc;\nd;\ne;\nf;\nlast;',r=l.replace('=1','=2');
        const p=prepareStyledText({kind:'styled-text',text:'Context <script> 🦉',id:'late_card'},'late_card'),stamp=capturedMediaMarkup(p.markup,declareMediaContext(sha(l),p.id,'styled-text',p.markup));
        const companions=[l,r].map((src,i)=>html(src,src.slice(0,src.indexOf('\n'))+
            Array.from({length:205},(_,j)=>note('legacy'+j,i?'new':'old')).join('')+src.slice(src.indexOf('\n')).replace(/\n/g,'<br>')+stamp));
        await fixture(async f=>{
            const panel=await f.open(),d=read(panel),right=d.branches.right;
            assert.equal(d.rich.summary.modified,205);assert.equal(right.richItems.some(x=>x.id==='late_card'),false);
            assert.equal(d.branches.left.mediaContextReview.summary.bothMatch,1);assert.equal(right.mediaContextReview.summary.sourceDrift,1);
            assert.equal(right.noteContextReview.summary.sourceDrift,0);const queued=right.mediaContextReview.rows[0];assert.equal(queued.id,p.id);
            const u=runPage(panel.webview.html,{webview:true}),section=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right / later captured SVG/styled context · 1 flagged');
            assert.ok(section);const row=section.children.find(x=>x.className==='decision');assert.ok(row.children.some(x=>x.tagName==='pre'&&x.textContent==='Context <script> 🦉'));
            row.children.find(x=>x.tagName==='button').click();await panel.webview.receive(u.messages.at(-1));assert.equal(f.opened.at(-1).options.selection.start.offset,r.length);
            const output=path.join(f.dir,'media-audit.json');f.saveQueue.push(f.uri(output));
            await panel.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
            const a=JSON.parse(fs.readFileSync(output,'utf8'));assert.equal(a.allRecords.length,206);assert.deepEqual(a.mediaContextSummary.right,right.mediaContextReview.summary);
            f.unchanged();
        },{sources:[l,r],companions});
    });
    test('native image/audio capture queue navigates late flagged records and complete diff summary without changing old SVG scope',async()=>{
        const {source,typed}=require('./all-media-inspector-tests').typedFixture,media=typed().slice(source.length);
        const companions=[0,1].map(i=>html(source,source+Array.from({length:155},(_,j)=>note('legacy'+j,i?'new':'old')).join('')+media));
        await fixture(async f=>{
            const panel=await f.open(),d=read(panel),right=d.branches.right,q=right.rasterAudioContextReview;
            assert.equal(q.summary.imageAnnotations,2);assert.equal(q.summary.audioAnnotations,2);assert.equal(q.summary.needsInspection,2);
            assert.equal(right.mediaContextReview.summary.svgAnnotations,1);assert.equal(right.mediaContextReview.summary.noDeclaration,1);
            assert.ok(!right.richItems.some(x=>x.id==='sound'));
            const u=runPage(panel.webview.html,{webview:true}),section=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right / later captured image/audio context · 2 flagged');
            assert.ok(section);for(const id of ['pic','sound']){
                const row=section.children.find(x=>x.className==='decision'&&x.children[0].textContent.includes(id));assert.ok(row);
                row.children.find(x=>x.tagName==='button').click();await panel.webview.receive(u.messages.at(-1));u.hostMessage(panel.webview.sent.at(-1));
                assert.equal(f.opened.at(-1).options.selection.start.offset,source.length);
            }
            const output=path.join(f.dir,'typed-media-audit.json');f.saveQueue.push(f.uri(output));await panel.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
            const a=JSON.parse(fs.readFileSync(output,'utf8'));assert.equal(a.allMediaContextSummary.right.audioAnnotations,2);assert.equal(a.allMediaContextSummary.right.identityPayloadDrift,1);
            assert.equal(a.mediaContextSummary.right.svgAnnotations,1);assert.ok(!JSON.stringify(a).includes('data:audio/wav'));f.unchanged();
        },{sources:[source,source],companions});
    });
    test('two-way weak correspondence is explicitly uncertain; exceeded source diff budget never says unchanged',async()=>{
        const a='a\nb',b='changed\nb',n=note(null,'same');
        await fixture(async f=>{
            const d=read(await f.open()),m=d.rawContext.records.find(r=>r.kind==='note');
            assert.ok(m);assert.equal(m.flags.candidateCorrespondence,true);assert.equal(m.flags.uncertain,true);
        },{sources:[a,b],companions:[html(a,'a'+n+'<br>b'),html(b,'changed<br>b'+n)]});
        const x='a'.repeat(3000),y='z'.repeat(3000);
        await fixture(async f=>{const d=read(await f.open());assert.equal(d.source.status,'unavailable');assert.match(d.source.reason,/budget/);f.unchanged();},
            {sources:[x,y],companions:[html(x,x),html(y,y)]});
    });
    test('raw hunk preserves whole astral scalar and exact UTF-8 hash',()=>fixture(async f=>{
        const d=read(await f.open()),h=d.source.hunks[0];
        assert.equal(h.before.scalarBoundaryWarning,false);assert.equal(h.after.scalarBoundaryWarning,false);
        assert.equal(h.before.hashEncoding,'utf8');assert.equal(h.after.hashEncoding,'utf8');
        assert.deepEqual([h.start,h.end,h.before.preview,h.after.preview],[1,3,'🦉','🦊']);
        const hash=s=>require('node:crypto').createHash('sha256').update(Buffer.from(s,'utf8')).digest('hex');
        assert.equal(h.before.sha256,hash(h.before.preview));assert.equal(h.after.sha256,hash(h.after.preview));
        assert.notEqual(h.before.sha256,h.after.sha256);
        f.unchanged();
    },{sources:['x🦉;','x🦊;'],companions:[html('x🦉;','x🦉;'),html('x🦊;','x🦊;')]}));
    test('two-way cancellation, untrusted/dirty/remote/invalid selected files do not open review',()=>fixture(async f=>{
        f.queue.splice(1,3,undefined);assert.equal(await f.open(),undefined);
        f.queue.push([{...f.files.left.source,scheme:'vscode-remote'}]);await f.open();assert.equal(f.panels.length,0);
        f.setTrust(false);f.queue.push(...f.pick);await f.open();f.setTrust(true);assert.equal(f.panels.length,0);
        const dirty={uri:f.files.left.source,isDirty:true};f.documents.push(dirty);f.queue.push(...f.pick);await f.open();dirty.isDirty=false;
        assert.equal(f.panels.length,0);
        if(process.platform!=='win32'){const link=path.join(f.dir,'link.js');fs.symlinkSync(f.files.left.source.fsPath,link);f.queue.push([f.uri(link)],...f.pick.slice(1));await f.open();assert.equal(f.panels.length,0);}
        fs.writeFileSync(f.files.right.html.fsPath,Buffer.from([0xff,0xc0]));f.queue.push(...f.pick);await f.open();assert.equal(f.panels.length,0);
        assert.ok(f.warnings.length>=4);
    }));
    const manySource='x🦉;';
    const manyHtml=side=>html(manySource,manySource+
        Array.from({length:250},(_,i)=>note('note-'+String(i).padStart(3,'0'),side==='new'&&i===249?hostile+' unique-tail-249':side+' explanation '+i)).join('')+
        svg('late-diagram',side==='new'?29:10));
    const largeFixture=fn=>fixture(fn,{sources:[manySource,manySource],companions:[manyHtml('old'),manyHtml('new')]});
    const requestPage=(d,requestId,filter='all',query='',page=0)=>({type:'requestDiffChangePage',session:d.session,revision:d.revision,requestId,filter,query,page});
    test('native complete rich paging covers every classified change past initial bound with stable order and safe late media',()=>largeFixture(async f=>{
        const p=await f.open(),d=read(p);
        assert.equal(d.diagnostics.classificationVerified,true);assert.equal(d.source.status,'unchanged');
        assert.equal(d.rich.changes.length,180);assert.equal(d.rich.omitted,71);
        assert.deepEqual(d.richPaging,{format:'spectral-rich-change-paging-v1',total:251,pageSize:20,maxQuery:160});
        assert.ok(!d.rich.changes.some(c=>c.after?.id==='note-249'));
        const {buildDiffAnnotationAudit}=require('../lib/diffAnnotationReviewAudit'),{hash}=require('../lib/vscodeReviewInputs');
        const input=side=>({source:manySource,sourceSha256:hash(manySource),html:manyHtml(side),htmlSha256:hash(manyHtml(side))});
        const audit=buildDiffAnnotationAudit({left:input('old'),right:input('new')});assert.equal(audit.summary.rows,251);
        let requestId=0;const ids=[],hashes=[];
        for(let page=0;page<13;page++){
            await p.webview.receive(requestPage(d,++requestId,'all','',page));
            const m=p.webview.sent.at(-1);assert.equal(m.type,'diffChangePage');const x=m.page;
            assert.equal(x.inputId,d.inputId);assert.equal(x.requestId,requestId);assert.equal(x.page,page);assert.equal(x.matched,251);assert.equal(x.pages,13);
            assert.equal(x.rows.length,page===12?11:20);assert.ok(Buffer.byteLength(JSON.stringify(x))<=2*1024*1024);
            ids.push(...x.rows.map(c=>c.after.id));hashes.push(...x.rows.map(c=>c.after.rawHash));
            if(page===12){const late=x.rows.find(c=>c.after.id==='late-diagram');assert.equal(late.after.thumbnail.state,'static');assert.equal(late.after.thumbnail.sourceHash,late.after.rawHash);}
        }
        assert.deepEqual(ids,[...Array.from({length:250},(_,i)=>'note-'+String(i).padStart(3,'0')),'late-diagram']);
        assert.equal(new Set(ids).size,251);assert.equal(new Set(hashes).size,251);
        const auditById=new Map(audit.allRecords.map(r=>[r.evidence.right.id,r.evidence.right.payloadSha256]));
        assert.deepEqual(hashes,ids.map(id=>auditById.get(id)));
        await p.webview.receive(requestPage(d,++requestId,'modified','UNIQUE-TAIL-249'));
        const found=p.webview.sent.at(-1).page;assert.equal(found.matched,1);assert.equal(found.rows[0].after.id,'note-249');
        const selected=found.rows[0].after;assert.ok(selected.anchor.sourceMappingUnique);
        await p.webview.receive({type:'openDiffSource',session:d.session,revision:d.revision,side:'right',target:{kind:'paged-annotation',requestId,ordinal:selected.ordinal}});
        assert.equal(f.opened.at(-1).options.selection.start.offset,manySource.length);
        const opened=f.opened.length;
        await p.webview.receive({type:'openDiffSource',session:d.session,revision:d.revision,side:'right',target:{kind:'paged-annotation',requestId,ordinal:1}});
        assert.equal(f.opened.length,opened);
        await p.webview.receive(requestPage(d,++requestId,'addedremoved','',0));assert.equal(p.webview.sent.at(-1).page.matched,0);
        await p.webview.receive({type:'openDiffSource',session:d.session,revision:d.revision,side:'right',target:{kind:'paged-annotation',requestId:requestId-1,ordinal:selected.ordinal}});
        assert.equal(f.opened.length,opened);f.unchanged();
    }));
    test('complete rich paging UI searches omitted notes, rejects stale replies and navigates verified page anchors',()=>largeFixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        const search=u.all().find(x=>x.type==='search'&&x['aria-label']==='Search rich differences');
        const submit=u.find('button','Search all 251 changes'),next=u.find('button','Next page'),prev=u.find('button','Previous page');
        assert.ok(submit&&next&&prev);assert.ok(next.disabled&&prev.disabled);
        search.value='unique-tail-249';search.events.input();submit.click();assert.ok(submit.disabled);
        const tailRequest=u.messages.at(-1);assert.equal(tailRequest.type,'requestDiffChangePage');
        await p.webview.receive(tailRequest);const tail=p.webview.sent.at(-1);
        assert.equal(tail.page.rows[0].after.id,'note-249');u.hostMessage(tail);
        assert.ok(!submit.disabled&&next.disabled&&prev.disabled);
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===hostile+' unique-tail-249'));assert.equal(u.ctx.PWNED,undefined);
        const row=u.all().find(x=>x.className==='decision'&&x.children[0].textContent.includes('note-249'));
        const pair=row.children.find(x=>x.className==='diff-pair'),nav=pair.children[1].children.find(x=>x.tagName==='button');nav.click();
        const navMessage=u.messages.at(-1);assert.equal(navMessage.target.kind,'paged-annotation');assert.equal(navMessage.target.requestId,tailRequest.requestId);
        await p.webview.receive(navMessage);assert.equal(f.opened.at(-1).options.selection.start.offset,manySource.length);
        search.value='';search.events.input();submit.click();const headRequest=u.messages.at(-1);
        u.hostMessage(tail);assert.ok(submit.disabled); // late page cannot replace pending request
        await p.webview.receive(headRequest);u.hostMessage(p.webview.sent.at(-1));
        assert.ok(!next.disabled&&prev.disabled);next.click();const second=u.messages.at(-1);assert.equal(second.page,1);
        await p.webview.receive(second);u.hostMessage(p.webview.sent.at(-1));assert.ok(!prev.disabled&&!next.disabled);
        assert.ok(u.find('p','21–40 of 251 matching changes (all 251 classified changes searched).'));
        search.value='late-diagram';search.events.input();submit.click();await p.webview.receive(u.messages.at(-1));u.hostMessage(p.webview.sent.at(-1));
        assert.equal(u.all().filter(x=>x.tagName==='svg').length,2); // only omitted SVG page, safe typed previews
        assert.equal(u.ctx.PWNED,undefined);f.unchanged();
    }));
    test('bounded complete page message surface refuses bad shape, stale session, out-of-range and changed saved input',()=>largeFixture(async f=>{
        const p=await f.open(),d=read(p);
        for(const bad of [{...requestPage(d,1),path:f.paths[0]},{...requestPage(d,1),session:'bad'},requestPage(d,1,'unknown'),requestPage(d,1,'all','x'.repeat(161)),requestPage(d,1,'all','',-1),
            requestPage(d,0),{...requestPage(d,1),page:1.5}]){
            await p.webview.receive(bad);
        }
        assert.equal(p.webview.sent.length,0);
        await p.webview.receive(requestPage(d,1,'all','',999));assert.equal(p.webview.sent.at(-1).type,'diffChangePageError');
        await p.webview.receive(requestPage(d,2));assert.equal(p.webview.sent.at(-1).type,'diffChangePage');
        const sent=p.webview.sent.length;
        fs.writeFileSync(f.paths[0],'changed on disk');
        await p.webview.receive(requestPage(d,3));assert.equal(p.webview.sent.length,sent);assert.match(p.webview.html,/Diff review is stale/);
        assert.equal(f.opened.length,0);
    }));

    test('late PNG page re-encodes a bounded preview subset, never embeds raw images or active attributes',()=>{
        const {img,png}=require('./review-png-thumbnail-tests');
        const body=(side)=>manySource+Array.from({length:185},(_,i)=>note('note-'+i,side+' note '+i)).join('')+
            Array.from({length:4},(_,i)=>img(png({pixel:(side==='new'?100:10)+i})).replace('id="raster"','id="pic-'+i+'"')).join('');
        return fixture(async f=>{
            const p=await f.open(),d=read(p);assert.equal(d.richPaging.total,189);
            assert.ok(!d.rich.changes.some(c=>c.after?.id==='pic-3'));
            await p.webview.receive(requestPage(d,1,'media','pic-'));
            const page=p.webview.sent.at(-1).page;assert.equal(page.matched,4);
            const thumbs=page.rows.flatMap(c=>[c.before.rasterThumbnail,c.after.rasterThumbnail]);
            assert.equal(thumbs.filter(x=>x.state==='raster').length,2);assert.equal(thumbs.filter(x=>x.state==='budget').length,6);
            for(const c of page.rows)for(const x of [c.before,c.after])if(x.rasterThumbnail.state==='raster')assert.equal(x.rasterThumbnail.sourceHash,x.rawHash);
            assert.ok(!JSON.stringify(page).includes('data:image/png;base64,'));f.unchanged();
        },{sources:[manySource,manySource],companions:[html(manySource,body('old')),html(manySource,body('new'))]});
    });

    test('actual two-way attachment and video cards compare decoded bytes versus name without loading original media',()=>{
        const a=(name,data)=>'<a class="spectral-attachment" id="attachment-demo" download="'+name+'" href="data:application/octet-stream;base64,'+data+'">file</a>';
        const v=data=>'<video id="video-demo" controls="" src="data:video/webm;base64,'+data+'"></video>';
        return fixture(async f=>{
            const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
            assert.equal(d.branches.left.richItems.find(x=>x.id==='attachment-demo').embeddedPayload.bytes,2);
            assert.ok(u.all().some(x=>x.tagName==='p'&&/Embedded payload bytes identical/.test(x.textContent)));
            assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent==='Stored download name changed'));
            assert.ok(u.all().some(x=>x.tagName==='p'&&/Embedded payload bytes changed/.test(x.textContent)));
            assert.equal(u.all().filter(x=>x.tagName==='video'||x.tagName==='a').length,0);
            assert.ok(!unpack(p.webview.html).raw.includes('data:video/webm;base64,'));
            assert.ok(!unpack(p.webview.html).raw.includes('data:application/octet-stream;base64,'));
            f.unchanged();
        },{sources:['x','x'],companions:[html('x','x'+a('old.bin','AAE=')+v('AAE=')),html('x','x'+a('new.bin','AAE=')+v('AgM='))]});
    });
    test('late attachment/video page carries bounded inert byte evidence, never original payload or a link',()=>{
        const a=(name,data)=>'<a class="spectral-attachment" id="late-attachment" download="'+name+'" href="data:application/octet-stream;base64,'+data+'">file</a>';
        const v=data=>'<video id="late-video" controls="" src="data:video/webm;base64,'+data+'"></video>';
        const body=(side,data)=>'x'+Array.from({length:185},(_,i)=>note('late-note-'+i,side+'-'+i)).join('')+a(side+'.bin',data)+v(data);
        return fixture(async f=>{
            const p=await f.open(),d=read(p);assert.equal(d.richPaging.total,187);
            const u=runPage(p.webview.html,{webview:true}),search=u.all().find(x=>x.type==='search'&&x['aria-label']==='Search rich differences'),submit=u.find('button','Search all 187 changes');
            search.value='late-attachment';search.events.input();submit.click();
            await p.webview.receive(u.messages.at(-1));const packet=p.webview.sent.at(-1),row=packet.page.rows[0];
            assert.equal(packet.page.matched,1);assert.equal(row.before.embeddedPayload.state,'embedded-bytes');
            assert.equal(row.after.embeddedPayload.recordHash,row.after.rawHash);assert.ok(!JSON.stringify(packet).includes('data:application/octet-stream;base64,'));
            u.hostMessage(packet);assert.ok(u.all().some(x=>x.tagName==='p'&&/Embedded payload bytes changed/.test(x.textContent)));
            assert.equal(u.all().filter(x=>x.tagName==='video'||x.tagName==='a').length,0);f.unchanged();
        },{sources:['x','x'],companions:[html('x',body('old','AAE=')),html('x',body('new','AgM='))]});
    });
    test('actual two-way audio change cards show verified timed PCM comparison rather than payload-only changes',()=>{
        const {wav,payload}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav');
        const make=value=>{const b=wav({frames:80});b.writeInt16LE(value,44);return prepareInlineWav(payload(b,'audio'),'audio').markup;};
        return fixture(async f=>{const p=await f.open(),u=runPage(p.webview.html,{webview:true});
            assert.ok(u.all().some(x=>x.tagName==='h4'&&x.textContent==='Before / after audio evidence'));
            assert.ok(u.all().some(x=>x.tagName==='p'&&/1 of 80 time-aligned PCM samples differ/.test(x.textContent)));
            assert.ok(u.all().some(x=>x.tagName==='p'&&/maximum absolute delta 900/.test(x.textContent)));
            assert.ok(u.all().filter(x=>x.tagName==='audio').every(x=>x.preload==='none'&&!x.autoplay));f.unchanged();
        },{sources:['x','x'],companions:[html('x','x'+make(100)),html('x','x'+make(1000))]});
    });
    test('late canonical PCM change page carries only bounded validated waveform descriptors',()=>{
        const {wav,payload}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav');
        const body=side=>manySource+Array.from({length:185},(_,i)=>note('note-'+i,side+' note '+i)).join('')+
            Array.from({length:4},(_,i)=>{const b=wav({frames:80});b.writeInt16LE((side==='new'?1000:100)+i,44);
                return prepareInlineWav(payload(b,'audio-'+i),'audio-'+i).markup;}).join('');
        return fixture(async f=>{
            const p=await f.open(),d=read(p);assert.equal(d.richPaging.total,189);
            const u=runPage(p.webview.html,{webview:true}),search=u.all().find(x=>x.type==='search'&&x['aria-label']==='Search rich differences'),submit=u.find('button','Search all 189 changes');
            assert.ok(search&&submit);search.value='audio-';search.events.input();submit.click();
            await p.webview.receive(u.messages.at(-1));const packet=p.webview.sent.at(-1),page=packet.page;assert.equal(page.matched,4);u.hostMessage(packet);
            const clips=page.rows.flatMap(c=>[c.before.audioPreview,c.after.audioPreview]);
            assert.equal(clips.filter(x=>x.state==='waveform').length,4);assert.equal(clips.filter(x=>x.state==='budget').length,4);
            for(const c of page.rows)for(const x of [c.before,c.after])if(x.audioPreview.state==='waveform')assert.equal(x.audioPreview.sourceHash,x.rawHash);
            assert.ok(!JSON.stringify(page).includes('data:audio/wav;base64,'));
            assert.equal(u.all().filter(x=>x.tagName==='h4'&&x.textContent==='Before / after audio evidence').length,2);
            assert.ok(u.all().some(x=>x.tagName==='p'&&/1 of 80 time-aligned PCM samples differ/.test(x.textContent)));f.unchanged();
        },{sources:[manySource,manySource],companions:[html(manySource,body('old')),html(manySource,body('new'))]});
    });

    test('unverified large diff never exposes complete paging; busy native audit does not leave a valid page request hanging',async()=>{
        await fixture(async f=>{
            const p=await f.open(),d=read(p);
            assert.equal(d.diagnostics.classificationVerified,false);assert.equal(d.richPaging,undefined);assert.equal(d.contextPaging,undefined);
            await p.webview.receive(requestPage(d,1));await p.webview.receive({...requestPage(d,1),type:'requestDiffContextPage'});assert.equal(p.webview.sent.length,0);
            f.unchanged();
        },{sources:[manySource,'stale saved source'],companions:[manyHtml('old'),manyHtml('new')]});
        await largeFixture(async f=>{
            const p=await f.open(),d=read(p);
            const audit=p.webview.receive({type:'saveDiffAnnotationAudit',session:d.session,revision:d.revision});
            await p.webview.receive(requestPage(d,1));
            assert.ok(p.webview.sent.some(m=>m.type==='diffChangePageError'&&m.requestId===1&&/pending/.test(m.message)));
            await audit;
            await p.webview.receive(requestPage(d,2,'all','note-249'));
            assert.equal(p.webview.sent.at(-1).type,'diffChangePage');assert.equal(p.webview.sent.at(-1).page.matched,1);
            f.unchanged();
        });
    });
    test('complete context paging searches every matched annotation and isolates page navigation from rich changes',()=>largeFixture(async f=>{
        const p=await f.open(),d=read(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.rawContext.records.length,180);assert.equal(d.rawContext.omitted,71);
        assert.equal(d.contextPaging.total,251);assert.equal(d.contextPaging.pageSize,20);
        const search=u.all().find(x=>x.type==='search'&&x['aria-label']==='Search context comparisons'),filter=u.all().find(x=>x['aria-label']==='Filter context comparisons');
        const submit=u.find('button','Search all 251 context records');
        assert.ok(search&&filter&&submit);
        filter.value='all';filter.change();search.value='note-249';search.events.input();submit.click();
        const req=u.messages.at(-1);assert.equal(req.type,'requestDiffContextPage');assert.equal(req.filter,'all');
        await p.webview.receive(req);const m=p.webview.sent.at(-1);assert.equal(m.type,'diffContextPage');assert.equal(m.page.matched,1);
        const row=m.page.rows[0];assert.equal(row.rightId,'note-249');assert.equal(row.status,'source-unchanged');
        assert.ok(row.leftNavigable&&row.rightNavigable);u.hostMessage(m);
        assert.ok(u.find('p','1–1 of 1 matching context records (all 251 matched context records searched).'));
        const contextRow=u.all().find(x=>x.className==='decision'&&x.children[0].textContent.includes('note-249 → note-249'));
        const pair=contextRow.children.find(x=>x.className==='diff-pair'),nav=pair.children[1].children.find(x=>x.tagName==='button');
        nav.click();const target=u.messages.at(-1);assert.equal(target.target.kind,'paged-context');
        await p.webview.receive(target);assert.equal(f.opened.at(-1).options.selection.start.offset,manySource.length);
        // Distinct UI request sequence: abandon a query before its reply,
        // then accept only the matching complete page.
        search.value='';search.events.input();submit.click();const pendingContext=u.messages.at(-1);
        u.hostMessage(m);assert.ok(submit.disabled);
        await p.webview.receive(pendingContext);u.hostMessage(p.webview.sent.at(-1));
        const nextContext=u.find('button','Next context page');assert.ok(!nextContext.disabled);nextContext.click();
        const nextReq=u.messages.at(-1);assert.equal(nextReq.page,1);await p.webview.receive(nextReq);u.hostMessage(p.webview.sent.at(-1));
        assert.ok(u.find('p','21–40 of 251 matching context records (all 251 matched context records searched).'));
        // Both independent registries can issue request 1; a rich page
        // ordinal does not authorize a context-page navigation.
        await p.webview.receive(requestPage(d,1,'all','note-000',0));const richPage=p.webview.sent.at(-1).page;assert.equal(richPage.matched,1);
        const opened=f.opened.length;
        await p.webview.receive({type:'openDiffSource',session:d.session,revision:d.revision,side:'right',target:{kind:'paged-context',requestId:1,ordinal:richPage.rows[0].after.ordinal}});
        assert.equal(f.opened.length,opened);
        const allReq={...req,requestId:4,query:'',page:0};
        await p.webview.receive(allReq);assert.equal(p.webview.sent.at(-1).page.matched,251);
        await p.webview.receive(target);assert.equal(f.opened.length,opened); // retired old context
        await p.webview.receive({type:'openDiffSource',session:d.session,revision:d.revision,side:'right',target:{kind:'paged-annotation',requestId:1,ordinal:richPage.rows[0].after.ordinal}});
        assert.equal(f.opened.length,opened+1);
        await p.webview.receive({...allReq,requestId:5,filter:'review'});const zero=p.webview.sent.at(-1).page;
        assert.equal(zero.matched,0);assert.equal(zero.pages,0);assert.deepEqual(zero.rows,[]);
        await p.webview.receive(target);assert.equal(f.opened.length,opened+1);f.unchanged();
    }));
    test('context pages retain complete raw-change evidence and exact counts while refusing stale or invalid requests',()=>{
        const before='x=1;',after='x=2;',body=s=>s+Array.from({length:250},(_,i)=>note('context-'+i,'unchanged explanation '+i)).join('');
        return fixture(async f=>{
            const p=await f.open(),d=read(p);assert.equal(d.rawContext.summary.changedContext,250);assert.equal(d.contextPaging.total,250);
            const make=(requestId,page,query='',filter='review')=>({type:'requestDiffContextPage',session:d.session,revision:d.revision,requestId,page,query,filter});
            for(const bad of [{...make(1,0),path:f.paths[0]},make(1,0,'','media'),make(0,0),make(1,-1),make(1,0,'x'.repeat(161)),{...make(1,0),session:'bad'}])await p.webview.receive(bad);
            assert.equal(p.webview.sent.length,0);
            const ids=[],contexts=[];
            for(let page=0;page<13;page++){
                await p.webview.receive(make(page+1,page));
                const r=p.webview.sent.at(-1).page;assert.equal(r.matched,250);assert.equal(r.pages,13);
                for(const row of r.rows){ids.push(row.rightId);contexts.push([row.rightId,row.before.sha256,row.after.sha256]);assert.equal(row.status,'context-changed');assert.ok(row.flags.payloadUnchanged&&row.flags.rawChanged);}
            }
            assert.equal(new Set(ids).size,250);assert.ok(ids.includes('context-249'));
            const {buildDiffAnnotationAudit}=require('../lib/diffAnnotationReviewAudit'),{hash}=require('../lib/vscodeReviewInputs');
            const a=buildDiffAnnotationAudit({left:{source:before,sourceSha256:hash(before),html:html(before,body(before)),htmlSha256:hash(html(before,body(before)))},right:{source:after,sourceSha256:hash(after),html:html(after,body(after)),htmlSha256:hash(html(after,body(after)))}});
            const byId=new Map(a.allRecords.map(x=>[x.evidence.right.id,[x.evidence.left.context.sha256,x.evidence.right.context.sha256]]));
            assert.deepEqual(contexts.map(x=>x.slice(1)),contexts.map(x=>byId.get(x[0])));
            await p.webview.receive(make(14,0,'context-249'));const last=p.webview.sent.at(-1).page;assert.equal(last.matched,1);assert.equal(last.rows[0].rightId,'context-249');
            const n=p.webview.sent.length;fs.writeFileSync(f.paths[0],'external');await p.webview.receive(make(15,0));
            assert.equal(p.webview.sent.length,n);assert.match(p.webview.html,/Diff review is stale/);
        },{sources:[before,after],companions:[html(before,body(before)),html(after,body(after))]});
    });

};
