'use strict';
// Optional desktop webview, no executable driver or bridge. Capture actual
// native webview.html assignment and compare exact inert page to the CLI.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const vscode=require('vscode'),{openSourceProposalReview}=require('../lib/vscodeSourceProposalReview'),{previewLocal}=require('../spectral-source-insertion-preview.cjs');
module.exports=async function sourceProposalNative(){
    const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'spectral-native-source-proposal-')),S=path.join(dir,'x.js'),H=S+'.html',R=path.join(dir,'items.json');
    const source='x🦉',html='<html><body><div id="editor">\n'+source+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source,sourceFileName:'x.js'})+'</script></body></html>',items=JSON.stringify([{target:{kind:'index',index:'1.end',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'/* proposal */',eol:'verbatim'}}]);
    const queue=[S,H,R];let real,warning,assigned,options;
    const api={workspace:vscode.workspace,Uri:vscode.Uri,ViewColumn:vscode.ViewColumn,EndOfLine:vscode.EndOfLine,window:{tabGroups:vscode.window.tabGroups,
        async showOpenDialog(){return [vscode.Uri.file(queue.shift())];},async showQuickPick(items){return items[0];},showWarningMessage(m){warning=m;},
        createWebviewPanel(type,title,column,o){options=o;real=vscode.window.createWebviewPanel(type,title,column,o);return {webview:{set html(value){assigned=value;real.webview.html=value;}},dispose:()=>real.dispose()};}
    }};
    try{
        await fs.writeFile(S,source);await fs.writeFile(H,html);await fs.writeFile(R,items);
        await openSourceProposalReview(api,{panelsByDocument:new Map()});assert.ok(real,warning);
        assert.equal(options.enableScripts,false);assert.equal(options.enableCommandUris,false);assert.deepEqual(options.localResourceRoots,[]);
        assert.equal(assigned,previewLocal({'--source':S,'--companion':H,'--items':R,'--page':true}));assert.equal(real.webview.html,assigned);
        assert.equal(await fs.readFile(S,'utf8'),source);assert.equal(await fs.readFile(H,'utf8'),html);assert.equal(await fs.readFile(R,'utf8'),items);
        real.dispose();real=undefined;queue.push(S,H,R);
        await openSourceProposalReview(api,{panelsByDocument:new Map()},{readiness:true});assert.ok(real,warning);
        assert.match(assigned,/Verified read-only native range plan/);assert.match(assigned,/Native position 0:3/);
        assert.equal(real.webview.html,assigned);assert.equal(options.enableScripts,false);assert.deepEqual(options.localResourceRoots,[]);
        assert.equal(await fs.readFile(S,'utf8'),source);assert.equal(await fs.readFile(H,'utf8'),html);assert.equal(await fs.readFile(R,'utf8'),items);
        real.dispose();real=undefined;queue.push(S,H,R);
        await openSourceProposalReview(api,{panelsByDocument:new Map()},{impact:true});assert.ok(real,warning);
        assert.equal(assigned,previewLocal({'--source':S,'--companion':H,'--items':R,'--impact-page':true}));
        assert.equal(real.webview.html,assigned);assert.match(assigned,/Explanation impact/);assert.equal(options.enableScripts,false);
        assert.equal(await fs.readFile(S,'utf8'),source);assert.equal(await fs.readFile(H,'utf8'),html);
        console.log('PASS: actual native literal source proposal, readiness and explanation impact open inert exact pages without mutation.');
    }finally{real?.dispose();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
