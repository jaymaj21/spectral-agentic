'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),Module=require('node:module');
const lib=path.resolve(__dirname,'../lib');
const {nativeNoteMarkup}=require(path.join(lib,'sipNativeNote'));
const sha=s=>createHash('sha256').update(s).digest('hex');
const item=(text,affinity)=>({target:{kind:'index',index:'1.1',space:'source',affinity},payload:{kind:'source',text,eol:'verbatim'}});
async function scenario(mode){
    const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-local-adopt-fixture-')),S=path.join(dir,'code.js'),H=S+'.html',R=path.join(dir,'items.json'),notes=[],warnings=[],modals=[],alerts=[],recoveries=new Set();
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p,with:v=>uri(v.path??p)}),disp=()=>({dispose(){}});
    const unicode=mode==='unicode',note=nativeNoteMarkup('note','literal source neutral explanation'),source=unicode?'a🦉b\r\nend':'ab',physical=(unicode?'\uFEFF':'')+source,tail=unicode?'🦉b<br>end':'b',fragment='a'+note+tail,html='<html><body><div id="editor" data-source-file="code.js">'+fragment+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'code.js',plainText:source})+'</script></body></html>';
    const items=mode==='nonliteral'?[{target:{kind:'index',index:'1.1',space:'source',affinity:'before-rich'},payload:{kind:'note',text:'bad'}}]:mode==='oversize'?[item('x'.repeat(4097),'before-rich')]:[item('X','before-rich'),item('Y','after-rich')],expected=unicode?'aXY🦉b\r\nend':'aXYb',expectedHtml='aX'+note+'Y'+tail,logical=s=>s.replace(/\r\n/g,'\n');
    let current=source,rich={epoch:1,plainText:logical(source),editorHtml:fragment},trust=mode!=='untrusted',autosave=mode==='auto-save'?'afterDelay':'off',nativeCalls=0,swapCalls=0,picks=0,probes=0,prepared;
    const doc={uri:uri(S),isDirty:mode==='dirty-source',isClosed:false,isUntitled:false,version:4,eol:unicode?2:1,getText:()=>current,
        positionAt:offset=>({line:0,character:offset}),offsetAt:x=>x.character};
    const state={refreshGeneration:'g',refreshReady:true,conflicted:false,editorHtml:fragment,lastSavedEditorHtml:fragment,cleanLiveHtml:fragment,cleanLivePlain:logical(source),plainText:source,companionFingerprint:sha(html)};
    const target={document:doc,async edit(fn,opts){nativeCalls++;assert.equal(provider.applyingEdit.get(S),expected);assert.deepEqual(opts,{undoStopBefore:true,undoStopAfter:true});const ops=[];fn({insert:(p,t)=>ops.push([p.line,p.character,t])});assert.deepEqual(ops,[[0,1,'XY']]);if(mode==='native-refuse')return false;current=expected;doc.isDirty=true;doc.version++;return true;}};
    const panel={active:true,visible:true,webview:{postMessage:async m=>alerts.push(m)}};
    const bridge={snapshot:async()=>({ok:true,snapshot:{...rich}}),probePreview:async f=>{probes++;assert.equal(f.candidate,expectedHtml);prepared=mode==='probe-tamper'?'a'+note+'XYb':expectedHtml;return {ok:true,generation:'g',epoch:1,preparedHtml:prepared,plainText:logical(expected)};},
        refreshPreview:async f=>{swapCalls++;assert.equal(f.candidate,expectedHtml);if(mode==='lost'){rich={epoch:2,plainText:logical(expected),editorHtml:expectedHtml};throw Error('lost');}if(mode==='cas-refused')return {ok:false};rich={epoch:2,plainText:logical(expected),editorHtml:expectedHtml};return {ok:true,generation:f.nextGeneration,preparedHtml:expectedHtml,snapshot:{...rich}};}};
    const control={document:doc,panel,current:()=>true,bridge,enqueueEdit:async fn=>fn(),session:mode==='listener'?{}:null};
    let provider;const commands=new Map(),subscriptions=[];
    if(mode==='dirty-rich')rich={...rich,editorHtml:fragment+'<b></b>',epoch:2};
    const docs=[doc];
    class Position{constructor(line,character){this.line=line;this.character=character;}}
    function collect(m){const re=/Recovery: ("(?:[^"\\]|\\.)*")/;const match=String(m).match(re);if(match)recoveries.add(JSON.parse(match[1]));}
    const vscode={Uri:{file:uri,parse:uri,joinPath:(u,n)=>uri(path.join(u.fsPath,n))},EndOfLine:{LF:1,CRLF:2},Position,ViewColumn:{Beside:-2},
        commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},workspace:{get isTrusted(){return trust;},textDocuments:docs,getConfiguration:()=>({get:()=>autosave}),onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp,fs:{readFile:async u=>fs.readFileSync(u.fsPath),writeFile:async (u,b)=>fs.writeFileSync(u.fsPath,b)}},
        window:{registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},showInformationMessage:m=>{collect(m);alerts.push(m);},showWarningMessage:async (m,opt,button)=>{collect(m);if(opt?.modal){modals.push(opt.detail);if(mode==='modal-cancel')return null;if(mode==='listener-race'){await provider.startActiveSipNoteSession();await provider.handleStartCmdServer(panel.webview,doc,{port:35411,requestId:'blocked'});assert.ok(alerts.some(x=>typeof x==='string'&&x.includes('Finish or cancel')));assert.ok(alerts.some(x=>x?.requestId==='blocked'&&!x.ok));assert.equal(provider.commandServers.size,0);assert.equal(control.session,null);}if(mode==='item-race')fs.writeFileSync(R,JSON.stringify([item('Z','before-rich')]));if(mode==='version-race')doc.version++;if(mode==='rich-race')rich={...rich,epoch:2};if(mode==='save-race')autosave='afterDelay';if(mode==='companion-race')fs.writeFileSync(H,html+' ');if(mode==='alias-race'){const A=path.join(dir,'alias.js');fs.linkSync(S,A);docs.push({uri:uri(A),isDirty:true});}return button;}warnings.push(m);},
            showOpenDialog:async()=>{picks++;return mode==='picker-cancel'?undefined:[uri(mode==='same-input'?S:R)];},showTextDocument:async()=>target}};
    let result;
    try{
        fs.writeFileSync(S,physical);fs.writeFileSync(H,html);fs.writeFileSync(R,JSON.stringify(items));
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?vscode:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        provider.sipControls.set(S,control);provider.stateByDocument.set(S,state);provider.panelsByDocument.set(S,panel);
        const preserve=provider.preserveRefreshDraft.bind(provider);provider.preserveRefreshDraft=async(d,s,snap)=>{notes.push(snap);return preserve(d,s,snap);};
        const config=require('../package.json');assert.ok(config.activationEvents.includes('onCommand:spectralweb.reviewAndInsertLiteralSource'));assert.ok(config.contributes.commands.some(c=>c.command==='spectralweb.reviewAndInsertLiteralSource'));
        result=await commands.get('spectralweb.reviewAndInsertLiteralSource')();
        if(result?.recoveryDirectory)recoveries.add(result.recoveryDirectory);
        assert.equal(provider.localLiteralAdoption,undefined);assert.equal(provider.applyingEdit.size,0);
        assert.equal(fs.readFileSync(S,'utf8'),physical);assert.equal(fs.readFileSync(H,'utf8'),mode==='companion-race'?html+' ':html);
        if(mode==='ok'||mode==='unicode'||mode==='listener-race'){
            assert.equal(result?.status,'verified-unsaved-editors',warnings.join(' '));assert.equal(current,expected);assert.equal(rich.editorHtml,expectedHtml);assert.equal(nativeCalls,1);assert.equal(swapCalls,1);assert.equal(state.plainText,expected);assert.equal(state.sipSaveRequiresReview,true);assert.equal(state.conflicted,false);assert.equal(state.editorHtml,expectedHtml);assert.equal(state.autoRefreshedSource,expected);assert.equal(modals.length,1);assert.ok(modals[0].includes('before-rich')&&modals[0].includes('after-rich')&&modals[0].includes('"X"')&&modals[0].includes('"Y"'));
            assert.equal(fs.readFileSync(path.join(result.recoveryDirectory,'original-source.txt'),'utf8'),physical);assert.equal(fs.readFileSync(path.join(result.recoveryDirectory,'candidate-source.txt'),'utf8'),(unicode?'\uFEFF':'')+expected);assert.equal(fs.readFileSync(path.join(result.recoveryDirectory,'candidate-editor.fragment.txt'),'utf8'),expectedHtml);
        }else if(['lost','cas-refused'].includes(mode)){
            assert.equal(result?.status,'uncertain');assert.equal(current,expected);assert.equal(state.conflicted,true);assert.equal(state.combinedAdoptionUncertain,true);assert.equal(state.sipSaveRequiresReview,true);assert.equal(notes.length,1);assert.equal(nativeCalls,1);assert.equal(swapCalls,1);
        }else{
            assert.equal(current,source,mode);assert.equal(nativeCalls,mode==='native-refuse'?1:0,mode);assert.equal(swapCalls,0,mode);assert.equal(state.plainText,source);assert.equal(state.conflicted,false);
            if(!['picker-cancel','modal-cancel'].includes(mode))assert.ok(warnings.length,mode);
            if(['untrusted','dirty-source','dirty-rich','listener','auto-save'].includes(mode))assert.equal(picks,0);
        }
    }finally{provider?.sipControls.clear();for(const sub of subscriptions)sub.dispose?.();for(const p of recoveries){assert.ok(path.basename(p).startsWith('spectral-literal-adoption-'));fs.rmSync(p,{recursive:true,force:true});}fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    for(const mode of ['ok','unicode','listener-race','nonliteral','oversize','untrusted','auto-save','dirty-source','dirty-rich','listener','picker-cancel','modal-cancel','same-input','item-race','version-race','rich-race','save-race','companion-race','alias-race','probe-tamper','native-refuse','lost','cas-refused'])
        test('actual native local literal insertion command: '+mode,()=>scenario(mode));
};
