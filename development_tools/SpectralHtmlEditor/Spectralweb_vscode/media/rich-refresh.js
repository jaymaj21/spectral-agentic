/* Fixed-purpose browser compare-and-swap for a locally authorised refresh.
 * This is not an evaluator, a general HTML command, or a SIP operation. */
(function(root,factory){
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;else root.SpectralRichRefresh=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const MAX=16*1024*1024;
    const valid=s=>s&&Number.isSafeInteger(s.epoch)&&s.epoch>=0&&typeof s.plainText==='string'&&typeof s.editorHtml==='string'&&
        s.plainText.length+s.editorHtml.length<=MAX;
    const same=(a,b)=>valid(a)&&valid(b)&&a.epoch===b.epoch&&a.plainText===b.plainText&&a.editorHtml===b.editorHtml;
    // Shared read-only preflight: no adapter swap/accept, no live mutation.
    function prepareCandidate(message,adapter){
        const reject=reason=>({ok:false,reason});
        try{
            if(!message||typeof message.generation!=='string'||typeof message.nextGeneration!=='string'||
                !message.nextGeneration||message.nextGeneration===message.generation||!Number.isSafeInteger(message.deadline)||
                typeof message.candidate!=='string'||typeof message.expectedProjection!=='string'||
                message.candidate.length+message.expectedProjection.length>MAX||!valid(message.expected))return reject('invalid-refresh');
            const current=()=>Date.now()<=message.deadline&&adapter.generation()===message.generation&&!adapter.busy()&&same(adapter.snapshot(),message.expected);
            if(!current())return reject('editor-changed-or-busy');
            const prepared=adapter.prepare(message.candidate);
            if(!prepared||typeof prepared.editorHtml!=='string'||prepared.editorHtml.length>MAX||
                prepared.plainText!==message.expectedProjection)return reject('candidate-projection-mismatch');
            if(!current())return reject('editor-changed-before-refresh');
            return {ok:true,prepared};
        }catch(_){return reject('refresh-failed');}
    }
    function probe(message,adapter){
        const result=prepareCandidate(message,adapter);
        if(!result.ok)return result;
        return {ok:true,generation:message.generation,epoch:message.expected.epoch,
            preparedHtml:result.prepared.editorHtml,plainText:result.prepared.plainText};
    }
    function apply(message,adapter){
        let txn=null;
        const reject=reason=>({ok:false,reason});
        try{
            const preflight=prepareCandidate(message,adapter);if(!preflight.ok)return preflight;
            const prepared=preflight.prepared;
            txn=adapter.swap(prepared);
            const after=adapter.snapshot();
            if(!valid(after)||after.epoch<=message.expected.epoch||after.plainText!==message.expectedProjection||
                after.editorHtml!==prepared.editorHtml){txn.rollback();txn=null;return reject('refresh-readback-mismatch');}
            adapter.accept(message.nextGeneration);txn.commit();txn=null;
            return {ok:true,snapshot:after,preparedHtml:prepared.editorHtml,generation:message.nextGeneration};
        }catch(_){
            if(txn)try{txn.rollback();}catch{}
            return reject('refresh-failed');
        }
    }
    return {apply,probe,same,valid};
});
