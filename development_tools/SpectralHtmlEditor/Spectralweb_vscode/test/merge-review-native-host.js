'use strict';
// Optional genuine VS Code WebviewPanel regression; production command
// handler/renderer, real host messages. Test replaces ONLY file dialogs
// and injects a trusted fixture click driver into the rendered panel.
// No real user files or source export. Disposable audit JSON only. Requires VS Code desktop executable.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {openVisualMergeReview}=require('../lib/vscodeMergeReview');
const vscode=require('vscode');
const diagram='<svg id="diagram" viewBox="0 0 40 20"><rect width="10" height="10" fill="red"/></svg>';
const note=(t)=>'<button class="note-button" id="review-note" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',plainText:s})+'</script></body></html>';
// Authored fixture click driver, stringified below. It receives only
// synthetic expected literal text; no user data or general executor.
function fixtureDriver(status,rightLiteral){
    setTimeout(()=>{
        const btn=text=>Array.from(document.querySelectorAll('button')).find(x=>x.textContent===text);
        if(status==='needs-source-choices'){
            document.querySelector('input[name="source-0"][value="left"]')?.click();
            btn('Apply choices to preview')?.click();return;
        }
        if(status==='needs-rich-choices'){
            const f=Array.from(document.querySelectorAll('fieldset')).find(x=>x.querySelector('legend')?.textContent==='Annotation native-explanation');
            if(!f||!Array.from(f.querySelectorAll('pre')).some(x=>x.textContent===rightLiteral)||
                !f.textContent.includes('literal text unchanged · style changed: bold')||
                !f.textContent.includes('literal text changed · style unchanged'))return;
            document.querySelectorAll('input[name^="rich-"][value="right"]').forEach(x=>x.click());
            btn('Apply choices to preview')?.click();return;
        }
        const section=title=>Array.from(document.querySelectorAll('section')).find(x=>x.querySelector('h2')?.textContent===title);
        const p=section('Verified exact output'),o=section('Annotations in the verified output');
        const shows=s=>s&&Array.from(s.querySelectorAll('pre')).some(x=>x.textContent===rightLiteral);
        if(!shows(p)||!shows(o)||!p.querySelector('.diagram-thumbnail svg'))return;
        const merged=btn('Open merged source-aligned preview');if(!merged)return;merged.click();
        const laneTimer=setInterval(()=>{
            const line=p.querySelector('.spectral-lane-code');
            if(line?.textContent!=='x=3;y=5;'||!p.querySelector('.spectral-lane-card svg')||
                !Array.from(p.querySelectorAll('.spectral-lane-description')).some(n=>n.textContent===rightLiteral))return;
            clearInterval(laneTimer);
        const filter=o.querySelector('select[aria-label="Filter output annotations"]'),search=o.querySelector('input[aria-label="Search output annotations"]');
        if(!filter||!search)return;
        filter.value='all';filter.dispatchEvent(new Event('change'));
        search.value='Updated invariant';search.dispatchEvent(new Event('input'));
        if(Array.from(o.querySelectorAll('.decision')).filter(x=>!x.hidden).length!==1)return;
        const save=btn('Save complete annotation audit'),check=btn('Check review declarations');
        if(!save||!check)return;
        let auditResults=0;
        globalThis.addEventListener('message',e=>{
            if(e.data?.type!=='mergeReviewAuditResult')return;
            auditResults++;
            if(auditResults===1&&e.data.message.includes('Saved complete audit:'))check.click();
            if(auditResults===2&&e.data.message.includes('marked reviewed'))btn('Recheck original files')?.click();
        });
        save.click();
        },100);
    },100);
}
module.exports=async function testNativeMergeReview(){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-native-merge-'));
    const sources=['x=1;y=2;','x=3;y=2;','x=4;y=5;'],texts=['base','left','right'];
    const {prepareStyledText}=require('../lib/sipStyledText');
    const literal=['  Ancestor literal <b> & 🦉  \nOriginal invariant.','  Ancestor literal <b> & 🦉  \nOriginal invariant.',
        '  Right literal <script> & 🦉  \nUpdated invariant.'];
    const styled=literal.map((text,i)=>prepareStyledText({kind:'styled-text',text,style:{bold:i===1}},'native-explanation').markup);

    const paths=[],bytes=[],queue=[],context={subscriptions:[]};
    const auditPath=path.join(dir,"native-audit.json"),reviewPath=path.join(dir,"native-declaration.json");
    let auditResults=0;
    let actualPanel,finalData,renderedData,checkCount=0,lastWarning,resolveFinal;
    const loaded=new Promise(resolve=>{resolveFinal=resolve;});
    const api={workspace:vscode.workspace,ViewColumn:vscode.ViewColumn,window:{
        async showOpenDialog(options){
            if(String(options?.title??'').startsWith('Check declared annotation')){
                const a=JSON.parse(await fs.readFile(auditPath,'utf8')),declared=a.reviewTemplate;
                if(declared.decisions.length)declared.decisions[0].status='reviewed';
                await fs.writeFile(reviewPath,JSON.stringify(declared));
                return [vscode.Uri.file(reviewPath)];
            }
            return queue.shift();
        },
        async showSaveDialog(){return vscode.Uri.file(auditPath);},
        showWarningMessage(m){lastWarning=m;},
        createWebviewPanel(...args){
            const real=vscode.window.createWebviewPanel(...args);actualPanel=real;
            context.subscriptions.push(real.webview.onDidReceiveMessage(m=>{
                if(m.type==='checkInputs'){checkCount++;if(renderedData?.status==='verified-combined-preview'&&m.revision===renderedData.webview.revision&&checkCount>=4&&auditResults===2){finalData=renderedData;resolveFinal();}}
            }));
            return {webview:{
                onDidReceiveMessage:f=>real.webview.onDidReceiveMessage(f),
                postMessage:m=>{if(m.type==='mergeReviewAuditResult')auditResults++;return real.webview.postMessage(m);},
                set html(value){
                    const data=value.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
                    if(!data){real.webview.html=value;return;}
                    renderedData=JSON.parse(data[1]);
                    // Trusted fixture only: exercise the actual UI's
                    // radio choice and Apply button in Chromium webview.
                    const status=renderedData.status;
                    if(['needs-source-choices','needs-rich-choices','verified-combined-preview'].includes(status)){
                        const driver='('+fixtureDriver.toString()+')('+JSON.stringify(status)+','+JSON.stringify(literal[2]).replace(/</g,'\\u003c')+');';
                        const hash=createHash('sha256').update(driver).digest('base64');
                        value=value.replace(/script-src ([^;]+);/,(m,s)=>"script-src "+s+" 'sha256-"+hash+"';")
                            .replace('</body>',()=>'<script>'+driver+'</script></body>');
                    }
                    real.webview.html=value;
                },
                get html(){return real.webview.html;}
            },onDidDispose:f=>real.onDidDispose(f),onDidChangeViewState:f=>real.onDidChangeViewState(f),dispose:()=>real.dispose()};
        }
    }};
    try{
        for(let i=0;i<3;i++)for(const [ext,content] of [['js',sources[i]],['html',html(sources[i],sources[i]+note(texts[i])+diagram+styled[i])]]){
            const p=path.join(dir,i+'.'+ext);paths.push(p);bytes.push(Buffer.from(content));await fs.writeFile(p,content);queue.push([vscode.Uri.file(p)]);
        }
        await openVisualMergeReview(api,context);
        if(!actualPanel)throw Error(lastWarning??'Native merge panel did not open.');
        let timer;
        try{await Promise.race([loaded,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native merge review UI did not complete source/rich choices')),30000);})]);}
        finally{clearTimeout(timer);}
        assert.ok(checkCount>=3);assert.equal(finalData.complete.source,'x=3;y=5;');
        assert.equal(finalData.complete.companion,html('x=3;y=5;','x=3;y=5;'+note('right')+diagram+styled[2]));
        assert.equal(finalData.outputAnnotationProvenance.records.find(x=>x.id==='review-note').origin.side,'right');
        assert.equal(finalData.outputAnnotationProvenance.records.find(x=>x.id==='native-explanation').styledExplanation.text,literal[2]);
        const audit=JSON.parse(await fs.readFile(auditPath,'utf8')),declared=JSON.parse(await fs.readFile(reviewPath,'utf8'));
        assert.equal(audit.binding.evidenceSha256,finalData.outputAnnotationProvenance.evidenceSha256);
        assert.equal(audit.allRecords.length,audit.binding.recordCount);assert.equal(declared.decisions[0].status,'reviewed');
        assert.equal(auditResults,2);
        assert.deepEqual(await Promise.all(paths.map(p=>fs.readFile(p))),bytes);
        console.log('PASS: actual VS Code WebviewPanel source/rich choices, verified source-aligned merged preview, audit save/declaration check, exact untouched inputs.');
    }finally{actualPanel?.dispose();for(const d of context.subscriptions)d.dispose();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
