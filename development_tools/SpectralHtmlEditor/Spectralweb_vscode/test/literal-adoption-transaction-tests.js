'use strict';
const assert=require('node:assert/strict'),{makeProof}=require('../lib/literalAnchorTransport'),{adoptTransaction}=require('../lib/literalAdoptionTransaction');
const note='<button class="note-button" data-message="bm90ZQ==">N</button>';
const item=(index,text,affinity='after-rich')=>({target:{kind:'index',index,space:'source',affinity},payload:{kind:'source',text,eol:'verbatim'}});
const original='ab',html='a'+note+'b',items=[item('1.1','X','before-rich'),item('1.1','Y','after-rich')];
async function scenario(mode){
    const transport=makeProof(original,html,items),candidate=transport.proposal.sourceText,prepared=transport.proposal.editorHtml;
    let source=original,rich={epoch:3,editorHtml:html,plainText:original},calls=[],uncertain=0,checkCount=0,snapCount=0,marked=false;
    const document={version:7,isDirty:false,isClosed:false,getText:()=>source},target={document,async edit(fn,opts){
        calls.push('native');assert.ok(marked);assert.deepEqual(opts,{undoStopBefore:true,undoStopAfter:true});
        const e=[];fn({insert:(p,t)=>e.push([{line:p.line,character:p.character},t])});assert.deepEqual(e,[[{line:0,character:1},'XY']]);
        if(mode==='native-reject')return false;
        source='aXYb';document.version++;document.isDirty=true;
        if(mode==='native-uncertain')return false;
        if(mode==='native-interference'){source+='!';document.version++;}
        return true;
    }};
    class Position{constructor(line,character){this.line=line;this.character=character;}}
    const bridge={async snapshot(){snapCount++;calls.push('snapshot');if(mode==='rich-before'&&snapCount===2)rich={...rich,epoch:4};if(mode==='rich-after'&&snapCount===4)rich={...rich,epoch:9};return {ok:true,snapshot:{...rich}};},async probePreview(f){calls.push('probe');assert.equal(f.expected.editorHtml,html);assert.equal(f.candidate,prepared);if(mode==='probe-refused')return {ok:false,reason:'busy'};return {ok:true,generation:'g',epoch:3,plainText:candidate,preparedHtml:mode==='probe-moved'?'a'+note+'XYb':mode==='probe-hidden'?prepared+' ':prepared};},async refreshPreview(f){calls.push('cas');assert.equal(f.candidate,prepared);if(mode==='cas-rejected')return {ok:false};rich={epoch:4,plainText:candidate,editorHtml:prepared};if(mode==='cas-lost')throw Error('lost receipt');return {ok:true,generation:f.nextGeneration,preparedHtml:mode==='cas-tamper'?prepared+' ':prepared,snapshot:{...rich}};}};
    let result,error;
    try{result=await adoptTransaction({vscode:{Position},document,target,bridge,generation:'g',before:{...rich},plan:{sourceCandidateText:candidate,editorCandidateFragment:prepared,proof:{rawProjectionExact:true,mappingMode:'exact-raw-eol',documentVersion:7,edits:[{position:{line:0,character:1},text:'XY'}]}},transport,expectedProjection:candidate,
        checkBefore(){checkCount++;if(mode==='before-guard'&&checkCount===4)throw Error('trust changed');},checkAfter(){if(mode==='after-guard')throw Error('disk changed');},markApplying(s){assert.equal(s,candidate);marked=true;},unmarkApplying(){marked=false;},onUncertain:async()=>{uncertain++;}});}catch(e){error=e;}
    assert.equal(marked,false);
    if(mode==='ok'){if(error)throw error;assert.equal(result.status,'verified-unsaved-editors');assert.equal(source,candidate);assert.equal(document.version,8);assert.equal(rich.editorHtml,prepared);assert.equal(uncertain,0);assert.deepEqual(calls.filter(x=>x==='native'||x==='cas'),['native','cas']);}
    else if(['native-uncertain','native-interference','after-guard','cas-rejected','cas-lost','cas-tamper','rich-after'].includes(mode)){assert.equal(result.status,'uncertain',mode);assert.equal(uncertain,1);assert.equal(document.isDirty,true);assert.notEqual(source,original);assert.ok(calls.includes('native'));}
    else{assert.ok(error,mode);assert.equal(uncertain,0);assert.equal(source,original);assert.equal(document.version,7);assert.equal(document.isDirty,false);assert.ok(!calls.includes('cas'));if(mode!=='native-reject')assert.ok(!calls.includes('native'),mode);}
}
module.exports=test=>{
    test('legacy native adoption requires explicit compatible mode and independently verified matching raw splice/projection before any dispatch',async()=>{
        const source='ab  \ncd',fragment='ab<br>cd',transport=makeProof(source,fragment,[item('2.1','X')],{allowLegacy:true,allowScopeExpansion:true});
        assert.equal(transport.proposal.mappingMode,'unique-normalized-origin');assert.equal(transport.proposal.rawProjectionExact,false);
        let dispatched=0;const document={version:3,isDirty:false,isClosed:false,getText:()=>source};
        const common={vscode:{},document,target:{document,edit(){dispatched++;throw Error('Unexpected edit');}},bridge:{snapshot(){dispatched++;throw Error('Unexpected snapshot');}},
            generation:'g',before:{epoch:1,editorHtml:fragment,plainText:'ab\ncd'},expectedProjection:'ab\ncXd',transport,
            plan:{proof:{rawProjectionExact:false,mappingMode:'unique-normalized-origin',documentVersion:3,edits:[{position:{line:1,character:1},text:'X'}]},sourceCandidateText:transport.proposal.sourceText,editorCandidateFragment:transport.proposal.editorHtml}};
        await assert.rejects(adoptTransaction(common),/inputs do not match/);
        for(const patch of [{rawEditorSpliceExact:false},{normalizedProjectionVerified:false},{mappingMode:'exact-raw-eol'}]){
            const tampered={...transport,proposal:{...transport.proposal,...patch}};
            await assert.rejects(adoptTransaction({...common,transport:tampered,approvedLegacy:true}),/inputs do not match/);
        }
        await assert.rejects(adoptTransaction({...common,approvedLegacy:true,plan:{...common.plan,proof:{...common.plan.proof,mappingMode:'exact-raw-eol'}}}),/inputs do not match/);
        assert.equal(dispatched,0);
    });
    for(const mode of ['ok','before-guard','probe-refused','probe-moved','probe-hidden','rich-before','native-reject','native-uncertain','native-interference','after-guard','cas-rejected','cas-lost','cas-tamper','rich-after'])
        test('reviewed literal native insertion/CAS transaction: '+mode,()=>scenario(mode));
};
