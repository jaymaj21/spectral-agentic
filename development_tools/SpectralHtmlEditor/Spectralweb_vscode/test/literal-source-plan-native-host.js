'use strict';
// Optional native desktop: real VS Code TextDocument, read-only plan only.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const vscode=require('vscode'),{planNativeLiteralSourceInsert}=require('../lib/vscodeLiteralSourcePlan');
module.exports=async function literalSourcePlanNative(){
    const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'spectral-native-literal-plan-')),file=path.join(dir,'native-plan.txt');
    const source='x🦉\r\ny',fragment='x🦉<br>y',items=[{target:{kind:'index',space:'source',index:'1.end',affinity:'after-rich'},payload:{kind:'source',text:'\nZ',eol:'document'}}];
    const bytes=Buffer.from('\uFEFF'+source,'utf8');
    try{
        await fs.writeFile(file,bytes);const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(file)),version=doc.version;
        const p=planNativeLiteralSourceInsert(vscode,doc,fragment,items);
        assert.equal(p.sourceCandidateText,'x🦉\r\nZ\r\ny');assert.deepEqual(p.proof.edits[0].position,{line:0,character:3});assert.equal(p.proof.edits[0].fileByteOffset,8);
        assert.equal(p.recheck(doc,fragment,items),true);assert.equal(doc.version,version);assert.equal(doc.getText(),source);assert.deepEqual(await fs.readFile(file),bytes);
        console.log('PASS: actual native TextDocument read-only literal source edit plan, exact BOM/CRLF/Unicode positions.');
    }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5});}
};
