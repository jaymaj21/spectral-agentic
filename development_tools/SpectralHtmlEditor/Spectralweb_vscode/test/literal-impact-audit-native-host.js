'use strict';
// Optional native workspace test using real filesystem and fixture-only picker.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const vscode=require('vscode'),{saveLiteralImpactAudit}=require('../lib/vscodeLiteralImpactAudit'),{previewLocal}=require('../spectral-source-insertion-preview.cjs'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
module.exports=async function literalImpactAuditNative(){
    const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'spectral-native-impact-audit-'));
    const source=path.join(dir,'fixture.js'),companion=source+'.html',items=path.join(dir,'items.json'),output=path.join(dir,'audit.json');
    const raw='x🦉',markup='<html><body><div id="editor" data-source-file="fixture.js">\nx🦉'+nativeNoteMarkup('prior','note')+'\n</div><script id="spectralweb-metadata" type="application/json">'+
        JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:raw})+'</script></body></html>';
    const json=JSON.stringify([{target:{kind:'index',space:'source',index:'end',affinity:'after-rich'},payload:{kind:'source',text:'/* fixture */',eol:'verbatim'}}]);
    const queue=[source,companion,items];let warning,info;
    const api={workspace:vscode.workspace,Uri:vscode.Uri,window:{tabGroups:vscode.window.tabGroups,
        async showOpenDialog(){return [vscode.Uri.file(queue.shift())];},async showQuickPick(x){return x[0];},
        async showSaveDialog(){return vscode.Uri.file(output);},showWarningMessage(m){warning=m;},showInformationMessage(m){info=m;}}};
    try{
        await fs.writeFile(source,raw);await fs.writeFile(companion,markup);await fs.writeFile(items,json);
        const result=await saveLiteralImpactAudit(api,{panelsByDocument:new Map()});assert.ok(result,warning);assert.equal(result.recordCount,1);assert.ok(info.includes(result.sha256));
        assert.equal(await fs.readFile(output,'utf8'),previewLocal({'--source':source,'--companion':companion,'--items':items,'--impact-audit':true})+'\n');
        assert.equal(await fs.readFile(source,'utf8'),raw);assert.equal(await fs.readFile(companion,'utf8'),markup);assert.equal(await fs.readFile(items,'utf8'),json);
        console.log('PASS: native workspace captured complete impact audit with fixture-only new JSON destination; original files unchanged.');
    }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
