'use strict';
// Optional actual desktop host: real webview conflict rounds, shared
// worker/virtual source provider, explicit new-only annotation audit.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const vscode=require('vscode'),{createHistoricalMergeController}=require('../lib/vscodeHistoricalMerge');
const note=t=>'<button class="note-button" id="n" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,t)=>'<html><body><div id="editor">'+s+note(t)+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
module.exports=async function historicalMergeNative(){
    const g=spawnSync('git',['--version'],{encoding:'utf8'});if(g.error?.code==='ENOENT'){console.log('SKIPPED: native historical merge needs local Git executable.');return;}
    if(g.status!==0)throw Error('Local Git cannot run historical native merge fixture.');
    const sandbox=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-history-merge-')),dir=path.join(sandbox,'repo'),outside=path.join(sandbox,'exports'),ctx={subscriptions:[]};
    await fs.mkdir(dir);await fs.mkdir(outside);
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    const S=path.join(dir,'program.js'),H=S+'.html',A=path.join(dir,'history-audit.json'),prompt=[];
    let panel,report,opened,warning,done,timer;const complete=new Promise(r=>{done=r;});
    const api={workspace:vscode.workspace,Uri:vscode.Uri,ViewColumn:vscode.ViewColumn,Range:vscode.Range,window:{
        async showOpenDialog(o){assert.ok(o.canSelectFolders);return [vscode.Uri.file(dir)];},
        async showInputBox(){return prompt.shift();},async showSaveDialog(){return vscode.Uri.file(A);},showWarningMessage(m){warning=m;},
        async showTextDocument(doc,options){opened=doc;return vscode.window.showTextDocument(doc,options);},
        createWebviewPanel(...args){
            const real=vscode.window.createWebviewPanel(...args);panel=real;
            return {webview:{
                onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),
                postMessage:m=>real.webview.postMessage(m),
                set html(value){
                    const match=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                    if(!match){real.webview.html=value;return;}
                    report=JSON.parse(match[1]);
                    if(report.webview?.exported){real.webview.html=value;done();return;}
                    const action=report.approvalTemplate?'const label=Array.from(document.querySelectorAll("label")).find(x=>x.textContent.includes("I reviewed both exact outputs"));const input=label?.querySelector("input");if(input){input.checked=true;input.dispatchEvent(new Event("change"));button("Export verified pair")?.click();}':report.status==='needs-source-choices'?'Array.from(document.querySelectorAll("input")).filter(x=>x.type==="radio"&&x.name.startsWith("source-")&&x.value==="left").forEach(x=>{x.checked=true;x.dispatchEvent(new Event("change"));});button("Apply choices to preview")?.click();':
                        report.status==='needs-rich-choices'?'Array.from(document.querySelectorAll("input")).filter(x=>x.type==="radio"&&x.name.startsWith("rich-")&&x.value==="right").forEach(x=>{x.checked=true;x.dispatchEvent(new Event("change"));});button("Apply choices to preview")?.click();':
                        'globalThis.addEventListener("message",e=>{if(e.data?.type==="mergeReviewChecked"&&e.data.message.includes("Opened read-only committed source"))button("Save complete annotation audit")?.click();if(e.data?.type==="mergeReviewAuditResult")button("Prepare export to new folder")?.click();});Array.from(document.querySelectorAll("button")).filter(b=>b.textContent==="Open committed source").at(-1)?.click();';
                    const driver='setTimeout(()=>{const button=t=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent===t);'+action+'},150);';
                    const digest=createHash('sha256').update(driver).digest('base64');
                    real.webview.html=value.replace(/script-src ([^;]+);/,(m,s)=>"script-src "+s+" 'sha256-"+digest+"';").replace('</body>',()=>'<script>'+driver+'</script></body>');
                },get html(){return real.webview.html;}
            },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
        }
    }};
    try{
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        async function write(s,t){await fs.writeFile(S,s);await fs.writeFile(H,html(s,t));git('add','.');git('commit','-qm',t);return git('rev-parse','HEAD').trim();}
        const base=await write('x=1;y=2;','base');git('checkout','-qb','left',base);const left=await write('x=3;y=2;','left');git('checkout','-qb','right',base);const right=await write('x=4;y=5;','right');
        await fs.writeFile(S,'dirty source');await fs.writeFile(H,'dirty companion');const index=await fs.readFile(path.join(dir,'.git','index'));
        prompt.push(base,left,right,'program.js','program.js.html');await createHistoricalMergeController(api,ctx).open();if(!panel)throw Error(warning??'Native historical merge did not open.');
        try{await Promise.race([complete,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native historical merge rounds/navigation/audit did not finish.')),30000);})]);}finally{clearTimeout(timer);}
        assert.equal(report.status,'verified-combined-preview');assert.equal(report.complete.source,'x=3;y=5;');assert.equal(opened.uri.scheme,'spectral-history');assert.equal(opened.getText(),'x=4;y=5;');
        assert.equal(JSON.parse(await fs.readFile(A,'utf8')).gitHistory.right.commit,right);
        const out=report.webview.exported;assert.equal(await fs.readFile(path.join(out.directory,out.sourceName),'utf8'),'x=3;y=5;');assert.equal(JSON.parse(await fs.readFile(path.join(out.directory,out.receiptName),'utf8')).gitHistory.right.commit,right);assert.deepEqual(await fs.readFile(path.join(dir,'.git','index')),index);assert.equal(await fs.readFile(S,'utf8'),'dirty source');assert.equal(await fs.readFile(H,'utf8'),'dirty companion');
        console.log('PASS: actual native historical three-way conflict rounds, read-only virtual navigation, exact audit and native-approved new-only pair.');
    }finally{panel?.dispose();for(const sub of ctx.subscriptions)sub.dispose();await fs.rm(sandbox,{recursive:true,force:true,maxRetries:5});}
};
