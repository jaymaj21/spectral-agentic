'use strict';
const assert=require('node:assert/strict');
const {beginAppendEvidence,advanceAppendEvidence,provesWholeLineAppend}=require('../lib/nativeAppendEvidence');
const {reconcileLiveSourcePreview,verifyLiveAppendMarkup}=require('../lib/liveRichThreeWay');
const add=(rangeOffset,text)=>({rangeOffset,rangeLength:0,text});
const change=(rangeOffset,rangeLength,text)=>({rangeOffset,rangeLength,text});
module.exports=test=>{
    test('native append evidence replays exact sequential UTF-16 ranges, including CRLF and Unicode',()=>{
        const base='head();\r\nlast🦉();',a=base+'\r\n',b=a+'new();',c=a+'new🦉();';
        let e=beginAppendEvidence(base,10);
        e=advanceAppendEvidence(e,[add(base.length,'\r\n')],a,11);
        e=advanceAppendEvidence(e,[add(a.length,'new();')],b,12);
        e=advanceAppendEvidence(e,[add(a.length+3,'🦉')],c,13);
        assert.ok(provesWholeLineAppend(e,base,c,13));
        assert.equal(provesWholeLineAppend(e,base,c,12),false);
        assert.equal(provesWholeLineAppend(e,base,c+'x',13),false);
    });
    test('native append evidence supports disjoint same-event suffix edits, independent of supplied ordering',()=>{
        const base='a',prior=base+'\nabc def',next=base+'\nABC DEF';
        let e=advanceAppendEvidence(beginAppendEvidence(base,1),[add(1,'\nabc def')],prior,2);
        e=advanceAppendEvidence(e,[change(6,3,'DEF'),change(2,3,'ABC')],next,3);
        assert.ok(provesWholeLineAppend(e,base,next,3));
    });
    test('native append evidence rejects original-prefix edits even if resulting bytes coincidentally match',()=>{
        const e=beginAppendEvidence('repeat\nrepeat',1),base=e.base,next=base+'\nrepeat';
        assert.equal(advanceAppendEvidence(e,[change(0,6,'repeat'),add(base.length,'\nrepeat')],next,2),null);
        assert.equal(advanceAppendEvidence(e,[add(0,'repeat\n')],next,2),null);
    });
    test('native append evidence fails closed on missed version, missing native edit, malformed and false replay',()=>{
        const e=beginAppendEvidence('head',7),next='head\nnew';
        for(const [ops,text,version] of [[null,next,8],[[],next,8],[[add(4,'\nnew')],next,9],
            [[add(5,'\nnew')],next,8],[[add(4,'\nother')],next,8],[[add(4,'\nnew')],next,7],
            [[change(4,-1,'\nnew')],next,8],[[add(4,'\ud800')],next,8]]){
            assert.equal(advanceAppendEvidence(e,ops,text,version),null);
        }
        assert.equal(advanceAppendEvidence(e,[],e.current,7),e);
    });
    test('native append evidence rejects overlapping ranges, equal-start inserts, split CRLF and Unicode scalars',()=>{
        const base='x',prior='x\r\n🦉abc';
        const e=advanceAppendEvidence(beginAppendEvidence(base,1),[add(1,prior.slice(1))],prior,2);
        for(const ops of [[change(5,2,'x'),change(6,2,'y')],[add(5,'a'),add(5,'b')],[add(2,'x')],[add(4,'x')]])
            assert.equal(advanceAppendEvidence(e,ops,prior,3),null);
    });
    test('native append evidence does not infer an appended source line from hidden whitespace or a same-line edit',()=>{
        for(const text of ['x','\n','\r\n  ','\u200b']){
            const e=advanceAppendEvidence(beginAppendEvidence('a',1),[add(1,text)],'a'+text,2);
            assert.equal(provesWholeLineAppend(e,'a','a'+text,2),false);
        }
        const cr=advanceAppendEvidence(beginAppendEvidence('a\r',1),[add(2,'\nnew')],'a\r\nnew',2);
        assert.equal(provesWholeLineAppend(cr,'a\r','a\r\nnew',2),false);
    });
    test('native append journal bound cannot be bypassed by many suffix mutations',()=>{
        let e=beginAppendEvidence('a',1),s='a';
        for(let i=1;i<=128;i++){
            e=advanceAppendEvidence(e,[add(s.length,'x')],s+'x',i+1);s+='x';assert.ok(e);
        }
        assert.equal(advanceAppendEvidence(e,[add(s.length,'x')],s+'x',130),null);
    });
    test('native append proof retains duplicated line anchors instead of inferring occurrence identity',()=>{
        const old='head\nrepeat\nrepeat\nend',next=old+'\nrepeat\nnew';
        const html='head<br><span id="L2" class="spectral-line">repeat<button class="note-button" data-message="bm90ZQ==">N</button></span><br><span id="L3" class="spectral-line">repeat</span><br>end';
        const original=reconcileLiveSourcePreview(html,old,next,'\n');
        assert.ok(original.unresolved>0);
        const result=reconcileLiveSourcePreview(html,old,next,'\n',true);
        assert.equal(result.verifiedNativeAppend,true);assert.equal(result.unresolved,0);
        assert.ok(verifyLiveAppendMarkup(old,html,next,result.html)>=3);
        assert.ok(result.html.startsWith(html));
    });
    test('native append proof preserves trailing empty structural line IDs but not arbitrary trailing annotations',()=>{
        const old='head\nrepeat\nrepeat\nend',next=old+'\nrepeat\nnew';
        const html='head<br><span id="L2" class="spectral-line">repeat<button class="note-button" data-message="bm90ZQ==">N</button></span><br><span id="L3" class="spectral-line">repeat</span><br>end<br><span id="L5" class="spectral-line"></span><br><span id="L6" class="spectral-line"></span>';
        const result=reconcileLiveSourcePreview(html,old,next,'\n',true);
        assert.equal(result.verifiedNativeAppend,true);assert.equal(result.unresolved,0);
        assert.ok(result.html.includes('end<span id="L5" class="spectral-line"></span><span id="L6" class="spectral-line"></span><br/>repeat'));
        assert.ok(verifyLiveAppendMarkup(old,html,next,result.html)>=5);
        const tamper=result.html.replace('id="L5"','id="wrong"');
        assert.throws(()=>verifyLiveAppendMarkup(old,html,next,tamper),/identity/);
        const unsafe=html.replace('<span id="L5" class="spectral-line"></span>','<button class="note-button" data-message="bm90ZQ==">N</button>');
        assert.notEqual(reconcileLiveSourcePreview(unsafe,old,next,'\n',true).verifiedNativeAppend,true);
    });
    test('native append proof rejects relocating a raw-identical note or line ID after the new text',()=>{
        const note='<button class="note-button" data-message="bm90ZQ==">N</button>',old='head\nend',next=old+'\nnew';
        assert.throws(()=>verifyLiveAppendMarkup(old,'head'+note+'<br>end',next,'head<br>end<br>new'+note),/identity/);
    });
};
