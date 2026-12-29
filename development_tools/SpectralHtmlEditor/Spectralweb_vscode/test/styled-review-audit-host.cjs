'use strict';
// Disposable actual host driver for the independent Python audit.
// Inputs are synthetic; always delete temporary fixtures and export.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {openMergeReviewPanel}=require('../lib/vscodeMergeReview');
const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview');
const {runPage,unpack}=require('./semantic-review-page-tests');
const sides=['base','left','right'];
const source=['threshold=10;\nreturn Math.max(value - threshold, 0);','threshold=12;\nreturn Math.max(value - threshold, 0);','threshold=15;\nreturn Math.max(value - threshold, 1);'];
const literal=['  Threshold is 10 in the ancestor.\n  Review the lower-bound calculation.','  Threshold is 10 in the ancestor.\n  Review the lower-bound calculation.',
    '  Threshold is 15 in this branch.\n  Review if the merged source uses a different value.\n  Literal <b> and & remain text, not markup.'];
const style=[{}, {bold:true,underline:true}, {}];
const tailText=['Independent explanation','Independent explanation','Independent update: the lower bound is 1.'];
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const outer=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const idx=index=>({kind:'index',space:'source',index,affinity:'after-rich'});
function offlinePage(page){
    const {data,js}=unpack(page);
    // No live host. Keep search and filters usable, never export or
    // navigate. Deliberately replace synthetic temp path labels only.
    for(const side of sides){data.webview.branches[side].sourceName='Synthetic '+side+' source';data.webview.branches[side].companionName='Synthetic '+side+' companion';}
    data.webview.session='illustrative-no-live-host';data.approvalTemplate=null;
    const json=JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    const shim='const acquireVsCodeApi=()=>Object.freeze({postMessage(){/* offline illustrative demo */}});\n';
    const disable='\n(()=>{const visit=n=>{if(n.tagName&&((n.tagName.toUpperCase()==="BUTTON")||(n.tagName.toUpperCase()==="INPUT"&&n.type!=="search")))n.disabled=true;for(const c of Array.from(n.children??[]))visit(c);};visit(document.body);})();';
    const script=shim+js+disable,oldHash=createHash('sha256').update(js).digest('base64'),newHash=createHash('sha256').update(script).digest('base64');
    const result=page.replace(/<script type="application\/json" id="review-data">[\s\S]*?<\/script><script>[\s\S]*?<\/script>/,()=>'<script type="application/json" id="review-data">'+json+'</script><script>'+script+'</script>')
        .replace("script-src 'sha256-"+oldHash+"'","script-src 'sha256-"+newHash+"'")
        .replace('</header>','<p class="warn">Offline illustrative actual native merge review with synthetic code and explanation alternatives. Intentionally choose source threshold 12 and a right-branch explanation referring to 15: review the changed local context, not proof of correctness. No live host, export or file writes. Buttons and choices disabled; search and filters remain usable.</p></header>');
    const vm=runPage(result,{webview:true});
    assert.equal(vm.messages.length,0);assert.ok(vm.all().filter(x=>x.tagName==='button').every(x=>x.disabled));
    assert.ok(vm.all().filter(x=>x.type==='radio').every(x=>x.disabled));assert.ok(vm.all().filter(x=>x.type==='search').every(x=>!x.disabled));
    assert.ok(vm.all().some(x=>x.tagName==='pre'&&x.textContent===literal[2]));
    return result;
}
async function main(){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-styled-review-audit-'));
    let panel;const context={subscriptions:[]},files={},original=[],markup=[],queue=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p});
    const api={workspace:{textDocuments:[],isTrusted:true},ViewColumn:{Beside:-2},window:{
        createWebviewPanel(){return panel={webview:{html:'',onDidReceiveMessage(f){this.receive=f;return {dispose(){}};},postMessage(){return true;}},onDidDispose(){return {dispose(){}};},dispose(){}};},
        showOpenDialog:async()=>queue.shift(),showWarningMessage:(_m,opts,button)=>opts?.modal?button:undefined,
        showInputBox:async opts=>opts.value
    }};
    try{
        for(const [i,side] of sides.entries()){
            const items=[{target:idx('1.end'),payload:{kind:'styled-text',id:'threshold-expl',text:literal[i],style:style[i]}},
                {target:{kind:'editor-edge',at:'end'},payload:{kind:'styled-text',id:'independent-expl',text:tailText[i],style:{italic:i===2}}}];
            const planned=previewStaticRichBatch(source[i],esc(source[i]).replace(/\n/g,'<br>'),items);
            markup.push(planned.plans.map(p=>p.markup));
            const html=outer(source[i],planned.editorHtml);
            files[side]={source:uri(path.join(dir,side+'.js')),html:uri(path.join(dir,side+'.html'))};
            for(const [k,v] of [['source',source[i]],['html',html]]){fs.writeFileSync(files[side][k].fsPath,v);original.push(v);}
        }
        const get=()=>unpack(panel.webview.html).data;
        const choose=(d,layer,side)=>({...d.choicesTemplate,[layer]:{...d.choicesTemplate[layer],choices:d.choicesTemplate[layer].choices.map(c=>({...c,choose:side}))},...(layer==='source'?{rich:null}:{})});
        openMergeReviewPanel(api,context,files);
        let d=get();assert.equal(d.status,'needs-source-choices');
        const apply=async(layer,side)=>{await panel.webview.receive({type:'applyChoices',session:d.webview.session,revision:d.webview.revision,choices:choose(d,layer,side)});d=get();};
        await apply('source','left');assert.equal(d.status,'needs-rich-choices',JSON.stringify(d.reason));const competing=d;
        const choiceVM=runPage(panel.webview.html,{webview:true});
        assert.ok(choiceVM.all().some(n=>n.tagName==='p'&&n.textContent.includes('literal text unchanged · style changed: bold, underline')));
        assert.ok(choiceVM.all().some(n=>n.tagName==='p'&&n.textContent.includes('literal text changed · style unchanged')));
        await apply('rich','right');assert.equal(d.status,'verified-combined-preview',JSON.stringify(d.reason));const verified=d,page=panel.webview.html,offline=offlinePage(page);
        const names=fs.readdirSync(dir);
        queue.push([uri(dir)]);
        await panel.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
        d=get();const approval=d.approvalTemplate;assert.ok(approval);assert.deepEqual(fs.readdirSync(dir),names);
        await panel.webview.receive({type:'confirmExport',session:d.webview.session,revision:d.webview.revision,approved:true});d=get();assert.ok(d.webview.exported);
        const outputSource=fs.readFileSync(path.join(approval.directory,approval.sourceName),'utf8'),outputHtml=fs.readFileSync(path.join(approval.directory,approval.companionName),'utf8');
        const receipt=JSON.parse(fs.readFileSync(path.join(approval.directory,'spectral-merge-receipt.json'),'utf8'));
        const after=sides.flatMap(side=>['source','html'].map(k=>fs.readFileSync(files[side][k].fsPath,'utf8')));
        assert.deepEqual(after,original);
        process.stdout.write(JSON.stringify({source,literal,style,tailText,markup,original,after,competing,verified,page,offline,outputSource,outputHtml,receipt}));
    }finally{panel?.dispose();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
