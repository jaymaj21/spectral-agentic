// Test actual extension provider entrypoints with disposable source/companion files.
// This is a Node host adapter, not a substitute for the real VS Code GUI suite.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

module.exports = function (test) {
    async function fixture(run) {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'spectral-stale-'));
        const uri = p => ({ scheme:'file', path: p, fsPath: p, toString: () => p, with: x => uri(x.path) });
        const source = uri(path.join(dir, 'fixture.js'));
        const companion = source.path + '.html';
        const original = 'let n = 1;';
        const newer = 'let n = 2;';
        const note = '<button class="note-button" data-message="bm90ZQ==">N</button>';
        let content = original, changeListener, saveListener, registeredProvider;
        const warnings = [], infos = [], errors = [], statuses = [], receipts = [], openedReports = [], timingOutput=[];
        let measureFlag=false,realOpeningPage=false,beforeCompanionRead=null;
        let chooseReview=false, chooseRefresh=null, adoptRich=false, version=1;
        let authorityChoice=false,authorityHook=null,reveals=0,createFromCompanion=false,createHook=null,openWithHook=null,htmlModeChoice=null,htmlModeHook=null;
        let resolveCombined=false, conflictChoice=null, quickPickHook=null, openCombinedVisual=false,saveBom=false;
        let adoptCombined=false,autoSave='off',rejectNative=false,beforeNative=null,afterNative=null,beforeProbe=null,probeResultHook=null;
        let probeBusy=false,nativeEdits=0,dropRefresh=false,afterRefresh=null,snapshotUnavailable=0;
        const openDocuments=[];
        const combinedPanels=[],quickPicks=[];
        const diffs=[],commands=new Map(),appliedEdits=[];
        let visiblePanel, visibilityListener, beforeHtmlSnapshot;
        let live=null, generation=null, beforeRefresh=null;
        let dirty = false;
        const doc = {
            uri: source, getText: () => content, positionAt: offset => offset,
            get version() { return version; },
            get eol() { return content.includes('\r\n')?2:1; },
            get isDirty() { return dirty; },
            async save() { await fs.writeFile(source.path,saveBom?Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(content)]):content); dirty = false; if (saveListener) await saveListener(doc); return true; }
        };
        const external = async text => {
            content = text; version++;
            await fs.writeFile(source.path, text);
            if (changeListener) changeListener({ document: doc });
        };
        const mock = {
            ViewColumn:{Beside:-2,One:1},EndOfLine:{LF:1,CRLF:2},
            Uri: { file:uri, joinPath: (base, ...parts) => uri(path.join(base.path, ...parts)) },
            Range: class { constructor(start,end){this.start=start;this.end=end;} },
            WorkspaceEdit: class { replace(_uri, range, text) { this.text = text;this.range=range; } },
            commands: { async executeCommand(...args){diffs.push(args);if(args[0]==='vscode.openWith')await openWithHook?.();}, registerCommand(id,fn) { commands.set(id,fn);return { dispose() {} }; } },
            workspace: {
                textDocuments:openDocuments,
                getConfiguration:()=>({get:()=>autoSave}),
                async openTextDocument(uri) { return {uri}; },
                onDidSaveTextDocument(listener) { saveListener = listener; return { dispose() {} }; },
                fs: {
                    readFile: async u => {if(u.fsPath===companion)await beforeCompanionRead?.();return fs.readFile(u.fsPath);},
                    writeFile: (u, bytes) => fs.writeFile(u.fsPath, bytes)
                },
                onDidChangeTextDocument: listener => { changeListener = listener; return { dispose() { changeListener = undefined; } }; },
                async applyEdit(edit) {
                    const span=edit.range;
                    appliedEdits.push({start:span.start,end:span.end,text:edit.text});
                    assert.ok(Number.isInteger(span.start)&&Number.isInteger(span.end)&&span.start>=0&&span.end>=span.start&&span.end<=content.length);
                    content = content.slice(0,span.start)+edit.text+content.slice(span.end); version++;
                    dirty = true;
                    if (changeListener) changeListener({ document: doc });
                    return true;
                }
            },
            window: { registerCustomEditorProvider(_type, p) { registeredProvider = p; return { dispose() {} }; },
                createOutputChannel(name){assert.equal(name,'Spectral Opening Timing');return{clear(){timingOutput.length=0;},appendLine(s){timingOutput.push(s);},show(preserveFocus){assert.equal(preserveFocus,true);},dispose(){}};},
                showWarningMessage(message,...choices) { warnings.push(message); if(choices.includes("Open as standalone Spectral HTML"))return Promise.resolve(htmlModeHook?.()).then(()=>htmlModeChoice); if(choices.includes("Create source and open rich editor"))return Promise.resolve(createHook?.()).then(()=>createFromCompanion?"Create source and open rich editor":undefined); if(choices.includes("Save rich version and preserve previous copies"))return Promise.resolve(authorityHook?.()).then(()=>authorityChoice?"Save rich version and preserve previous copies":undefined); if(chooseRefresh&&choices.includes(chooseRefresh))return Promise.resolve(chooseRefresh); if(resolveCombined&&choices.includes('Resolve source conflicts'))return Promise.resolve('Resolve source conflicts'); if(chooseReview&&choices[0])return Promise.resolve(choices[0]); },
                showInformationMessage(message,...choices) { infos.push(message); const choice=choices[0]; if(adoptRich&&choice==='Use rich version in source buffer')return Promise.resolve(choice); if(openCombinedVisual&&choices.includes('Review combined rich layer'))return Promise.resolve('Review combined rich layer'); if(adoptCombined&&choices.includes('Use combined version in unsaved editors'))return Promise.resolve('Use combined version in unsaved editors'); if(chooseReview&&choice)return Promise.resolve(choice); },
                async showQuickPick(options){quickPicks.push(options);await quickPickHook?.();return options.find(o=>o.choose===conflictChoice);},
                createWebviewPanel(type,title,column,options){const d=()=>({dispose(){}});const panel={type,title,options,active:true,visible:true,reveal(){reveals++;},webview:{onDidReceiveMessage(fn){this.receive=fn;return d();},async postMessage(m){receipts.push(m);if(type==='spectralweb.htmlFirstEditor'&&m.type==='sipSnapshot'){await beforeHtmlSnapshot?.();await this.receive({type:'sipSnapshotResult',requestId:m.requestId,ok:true,snapshot:{...live}});}return true;}},onDidDispose(fn){this.close=fn;return d();},onDidChangeViewState(){return d();},dispose(){this.close?.();}};combinedPanels.push(panel);return panel;},
                async showTextDocument(target) { openedReports.push(target.uri.fsPath); if(target===doc)return {document:doc,async edit(fn){nativeEdits++;const captured=version;let text;fn({replace(_range,value){text=value;}});if(beforeNative)await beforeNative();if(rejectNative||version!==captured)return false;content=text;version++;dirty=true;if(changeListener)changeListener({document:doc});if(afterNative)await afterNative();return true;}}; }, showErrorMessage(message) { errors.push(message); }, setStatusBarMessage(message) { statuses.push(message); } }
        };
        const entry = path.resolve(__dirname, '../extension.js');
        const load = new Function('require', 'module', await fs.readFile(entry, 'utf8')
            + '\nreturn {activate, SpectralWebEditorProvider, buildSpectralHtmlDocument, extractEditorInnerHtml};');
        const localRequire = Module.createRequire(entry);
        const api = load(name => name === 'vscode' ? mock : localRequire(name), { exports: {} });
        function provider() {
            const p = new api.SpectralWebEditorProvider({ extensionUri: uri(path.dirname(entry)) });
            // No browser: return only the HTML selected by the production loader.
            p.getWebviewHtml = (_webview, _doc, html, gen) => {generation=gen;return html;};
            return p;
        }
        function activated() {
            api.activate({ extensionUri: uri(path.dirname(entry)), subscriptions: [] });
            registeredProvider.getWebviewHtml = (_webview, _doc, html, gen, opts) => {generation=gen;measureFlag=opts?.measureOpening===true;return realOpeningPage?api.SpectralWebEditorProvider.prototype.getWebviewHtml.call(registeredProvider,{asWebviewUri:u=>u,cspSource:'vscode-webview:'},_doc,html,gen,opts):html;};
            return registeredProvider;
        }
        async function open(p) {
            const panel = {visible:true,active:true,reveal(){reveals++;this.visible=true;this.active=true;},onDidChangeViewState(fn){visibilityListener=fn;return{dispose(){}};},webview: { onDidReceiveMessage(fn) { this.receive = fn; }, async postMessage(message) {
                receipts.push(message);
                if(!live)return;
                if(message.type==='sipSnapshot'&&snapshotUnavailable>0){snapshotUnavailable--;return false;}
                if(message.type==='sipSnapshot')await this.receive({type:'sipSnapshotResult',requestId:message.requestId,ok:true,snapshot:{...live}});
                if(message.type==='richRefreshApply'||message.type==='richRefreshProbe'){
                    const probing=message.type==='richRefreshProbe';
                    if(probing&&beforeProbe)await beforeProbe(message);
                    if(!probing&&beforeRefresh)await beforeRefresh(message);
                    const {apply,probe}=require('../media/rich-refresh');
                    let result=(probing?probe:apply)(message,{generation:()=>generation,busy:()=>probeBusy,snapshot:()=>({...live}),
                        prepare:html=>({editorHtml:html,plainText:message.expectedProjection}),
                        swap:prepared=>{const old=live;live={epoch:old.epoch+1,editorHtml:prepared.editorHtml,plainText:message.expectedProjection};return{rollback:()=>{live=old;},commit(){}};},
                        accept:g=>{generation=g;}});
                    if(probing&&probeResultHook)result=probeResultHook(result);
                    if(!probing&&afterRefresh)await afterRefresh();
                    if(!probing&&dropRefresh)return false;
                    await this.receive({type:probing?'richRefreshProbeResult':'richRefreshApplyResult',requestId:message.requestId,...result});
                }
            } },
                onDidDispose(fn) { this.webview.close = fn; } };
            visiblePanel=panel;
            await p.resolveCustomTextEditor(doc, panel);
            return panel.webview;
        }
        const ordinarySave = async text => {
            if (text !== undefined && text !== content) {
                content = text; version++; dirty = true;
                if (changeListener) changeListener({document: doc});
            }
            await doc.save(); // ordinary text editor Ctrl+S, including registered event
        };
        const nativeEdit=async(changes,override)=>{
            let next=content,cursor=0,out='';
            for(const c of [...changes].sort((a,b)=>a.rangeOffset-b.rangeOffset)){
                out+=next.slice(cursor,c.rangeOffset)+c.text;cursor=c.rangeOffset+c.rangeLength;
            }
            content=override??(out+next.slice(cursor));version++;dirty=true;
            if(changeListener)changeListener({document:doc,contentChanges:changes});
        };
        const layer = (text, markup = text + note) => api.buildSpectralHtmlDocument({
            sourceFileName: 'fixture.js', sourceUri: source.toString(), plainText: text, editorHtml: markup
        });
        try {
            await fs.writeFile(source.path, original);
            await fs.writeFile(companion, layer(original));
            await run({ dir, source, companion, original, newer, note, doc, external, provider, open, layer, activated, ordinarySave, warnings, infos, errors, statuses, receipts, openedReports, chooseAnnotationReview:()=>{chooseReview=true;},
                nativeEdit,timingOutput,useRealOpeningPage:()=>{realOpeningPage=true;},beforeCompanionRead:fn=>{beforeCompanionRead=fn;},measureFlag:()=>measureFlag,renderNativePage:(p,opts)=>api.SpectralWebEditorProvider.prototype.getWebviewHtml.call(p,{asWebviewUri:u=>u,cspSource:'vscode-webview:'},doc,original,'g',opts),
                async ready(p,view,markup,plain){generation=p.stateByDocument.get(source.toString()).refreshGeneration;live={epoch:0,editorHtml:markup,plainText:plain};await view.receive({type:'richViewReady',generation,snapshot:{...live}});},
                command:(id,...args)=>commands.get(id)(...args),uri,onOpenWith:fn=>{openWithHook=fn;},chooseStandalone:()=>{createFromCompanion=true;},beforeStandalone:fn=>{createHook=fn;},chooseHtmlMode:choice=>{htmlModeChoice=choice;},beforeHtmlMode:fn=>{htmlModeHook=fn;},chooseAuthority:()=>{authorityChoice=true;},beforeAuthority:fn=>{authorityHook=fn;},plainActive:()=>{mock.window.activeTextEditor={document:doc};if(visiblePanel){visiblePanel.active=false;visiblePanel.visible=false;}},reveals:()=>reveals,setSnapshotUnavailable:n=>{snapshotUnavailable=n;},markDirty:()=>{dirty=true;},
                panelTitle:()=>visiblePanel?.title, getLive:()=>({...live}), getGeneration:()=>generation, changeLive:(html,plain=live.plainText)=>{live={epoch:(live?.epoch??-1)+1,editorHtml:html,plainText:plain};},
                beforeRefresh:fn=>{beforeRefresh=fn;},chooseRefresh:choice=>{chooseRefresh=choice;},adoptRich:()=>{adoptRich=true;},resolveCombined:choice=>{resolveCombined=true;conflictChoice=choice;},beforeQuickPick:fn=>{quickPickHook=fn;},openCombinedVisual:()=>{openCombinedVisual=true;},adoptCombined:()=>{adoptCombined=true;},setAutoSave:value=>{autoSave=value;},setProbeBusy:value=>{probeBusy=value;},beforeProbe:fn=>{beforeProbe=fn;},probeResultHook:fn=>{probeResultHook=fn;},dropRefresh:()=>{dropRefresh=true;},afterRefresh:fn=>{afterRefresh=fn;},rejectNative:()=>{rejectNative=true;},beforeNative:fn=>{beforeNative=fn;},afterNative:fn=>{afterNative=fn;},nativeEdits:()=>nativeEdits,saveBom:()=>{saveBom=true;},dirtyIsolated:file=>openDocuments.push({uri:uri(file),isDirty:true}),quickPicks,combinedPanels,beforeHtmlSnapshot:fn=>{beforeHtmlSnapshot=fn;},setVisible:async visible=>{visiblePanel.visible=visible;await visibilityListener?.({webviewPanel:visiblePanel});},diffs,appliedEdits });
        } finally { await fs.rm(dir, { recursive: true, force: true }); }
    }
    test('actual measured open command routes only its selected source into a generation-bound local startup report',()=>fixture(async f=>{
        const p=f.activated(),before=await fs.readFile(f.companion),sourceBefore=await fs.readFile(f.source.path);
        f.plainActive();let view;f.onOpenWith(async()=>{view=await f.open(p);});
        await f.command('spectralweb.measureRichOpening');
        assert.equal(f.diffs.at(-1)[0],'vscode.openWith');assert.equal(f.diffs.at(-1)[1].fsPath,f.source.path);assert.equal(f.measureFlag(),true);
        await f.command('spectralweb.showOpeningPerformance');let report=JSON.parse(f.timingOutput[0]);
        assert.equal(report.status,'opening');assert.equal(report.companion,'present');assert.equal(report.sourceCodeUnits,f.original.length);assert.equal(report.rendererOffsetsMs,null);
        const stages={stateParsed:1,markupAssigned:3,projectionChecked:5,snapshotPrepared:7,mainHandlersReady:11};
        await view.receive({type:'openingPerformanceResult',generation:'wrong',stages});
        await view.receive({type:'openingPerformanceResult',generation:f.getGeneration(),stages,extra:'secret'});
        assert.equal(p.openingPerformance.report().rendererOffsetsMs,null);
        await view.receive({type:'openingPerformanceResult',generation:f.getGeneration(),stages});
        assert.equal(p.openingPerformance.report().status,'opening');
        await f.ready(p,view,f.original+f.note,f.original);
        await f.command('spectralweb.showOpeningPerformance');report=JSON.parse(f.timingOutput[0]);assert.equal(report.status,'complete');assert.deepEqual(report.rendererOffsetsMs,stages);
        for(const phase of ['targetResolved','providerEntered','sourceRead','companionChecked','statePrepared','panelSetup','htmlBuilt','htmlHandedOff','snapshotAccepted','rendererReportReceived'])assert.ok(Number.isSafeInteger(report.hostOffsetsMs[phase]));
        assert.doesNotMatch(JSON.stringify(report),/fixture\.js|let n|bm90ZQ|secret/);
        assert.deepEqual(await fs.readFile(f.companion),before);assert.deepEqual(await fs.readFile(f.source.path),sourceBefore);
    }));
    test('ordinary source opening never requests timing or accepts a renderer timing message; measuring an already open panel does not force reopen',()=>fixture(async f=>{
        const p=f.activated(),view=await f.open(p),before=await fs.readFile(f.companion);
        assert.equal(f.measureFlag(),false);
        // The real host template includes no timing loader or opt-in marker on a normal open.
        const normal=f.renderNativePage(p,{}),measured=f.renderNativePage(p,{measureOpening:true});
        assert.doesNotMatch(normal,/data-measure-opening|opening-performance\.js/);
        assert.match(measured,/data-measure-opening="true"/);assert.match(measured,/opening-performance\.js/);
        await view.receive({type:'openingPerformanceResult',generation:f.getGeneration(),stages:{stateParsed:1,markupAssigned:2,projectionChecked:3,snapshotPrepared:4,mainHandlersReady:5}});
        assert.equal(p.openingPerformance.report().status,'not-measured');f.plainActive();await f.command('spectralweb.measureRichOpening');
        assert.equal(p.openingPerformance.report().status,'unavailable');assert.match(f.infos.at(-1),/Close the existing Spectral rich view/);assert.equal(f.diffs.length,0);assert.deepEqual(await fs.readFile(f.companion),before);
    }));
    test('measured new source reports absent companion and rejected readiness never becomes a successful startup',()=>fixture(async f=>{
        const p=f.activated(),before=await fs.readFile(f.source.path);await fs.unlink(f.companion);
        f.plainActive();let view;f.onOpenWith(async()=>{view=await f.open(p);});
        await f.command('spectralweb.measureRichOpening');assert.equal(p.openingPerformance.report().companion,'absent');
        const generation=f.getGeneration(),stages={stateParsed:0,markupAssigned:1,projectionChecked:3,snapshotPrepared:5,mainHandlersReady:7};
        await view.receive({type:'openingPerformanceResult',generation,stages});
        await view.receive({type:'richViewReady',generation,snapshot:{epoch:0,plainText:'wrong',editorHtml:'wrong'}});
        const waiting=p.openingPerformance.report();assert.equal(waiting.status,'opening');assert.equal(waiting.hostOffsetsMs.snapshotAccepted,null);
        await f.ready(p,view,f.original,f.original);assert.equal(p.openingPerformance.report().status,'complete');
        assert.deepEqual(await fs.readFile(f.source.path),before);await assert.rejects(fs.stat(f.companion),{code:'ENOENT'});
    }));
    const readOpeningState=page=>JSON.parse(/<script id="spectralweb-state"[^>]*>([\s\S]*?)<\/script>/.exec(page)[1]);
    test('actual host large clean missing-companion opening sends exact source once and preserves full host markup and verified ready source',()=>fixture(async f=>{
        const {textToSpectralHtml}=require('../lib/spectralwebCore'),{projectSource}=require('../lib/sourceProjection');
        const raw=('  literal <&> \u{1F989}\t\r\n').repeat(23000)+'last',markup=textToSpectralHtml(raw);
        await f.external(raw);await fs.unlink(f.companion);const bytes=await fs.readFile(f.source.path);
        f.useRealOpeningPage();const p=f.activated(),view=await f.open(p),state=readOpeningState(view.html);
        assert.equal(state.plainOpeningTransport,'source-v1');assert.ok(!Object.hasOwn(state,'initialEditorHtml'));assert.equal(state.sourceText,raw);
        const host=p.stateByDocument.get(f.source.toString());assert.equal(host.editorHtml,markup);assert.equal(host.lastSavedEditorHtml,markup);assert.equal(host.plainText,raw);
        await f.ready(p,view,markup.replace(/<br\/>/g,'<br>'),projectSource(raw));assert.equal(host.refreshReady,true);
        assert.deepEqual(await fs.readFile(f.source.path),bytes);await assert.rejects(fs.stat(f.companion),{code:'ENOENT'});
    }));
    test('actual host refuses source-only transport for an existing rich companion, dirty source, or version drift during companion check',async()=>{
        const {textToSpectralHtml}=require('../lib/spectralwebCore'),raw=('literal text \r\n').repeat(23000)+'last',markup=textToSpectralHtml(raw);
        for(const mode of ['existing','dirty','version','changed'])await fixture(async f=>{
            await f.external(raw);
            if(mode==='existing')await fs.writeFile(f.companion,f.layer(raw,markup+f.note));
            else await fs.unlink(f.companion);
            if(mode==='dirty')f.markDirty();
            if(mode==='version')f.beforeCompanionRead(()=>f.external(raw));
            if(mode==='changed')f.beforeCompanionRead(()=>f.external(raw+' changed'));
            f.useRealOpeningPage();const p=f.activated(),view=await f.open(p),state=readOpeningState(view.html);
            assert.ok(!Object.hasOwn(state,'plainOpeningTransport'));assert.ok(Object.hasOwn(state,'initialEditorHtml'));
            assert.equal(state.initialEditorHtml,mode==='existing'?markup+f.note:mode==='changed'?textToSpectralHtml(raw+' changed'):markup);
            if(mode==='changed')assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,true);
        });
    });
    const refreshSetup=async f=>{
        const old='first();\nlet n = 1;\nlast();',current=old.replace('1','2'),markup='first();'+f.note+'<br/>let n = 1;<br/>last();';
        await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));
        const p=f.activated(),view=await f.open(p);await f.ready(p,view,markup,old);
        return {p,view,old,current,markup,bytes:await fs.readFile(f.companion)};
    };
    const waitFor=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('Expected queued result not observed');};
    const explicitRichSave=async(f,view,requestId)=>{const live=f.getLive();await view.receive({type:'saveAll',intent:'rich-commit',...(requestId?{requestId}:{}),generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});};
    test('rich code edit updates only the exact changed native range and leaves hidden bytes intact',async()=>{
        await fixture(async f=>{
            const {view,old,markup,bytes}=await refreshSetup(f),rich=old.replace('1','9'),at=old.indexOf('1');
            f.changeLive(markup.replace('1','9'),rich);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:rich,editorHtml:f.getLive().editorHtml});
            assert.deepEqual(f.appliedEdits,[{start:at,end:at+1,text:'9'}]);
            assert.equal(f.doc.getText(),rich);assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.equal(await fs.readFile(f.source.path,'utf8'),old);
            const inserted=rich.slice(0,at)+'🦉'+rich.slice(at);
            f.changeLive(f.getLive().editorHtml.replace('9','🦉9'),inserted);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:inserted,editorHtml:f.getLive().editorHtml});
            assert.deepEqual(f.appliedEdits.at(-1),{start:at,end:at,text:'🦉'});
            assert.equal(f.doc.getText(),inserted);
        });
    });
    test('actual rich-only draft title marks modified without native source writes, clears on confirmed rich save and leaves Git state alone',async()=>{
        await fixture(async f=>{
            const {p,view,old,markup,bytes}=await refreshSetup(f);
            assert.doesNotMatch(f.panelTitle(),/●/);
            f.changeLive(markup+'<b>annotation</b>',old);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:old,editorHtml:f.getLive().editorHtml});
            assert.equal(f.doc.isDirty,false);assert.match(f.panelTitle(),/^● /);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),old);
            await explicitRichSave(f,view);
            assert.doesNotMatch(f.panelTitle(),/●/);assert.equal(f.doc.isDirty,false);
            const ack=f.receipts.filter(x=>x.type==='richPersistenceResult').at(-1);
            assert.equal(ack.status,'saved');assert.equal(ack.generation,f.getGeneration());assert.equal(ack.sipEpoch,f.getLive().epoch);
            assert.ok((await fs.readFile(f.companion,'utf8')).includes('<b>annotation</b>'));
            f.changeLive(f.getLive().editorHtml+'<i>new draft</i>',old);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:old,editorHtml:f.getLive().editorHtml});
            await f.ordinarySave();assert.match(f.panelTitle(),/^● /);assert.ok(!((await fs.readFile(f.companion,'utf8')).includes('new draft')));
        });
    });
    test('native local passive reference persists and reopens with exact source and survives a plain edit reconciliation',async()=>{
        await fixture(async f=>{
            const {p,view,old,current,markup}=await refreshSetup(f),{canonicalLink}=require('../lib/sipLink');
            const q=canonicalLink({kind:'link',label:'Documentation <&> 🦉',target:{kind:'https',url:'https://example.org/doc?a=1&b=2'}},'reference');
            f.changeLive(markup+q.html,old);
            await explicitRichSave(f,view);
            assert.deepEqual(await fs.readFile(f.source.path),Buffer.from(old));
            const rich=await fs.readFile(f.companion,'utf8');assert.ok(rich.includes(q.html));
            view.close();const reopened=await f.open(p);assert.ok(reopened.html.includes(q.html));
            reopened.close();const saved=await fs.readFile(f.companion);
            await f.ordinarySave(current);assert.deepEqual(await fs.readFile(f.companion),saved);
            const reconciled=await f.open(p);assert.ok(reconciled.html.includes(q.html));assert.ok(reconciled.html.includes('let n = 2;'));
            assert.deepEqual(await fs.readFile(f.source.path),Buffer.from(current));
        });
    });
    test('explicit human rich commit overrides competing source after native consent and preserves exact disk/buffer/companion copies',async()=>{
        await fixture(async f=>{
            const {p,view,old,current,markup,bytes}=await refreshSetup(f);
            const rich=old.replace('1','9'),richHtml=markup.replace('1','9');
            await f.external(current);
            await f.nativeEdit([{rangeOffset:current.length,rangeLength:0,text:'\nunsaved plain'}]);
            const unsaved=f.doc.getText();
            f.changeLive(richHtml,rich);f.chooseAuthority();
            await explicitRichSave(f,view);
            assert.equal(f.doc.getText(),rich);assert.equal(f.doc.isDirty,false);
            assert.equal(await fs.readFile(f.source.path,'utf8'),rich);
            const html=await fs.readFile(f.companion,'utf8');assert.ok(html.includes('let n = 9;')&&html.includes('bm90ZQ=='));
            const names=await fs.readdir(f.dir);
            const recovery=async suffix=>fs.readFile(path.join(f.dir,names.find(n=>n.includes('.spectral-recovery-')&&n.endsWith(suffix))));
            assert.equal((await recovery('.source.txt')).toString(),current);
            assert.equal((await recovery('.unsaved-source.txt')).toString(),unsaved);
            assert.deepEqual(await recovery('.companion.html'),bytes);
            assert.ok((await recovery('.rich-draft.html')).toString().includes(richHtml));
            assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,false);
        });
    });
    test('explicit human rich commit detects changed disk behind dirty rich source and preserves exact competing bytes',async()=>{
        await fixture(async f=>{
            const {view,old,markup}=await refreshSetup(f);
            const rich=old.replace('1','9'),richHtml=markup.replace('1','9');
            f.changeLive(richHtml,rich);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:rich,editorHtml:richHtml});
            const competing=Buffer.from('external saved source\r\n','utf8');
            await fs.writeFile(f.source.path,competing); // no VS Code change event yet
            f.chooseAuthority();await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),rich);
            const names=await fs.readdir(f.dir);
            assert.deepEqual(await fs.readFile(path.join(f.dir,names.find(n=>n.includes('.spectral-recovery-')&&n.endsWith('.source.txt')))),competing);
        });
    });
    test('rich-first commit preserves recoveries and never writes a late changed companion or cancelled native source',async()=>{
        for(const mode of ['companion-race','cancel-save'])await fixture(async f=>{
            const {view,old,current,markup,bytes}=await refreshSetup(f);
            await f.external(current);f.changeLive(markup.replace('1','9'),old.replace('1','9'));f.chooseAuthority();
            if(mode==='companion-race')f.beforeNative(()=>fs.writeFile(f.companion,'late competing companion'));
            else f.doc.save=async()=>false;
            await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            if(mode==='companion-race')assert.equal(await fs.readFile(f.companion,'utf8'),'late competing companion');
            else assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.ok((await fs.readdir(f.dir)).some(n=>n.endsWith('.rich-draft.html')));
        });
    });
    test('explicit human rich commit can create missing named source and both layers without opening plain tab',async()=>{
        await fixture(async f=>{
            const {p,view,old,markup}=await refreshSetup(f);
            await fs.unlink(f.source.path);
            await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),old);
            assert.ok((await fs.readFile(f.companion,'utf8')).includes(markup));
            assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,false);
        });
    });
    test('rich commit cancel and modal race preserve both original versions; request-reply cannot override',async()=>{
        for(const mode of ['cancel','race','remote'])await fixture(async f=>{
            const {view,old,current,markup,bytes}=await refreshSetup(f);
            await f.external(current);f.changeLive(markup.replace('1','9'),old.replace('1','9'));
            if(mode==='race'){f.chooseAuthority();f.beforeAuthority(()=>f.external(current+'\nlate')); }
            await explicitRichSave(f,view,mode==='remote'?'legacy-request':undefined);
            assert.equal(await fs.readFile(f.source.path,'utf8'),mode==='race'?current+'\nlate':current);
            assert.deepEqual(await fs.readFile(f.companion),bytes);
            if(mode==='remote')assert.equal(f.receipts.find(x=>x.type==='saveAllResult'&&x.requestId==='legacy-request').ok,false);
        });
    });
    async function openHtmlOnly(f,markup,plain,hydrated=markup){
        const p=f.activated();await fs.unlink(f.source.path);
        const bytes=await fs.readFile(f.companion);
        await f.command('spectralweb.openRichEditor',f.uri(f.companion));
        await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
        assert.deepEqual(await fs.readFile(f.companion),bytes);
        assert.equal(f.combinedPanels.length,1,f.warnings.join("; "));
        const panel=f.combinedPanels[0],view=panel.webview;
        assert.equal(panel.type,'spectralweb.htmlFirstEditor');
        assert.equal(view.html,markup);
        // No fake native TextDocument, no write before explicit Ctrl+S.
        assert.equal(p.panelsByDocument.size,0);
        f.changeLive(hydrated,plain); // browser may normalize source formatting
        const live=f.getLive();
        await view.receive({type:'richViewReady',generation:f.getGeneration(),snapshot:live});
        return {p,panel,view,bytes};
    }
    test('HTML-only companion opens without writing either file; rich Ctrl+S saves edited source and both views',async()=>{
        await fixture(async f=>{
            const {view}=await openHtmlOnly(f,f.original+f.note,f.original);
            const text=f.original.replace('1','9'),html=text+f.note;
            f.changeLive(html,text);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:text,editorHtml:html});
            await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
            await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),text);
            assert.ok((await fs.readFile(f.companion,'utf8')).includes(html));
            assert.ok(f.diffs.some(a=>a[0]==='vscode.openWith'&&a[1].fsPath===f.source.fsPath&&a[2]==='spectralweb.richEditor'));
            assert.ok((await fs.readdir(f.dir)).some(n=>n.endsWith('.companion.html')));
        });
    });
    test('HTML-only title follows exact verified opening snapshot, undo, stale message and close without writing',async()=>{
        await fixture(async f=>{
            const plain=f.original+'\nsecond();',raw=f.original+'<br/>second();'+f.note,hydrated=raw.replace('<br/>','<br>');
            await fs.writeFile(f.companion,f.layer(plain,raw));
            const {view,panel,bytes}=await openHtmlOnly(f,raw,plain,hydrated);
            const closeWarnings=()=>f.warnings.filter(w=>w.includes('closed with unsaved'));
            const changed=async(html,text=plain)=>{
                f.changeLive(html,text);const live=f.getLive();
                await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            };
            assert.doesNotMatch(panel.title,/^\*/);
            await changed(hydrated);assert.doesNotMatch(panel.title,/^\*/);
            const edited=hydrated.replace('second();','third();');
            await changed(edited,plain.replace('second();','third();'));assert.match(panel.title,/^\*/);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:0,plainText:plain,editorHtml:hydrated});
            assert.match(panel.title,/^\*/);
            await changed(hydrated);assert.doesNotMatch(panel.title,/^\*/);
            await changed(edited,plain.replace('second();','third();'));panel.dispose();
            assert.equal(closeWarnings().length,1);
            assert.deepEqual(await fs.readFile(f.companion),bytes);
            await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
            assert.deepEqual(await fs.readdir(f.dir),[path.basename(f.companion)]);
        });
        await fixture(async f=>{
            const raw=f.original+f.note,{view,panel}=await openHtmlOnly(f,raw,f.original);
            f.changeLive(raw,f.original);
            await view.receive({type:'changed',generation:f.getGeneration(),sipEpoch:f.getLive().epoch,plainText:f.original,editorHtml:raw});
            panel.dispose();assert.ok(!f.warnings.some(w=>w.includes('closed with unsaved')));
        });
    });
    test('HTML-only first Save preserves verified original outer shell bytes and safely escapes updated source metadata',async()=>{
        await fixture(async f=>{
            const raw=f.original+f.note,custom='<style id="author-style">.author {color: purple}</style>';
            const original=f.layer(f.original,raw).replace('</head>',custom+'\n</head>');
            await fs.writeFile(f.companion,original);
            const {view,panel}=await openHtmlOnly(f,raw,f.original);
            assert.ok(f.infos.some(x=>x.includes('First Save preserves the original outer HTML shell')));
            assert.doesNotMatch(view.html,/author-style/);
            const plain='let x = "<>&";',html='let x = "&lt;&gt;&amp;";'+f.note;
            f.changeLive(html,plain);await explicitRichSave(f,view);
            const result=await fs.readFile(f.companion,'utf8'),{splitEnvelope}=require('../lib/semanticCompanionEnvelope');
            assert.equal(await fs.readFile(f.source.path,'utf8'),plain);
            assert.ok(result.includes(custom));
            assert.equal(splitEnvelope(original,f.original).shellHash,splitEnvelope(result,plain).shellHash);
            assert.equal(splitEnvelope(result,plain).fragment,html);
            assert.doesNotMatch(panel.title,/^\*/);
        });
    });
    test('HTML-only Save refuses source appearance, changed companion, dirty native buffer and unverified request-reply',async()=>{
        for(const mode of ['source-appeared','companion-changed','dirty','remote'])await fixture(async f=>{
            const {view,bytes}=await openHtmlOnly(f,f.original+f.note,f.original);
            if(mode==='source-appeared')await fs.writeFile(f.source.path,'competing source');
            if(mode==='companion-changed')await fs.appendFile(f.companion,'late change');
            if(mode==='dirty')f.dirtyIsolated(f.source.path);
            await explicitRichSave(f,view,mode==='remote'?'request':undefined);
            if(mode==='source-appeared')assert.equal(await fs.readFile(f.source.path,'utf8'),'competing source');
            else await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
            if(mode==='companion-changed')assert.equal(await fs.readFile(f.companion,'utf8'),bytes.toString()+'late change');
            else assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('HTML-only first Save preserves exact CRLF, leading/trailing whitespace and Unicode stored in metadata',async()=>{
        await fixture(async f=>{
            const raw='  // 🦉  \r\nlet n = 1;  \r\n',markup='  // 🦉  <br/>let n = 1;  <br/>'+f.note;
            await fs.writeFile(f.companion,f.layer(raw,markup));
            const {view}=await openHtmlOnly(f,markup,'// 🦉\nlet n = 1;');
            await f.command('spectralweb.saveRichLayer');
            assert.deepEqual(await fs.readFile(f.source.path),Buffer.from(raw));
            assert.ok((await fs.readFile(f.companion,'utf8')).includes(markup));
        });
    });
    test('HTML-only publication refuses a late source or companion change during the explicit Save handshake',async()=>{
        for(const kind of ['source','companion'])await fixture(async f=>{
            const {view,bytes}=await openHtmlOnly(f,f.original+f.note,f.original);
            let calls=0;f.beforeHtmlSnapshot(async()=>{if(++calls===4){if(kind==='source')await fs.writeFile(f.source.path,'created during Save');else await fs.appendFile(f.companion,'changed during Save');}});
            await explicitRichSave(f,view);
            if(kind==='source'){assert.equal(await fs.readFile(f.source.path,'utf8'),'created during Save');assert.deepEqual(await fs.readFile(f.companion),bytes);}
            else{await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});assert.equal(await fs.readFile(f.companion,'utf8'),bytes.toString()+'changed during Save');}
            assert.ok((await fs.readdir(f.dir)).some(n=>n.endsWith('.rich-draft.html')));
        });
    });
    test('ordinary standalone HTML export without metadata opens and creates source from its derived logical text only on explicit Save',async()=>{
        await fixture(async f=>{
            const logical='  let n = 1;  ',markup=logical+f.note;
            await fs.writeFile(f.companion,'<!doctype html><html><body><div id="editor" data-spectral-standalone="true">'+markup+'</div></body></html>');
            const {view}=await openHtmlOnly(f,markup,logical.trim());
            assert.ok(f.infos.some(x=>x.includes('original outer styles and other shell content remain in the recovery copy')));
            await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),logical);
            assert.ok((await fs.readFile(f.companion,'utf8')).includes(markup));
        });
    });
    test('legacy standalone HTML without a marker can be explicitly opened and saved; invalid metadata never falls back to markup source',async()=>{
        await fixture(async f=>{
            const markup=f.original+f.note;
            await fs.writeFile(f.companion,'<!doctype html><html><body><div id="editor" class="editor" contenteditable="true">'+markup+'</div></body></html>');
            f.chooseHtmlMode("Open as standalone Spectral HTML");
            const {view}=await openHtmlOnly(f,markup,f.original);
            assert.ok(f.infos.some(x=>x.includes('original outer styles and other shell content remain in the recovery copy')));
            await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),f.original);
            assert.ok((await fs.readFile(f.companion,'utf8')).includes(markup));
        });
        for(const content of [
            '<html><body><div id="editor">ok</div><script id="spectralweb-metadata" type="application/json">bad JSON</script></body></html>',
            '<html><body><div id="editor">ok</div><div id="editor">duplicate</div></body></html>',
            '<html><body><div id="editor">broken</body></html>',
            '<html><body><div id="editor">ok</div><script id="spectralweb-metadata" type="application/json">{"format":"spectralweb-vscode-html","version":1,"sourceFileName":"fixture.js","plainText":"ambiguous","plainText":"ok"}</script></body></html>',
            '<html><body><div id="editor">different</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:'wrong'})+'</script></body></html>'
        ])await fixture(async f=>{
            f.activated();await fs.unlink(f.source.path);await fs.writeFile(f.companion,content);
            f.chooseHtmlMode("Open as standalone Spectral HTML");
            await f.command('spectralweb.openRichEditor',f.uri(f.companion));
            assert.equal(f.combinedPanels.length,0);
            assert.ok(f.warnings.some(x=>x.includes('Could not open Spectral rich view')));
            assert.ok(!f.diffs.some(x=>x[0]==='vscode.openWith'));
            await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
            assert.equal(await fs.readFile(f.companion,'utf8'),content);
        });
    });
    test('unmarked generic HTML editor ID requires an explicit mode choice; markup and cancel never open HTML-only editor',async()=>{
        for(const mode of ['Open HTML markup as source',null]){
            await fixture(async f=>{
                f.activated();await fs.unlink(f.source.path);
                const html='<!doctype html><html><body><div id="editor">ordinary application UI</div></body></html>';
                await fs.writeFile(f.companion,html);
                f.chooseHtmlMode(mode);await f.command('spectralweb.openRichEditor',f.uri(f.companion));
                assert.equal(f.combinedPanels.length,0);
                assert.ok(f.warnings.some(x=>x.includes('no Spectral source declaration')));
                const opens=f.diffs.filter(x=>x[0]==='vscode.openWith');
                assert.equal(opens.length,mode?1:0);
                if(mode)assert.equal(opens[0][1].fsPath,f.companion);
                await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
                assert.equal(await fs.readFile(f.companion,'utf8'),html);
            });
        }
    });
    test('standalone marker mentioned in comment or script is not a verified editor attribute',async()=>{
        for(const prefix of ['<!-- data-spectral-standalone="true" -->', "<script>const example = 'data-spectral-standalone=\"true\"';</script>"]){
            await fixture(async f=>{
                f.activated();const html='<html><body>'+prefix+'<div id="editor">ordinary app</div></body></html>';
                await fs.writeFile(f.companion,html);
                f.chooseHtmlMode('Open HTML markup as source');
                await f.command('spectralweb.openRichEditor',f.uri(f.companion));
                assert.equal(f.combinedPanels.length,0);
                assert.ok(f.warnings.some(x=>x.includes('no Spectral source declaration')));
                assert.equal(f.diffs.filter(x=>x[0]==='vscode.openWith')[0][1].fsPath,f.companion);
                assert.equal(await fs.readFile(f.source.path,'utf8'),f.original);
                assert.equal(await fs.readFile(f.companion,'utf8'),html);
            });
        }
    });
    test('unmarked standalone mode selection refuses a changed HTML file before creating any panel',async()=>{
        await fixture(async f=>{
            f.activated();await fs.unlink(f.source.path);
            const html='<!doctype html><html><body><div id="editor">let n = 1;</div></body></html>';
            await fs.writeFile(f.companion,html);
            f.chooseHtmlMode('Open as standalone Spectral HTML');
            f.beforeHtmlMode(()=>fs.appendFile(f.companion,'<!-- newer -->'));
            await f.command('spectralweb.openRichEditor',f.uri(f.companion));
            assert.equal(f.combinedPanels.length,0);
            assert.ok(f.warnings.some(x=>x.includes('changed during mode selection')));
            assert.equal(await fs.readFile(f.companion,'utf8'),html+'<!-- newer -->');
            await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
        });
    });
    test('invalid declared Spectral metadata does not offer ordinary markup fallback through mode selection',async()=>{
        await fixture(async f=>{
            f.activated();await fs.unlink(f.source.path);
            const html='<html><body><div id="editor">ok</div><script id="spectralweb-metadata" type="application/json">bad JSON</script></body></html>';
            await fs.writeFile(f.companion,html);f.chooseHtmlMode('Open HTML markup as source');
            await f.command('spectralweb.openRichEditor',f.uri(f.companion));
            assert.equal(f.combinedPanels.length,0);
            assert.equal(f.diffs.filter(x=>x[0]==='vscode.openWith').length,0);
            assert.ok(!f.warnings.some(x=>x.includes('no Spectral source declaration')));
            assert.ok(f.warnings.some(x=>x.includes('Could not open Spectral rich view')));
            await assert.rejects(fs.stat(f.source.path),{code:'ENOENT'});
        });
    });
    test('explicitly selected saved companion retains rich-first original against different plain source until local save',async()=>{
        await fixture(async f=>{
            const p=f.activated(),html=await fs.readFile(f.companion);
            await f.external(f.newer);
            let view;f.onOpenWith(async()=>{view=await f.open(p);});
            await f.command('spectralweb.openRichEditor',f.uri(f.companion));
            const state=p.stateByDocument.get(f.source.toString());
            assert.equal(state.plainText,f.original);
            assert.equal(state.editorHtml,f.original+f.note);
            assert.equal(state.conflicted,true);
            assert.equal(await fs.readFile(f.source.path,'utf8'),f.newer);
            assert.deepEqual(await fs.readFile(f.companion),html);
            await f.ready(p,view,state.editorHtml,f.original);
            f.chooseAuthority();await explicitRichSave(f,view);
            assert.equal(await fs.readFile(f.source.path,'utf8'),f.original);
            const names=await fs.readdir(f.dir);assert.equal((await fs.readFile(path.join(f.dir,names.find(n=>n.endsWith('.source.txt'))),'utf8')),f.newer);
        });
    });
    test('plain-tab shortcut opens exact source rich editor or reveals existing panel, never saves dirty source',async()=>{
        await fixture(async f=>{
            f.activated();f.plainActive();await f.command('spectralweb.refreshRichView');
            assert.ok(f.diffs.some(a=>a[0]==='vscode.openWith'&&a[1]===f.source&&a[2]==='spectralweb.richEditor'));
            f.diffs.length=0;f.markDirty();await f.command('spectralweb.refreshRichView');
            assert.ok(!f.diffs.some(a=>a[0]==='vscode.openWith')&&f.infos.some(x=>x.includes('Save the plain source first')));
        });
        await fixture(async f=>{
            const {old,current}=await refreshSetup(f);f.plainActive();
            await f.ordinarySave(current);await f.command('spectralweb.refreshRichView');
            assert.equal(f.reveals(),1);assert.equal(f.getLive().plainText,current);
        });
        assert.match(require('../package.json').contributes.keybindings.find(x=>x.command==='spectralweb.refreshRichView').when,/editorTextFocus/);
    });
    test('ordinary save automatically refreshes clean rich preview without writing either version',async()=>{
        await fixture(async f=>{
            const {p,view,old,current,markup,bytes}=await refreshSetup(f);
            const initial=f.getGeneration();
            await f.ordinarySave(current);
            assert.equal(f.getLive().plainText,current);assert.match(f.getLive().editorHtml,/bm90ZQ==/);
            assert.notEqual(f.getGeneration(),initial);assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,false);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            await f.ordinarySave(current);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);
            await view.receive({type:'saveAll',generation:initial,sipEpoch:0,plainText:old,editorHtml:markup});
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            const live=f.getLive();await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            assert.match(await fs.readFile(f.companion,'utf8'),/let n = 2;/);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('second ordinary save reconciles from latest verified preview, not stale canonical metadata',async()=>{
        await fixture(async f=>{
            const {current,bytes}=await refreshSetup(f);await f.ordinarySave(current);
            const next=current.replace('2','3');await f.ordinarySave(next);
            assert.equal(f.getLive().plainText,next);assert.match(f.getLive().editorHtml,/bm90ZQ==/);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,2);
        });
    });
    test('hidden rich tab defers reconciliation until it becomes visible, without reopening',async()=>{
        await fixture(async f=>{
            const {current,old,bytes}=await refreshSetup(f);await f.setVisible(false);await f.ordinarySave(current);
            assert.equal(f.getLive().plainText,old);assert.equal(f.receipts.filter(r=>r.type==='sipSnapshot').length,0);
            await f.setVisible(true);assert.equal(f.getLive().plainText,current);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('late opening acknowledgement after hidden plain save reconciles on reveal',async()=>{
        await fixture(async f=>{
            const old='first();\nlet n=1;\nlast();',current=old.replace('1','2'),markup='first();'+f.note+'<br/>let n=1;<br/>last();';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));
            const bytes=await fs.readFile(f.companion),p=f.activated(),view=await f.open(p);
            await f.setVisible(false);await f.ordinarySave(current);await f.setVisible(true);
            assert.equal(f.receipts.filter(r=>r.type==='sipSnapshot').length,0);
            await f.ready(p,view,markup,old);
            assert.equal(f.getLive().plainText,current);assert.match(f.getLive().editorHtml,/bm90ZQ==/);
            assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('late opening acknowledgement after visible save refreshes rather than requiring reopen',async()=>{
        await fixture(async f=>{
            const old='first();\nlet n=1;\nlast();',current=old.replace('1','2'),markup='first();'+f.note+'<br/>let n=1;<br/>last();';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));
            const bytes=await fs.readFile(f.companion),p=f.activated(),view=await f.open(p);
            await f.ordinarySave(current);await f.ready(p,view,markup,old);
            assert.equal(f.getLive().plainText,current);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('clean reopened reconciliation baseline refreshes again before explicit companion save',async()=>{
        await fixture(async f=>{
            const old='first();\nlet n=1;\nlast();',intermediate=old.replace('1','2'),current=old.replace('1','3'),markup='first();'+f.note+'<br/>let n=1;<br/>last();';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));const bytes=await fs.readFile(f.companion);
            await f.external(intermediate);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,intermediate);
            const state=p.stateByDocument.get(f.source.toString());assert.equal(state.sipSaveRequiresReview,true);assert.equal(state.initialRefreshBlocked,false);
            await f.ordinarySave(current);assert.equal(f.getLive().plainText,current);assert.match(f.getLive().editorHtml,/bm90ZQ==/);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(state.sipSaveRequiresReview,true);
        });
    });
    test('unresolved reopened reconciliation remains blocked on automatic and manual refresh',async()=>{
        await fixture(async f=>{
            const old='first();\nlet n=1;\nlast();',intermediate=old.replace('1','2'),current=old.replace('1','3'),markup='first();<br/>let n=1;'+f.note+'<br/>last();';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));const bytes=await fs.readFile(f.companion);
            await f.external(intermediate);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,intermediate);
            assert.equal(p.stateByDocument.get(f.source.toString()).initialRefreshBlocked,true);
            await f.ordinarySave(current);await f.command('spectralweb.refreshRichView');
            assert.equal(f.getLive().plainText,intermediate);assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.ok(f.infos.some(m=>m.includes('opening preview requires annotation review')));
        });
    });
    test('registered refresh command retries after busy webview and does not reload current rich edit',async()=>{
        await fixture(async f=>{
            const {old,current,bytes}=await refreshSetup(f);
            f.setProbeBusy(true);await f.ordinarySave(current);assert.equal(f.getLive().plainText,old);
            f.setProbeBusy(false);await f.command('spectralweb.refreshRichView');
            assert.equal(f.getLive().plainText,current);assert.match(f.getLive().editorHtml,/bm90ZQ==/);
            const edited=f.getLive().editorHtml.replace('bm90ZQ==','bmV3');f.changeLive(edited);
            await f.command('spectralweb.refreshRichView');assert.equal(f.getLive().editorHtml,edited);
            assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('webview shortcut message invokes local refresh and ignores stale generation',async()=>{
        await fixture(async f=>{
            const {view,old,current,bytes}=await refreshSetup(f);
            f.setProbeBusy(true);await f.ordinarySave(current);f.setProbeBusy(false);
            await view.receive({type:'refreshRichView',generation:'stale'});
            assert.equal(f.getLive().plainText,old);
            await view.receive({type:'refreshRichView',generation:f.getGeneration()});
            assert.equal(f.getLive().plainText,current);assert.deepEqual(await fs.readFile(f.companion),bytes);
            f.markDirty();await f.command('spectralweb.refreshRichView');assert.ok(f.infos.some(m=>m.includes('Save the plain source first')));
        });
    });
    test('transient snapshot delivery failure is retried once without repeating a rich swap',async()=>{
        await fixture(async f=>{
            const {current,bytes}=await refreshSetup(f);f.setSnapshotUnavailable(1);
            await f.ordinarySave(current);assert.equal(f.getLive().plainText,current);
            assert.equal(f.receipts.filter(r=>r.type==='sipSnapshot').length,2);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('normalized live HTML preview safely preserves raw CRLF and hidden formatting on refresh',async()=>{
        await fixture(async f=>{
            const old='first();  \r\nlet n=1;\r\nlast();\r\n',current=old.replace('1','2'),markup='first();'+f.note+'<br>let n=1;<br>last();';
            const project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));const bytes=await fs.readFile(f.companion);
            const p=f.activated(),view=await f.open(p);await f.ready(p,view,markup,project(old));
            await f.ordinarySave(current);assert.equal(f.getLive().plainText,project(current));assert.match(f.getLive().editorHtml,/bm90ZQ==/);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('actual kdtree walkthrough open-view auto refresh preserves all 24 notes and 21 SVGs',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const current='// added in plain editor\r\n'+old,project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            // kdtree companion originally uses its own metadata source URI;
            // the live projection and stored companion fingerprint still bind it.
            await f.ready(p,view,view.html,project(old));await f.ordinarySave(current);
            const markup=f.getLive().editorHtml;
            assert.equal(f.getLive().plainText,project(current));assert.equal((markup.match(/<svg\b/g)||[]).length,21);
            assert.equal((markup.match(/class="note-button"/g)||[]).length,24);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('actual kdtree native append preserves all notes, SVGs and structural trailing IDs without reopening',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const added='\r\n// native plain-editor append',current=old+added,project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,project(old));
            // Two actual native events: Enter, then typing at the new suffix.
            await f.nativeEdit([{rangeOffset:old.length,rangeLength:0,text:'\r\n'}]);
            await f.nativeEdit([{rangeOffset:old.length+2,rangeLength:0,text:added.slice(2)}]);
            await f.ordinarySave();
            const live=f.getLive();
            assert.equal(live.plainText,project(current));assert.equal((live.editorHtml.match(/<svg\b/g)||[]).length,21);
            assert.equal((live.editorHtml.match(/class="note-button"/g)||[]).length,24);
            for(const id of ['L150','L151','L152'])assert.ok(live.editorHtml.includes('id="'+id+'"'));
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);
            assert.ok(require('../lib/liveRichThreeWay').verifyLiveAppendMarkup(old,view.html,current,live.editorHtml)>450);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            // The accepted preview is the next exact witness baseline.
            const extra='\r\n// second appended line';await f.nativeEdit([{rangeOffset:current.length,rangeLength:0,text:extra}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,project(current+extra));assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('kdtree append without exact native edit evidence remains review-only, including forged replay',async()=>{
        for(const forged of [false,true])await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const current=old+'\r\n// actual append',project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,project(old));
            if(forged){await f.nativeEdit([{rangeOffset:old.length,rangeLength:0,text:'\r\n// different claimed append'}],current);await f.ordinarySave();}
            else await f.ordinarySave(current);
            assert.equal(f.getLive().plainText,project(old));assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
            assert.ok(f.warnings.some(w=>w.includes('requires review')));assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('native append detached probe refuses changed structural identity and preserves both rich and source versions',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const added='\r\n// native append',current=old+added,project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,project(old));
            f.probeResultHook(reply=>({...reply,preparedHtml:reply.preparedHtml.replace('id="L150"','id="WRONG"')}));
            await f.nativeEdit([{rangeOffset:old.length,rangeLength:0,text:added}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,project(old));assert.ok(f.getLive().editorHtml.includes('id="L150"'));
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
            assert.ok(f.warnings.some(w=>w.includes('line identity')));assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            // A safe manual retry can use the same still-valid native evidence.
            f.probeResultHook(r=>r);await f.command('spectralweb.refreshRichView');
            assert.equal(f.getLive().plainText,project(current));assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('native interior insertion of duplicate code preserves exact rich line placement with detached CAS',async()=>{
        await fixture(async f=>{
            const old='head\r\nrepeat\r\nrepeat\r\nend',offset=old.indexOf('repeat'),added='repeat\r\n',current=old.slice(0,offset)+added+old.slice(offset);
            const markup='head<br><span class="spectral-line" id="L2">repeat'+f.note+'</span><br><span class="spectral-line" id="L3">repeat</span><br>end';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));
            const bytes=await fs.readFile(f.companion),p=f.activated(),view=await f.open(p),project=require('../lib/sourceProjection').projectSource;
            await f.ready(p,view,markup,project(old));await f.nativeEdit([{rangeOffset:offset,rangeLength:0,text:added}]);await f.ordinarySave();
            const live=f.getLive();
            assert.equal(live.plainText,project(current));assert.ok(live.editorHtml.includes('head<br/>repeat<br/><span class="spectral-line" id="L2"'));
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            // Explicit native deletion of the added duplicate: evidence reset
            // on the confirmed preview can prove the original line survived.
            await f.nativeEdit([{rangeOffset:offset,rangeLength:added.length,text:''}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,project(old));assert.ok(f.getLive().editorHtml.startsWith('head<br/><span'));
            assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('native deletion preserves duplicate occurrence identity, and rejects deleting the annotated twin',async()=>{
        for(const deleteAnnotated of [false,true])await fixture(async f=>{
            const old='head\nrepeat\nrepeat\nend',start=old.indexOf('repeat'),offset=start+(deleteAnnotated?7:0),current=old.slice(0,offset)+old.slice(offset+7);
            const markup='head<br>repeat<br><span class="spectral-line" id="annotated">repeat'+f.note+'</span><br>end';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));
            const bytes=await fs.readFile(f.companion),p=f.activated(),view=await f.open(p);
            await f.ready(p,view,markup,old);await f.nativeEdit([{rangeOffset:offset,rangeLength:7,text:''}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,deleteAnnotated?old:current);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,deleteAnnotated?0:1);
            if(deleteAnnotated)assert.ok(f.warnings.some(w=>w.includes('requires review')));
            else assert.ok(f.getLive().editorHtml.includes('id="annotated"'));
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('native interior detached probe cannot move identical rich note to another duplicate',async()=>{
        await fixture(async f=>{
            const old='head\nrepeat\nrepeat\nend',offset=old.indexOf('repeat'),current=old.slice(0,offset)+'repeat\n'+old.slice(offset);
            const markup='head<br><span id="A" class="spectral-line">repeat'+f.note+'</span><br><span id="B" class="spectral-line">repeat</span><br>end';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));
            const bytes=await fs.readFile(f.companion),p=f.activated(),view=await f.open(p);
            await f.ready(p,view,markup,old);
            f.probeResultHook(reply=>({...reply,preparedHtml:reply.preparedHtml.replace(f.note,'').replace('id="B" class="spectral-line">repeat','id="B" class="spectral-line">repeat'+f.note)}));
            await f.nativeEdit([{rangeOffset:offset,rangeLength:0,text:'repeat\n'}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,old);assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);assert.ok(f.warnings.some(w=>w.includes('identity')));
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('native actual kdtree interior duplicate insertion preserves all original anchored structures through detached preflight',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const offset=old.indexOf('            return;'),added='            return;\r\n',current=old.slice(0,offset)+added+old.slice(offset);
            const project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,project(old));
            await f.nativeEdit([{rangeOffset:offset,rangeLength:0,text:added}]);await f.ordinarySave();
            const live=f.getLive();
            assert.equal(live.plainText,project(current));assert.equal((live.editorHtml.match(/class="note-button"/g)||[]).length,24);
            assert.equal((live.editorHtml.match(/<svg\b/g)||[]).length,21);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('native kdtree interior splice missing event identity or altered detached receipt remains review-only',async()=>{
        for(const tamper of [false,true])await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const offset=old.indexOf('            return;'),added='            return;\r\n',current=old.slice(0,offset)+added+old.slice(offset);
            const project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,project(old));
            if(tamper){
                f.probeResultHook(reply=>({...reply,preparedHtml:reply.preparedHtml.replace('id="L95"','id="WRONG"')}));
                await f.nativeEdit([{rangeOffset:offset,rangeLength:0,text:added}]);await f.ordinarySave();
                assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);
                assert.ok(f.warnings.some(w=>w.includes('identity')));
            }else{await f.ordinarySave(current);assert.ok(f.warnings.some(w=>w.includes('requires review')));}
            assert.equal(f.getLive().plainText,project(old));assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('sequential native interior insertions in separate kdtree sections reconcile as one verified atomic preview',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const offsets=[...old.matchAll(/\r\n/g)].map(m=>m.index+2),first=offsets[12],second=offsets[88],one='}\r\n',two='            return;\r\n';
            const firstSource=old.slice(0,first)+one+old.slice(first),secondShift=second+one.length,current=firstSource.slice(0,secondShift)+two+firstSource.slice(secondShift);
            const project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);await f.ready(p,view,view.html,project(old));
            await f.nativeEdit([{rangeOffset:first,rangeLength:0,text:one}]);await f.nativeEdit([{rangeOffset:secondShift,rangeLength:0,text:two}]);await f.ordinarySave();
            const live=f.getLive();assert.equal(live.plainText,project(current));
            assert.equal((live.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((live.editorHtml.match(/<svg\b/g)||[]).length,21);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,1);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('multiple kdtree native cuts with one ambiguous blank row preserve all original rich bytes instead of partial refresh',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const offsets=[...old.matchAll(/\r\n/g)].map(m=>m.index+2),first=offsets[15],second=offsets[88],one='// blank boundary\r\n',two='            return;\r\n';
            const current=old.slice(0,first)+one+old.slice(first,second)+two+old.slice(second),project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);await f.ready(p,view,view.html,project(old));
            await f.nativeEdit([{rangeOffset:second,rangeLength:0,text:two},{rangeOffset:first,rangeLength:0,text:one}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,project(old));assert.equal(f.getLive().editorHtml,view.html);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);assert.ok(f.warnings.some(w=>w.includes('requires review')));
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('native multisection atomic splice rejects a tampered second cut preparation without applying any first cut',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const offsets=[...old.matchAll(/\r\n/g)].map(m=>m.index+2),first=offsets[12],second=offsets[88],one='}\r\n',two='            return;\r\n';
            const current=old.slice(0,first)+one+old.slice(first,second)+two+old.slice(second),project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);await f.ready(p,view,view.html,project(old));
            f.probeResultHook(reply=>({...reply,preparedHtml:reply.preparedHtml.replace('id="L95"','id="WRONG"')}));
            await f.nativeEdit([{rangeOffset:second,rangeLength:0,text:two},{rangeOffset:first,rangeLength:0,text:one}]);await f.ordinarySave();
            assert.equal(f.getLive().plainText,project(old));assert.equal(f.getLive().editorHtml,view.html);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,1);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
            assert.ok(f.warnings.some(w=>w.includes('identity')));assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            f.probeResultHook(r=>r);await f.command('spectralweb.refreshRichView');
            assert.equal(f.getLive().plainText,project(current));assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('unacknowledged rich draft can be kept without replacing either version',async()=>{
        await fixture(async f=>{
            const {current,markup,bytes}=await refreshSetup(f);const edited=markup.replace('bm90ZQ==','bmV3');
            f.changeLive(edited);f.chooseRefresh('Keep rich draft');await f.ordinarySave(current);
            assert.equal(f.getLive().editorHtml,edited);assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
            const files=(await fs.readdir(f.dir)).filter(n=>n.includes('.recovery-'));assert.ok(files.length);
            assert.ok((await Promise.all(files.map(n=>fs.readFile(path.join(f.dir,n),'utf8')))).some(s=>s.includes('bmV3')));
        });
    });
    test('explicit dirty-rich merge retains independent note edits and does not commit companion',async()=>{
        await fixture(async f=>{
            const {p,current,markup,bytes}=await refreshSetup(f);f.changeLive(markup.replace('bm90ZQ==','bmV3'));
            f.chooseRefresh('Merge saved source into rich draft');await f.ordinarySave(current);
            await waitFor(()=>f.getLive().plainText===current);
            await waitFor(()=>!p.stateByDocument.get(f.source.toString()).conflicted);
            assert.match(f.getLive().editorHtml,/bmV3/);assert.deepEqual(await fs.readFile(f.companion),bytes);
            const state=p.stateByDocument.get(f.source.toString());assert.notEqual(state.lastSavedEditorHtml,state.editorHtml);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('rich version review opens verified isolated copies and leaves newer source unchanged',async()=>{
        await fixture(async f=>{
            const {old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('1','9');
            f.changeLive(markup.replace('1','9'),own);f.chooseRefresh('Review rich version');await f.ordinarySave(current);
            await waitFor(()=>f.diffs.length===1);const [cmd,saved,candidate]=f.diffs[0];
            assert.equal(cmd,'vscode.diff');assert.equal(await fs.readFile(saved.path,'utf8'),current);assert.equal(await fs.readFile(candidate.path,'utf8'),own);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('explicit rich-version adoption updates only native unsaved source buffer until rich Ctrl+S',async()=>{
        await fixture(async f=>{
            const {p,view,old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('1','9');
            f.changeLive(markup.replace('1','9'),own);f.chooseRefresh('Review rich version');f.adoptRich();await f.ordinarySave(current);
            await waitFor(()=>!p.stateByDocument.get(f.source.toString()).conflicted);
            assert.equal(f.doc.getText(),own);assert.equal(f.doc.isDirty,true);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            assert.deepEqual(await fs.readFile(f.companion),bytes);
            const live=f.getLive();await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            assert.equal(await fs.readFile(f.source.path,'utf8'),own);assert.match(await fs.readFile(f.companion,'utf8'),/let n = 9;/);
        });
    });
    const reviewDirectory=async f=>{
        const names=(await fs.readdir(f.dir)).filter(n=>n.startsWith('.spectral-live-review-'));
        assert.equal(names.length,1);return path.join(f.dir,names[0]);
    };
    test('actual plain save offers combined source review and exact isolated source/rich pairs, no live edits or saves',async()=>{
        await fixture(async f=>{
            const {p,old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('last','done'),edited=markup.replace('last','done').replace('bm90ZQ==','bmV3');
            f.changeLive(edited,own);f.chooseRefresh('Review combined version');f.openCombinedVisual();await f.ordinarySave(current);
            await waitFor(()=>f.diffs.length===1);await waitFor(()=>f.combinedPanels.length===1);
            const dir=await reviewDirectory(f),candidate=current.replace('last','done'),html=await fs.readFile(path.join(dir,'combined-source.txt.html'),'utf8');
            assert.equal(await fs.readFile(path.join(dir,'base-source.txt'),'utf8'),old);
            assert.equal(await fs.readFile(path.join(dir,'saved-plain-source.txt'),'utf8'),current);
            assert.equal(await fs.readFile(path.join(dir,'rich-draft-source.txt'),'utf8'),own);
            assert.equal(await fs.readFile(path.join(dir,'combined-source.txt'),'utf8'),candidate);
            assert.match(html,/bmV3/);
            const inv=require('../lib/semanticRichDiff').inspectEditorHtml(html,{sourceText:candidate});
            assert.ok(inv.analysisAvailable&&inv.projectionVerified);
            assert.equal(f.combinedPanels[0].type,'spectralweb.diffReview');assert.match(f.combinedPanels[0].webview.html,/Visual Diff/);
            const receipt=JSON.parse(await fs.readFile(path.join(dir,'review-result.json'),'utf8'));assert.equal(receipt.status,'verified-isolated-preview');
            assert.equal(receipt.sourceSha256,require('crypto').createHash('sha256').update(candidate).digest('hex'));
            assert.equal(f.doc.getText(),current);assert.equal(f.getLive().editorHtml,edited);
            assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,true);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
        });
    });
    test('combined source review preserves actual saved UTF-8 BOM and exact raw bytes without re-saving source',async()=>{
        await fixture(async f=>{
            const {old,current,markup,bytes}=await refreshSetup(f),own=old.replace('last','done');
            f.saveBom();f.changeLive(markup.replace('last','done'),own);f.chooseRefresh('Review combined version');f.openCombinedVisual();
            await f.ordinarySave(current);await waitFor(()=>f.combinedPanels.length===1);
            const dir=await reviewDirectory(f),bom=Buffer.from([0xef,0xbb,0xbf]),actual=Buffer.concat([bom,Buffer.from(current)]),combined=Buffer.concat([bom,Buffer.from(current.replace('last','done'))]);
            assert.deepEqual(await fs.readFile(path.join(dir,'saved-plain-source.txt')),actual);
            assert.deepEqual(await fs.readFile(path.join(dir,'combined-source.txt')),combined);
            assert.deepEqual(await fs.readFile(f.source.path),actual);assert.deepEqual(await fs.readFile(f.companion),bytes);
            const receipt=JSON.parse(await fs.readFile(path.join(dir,'review-result.json'),'utf8'));
            assert.equal(receipt.sourceSha256,require('crypto').createHash('sha256').update(combined).digest('hex'));
        });
    });
    const combinedDraft=async f=>{
        const setup=await refreshSetup(f),{old,current,markup}=setup,own=old.replace('last','done'),edited=markup.replace('last','done').replace('bm90ZQ==','bmV3');
        f.changeLive(edited,own);f.chooseRefresh('Review combined version');f.adoptCombined();
        return {...setup,own,edited,proposed:current.replace('last','done'),initialGeneration:f.getGeneration()};
    };
    test('actual combined adoption probes first, edits both unsaved views and requires separate rich save',async()=>{
        await fixture(async f=>{
            const {p,view,current,old,markup,bytes,proposed,initialGeneration}=await combinedDraft(f);
            await f.ordinarySave(current);
            await waitFor(()=>!p.stateByDocument.get(f.source.toString()).conflicted);
            const types=f.receipts.map(r=>r.type);assert.ok(types.indexOf('richRefreshProbe')<types.indexOf('richRefreshApply'));
            assert.equal(f.nativeEdits(),1);assert.equal(f.doc.getText(),proposed);assert.equal(f.doc.isDirty,true);
            assert.equal(f.getLive().plainText,proposed);assert.match(f.getLive().editorHtml,/bmV3/);
            assert.notEqual(f.getGeneration(),initialGeneration);assert.deepEqual(await fs.readFile(f.companion),bytes);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            const bundle=await reviewDirectory(f);
            await waitFor(()=>f.infos.some(m=>m.includes('Combined version adopted')));
            // Receipt publishing is asynchronous and not commit authority.
            for(let attempt=0;attempt<100;attempt++){try{await fs.access(path.join(bundle,'adoption-result.json'));break;}catch(_){await new Promise(r=>setTimeout(r,10));}}
            const evidence=JSON.parse(await fs.readFile(path.join(bundle,'adoption-result.json'),'utf8'));
            assert.equal(evidence.status,'verified-unsaved-editor-adoption');assert.equal(evidence.savedFilesVerifiedUnchangedAtConfirmation,true);
            assert.equal(evidence.logicalSourceSha256,require('crypto').createHash('sha256').update(proposed).digest('hex'));
            // A delayed old-generation rich save cannot undo the adopted source.
            await view.receive({type:'saveAll',generation:initialGeneration,sipEpoch:0,plainText:old,editorHtml:markup});
            assert.equal(f.doc.getText(),proposed);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
            assert.deepEqual(await fs.readFile(f.companion),bytes);
            const live=f.getLive();
            await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            assert.equal(await fs.readFile(f.source.path,'utf8'),proposed);assert.match(await fs.readFile(f.companion,'utf8'),/bmV3/);
        });
    });
    test('actual combined adoption respects CRLF, UTF-8 BOM, raw hidden whitespace and scalar Unicode',async()=>{
        await fixture(async f=>{
            const old='\tfirst();  \r\nlet n = 1;\r\nlast("🦉");',current=old.replace('1','2'),own=old.replace('🦉','🦋'),proposed=current.replace('🦉','🦋');
            const project=require('../lib/sourceProjection').projectSource;
            const markup='first();'+f.note+'<br/>let n = 1;<br/>last("🦉");';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));f.saveBom();
            const p=f.activated(),view=await f.open(p);await f.ready(p,view,markup,project(old));
            f.changeLive(markup.replace('🦉','🦋'),project(own));f.chooseRefresh('Review combined version');f.adoptCombined();
            const bytes=await fs.readFile(f.companion),bom=Buffer.from([0xef,0xbb,0xbf]);await f.ordinarySave(current);
            await waitFor(()=>!p.stateByDocument.get(f.source.toString()).conflicted);
            assert.equal(f.doc.getText(),proposed);assert.equal(f.getLive().plainText,project(proposed));
            assert.deepEqual(await fs.readFile(f.source.path),Buffer.concat([bom,Buffer.from(current)]));
            assert.deepEqual(await fs.readFile(f.companion),bytes);
            const live=f.getLive();await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            assert.deepEqual(await fs.readFile(f.source.path),Buffer.concat([bom,Buffer.from(proposed)]));
        });
    });
    test('actual kdtree combined adoption keeps 24 notes and 21 SVGs, then explicit Save commits both exact versions',async()=>{
        await fixture(async f=>{
            const pathTo=name=>path.resolve(__dirname,'../../../'+name),bytes=await fs.readFile(pathTo('kdtree.js.html')),old=await fs.readFile(pathTo('kdtree.js'),'utf8');
            const prefix='// saved plain source Y\r\n',current=prefix+old,own=old.replace('test1();','test2();'),proposed=prefix+own;
            const project=require('../lib/sourceProjection').projectSource;
            await f.external(old);await fs.writeFile(f.companion,bytes);const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,view.html,project(old));
            const edited=view.html.replace('class="kd-line">test1();</span>','class="kd-line">test2();</span>').replace(/data-message="([^"]+)"/,()=> 'data-message="'+Buffer.from('New note from live draft').toString('base64')+'"');
            f.changeLive(edited,project(own));f.chooseRefresh('Review combined version');f.adoptCombined();await f.ordinarySave(current);
            await waitFor(()=>!p.stateByDocument.get(f.source.toString()).conflicted);
            const live=f.getLive();assert.equal(f.doc.getText(),proposed);assert.equal(live.plainText,project(proposed));
            assert.equal((live.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((live.editorHtml.match(/<svg\b/g)||[]).length,21);
            assert.ok(live.editorHtml.includes(Buffer.from('New note from live draft').toString('base64')));
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
            await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            assert.equal(await fs.readFile(f.source.path,'utf8'),proposed);
            const committed=await fs.readFile(f.companion,'utf8');assert.equal((committed.match(/class="note-button"/g)||[]).length,24);
            assert.equal((committed.match(/<svg\b/g)||[]).length,21);
        });
    });
    test('mixed-EOL combined source remains an isolated exact preview and refuses native normalization',async()=>{
        await fixture(async f=>{
            const old='first();\r\nlet n = 1;\r\nlast();',current=old.replace('first();\r\n','first();\n').replace('1','2'),own=old.replace('last','done');
            const project=require('../lib/sourceProjection').projectSource,markup='first();'+f.note+'<br/>let n = 1;<br/>last();';
            await f.external(old);await fs.writeFile(f.companion,f.layer(old,markup));const p=f.activated(),view=await f.open(p);
            await f.ready(p,view,markup,project(old));f.changeLive(markup.replace('last','done'),project(own));f.chooseRefresh('Review combined version');f.adoptCombined();
            const bytes=await fs.readFile(f.companion);await f.ordinarySave(current);await waitFor(()=>f.warnings.some(w=>w.includes('mixed line endings')));
            const dir=await reviewDirectory(f);
            assert.equal(await fs.readFile(path.join(dir,'combined-source.txt'),'utf8'),current.replace('last','done'));
            assert.equal(f.nativeEdits(),0);assert.equal(f.receipts.filter(r=>r.type==='richRefreshProbe').length,0);assert.equal(f.doc.getText(),current);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('overlap choice adoption may keep saved source exactly and apply only rich candidate',async()=>{
        await fixture(async f=>{
            const {p,old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('1','9');
            f.changeLive(markup.replace('1','9').replace('bm90ZQ==','bmV3'),own);f.chooseRefresh('Review combined version');f.resolveCombined('left');f.adoptCombined();
            await f.ordinarySave(current);await waitFor(()=>!p.stateByDocument.get(f.source.toString()).conflicted);
            assert.equal(f.nativeEdits(),0);assert.equal(f.doc.getText(),current);assert.equal(f.doc.isDirty,false);assert.equal(f.getLive().plainText,current);
            assert.match(f.getLive().editorHtml,/bmV3/);assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('combined adoption probe refuses busy, stale, lost/inexact annotation or Auto Save on before native mutation',async()=>{
        for(const mode of ['busy','stale','annotation','moved-anchor','autosave']){
            await fixture(async f=>{
                const {p,current,edited,bytes}=await combinedDraft(f);
                if(mode==='busy')f.setProbeBusy(true);
                if(mode==='stale')f.beforeProbe(()=>f.changeLive(edited.replace('bmV3','bm90ZQ==')));
                if(mode==='annotation')f.probeResultHook(r=>({...r,preparedHtml:r.preparedHtml.replace('bmV3','bm90ZQ==')}));
                if(mode==='moved-anchor')f.probeResultHook(r=>{const found=r.preparedHtml.match(/<button\b[^>]*class="note-button"[^>]*>N<\/button>/);assert.ok(found);return {...r,preparedHtml:r.preparedHtml.replace(found[0],'')+found[0]};});
                if(mode==='autosave')f.setAutoSave('afterDelay');
                await f.ordinarySave(current);
                await waitFor(()=>f.warnings.some(w=>/Combined adoption was refused|changed rich annotation|moved a reviewed rich annotation|turn off Auto Save|Turn off Auto Save/i.test(w)));
                assert.equal(f.nativeEdits(),0,mode);assert.equal(f.doc.getText(),current);assert.equal(f.doc.isDirty,false);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
                assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,true);assert.deepEqual(await fs.readFile(f.companion),bytes);
            });
        }
    });
    test('combined adoption revalidates edited or dirty review copies, original dirty companion aliases and Auto Save after probe',async()=>{
        for(const mode of ['copy','dirty-copy','companion','autosave']){
            await fixture(async f=>{
                const {p,current,bytes}=await combinedDraft(f);
                f.beforeProbe(async()=>{
                    if(mode==='autosave'){f.setAutoSave('afterDelay');return;}
                    if(mode==='companion'){f.dirtyIsolated(f.companion);return;}
                    const dir=await reviewDirectory(f),candidate=path.join(dir,'combined-source.txt');
                    if(mode==='copy')await fs.appendFile(candidate,'changed');
                    else f.dirtyIsolated(candidate);
                });
                await f.ordinarySave(current);
                await waitFor(()=>f.warnings.some(w=>/review copy changed|Source or rich draft changed|before adoption/i.test(w)));
                assert.equal(f.nativeEdits(),0,mode);assert.equal(f.doc.getText(),current);
                assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
                assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,true);assert.deepEqual(await fs.readFile(f.companion),bytes);
            });
        }
    });
    test('native combined edit rejection and version race never swap rich DOM',async()=>{
        for(const mode of ['reject','race']){
            await fixture(async f=>{
                const {p,current,edited,bytes}=await combinedDraft(f);
                if(mode==='reject')f.rejectNative();
                else f.beforeNative(()=>f.external(current+'\nnewer();'));
                await f.ordinarySave(current);
                await waitFor(()=>f.warnings.some(w=>/native source edit was rejected|partially confirmed/i.test(w)));
                assert.equal(f.nativeEdits(),1);assert.equal(f.getLive().editorHtml,edited);assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
                assert.equal(p.stateByDocument.get(f.source.toString()).conflicted,true);
                assert.deepEqual(await fs.readFile(f.companion),bytes);
                assert.equal(await fs.readFile(f.source.path,'utf8'),mode==='race'?current+'\nnewer();':current);
            });
        }
    });
    test('combined adoption after native edit refuses a changed rich draft or final browser CAS, preserves both versions',async()=>{
        for(const mode of ['post-native','CAS']){
            await fixture(async f=>{
                const {p,view,current,edited,bytes,proposed}=await combinedDraft(f);
                if(mode==='post-native')f.afterNative(()=>f.changeLive(edited.replace('bmV3','bm90ZQ==')));
                else f.beforeRefresh(()=>f.changeLive(edited.replace('bmV3','bm90ZQ==')));
                await f.ordinarySave(current);
                await waitFor(()=>f.warnings.some(w=>w.includes('partially confirmed')));
                const state=p.stateByDocument.get(f.source.toString());assert.equal(state.conflicted,true);assert.equal(state.combinedAdoptionUncertain,true);
                assert.equal(f.doc.getText(),proposed);assert.equal(f.doc.isDirty,true);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
                assert.deepEqual(await fs.readFile(f.companion),bytes);assert.notEqual(f.getLive().plainText,proposed);
                const live=f.getLive();await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
                assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
            });
        }
    });
    test('combined CAS success with concurrent native source replacement stays conflicted and refuses stale generation save',async()=>{
        await fixture(async f=>{
            const {p,view,current,bytes,proposed}=await combinedDraft(f);
            f.beforeRefresh(()=>f.external(current+'\nracer();'));await f.ordinarySave(current);
            await waitFor(()=>f.warnings.some(w=>w.includes('partially confirmed')));
            const state=p.stateByDocument.get(f.source.toString());assert.equal(state.combinedAdoptionUncertain,true);assert.equal(state.conflicted,true);
            assert.equal(f.getLive().plainText,proposed);assert.notEqual(f.getGeneration(),state.refreshGeneration);
            const live=f.getLive();await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
            assert.equal(await fs.readFile(f.source.path,'utf8'),current+'\nracer();');assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('lost or stale post-CAS rich receipt never enables a canonical save',async()=>{
        for(const mode of ['lost','post-CAS-rich']){
            await fixture(async f=>{
                const {p,view,current,bytes,proposed}=await combinedDraft(f);
                if(mode==='lost')f.dropRefresh();
                else f.afterRefresh(()=>f.changeLive(f.getLive().editorHtml.replace('bmV3','bm90ZQ==')));
                await f.ordinarySave(current);await waitFor(()=>f.warnings.some(w=>w.includes('partially confirmed')));
                const state=p.stateByDocument.get(f.source.toString());
                assert.equal(state.conflicted,true);assert.equal(state.combinedAdoptionUncertain,true);
                assert.equal(f.doc.getText(),proposed);assert.equal(f.doc.isDirty,true);
                const live=f.getLive();await view.receive({type:'saveAll',generation:f.getGeneration(),sipEpoch:live.epoch,plainText:live.plainText,editorHtml:live.editorHtml});
                assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
            });
        }
    });
    test('overlapping live source changes require exact explicit conflict choice; only isolated result is written',async()=>{
        await fixture(async f=>{
            const {old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('1','9'),edited=markup.replace('1','9').replace('bm90ZQ==','bmV3');
            f.changeLive(edited,own);f.chooseRefresh('Review combined version');f.resolveCombined('right');await f.ordinarySave(current);
            await waitFor(()=>f.diffs.length===1);const dir=await reviewDirectory(f);
            const report=JSON.parse(await fs.readFile(path.join(dir,'source-review.json'),'utf8'));
            assert.equal(report.status,'source-conflicts');assert.deepEqual(report.conflicts[0].alternatives,{base:'1',left:'2',right:'9'});
            assert.equal(f.quickPicks.length,1);
            const result=JSON.parse(await fs.readFile(path.join(dir,'review-result.json'),'utf8'));
            assert.equal(result.sourceChoices[0].choose,'right');assert.equal(await fs.readFile(path.join(dir,'combined-source.txt'),'utf8'),own);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.equal(f.getLive().editorHtml,edited);
        });
    });
    test('cancelling overlapping live review leaves only captured input variants and no output',async()=>{
        await fixture(async f=>{
            const {old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('1','9');
            f.changeLive(markup.replace('1','9'),own);f.chooseRefresh('Review combined version');f.resolveCombined(null);await f.ordinarySave(current);
            await waitFor(()=>f.quickPicks.length===1);const dir=await reviewDirectory(f);
            assert.ok(!(await fs.readdir(dir)).includes('combined-source.txt'));assert.equal(f.diffs.length,0);
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('stale source, rich draft or edited isolated review copies invalidate explicit conflict choices',async()=>{
        for(const race of ['source','rich','copy','dirty-copy']){
            await fixture(async f=>{
                const {old,current,markup,bytes}=await refreshSetup(f);const own=old.replace('1','9');
                f.changeLive(markup.replace('1','9'),own);f.chooseRefresh('Review combined version');f.resolveCombined('right');
                f.beforeQuickPick(async()=>{
                    if(race==='source')await f.external(current+'\nnewer();');
                    if(race==='rich')f.changeLive(markup.replace('1','8'),old.replace('1','8'));
                    if(race==='copy'){const dir=await reviewDirectory(f);await fs.appendFile(path.join(dir,'source-review.json'),'tampered');}
                    if(race==='dirty-copy'){const dir=await reviewDirectory(f);f.dirtyIsolated(path.join(dir,'source-review.json'));}
                });
                await f.ordinarySave(current);await waitFor(()=>f.warnings.some(w=>/changed; (save|review)\/review again|changed; review again|copy changed/.test(w)));
                const dir=await reviewDirectory(f);assert.ok(!(await fs.readdir(dir)).includes('combined-source.txt'));
                assert.equal(f.diffs.length,0);assert.deepEqual(await fs.readFile(f.companion),bytes);
                assert.equal(await fs.readFile(f.source.path,'utf8'),race==='source'?current+'\nnewer();':current);
            });
        }
    });
    test('combined review refuses annotated source relocation and never emits a stripped output pair',async()=>{
        await fixture(async f=>{
            const {old,current,markup,bytes}=await refreshSetup(f);
            const own=old.replace('last','done'),edited=markup.replace('let n = 1;','<b>let n = 1;</b>'+f.note).replace('last','done');
            f.changeLive(edited,own);f.chooseRefresh('Review combined version');await f.ordinarySave(current);
            await waitFor(()=>f.warnings.some(w=>w.includes('Combined rich preview could not verify')));
            const dir=await reviewDirectory(f),receipt=JSON.parse(await fs.readFile(path.join(dir,'review-result.json'),'utf8'));
            assert.equal(receipt.status,'rich-review-required');assert.ok(!(await fs.readdir(dir)).includes('combined-source.txt.html'));
            assert.deepEqual(await fs.readFile(f.companion),bytes);assert.equal(await fs.readFile(f.source.path,'utf8'),current);
        });
    });
    test('actual VS Code recording recovery message writes only a new fixed local recovery file, rejects arbitrary path fields',async()=>{
        await fixture(async f=>{
            const view=await f.open(f.provider()),source=await fs.readFile(f.source.path),companion=await fs.readFile(f.companion);
            const wav=Buffer.from('524946460400000057415645','hex'),dataUrl='data:audio/wav;base64,'+wav.toString('base64');
            const requestId=require('crypto').randomUUID();
            await view.receive({type:'recordingRecovery',requestId,dataUrl});
            const response=f.receipts.find(m=>m.type==='recordingRecoveryResult'&&m.requestId===requestId);
            assert.ok(response?.ok);assert.match(response.fileName,/spectral-recording-recovery-.*\.wav$/);
            assert.deepEqual(await fs.readFile(path.join(f.dir,response.fileName)),wav);
            await view.receive({type:'recordingRecovery',requestId:require('crypto').randomUUID(),dataUrl,path:f.companion});
            assert.equal((await fs.readdir(f.dir)).filter(n=>n.includes('spectral-recording-recovery-')).length,1);
            assert.deepEqual(await fs.readFile(f.source.path),source);assert.deepEqual(await fs.readFile(f.companion),companion);
        });
    });
    test('live edit between snapshot and refresh CAS refuses swap',async()=>{
        await fixture(async f=>{
            const {current,markup,old,bytes}=await refreshSetup(f);
            f.beforeRefresh(()=>f.changeLive(markup.replace('bm90ZQ==','bmV3')));await f.ordinarySave(current);
            assert.equal(f.getLive().plainText,old);assert.match(f.getLive().editorHtml,/bmV3/);
            assert.equal(await fs.readFile(f.source.path,'utf8'),current);assert.deepEqual(await fs.readFile(f.companion),bytes);
        });
    });
    test('external companion change blocks automatic live replacement',async()=>{
        await fixture(async f=>{
            const {current,old,markup}=await refreshSetup(f),newBytes=Buffer.from(f.layer(old,markup.replace('bm90ZQ==','bmV3')));
            await fs.writeFile(f.companion,newBytes);await f.ordinarySave(current);
            assert.equal(f.getLive().plainText,old);assert.deepEqual(await fs.readFile(f.companion),newBytes);
            assert.equal(f.receipts.filter(r=>r.type==='richRefreshApply').length,0);
        });
    });
    test('stale companion on reopen cannot replace newer source and old notes remain recoverable', async () => {
        await fixture(async ({dir, source, companion, original, newer, note, external, provider, open, doc}) => {
            const oldBytes = await fs.readFile(companion);
            await external(newer);
            const p = provider();
            const webview = await open(p);
            assert.equal(webview.html, newer, 'open must display newer source, not stale HTML');
            await webview.receive({ type: 'saveAll', plainText: newer, editorHtml: newer + note });
            assert.equal(await fs.readFile(source.path, 'utf8'), newer);
            const recovery = (await fs.readdir(dir)).filter(name => name.includes('.recovery-'));
            assert.equal(recovery.length, 1);
            assert.deepEqual(await fs.readFile(path.join(dir, recovery[0])), oldBytes);
            assert.match(await fs.readFile(companion, 'utf8'), /let n = 2;/);
            assert.equal((await open(provider())).html, newer + note);
        });
    });
    test('external edits with rich view open cannot be overwritten by a delayed note save', async () => {
        await fixture(async ({dir, source, companion, original, newer, note, external, provider, open, doc}) => {
            const p = provider();
            const view = await open(p);
            assert.equal(view.html, original + note);
            await external(newer);
            const changedNote = note.replace('bm90ZQ==', 'bmV3');
            await view.receive({type:'saveAll', plainText:original, editorHtml:original + changedNote});
            assert.equal(doc.getText(), newer);
            assert.equal(await fs.readFile(source.path, 'utf8'), newer);
            const files = (await fs.readdir(dir)).filter(name => name.includes('.recovery-'));
            assert.ok(files.length >= 1, 'displaced edit is recoverable');
            const saved = await Promise.all(files.map(name => fs.readFile(path.join(dir, name), 'utf8')));
            assert.ok(saved.some(html => html.includes(changedNote)));
        });
    });
    test('inconsistent current metadata and stale DOM projection preserves the original layer', async () => {
        await fixture(async ({dir, source, companion, original, newer, note, external, provider, open, layer}) => {
            await external(newer);
            await fs.writeFile(companion, layer(newer, original + note));
            const oldBytes = await fs.readFile(companion);
            const view = await open(provider());
            // The real webview sends this before ordinary change messages when
            // its initial DOM projection does not match authoritative source.
            await view.receive({type:'initialProjectionMismatch'});
            await view.receive({type:'saveAll', plainText:newer, editorHtml:newer + note});
            assert.equal(await fs.readFile(source.path, 'utf8'), newer);
            const recovery = (await fs.readdir(dir)).find(name => name.includes('.recovery-'));
            assert.deepEqual(await fs.readFile(path.join(dir, recovery)), oldBytes);
        });
    });
    test('annotation messages with unchanged projected source preserve original bytes', async () => {
        await fixture(async ({source, companion, note, external, provider, open, layer}) => {
            const raw = '\tlet λ = 2;  \r\n\r\n\r\n';
            await external(raw);
            await fs.writeFile(companion, layer(raw, 'let λ = 2;' + note));
            const view = await open(provider());
            await view.receive({type:'saveAll', plainText:'let λ = 2;', editorHtml:'let λ = 2;' + note});
            assert.deepEqual(await fs.readFile(source.path), Buffer.from(raw));
        });
    });
    test('ambiguous repeated anchors are not automatically relocated', async () => {
        await fixture(async ({dir, companion, note, external, provider, open, layer}) => {
            const old = 'n++;\nn++;', current = 'n++;\nn++;\nn++;';
            await fs.writeFile(companion, layer(old, 'n++;' + note + '<br/>n++;'));
            const originalBytes = await fs.readFile(companion);
            await external(current);
            const view = await open(provider());
            assert.equal(view.html, current.replaceAll('\n','<br/>'));
            const recovery = (await fs.readdir(dir)).find(name => name.includes('.recovery-'));
            assert.deepEqual(await fs.readFile(path.join(dir, recovery)), originalBytes);
        });
    });
    test('cancelled source save cannot replace canonical companion', async () => {
        await fixture(async ({source, companion, original, newer, doc, provider, open}) => {
            const oldBytes = await fs.readFile(companion);
            doc.save = async () => false;
            const view = await open(provider());
            await view.receive({type:'saveAll', plainText:newer, editorHtml:newer});
            assert.equal(await fs.readFile(source.path, 'utf8'), original);
            assert.deepEqual(await fs.readFile(companion), oldBytes);
        });
    });
    test('nonconflicting source edits continue to save', async () => {
        await fixture(async ({source, newer, provider, open}) => {
            const view = await open(provider());
            await view.receive({type:'saveAll', plainText:newer, editorHtml:newer});
            assert.equal(await fs.readFile(source.path, 'utf8'), newer);
        });
    });
    test('ordinary Ctrl+S after closing a rich tab leaves even externally enriched companion bytes untouched', async () => {
        await fixture(async ({source, companion, original, note, activated, open, layer, ordinarySave}) => {
            const p = activated();
            const view = await open(p);
            view.close();
            const enriched = Buffer.from(layer(original, original + note + '<svg><text>newer chart</text></svg>'));
            await fs.writeFile(companion, enriched);
            await ordinarySave();
            await ordinarySave();
            assert.deepEqual(await fs.readFile(companion), enriched);
            assert.deepEqual(await fs.readFile(source.path), Buffer.from(original));
            assert.match((await open(p)).html, /newer chart/);
        });
    });
    test('ordinary Ctrl+S with source changes leaves canonical notes intact across repeated saves and warns', async () => {
        await fixture(async ({source, companion, newer, activated, open, ordinarySave, warnings, infos}) => {
            const p = activated();
            const view = await open(p);
            view.close();
            const bytes = await fs.readFile(companion);
            await ordinarySave(newer);
            await ordinarySave();
            assert.deepEqual(await fs.readFile(companion), bytes);
            assert.deepEqual(await fs.readFile(source.path), Buffer.from(newer));
            assert.ok(infos.some(w => /companion.*unchanged/i.test(w)), infos.join(';'));
            const reopened = await open(p);
            assert.equal(reopened.html, newer);
        });
    });
    test('ordinary Ctrl+S with a dirty rich view does not silently commit annotations', async () => {
        await fixture(async ({dir, source, companion, original, note, activated, open, ordinarySave}) => {
            const p = activated();
            const view = await open(p);
            const oldBytes = await fs.readFile(companion);
            const richer = original + note + '<img alt="editor draft">';
            await view.receive({type:'changed', plainText:original, editorHtml:richer});
            await ordinarySave();
            assert.deepEqual(await fs.readFile(companion), oldBytes);
            assert.deepEqual(await fs.readFile(source.path), Buffer.from(original));
            const recovery = (await fs.readdir(dir)).filter(name => name.includes('.recovery-'));
            assert.equal(recovery.length, 1);
            assert.match(await fs.readFile(path.join(dir, recovery[0]), 'utf8'), /editor draft/);
            await ordinarySave();
            assert.equal((await fs.readdir(dir)).filter(name => name.includes('.recovery-')).length, 1);
            await view.receive({type:'saveAll', plainText:original, editorHtml:richer});
            assert.match(await fs.readFile(companion, 'utf8'), /editor draft/);
        });
    });
    test('ordinary changed source save recovers an already-dirty rich view without another message', async () => {
        await fixture(async ({dir, source, companion, original, note, activated, open, ordinarySave}) => {
            const p = activated();
            const view = await open(p);
            const oldBytes = await fs.readFile(companion);
            const richer = original + note + '<img alt="unsaved rich draft">';
            await view.receive({type:'changed', plainText:original, editorHtml:richer});
            const changed = '\tlet λ = 3;  \r\n';
            await ordinarySave(changed);
            await ordinarySave();
            assert.deepEqual(await fs.readFile(companion), oldBytes);
            assert.deepEqual(await fs.readFile(source.path), Buffer.from(changed));
            const recovery = (await fs.readdir(dir)).filter(name => name.includes('.recovery-'));
            assert.equal(recovery.length, 1);
            assert.match(await fs.readFile(path.join(dir, recovery[0]), 'utf8'), /unsaved rich draft/);
            view.close();
            assert.match((await open(p)).html, /let λ = 3;/);
        });
    });

    test('ordinary source changes reconcile unchanged highlights, notes, and SVG on rich reopen', async () => {
        await fixture(async ({dir, source, companion, activated, open, layer, ordinarySave, warnings, infos}) => {
            const old='head\nannotated<&>\nremove me\nreplace old\ntail';
            const oldRich='head<br/><span class="highlight1">annotated&lt;&amp;&gt;</span>'
                + '<button class="note-button" data-message="bm90ZQ==">N</button>'
                + '<svg viewBox="0 0 20 20"><text x="1">diagram</text></svg><br/>remove me<br/>replace old<br/>tail';
            await ordinarySave(old);
            await fs.writeFile(companion,layer(old,oldRich));
            const p=activated();
            const current='new first\nhead\nannotated<&>\nreplace new\ntail';
            const prior=await fs.readFile(companion);
            await ordinarySave(current);
            const view=await open(p);
            assert.match(view.html,/highlight1/);
            assert.match(view.html,/bm90ZQ==/);
            assert.match(view.html,/<svg[^>]*><text x="1">diagram/);
            assert.match(view.html,/new first<br\/?>(?:head)/);
            assert.match(view.html,/replace new/);
            assert.doesNotMatch(view.html,/remove me|replace old/);
            assert.deepEqual(await fs.readFile(companion),prior,'preview does not commit companion');
            assert.deepEqual(await fs.readFile(source.path),Buffer.from(current));
            await view.receive({type:'saveAll',plainText:current,editorHtml:view.html});
            assert.match((await open(p)).html,/highlight1/);
            const recoveries=await Promise.all((await fs.readdir(dir)).filter(n=>n.includes('.recovery-')).map(n=>fs.readFile(path.join(dir,n))));
            assert.ok(recoveries.some(b=>b.equals(prior)));
            assert.ok([...warnings,...infos].some(w=>/reconciled/i.test(w)));
        });
    });
    test('stable unique multiline rich block moves intact when source changes elsewhere', async () => {
        await fixture(async ({companion, activated, open, layer, ordinarySave}) => {
            const old='start\nalpha\nbeta\nend';
            await ordinarySave(old);
            const rich='<b data-anchor="both">alpha<br/>beta</b><button class="note-button">N</button>';
            await fs.writeFile(companion,layer(old,'start<br/>'+rich+'<br/>end'));
            const p=activated();
            await ordinarySave('insert\nstart\nalpha\nbeta\nend');
            assert.ok((await open(p)).html.includes(rich));
        });
    });
    test('changed rich line retains unique inline anchor if edit is entirely inside plain text elsewhere', async () => {
        await fixture(async ({companion, activated, open, layer, ordinarySave}) => {
            const old='head\nlet oldCount = important + 123;\ntail';
            await ordinarySave(old);
            const rich='head<br/>let oldCount = <b>important</b><button class="note-button">N</button> + 123;<br/>tail';
            await fs.writeFile(companion,layer(old,rich));
            const p=activated();
            await ordinarySave('head\nlet newCount = important + 123;\ntail');
            const view=await open(p);
            assert.match(view.html,/let newCount = <b>important<\/b><button/);
            assert.doesNotMatch(view.html,/oldCount/);
        });
    });
    test('deleted or duplicate unanchored rich lines are unresolved and exact recovery survives', async () => {
        await fixture(async ({dir,companion, activated, open, layer, ordinarySave,warnings,infos}) => {
            const old='start\nrepeat\nrepeat\nremove me\nunique\nend';
            await ordinarySave(old);
            await fs.writeFile(companion,layer(old,'start<br/>repeat<button class="note-button">ambiguous</button><br/>repeat<br/><b>remove me</b><br/><u>unique</u><br/>end'));
            const original=await fs.readFile(companion);
            const p=activated();
            await ordinarySave('start\nrepeat\nrepeat\nrepeat\nunique\nend');
            const view=await open(p);
            assert.match(view.html,/<u>unique<\/u>/);
            assert.doesNotMatch(view.html,/ambiguous|remove me/);
            const backups=await Promise.all((await fs.readdir(dir)).filter(n=>n.includes('.recovery-')).map(n=>fs.readFile(path.join(dir,n))));
            assert.ok(backups.some(b=>b.equals(original)));
            assert.ok(warnings.some(w=>/2 unresolved/i.test(w)));
        });
    });

    test('explicit structural source wrapper is kept once while its inner lines reconcile', async () => {
        await fixture(async ({companion, activated, open, layer, ordinarySave}) => {
            const old='head\nmarked\ntail';
            await ordinarySave(old);
            await fs.writeFile(companion,layer(old,'<span class="spectral-source" id="shell">head<br/><b>marked</b><button class="note-button">N</button><br/>tail</span>'));
            const p=activated();
            await ordinarySave('head\nmarked\nchanged tail');
            const html=(await open(p)).html;
            assert.equal((html.match(/id="shell"/g)||[]).length,1);
            assert.match(html,/<b>marked<\/b><button/);
            assert.match(html,/changed tail/);
        });
    });
    test('unsupported stale layout opens exact current source and records recoverable original', async () => {
        await fixture(async ({dir,companion, activated, open, layer, ordinarySave,warnings,infos}) => {
            const old='table';
            await ordinarySave(old);
            await fs.writeFile(companion,layer(old,'<table><tr><td>table</td></tr></table>'));
            const original=await fs.readFile(companion);
            const p=activated();
            await ordinarySave('new table');
            assert.equal((await open(p)).html,'new table');
            assert.ok(warnings.some(w=>/could not verify this layout/i.test(w)));
            const backups=await Promise.all((await fs.readdir(dir)).filter(n=>n.includes('.recovery-')).map(n=>fs.readFile(path.join(dir,n))));
            assert.ok(backups.some(b=>b.equals(original)));
        });
    });

    for (const [description, edit] of [
        ['insert within code', old => old.replace('   this.left = null;', '   // inserted by plain editor\r\n   this.left = null;')],
        ['replace plain code', old => old.replace('   this.left = null;', '   this.left = undefined;')],
        ['delete unannotated line', old => old.replace('   this.left = null;\r\n', '')],
        ['prepend source', old => '// before walkthrough\r\n' + old],
        ['append source', old => old + '\r\n// after walkthrough'],
        ['replace structural section header', old => old.replace('function swap_elem(arr, i, j)', 'function swap_elements(arr, i, j)')]
    ]) {
        test('real kdtree companion: ' + description + ', preserve diagrams and notes on reopen', async () => {
            await fixture(async ({dir,source,companion,activated,open,ordinarySave,warnings,infos}) => {
                const pathTo = name => path.resolve(__dirname,'../../../'+name);
                const original = await fs.readFile(pathTo('kdtree.js.html'));
                const old = await fs.readFile(pathTo('kdtree.js'),'utf8');
                const current = edit(old);
                assert.notEqual(current,old);
                await ordinarySave(old);
                await fs.writeFile(companion,original);
                const provider=activated();
                const first=await open(provider);
                assert.match(first.html,/id="kd-banner"/);
                first.close();
                await ordinarySave(current);
                const view=await open(provider);
                assert.ok(view.html.includes('id="kd-banner"'), 'the real walkthrough must not fall back to bare source');
                const tags=(html,re)=>Array.from(html.matchAll(re),m=>m[0]);
                assert.deepEqual(tags(view.html,/<button\b[^>]*class="note-button"[^>]*>/g),
                    tags(first.html,/<button\b[^>]*class="note-button"[^>]*>/g),'all note payloads retained');
                assert.deepEqual(tags(view.html,/<svg\b[^>]*>/g),tags(first.html,/<svg\b[^>]*>/g),'all SVG roots retained');
                assert.equal(tags(view.html,/<span class="kd-src"(?:\s|>)/g).length,6);
                const {parseUnits}=require('../lib/reconcileRichLayer');
                const clean=require('../lib/spectralwebCore').cleanInvisibleChars;
                assert.equal(clean(parseUnits(view.html).map(u=>u.text).join('\n')),clean(current));
                assert.deepEqual(await fs.readFile(companion),original,'original companion preserved on reopen');
                assert.deepEqual(await fs.readFile(source.path),Buffer.from(current),'source bytes unchanged');
                assert.ok([...warnings,...infos].some(w=>/reconciled current source/i.test(w)),[...warnings,...infos].join(';'));
                const backs=await Promise.all((await fs.readdir(dir)).filter(n=>n.includes('.recovery-')).map(n=>fs.readFile(path.join(dir,n))));
                assert.ok(backs.some(b=>b.equals(original)),'exact recovery archive');
                await view.receive({type:'saveAll',plainText:clean(current),editorHtml:view.html});
                assert.deepEqual(await fs.readFile(source.path),Buffer.from(current),'explicit rich save must preserve exact CRLF source');
                const saved=await fs.readFile(companion,'utf8');
                assert.match(saved,/id="kd-banner"/);
                view.close();
                const persisted=await open(provider);
                assert.equal(persisted.html,view.html,'merged rich view persists after explicit save and reopen');

            });
        });
    }

    test('false source-save result after verified concurrent persistence is a successful rich save', async () => {
        await fixture(async ({source,companion,newer,doc,activated,open,errors,warnings,receipts,note}) => {
            const realSave=doc.save.bind(doc);
            doc.save=async()=>{await realSave();return false;};
            const view=await open(activated());
            await view.receive({type:'saveAll',requestId:'verified',plainText:newer,editorHtml:newer+note});
            assert.equal(await fs.readFile(source.path,'utf8'),newer);
            assert.match(await fs.readFile(companion,'utf8'),/let n = 2;/);
            assert.ok(receipts.some(x=>x.requestId==='verified'&&x.ok===true));
            assert.equal(errors.length,0);
            assert.equal(warnings.length,0);
        });
    });
    test('genuine unconfirmed source save is a warning, not a false success, and draft recovery is explicit', async () => {
        await fixture(async ({dir,source,companion,original,newer,doc,activated,open,errors,warnings,receipts,note}) => {
            doc.save=async()=>false;
            const before=await fs.readFile(companion);
            const view=await open(activated());
            await view.receive({type:'saveAll',plainText:newer,editorHtml:newer+note});
            assert.equal(await fs.readFile(source.path,'utf8'),original);
            assert.deepEqual(await fs.readFile(companion),before);
            assert.equal(errors.length,0);
            assert.ok(warnings.some(x=>/not confirmed.*companion was not changed.*snapshot preserved in/i.test(x)));
            const recovery=(await fs.readdir(dir)).filter(x=>x.includes('.recovery-'));
            assert.equal(recovery.length,1);
            assert.match(await fs.readFile(path.join(dir,recovery[0]),'utf8'),/let n = 2;/);
            await view.receive({type:'saveAll',requestId:'cancelled',plainText:newer,editorHtml:newer+note});
            assert.ok(receipts.some(x=>x.requestId==='cancelled'&&x.ok===false));
            assert.equal((await fs.readdir(dir)).filter(x=>x.includes('.recovery-')).length,1);
        });
    });
    test('ordinary save after explicit rich commit does not claim an old snapshot was recovered', async () => {
        await fixture(async ({dir,companion,original,newer,activated,open,ordinarySave,warnings,infos,note}) => {
            const view=await open(activated());
            const rich=original+note+'<img alt="draft">';
            await view.receive({type:'changed',plainText:original,editorHtml:rich});
            await ordinarySave();
            assert.equal((await fs.readdir(dir)).filter(x=>x.includes('.recovery-')).length,1);
            await view.receive({type:'saveAll',plainText:original,editorHtml:rich});
            const committed=await fs.readFile(companion);
            await ordinarySave(newer);
            assert.deepEqual(await fs.readFile(companion),committed);
            assert.ok(infos.some(x=>/companion left unchanged/i.test(x)));
            assert.ok(![...warnings,...infos].some(x=>/draft recovered separately|snapshot was preserved/i.test(x)));
            assert.equal((await fs.readdir(dir)).filter(x=>x.includes('.recovery-')).length,1);
        });
    });
    test('closing unsaved rich tab preserves acknowledged snapshot once, later plain save does not claim a new recovery', async () => {
        await fixture(async ({dir,source,companion,original,newer,activated,open,ordinarySave,warnings,infos,note,statuses}) => {
            const p=activated(),view=await open(p);
            const before=await fs.readFile(companion);
            await view.receive({type:'changed',plainText:original,editorHtml:original+note+'<img alt="close draft">'});
            await view.close();
            const recovery=(await fs.readdir(dir)).filter(x=>x.includes('.recovery-'));
            assert.equal(recovery.length,1);
            assert.match(await fs.readFile(path.join(dir,recovery[0]),'utf8'),/close draft/);
            assert.ok(statuses.some(x=>/snapshot preserved/i.test(x)));
            assert.equal(p.stateByDocument.has(source.toString()),false);
            await ordinarySave(newer);
            assert.equal((await fs.readdir(dir)).filter(x=>x.includes('.recovery-')).length,1);
            assert.deepEqual(await fs.readFile(companion),before);
            assert.ok(![...warnings,...infos].some(x=>/draft recovered separately|snapshot was preserved/i.test(x)));
        });
    });

    for(const [name,raw,expected] of [
        ['Python indentation and LF','\nif x:\n\tprint("old")  \n\n\n# retained\n','\nif x:\n\tprint("new")  \n\n\n# retained\n'],
        ['Java CRLF and tabs','\tclass Foo {  \r\n\r\n\r\n\tint a=1;\t\r\n\tint b=2;\r\n}\r\n','\tclass Foo {  \r\n\r\n\r\n\tint a=3;\t\r\n\tint b=4;\r\n}\r\n'],
        ['JS Unicode nonbreaking text and no final newline','\tconst s = "a\u00a0b\u200bc";  \nconst z=1;','\tconst s = "a\u00a0b\u200bc";  \nconst z=9;'],
        ['Rust LF trailing whitespace','fn main() {\n    let n=3;\t  \n}\n','fn main() {\n    let n=7;\t  \n}\n']
    ]){
        test(name+': annotation-only and intentional rich save preserve exact unrelated source bytes',async()=>{
            await fixture(async({source,companion,ordinarySave,layer,activated,open,note,receipts})=>{
                const {projectSource}=require('../lib/sourceProjection');
                const markup=text=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br/>');
                await ordinarySave(raw);
                await fs.writeFile(companion,layer(raw,markup(projectSource(raw))+note));
                const p=activated(),view=await open(p);
                const annotations=note+'<mark></mark><svg><text>diagram</text></svg><img alt="image"><a href="#a"></a>';
                await view.receive({type:'saveAll',requestId:'rich-only',plainText:projectSource(raw),editorHtml:markup(projectSource(raw))+annotations});
                assert.deepEqual(await fs.readFile(source.path),Buffer.from(raw));
                assert.ok(receipts.some(x=>x.requestId==='rich-only'&&x.ok===true));
                await view.receive({type:'saveAll',requestId:'code-edit',plainText:projectSource(expected),editorHtml:markup(projectSource(expected))+annotations});
                assert.deepEqual(await fs.readFile(source.path),Buffer.from(expected),'unrelated source bytes remain exact');
                assert.ok(receipts.some(x=>x.requestId==='code-edit'&&x.ok===true));
                assert.match(await fs.readFile(companion,'utf8'),/<svg><text>diagram<\/text><\/svg>/);
                await view.close();
                assert.match((await open(p)).html,/<img alt="image">/);
            });
        });
    }
    test('unsafe lossy-projection edit cannot rewrite source or canonical HTML and has explicit recovery',async()=>{
        await fixture(async({dir,source,companion,ordinarySave,layer,activated,open,receipts,note})=>{
            const raw='const s="a\u00a0b";\r\n',oldProjected='const s="a b";';
            await ordinarySave(raw);
            await fs.writeFile(companion,layer(raw,oldProjected+note));
            const original=await fs.readFile(companion),view=await open(activated());
            const changed='const s="ab";';
            await view.receive({type:'saveAll',requestId:'ambiguous',plainText:changed,editorHtml:changed+note});
            assert.deepEqual(await fs.readFile(source.path),Buffer.from(raw));
            assert.deepEqual(await fs.readFile(companion),original);
            assert.ok(receipts.some(x=>x.requestId==='ambiguous'&&x.ok===false&&/rich draft preserved/i.test(x.error)));
            const backups=(await fs.readdir(dir)).filter(x=>x.includes('.recovery-'));
            assert.equal(backups.length,1);
            assert.match(await fs.readFile(path.join(dir,backups[0]),'utf8'),/const s="ab";/);
            // Undo the unsafe change, then make a clearly mapped adjacent edit.
            await view.receive({type:'saveAll',requestId:'undo',plainText:oldProjected,editorHtml:oldProjected+note});
            assert.ok(receipts.some(x=>x.requestId==='undo'&&x.ok===true));
            const amended=oldProjected.replace('const','let');
            await view.receive({type:'saveAll',requestId:'safe',plainText:amended,editorHtml:amended+note});
            assert.deepEqual(await fs.readFile(source.path),Buffer.from(raw.replace('const','let')));
            assert.ok(receipts.some(x=>x.requestId==='safe'&&x.ok===true));
        });
    });

    test('explicit structural line retains identity, intact inline mark and note on edited source; review is actionable',async()=>{
        await fixture(async({dir,source,companion,ordinarySave,layer,activated,open,infos,openedReports,chooseAnnotationReview})=>{
            const old='head\nlet anchor = oldValue;\ntail',current='head\nlet anchor = newValue;\ntail';
            const rich='head<br/><span class="spectral-source-line" id="stable-line">let <b id="anchor-id">anchor</b>'
                + '<button class="note-button" data-message="c3RheSBhbGVydA==">N</button> = oldValue;</span><br/>tail';
            await ordinarySave(old);await fs.writeFile(companion,layer(old,rich));
            const original=await fs.readFile(companion),p=activated();
            await ordinarySave(current);
            chooseAnnotationReview();
            const view=await open(p);
            assert.match(view.html,/<span class="spectral-source-line" id="stable-line">let <b id="anchor-id">anchor<\/b><button/);
            assert.match(view.html,/newValue/);
            assert.doesNotMatch(view.html,/oldValue/);
            assert.deepEqual(await fs.readFile(companion),original);
            assert.deepEqual(await fs.readFile(source.path),Buffer.from(current));
            const reports=(await fs.readdir(dir)).filter(n=>n.includes('.spectral-review-'));
            assert.equal(reports.length,1);
            const report=await fs.readFile(path.join(dir,reports[0]),'utf8');
            assert.match(report,/Retained; review meaning/);
            assert.match(report,/stable-line/);
            assert.match(report,/stay alert/);
            assert.match(report,/Original fragment SHA-256/);
            assert.match(report,/line 2: let anchor = newValue;/);
            assert.ok(infos.some(w=>/need semantic review/i.test(w)));
            await new Promise(resolve=>setImmediate(resolve));
            assert.deepEqual(openedReports,[path.join(dir,reports[0])]);
        });
    });
    test('changed annotation anchor retains explicit source-line identity but reports displaced note and decoration',async()=>{
        await fixture(async({dir,source,companion,ordinarySave,layer,activated,open,warnings})=>{
            const old='head\noldName + stay\ntail',current='head\nnewName + stay\ntail';
            const rich='head<br/><span id="stable" data-spectral-role="source-line"><b id="old-mark">oldName</b>'
                +'<button class="note-button" data-message="b2xkIGV4cGxhbmF0aW9u">N</button> + stay</span><br/>tail';
            await ordinarySave(old);await fs.writeFile(companion,layer(old,rich));
            const original=await fs.readFile(companion),p=activated();
            await ordinarySave(current);const view=await open(p);
            assert.match(view.html,/<span id="stable" data-spectral-role="source-line">newName \+ stay<\/span>/);
            assert.doesNotMatch(view.html,/old-mark|b2xkIGV4cGxhbmF0aW9u/);
            const entries=await fs.readdir(dir);
            const review=entries.find(n=>n.includes('.spectral-review-'));
            const text=await fs.readFile(path.join(dir,review),'utf8');
            assert.match(text,/Unresolved fragments: 2/);
            assert.match(text,/old-mark/);
            assert.match(text,/old explanation/);
            assert.match(text,/stable/);
            assert.match(text,/note/);
            assert.ok(warnings.some(x=>/2 unresolved fragment/i.test(x)));
            const recovered=entries.find(n=>n.includes('.recovery-'));
            assert.deepEqual(await fs.readFile(path.join(dir,recovered)),original);
            assert.deepEqual(await fs.readFile(companion),original);
            assert.deepEqual(await fs.readFile(source.path),Buffer.from(current));
        });
    });
    test('unmarked structural identity is not guessed for a generic annotation span',async()=>{
        await fixture(async({dir,companion,ordinarySave,layer,activated,open})=>{
            const old='head\noldName\ntail',current='head\nnewName\ntail';
            await ordinarySave(old);await fs.writeFile(companion,layer(old,'head<br/><span id="annotated">oldName</span><br/>tail'));
            const p=activated();await ordinarySave(current);const view=await open(p);
            assert.doesNotMatch(view.html,/id="annotated"/);
            const review=(await fs.readdir(dir)).find(n=>n.includes('.spectral-review-'));
            assert.match(await fs.readFile(path.join(dir,review),'utf8'),/annotated/);
        });
    });
    test('multi-section and ambiguous rich conflicts report projection-relative positions rather than guessing',async()=>{
        await fixture(async({dir,companion,ordinarySave,layer,activated,open,source})=>{
            const old='head\nrepeat\nrepeat\nend\nnext\nold\nfooter';
            const current='head\nrepeat\nrepeat\nrepeat\nend\nnext\nnew\nfooter';
            const rich='<svg><text>intro</text></svg><span class="spectral-source" id="first">head<br/>'
                +'repeat<button class="note-button" data-message="YW1iaWd1b3Vz">N</button><br/>repeat<br/>end<br/></span>'
                +'<span class="spectral-source" id="second">next<br/><b id="changed">old</b><br/>footer</span>';
            await ordinarySave(old);await fs.writeFile(companion,layer(old,rich));
            const p=activated();await ordinarySave(current);const view=await open(p);
            assert.match(view.html,/<svg><text>intro<\/text><\/svg>/);
            assert.doesNotMatch(view.html,/YW1iaWd1b3Vz|id="changed"/);
            const name=(await fs.readdir(dir)).find(n=>n.includes('.spectral-review-'));
            const report=await fs.readFile(path.join(dir,name),'utf8');
            assert.match(report,/HTML projection-relative/);
            assert.match(report,/"section":1/);
            assert.match(report,/"section":2/);
            assert.match(report,/ambiguous/);
            assert.match(report,/changed/);
            assert.deepEqual(await fs.readFile(source.path),Buffer.from(current));
        });
    });
    test('unsupported layout review points to exact original recovery without executing markup',async()=>{
        await fixture(async({dir,companion,ordinarySave,layer,activated,open})=>{
            const old='table',current='new table';
            await ordinarySave(old);await fs.writeFile(companion,layer(old,'<table><tr><td>table</td></tr></table>'));
            const original=await fs.readFile(companion),p=activated();
            await ordinarySave(current);assert.equal((await open(p)).html,current);
            const entries=await fs.readdir(dir),review=entries.find(n=>n.includes('.spectral-review-'));
            const recovered=entries.find(n=>n.includes('.recovery-'));
            const text=await fs.readFile(path.join(dir,review),'utf8');
            assert.ok(text.includes(recovered));
            assert.match(text,/could not verify this layout/i);
            assert.deepEqual(await fs.readFile(path.join(dir,recovered)),original);
            assert.deepEqual(await fs.readFile(companion),original);
        });
    });

    test('structural line never reattaches note between diverging or ambiguous inline anchors',()=>{
        const {reconcileRichLayer}=require('../lib/reconcileRichLayer');
        const old='head\nfirstsecond\ntail';
        const inner='<span class="spectral-line" id="line"><b>first</b><button class="note-button" data-message="YmluZCB0aGlt">N</button><i>second</i></span>';
        const result=reconcileRichLayer('head<br/>'+inner+'<br/>tail',old,'head\nfirst plus second\ntail');
        assert.match(result.html,/<span class="spectral-line" id="line"><b>first<\/b> plus <i>second<\/i><\/span>/);
        assert.equal(result.unresolved,1);
        assert.equal(result.conflicts[0].reason,'unattached-inline-annotation');
        assert.equal(result.conflicts[0].anchorId,'line');
        assert.doesNotMatch(result.html,/YmluZCB0aGlt/);
        const reordered=reconcileRichLayer('head<br/>'+inner+'<br/>tail',old,'head\nsecondfirst\ntail');
        assert.match(reordered.html,/<span class="spectral-line" id="line">secondfirst<\/span>/);
        assert.equal(reordered.unresolved,3);
        assert.ok(reordered.conflicts.filter(c=>c.reason==='overlapping-or-reordered-inline-anchor').length===2);
        const duplicated=reconcileRichLayer('head<br/>'+inner+'<br/>tail',old,'head\nfirstfirstsecond\ntail');
        assert.match(duplicated.html,/id="line"/);
        assert.ok(duplicated.conflicts.some(c=>c.reason==='edited-or-ambiguous-inline-anchor'));
        assert.doesNotMatch(duplicated.html,/YmluZCB0aGlt/);
        assert.ok(duplicated.conflicts.some(c=>c.reason==='unattached-inline-annotation'));
    });
    test('reconciliation report keeps untrusted user markup and note text inert as literal blocks',()=>{
        const {formatReconciliationReport}=require('../lib/reconciliationReport');
        const raw='<img src="https://example.invalid">\n# inject\n[click](https://example.invalid)';
        const report=formatReconciliationReport({sourceName:raw,recoveryName:raw,result:{html:'candidate',retained:1,unresolved:1,conflicts:[{
            status:'unresolved',reason:'unattached-inline-annotation',scope:[],oldProjectionLine:1,span:1,
            oldText:raw,candidates:[{line:1,text:raw}],ids:[raw],notePreviews:[raw],kinds:{note:1},fragmentSha256:'f'.repeat(64)
        }]}});
        assert.ok(report.includes('    <img'));
        assert.doesNotMatch(report,/^<img|^# inject|^\[click\]/m);
        assert.match(report,/\\n# inject/);
    });

};
