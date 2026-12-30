'use strict';
// Optional genuine VS Code desktop webview fixture. Only file pickers
// are replaced; a test-only CSP-hashed driver checks UI DOM/fixed
// check/audit buttons. Original files untouched; new disposable JSON audit only.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {openVisualDiffReview}=require('../lib/vscodeVisualDiff');
const vscode=require('vscode');
const note=t=>'<button class="note-button" id="note" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const png=require('./review-png-thumbnail-tests').img(require('./review-png-thumbnail-tests').png());
const svg='<svg id="diagram" viewBox="0 0 40 20"><rect width="10" height="10" fill="red"/></svg>';
const attachment=i=>'<a id="native-attachment" class="spectral-attachment" download="'+(i?'later':'earlier')+'.bin" href="data:application/octet-stream;base64,AAE=">file</a>';
const video=i=>'<video id="native-video" controls="" src="data:video/webm;base64,'+(i?'AgM=':'AAE=')+'"></video>';
const html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
module.exports=async function testNativeVisualDiff(){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-diff-'));
    const paths=[],bytes=[],queue=[],context={subscriptions:[]};
    const auditPath=path.join(dir,"native-diff-audit.json"),declaredPath=path.join(dir,"native-diff-declared.json");
    let auditResults=0;
    let actualPanel,report,lastWarning,checks=0,resolveFinal;
    const loaded=new Promise(r=>{resolveFinal=r;});
    const api={workspace:vscode.workspace,Uri:vscode.Uri,ViewColumn:vscode.ViewColumn,window:{
        async showOpenDialog(options){
            if(String(options?.title??'').startsWith('Check declared annotation')){
                const a=JSON.parse(await fs.readFile(auditPath,'utf8')),declared=a.reviewTemplate;
                if(declared.decisions.length)declared.decisions[0].status='reviewed';
                await fs.writeFile(declaredPath,JSON.stringify(declared));return [vscode.Uri.file(declaredPath)];
            }
            return queue.shift();
        },
        async showSaveDialog(){return vscode.Uri.file(auditPath);},
        showWarningMessage(m){lastWarning=m;},
        createWebviewPanel(...args){
            const real=vscode.window.createWebviewPanel(...args);actualPanel=real;
            context.subscriptions.push(real.webview.onDidReceiveMessage(m=>{
                if(m.type==='checkDiffInputs'&&++checks>=2&&auditResults===2)resolveFinal();
            }));
            return {webview:{
                onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),
                postMessage:m=>{if(m.type==="diffAuditResult")auditResults++;return real.webview.postMessage(m);},
                set html(value){
                    const d=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                    if(!d){real.webview.html=value;return;}
                    report=JSON.parse(d[1]);
                    const driver='setTimeout(()=>{document.querySelectorAll("details").forEach(x=>x.open=true);const t=setInterval(()=>{const im=document.querySelector(".raster-thumbnail img");if(document.querySelector(".diagram-thumbnail svg")&&im?.complete&&im.naturalWidth===1&&im.naturalHeight===1&&document.body.textContent.includes("Embedded payload bytes identical")&&document.body.textContent.includes("Embedded payload bytes changed")&&!document.querySelector("video, a[href^=data]")){const btn=text=>Array.from(document.querySelectorAll("button")).find(x=>x.textContent===text);if(!document.querySelector(".spectral-source-lane")){btn("Open source-aligned preview")?.click();return;}const lines=Array.from(document.querySelectorAll(".spectral-lane-code")).map(x=>x.textContent);if(lines.length!==2||lines[0]!=="x=1;"||lines[1]!=="x=2;"||document.querySelectorAll(".spectral-lane-card svg").length!==2)return;clearInterval(t);let n=0;globalThis.addEventListener("message",e=>{if(e.data?.type!=="diffAuditResult")return;n++;if(n===1&&e.data.message.includes("Saved complete audit:"))btn("Check review declarations")?.click();if(n===2&&e.data.message.includes("marked reviewed"))btn("Recheck original files")?.click();});btn("Save complete annotation audit")?.click();}},100);},100);';
                    const hash=createHash('sha256').update(driver).digest('base64');
                    real.webview.html=value.replace(/script-src ([^;]+);/,(m,s)=>"script-src "+s+" 'sha256-"+hash+"';")
                        .replace('</body>',()=>'<script>'+driver+'</script></body>');
                },get html(){return real.webview.html;}
            },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
        }
    }};
    try{
        for(const [i,s] of ['x=1;','x=2;'].entries())for(const [ext,content] of [['js',s],['html',html(s,s+note(i?'later':'earlier')+svg+png+attachment(i)+video(i))]]){
            const p=path.join(dir,i+'.'+ext);paths.push(p);bytes.push(Buffer.from(content));await fs.writeFile(p,content);queue.push([vscode.Uri.file(p)]);
        }
        await openVisualDiffReview(api,context);
        if(!actualPanel)throw Error(lastWarning??'Native visual diff panel did not open.');
        let timer;try{await Promise.race([loaded,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native visual diff UI did not render/check inputs')),30000);})]);}finally{clearTimeout(timer);}
        assert.equal(report.source.status,'changed');assert.equal(report.rich.summary.modified,3);
        assert.ok(report.branches.left.richItems.find(x=>x.kind==='video')?.embeddedPayload?.state==='embedded-bytes');assert.ok(report.branches.left.diagramThumbnails);assert.equal(report.branches.left.rasterThumbnails,1);assert.deepEqual(await Promise.all(paths.map(p=>fs.readFile(p))),bytes);
        const audit=JSON.parse(await fs.readFile(auditPath,'utf8')),declared=JSON.parse(await fs.readFile(declaredPath,'utf8'));
        assert.equal(audit.binding.comparisonId,report.inputId);assert.equal(audit.allRecords.length,audit.binding.recordCount);
        assert.equal(declared.decisions[0].status,'reviewed');assert.equal(auditResults,2);
        console.log('PASS: actual VS Code two-way diff webview, safe thumbnails and source-aligned rich lanes, inert embedded attachment/video evidence, complete audit/declaration controls, untouched inputs.');
    }finally{actualPanel?.dispose();for(const d of context.subscriptions)d.dispose();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
