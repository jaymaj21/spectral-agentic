/* Local one-shot leases for asynchronous rich-editor insertions.
 * No file operations, evaluator, general command dispatch or SIP entrypoint. */
(function(root,factory){
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;else root.SpectralDeferredActions=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    function create({generation,epoch,now=Date.now,maxPending=32,maxMs=300000}){
        const pending=new Map();
        const state=()=>({generation:generation(),epoch:epoch()});
        const live=(r,current,t)=>!!r&&t<=r.deadline&&current.generation===r.generation&&current.epoch===r.epoch;
        const sweep=()=>{
            const current=state(),t=now();
            for(const [token,r] of pending)if(!live(r,current,t))pending.delete(token);
            return {current,t};
        };
        return Object.freeze({
            begin(kind,ms=maxMs){
                if(typeof kind!=='string'||!kind||!Number.isSafeInteger(ms)||ms<=0||ms>maxMs)throw Error('Invalid deferred editor action.');
                const {current,t}=sweep();
                if(pending.size>=maxPending||!Number.isSafeInteger(current.epoch))throw Error('Editor has too many pending actions.');
                const token=Object.freeze(Object.create(null));
                pending.set(token,{...current,kind,deadline:t+ms});return token;
            },
            valid(token){const {current,t}=sweep();return live(pending.get(token),current,t);},
            claim(token,checkTarget=()=>true){
                const {current,t}=sweep(),r=pending.get(token);
                if(!live(r,current,t))return false;
                pending.delete(token);
                // The caller must mutate synchronously after this one-shot
                // claim. Recheck state even after its target check.
                try{return checkTarget()===true&&live(r,state(),now());}catch(_){return false;}
            },
            cancel(token){return pending.delete(token);},
            busy(){sweep();return pending.size!==0;},
            get count(){sweep();return pending.size;}
        });
    }
    function captureRange(root,range,{collapseEnd=false}={}){
        if(!range||!root.contains(range.startContainer)||!root.contains(range.endContainer))return null;
        const captured=range.cloneRange();
        if(collapseEnd)captured.collapse(false);
        return Object.freeze({range:captured,start:captured.startContainer,end:captured.endContainer,
            startOffset:captured.startOffset,endOffset:captured.endOffset,collapsed:captured.collapsed});
    }
    function rangeCurrent(root,c){
        const r=c?.range;
        return !!r&&root.contains(c.start)&&root.contains(c.end)&&
            r.startContainer===c.start&&r.endContainer===c.end&&r.startOffset===c.startOffset&&r.endOffset===c.endOffset&&r.collapsed===c.collapsed;
    }
    return Object.freeze({create,captureRange,rangeCurrent});
});
