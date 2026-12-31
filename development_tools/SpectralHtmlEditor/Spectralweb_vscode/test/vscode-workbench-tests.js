'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const disp=()=>({dispose(){}});
async function fixture(fn){
    const commands=new Map(),subscriptions=[],calls=[],picks=[],infos=[],queue=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p,toString:()=>p});
    const source={uri:uri('/fixture/source.js')},rich={active:true},second={active:false};
    let provider,afterPick,fail,answer;
    const mock={Uri:{file:uri,parse:uri},ViewColumn:{Beside:-2},commands:{
        registerCommand:(id,f)=>{commands.set(id,f);return disp();},
        executeCommand:async(id,...args)=>{assert.ok(commands.has(id),'Unknown route '+id);calls.push({id,args});if(fail)throw fail;return answer;}
    },workspace:{isTrusted:true,textDocuments:[source],onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp},
    window:{activeTextEditor:{document:source},registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},
        showQuickPick:async(items,options)=>{
            picks.push({items,options});const index=queue.shift();afterPick?.(picks.length,items);
            return typeof index==='function'?index(items):index===undefined?undefined:items[index];
        },showInformationMessage:m=>infos.push(m)}};
    try{
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?mock:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        provider.panelsByDocument.set('rich1',rich);provider.panelsByDocument.set('rich2',second);
        const open=async(sequence,...injected)=>{queue.push(...sequence);try{return await commands.get('spectralweb.openWorkbench')(...injected);}finally{queue.length=0;}};
        const clear=()=>{calls.length=picks.length=infos.length=0;afterPick=undefined;};
        await fn({commands,source,rich,second,provider,mock,calls,picks,infos,open,clear,setAfterPick:f=>afterPick=f,setFail:e=>fail=e,setAnswer:v=>answer=v});
    }finally{for(const s of subscriptions)s.dispose?.();}
}
module.exports=test=>{
    test('native Spectral Workbench routes all local review/edit/proposal entries to exact contributed commands with no supplied arguments',()=>fixture(async f=>{
        const config=require('../package.json'),ids=new Set(config.contributes.commands.map(x=>x.command));
        assert.ok(ids.has('spectralweb.openWorkbench'));assert.ok(config.activationEvents.includes('onCommand:spectralweb.openWorkbench'));
        const groups=[
            ['spectralweb.openRichEditor','spectralweb.inspectCapturedExplanations','spectralweb.insertAudioRecording','spectralweb.saveRichLayer','spectralweb.inspectActiveExplanations'],
            ['spectralweb.openVisualDiffReview','spectralweb.openVisualMergeReview','spectralweb.openWorkingDiffReview','spectralweb.openHistoricalDiffReview','spectralweb.openHistoricalMergeReview','spectralweb.openPairedVisualDiffReview','spectralweb.openPairedVisualMergeReview','spectralweb.openMappedHistoricalDiffReview','spectralweb.openMappedWorkingDiffReview','spectralweb.openMappedHistoricalMergeReview','spectralweb.openRelocatedHistoricalMergeReview','spectralweb.openRelocatedHistoricalMergeExportReview','spectralweb.prepareLegacyNoteAncestor'],
            ['spectralweb.reviewSourceProposal','spectralweb.reviewNativeSourceReadiness','spectralweb.reviewLiteralAnnotationImpact','spectralweb.saveLiteralImpactAudit','spectralweb.exportIsolatedLiteralProposal','spectralweb.reviewAndInsertLiteralSource','spectralweb.startSipSourceProposalSession','spectralweb.reviewIncomingSourceProposal','spectralweb.stopSipSourceProposalSession']
        ];
        for(const [g,commands] of groups.entries()){
            for(const [a,id] of commands.entries()){
                f.clear();assert.ok(ids.has(id));
                await f.open([g,a],{command:'evil',file:'/untrusted',grant:'all'});
                assert.deepEqual(f.calls,[{id,args:[]}]);assert.equal(f.picks.length,2);
                assert.equal(f.picks[0].items.length,4);assert.equal(f.picks[1].items.length,commands.length);
                assert.ok(f.picks.every(p=>p.options.canPickMany===false&&p.options.matchOnDescription&&p.options.matchOnDetail));
                assert.ok(f.picks.flatMap(p=>p.items).every(x=>Object.keys(x).sort().join(',')==='description,detail,label'));
            }
        }
    }));
    test('Workbench SIP grants require separate explicit choice, route all six insert-only and six Save variants and stop only the typed session',()=>fixture(async f=>{
        const ids=new Set(require('../package.json').contributes.commands.map(x=>x.command));
        for(const [i,name] of ['Note','Diagram','Explanation','Image','Audio','StagedMedia'].entries()){
            for(const j of [0,1]){
                f.clear();await f.open([3,i,j],{allowSave:true});
                const cmd='spectralweb.startSip'+name+(j===1?'Save':'')+'Session';
                assert.ok(ids.has(cmd));assert.deepEqual(f.calls,[{id:cmd,args:[]}]);
                assert.equal(f.picks.length,3);
                assert.match(f.picks[2].items[0].description,/No remote Save/);assert.match(f.picks[2].items[1].description,/Separate Save grant/);
                assert.doesNotMatch(JSON.stringify(f.picks),/legacy prototype|startCommandServer/i); // no arbitrary-eval route
            }
        }
        f.clear();await f.open([3,6]);assert.deepEqual(f.calls,[{id:'spectralweb.stopSipNoteSession',args:[]}]);assert.equal(f.picks.length,2);
    }));
    test('Workbench cancels or refuses forged picker returns without dispatch or forwarding arbitrary command IDs',()=>fixture(async f=>{
        const fake=()=>({label:'Open arbitrary command',command:'workbench.action.tasks.runTask'});
        for(const sequence of [[],[0],[3,0],[fake],[1,fake],[3,1,fake],[xs=>({...xs[0]})],[0,xs=>({...xs[0]})],[3,0,xs=>({...xs[1]})]]){
            f.clear();await f.open(sequence,{command:'evil'});assert.deepEqual(f.calls,[]);
        }
    }));
    test('Workbench guards current-document focus and exact panel identity after asynchronous pickers; saved reviews remain independent',()=>fixture(async f=>{
        f.setAfterPick(n=>{if(n===3){f.rich.active=false;f.second.active=true;}});await f.open([3,1,1]);assert.deepEqual(f.calls,[]);assert.match(f.infos.at(-1),/No action was started/);
        f.rich.active=true;f.second.active=false;f.clear();f.setAfterPick(n=>{if(n===2)f.provider.panelsByDocument.set('rich1',{active:true});});await f.open([0,3]);assert.deepEqual(f.calls,[]);
        f.provider.panelsByDocument.set('rich1',f.rich);f.clear();f.setAfterPick(n=>{if(n===2)f.mock.window.activeTextEditor={document:{uri:f.source.uri}};});await f.open([0,0]);assert.deepEqual(f.calls,[]);
        f.mock.window.activeTextEditor=undefined;f.rich.active=false;f.clear();await f.open([3,5,0]);assert.deepEqual(f.calls,[]);assert.match(f.infos.at(-1),/Focus the intended/);
        f.clear();await f.open([1,4]);assert.deepEqual(f.calls,[{id:'spectralweb.openHistoricalMergeReview',args:[]}]);
    }));
    test('Workbench active saved-pair launcher refuses a focus switch during menu selection',()=>fixture(async f=>{
        f.setAfterPick(n=>{if(n===2){f.rich.active=false;f.second.active=true;}});
        await f.open([0,4]);assert.deepEqual(f.calls,[]);assert.match(f.infos.at(-1),/Focus the intended saved pair/);
        f.clear();f.second.active=false;
        f.setAfterPick(n=>{if(n===2)f.mock.window.activeTextEditor={document:{uri:f.source.uri}};});
        await f.open([0,4]);assert.deepEqual(f.calls,[]);
        f.clear();f.mock.window.activeTextEditor={document:f.source};
        await f.open([0,4]);assert.deepEqual(f.calls,[{id:'spectralweb.inspectActiveExplanations',args:[]}]);
    }));
    test('Workbench reports actual handler promise rather than claiming success or masking a refusal',()=>fixture(async f=>{
        const result={status:'captured-only'};f.setAnswer(result);assert.equal(await f.open([2,3]),result);
        f.setFail(Error('fixture handler refused'));await assert.rejects(()=>f.open([1,2]),/fixture handler refused/);
    }));
};
