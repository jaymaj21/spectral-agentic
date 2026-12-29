'use strict';
const assert=require('node:assert/strict');
const {apply,probe}=require('../media/rich-refresh');

module.exports=test=>{
    const old={epoch:8,plainText:'original',editorHtml:'original<button>N</button>'};
    const candidate={plainText:'next',editorHtml:'next<button>N</button>'};
    function fixture(opts={}){
        let generation='old',snapshot={...old},swaps=0,rollbacks=0,commits=0,busy=!!opts.busy;
        const message={generation,nextGeneration:'new',expected:{...old},candidate:candidate.editorHtml,expectedProjection:candidate.plainText,deadline:Date.now()+1000};
        const adapter={generation:()=>generation,busy:()=>busy,snapshot:()=>({...snapshot}),
            prepare:()=>{if(opts.race)snapshot={...snapshot,epoch:snapshot.epoch+1};return opts.invalidProjection?{...candidate,plainText:'wrong'}:{...candidate};},
            swap:()=>{swaps++;const prior=snapshot;snapshot={...candidate,epoch:old.epoch+1};if(opts.invalidReadback)snapshot.editorHtml+='BAD';return{rollback:()=>{snapshot=prior;rollbacks++;},commit:()=>{commits++;}};},
            accept:g=>{generation=g;}};
        return {adapter,message,read:()=>({generation,snapshot,swaps,rollbacks,commits}),mutate:()=>{snapshot={...snapshot,editorHtml:'unsent draft',epoch:9};}};
    }
    test('browser probe verifies detached serialization without swap, accept, undo or generation mutation',()=>{
        const f=fixture(),r=probe(f.message,f.adapter);
        assert.deepEqual(r,{ok:true,generation:'old',epoch:8,preparedHtml:candidate.editorHtml,plainText:candidate.plainText});
        assert.deepEqual(f.read(),{generation:'old',snapshot:old,swaps:0,rollbacks:0,commits:0});
        assert.equal(apply(f.message,f.adapter).ok,true);assert.equal(f.read().swaps,1);
    });
    test('browser probe refuses dirty/busy/expired/preparation race or wrong projection without swapping',()=>{
        for(const kind of ['dirty','busy','expired','race','projection']){
            const f=fixture({busy:kind==='busy',race:kind==='race',invalidProjection:kind==='projection'});
            if(kind==='dirty')f.mutate();if(kind==='expired')f.message.deadline=Date.now()-1;
            assert.equal(probe(f.message,f.adapter).ok,false);assert.equal(f.read().swaps,0);assert.equal(f.read().generation,'old');assert.equal(f.read().commits,0);
        }
    });
    test('valid probe never authorizes a later stale actual compare-and-swap',()=>{
        const f=fixture();assert.equal(probe(f.message,f.adapter).ok,true);f.mutate();
        assert.equal(apply(f.message,f.adapter).ok,false);assert.equal(f.read().swaps,0);assert.equal(f.read().generation,'old');
    });
    test('browser refresh CAS commits only verified new generation and projection',()=>{
        const f=fixture(),r=apply(f.message,f.adapter);assert.equal(r.ok,true);assert.deepEqual(r.snapshot,{...candidate,epoch:9});
        assert.deepEqual(f.read(),{generation:'new',snapshot:{...candidate,epoch:9},swaps:1,rollbacks:0,commits:1});
        assert.equal(apply(f.message,f.adapter).ok,false);assert.equal(f.read().swaps,1);
    });
    test('browser refresh CAS refuses dirty snapshot, busy editor or expired request',()=>{
        for(const kind of ['dirty','busy','expired']){
            const f=fixture({busy:kind==='busy'});if(kind==='dirty')f.mutate();if(kind==='expired')f.message.deadline=Date.now()-1;
            const before=f.read();assert.equal(apply(f.message,f.adapter).ok,false);assert.deepEqual(f.read(),before);
        }
    });
    test('browser refresh CAS refuses changed epoch during preparation and wrong candidate projection',()=>{
        for(const opts of [{race:true},{invalidProjection:true}]){
            const f=fixture(opts);assert.equal(apply(f.message,f.adapter).ok,false);assert.equal(f.read().swaps,0);assert.equal(f.read().generation,'old');
        }
    });
    test('browser refresh CAS restores exact prior snapshot on invalid readback',()=>{
        const f=fixture({invalidReadback:true});assert.equal(apply(f.message,f.adapter).ok,false);
        assert.deepEqual(f.read(),{generation:'old',snapshot:old,swaps:1,rollbacks:1,commits:0});
    });
};
