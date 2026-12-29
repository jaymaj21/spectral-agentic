'use strict';
// Optional real desktop WebviewPanel with native picker/modal fixture
// answers. Actual authored UI and host checks, no original file writes.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),vscode=require('vscode');
const {openPairedVisualDiffReview}=require('../lib/vscodeVisualDiff');
const {openPairedVisualMergeReview}=require('../lib/vscodeMergeReview');
const html=(source,note)=>'<html><body><div id="editor">'+source+'<button class="note-button" id="paired-note" data-message="'+Buffer.from(note).toString('base64')+'">N</button></div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source})+'</script></body></html>';
module.exports=async function testNativePairedReview(){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-paired-'));
    const inputs={},original=[];
    try{
        for(const [side,source] of [['base','x=1;y=2;'],['left','x=3;y=2;'],['right','x=1;y=4;']]){
            const p=path.join(dir,side+' conventional source.js'),h=p+'.html';
            await fs.writeFile(p,source);await fs.writeFile(h,html(source,side+' note'));
            inputs[side]=vscode.Uri.file(p);
            original.push([p,await fs.readFile(p)],[h,await fs.readFile(h)]);
        }
        for(const [mode,sides,open,type] of [['Diff',['left','right'],openPairedVisualDiffReview,'checkDiffInputs'],['Merge',['base','left','right'],openPairedVisualMergeReview,'checkInputs']]){
            const queue=sides.map(side=>[inputs[side]]),context={subscriptions:[]};
            let warnings=[],modals=[],pickCount=0,actualPanel,htmlData,resolve,resolveFresh,timeout,retry,created=0,restarts=0,oldDisposed=false;
            const ready=new Promise(r=>{resolve=r;}),freshReady=new Promise(r=>{resolveFresh=r;});
            function driven(value,driver){
                const hash=createHash('sha256').update(driver).digest('base64');
                return value.replace(/script-src ([^;]+);/,(m,s)=>"script-src "+s+" 'sha256-"+hash+"';").replace('</body>',()=>'<script>'+driver+'</script></body>');
            }
            const api={workspace:vscode.workspace,Uri:vscode.Uri,ViewColumn:vscode.ViewColumn,window:{
                async showOpenDialog(options){assert.match(options.title,/Paired/);pickCount++;return queue.shift();},
                async showWarningMessage(message,options,button){
                    if(options?.modal){modals.push(options.detail);return button;}
                    warnings.push(message);
                },
                createWebviewPanel(...args){
                    const real=vscode.window.createWebviewPanel(...args),index=created++;actualPanel=real;
                    context.subscriptions.push(real.webview.onDidReceiveMessage(m=>{
                        if(m.type===type){if(index===0)resolve();else resolveFresh();}
                        if(m.type==='restartStaleReview'&&index===0)restarts++;
                    }));
                    context.subscriptions.push(real.onDidDispose(()=>{if(index===0)oldDisposed=true;}));
                    return {webview:{
                        onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),
                        postMessage:m=>real.webview.postMessage(m),
                        set html(value){
                            const m=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                            if(!m){
                                if(value.includes('Start fresh review of these files')&&index===0){
                                    const driver='setTimeout(()=>{const b=document.getElementById("restart");if(b)b.click();},100);';
                                    real.webview.html=driven(value,driver);
                                }else real.webview.html=value;
                                return;
                            }
                            htmlData=JSON.parse(m[1]);
                            const driver='const fixtureRecheck=()=>{const b=Array.from(document.querySelectorAll("button")).find(x=>x.textContent==="Recheck original files");if(b)b.click();};window.addEventListener("message",e=>{if(e.data?.type==="spectralFixtureForceCheck")fixtureRecheck();});setTimeout(fixtureRecheck,150);';
                            real.webview.html=driven(value,driver);
                        },
                        get html(){return real.webview.html;}
                    },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
                }
            }};
            try{
                await open(api,context);
                assert.equal(warnings.length,0,warnings.join('; '));assert.ok(actualPanel);
                assert.equal(pickCount,sides.length);assert.equal(modals.length,1);
                for(const side of sides)assert.ok(modals[0].includes(JSON.stringify(inputs[side].fsPath+'.html')));
                assert.ok(htmlData);
                await Promise.race([ready,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Native paired '+mode+' review did not initialize/recheck')),15000);})]);
                for(const [p,b] of original)assert.deepEqual(await fs.readFile(p),b);
                clearTimeout(timeout);
                const old=actualPanel,right=inputs.right.fsPath,updated='x=1;y=7;',updatedHtml=html(updated,'fresh right note');
                await fs.writeFile(right,updated);await fs.writeFile(right+'.html',updatedHtml);
                // Trigger the real authored "Recheck" button; the stale page
                // driver then clicks the actual new narrow restart control.
                retry=setInterval(()=>{if(created===1)void Promise.resolve(old.webview.postMessage({type:'spectralFixtureForceCheck'})).catch(()=>{});},300);
                await Promise.race([freshReady,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Native stale '+mode+' review did not restart')),15000);})]);
                clearInterval(retry);
                for(let i=0;i<40&&!oldDisposed;i++)await new Promise(r=>setTimeout(r,50));
                assert.equal(created,2);assert.equal(restarts,1);assert.equal(modals.length,2);assert.equal(pickCount,sides.length);assert.ok(oldDisposed);
                const branch=mode==='Diff'?htmlData.branches.right:htmlData.webview.branches.right;
                assert.equal(branch.sourcePreview,updated);assert.equal(branch.richItems[0].notePreview,'fresh right note');
                for(const [p,b] of original)assert.deepEqual(await fs.readFile(p),p===right?Buffer.from(updated):p===right+'.html'?Buffer.from(updatedHtml):b);
                for(const [p,b] of original)await fs.writeFile(p,b);
                console.log('PASS: Native paired '+mode+' picks saved sources, confirms companions, renders, rechecks and restarts stale reviewed files without writes.');
            }finally{
                clearTimeout(timeout);clearInterval(retry);actualPanel?.dispose();
                for(const d of context.subscriptions)d.dispose?.();
            }
        }
    }finally{await fs.rm(dir,{recursive:true,force:true});}
};
