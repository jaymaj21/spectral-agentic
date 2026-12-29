'use strict';
// Optional desktop test: actual VS Code workspace state and real filesystem
// publisher; fixture-only picker/modal responses, no live editor mutation.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto');
const vscode=require('vscode'),{exportIsolatedLiteralProposal}=require('../lib/vscodeLiteralSourceExport');
module.exports=async function literalSourceExportNative(){
    const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'spectral-native-isolated-export-')),input=path.join(dir,'input'),parent=path.join(dir,'out');
    const source=path.join(input,'fixture.js'),companion=source+'.html',items=path.join(input,'items.json'),raw='x🦉',markup='<html><body><div id="editor" data-source-file="fixture.js">\nx🦉\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:raw})+'</script></body></html>';
    const json=JSON.stringify([{target:{kind:'index',space:'source',index:'end',affinity:'after-rich'},payload:{kind:'source',text:'/* fixture */',eol:'verbatim'}}]);
    const queue=[source,companion,items,parent];let warning,detail;
    const api={workspace:vscode.workspace,Uri:vscode.Uri,window:{tabGroups:vscode.window.tabGroups,
        async showOpenDialog(){return [vscode.Uri.file(queue.shift())];},async showQuickPick(x){return x[0];},async showInputBox(){return 'isolated';},
        async showWarningMessage(m,o,b){if(o?.modal){detail=o.detail;return b;}warning=m;},async showInformationMessage(){} }};
    const sha=b=>createHash('sha256').update(b).digest('hex');
    try{
        await fs.mkdir(input);await fs.mkdir(parent);await fs.writeFile(source,raw);await fs.writeFile(companion,markup);await fs.writeFile(items,json);
        const result=await exportIsolatedLiteralProposal(api,{panelsByDocument:new Map()});assert.ok(result,warning);assert.equal(result.status,'exported');
        assert.ok(detail.includes(result.sourceSha256)&&detail.includes(result.companionSha256));
        assert.equal(sha(await fs.readFile(path.join(result.directory,result.sourceName))),result.sourceSha256);
        assert.equal(sha(await fs.readFile(path.join(result.directory,result.companionName))),result.companionSha256);
        assert.equal(await fs.readFile(source,'utf8'),raw);assert.equal(await fs.readFile(companion,'utf8'),markup);assert.equal(await fs.readFile(items,'utf8'),json);
        console.log('PASS: native workspace guarded isolated literal export with fixture-only approval; original files unchanged.');
    }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
