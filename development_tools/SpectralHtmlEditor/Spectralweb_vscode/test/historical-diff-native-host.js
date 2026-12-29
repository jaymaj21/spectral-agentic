'use strict';
// Optional native VS Code desktop regression. Real local Git + worker,
// real content provider/read-only editor, real webview; pickers supplied
// by fixture and test-only CSP-hashed UI driver.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const vscode=require('vscode');
const {createHistoricalDiffController}=require('../lib/vscodeHistoricalDiff');
const note=t=>'<button class="note-button" id="n" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const layer=(s,t)=>'<html><body><div id="editor">'+s+note(t)+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
module.exports=async function historicalNative(){
    const g=spawnSync('git',['--version'],{encoding:'utf8'});
    if(g.error?.code==='ENOENT'){console.log('SKIPPED: native historical Git review needs local Git executable.');return;}
    if(g.status!==0)throw Error('Local Git cannot run historical host fixture.');
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-git-history-')),ctx={subscriptions:[]};
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    let panel,warning,report,opened,done,timer;
    const finished=new Promise(r=>{done=r;});
    const D=path.join(dir,'audit.json'),S=path.join(dir,'program.js'),H=S+'.html',prompt=[];
    const api={workspace:vscode.workspace,Uri:vscode.Uri,ViewColumn:vscode.ViewColumn,Range:vscode.Range,window:{
        async showOpenDialog(){return [vscode.Uri.file(dir)];},
        async showInputBox(){return prompt.shift();},
        async showSaveDialog(){return vscode.Uri.file(D);},
        showWarningMessage(m){warning=m;},
        async showTextDocument(doc,options){opened={doc,options};return vscode.window.showTextDocument(doc,options);},
        createWebviewPanel(...args){
            const real=vscode.window.createWebviewPanel(...args);panel=real;
            return {webview:{
                onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),
                postMessage:m=>{if(m.type==='diffAuditResult'&&opened)done();return real.webview.postMessage(m);},
                set html(value){
                    const d=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                    if(!d){real.webview.html=value;return;}
                    report=JSON.parse(d[1]);
                    const driver='setTimeout(()=>{const button=t=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent===t);globalThis.addEventListener("message",e=>{if(e.data?.type==="diffInputsChecked"&&e.data.message.includes("Opened read-only committed source"))button("Save complete annotation audit")?.click();});button("Open right committed source")?.click();},150);';
                    const digest=createHash('sha256').update(driver).digest('base64');
                    real.webview.html=value.replace(/script-src ([^;]+);/,(m,s)=>"script-src "+s+" 'sha256-"+digest+"';").replace('</body>',()=>'<script>'+driver+'</script></body>');
                },get html(){return real.webview.html;}
            },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
        }
    }};
    try{
        git('init','-q');git('config','user.name','Spectral fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        await fs.writeFile(S,'x=1;');await fs.writeFile(H,layer('x=1;','earlier'));git('add','.');git('commit','-qm','earlier');const a=git('rev-parse','HEAD').trim();
        await fs.writeFile(S,'x=2;');await fs.writeFile(H,layer('x=2;','later'));git('add','.');git('commit','-qm','later');const b=git('rev-parse','HEAD').trim();
        await fs.writeFile(S,'dirty checkout');await fs.writeFile(H,'dirty companion');const index=await fs.readFile(path.join(dir,'.git','index'));
        prompt.push(a,b,'program.js','program.js.html');await createHistoricalDiffController(api,ctx).open();
        if(!panel)throw Error(warning??'Native historical visual diff did not open.');
        try{await Promise.race([finished,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native historical navigation/audit did not complete.')),30000);})]);}finally{clearTimeout(timer);}
        assert.equal(report.history.right.commit,b);assert.equal(opened.doc.uri.scheme,'spectral-history');assert.equal(opened.doc.getText(),'x=2;');assert.equal(opened.doc.isDirty,false);
        assert.equal((JSON.parse(await fs.readFile(D,'utf8'))).gitHistory.right.commit,b);
        assert.equal(await fs.readFile(S,'utf8'),'dirty checkout');assert.equal(await fs.readFile(H,'utf8'),'dirty companion');assert.deepEqual(await fs.readFile(path.join(dir,'.git','index')),index);
        console.log('PASS: actual native historical Git webview, read-only committed source navigation, new-only audit and untouched checkout.');
    }finally{panel?.dispose();for(const d of ctx.subscriptions)d.dispose();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
