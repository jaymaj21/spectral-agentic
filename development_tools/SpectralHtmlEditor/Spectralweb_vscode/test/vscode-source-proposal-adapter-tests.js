'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const lib=path.resolve(__dirname,'../lib'),root=path.resolve(__dirname,'../../../');
const {createReadOnlySourceProposalAdapter}=require('../lib/vscodeSourceProposalAdapter'),{createSourceProposalSession}=require('../lib/sipSourceProposalSession'),{captureLocalInputBinding,planReviewedLiteralMode}=require('../lib/vscodeReviewedLiteralPlan');
const {createSipEditorAdapter}=require(path.join(lib,'sipEditorAdapter')),{readLocalReviewSnapshot}=require(path.join(lib,'vscodeReviewInputs')),{projectSource}=require(path.join(lib,'sourceProjection')),{extractEditorInnerHtml}=require(path.join(lib,'spectralwebCore'));
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex'),item=(index,text)=>({target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}});
async function scenario(mode){
    const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-source-proposal-adapter-')),S=path.join(dir,'fixture.js'),H=S+'.html';
    const uri=p=>({scheme:'file',authority:'',fsPath:p,toString:()=>p});
    const legacy=mode==='legacy',scope=mode==='scope',source=legacy?fs.readFileSync(path.join(root,'kdtree.js'),'utf8'):'abc';
    const html=legacy?fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'):'<html><body><div id="editor">'+(scope?'<span class="spectral-source-line" id="L1">a<b>bc</b></span>':'a<b>b</b>c')+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:source})+'</script></body></html>',fragment=extractEditorInnerHtml(html),eol=legacy?'\r\n':'\n';
    let snap={epoch:3,editorHtml:fragment,plainText:projectSource(source)},snapshots=0,trust=true,auto=mode==='auto-save'?'afterDelay':'off';
    const doc={uri:uri(S),version:3,isDirty:mode==='dirty-source',isClosed:false,isUntitled:false,eol:legacy?2:1,getText:()=>source,
        positionAt(at){const lines=source.split(eol);let line=0;while(line<lines.length-1&&at>lines[line].length){at-=lines[line].length+eol.length;line++;}return {line,character:at};},
        offsetAt(p){return source.split(eol).slice(0,p.line).reduce((n,x)=>n+x.length+eol.length,0)+p.character;}};
    const state={plainText:source,editorHtml:fragment,lastSavedEditorHtml:fragment,cleanLiveHtml:fragment,cleanLivePlain:projectSource(source),refreshGeneration:'g',refreshReady:true,conflicted:false,companionFingerprint:sha(html)};
    if(mode==='dirty-rich')snap={...snap,epoch:4,editorHtml:fragment+'<b></b>'};
    const bridge={async snapshot(){snapshots++;if(mode==='replace-companion'&&snapshots===6){fs.renameSync(H,H+'.old');fs.writeFileSync(H,html);}if(mode==='version-race'&&snapshots===6)doc.version++;return{ok:true,snapshot:{...snap}};}};
    const control={document:doc,panel:{visible:true},current:()=>true,bridge,enqueueEdit:fn=>fn(),sessionKind:'source-proposal'};
    const provider={sipControls:new Map([[S,control]]),stateByDocument:new Map([[S,state]]),commandServers:new Map(),richSourceSaves:new Set()};
    control.adapter=createSipEditorAdapter({document:doc,identity:'native-doc',name:'fixture.js',bridge,enqueueEdit:control.enqueueEdit,getHostState:()=>state,projectSource,isCurrent:control.current,acceptSnapshot:()=>{throw Error('Unexpected source/rich mutation.');}});
    const docs=[doc],vscode={EndOfLine:{LF:1,CRLF:2},workspace:{get isTrusted(){return trust;},textDocuments:docs,getConfiguration:()=>({get:()=>auto})}};
    if(mode==='untrusted')trust=false;
    let session;
    try{fs.writeFileSync(S,source);fs.writeFileSync(H,html);if(mode==='dirty-alias'){const alias=path.join(dir,'alias.js');fs.linkSync(S,alias);docs.push({uri:uri(alias),isDirty:true});}
        const adapter=createReadOnlySourceProposalAdapter(vscode,provider,control,u=>uri(u.fsPath+'.html'));
        session=await createSourceProposalSession(adapter);control.session=session;
        const h=await session.handle(Buffer.from(JSON.stringify({v:1,id:'h',op:'hello',token:session.token})));assert.equal(h.ok,true);
        const items=legacy?[item('4.3','/*A*/ '),item('5.3','/*B*/ ')]:scope?[item('1.2','X')]:[item('1.1','X')];
        const r={v:1,id:'p',op:'source.propose',token:session.token,doc:session.doc,baseRevision:h.result.revision,items};
        const res=await session.handle(Buffer.from(JSON.stringify(r)));assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);assert.equal(state.plainText,source);assert.equal(state.editorHtml,fragment);
        if(['exact','scope','legacy'].includes(mode)){
            assert.equal(res.ok,true,JSON.stringify(res));assert.equal(res.result.status,'pending-local-review');assert.equal(res.result.mappingMode,legacy?'unique-normalized-origin':'exact-raw-eol');assert.equal(res.result.applied,false);
            const taken=await session.takeForLocalReview();assert.equal(taken.status,'requires-local-approval');assert.equal(taken.mode,legacy?'legacy':scope?'scope':'exact');
            const originals={source:readLocalReviewSnapshot(S,'source'),companion:readLocalReviewSnapshot(H,'html')};
            assert.equal(captureLocalInputBinding({...originals,document:doc,snapshot:snap,generation:'g'}),taken.inputBindingSha256);
            const p=planReviewedLiteralMode(vscode,doc,fragment,taken.items,taken.mode);assert.equal(p.plan.proof.sourceCandidateFileSha256,taken.candidateSourceSha256);assert.equal(p.plan.proof.editorCandidateSha256,taken.editorCandidateSha256);
            fs.renameSync(H,H+'.same');fs.writeFileSync(H,html);const replaced=readLocalReviewSnapshot(H,'html');assert.notEqual(captureLocalInputBinding({source:originals.source,companion:replaced,document:doc,snapshot:snap,generation:'g'}),taken.inputBindingSha256);
        }else{assert.equal(res.ok,false,mode);assert.equal(session.peekLocalPending(),null,mode);}

    }finally{session?.revoke();fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{for(const mode of ['exact','scope','legacy','auto-save','dirty-source','dirty-rich','dirty-alias','untrusted','replace-companion','version-race'])test('read-only source proposal adapter physical/native revision binding: '+mode,()=>scenario(mode));};
