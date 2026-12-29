'use strict';
// Optional actual desktop: one pinned baseline and one saved worktree
// pair, actual webview and both virtual/local TextDocuments.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const vscode=require('vscode'),{createHistoricalDiffController}=require('../lib/vscodeHistoricalDiff');
const note=t=>'<button class="note-button" id="n" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,t)=>'<html><body><div id="editor">'+s+note(t)+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
module.exports=async function workingDiffNative(){
    const g=spawnSync('git',['--version'],{encoding:'utf8'});if(g.error?.code==='ENOENT'){console.log('SKIPPED: native working-copy review needs local Git executable.');return;}
    if(g.status!==0)throw Error('Local Git cannot run working-copy host fixture.');
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-working-diff-')),ctx={subscriptions:[]},S=path.join(dir,'program.js'),H=S+'.html',prompt=['HEAD','program.js','program.js.html'];
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    let panel,report,warning,done,timer;const opened=[],finished=new Promise(r=>{done=r;});
    const api={workspace:vscode.workspace,Uri:vscode.Uri,ViewColumn:vscode.ViewColumn,Range:vscode.Range,window:{
        async showOpenDialog(){return [vscode.Uri.file(dir)];},async showInputBox(){return prompt.shift();},showWarningMessage(m){warning=m;},
        async showTextDocument(doc,options){opened.push(doc);return vscode.window.showTextDocument(doc,options);},
        createWebviewPanel(...args){
            const real=vscode.window.createWebviewPanel(...args);panel=real;
            return {webview:{onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),postMessage:m=>real.webview.postMessage(m),
                set html(value){
                    const match=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                    if(!match){real.webview.html=value;if(/Saved working-copy review is stale/.test(value))done();return;}
                    report=JSON.parse(match[1]);
                    const driver='setTimeout(()=>{const button=t=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent===t);globalThis.addEventListener("message",e=>{if(e.data?.type!=="diffInputsChecked")return;if(e.data.message.includes("Opened read-only committed source"))button("Open saved working source")?.click();if(e.data.message.includes("Opened selected saved working source"))button("Recheck saved working files")?.click();});button("Open committed baseline source")?.click();},150);';
                    const digest=createHash('sha256').update(driver).digest('base64');
                    real.webview.html=value.replace(/script-src ([^;]+);/,(m,s)=>"script-src "+s+" 'sha256-"+digest+"';").replace('</body>',()=>'<script>'+driver+'</script></body>');
                },get html(){return real.webview.html;}
            },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
        }
    }};
    // After the verified saved source is opened, simulate an ordinary external
    // edit *in the disposable fixture* before the next explicit recheck.
    const show=api.window.showTextDocument;api.window.showTextDocument=async(doc,options)=>{
        const editor=await show(doc,options);if(doc.uri.scheme==='file')await fs.writeFile(S,'external later edit');return editor;
    };
    try{
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        await fs.writeFile(S,'x=1;');await fs.writeFile(H,html('x=1;','base'));git('add','.');git('commit','-qm','base');const baseline=git('rev-parse','HEAD').trim();
        await fs.writeFile(S,'x=2;');await fs.writeFile(H,html('x=2;','saved'));const index=await fs.readFile(path.join(dir,'.git','index'));
        await createHistoricalDiffController(api,ctx).openWorking();if(!panel)throw Error(warning??'Native working-copy review did not open.');
        try{await Promise.race([finished,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native working-copy navigation/invalidation timed out.')),30000);})]);}finally{clearTimeout(timer);}
        assert.equal(report.workingComparison.baseline.commit,baseline);assert.equal(opened[0].uri.scheme,'spectral-history');assert.equal(opened[0].getText(),'x=1;');
        assert.equal(opened[1].uri.scheme,'file');assert.equal(await fs.readFile(S,'utf8'),'external later edit');assert.equal(await fs.readFile(H,'utf8'),html('x=2;','saved'));assert.deepEqual(await fs.readFile(path.join(dir,'.git','index')),index);
        console.log('PASS: actual native working-copy visual review, committed and saved source navigation, external edit invalidation.');
    }finally{panel?.dispose();for(const sub of ctx.subscriptions)sub.dispose();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
