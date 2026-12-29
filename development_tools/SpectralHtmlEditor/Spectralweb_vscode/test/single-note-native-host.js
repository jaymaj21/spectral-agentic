'use strict';
// Optional genuine VS Code desktop webview fixture. File selection uses
// disposable fixture paths; the actual CSP-hashed local page issues the
// exact reviewed native messages. No source/companion writes by the host.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto');
const {openSingleNoteInspection,openSingleExplanationInspection}=require('../lib/vscodeSingleNoteContext');
const {declareNoteContext}=require('../lib/noteContextEvidence');
const {nativeNoteMarkup}=require('../lib/sipNativeNote');
const vscode=require('vscode');
const {prepareStyledText}=require('../lib/sipStyledText');
const {declareMediaContext,capturedMediaMarkup}=require('../lib/mediaContextEvidence');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
module.exports=async function testNativeSingleNoteContext(explanations=false){
    const subject=explanations?'explanation':'note',checkType=explanations?'checkSingleExplanationInputs':'checkSingleNoteInputs',statusType=explanations?'singleExplanationStatus':'singleNoteStatus';
    const savedPrefix='Saved complete current '+subject+' inspection:';
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-single-note-')),source=path.join(dir,'source.js'),companion=source+'.html',output=path.join(dir,'complete.json');
    const context={subscriptions:[]},queue=[[vscode.Uri.file(source)],[vscode.Uri.file(companion)]],s='x=1;',n=nativeNoteMarkup('capture','why <literal> 🦉',declareNoteContext(sha('earlier;'),'capture','why <literal> 🦉'));
    const mediaId='capture-card',markup=prepareStyledText({kind:'styled-text',id:mediaId,text:'Diagram <literal> 🦉'},mediaId).markup;
    const media=explanations?capturedMediaMarkup(markup,declareMediaContext(sha('earlier;'),mediaId,'styled-text',markup)):'';
    const originals=[Buffer.from(s),Buffer.from(html(s,s+n+nativeNoteMarkup('legacy','manual')+media))];
    let realPanel,view,warning,checks=0,results=0,resolveFinal;
    const loaded=new Promise(r=>{resolveFinal=r;});
    const api={workspace:vscode.workspace,Uri:vscode.Uri,Range:vscode.Range,ViewColumn:vscode.ViewColumn,window:{
        async showOpenDialog(){return queue.shift();},
        async showSaveDialog(){return vscode.Uri.file(output);},
        showWarningMessage(m){warning=m;},
        createWebviewPanel(...args){
            const real=vscode.window.createWebviewPanel(...args);realPanel=real;
            context.subscriptions.push(real.webview.onDidReceiveMessage(m=>{if(m.type===checkType&&++checks>=2&&results===1)resolveFinal();}));
            return {webview:{
                onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),
                postMessage:m=>{if(m.type===statusType&&m.kind==='result'&&m.message.startsWith(savedPrefix))results++;return real.webview.postMessage(m);},
                set html(value){
                    const d=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                    if(!d){real.webview.html=value;return;}view=JSON.parse(d[1]);
                    const driver='const timer=setInterval(()=>{const btn=text=>Array.from(document.querySelectorAll("button")).find(x=>x.textContent===text),save=btn('+JSON.stringify('Save complete '+subject+' inspection')+');if(!save||save.disabled||!document.querySelector(".captured-note-context .decision")'+
                        (explanations?'||!document.querySelector(".captured-media-context .decision")':'')+')return;clearInterval(timer);globalThis.addEventListener("message",e=>{if(e.data?.type==='+JSON.stringify(statusType)+'&&e.data.kind==="result"&&e.data.message.startsWith('+JSON.stringify(savedPrefix)+'))btn("Recheck original files")?.click();});save.click();},100);';
                    const hash=createHash('sha256').update(driver).digest('base64');
                    real.webview.html=value.replace(/script-src ([^;]+);/,(m,p)=>"script-src "+p+" 'sha256-"+hash+"';").replace('</body>',()=>'<script>'+driver+'</script></body>');
                },get html(){return real.webview.html;}
            },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
        }
    }};
    try{
        await fs.writeFile(source,originals[0]);await fs.writeFile(companion,originals[1]);
        await (explanations?openSingleExplanationInspection:openSingleNoteInspection)(api,context);
        if(!realPanel)throw Error(warning??'Native current note inspection did not open.');
        let timer;try{await Promise.race([loaded,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native current note inspection did not render/check/export')),30000);})]);}finally{clearTimeout(timer);}
        const a=JSON.parse(await fs.readFile(output,'utf8'));
        assert.equal(view.queue.summary.notes,2);assert.equal(view.queue.summary.needsInspection,1);
        assert.equal(a.binding.evidenceSha256,view.binding.evidenceSha256);assert.equal(a.allRecords.length,explanations?3:2);if(explanations){assert.equal(view.mediaQueue.summary.svgAnnotations,1);assert.equal(view.mediaQueue.summary.needsInspection,1);}assert.equal(a.reviewTemplate,undefined);
        assert.equal(results,1);assert.deepEqual(await Promise.all([source,companion].map(x=>fs.readFile(x))),originals);
        console.log('PASS: actual VS Code current captured '+subject+' webview, native new-file audit, untouched source/companion.');
    }finally{realPanel?.dispose();for(const d of context.subscriptions)d.dispose();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
