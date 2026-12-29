'use strict';
// Single local reviewed native insertion transaction, followed
// by detached verified rich CAS. Host must pin files, trust and scope in
// checkBefore/checkAfter. No save, remote command or rollback.
const {randomUUID}=require('crypto');
const same=(a,b)=>a.epoch===b.epoch&&a.plainText===b.plainText&&a.editorHtml===b.editorHtml;
const {validSnapshot:snap}=require('./sipEditorAdapter');
async function adoptTransaction({vscode,document,target,bridge,signal,generation,before,plan,transport,expectedProjection,checkBefore,checkAfter,beforeNative=()=>{},markApplying,unmarkApplying,accept=()=>{},onUncertain,approvedLegacy=false}){
    before=snap(before);
    const version=document.version,original=document.getText(),candidate=plan.sourceCandidateText;
    const exact=plan.proof.rawProjectionExact===true&&transport.proposal.rawProjectionExact===true&&plan.proof.mappingMode==='exact-raw-eol'&&transport.proposal.mappingMode==='exact-raw-eol';
    const legacy=approvedLegacy===true&&plan.proof.rawProjectionExact===false&&transport.proposal.rawProjectionExact===false&&
        plan.proof.mappingMode==='unique-normalized-origin'&&transport.proposal.mappingMode==='unique-normalized-origin';
    if(target.document!==document||!(exact||legacy)||transport.proposal.rawEditorSpliceExact!==true||transport.proposal.normalizedProjectionVerified!==true||plan.proof.documentVersion!==version||candidate===original||
        plan.editorCandidateFragment!==transport.proposal.editorHtml||candidate!==transport.proposal.sourceText||
        !plan.proof.edits.length)throw Error('Native literal adoption inputs do not match.');
    const fresh=async()=>{const r=await bridge.snapshot(signal);if(!r.ok)throw Error('Rich snapshot unavailable.');return snap(r.snapshot);};
    const originalStill=()=>document.version===version&&document.getText()===original&&document.isDirty===false&&document.isClosed===false;
    const currentStill=()=>document.version===version+1&&document.getText()===candidate&&document.isDirty===true&&document.isClosed===false;
    const pre=()=>{if(!originalStill()||target.document!==document)throw Error('Native source changed before adoption.');checkBefore();};
    const post=()=>{if(!currentStill()||target.document!==document)throw Error('Native source changed during adoption.');checkAfter(version+1);};
    const nextGeneration=randomUUID(),fields={generation,nextGeneration,expected:before,candidate:plan.editorCandidateFragment,expectedProjection};
    pre();if(!same(before,await fresh()))throw Error('Rich draft changed before preparation.');pre();
    const probe=await bridge.probePreview({...fields,deadline:Date.now()+4500},signal);
    if(!probe.ok)throw Error('Detached rich preparation refused: '+String(probe.reason||'unavailable'));
    const prepared=snap({epoch:probe.epoch,plainText:probe.plainText,editorHtml:probe.preparedHtml});
    if(probe.generation!==generation||prepared.epoch!==before.epoch||prepared.plainText!==expectedProjection||(legacy&&prepared.editorHtml!==plan.editorCandidateFragment)||
        transport.verifyPrepared(prepared.editorHtml)!==transport.identityCount)throw Error('Detached rich preparation differs from verified proposal.');
    pre();await beforeNative(prepared);pre();if(!same(before,await fresh()))throw Error('Rich draft changed after preparation.');pre();
    let nativeAttempted=false,browserAttempted=false;
    try{
        const edits=plan.proof.edits.map(e=>({position:new vscode.Position(e.position.line,e.position.character),text:e.text}));
        pre();markApplying(candidate);nativeAttempted=true;
        try{if(!await target.edit(builder=>{for(const e of edits)builder.insert(e.position,e.text);},{undoStopBefore:true,undoStopAfter:true}))
            throw Error('Native source insertion was rejected.');}
        finally{unmarkApplying();}
        post();if(!same(before,await fresh()))throw Error('Rich draft changed before compare-and-swap.');post();
        browserAttempted=true;
        const reply=await bridge.refreshPreview({...fields,candidate:prepared.editorHtml,deadline:Date.now()+4500},signal);
        if(!reply.ok)throw Error('Final rich compare-and-swap refused: '+String(reply.reason||'unavailable'));
        const after=snap(reply.snapshot);
        if(reply.generation!==nextGeneration||reply.preparedHtml!==prepared.editorHtml||after.editorHtml!==prepared.editorHtml||
            after.plainText!==expectedProjection||after.epoch<=before.epoch||transport.verifyPrepared(after.editorHtml)!==transport.identityCount)
            throw Error('Final rich receipt differs from verified preparation.');
        post();if(!same(after,await fresh()))throw Error('Rich draft changed after compare-and-swap.');post();
        const confirmed={status:'verified-unsaved-editors',after,nextGeneration,version:version+1};
        accept(confirmed); // synchronous host state commit, same final verified instant
        return confirmed;
    }catch(error){
        if((nativeAttempted&&!originalStill())||browserAttempted){
            // Never silently roll back over an independent native/user edit,
            // and never claim success from a lost or late rich receipt.
            await onUncertain({error,nativeAttempted,browserAttempted,original,candidate,before,prepared});
            return {status:'uncertain',error};
        }
        throw error;
    }
}
module.exports={adoptTransaction};
