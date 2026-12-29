'use strict';
// Optional physical native smoke. The only fixture-local substitutions are
// the human grant/approval answers; real VS Code document, rich renderer,
// source proposal TCP, verified native insertion and Undo are exercised.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),vscode=require('vscode');
const {buildSpectralHtmlDocument}=require('../extension'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
const {createSourceProposalSession}=require('../lib/sipSourceProposalSession'),{createReadOnlySourceProposalAdapter}=require('../lib/vscodeSourceProposalAdapter'),{startSipLoopback}=require('../lib/sipLoopback'),{runLocalLiteralAdoption}=require('../lib/vscodeLiteralSourceAdoption'),{sendRequest}=require('../sip_client.cjs');
async function sourceProposalNativeHost({source,providerFor,messages,until,close}){
    const before='ab',note=nativeNoteMarkup('native-proposal-note','Existing explanation'),html=buildSpectralHtmlDocument({sourceFileName:'RemoteProposal.js',sourceUri:source.toString(),plainText:before,editorHtml:'a'+note+'b'});
    await fs.writeFile(source.fsPath,before);await fs.writeFile(source.fsPath+'.html',html);
    let provider,control,session,listener,result,warning;
    try{
        await vscode.commands.executeCommand('spectralweb.openRichEditor',source);
        await until(()=>providerFor()?.stateByDocument.get(source.toString())?.refreshReady,'actual source proposal rich opening ready');
        provider=providerFor();control=provider.sipControls.get(source.toString());
        // Fixture-only explicit grant on a disposable file. No gateway from
        // untrusted message to session creation; use the actual product adapter.
        session=await createSourceProposalSession(createReadOnlySourceProposalAdapter(vscode,provider,control,u=>vscode.Uri.file(u.fsPath+'.html')));
        control.session=session;control.sessionKind='source-proposal';listener=await startSipLoopback(session);control.listener=listener;
        const send=(id,op,args={})=>sendRequest({port:listener.port,request:{v:1,id,op,token:session.token,...args}});
        const hello=await send('native-h','hello');assert.deepEqual(hello.result.grants,['source.propose']);
        const items=['before-rich','after-rich'].map((affinity,i)=>({target:{kind:'index',index:'1.1',space:'source',affinity},payload:{kind:'source',text:i?'Y':'X',eol:'verbatim'}}));
        const pending=await send('native-p','source.propose',{doc:hello.result.doc,baseRevision:hello.result.revision,items});
        assert.equal(pending.result.applied,false);assert.equal(pending.result.sourceChanged,false);assert.equal(pending.result.status,'pending-local-review');
        assert.equal(control.document.getText(),before);assert.equal(control.document.isDirty,false);assert.equal(await fs.readFile(source.fsPath,'utf8'),before);assert.equal(await fs.readFile(source.fsPath+'.html','utf8'),html);
        const taken=await session.takeForLocalReview();assert.equal(taken.status,'requires-local-approval');await provider.stopSipControl(control);assert.equal(control.session,null);assert.ok(session.isRevoked());
        const api={workspace:vscode.workspace,Position:vscode.Position,EndOfLine:vscode.EndOfLine,ViewColumn:vscode.ViewColumn,window:{
            showOpenDialog:()=>{throw Error('Incoming local review must not use a file picker.');},showTextDocument:(...args)=>vscode.window.showTextDocument(...args),
            showWarningMessage:async(m,o,b)=>{if(o?.modal){assert.match(o.detail,/Incoming staged proposal/);assert.match(o.detail,/before-rich/);assert.match(o.detail,/after-rich/);return b;}warning=m;},showInformationMessage:()=>{}}};
        result=await runLocalLiteralAdoption(api,provider,u=>vscode.Uri.file(u.fsPath+'.html'),{incoming:taken,targetControl:control});
        assert.equal(result?.status,'verified-unsaved-editors',warning);assert.equal(control.document.getText(),'aXYb');assert.equal(control.document.isDirty,true);
        assert.ok(messages.some(m=>m.type==='richRefreshProbeResult'&&m.ok));const receipt=messages.find(m=>m.type==='richRefreshApplyResult'&&m.ok);
        assert.equal(receipt.snapshot.editorHtml,'aX'+note+'Yb');assert.equal(await fs.readFile(source.fsPath,'utf8'),before);assert.equal(await fs.readFile(source.fsPath+'.html','utf8'),html);
        await vscode.window.showTextDocument(control.document,{preview:false});await vscode.commands.executeCommand('undo');await until(()=>control.document.getText()===before,'source proposal native undo');
        assert.equal(await fs.readFile(source.fsPath,'utf8'),before);assert.equal(await fs.readFile(source.fsPath+'.html','utf8'),html);
        await close();await vscode.commands.executeCommand('workbench.action.focusPreviousGroup');await close();
        console.log('PASS actual TCP source proposal, local one-shot token revoke, real native/rich unsaved adoption and explicit Undo.');
    }finally{
        if(provider&&control&&(control.session||control.listener))await provider.stopSipControl(control);
        else if(listener)await listener.stop();
        if(result?.recoveryDirectory)await fs.rm(result.recoveryDirectory,{recursive:true,force:true,maxRetries:5});
    }
}
module.exports=sourceProposalNativeHost;
