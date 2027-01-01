'use strict';
// Exercise actual registered VS Code command, real host review engine,
// real generated UI in VM, real disposable filesystem. No VS Code GUI.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {runPage,unpack}=require('./semantic-review-page-tests');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const sides=['base','left','right'],source=['x=1;y=2;','x=3;y=2;','x=4;y=5;'];
const hostile='</script><img src="https://example.invalid/no" onerror="globalThis.PWNED=1">';
const H=source.map((s,i)=>html(s,s+note('review-note',['base','left',hostile][i])));
const disp=()=>({dispose(){}});
async function fixture(fn){
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-vscode-merge-'));
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p});
    const files={},pick=[],paths=[];
    for(const [i,side] of sides.entries()){
        files[side]={};
        for(const [kind,bytes] of [['source',source[i]],['html',H[i]]]){
            const p=path.join(dir,side+(kind==='source'?'.js':'.html'));
            fs.writeFileSync(p,bytes);paths.push(p);const u=uri(p);files[side][kind]=u;pick.push([u]);
        }
    }
    const original=paths.map(p=>fs.readFileSync(p));
    const commands=new Map(),dialogs=[],warnings=[],panels=[],queue=[...pick],saveQueue=[],saveDialogs=[],documents=[];
    let trusted=true,change,approveExport=false,beforeApprove=null,beforeSavePick=null,beforeOpenPick=null;const opened=[];
    const mock={
        Uri:{file:uri},ViewColumn:{Beside:-2,One:1},Range:class{constructor(start,end){this.start=start;this.end=end;}},
        commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments:documents,onDidSaveTextDocument:disp,onDidChangeTextDocument:f=>{change=f;return disp();},async openTextDocument(uri){const text=fs.readFileSync(uri.fsPath,"utf8");return {uri,isDirty:false,getText:()=>text,positionAt:offset=>({offset}),offsetAt:p=>p.offset};}},
        window:{
            registerCustomEditorProvider:disp,async showTextDocument(doc,options){opened.push({doc,options});},
            showOpenDialog:async options=>{dialogs.push(options);beforeOpenPick?.();return queue.shift();},
            showSaveDialog:async options=>{saveDialogs.push(options);beforeSavePick?.();return saveQueue.shift();},
            showWarningMessage:(m,options,button)=>{warnings.push(m);if(options?.modal&&approveExport){beforeApprove?.();return button;}return undefined;},
            showInputBox:async options=>options.value,
            createWebviewPanel(type,title,column,options){
                const p={type,title,column,options,visible:true,webview:{html:'',sent:[],onDidReceiveMessage(f){this.receive=f;return disp();},async postMessage(m){this.sent.push(m);return true;}},
                    onDidDispose(f){this.close=f;return disp();},onDidChangeViewState(f){this.show=f;return disp();},dispose(){this.close?.();}};
                panels.push(p);return p;
            }
        }
    };
    const entry=path.resolve(__dirname,'../extension.js'),localRequire=Module.createRequire(entry);
    const load=new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};');
    const api=load(n=>n==='vscode'?mock:localRequire(n),{exports:{}});
    const context={extensionUri:uri(path.dirname(entry)),subscriptions:[]};api.activate(context);
    const command=commands.get('spectralweb.openVisualMergeReview');
    async function open(){await command({evilPath:'/unselected'});return panels.at(-1);}
    const unchanged=()=>assert.deepEqual(paths.map(p=>fs.readFileSync(p)),original);
    try{await fn({dir,files,paths,original,pick,queue,dialogs,warnings,panels,mock,documents,opened,change:e=>change?.(e),setTrust:x=>trusted=x,setExportApproval:x=>approveExport=x,beforeApprove:f=>beforeApprove=f,saveQueue,saveDialogs,beforeSavePick:f=>beforeSavePick=f,beforeOpenPick:f=>beforeOpenPick=f,open,unchanged,uri,command});}
    finally{for(const p of panels)p.dispose();await fsp.rm(dir,{recursive:true,force:true});}
}
const pageData=p=>unpack(p.webview.html).data;
const message=(d,choices)=>({type:'applyChoices',session:d.webview.session,revision:d.webview.revision,choices});
const choose=(d,layer,side)=>({...d.choicesTemplate,[layer]:{...d.choicesTemplate[layer],choices:d.choicesTemplate[layer].choices.map(c=>({...c,choose:side}))},...(layer==='source'?{rich:null}:{})});
module.exports=test=>{
    test('faithful merge panel applies one exact preview choice via original host and refreshes automatically; no write authority',()=>fixture(async f=>{
        const p=await f.open(),initial=pageData(p),ui=runPage(p.webview.html,{webview:true});
        ui.find('button','Open rich merge layout (experimental)').click();await p.webview.receive(ui.messages.at(-1));
        const decode=panel=>JSON.parse(panel.webview.html.match(/<script type="application\/json" id="fidelity-merge-data">([\s\S]*?)<\/script>/)[1]);
        let child=f.panels.at(-1),model=decode(child);
        const request=(m,item,choose)=>({type:'previewMergeChoice',binding:m.binding,revision:m.revision,reviewId:m.choiceReviewId,layer:item.layer,id:item.id,choose});
        assert.ok(model.choiceAuthority);const sourceItem=model.choiceCatalog.items.find(x=>x.layer==='source');
        assert.ok(sourceItem);assert.equal(sourceItem.current,null);assert.equal(sourceItem.location?.basis,'exact-replayed-group');assert.equal(model.branches.reviewStops[sourceItem.location.index].kind,'source');
        assert.ok(sourceItem.alternatives.some(x=>x.choose==='left'));
        const valid=request(model,sourceItem,'left');
        for(const bad of [{...valid,path:f.paths[0]},{...valid,binding:'b'.repeat(64)},{...valid,revision:model.revision+1},{...valid,id:'not-displayed'},{...valid,choose:'left-then-right'},{...valid,type:'prepareExport'}]){
            await child.webview.receive(bad);assert.equal(pageData(p).webview.revision,initial.webview.revision);assert.equal(f.panels.length,2);f.unchanged();
        }
        await child.webview.receive(valid);
        let next=pageData(p);assert.equal(next.webview.revision,initial.webview.revision+1);assert.equal(next.status,'needs-rich-choices');
        assert.equal(f.panels.length,3);assert.match(child.webview.html,/no longer current/);
        const oldChild=child;child=f.panels.at(-1);model=decode(child);
        assert.equal(model.revision,next.webview.revision);assert.equal(model.output,null);assert.equal(model.choiceProgress.source.remaining,0);
        await oldChild.webview.receive(valid);assert.equal(pageData(p).webview.revision,next.webview.revision);
        const sourceCurrent=model.choiceCatalog.items.find(x=>x.layer==='source');
        await child.webview.receive(request(model,sourceCurrent,sourceCurrent.current));
        assert.equal(pageData(p).webview.revision,next.webview.revision);assert.ok(child.webview.sent.some(x=>x.type==='fidelityChoiceResult'&&x.status==='already-current'));
        const richItem=model.choiceCatalog.items.find(x=>x.layer==='rich');assert.ok(richItem);assert.equal(richItem.location?.basis,'exact-paired-record');assert.equal(model.branches.reviewStops[richItem.location.index].kind,'rich');
        await child.webview.receive(request(model,richItem,'right'));
        next=pageData(p);assert.equal(next.status,'verified-combined-preview');assert.equal(f.panels.length,4);
        child=f.panels.at(-1);model=decode(child);
        assert.ok(model.output?.verifiedCorrespondence);assert.equal(model.output.right.sourceHash,next.complete.sourceSha256);
        assert.equal(model.output.right.companionHash,next.complete.companionSha256);assert.equal(model.choiceProgress.rich.remaining,0);
        const chosenOutput=model.choiceCatalog.items.find(x=>x.layer==='source');
        assert.equal(chosenOutput.outputLocation?.basis,'exact-replayed-source-choice');assert.equal(chosenOutput.outputLocation.row,'output');
        assert.equal(model.output.reviewStops[chosenOutput.outputLocation.index].kind,'source');
        const chosenRich=model.choiceCatalog.items.find(x=>x.layer==='rich');
        assert.equal(chosenRich.outputLocation?.basis,'exact-selected-stable-annotation');
        assert.equal(chosenRich.outputLocation.row,'output');
        assert.equal(model.output.reviewStops[chosenRich.outputLocation.index].kind,'rich');
        assert.equal(model.output.right.records.find(r=>r.ordinal===model.output.reviewStops[chosenRich.outputLocation.index].right).id,'review-note');
        // Original technical radio edits now retire the automatically
        // reopened faithful panel even though it was not manually opened
        // from the new technical page.
        const originalUI=runPage(p.webview.html,{webview:true});originalUI.radio('rich-0','left').change();
        const retirement=originalUI.messages.at(-1);assert.equal(retirement.type,'retireFidelityMerge');
        await p.webview.receive(retirement);assert.match(child.webview.html,/no longer current/);
        await child.webview.receive(request(model,model.choiceCatalog.items.find(x=>x.layer==='source'),'right'));assert.equal(pageData(p).webview.revision,next.webview.revision);
        assert.equal(f.saveDialogs.length,0);f.unchanged();assert.equal(f.panels.length,4);
    }));

    test('actual faithful host offers anonymous legacy slot choices and recomputes exact untouched source without ID promotion',()=>fixture(async f=>{
        const s='abc',old=t=>'<button class="note-button" type="button" data-message="'+Buffer.from(t).toString('base64')+'">N</button>',doc=(a,b)=>html(s,'a'+old(a)+'b'+old(b)+'c'),hs=[doc('B1','B2'),doc('L1','L2'),doc('R1','R2')];
        for(const [i,k] of sides.entries()){fs.writeFileSync(f.files[k].source.fsPath,s);fs.writeFileSync(f.files[k].html.fsPath,hs[i]);}
        const before=f.paths.map(x=>fs.readFileSync(x)),p=await f.open(),initial=pageData(p);
        assert.equal(initial.status,'needs-rich-choices');assert.equal(initial.richGroups.length,2);
        const ui=runPage(p.webview.html,{webview:true});assert.ok(ui.all().some(x=>x.textContent.includes('Exact legacy note payload slot')));
        ui.find('button','Open rich merge layout (experimental)').click();await p.webview.receive(ui.messages.at(-1));
        const decode=panel=>JSON.parse(panel.webview.html.match(/<script type="application\/json" id="fidelity-merge-data">([\s\S]*?)<\/script>/)[1]);
        const req=(m,item,choose)=>({type:'previewMergeChoice',binding:m.binding,revision:m.revision,reviewId:m.choiceReviewId,layer:'rich',id:item.id,choose});
        let child=f.panels.at(-1),model=decode(child);assert.equal(model.choiceCatalog.items.length,2);
        assert.ok(model.choiceCatalog.items[0].title.includes('Legacy anonymous note'));
        assert.ok(model.choiceCatalog.items.every(item=>item.location?.basis==='exact-anonymous-slot'));
        assert.equal(model.branches.weakPairs,0);
        for(const item of model.choiceCatalog.items){const stop=model.branches.reviewStops[item.location.index];assert.equal(stop.left,stop.right);assert.ok(Number.isSafeInteger(stop.left));}
        await child.webview.receive(req(model,model.choiceCatalog.items[0],'left'));
        child=f.panels.at(-1);model=decode(child);assert.equal(model.choiceProgress.rich.remaining,1);assert.ok(model.choiceCatalog.items.every(item=>item.location?.basis==='exact-anonymous-slot'));
        await child.webview.receive(req(model,model.choiceCatalog.items[1],'right'));
        const done=pageData(p);assert.equal(done.status,'verified-combined-preview');assert.equal(done.complete.source,s);assert.equal(done.complete.companion,doc('L1','R2'));
        assert.equal(done.outputAnnotationProvenance.summary.explicitChoices,2);assert.ok(done.explicitAnonymousNoteSlotEvidence);
        const finalModel=decode(f.panels.at(-1));assert.equal(finalModel.output.weakPairs,0);assert.equal(finalModel.output.reviewStops.length,2);assert.ok(finalModel.output.reviewStops.every(x=>x.left===x.right&&Number.isSafeInteger(x.left)));
        assert.ok(finalModel.choiceCatalog.items.every(x=>x.outputLocation?.basis==='exact-anonymous-slot'&&x.outputLocation.row==='output'));
        await f.panels.at(-1).webview.receive(req(finalModel,finalModel.choiceCatalog.items[0],'base'));
        const retained=decode(f.panels.at(-1));assert.equal(retained.choiceCatalog.items[0].outputState,'exact-ancestor-note-retained');
        assert.equal(retained.choiceCatalog.items[0].outputLocation,undefined);assert.equal(retained.output.reviewStops.length,1);
        assert.equal(retained.choiceCatalog.items[1].outputLocation.row,'output');

        assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);assert.equal(f.saveDialogs.length,0);
    }));

    test('experimental rich merge opens branches before choices and current verified output only after exact choices',()=>fixture(async f=>{
        const p=await f.open(),initial=pageData(p),ui=runPage(p.webview.html,{webview:true});
        const button=ui.find('button','Open rich merge layout (experimental)');assert.ok(button);
        assert.match(p.webview.html,/frame-src 'none'/);button.click();
        const req=ui.messages.at(-1);assert.deepEqual(req,{type:'openFidelityMerge',session:initial.webview.session,revision:initial.webview.revision});
        await p.webview.receive({...req,path:f.paths[0]});assert.equal(f.panels.length,1);
        await p.webview.receive({...req,revision:initial.webview.revision+1});assert.equal(f.panels.length,1);
        await p.webview.receive(req);assert.equal(f.panels.length,2);
        const child=f.panels.at(-1),decode=panel=>{
            const raw=panel.webview.html.match(/<script type="application\/json" id="fidelity-merge-data">([\s\S]*?)<\/script>/)[1];
            assert.ok(!raw.includes('<'));return JSON.parse(raw);
        };
        const model=decode(child);assert.ok(model.branches.verifiedCorrespondence);assert.equal(model.output,null);
        assert.equal(model.outputStatus,'awaiting-verified-preview');
        assert.ok(model.choiceProgress.source.remaining>0);assert.equal(model.choiceProgress.rich,null);assert.match(child.webview.html,/Rich choices appear after the current source choices are applied/);
        assert.match(child.webview.html,/script-src 'sha256-/);assert.doesNotMatch(child.webview.html,/unsafe-eval/);
        assert.equal(typeof child.webview.receive,'function');assert.deepEqual(child.options.localResourceRoots,[]);
        assert.ok(model.choiceAuthority&&model.choiceCatalog.items.length);
        const beforeUnsupported=pageData(p).webview.revision;await child.webview.receive({type:'confirmExport',binding:model.binding,revision:model.revision,approved:true});
        assert.equal(pageData(p).webview.revision,beforeUnsupported);assert.equal(f.saveDialogs.length,0);
        await p.webview.receive(message(initial,choose(initial,'source','left')));
        assert.match(child.webview.html,/no longer current/);
        const rich=pageData(p);await p.webview.receive(message(rich,choose(rich,'rich','right')));
        const d=pageData(p);assert.equal(d.status,'verified-combined-preview');
        const v=runPage(p.webview.html,{webview:true});v.find('button','Open rich merge layout (experimental)').click();
        await p.webview.receive(v.messages.at(-1));const merged=f.panels.at(-1),m=decode(merged);
        assert.equal(m.revision,d.webview.revision);assert.equal(m.outputStatus,'verified-layout');assert.ok(m.output.verifiedCorrespondence);
        assert.equal(m.output.right.sourceHash,d.complete.sourceSha256);assert.equal(m.output.right.companionHash,d.complete.companionSha256);
        assert.ok([...m.branches.reviewStops,...m.output.reviewStops].every(x=>typeof x.navigation?.label==='string'));assert.match(merged.webview.html,/Each row has its own source-ordered/);
        assert.equal(m.choiceProgress.source.remaining,0);assert.equal(m.choiceProgress.rich.remaining,0);assert.match(merged.webview.html,/Source choices: .*0 remaining/);
        assert.ok(m.output.right.records.some(x=>x.notePreview?.includes('PWNED')));
        assert.notEqual(m.binding,model.binding);f.unchanged();
        v.radio('rich-0','left').change();const retired=v.messages.at(-1);
        assert.equal(retired.type,'retireFidelityMerge');assert.ok(v.find('button','Open rich merge layout (experimental)').disabled);
        await p.webview.receive(retired);assert.match(merged.webview.html,/no longer current/);
        assert.doesNotMatch(merged.webview.html,/id="fidelity-merge-data"/);
        v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));
        const next=pageData(p);assert.notEqual(next.webview.revision,d.webview.revision);
        const count=f.panels.length;await p.webview.receive({...req,revision:d.webview.revision});assert.equal(f.panels.length,count);
        f.unchanged();
    }));
    test('native three-way source-aligned original and verified merged preview lanes bind exact choices and current revision',()=>fixture(async f=>{
        const p=await f.open(),initial=pageData(p),ui=runPage(p.webview.html,{webview:true});
        assert.ok(ui.find('button','Open original source-aligned previews'));assert.equal(ui.find('button','Open merged source-aligned preview'),undefined);
        ui.find('button','Open original source-aligned previews').click();
        const requests=ui.messages.filter(m=>m.type==='mergeRenderedLanePage');
        assert.deepEqual(requests.map(m=>m.side),['base','left','right']);
        for(const m of requests){
            await p.webview.receive(m);const r=p.webview.sent.at(-1);
            assert.equal(r.type,'mergeRenderedLaneResult');assert.equal(r.page.scope,m.side);
            assert.equal(r.page.rows.map(x=>x.text+x.eol).join(''),source[sides.indexOf(m.side)]);ui.hostMessage(r);
        }
        await p.webview.receive({...requests[0],side:'merged',requestId:99});
        assert.equal(p.webview.sent.at(-1).type,'mergeRenderedLaneError');assert.match(p.webview.sent.at(-1).message,/No verified pair/);
        await p.webview.receive(message(initial,choose(initial,'source','left')));
        const rich=pageData(p);await p.webview.receive(message(rich,choose(rich,'rich','right')));
        const d=pageData(p);assert.equal(d.status,'verified-combined-preview');
        const v=runPage(p.webview.html,{webview:true});v.find('button','Open merged source-aligned preview').click();
        const m=v.messages.at(-1);assert.equal(m.side,'merged');await p.webview.receive(m);
        const r=p.webview.sent.at(-1);assert.equal(r.type,'mergeRenderedLaneResult');
        assert.equal(r.page.sourceHash,d.complete.sourceSha256);assert.equal(r.page.companionHash,d.complete.companionSha256);
        assert.equal(r.page.rows.map(x=>x.text+x.eol).join(''),d.complete.source);
        assert.ok(r.page.records.some(x=>x.label===hostile));v.hostMessage(r);assert.equal(v.ctx.PWNED,undefined);
        const priorSent=p.webview.sent.length;
        await p.webview.receive({...m,path:'unselected',requestId:4});assert.equal(p.webview.sent.length,priorSent);
        v.radio('rich-0','left').change();const oldCount=v.messages.length;
        v.find('button','Show merged lines').click();assert.equal(v.messages.length,oldCount);
        v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));
        const next=pageData(p);assert.notEqual(next.webview.revision,d.webview.revision);
        const count=p.webview.sent.length;await p.webview.receive({...m,requestId:100});assert.equal(p.webview.sent.length,count);
        f.unchanged();
    }));

    test('faithful choice controls respect actual mixed order stages and reject dirty live original',()=>fixture(async f=>{
        const a='anchor_first_long_enough;',b='anchor_second_independent;',c='anchor_atomic_ordinary_long;',s=a+b+c;
        const old=note('old','ancestor'),lc=note('old','left change'),rc=note('old','right change'),l1=note('l1','L1'),l2=note('l2','L2'),r1=note('r1','R1'),r2=note('r2','R2');
        for(const side of ['base','left','right'])fs.writeFileSync(f.files[side].source.fsPath,s);
        fs.writeFileSync(f.files.base.html.fsPath,html(s,a+b+c+old));
        fs.writeFileSync(f.files.left.html.fsPath,html(s,a+l1+b+l2+c+lc));
        fs.writeFileSync(f.files.right.html.fsPath,html(s,a+r1+b+r2+c+rc));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open();let d=pageData(p);
        assert.equal(d.mixedStage,'order');const ui=runPage(p.webview.html,{webview:true});ui.find('button','Open rich merge layout (experimental)').click();await p.webview.receive(ui.messages.at(-1));
        const decode=panel=>JSON.parse(panel.webview.html.match(/<script type="application\/json" id="fidelity-merge-data">([\s\S]*?)<\/script>/)[1]);
        let child=f.panels.at(-1),model=decode(child);
        const action=(m,item,choose)=>({type:'previewMergeChoice',binding:m.binding,revision:m.revision,reviewId:m.choiceReviewId,layer:item.layer,id:item.id,choose});
        const chooseVisual=async(item,choose)=>{await child.webview.receive(action(model,item,choose));child=f.panels.at(-1);model=decode(child);d=pageData(p);};
        const order=model.choiceCatalog.items.filter(x=>/^multi-order-/.test(x.id));assert.equal(order.length,2);
        assert.ok(order[0].alternatives.some(x=>x.choose==='right-then-left'));assert.equal(model.choiceProgress.mixedStage,'order');
        await chooseVisual(order[0],'right-then-left');assert.equal(d.mixedStage,'order');
        await chooseVisual(model.choiceCatalog.items.find(x=>x.id===order[1].id),'left');assert.equal(d.mixedStage,'atomic');
        let atomic=model.choiceCatalog.items.find(x=>/^mixed-atomic-/.test(x.id));const prior=atomic.id;
        await chooseVisual(atomic,'left');assert.equal(d.status,'verified-combined-preview');assert.equal(d.complete.companion,html(s,a+r1+l1+b+l2+c+lc));
        await chooseVisual(model.choiceCatalog.items.find(x=>x.id===order[0].id),'right');assert.equal(d.mixedStage,'atomic');assert.equal(model.output,null);
        atomic=model.choiceCatalog.items.find(x=>/^mixed-atomic-/.test(x.id));assert.notEqual(atomic.id,prior);assert.equal(atomic.current,null);
        const rev=d.webview.revision;await child.webview.receive(action(model,{layer:'rich',id:prior},'left'));assert.equal(pageData(p).webview.revision,rev);
        await chooseVisual(atomic,'right');assert.equal(d.status,'verified-combined-preview');assert.equal(d.complete.companion,html(s,a+r1+b+l2+c+rc));
        const actual=d.webview.revision,oldModel=model;f.documents.push({uri:f.files.right.source,isDirty:true});
        await child.webview.receive(action(oldModel,model.choiceCatalog.items.find(x=>x.id===order[0].id),'left'));
        assert.equal(pageData(p).webview.revision,actual);assert.match(child.webview.html,/no longer current/);
        assert.equal(f.saveDialogs.length,0);assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('native mixed-order webview reveals ordinary choices, invalidates stale stage on order change and verifies separate receipt',()=>fixture(async f=>{
        const a='first_anchor_and_code_segment_far_enough;',b='second_separate_code_segment_abcdefgh;',c='third_stable_ordinary_annotation_abcdefgh;',s=a+b+c;
        const old=note('old','ancestor'),lc=note('old','left change'),rc=note('old','right change'),l1=note('l1','L1'),l2=note('l2','L2'),r1=note('r1','R1'),r2=note('r2','R2');
        for(const side of ['base','left','right'])fs.writeFileSync(f.files[side].source.fsPath,s);
        fs.writeFileSync(f.files.base.html.fsPath,html(s,a+b+c+old));
        fs.writeFileSync(f.files.left.html.fsPath,html(s,a+l1+b+l2+c+lc));
        fs.writeFileSync(f.files.right.html.fsPath,html(s,a+r1+b+r2+c+rc));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open();let d=pageData(p);
        assert.equal(d.mixedStage,'order');assert.equal(d.richGroups.length,2);
        let u=runPage(p.webview.html,{webview:true});u.radio('rich-0','right-then-left').change();u.radio('rich-1','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        d=pageData(p);assert.equal(d.mixedStage,'atomic');assert.equal(d.richGroups.length,3);const stageId=d.richGroups.at(-1).id;
        u=runPage(p.webview.html,{webview:true});u.radio('rich-2','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        d=pageData(p);assert.equal(d.status,'verified-combined-preview');assert.equal(d.complete.companion,html(s,a+r1+l1+b+l2+c+lc));
        const forged=JSON.parse(JSON.stringify(d.choicesTemplate));forged.rich.choices[0].choose='right';
        await p.webview.receive(message(d,forged));assert.equal(pageData(p).webview.revision,d.webview.revision);
        u=runPage(p.webview.html,{webview:true});u.radio('rich-0','right').change();u.find('button','Apply choices to preview').click();const reset=u.messages.at(-1);assert.equal(reset.choices.rich.choices.length,2);await p.webview.receive(reset);
        d=pageData(p);assert.equal(d.mixedStage,'atomic');assert.equal(d.richGroups.at(-1).choose,null);assert.notEqual(d.richGroups.at(-1).id,stageId);
        u=runPage(p.webview.html,{webview:true});u.radio('rich-2','right').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        d=pageData(p);assert.equal(d.status,'verified-combined-preview');assert.equal(d.complete.companion,html(s,a+r1+b+l2+c+rc));
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});const approved=pageData(p);
        assert.match(approved.approvalTemplate.explicitMixedOrderAtomicEvidenceSha256,/^[a-f0-9]{64}$/);
        f.setExportApproval(true);await p.webview.receive({type:'confirmExport',session:approved.webview.session,revision:approved.webview.revision,approved:true});
        const done=pageData(p).webview.exported;const receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.equal(receipt.explicitMixedOrderAtomicEvidence.evidenceSha256,approved.approvalTemplate.explicitMixedOrderAtomicEvidenceSha256);
        assert.deepEqual(receipt.explicitOrderedAdditionEvidence.decisions.map(x=>x.selectedOrder),[['r1'],['l2']]);
        assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native visual independent ordering groups preserve distinct choices and exact output, bind receipt',()=>fixture(async f=>{
        const r1=note('r1','right first'),r2=note('r2','right second'),l1=note('l1','left first'),l2=note('l2','left second');
        fs.writeFileSync(f.files.base.html.fsPath,html(source[0],source[0]));
        fs.writeFileSync(f.files.left.html.fsPath,html(source[1],'x=3;'+l1+'y=2;'+l2));
        fs.writeFileSync(f.files.right.html.fsPath,html(source[2],'x=4;'+r1+'y=5;'+r2));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open(),initial=pageData(p);
        await p.webview.receive(message(initial,choose(initial,'source','left')));let d=pageData(p);
        assert.equal(d.status,'needs-rich-choices');assert.equal(d.richGroups.length,2);
        const u=runPage(p.webview.html,{webview:true});u.radio('rich-0','right-then-left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        d=pageData(p);assert.equal(d.status,'needs-rich-choices');const v=runPage(p.webview.html,{webview:true});
        v.radio('rich-1','left').change();v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));
        d=pageData(p);assert.equal(d.status,'verified-combined-preview');assert.equal(d.complete.source,'x=3;y=5;');
        assert.equal(d.complete.companion,html('x=3;y=5;','x=3;'+r1+l1+'y=5;'+l2));assert.deepEqual(d.explicitOrderedAdditionDecisions.map(x=>x.selectedOrder),[['r1','l1'],['l2']]);
        // Native host rejects a swapped group manifest even if each value is valid.
        await p.webview.receive(message(d,{...d.choicesTemplate,rich:{...d.choicesTemplate.rich,choices:[...d.choicesTemplate.rich.choices].reverse()}}));assert.equal(pageData(p).webview.revision,d.webview.revision);
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});const a=pageData(p);
        assert.match(a.approvalTemplate.explicitOrderedAdditionEvidenceSha256,/^[a-f0-9]{64}$/);f.setExportApproval(true);await p.webview.receive({type:'confirmExport',session:a.webview.session,revision:a.webview.revision,approved:true});
        const done=pageData(p).webview.exported,receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.deepEqual(receipt.explicitOrderedAdditionEvidence.decisions.map(x=>x.selectedOrder),[['r1','l1'],['l2']]);assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native merge webview selects explicit order of two independent added notes, original inputs and order proof remain exact',()=>fixture(async f=>{
        fs.writeFileSync(f.files.base.html.fsPath,html(source[0],source[0]));
        fs.writeFileSync(f.files.left.html.fsPath,html(source[1],source[1]+note('left-new','L')));
        fs.writeFileSync(f.files.right.html.fsPath,html(source[2],source[2]+note('right-new','R')));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open(),initial=pageData(p);
        await p.webview.receive(message(initial,choose(initial,'source','left')));const d=pageData(p);
        assert.equal(d.status,'needs-rich-choices');const u=runPage(p.webview.html,{webview:true});assert.ok(u.find('legend','Independent new annotations · explicit order'));
        u.radio('rich-0','right-then-left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        const result=pageData(p);assert.equal(result.status,'verified-combined-preview');assert.equal(result.complete.source,'x=3;y=5;');
        assert.equal(result.complete.companion,html('x=3;y=5;','x=3;y=5;'+note('right-new','R')+note('left-new','L')));
        assert.deepEqual(result.explicitOrderedAdditionDecision.selectedOrder,['right-new','left-new']);
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:result.webview.session,revision:result.webview.revision});const a=pageData(p);
        assert.match(a.approvalTemplate.explicitOrderedAdditionEvidenceSha256,/^[0-9a-f]{64}$/);assert.equal(fs.existsSync(a.approvalTemplate.directory),false);
        f.setExportApproval(true);await p.webview.receive({type:'confirmExport',session:a.webview.session,revision:a.webview.revision,approved:true});
        const done=pageData(p).webview.exported,receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.deepEqual(receipt.explicitOrderedAdditionEvidence.decision.selectedOrder,['right-new','left-new']);
        assert.equal(fs.readFileSync(path.join(done.directory,done.companionName),'utf8'),result.complete.companion);assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native host refuses both-order choice for normal existing payload conflicts',()=>fixture(async f=>{
        const p=await f.open(),initial=pageData(p);await p.webview.receive(message(initial,choose(initial,'source','left')));const d=pageData(p);
        await p.webview.receive(message(d,choose(d,'rich','left-then-right')));assert.equal(pageData(p).webview.revision,d.webview.revision);
        assert.match(p.webview.sent.at(-1).message,/choice|verified/i);f.unchanged();
    }));
    test('native merge visual same-ID competing new payload requires explicit keep or ancestor omit before isolated export',()=>fixture(async f=>{
        fs.writeFileSync(f.files.base.html.fsPath,html(source[0],source[0]));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open(),initial=pageData(p);
        await p.webview.receive(message(initial,choose(initial,'source','left')));let d=pageData(p);
        assert.equal(d.status,'needs-rich-choices');const u=runPage(p.webview.html,{webview:true});assert.ok(u.find('pre','No annotation in the ancestor.'));
        u.radio('rich-0','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));d=pageData(p);
        assert.equal(d.status,'verified-combined-preview');assert.equal(d.outputAnnotationProvenance.records[0].origin.side,'left');
        const v=runPage(p.webview.html,{webview:true});assert.ok(v.find('p','review-note · retain · left branch'));
        v.radio('rich-0','base').change();v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));d=pageData(p);
        assert.equal(d.complete.source,'x=3;y=5;');assert.equal(d.complete.companion,html('x=3;y=5;','x=3;y=5;'));assert.equal(d.outputAnnotationProvenance.summary.annotations,0);
        const w=runPage(p.webview.html,{webview:true});assert.ok(w.find('p','review-note · omit · base branch'));
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});const a=pageData(p);
        assert.match(a.approvalTemplate.explicitAdditionEvidenceSha256,/^[0-9a-f]{64}$/);assert.equal(fs.existsSync(a.approvalTemplate.directory),false);
        f.setExportApproval(true);await p.webview.receive({type:'confirmExport',session:a.webview.session,revision:a.webview.revision,approved:true});
        const done=pageData(p).webview.exported,receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.equal(receipt.explicitAdditionEvidence.decisions[0].recordId,'review-note');assert.equal(receipt.explicitAdditionEvidence.decisions[0].outcome,'omit');
        assert.equal(fs.readFileSync(path.join(done.directory,done.companionName),'utf8'),d.complete.companion);assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native merge webview explicitly chooses deleted annotation and verifies new-only approval/receipt without original writes',()=>fixture(async f=>{
        fs.writeFileSync(f.files.right.html.fsPath,html(source[2],source[2]));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open(),initial=pageData(p);
        await p.webview.receive(message(initial,choose(initial,'source','left')));const d=pageData(p);
        assert.equal(d.status,'needs-rich-choices');const u=runPage(p.webview.html,{webview:true});assert.ok(u.find('pre','Annotation deleted in this branch.'));
        u.radio('rich-0','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        let keep=pageData(p);assert.equal(keep.status,'verified-combined-preview');assert.equal(keep.outputAnnotationProvenance.records[0].origin.side,'left');
        const v=runPage(p.webview.html,{webview:true});assert.ok(v.find('p','review-note · retain · left branch'));
        v.radio('rich-0','right').change();v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));
        const result=pageData(p);assert.equal(result.status,'verified-combined-preview');assert.equal(result.complete.source,'x=3;y=5;');
        assert.equal(result.complete.companion,html('x=3;y=5;','x=3;y=5;'));assert.equal(result.outputAnnotationProvenance.summary.annotations,0);
        const z=runPage(p.webview.html,{webview:true});assert.ok(z.find('p','review-note · delete · right branch'));
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:result.webview.session,revision:result.webview.revision});const a=pageData(p);
        assert.match(a.approvalTemplate.explicitDeletionEvidenceSha256,/^[0-9a-f]{64}$/);assert.equal(fs.existsSync(a.approvalTemplate.directory),false);
        await p.webview.receive({type:'confirmExport',session:a.webview.session,revision:a.webview.revision,approved:true});assert.equal(fs.existsSync(a.approvalTemplate.directory),false);
        f.setExportApproval(true);await p.webview.receive({type:'confirmExport',session:a.webview.session,revision:a.webview.revision,approved:true});
        const done=pageData(p).webview.exported,receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.equal(receipt.explicitDeletionEvidence.decisions[0].recordId,'review-note');assert.equal(receipt.explicitDeletionEvidence.decisions[0].outcome,'delete');
        assert.equal(fs.readFileSync(path.join(done.directory,done.companionName),'utf8'),result.complete.companion);assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('actual registered visual merge command selects six explicit local files and opens isolated read-only webview',()=>fixture(async f=>{
        const p=await f.open(),d=pageData(p);
        assert.equal(f.dialogs.length,6);assert.ok(f.dialogs.every(x=>x.canSelectFiles&&!x.canSelectMany&&!x.canSelectFolders));
        assert.equal(p.type,'spectralweb.mergeReview');assert.deepEqual(p.options.localResourceRoots,[]);assert.equal(p.options.enableCommandUris,false);
        assert.equal(d.status,'needs-source-choices');assert.equal(d.webview.revision,1);
        assert.equal(d.webview.branches.right.sourcePreview,source[2]);
        assert.deepEqual(d.webview.sourceDiffs.right.hunks.map(h=>[h.before.preview,h.after.preview]),[['1','4'],['2','5']]);assert.equal(d.webview.branches.right.richItems[0].notePreview,hostile);
        assert.ok(!unpack(p.webview.html).raw.includes('<'));assert.equal(d.approvalTemplate,null);
        assert.ok(p.webview.html.includes("connect-src 'none'"));f.unchanged();
    }));
    test('actual host + authored webview VM apply source then rich choice, exact inert preview, no original writes',()=>fixture(async f=>{
        const p=await f.open(),first=pageData(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(u.messages[0].type,'checkInputs');await p.webview.receive(u.messages[0]);u.hostMessage(p.webview.sent.at(-1));
        assert.ok(u.find('h2','Input source and rich-layer overview'));
        u.radio('source-0','left').change();u.find('button','Apply choices to preview').click();
        assert.equal(u.messages.at(-1).type,'applyChoices');await p.webview.receive(u.messages.at(-1));
        const second=pageData(p);assert.equal(second.status,'needs-rich-choices');assert.equal(second.webview.revision,2);
        assert.equal(second.sourceCandidate,'x=3;y=5;');assert.equal(second.webview.session,first.webview.session);
        const v=runPage(p.webview.html,{webview:true});v.radio('rich-0','right').change();v.find('button','Apply choices to preview').click();
        await p.webview.receive(v.messages.at(-1));const third=pageData(p);
        assert.equal(third.status,'verified-combined-preview');assert.equal(third.webview.revision,3);
        assert.equal(third.complete.source,'x=3;y=5;');assert.equal(third.complete.companion,html('x=3;y=5;','x=3;y=5;'+note('review-note',hostile)));
        assert.equal(third.outputAnnotationProvenance.records[0].origin.side,'right');
        assert.equal(third.webview.output.sourceSha256,third.complete.sourceSha256);assert.equal(third.webview.output.richItems[0].notePreview,hostile);
        const w=runPage(p.webview.html,{webview:true});assert.equal(w.ctx.PWNED,undefined);
        assert.ok(w.find('h2','Verified exact output'));assert.equal(w.find('button','Download approval.json'),undefined);
        await p.webview.receive(u.messages.at(-1));assert.equal(pageData(p).webview.revision,3);f.unchanged();
    }));
    test('actual merge webview renders typed static SVG thumbnails in overview and conflicting rich choices, never active SVG',()=>fixture(async f=>{
        const diagram=w=>'<svg id="diagram" viewBox="0 0 80 40" width="80" height="40" style="display:block;width:100%;height:auto"><rect width="'+w+'" height="20" fill="#abc"/><text x="2" y="30" style="font:700 12px Consolas,monospace;fill:#122f32;white-space:pre">&lt;safe&gt;</text></svg>';
        const active='<svg id="active" viewBox="0 0 10 10"><rect width="2" onload="globalThis.PWNED=1"/></svg>';
        for(const [i,side] of sides.entries())fs.writeFileSync(f.files[side].html.fsPath,html(source[i],source[i]+note('review-note',['base','left',hostile][i])+diagram(20+i)+active));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open(),d=pageData(p);
        assert.ok(d.webview.branches.base.richItems.find(x=>x.id==='diagram').thumbnail.state==='static');
        assert.equal(d.webview.branches.base.richItems.find(x=>x.id==='active').thumbnail.state,'unavailable');
        const u=runPage(p.webview.html,{webview:true});
        assert.equal(u.all().filter(x=>x.tagName==='svg').length,6);
        assert.ok(u.all().filter(x=>x.tagName==='svg').every(x=>!x.outerHTML.includes('onload')&&x.outerHTML.includes('&lt;safe&gt;')));
        assert.equal(u.ctx.PWNED,undefined);
        u.radio('source-0','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        const next=pageData(p);assert.equal(next.status,'needs-rich-choices');
        const v=runPage(p.webview.html,{webview:true});
        const rendered=v.all().filter(x=>x.tagName==='svg');
        assert.equal(rendered.length,9);assert.equal(new Set(rendered.map(x=>x.attrs.find(a=>a[0]==='id')[1])).size,9);
        assert.equal(v.ctx.PWNED,undefined);
        next.richGroups.forEach((g,i)=>v.radio('rich-'+i,'right').change());
        v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));
        const final=pageData(p),z=runPage(p.webview.html,{webview:true});
        assert.equal(final.status,'verified-combined-preview');assert.equal(final.webview.output.diagramThumbnails,1);
        assert.equal(final.webview.output.richItems.find(x=>x.id==='diagram').thumbnail.state,'static');
        assert.equal(final.webview.output.richItems.find(x=>x.id==='active').thumbnail.state,'unavailable');
        assert.ok(z.find('h3','Verified merged source and rich overview'));
        assert.equal(z.ctx.PWNED,undefined);assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('native three-way styled review shows ancestor text/style choices, exact selected output, searchable provenance and guarded export',()=>fixture(async f=>{
        const {prepareStyledText}=require('../lib/sipStyledText');
        const literal=['  Existing invariant <b> & 🦉  \nBase rationale.','  Existing invariant <b> & 🦉  \nBase rationale.',
            '  New invariant <script> & 🦉  \n<img onerror="globalThis.PWNED=1">'];
        const styles=[{}, {bold:true,underline:true}, {}];
        const cards=literal.map((text,i)=>prepareStyledText({kind:'styled-text',text,style:styles[i]},'stable-explanation').markup);
        const independent=prepareStyledText({kind:'styled-text',text:'Independent base'},'other-explanation').markup;
        const changed=prepareStyledText({kind:'styled-text',text:'Independent right update',style:{italic:true}},'other-explanation').markup;
        for(const [i,side] of sides.entries())fs.writeFileSync(f.files[side].html.fsPath,html(source[i],source[i]+cards[i]+(i===2?changed:independent)));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open(),d=pageData(p),u=runPage(p.webview.html,{webview:true});
        assert.ok(d.webview.branches.right.richItems.find(x=>x.id==='stable-explanation').styledExplanation);
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===literal[2]));
        const branchSearch=u.all().find(x=>x.type==='search'&&x['aria-label']==='Search Right branch annotations');
        assert.ok(branchSearch);branchSearch.value='New invariant';branchSearch.events.input();
        assert.ok(u.find('p','1 of 2 displayed annotations match search. '));
        branchSearch.value='absent';branchSearch.events.input();
        assert.ok(u.find('p','0 of 2 displayed annotations match search. '));
        assert.equal(u.ctx.PWNED,undefined);assert.ok(!unpack(p.webview.html).raw.includes('<'));
        u.radio('source-0','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        const r=pageData(p),v=runPage(p.webview.html,{webview:true});
        assert.equal(r.status,'needs-rich-choices');assert.equal(r.richGroups.length,1);
        assert.equal(r.richGroups[0].recordId,'stable-explanation');
        for(const [i,side] of sides.entries())assert.equal(r.richGroups[0].alternatives[side].styledExplanation.text,literal[i]);
        const choice=v.all().find(x=>x.tagName==='fieldset'&&x.children[0].textContent==='Annotation stable-explanation');
        assert.ok(choice);
        const flatten=n=>[n,...n.children.flatMap(flatten)];
        assert.ok(flatten(choice).some(x=>x.tagName==='p'&&x.textContent==='Compared with ancestor: literal text unchanged · style changed: bold, underline'));
        assert.ok(flatten(choice).some(x=>x.tagName==='p'&&x.textContent==='Compared with ancestor: literal text changed · style unchanged'));
        assert.ok(flatten(choice).some(x=>x.tagName==='pre'&&x.textContent===literal[2]));
        assert.ok(flatten(choice).some(x=>x.tagName==='svg'));
        assert.equal(v.ctx.PWNED,undefined);assert.equal(v.all().filter(x=>x.tagName==='img').length,0);
        v.radio('rich-0','right').change();v.find('button','Apply choices to preview').click();await p.webview.receive(v.messages.at(-1));
        const final=pageData(p),w=runPage(p.webview.html,{webview:true});
        const expectedSource='x=3;y=5;',expectedCompanion=html(expectedSource,expectedSource+cards[2]+changed);
        assert.equal(final.status,'verified-combined-preview');assert.equal(final.complete.source,expectedSource);
        assert.equal(final.complete.companion,expectedCompanion);
        const selected=final.outputAnnotationProvenance.records.find(x=>x.id==='stable-explanation');
        assert.equal(selected.styledExplanation.text,literal[2]);assert.equal(selected.origin.side,'right');
        assert.equal(selected.origin.rule,'explicit-rich-choice');
        const contextRecord=final.annotationContext.branches.right.records.find(x=>x.id==='stable-explanation');
        assert.equal(contextRecord.styledExplanation.text,literal[2]);assert.equal(contextRecord.payloadUnchanged,true);
        const contextSection=w.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Explanation context after source choices');
        assert.ok(flatten(contextSection).some(n=>n.tagName==='pre'&&n.textContent===literal[2]));
        const output=final.webview.output.richItems.find(x=>x.id==='stable-explanation');
        assert.equal(output.styledExplanation.text,literal[2]);assert.equal(output.thumbnail.state,'static');
        assert.ok(w.find('h3','Verified merged source and rich overview'));
        const provenance=w.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Annotations in the verified output');
        const rows=provenance.children.filter(x=>x.className==='decision');
        assert.ok(rows.some(row=>flatten(row).some(n=>n.tagName==='pre'&&n.textContent===literal[2])));
        const search=w.all().find(x=>x.type==='search'&&x['aria-label']==='Search output annotations'),filter=w.all().find(x=>x.tagName==='select'&&x['aria-label']==='Filter output annotations');
        filter.value='all';filter.change();search.value='New invariant';search.events.input();
        assert.equal(rows.filter(x=>!x.hidden).length,1);
        search.value='not in any explanation';search.events.input();assert.equal(rows.filter(x=>!x.hidden).length,0);
        assert.equal(w.ctx.PWNED,undefined);assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
        const originalNames=fs.readdirSync(f.dir);
        f.queue.push([f.uri(f.dir)]);w.find('button','Prepare export to new folder').click();await p.webview.receive(w.messages.at(-1));
        const prepared=pageData(p),approval=prepared.approvalTemplate;
        assert.deepEqual(fs.readdirSync(f.dir),originalNames);assert.ok(!fs.existsSync(approval.directory));
        const a=runPage(p.webview.html,{webview:true});const box=a.all().find(x=>x.type==='checkbox');
        assert.equal(a.find('button','Export verified pair').disabled,true);
        box.checked=true;box.change();f.setExportApproval(true);a.find('button','Export verified pair').click();
        await p.webview.receive(a.messages.at(-1));assert.equal(fs.readFileSync(path.join(approval.directory,approval.sourceName),'utf8'),expectedSource);
        assert.equal(fs.readFileSync(path.join(approval.directory,approval.companionName),'utf8'),expectedCompanion);
        const receipt=JSON.parse(fs.readFileSync(path.join(approval.directory,'spectral-merge-receipt.json'),'utf8'));
        assert.equal(receipt.annotationProvenanceSha256,final.outputAnnotationProvenance.evidenceSha256);
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('native decision data transmits only bounded prioritized records while retaining all conflict choices and honest omitted count',()=>fixture(async f=>{
        const {prepareStyledText}=require('../lib/sipStyledText'),card=i=>prepareStyledText({kind:'styled-text',text:['Base','Left','Right'][i]},'last-conflict').markup;
        const notes=i=>Array.from({length:89},(_,n)=>note('n'+n,(i===1?'Updated ':'Original ')+n)).join('');
        for(const [i,side] of sides.entries()){
            fs.writeFileSync(f.files[side].source.fsPath,'x');
            fs.writeFileSync(f.files[side].html.fsPath,html('x','x'+notes(i)+card(i)));
        }
        const before=f.paths.map(p=>fs.readFileSync(p)),panel=await f.open(),d=pageData(panel);
        assert.equal(d.status,'needs-rich-choices');assert.equal(d.richDecisionsTotal,90);assert.equal(d.richDecisions.length,80);
        assert.equal(d.richDecisions[0].status,'conflict');assert.equal(d.richDecisions[0].base.id,'last-conflict');
        assert.equal(d.richGroups.length,1);assert.equal(d.richGroups[0].recordId,'last-conflict');
        const u=runPage(panel.webview.html,{webview:true});assert.ok(u.find('summary','90 classified rich decisions'));
        assert.ok(u.find('p','10 lower-priority records omitted from this bounded visual list.'));
        u.radio('rich-0','right').change();u.find('button','Apply choices to preview').click();await panel.webview.receive(u.messages.at(-1));
        const final=pageData(panel);
        assert.equal(final.status,'verified-combined-preview');assert.equal(final.complete.companion,html('x','x'+notes(1)+card(2)));
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('review note remains visible against changed reviewed code; independent far diagram shift is not a freshness claim',()=>fixture(async f=>{
        const base='threshold=10;\nreviewed();\nstep();\nother();\nfinish();',left=base.replace('10','120');
        const reviewed='Reviewed assuming threshold = 10. Recheck after a change. <b>';
        const diagram=w=>'<svg id="far-diagram" viewBox="0 0 100 20"><rect width="'+w+'" height="10"/></svg>';
        const S=[base,left,base],H=S.map((s,i)=>html(s,s.replace(/\n/g,'<br>').replace('reviewed();','reviewed();'+note('reviewed-assumption',reviewed)).replace('finish();','finish();'+diagram(i===2?40:20))));
        for(const [i,side] of sides.entries()){fs.writeFileSync(f.files[side].source.fsPath,S[i]);fs.writeFileSync(f.files[side].html.fsPath,H[i]);}
        const before=f.paths.map(p=>fs.readFileSync(p)),panel=await f.open(),d=pageData(panel);
        assert.equal(d.status,'verified-combined-preview',d.reason);
        const right=d.annotationContext.branches.right.records,near=right.find(r=>r.id==='reviewed-assumption'),far=right.find(r=>r.id==='far-diagram');
        assert.equal(near.status,'context-changed');assert.equal(near.notePreview,reviewed);assert.equal(near.payloadUnchanged,true);
        assert.match(near.before.preview,/threshold=10;/);assert.match(near.after.preview,/threshold=120;/);
        assert.equal(far.status,'shift-only');assert.equal(far.before.sha256,far.after.sha256);
        assert.equal(d.complete.source,left);assert.equal(d.complete.companion,html(left,left.replace(/\n/g,'<br>').replace('reviewed();','reviewed();'+note('reviewed-assumption',reviewed)).replace('finish();','finish();'+diagram(40))));
        const u=runPage(panel.webview.html,{webview:true}),section=u.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Explanation context after source choices');
        const flatten=n=>[n,...n.children.flatMap(flatten)];
        assert.ok(flatten(section).some(n=>n.tagName==='pre'&&n.textContent===reviewed));
        assert.ok(flatten(section).some(n=>n.tagName==='h3'&&n.textContent.includes('reviewed-assumption · Review nearby code change')));
        assert.ok(flatten(section).some(n=>n.tagName==='h3'&&n.textContent.includes('far-diagram · Position shifted; checked neighbourhood unchanged')));
        assert.ok(flatten(section).some(n=>n.tagName==='p'&&n.textContent.includes('not a review attestation')));
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('overflow-sensitive previously reviewed note and independent diagram addition compose, with alternative-context risk retained',()=>fixture(async f=>{
        const base='int mid = lo + (hi - lo) / 2;\nint selected = mid;\nint audit = 0;\nint padding = 0;\nint callerLo = 0;\nint callerHi = 100;';
        const left=base.replace('lo + (hi - lo) / 2','(lo + hi) / 2');
        const reviewed='Reviewed at base: avoids lo + hi overflow for nonnegative array indices.';
        const diagram='<svg id="added-far-diagram" viewBox="0 0 100 20"><rect width="40" height="10"/></svg>';
        const layer=(s,extra)=>html(s,s.replace(/\n/g,'<br>').replace(';',';'+note('reviewed-midpoint',reviewed))+(extra?diagram:''));
        const S=[base,left,base],H=S.map((s,i)=>layer(s,i===2));
        for(const [i,side] of sides.entries()){fs.writeFileSync(f.files[side].source.fsPath,S[i]);fs.writeFileSync(f.files[side].html.fsPath,H[i]);}
        const before=f.paths.map(p=>fs.readFileSync(p)),panel=await f.open(),d=pageData(panel),u=runPage(panel.webview.html,{webview:true});
        assert.equal(d.status,'verified-combined-preview',d.reason);assert.equal(d.complete.source,left);assert.equal(d.complete.companion,layer(left,true));
        const right=d.annotationContext.branches.right.records;
        assert.equal(right.find(x=>x.id==='reviewed-midpoint').status,'context-changed');
        assert.match(right.find(x=>x.id==='reviewed-midpoint').before.preview,/lo \+ \(hi - lo\) \/ 2/);
        assert.match(right.find(x=>x.id==='reviewed-midpoint').after.preview,/\(lo \+ hi\) \/ 2/);
        assert.equal(right.find(x=>x.id==='added-far-diagram').status,'shift-only');
        const n=d.outputAnnotationProvenance.records.find(x=>x.id==='reviewed-midpoint'),diagramProof=d.outputAnnotationProvenance.records.find(x=>x.id==='added-far-diagram');
        assert.equal(n.notePreview,reviewed);assert.equal(n.status,'source-unchanged');assert.equal(n.alternativeContextRisk,true);
        assert.ok(n.compatible.some(x=>x.side==='base'&&x.changedContext===1));
        assert.equal(diagramProof.origin.side,'right');assert.equal(diagramProof.status,'shift-only');
        const prov=u.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Annotations in the verified output');
        const flatten=n=>[n,...n.children.flatMap(flatten)],row=prov.children.find(x=>x.className==='decision'&&x.children[0].textContent.includes('reviewed-midpoint'));
        assert.ok(!row.hidden,'alternative context risk stays in default review filter even when carrier source matches');
        assert.ok(row.children[0].textContent.includes('Review compatible source context (selected branch: Branch source unchanged)'));
        assert.ok(flatten(row).some(x=>x.tagName==='pre'&&x.textContent===reviewed));
        assert.ok(flatten(row).some(x=>x.tagName==='p'&&x.textContent.includes('Another compatible version has changed or uncertain context')));
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('actual merge output renders safe re-encoded embedded PNG preview, original markup unchanged',()=>fixture(async f=>{
        const {img,png}=require('./review-png-thumbnail-tests'),picture=img(png());
        for(const [i,side] of sides.entries())fs.writeFileSync(f.files[side].html.fsPath,html(source[i],source[i]+note('review-note',['base','left',hostile][i])+picture));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open();
        let d=pageData(p);assert.equal(d.webview.branches.base.rasterThumbnails,1);
        await p.webview.receive(message(d,choose(d,'source','left')));d=pageData(p);
        await p.webview.receive(message(d,choose(d,'rich','right')));d=pageData(p);
        assert.equal(d.status,'verified-combined-preview');assert.equal(d.webview.output.rasterThumbnails,1);assert.equal(d.complete.companion,html('x=3;y=5;','x=3;y=5;'+note('review-note',hostile)+picture));
        const u=runPage(p.webview.html,{webview:true});assert.equal(u.all().filter(x=>x.tagName==='img').length,7);
        assert.ok(u.all().filter(x=>x.tagName==='img').every(x=>x.src.startsWith('data:image/png;base64,')));
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('actual competing merge attachments compare inert decoded byte evidence without opening any payload',()=>fixture(async f=>{
        const a=(name,data)=>'<a class="spectral-attachment" id="attachment-demo" download="'+name+'" href="data:application/octet-stream;base64,'+data+'">file</a>';
        for(const [i,side] of sides.entries())fs.writeFileSync(f.files[side].html.fsPath,html(source[i],source[i]+note('review-note',['base','left',hostile][i])+a(['base.bin','left.bin','right.bin'][i],['AAE=','AAE=','AgM='][i])));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open();let d=pageData(p);
        await p.webview.receive(message(d,choose(d,'source','left')));d=pageData(p);
        const u=runPage(p.webview.html,{webview:true});assert.ok(u.all().some(x=>x.tagName==='h4'&&x.textContent==='Left / right embedded payload'));
        assert.ok(u.all().some(x=>x.tagName==='p'&&/Embedded payload bytes changed/.test(x.textContent)));
        assert.equal(u.all().filter(x=>x.tagName==='a'||x.tagName==='video').length,0);
        await p.webview.receive(message(d,choose(d,'rich','right')));d=pageData(p);
        assert.equal(d.status,'verified-combined-preview');
        const selected=d.webview.output.richItems.find(x=>x.id==='attachment-demo');
        assert.equal(selected.embeddedPayload.downloadName,'right.bin');assert.equal(selected.embeddedPayload.bytes,2);
        assert.ok(d.complete.companion.includes('download="right.bin"'));
        const out=runPage(p.webview.html,{webview:true});assert.ok(out.all().some(x=>x.tagName==='p'&&x.textContent==='Stored download name "right.bin"'));
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('actual merge competing audio alternatives show bounded pairwise sample evidence without modifying originals',()=>fixture(async f=>{
        const {wav,payload}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav');
        const make=value=>{const b=wav({frames:80});b.writeInt16LE(value,44);return prepareInlineWav(payload(b,'audio'),'audio').markup;};
        for(const [i,side] of sides.entries())fs.writeFileSync(f.files[side].html.fsPath,html(source[i],source[i]+note('review-note',['base','left',hostile][i])+make([100,500,1000][i])));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open();let d=pageData(p);
        await p.webview.receive(message(d,choose(d,'source','left')));d=pageData(p);
        const u=runPage(p.webview.html,{webview:true});assert.ok(u.all().some(x=>x.tagName==='h4'&&x.textContent==='Left / right audio evidence'));
        assert.ok(u.all().some(x=>x.tagName==='p'&&/1 of 80 time-aligned PCM samples differ/.test(x.textContent)));
        assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('actual merge branch and selected output expose only verified local PCM waveform/playback and unchanged original markup',()=>fixture(async f=>{
        const {wav,payload}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav'),clip=prepareInlineWav(payload(wav({frames:80})),'audio').markup;
        for(const [i,side] of sides.entries())fs.writeFileSync(f.files[side].html.fsPath,html(source[i],source[i]+note('review-note',['base','left',hostile][i])+clip));
        const before=f.paths.map(p=>fs.readFileSync(p)),p=await f.open();let d=pageData(p);
        assert.equal(d.webview.branches.base.audioPreviews,1);
        await p.webview.receive(message(d,choose(d,'source','left')));d=pageData(p);
        await p.webview.receive(message(d,choose(d,'rich','right')));d=pageData(p);
        assert.equal(d.status,'verified-combined-preview');assert.equal(d.webview.output.audioPreviews,1);
        assert.equal(d.complete.companion,html('x=3;y=5;','x=3;y=5;'+note('review-note',hostile)+clip));
        const u=runPage(p.webview.html,{webview:true}),clips=u.all().filter(x=>x.tagName==='audio');
        assert.ok(clips.length>=4&&clips.every(x=>x.src.startsWith('data:audio/wav;base64,')&&x.preload==='none'&&!x.autoplay));
        assert.ok(p.webview.html.includes('media-src data:'));assert.deepEqual(f.paths.map(p=>fs.readFileSync(p)),before);
    }));
    test('webview rejects unknown paths, stale sessions/revisions, extra/duplicate/incorrect choice fields',()=>fixture(async f=>{
        const p=await f.open(),d=pageData(p),m=message(d,choose(d,'source','left')),before=p.webview.html;
        for(const bad of [
            {...m,session:'bad'}, {...m,revision:0}, {...m,path:f.paths[0]},
            {...m,type:'writeFile',path:f.paths[0]}, {...m,choices:{...m.choices,unexpected:true}},
            {...m,choices:{...m.choices,source:{...m.choices.source,choices:[{id:'unknown',choose:'left'}]}}},
            {...m,choices:{...m.choices,source:{...m.choices.source,choices:[...m.choices.source.choices,...m.choices.source.choices]}}},
            {...m,choices:{...m.choices,rich:{format:'spectral-rich-choices-v1',reviewId:'bad',choices:[]}}}
        ]){await p.webview.receive(bad);assert.equal(p.webview.html,before);}
        assert.ok(p.webview.sent.some(x=>x.type==='mergeReviewError'));
        await p.webview.receive(m);assert.equal(pageData(p).webview.revision,2);f.unchanged();
    }));
    test('external source edit makes panel stale and preserves external bytes; old preview cannot be reused',()=>fixture(async f=>{
        const p=await f.open(),d=pageData(p);fs.writeFileSync(f.files.left.source.fsPath,'newer user source');
        await p.webview.receive(message(d,choose(d,'source','left')));
        assert.ok(p.webview.html.includes('Merge review is stale'));assert.ok(!p.webview.html.includes('review-data'));
        await p.webview.receive({type:'checkInputs',session:d.webview.session,revision:d.webview.revision});
        assert.equal(fs.readFileSync(f.files.left.source.fsPath,'utf8'),'newer user source');
        for(let i=0;i<f.paths.length;i++)if(f.paths[i]!==f.files.left.source.fsPath)assert.deepEqual(fs.readFileSync(f.paths[i]),f.original[i]);
    }));
    test('dirty selected file is refused at opening and dirty edit invalidates active panel',()=>fixture(async f=>{
        const dirty={uri:f.files.base.source,isDirty:true};f.documents.push(dirty);
        assert.equal(await f.open(),undefined);assert.equal(f.panels.length,0);assert.ok(f.warnings.length);
        dirty.isDirty=false;f.queue.push(...f.pick);
        const p=await f.open();assert.ok(p);dirty.isDirty=true;f.change({document:dirty});
        assert.match(p.webview.html,/Merge review is stale/);f.unchanged();
    }));
    test('cancel, virtual paths, untrusted workspace, symlink, invalid UTF-8 never open a review',()=>fixture(async f=>{
        f.queue.splice(1,5,undefined);assert.equal(await f.open(),undefined);assert.equal(f.panels.length,0);
        f.queue.push([{...f.files.base.source,scheme:'vscode-remote'}]);await f.open();assert.equal(f.panels.length,0);
        f.setTrust(false);f.queue.push(...f.pick);await f.open();assert.equal(f.panels.length,0);f.setTrust(true);
        const link=path.join(f.dir,'link.js');
        if(process.platform!=='win32'){fs.symlinkSync(f.files.base.source.fsPath,link);f.queue.push([f.uri(link)],...f.pick.slice(1));await f.open();assert.equal(f.panels.length,0);}
        fs.writeFileSync(f.files.base.source.fsPath,Buffer.from([0xff,0xc0]));f.queue.push(...f.pick);await f.open();assert.equal(f.panels.length,0);
        assert.ok(f.warnings.length>=3);assert.deepEqual(fs.readFileSync(f.files.base.source.fsPath),Buffer.from([0xff,0xc0]));
    }));
    async function verifiedPanel(f){
        const p=await f.open();
        let d=pageData(p);await p.webview.receive(message(d,choose(d,'source','left')));
        d=pageData(p);await p.webview.receive(message(d,choose(d,'rich','right')));
        assert.equal(pageData(p).status,'verified-combined-preview');return p;
    }

    test('native annotation audit button writes only an explicitly chosen NEW exact JSON audit; complete declaration check is read-only',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p),u=runPage(p.webview.html,{webview:true}),initial=fs.readdirSync(f.dir);
        const messageFor=type=>({type,session:d.webview.session,revision:d.webview.revision});
        await p.webview.receive({...messageFor('saveAnnotationAudit'),path:f.dir});
        await p.webview.receive({...messageFor('checkAnnotationDeclarations'),reviewFile:'/unselected'});
        assert.equal(f.saveDialogs.length,0);assert.equal(f.dialogs.length,6);assert.deepEqual(fs.readdirSync(f.dir),initial);
        const out=path.join(f.dir,'new-audit.json');f.saveQueue.push(f.uri(out));
        const button=u.find('button','Save complete annotation audit'),checker=u.find('button','Check review declarations');
        assert.ok(button&&checker);assert.equal(button.disabled,false);
        button.click();assert.equal(button.disabled,true);assert.equal(checker.disabled,true);
        const m=u.messages.at(-1);assert.deepEqual(Object.keys(m).sort(),['revision','session','type']);
        assert.equal(m.type,'saveAnnotationAudit');await p.webview.receive(m);
        const audit=JSON.parse(fs.readFileSync(out,'utf8'));
        assert.equal(audit.format,'spectral-annotation-audit-v1');
        assert.equal(audit.binding.reviewId,d.reviewId);assert.equal(audit.binding.sourceSha256,d.complete.sourceSha256);
        assert.equal(audit.binding.companionSha256,d.complete.companionSha256);assert.equal(audit.binding.evidenceSha256,d.outputAnnotationProvenance.evidenceSha256);
        assert.equal(audit.reviewTemplate.decisions.length,audit.summary.annotations);
        assert.ok(audit.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));
        assert.equal(f.saveDialogs[0].defaultUri.scheme,'file');
        u.hostMessage(p.webview.sent.at(-1));assert.equal(button.disabled,false);
        assert.ok(u.all().some(x=>x.textContent.includes('Saved complete audit:')&&x.textContent.includes('initially unreviewed')));
        const declared=JSON.parse(JSON.stringify(audit.reviewTemplate));
        declared.decisions[0].status='reviewed';declared.decisions[0].comment=hostile;
        const chosen=path.join(f.dir,'declared.json');fs.writeFileSync(chosen,'﻿'+JSON.stringify(declared));
        const before=fs.readdirSync(f.dir);f.queue.push([f.uri(chosen)]);
        checker.click();assert.equal(u.messages.at(-1).type,'checkAnnotationDeclarations');
        await p.webview.receive(u.messages.at(-1));
        const response=p.webview.sent.at(-1);assert.equal(response.type,'mergeReviewAuditResult');
        assert.match(response.message,/1 marked reviewed/);assert.match(response.message,/Receipt SHA-256 [0-9a-f]{64}/);
        assert.ok(!response.message.includes(hostile));u.hostMessage(response);
        assert.ok(u.all().some(x=>x.textContent.includes('Reviewer declarations only')));
        assert.equal(u.ctx.PWNED,undefined);assert.equal(pageData(p).approvalTemplate,null);
        assert.deepEqual(fs.readdirSync(f.dir),before);f.unchanged();
    }));
    test('native audit actions reject nonexistent session or dirty/recomputed choice, and never clobber existing or input files',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p),baseNames=fs.readdirSync(f.dir),u=runPage(p.webview.html,{webview:true});
        const save={type:'saveAnnotationAudit',session:d.webview.session,revision:d.webview.revision};
        await p.webview.receive({...save,revision:d.webview.revision-1});
        assert.equal(f.saveDialogs.length,0);
        f.saveQueue.push(undefined);await p.webview.receive(save);
        assert.deepEqual(fs.readdirSync(f.dir),baseNames);assert.equal(p.webview.sent.at(-1).type,'mergeReviewReset');
        const occupied=path.join(f.dir,'occupied.json');fs.writeFileSync(occupied,'do not touch');
        f.saveQueue.push(f.uri(occupied));await p.webview.receive(save);
        assert.equal(fs.readFileSync(occupied,'utf8'),'do not touch');assert.match(p.webview.sent.at(-1).message,/already exists/);
        f.saveQueue.push(f.files.base.source);await p.webview.receive(save);assert.match(p.webview.sent.at(-1).message,/NEW local .json/);f.unchanged();
        const valid=path.join(f.dir,'old-audit.json');f.saveQueue.push(f.uri(valid));await p.webview.receive(save);
        const declared=JSON.parse(fs.readFileSync(valid,'utf8')).reviewTemplate;
        const checklist=path.join(f.dir,'old-review.json');fs.writeFileSync(checklist,JSON.stringify(declared));
        // An un-applied radio choice immediately invalidates the displayed
        // audit action; old native message after applying is ignored.
        u.radio('rich-0','base').change();
        assert.equal(u.find('button','Save complete annotation audit').disabled,true);
        assert.equal(u.find('button','Check review declarations').disabled,true);
        await p.webview.receive(message(d,choose(d,'rich','base')));
        const updated=pageData(p);assert.ok(updated.webview.revision>d.webview.revision);
        const count=f.saveDialogs.length;await p.webview.receive(save);assert.equal(f.saveDialogs.length,count);
        f.queue.push([f.uri(checklist)]);const before=fs.readdirSync(f.dir);
        await p.webview.receive({type:'checkAnnotationDeclarations',session:updated.webview.session,revision:updated.webview.revision});
        assert.equal(p.webview.sent.at(-1).type,'mergeReviewError');assert.match(p.webview.sent.at(-1).message,/stale/);
        assert.deepEqual(fs.readdirSync(f.dir),before);f.unchanged();
    }));
    test('native audit save and declaration picker recheck original/dirty state after native dialogs',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p),out=path.join(f.dir,'must-not-exist.json');
        f.saveQueue.push(f.uri(out));
        f.beforeSavePick(()=>fs.writeFileSync(f.files.right.source.fsPath,'changed inside save dialog'));
        await p.webview.receive({type:'saveAnnotationAudit',session:d.webview.session,revision:d.webview.revision});
        assert.ok(!fs.existsSync(out));assert.match(p.webview.html,/Merge review is stale/);
        assert.equal(fs.readFileSync(f.files.right.source.fsPath,'utf8'),'changed inside save dialog');
    }));
    test('native declaration rejects dirty, malformed, cancelled and late original changes; never authorizes export',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p),out=path.join(f.dir,'audit.json');
        const m=type=>({type,session:d.webview.session,revision:d.webview.revision});
        f.saveQueue.push(f.uri(out));await p.webview.receive(m('saveAnnotationAudit'));
        const file=path.join(f.dir,'declaration.json'),declared=JSON.parse(fs.readFileSync(out,'utf8')).reviewTemplate;
        fs.writeFileSync(file,JSON.stringify(declared));const before=fs.readdirSync(f.dir);
        f.queue.push(undefined);await p.webview.receive(m('checkAnnotationDeclarations'));
        assert.equal(p.webview.sent.at(-1).type,'mergeReviewReset');
        f.documents.push({uri:f.uri(file),isDirty:true});f.queue.push([f.uri(file)]);
        await p.webview.receive(m('checkAnnotationDeclarations'));assert.match(p.webview.sent.at(-1).message,/unsaved/);
        f.documents.pop();
        fs.writeFileSync(file,JSON.stringify(declared).replace('"status":"unreviewed"','"status":"unreviewed","status":"reviewed"'));
        f.queue.push([f.uri(file)]);await p.webview.receive(m('checkAnnotationDeclarations'));assert.match(p.webview.sent.at(-1).message,/duplicate/);
        assert.equal(pageData(p).approvalTemplate,null);assert.deepEqual(fs.readdirSync(f.dir),before);
        fs.writeFileSync(file,JSON.stringify(declared));f.queue.push([f.uri(file)]);
        f.beforeOpenPick(()=>fs.writeFileSync(f.files.left.source.fsPath,'changed inside declaration dialog'));
        await p.webview.receive(m('checkAnnotationDeclarations'));assert.match(p.webview.html,/Merge review is stale/);
        assert.deepEqual(fs.readdirSync(f.dir),before);
    }));
    test('native audit host writes all 322 real kdtree output records while ordinary webview stays bounded to 180',()=>fixture(async f=>{
        const root=path.resolve(__dirname,'../../../'),source=fs.readFileSync(path.join(root,'kdtree.js')),companion=fs.readFileSync(path.join(root,'kdtree.js.html'));
        for(const side of sides){fs.writeFileSync(f.files[side].source.fsPath,source);fs.writeFileSync(f.files[side].html.fsPath,companion);}
        const before=f.paths.map(x=>fs.readFileSync(x)),p=await f.open(),d=pageData(p);
        assert.equal(d.status,'verified-combined-preview');assert.equal(d.outputAnnotationProvenance.summary.annotations,322);
        assert.equal(d.outputAnnotationProvenance.records.length,180);assert.equal(d.outputAnnotationProvenance.allRecords,undefined);
        const output=path.join(f.dir,'full.json');f.saveQueue.push(f.uri(output));
        await p.webview.receive({type:'saveAnnotationAudit',session:d.webview.session,revision:d.webview.revision});
        const a=JSON.parse(fs.readFileSync(output,'utf8'));
        assert.equal(a.allRecords.length,322);assert.equal(a.reviewTemplate.decisions.length,322);
        assert.equal(a.binding.evidenceSha256,d.outputAnnotationProvenance.evidenceSha256);
        assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native merge capture queue retains rare edited-note flags beyond both display limits and exports full derived audit',()=>fixture(async f=>{
        const {declareNoteContext}=require('../lib/noteContextEvidence'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
        const sha=s=>require('node:crypto').createHash('sha256').update(s,'utf8').digest('hex'),s='code;';
        const many=Array.from({length:230},(_,i)=>nativeNoteMarkup('old'+i,'text '+i,declareNoteContext(sha('earlier'),'old'+i,'text '+i))).join('');
        const edited=nativeNoteMarkup('edited','new',declareNoteContext(sha(s),'edited','old'));
        for(const side of sides){fs.writeFileSync(f.files[side].source.fsPath,s);fs.writeFileSync(f.files[side].html.fsPath,html(s,s+many+edited+note('legacy','manual')));}
        const before=f.paths.map(x=>fs.readFileSync(x)),p=await f.open(),d=pageData(p),q=d.outputAnnotationProvenance.noteContextReview;
        assert.equal(d.status,'verified-combined-preview');assert.equal(d.outputAnnotationProvenance.records.length,180);
        assert.equal(q.summary.notes,232);assert.equal(q.summary.sourceDrift,230);assert.equal(q.summary.identityPayloadDrift,1);assert.equal(q.summary.noDeclaration,1);
        assert.equal(q.rows.length,120);assert.equal(q.omitted,111);assert.ok(q.rows.some(x=>x.id==='edited'));
        const branch=d.webview.branches.right;assert.equal(branch.richItems.some(x=>x.id==='edited'),false);
        const row=branch.noteContextReview.rows.find(x=>x.id==='edited');assert.equal(row.sourceOffset,s.length);
        const u=runPage(p.webview.html,{webview:true}),panel=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right branch captured note context · 231 flagged');
        assert.ok(panel);const ctl=panel.children.find(x=>x.tagName==='label').children.find(x=>x.tagName==='select');ctl.value='payload';ctl.change();
        assert.ok(panel.children.some(x=>x.textContent.startsWith('1 of 1 displayed match filter')));
        const actual=panel.children.find(x=>x.className==='decision'&&!x.hidden);assert.ok(actual.children[0].textContent.includes('edited'));
        actual.children.find(x=>x.tagName==='button').click();const m=u.messages.at(-1);
        await p.webview.receive(m);assert.equal(f.opened.at(-1).doc.uri.fsPath,f.files.right.source.fsPath);
        assert.equal(f.opened.at(-1).options.selection.start.offset,s.length);
        const output=path.join(f.dir,'capture-audit.json');f.saveQueue.push(f.uri(output));
        await p.webview.receive({type:'saveAnnotationAudit',session:d.webview.session,revision:d.webview.revision});
        const a=JSON.parse(fs.readFileSync(output,'utf8'));assert.equal(a.allRecords.length,232);assert.deepEqual(a.noteContextSummary,q.summary);
        assert.ok(a.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));
        assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native merge SVG/styled capture queue retains rare payload drift beyond ordinary review and saves full observational evidence',()=>fixture(async f=>{
        const {prepareStaticSvg}=require('../lib/sipStaticSvg'),{prepareStyledText}=require('../lib/sipStyledText'),{declareMediaContext,capturedMediaMarkup}=require('../lib/mediaContextEvidence');
        const sha=s=>require('node:crypto').createHash('sha256').update(s,'utf8').digest('hex'),s='code;';
        const many=Array.from({length:190},(_,i)=>{const id='svg'+i,p=prepareStaticSvg({kind:'svg',id,svg:'<svg width="8" height="8"><rect width="4" height="4" fill="red"/></svg>',alt:'diagram'},id);return capturedMediaMarkup(p.markup,declareMediaContext(sha('earlier'),id,'svg',p.markup));}).join('');
        const old=prepareStyledText({kind:'styled-text',id:'edited',text:'old'},'edited'),next=prepareStyledText({kind:'styled-text',id:'edited',text:'new'},'edited');
        const edited=capturedMediaMarkup(next.markup,declareMediaContext(sha(s),'edited','styled-text',old.markup));
        const H=html(s,s+many+edited+'<svg id="legacy" width="1" height="1"></svg>');
        for(const side of sides){fs.writeFileSync(f.files[side].source.fsPath,s);fs.writeFileSync(f.files[side].html.fsPath,H);}
        const before=f.paths.map(x=>fs.readFileSync(x)),p=await f.open(),d=pageData(p),q=d.outputAnnotationProvenance.mediaContextReview;
        assert.equal(d.status,'verified-combined-preview');assert.equal(d.outputAnnotationProvenance.records.length,180);
        assert.equal(q.summary.svgAnnotations,192);assert.equal(q.summary.sourceDrift,190);assert.equal(q.summary.identityPayloadDrift,1);assert.equal(q.summary.noDeclaration,1);
        assert.equal(q.rows.length,120);assert.equal(q.omitted,71);const branch=d.webview.branches.right;assert.equal(branch.richItems.some(x=>x.id==='edited'),false);
        const row=branch.mediaContextReview.rows.find(x=>x.id==='edited');assert.equal(row.sourceOffset,s.length);
        const u=runPage(p.webview.html,{webview:true}),section=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right branch captured SVG/styled context · 191 flagged');
        assert.ok(section);const ctl=section.children.find(x=>x.tagName==='label').children.find(x=>x.tagName==='select');ctl.value='payload';ctl.change();
        const actual=section.children.find(x=>x.className==='decision'&&!x.hidden);assert.ok(actual.children[0].textContent.includes('edited'));
        actual.children.find(x=>x.tagName==='button').click();await p.webview.receive(u.messages.at(-1));
        assert.equal(f.opened.at(-1).doc.uri.fsPath,f.files.right.source.fsPath);assert.equal(f.opened.at(-1).options.selection.start.offset,s.length);
        const output=path.join(f.dir,'media-audit.json');f.saveQueue.push(f.uri(output));
        await p.webview.receive({type:'saveAnnotationAudit',session:d.webview.session,revision:d.webview.revision});
        const a=JSON.parse(fs.readFileSync(output,'utf8'));assert.equal(a.allRecords.length,192);assert.deepEqual(a.mediaContextSummary,q.summary);
        assert.ok(a.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('verified merge typed image/audio flags appear on original and selected output, exact complete audit and source navigation',()=>fixture(async f=>{
        const {source,typed}=require('./all-media-inspector-tests').typedFixture,H=html(source,typed());
        for(const side of sides){fs.writeFileSync(f.files[side].source.fsPath,source);fs.writeFileSync(f.files[side].html.fsPath,H);}
        const before=f.paths.map(x=>fs.readFileSync(x)),p=await f.open(),d=pageData(p),q=d.outputAnnotationProvenance.rasterAudioContextReview;
        assert.equal(d.status,'verified-combined-preview');assert.equal(q.summary.mediaAnnotations,4);assert.equal(q.summary.needsInspection,2);
        assert.equal(d.outputAnnotationProvenance.mediaContextReview.summary.svgAnnotations,1);
        const branch=d.webview.branches.right,row=branch.rasterAudioContextReview.rows.find(r=>r.id==='sound');assert.equal(row.sourceOffset,source.length);
        const u=runPage(p.webview.html,{webview:true}),section=u.all().find(x=>x.tagName==='details'&&x.children[0].textContent==='Right branch captured image/audio context · 2 flagged');
        assert.ok(section);const node=section.children.find(x=>x.className==='decision'&&x.children[0].textContent.includes('sound'));node.children.find(x=>x.tagName==='button').click();await p.webview.receive(u.messages.at(-1));
        assert.equal(f.opened.at(-1).options.selection.start.offset,source.length);
        assert.ok(u.all().some(x=>x.tagName==='details'&&x.children[0].textContent==='Selected output captured image/audio context · 2 flagged'));
        const output=path.join(f.dir,'all-media-audit.json');f.saveQueue.push(f.uri(output));await p.webview.receive({type:'saveAnnotationAudit',session:d.webview.session,revision:d.webview.revision});
        const a=JSON.parse(fs.readFileSync(output,'utf8'));assert.equal(a.allMediaContextSummary.audioAnnotations,2);assert.equal(a.allMediaContextSummary.identityPayloadDrift,1);assert.equal(a.mediaContextSummary.svgAnnotations,1);
        assert.ok(a.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));assert.deepEqual(f.paths.map(x=>fs.readFileSync(x)),before);
    }));
    test('native export preparation is read-only; explicit checkbox + native modal exports new exact pair and receipt',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p),baseNames=fs.readdirSync(f.dir);
        // Forged early confirmation or path-bearing request does not
        // reach file operations or the native folder picker.
        await p.webview.receive({type:'confirmExport',session:d.webview.session,revision:d.webview.revision,approved:true});
        await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision,path:f.dir});
        assert.deepEqual(fs.readdirSync(f.dir),baseNames);
        const u=runPage(p.webview.html,{webview:true});f.queue.push([f.uri(f.dir)]);
        u.find('button','Prepare export to new folder').click();await p.webview.receive(u.messages.at(-1));
        const prepared=pageData(p),approval=prepared.approvalTemplate;
        assert.ok(approval);assert.equal(approval.approved,false);assert.equal(approval.sourceName,'example.js');
        assert.equal(path.dirname(approval.directory),f.dir);assert.ok(!fs.existsSync(approval.directory));
        const v=runPage(p.webview.html,{webview:true}),button=v.find('button','Export verified pair'),box=v.all().find(x=>x.type==='checkbox');
        assert.equal(button.disabled,true);button.click();assert.equal(v.messages.length,1);
        box.checked=true;box.change();assert.equal(button.disabled,false);button.click();
        assert.deepEqual(Object.keys(v.messages.at(-1)).sort(),['approved','revision','session','type']);
        // Native modal cancellation must remain side-effect-free.
        await p.webview.receive(v.messages.at(-1));assert.ok(!fs.existsSync(approval.directory));f.unchanged();
        f.setExportApproval(true);
        await p.webview.receive(v.messages.at(-1));
        const exported=pageData(p);assert.equal(exported.webview.exported.directory,approval.directory);assert.equal(exported.approvalTemplate,null);
        assert.equal(fs.readFileSync(path.join(approval.directory,approval.sourceName),'utf8'),d.complete.source);
        assert.equal(fs.readFileSync(path.join(approval.directory,approval.companionName),'utf8'),d.complete.companion);
        const receipt=JSON.parse(fs.readFileSync(path.join(approval.directory,'spectral-merge-receipt.json'),'utf8'));
        assert.equal(receipt.annotationProvenanceSha256,d.outputAnnotationProvenance.evidenceSha256);
        assert.equal(receipt.approval.approved,true);assert.equal(receipt.approval.sourceSha256,d.complete.sourceSha256);
        await p.webview.receive(v.messages.at(-1));f.unchanged();
        assert.equal(fs.readdirSync(f.dir).filter(n=>n.startsWith('Spectral-merge-')).length,1);
    }));
    test('source changes after native export preparation refuse stale confirmation, never write destination',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p);f.queue.push([f.uri(f.dir)]);
        await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
        const prepared=pageData(p);assert.ok(prepared.approvalTemplate);f.setExportApproval(true);
        fs.writeFileSync(f.files.right.source.fsPath,'external change');
        await p.webview.receive({type:'confirmExport',session:prepared.webview.session,revision:prepared.webview.revision,approved:true});
        assert.match(p.webview.html,/Merge review is stale/);
        assert.ok(!fs.existsSync(prepared.approvalTemplate.directory));
        assert.equal(fs.readFileSync(f.files.right.source.fsPath,'utf8'),'external change');
    }));
    test('cancelled native export picker or stale prepared choice does not create output',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p);f.queue.push(undefined);
        await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
        assert.equal(pageData(p).approvalTemplate,null);
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
        const prepared=pageData(p);assert.ok(prepared.approvalTemplate);f.setExportApproval(true);
        await p.webview.receive(message(prepared,choose(prepared,'rich','base')));
        const updated=pageData(p);assert.equal(updated.approvalTemplate,null);
        await p.webview.receive({type:'confirmExport',session:prepared.webview.session,revision:prepared.webview.revision,approved:true});
        assert.ok(!fs.existsSync(prepared.approvalTemplate.directory));f.unchanged();
    }));
    test('native modal late external edit and occupied output folder cannot overwrite or export',()=>fixture(async f=>{
        const p=await verifiedPanel(f),d=pageData(p);f.queue.push([f.uri(f.dir)]);
        await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
        const prepared=pageData(p),folder=prepared.approvalTemplate.directory;
        fs.mkdirSync(folder);fs.writeFileSync(path.join(folder,'keep.txt'),'existing');
        f.setExportApproval(true);
        await p.webview.receive({type:'confirmExport',session:prepared.webview.session,revision:prepared.webview.revision,approved:true});
        assert.deepEqual(fs.readdirSync(folder),['keep.txt']);assert.equal(fs.readFileSync(path.join(folder,'keep.txt'),'utf8'),'existing');
        f.queue.push([f.uri(f.dir)]);await p.webview.receive({type:'prepareExport',session:prepared.webview.session,revision:prepared.webview.revision});
        const second=pageData(p),name=second.approvalTemplate.directory;
        f.beforeApprove(()=>fs.writeFileSync(f.files.left.source.fsPath,'edit while approval modal is open'));
        await p.webview.receive({type:'confirmExport',session:second.webview.session,revision:second.webview.revision,approved:true});
        assert.ok(!fs.existsSync(name));assert.match(p.webview.html,/Merge review is stale/);
        assert.equal(fs.readFileSync(f.files.left.source.fsPath,'utf8'),'edit while approval modal is open');
    }));
    test('merge review source navigation opens exact selected ancestor/branch hunk or annotation, no paths',()=>fixture(async f=>{
        const p=await f.open(),d=pageData(p),u=runPage(p.webview.html,{webview:true});
        u.find('button','Open ancestor hunk').click();const m=u.messages.at(-1);
        await p.webview.receive(m);assert.equal(f.opened[0].doc.uri.fsPath,f.files.base.source.fsPath);
        assert.equal(f.opened[0].options.selection.start.offset,d.webview.sourceDiffs.left.hunks[0].start);
        const row=d.webview.branches.right.richItems.find(x=>x.id==='review-note');
        await p.webview.receive({type:'openMergeSource',session:d.webview.session,revision:d.webview.revision,side:'right',target:{kind:'annotation',ordinal:row.ordinal}});
        assert.equal(f.opened.at(-1).options.selection.start.offset,row.sourceOffset);
        const n=f.opened.length;await p.webview.receive({...m,side:'right'});await p.webview.receive({...m,path:'/not/selected'});
        assert.equal(f.opened.length,n);f.unchanged();
    }));
    test('disposed panel and focus recheck cannot reuse stale review actions',()=>fixture(async f=>{
        const p=await f.open(),d=pageData(p),before=p.webview.html;p.dispose();
        await p.webview.receive(message(d,choose(d,'source','left')));assert.equal(p.webview.html,before);
        f.queue.push(...f.pick);const q=await f.open();fs.writeFileSync(f.files.right.html.fsPath,H[2]+' ');
        q.show({webviewPanel:q});assert.match(q.webview.html,/Merge review is stale/);
    }));
};
