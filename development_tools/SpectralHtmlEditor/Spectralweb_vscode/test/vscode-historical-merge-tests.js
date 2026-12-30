'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {execFileSync}=require('node:child_process');
const {runPage,unpack}=require('./semantic-review-page-tests');
const {readHistoryTriples}=require('../lib/gitReviewObjects');
const {createHistoricalMergeController}=require('../lib/vscodeHistoricalMerge');
const src=['x=1;y=2;z=3;','x=4;y=2;z=5;','x=6;y=7;z=3;'];
const hostile='</script><img src="https://example.invalid/no" onerror="globalThis.PWNED=1">';
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const [old,L,R]=['base','left',hostile].map(t=>note('a',t)),other=note('b','other'),changed=note('b','independent');
const svg='<svg id="diagram" viewBox="0 0 40 20"><rect width="20" height="10"/></svg>';
const layer=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'program space.js',plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const docs=src.map((s,i)=>layer(s,s+[old,L,R][i]+(i===2?changed:other)+svg));
const disp=()=>({dispose(){}});
async function fixture(fn,{mapped=false,nativeIdentity=false,orderedNew=false,mixedNew=false}={}){
    const sandbox=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-historical-merge-ui-')),dir=path.join(sandbox,'repo'),exportParent=path.join(sandbox,'exports');fs.mkdirSync(dir);fs.mkdirSync(exportParent);
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Spectral fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const source='program space.js',companion=source+'.html',S=path.join(dir,source),H=path.join(dir,companion);
        const mappedPaths=[null,['left folder/renamed.js','left folder/explanations.html'],['right folder/other.js','right folder/other.js.html']];
        const write=i=>{
            const selected=mapped&&i?mappedPaths[i][0]:source,name=path.posix.basename(selected),uri='file:///fixture/repo/'+selected.split('/').map(encodeURIComponent).join('/');
            const payload=orderedNew?(i===0?'':note(i===1?'left-new':'right-new',i===1?'Left new':'Right new'))+[other,other,changed][i]+svg: [old,L,R][i]+(i===2?changed:other)+svg;
            const a='first_anchor_and_code_segment_far_enough;',b='second_separate_code_segment_abcdefgh;',c='third_stable_ordinary_annotation_abcdefgh;';
            const chosenSource=mixedNew?a+b+c:src[i];
            const fragment=mixedNew?a+(i?note(i===1?'left-one':'right-one','one'):'')+b+(i?note(i===1?'left-two':'right-two','two'):'')+c+[old,L,R][i]+svg:src[i]+payload;
            const native='<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="generator" content="Spectral Web Rich Editor for VS Code">\n  <title>'+name+' Spectral Web layer</title>\n</head>\n<body>\n<div id="editor" class="editor" contenteditable="true" data-source-file="'+name+'">\n'+fragment+'\n</div>\n<script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:name,sourceUri:uri,plainText:chosenSource}).replace(/</g,'\\u003c')+'</script>\n</body>\n</html>\n';
            fs.writeFileSync(S,chosenSource);fs.writeFileSync(H,nativeIdentity?native:docs[i]);
            if(mapped&&i){const [a,b]=mappedPaths[i];fs.mkdirSync(path.dirname(path.join(dir,a)),{recursive:true});git('mv','--',source,a);git('mv','--',companion,b);}
            git('add','.');git('commit','-qm','revision '+i);return git('rev-parse','HEAD').trim();
        };
        const base=write(0);git('checkout','-qb','review-left',base);const left=write(1);git('checkout','-qb','review-right',base);const right=write(2);
        fs.writeFileSync(S,'DIRTY SOURCE');fs.writeFileSync(H,'DIRTY COMPANION');
        const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p}),virtual=o=>({...o,authority:'',toString:()=>o.scheme+':'+o.path});
        const commands=new Map(),panels=[],providers=new Map(),warnings=[],opened=[],dialogs=[],inputs=[],saveQueue=[],fileQueue=[],subscriptions=[];
        let trusted=true,providerRegistrations=0,rewriteText=null,approveExport=false,beforeApprove=null;const modals=[],exportParents=[];
        const prompt=[base,'refs/heads/review-left','refs/heads/review-right',source,companion],folder=[uri(dir)];
        const mock={ViewColumn:{Beside:-2,One:1},Uri:{file:uri,from:virtual},Range:class{constructor(start,end){this.start=start;this.end=end;}},
            commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
            workspace:{get isTrusted(){return trusted;},textDocuments:[],onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,
                registerTextDocumentContentProvider(s,p){providerRegistrations++;providers.set(s,p);return {dispose(){providers.delete(s);}};},
                async openTextDocument(u){
                    assert.equal(u.scheme,'spectral-history','never open current checkout');
                    const content=providers.get(u.scheme).provideTextDocumentContent(u),text=rewriteText??content;
                    return {uri:u,isDirty:false,getText:()=>text,positionAt:offset=>({offset}),offsetAt:p=>p.offset};
                }},
            window:{registerCustomEditorProvider:disp,showWarningMessage:(m,options,button)=>{warnings.push(m);if(options?.modal){modals.push({m,options,button});beforeApprove?.();return approveExport?button:undefined;}},showOpenDialog:async o=>{dialogs.push(o);return o.canSelectFolders?(String(o.title).includes('OUTSIDE repository')?exportParents.shift():folder):fileQueue.shift();},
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
        const command=async name=>{await commands.get(name)();return panels.at(-1);};
        const open=(mapped=false)=>command(mapped?'spectralweb.openMappedHistoricalMergeReview':'spectralweb.openHistoricalMergeReview'),openDiff=()=>command('spectralweb.openHistoricalDiffReview'),openRelocated=()=>command('spectralweb.openRelocatedHistoricalMergeReview'),openRelocatedExport=()=>command('spectralweb.openRelocatedHistoricalMergeExportReview');
        const idx=fs.readFileSync(path.join(dir,'.git','index')),head=git('rev-parse','HEAD');
        const untouched=()=>{assert.equal(fs.readFileSync(S,'utf8'),'DIRTY SOURCE');assert.equal(fs.readFileSync(H,'utf8'),'DIRTY COMPANION');assert.deepEqual(fs.readFileSync(path.join(dir,'.git','index')),idx);assert.equal(git('rev-parse','HEAD'),head);};
        try{await fn({dir,sandbox,exportParent,git,base,left,right,source,companion,panels,providers,warnings,opened,dialogs,inputs,saveQueue,fileQueue,prompt,folder,uri,open,openDiff,openRelocated,openRelocatedExport,untouched,mock,modals,exportParents,setApprove:x=>approveExport=x,setBeforeApprove:x=>beforeApprove=x,
            setTrust:x=>trusted=x,providerRegistrations:()=>providerRegistrations,setRewriteText:x=>rewriteText=x});}
        finally{for(const p of panels)p.dispose();for(const s of subscriptions)s.dispose?.();}
    }finally{await fsp.rm(sandbox,{recursive:true,force:true});}
}
const data=p=>unpack(p.webview.html).data;
const msg=(d,type,more={})=>({type,session:d.webview.session,revision:d.webview.revision,...more});
async function complete(p){
    let u=runPage(p.webview.html,{webview:true});u.radio('source-0','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
    assert.equal(data(p).status,'needs-rich-choices');u=runPage(p.webview.html,{webview:true});u.radio('rich-0','right').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
    assert.equal(data(p).status,'verified-combined-preview');return data(p);
}
module.exports=test=>{
    test('native relocated Git mixed order and ordinary payload stage binds isolated export receipt',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.openRelocatedExport();await p.webview.receive(msg(data(p),'chooseRelocationIdentity',{choose:'right'}));let d=data(p);
        assert.equal(d.mixedStage,'order');assert.equal(d.richGroups.length,2);
        let u=runPage(p.webview.html,{webview:true});u.radio('rich-0','left-then-right').change();u.radio('rich-1','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        d=data(p);assert.equal(d.mixedStage,'atomic');assert.equal(d.richGroups.length,3);u=runPage(p.webview.html,{webview:true});
        u.radio('rich-2','right').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));d=data(p);
        assert.equal(d.status,'verified-combined-preview',d.reason);assert.equal(d.mixedStage,'verified');
        assert.equal(d.complete.source,'first_anchor_and_code_segment_far_enough;second_separate_code_segment_abcdefgh;third_stable_ordinary_annotation_abcdefgh;');
        assert.deepEqual(d.explicitOrderedAdditionDecisions.map(x=>x.selectedOrder),[['left-one','right-one'],['left-two']]);
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);
        assert.match(pending.approvalTemplate.explicitMixedOrderAtomicEvidenceSha256,/^[a-f0-9]{64}$/);
        f.setApprove(true);await p.webview.receive(msg(pending,'confirmExport',{approved:true}));
        const done=data(p).webview.exported,receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.equal(receipt.explicitMixedOrderAtomicEvidence.evidenceSha256,pending.approvalTemplate.explicitMixedOrderAtomicEvidenceSha256);
        assert.equal(receipt.explicitMixedOrderAtomicEvidence.evidence.atomicDecisions[0].chosenSide,'right');
        assert.equal(receipt.relocationChoices.identity.choose,'right');f.untouched();
    },{mapped:true,nativeIdentity:true,mixedNew:true}));
    test('native relocated Git merge preserves explicit distinct-note order through identity and source choices and guarded receipt',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.openRelocatedExport();await p.webview.receive(msg(data(p),'chooseRelocationIdentity',{choose:'right'}));let d=data(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(d.status,'needs-source-choices');u.radio('source-0','left').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));
        d=data(p);assert.equal(d.status,'needs-rich-choices');u=runPage(p.webview.html,{webview:true});
        u.radio('rich-0','left-then-right').change();u.find('button','Apply choices to preview').click();await p.webview.receive(u.messages.at(-1));d=data(p);
        assert.equal(d.status,'verified-combined-preview');assert.deepEqual(d.explicitOrderedAdditionDecision.selectedOrder,['left-new','right-new']);assert.equal(d.complete.source,'x=4;y=7;z=5;');
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);assert.match(pending.approvalTemplate.explicitOrderedAdditionEvidenceSha256,/^[a-f0-9]{64}$/);
        f.setApprove(true);await p.webview.receive(msg(pending,'confirmExport',{approved:true}));const done=data(p).webview.exported,receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.deepEqual(receipt.explicitOrderedAdditionEvidence.decision.selectedOrder,['left-new','right-new']);assert.equal(receipt.relocationChoices.identity.choose,'right');f.untouched();
    },{mapped:true,nativeIdentity:true,orderedNew:true}));
    test('native relocation export command requires verified identity/source/rich preview and separate exact outside-parent and modal consent',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.openRelocatedExport();assert.ok(p,f.warnings.join(' '));let d=data(p);assert.equal(d.status,'needs-identity-choice');assert.equal(d.webview.relocationExportOnly,true);
        await p.webview.receive(msg(d,'prepareExport'));assert.equal(f.dialogs.length,1);
        await p.webview.receive(msg(d,'chooseRelocationIdentity',{choose:'right'}));d=await complete(p);const u=runPage(p.webview.html,{webview:true});
        assert.ok(u.find('button','Prepare export to new folder'));assert.equal(u.find('button','Save complete annotation audit'),undefined);
        await p.webview.receive(msg(d,'prepareExport',{directory:f.exportParent}));assert.equal(f.dialogs.length,1);
        f.exportParents.push([f.uri(f.dir)]);await p.webview.receive(msg(d,'prepareExport'));assert.match(p.webview.sent.at(-1).message,/outside/);assert.equal(data(p).webview.revision,d.webview.revision);
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);
        const a=pending.approvalTemplate;assert.equal(a.format,'spectral-git-relocation-export-approval-v1');assert.equal(a.sourceName,'other.js');
        assert.equal(a.identityBindingSha256,d.relocation.identity.identityBindingSha256);assert.equal(a.sourceSha256,d.complete.sourceSha256);assert.equal(fs.existsSync(a.directory),false);
        await p.webview.receive(msg(pending,'confirmExport',{approved:true,path:f.dir}));assert.equal(f.modals.length,0);
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(f.modals.length,1);assert.equal(fs.existsSync(a.directory),false);
        assert.match(f.modals[0].options.detail,/Normalization proof SHA-256/);
        f.setApprove(true);await p.webview.receive(msg(pending,'confirmExport',{approved:true}));const done=data(p).webview.exported;
        assert.equal(fs.readFileSync(path.join(done.directory,done.sourceName),'utf8'),d.complete.source);assert.equal(fs.readFileSync(path.join(done.directory,done.companionName),'utf8'),d.complete.companion);
        const receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));assert.equal(receipt.format,'spectral-git-relocation-export-receipt-v1');assert.equal(receipt.relocationChoices.identity.choose,'right');
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(f.modals.length,2);f.untouched();
    },{mapped:true,nativeIdentity:true}));
    test('native relocation reset identity invalidates pending export and trust loss during final modal blocks publication',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.openRelocatedExport();await p.webview.receive(msg(data(p),'chooseRelocationIdentity',{choose:'right'}));let d=await complete(p);
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);
        await p.webview.receive(msg(pending,'resetRelocationIdentity'));assert.equal(data(p).status,'needs-identity-choice');
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(f.modals.length,0);assert.equal(fs.existsSync(pending.approvalTemplate.directory),false);
        await p.webview.receive(msg(data(p),'chooseRelocationIdentity',{choose:'left'}));d=await complete(p);
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const fresh=data(p);assert.equal(fresh.approvalTemplate.sourceName,'renamed.js');
        f.setApprove(true);f.setBeforeApprove(()=>f.setTrust(false));await p.webview.receive(msg(fresh,'confirmExport',{approved:true}));
        assert.match(p.webview.html,/Relocation preview unavailable/);assert.equal(fs.existsSync(fresh.approvalTemplate.directory),false);f.untouched();
    },{mapped:true,nativeIdentity:true}));
    test('native relocated identity webview explicit choice, pinned navigation and both conflict rounds are preview-only',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.openRelocated();assert.ok(p,f.warnings.join(' '));const first=data(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(first.status,'needs-identity-choice');assert.equal(p.type,'spectralweb.relocatedHistoricalMergeReview');assert.equal(p.options.enableCommandUris,false);
        assert.equal(first.webview.previewOnly,true);assert.equal(first.webview.branches,undefined);assert.equal(first.webview.sourceDiffs,undefined);assert.equal(u.find('button','Apply identity and review').disabled,true);
        await p.webview.receive(msg(first,'chooseRelocationIdentity',{choose:'right',path:'/evil'}));assert.equal(data(p).webview.revision,1);
        await p.webview.receive({...msg(first,'chooseRelocationIdentity',{choose:'right'}),session:'forged'});assert.equal(data(p).webview.revision,1);
        u.radio('identity','right').change();u.find('button','Apply identity and review').click();await p.webview.receive(u.messages.at(-1));
        let d=data(p);assert.equal(d.status,'needs-source-choices');assert.equal(d.relocation.normalization.targetName,'other.js');
        await p.webview.receive(msg(d,'openMergeSource',{side:'right',target:null}));assert.equal(f.opened.at(-1).doc.getText(),src[2]);assert.equal(f.opened.at(-1).doc.uri.scheme,'spectral-history');
        const live=d;d=await complete(p);assert.equal(d.complete.source,'x=4;y=7;z=5;');assert.ok(d.complete.companion.includes('"sourceFileName":"other.js"'));
        const v=runPage(p.webview.html,{webview:true});assert.equal(v.find('button','Prepare export to new folder'),undefined);assert.equal(v.find('button','Save complete annotation audit'),undefined);
        await p.webview.receive(msg(d,'prepareExport'));await p.webview.receive(msg(d,'confirmExport',{approved:true}));await p.webview.receive(msg(d,'saveAnnotationAudit'));
        assert.equal(f.dialogs.length,1);assert.equal(f.modals.length,0);assert.equal(fs.readdirSync(f.exportParent).length,0);
        v.find('button','Choose another identity').click();await p.webview.receive(v.messages.at(-1));const reset=data(p);assert.equal(reset.status,'needs-identity-choice');
        await p.webview.receive(msg(live,'applyChoices',{choices:live.choicesTemplate}));assert.equal(data(p).webview.revision,reset.webview.revision);
        await p.webview.receive(msg(reset,'chooseRelocationIdentity',{choose:'base'}));assert.equal(data(p).relocation.normalization.targetName,'program space.js');
        f.setTrust(false);await p.webview.receive(msg(data(p),'checkInputs'));assert.match(p.webview.html,/Relocation preview unavailable/);f.untouched();
    },{mapped:true,nativeIdentity:true}));
    test('native relocated preview blocks non-native envelope without offering choice or mutation',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.openRelocated(),d=data(p),u=runPage(p.webview.html,{webview:true});assert.equal(d.status,'blocked');assert.equal(u.find('button','Apply identity and review'),undefined);
        await p.webview.receive(msg(d,'chooseRelocationIdentity',{choose:'left'}));assert.equal(data(p).status,'blocked');assert.equal(f.dialogs.length,1);f.untouched();
    },{mapped:true}));
    test('mapped native Git merge independently prompts for all three pairs, resolves both conflict layers, navigates pinned right and requires native export consent',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js','left folder/explanations.html','right folder/other.js','right folder/other.js.html');
        const p=await f.open(true);assert.ok(p,f.warnings.join(' '));let d=data(p);
        assert.equal(f.inputs.length,9);assert.equal(d.history.pathMapping,'explicitly-selected-three-pairs');
        assert.equal(d.history.left.companion.path,'left folder/explanations.html');assert.equal(d.history.right.source.path,'right folder/other.js');
        await p.webview.receive(msg(d,'openMergeSource',{side:'right',target:null}));assert.equal(f.opened.at(-1).doc.getText(),src[2]);
        d=await complete(p);assert.equal(d.complete.source,'x=4;y=7;z=5;');
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);
        assert.equal(pending.approvalTemplate.historyBindingSha256,d.history.bindingSha256);assert.equal(fs.existsSync(pending.approvalTemplate.directory),false);
        assert.equal(pending.approvalTemplate.sourceName,f.source); // metadata name preserved, no inferred rename
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(fs.existsSync(pending.approvalTemplate.directory),false);
        f.setApprove(true);await p.webview.receive(msg(pending,'confirmExport',{approved:true}));const done=data(p).webview.exported;
        assert.equal(fs.readFileSync(path.join(done.directory,done.sourceName),'utf8'),d.complete.source);
        const receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.equal(receipt.gitHistory.pathMapping,'explicitly-selected-three-pairs');assert.equal(receipt.gitHistory.right.source.path,'right folder/other.js');
        f.untouched();
    },{mapped:true}));
    test('mapped native historical merge cancelled at independent path prompt or missing branch pair opens no panel',()=>fixture(async f=>{
        f.prompt.push('left folder/renamed.js',undefined);await f.open(true);assert.equal(f.panels.length,0);assert.equal(f.warnings.length,0);
        f.prompt.push(f.base,f.left,f.right,f.source,f.companion,'missing.js','missing.js.html','right folder/other.js','right folder/other.js.html');
        await f.open(true);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/exact tree entry/);f.untouched();
    },{mapped:true}));
    test('actual contributed historical Visual Merge command verifies both conflict rounds and exact virtual source navigation',()=>fixture(async f=>{
        const p=await f.open();assert.ok(p,f.warnings.join('\n'));const d=data(p),u=runPage(p.webview.html,{webview:true});
        assert.equal(p.type,'spectralweb.historicalMergeReview');assert.equal(d.status,'needs-source-choices');assert.equal(d.history.base.commit,f.base);assert.equal(d.history.left.commit,f.left);assert.equal(d.history.right.commit,f.right);
        assert.equal(d.webview.branches.right.sourcePreview,src[2]);assert.equal(d.webview.previewOnly,undefined);assert.ok(u.find('h2','Pinned Git merge history'));
        assert.ok(u.all().filter(x=>x.tagName==='svg').length>=3);assert.equal(u.ctx.PWNED,undefined);assert.equal(f.inputs.length,5);assert.equal(f.dialogs.length,1);
        await p.webview.receive(u.messages[0]);assert.match(p.webview.sent.at(-1).message,/six captured committed blobs/);
        f.git('update-ref','refs/heads/review-left',f.base);
        await p.webview.receive(msg(d,'openMergeSource',{side:'left',target:{kind:'branch-hunk',branch:'left',index:0}}));
        assert.equal(f.opened[0].doc.getText(),src[1]);assert.equal(f.opened[0].doc.uri.scheme,'spectral-history');assert.equal(f.opened[0].options.selection.start.offset,2);
        const last=await complete(p),v=runPage(p.webview.html,{webview:true});
        assert.equal(last.history.left.commit,f.left);assert.equal(last.complete.source,'x=4;y=7;z=5;');
        assert.equal(last.complete.companion,layer(last.complete.source,last.complete.source+R+changed+svg));
        assert.equal(last.webview.output.sourceSha256,last.complete.sourceSha256);
        assert.ok(v.all().some(x=>x.tagName==='pre'&&x.textContent===hostile));assert.equal(v.ctx.PWNED,undefined);
        assert.ok(v.find('button','Prepare export to new folder'));assert.equal(v.find('button','Export verified pair'),undefined);
        await p.webview.receive(msg(last,'confirmExport',{approved:true}));
        assert.equal(f.dialogs.length,1);assert.equal(f.modals.length,0);
        await p.webview.receive(msg(d,'applyChoices',{choices:d.choicesTemplate}));assert.equal(data(p).webview.revision,3);
        f.untouched();
    }));
    test('native historical export requires verified preview and independent modal before exact new outside-repo pair',()=>fixture(async f=>{
        const p=await f.open(),initial=data(p);
        await p.webview.receive(msg(initial,'prepareExport'));assert.equal(f.dialogs.length,1);
        const d=await complete(p);
        // A folder inside checkout is refused with no output.
        f.exportParents.push([f.uri(f.dir)]);await p.webview.receive(msg(d,'prepareExport'));
        assert.equal(p.webview.sent.at(-1).type,'mergeReviewError');assert.match(p.webview.sent.at(-1).message,/outside/);assert.equal(data(p).webview.revision,d.webview.revision);
        // Picker permits only native chosen external parent, no raw posted path.
        await p.webview.receive(msg(d,'prepareExport',{directory:f.exportParent}));assert.equal(f.dialogs.length,2);
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);
        assert.equal(pending.approvalTemplate.historyBindingSha256,pending.history.bindingSha256);
        assert.equal(pending.approvalTemplate.sourceSha256,pending.complete.sourceSha256);assert.equal(pending.approvalTemplate.sourceName,f.source);assert.equal(fs.existsSync(pending.approvalTemplate.directory),false);
        const u=runPage(p.webview.html,{webview:true});assert.ok(u.find('button','Export verified pair').disabled);
        await p.webview.receive({...msg(pending,'confirmExport',{approved:true}),session:'forged'});assert.equal(f.modals.length,0);
        await p.webview.receive(msg(pending,'confirmExport',{approved:true,directory:f.exportParent}));assert.equal(f.modals.length,0);
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(f.modals.length,1);assert.equal(fs.existsSync(pending.approvalTemplate.directory),false);
        assert.match(f.modals[0].options.detail,/History binding SHA-256/);assert.match(f.modals[0].options.detail,/Source SHA-256/);
        f.setApprove(true);await p.webview.receive(msg(pending,'confirmExport',{approved:true}));
        const done=data(p).webview.exported;assert.equal(done.directory,pending.approvalTemplate.directory);
        assert.equal(fs.readFileSync(path.join(done.directory,done.sourceName),'utf8'),d.complete.source);
        assert.equal(fs.readFileSync(path.join(done.directory,done.companionName),'utf8'),d.complete.companion);
        const receipt=JSON.parse(fs.readFileSync(path.join(done.directory,done.receiptName),'utf8'));
        assert.equal(receipt.gitHistory.bindingSha256,d.history.bindingSha256);assert.equal(receipt.approval.historicalChoicesSha256,pending.approvalTemplate.historicalChoicesSha256);
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(f.modals.length,2);f.untouched();
    }));
    test('historical native export invalidates pending approvals on choices and refuses parent replacement or trust change during modal',()=>fixture(async f=>{
        const p=await f.open(),d=await complete(p);f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(d,'prepareExport'));const pending=data(p);
        const inner={...pending.choicesTemplate,source:{...pending.choicesTemplate.source,choices:pending.choicesTemplate.source.choices.map(c=>({...c,choose:'right'}))},rich:null};
        await p.webview.receive(msg(pending,'applyChoices',{choices:inner}));assert.equal(data(p).status,'needs-rich-choices');assert.equal(data(p).approvalTemplate,null);
        await p.webview.receive(msg(pending,'confirmExport',{approved:true}));assert.equal(f.modals.length,0);assert.equal(fs.existsSync(pending.approvalTemplate.directory),false);
        const next=data(p),rich={...next.choicesTemplate,rich:{...next.choicesTemplate.rich,choices:next.choicesTemplate.rich.choices.map(c=>({...c,choose:'left'}))}};
        await p.webview.receive(msg(next,'applyChoices',{choices:rich}));const fresh=data(p);assert.equal(fresh.status,'verified-combined-preview');
        f.exportParents.push([f.uri(f.exportParent)]);await p.webview.receive(msg(fresh,'prepareExport'));const a=data(p);
        f.setApprove(true);f.setBeforeApprove(()=>{fs.renameSync(f.exportParent,path.join(f.sandbox,'old-exports'));fs.mkdirSync(f.exportParent);});
        await p.webview.receive(msg(a,'confirmExport',{approved:true}));assert.match(p.webview.sent.at(-1).message,/approval/);assert.equal(fs.existsSync(a.approvalTemplate.directory),false);
        const same=data(p);f.setBeforeApprove(()=>f.setTrust(false));await p.webview.receive(msg(same,'confirmExport',{approved:true}));
        assert.match(p.webview.html,/Historical merge unavailable/);assert.equal(fs.existsSync(a.approvalTemplate.directory),false);f.untouched();
    }));
    test('historical native merge complete audit is new-only, exact history-bound, and declaration check preserves existing binding',()=>fixture(async f=>{
        const p=await f.open(),d=await complete(p),auditPath=path.join(f.dir,'history-audit.json');
        f.saveQueue.push(f.uri(auditPath));await p.webview.receive(msg(d,'saveAnnotationAudit'));
        const audit=JSON.parse(fs.readFileSync(auditPath,'utf8'));
        assert.equal(audit.gitHistory.bindingSha256,d.history.bindingSha256);assert.equal(audit.gitHistory.right.commit,f.right);
        assert.equal(audit.binding.sourceSha256,d.complete.sourceSha256);assert.equal(audit.binding.companionSha256,d.complete.companionSha256);assert.equal(audit.binding.recordCount,3);
        assert.equal(audit.historicalChoices.historyBindingSha256,d.history.bindingSha256);assert.ok(audit.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));
        const declared=JSON.parse(JSON.stringify(audit.reviewTemplate));declared.decisions[0].status='reviewed';
        const declaredPath=path.join(f.dir,'declared.json');fs.writeFileSync(declaredPath,JSON.stringify(declared));f.fileQueue.push([f.uri(declaredPath)]);
        await p.webview.receive(msg(d,'checkAnnotationDeclarations'));assert.match(p.webview.sent.at(-1).message,/1 marked reviewed/);
        const bytes=fs.readFileSync(auditPath);f.saveQueue.push(f.uri(auditPath));await p.webview.receive(msg(d,'saveAnnotationAudit'));assert.deepEqual(fs.readFileSync(auditPath),bytes);assert.equal(p.webview.sent.at(-1).type,'mergeReviewError');
        f.untouched();
    }));
    test('historical diff and merge share one lazy provider with isolated sessions and trust/forgery refusal',()=>fixture(async f=>{
        const p=await f.open(),d=data(p);assert.equal(f.providerRegistrations(),1);
        await p.webview.receive(msg(d,'openMergeSource',{side:'right',target:null,path:f.source}));await p.webview.receive({...msg(d,'openMergeSource',{side:'right',target:null}),session:'forged'});
        await p.webview.receive(msg(d,'openMergeSource',{side:'right',target:{kind:'annotation',ordinal:999999}}));assert.equal(f.opened.length,0);
        f.setRewriteText('not exact');await p.webview.receive(msg(d,'openMergeSource',{side:'right',target:null}));assert.equal(f.opened.length,0);
        f.setRewriteText(null);await p.webview.receive(msg(d,'openMergeSource',{side:'right',target:null}));assert.equal(f.opened.length,1);const mURI=f.opened[0].doc.uri;
        f.prompt.push(f.base,f.right,f.source,f.companion);const diff=await f.openDiff(),dd=data(diff);assert.equal(f.providerRegistrations(),1);
        await diff.webview.receive({type:'openDiffSource',session:dd.session,revision:dd.revision,side:'right',target:null});assert.equal(f.opened.length,2);const dURI=f.opened[1].doc.uri;
        assert.notEqual(mURI.toString(),dURI.toString());const provider=f.providers.get('spectral-history');
        p.dispose();assert.throws(()=>provider.provideTextDocumentContent(mURI));assert.equal(provider.provideTextDocumentContent(dURI),src[2]);
        f.setTrust(false);await diff.webview.receive({type:'checkDiffInputs',session:dd.session,revision:dd.revision});assert.match(diff.webview.html,/Historical review unavailable/);assert.throws(()=>provider.provideTextDocumentContent(dURI));
        const pickCount=f.dialogs.length;await f.open();assert.equal(f.dialogs.length,pickCount);
        f.setTrust(true);await f.open();assert.equal(f.panels.length,2);f.untouched();
    }));
    test('historical merge panel refuses non-ancestor and invalidates on captured evidence tampering',()=>fixture(async f=>{
        f.prompt.splice(0,f.prompt.length,f.left,f.left,f.right,f.source,f.companion);await f.open();assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/common ancestor/);
        const capture=readHistoryTriples({repo:f.dir,base:f.base,left:f.left,right:f.right,source:f.source,companion:f.companion});
        const ctl=createHistoricalMergeController(f.mock,{subscriptions:[]}),p=ctl.panelFor(capture,f.dir),d=data(p);
        capture.inputs.base.source='tampered';await p.webview.receive(msg(d,'checkInputs'));assert.match(p.webview.html,/Historical merge unavailable/);f.untouched();
    }));
};
