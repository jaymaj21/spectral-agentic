'use strict';
const assert=require('node:assert/strict');
const O=require('../lib/nativeEditOrigins');
const P=require('../lib/liveRichThreeWay');
const note='<button class="note-button" data-message="bm90ZQ==">N</button>';
const old='head\nrepeat\nrepeat\nend';
const html='head<br><span id="L2" class="spectral-line">repeat'+note+'</span><br><span id="L3" class="spectral-line">repeat</span><br>end';
function evidence(base,changes,actual,version=2){return O.replay(O.capture(base,1),changes,actual,version);}
function insertion(offset,text){return {rangeOffset:offset,rangeLength:0,text};}
function deletion(offset,length){return {rangeOffset:offset,rangeLength:length,text:''};}
function reconcile(base,markup,next,changes,eol='\n'){
    const e=evidence(base,changes,next),plan=O.wholeLinePlan(e,base,next,2);
    return {plan,result:P.reconcileLiveSourcePreview(markup,base,next,eol,false,plan)};
}
module.exports=test=>{
    test('native line origins identify exact duplicate occurrence after insertion',()=>{
        const next='head\nrepeat\nrepeat\nrepeat\nend',changes=[insertion(5,'repeat\n')];
        assert.ok(P.reconcileLiveSourcePreview(html,old,next,'\n').unresolved>0);
        const {plan,result}=reconcile(old,html,next,changes);
        assert.deepEqual(plan.placements,[0,2,3,4]);assert.equal(result.verifiedNativeLines,true);
        assert.ok(result.html.includes('head<br/>repeat<br/><span id="L2"'));
        assert.equal(P.verifyLiveNativeLineMarkup(old,html,next,result.html,plan),3);
    });
    test('same resulting text from deleting either duplicate yields different source identity evidence',()=>{
        const base='head\nrepeat\nrepeat\nend',markup='head<br>repeat<br><span id="L3" class="spectral-line">repeat'+note+'</span><br>end',next='head\nrepeat\nend';
        const safe=reconcile(base,markup,next,[deletion(5,7)]),unsafe=reconcile(base,markup,next,[deletion(12,7)]);
        assert.deepEqual(safe.plan.placements,[0,null,1,2]);assert.equal(safe.result.verifiedNativeLines,true);
        assert.deepEqual(unsafe.plan.placements,[0,1,null,2]);assert.equal(unsafe.result.html,null);
        assert.match(unsafe.result.reason,/identity/);
    });
    test('identical-byte replacement destroys old line origin while other native lines survive',()=>{
        const next='head\nrepeat\nrepeat\nother\nend';
        const {plan,result}=reconcile(old,html,next,[{rangeOffset:5,rangeLength:7,text:'repeat\n'},insertion(19,'other\n')]);
        assert.equal(plan.placements[1],null);assert.equal(result.html,null);
    });
    test('native line evidence handles CRLF, supplementary scalars and disjoint changes',()=>{
        const base='head\r\n🦉same\r\n🦉same\r\nend',at=base.indexOf('🦉'),later=base.indexOf('end');
        const next=base.slice(0,at)+'🦉same\r\n'+base.slice(at,later)+'new\r\n'+base.slice(later);
        const markup='head<br><span id="L2" class="spectral-line">🦉same'+note+'</span><br>🦉same<br>end';
        const {plan,result}=reconcile(base,markup,next,[insertion(later,'new\r\n'),insertion(at,'🦉same\r\n')],'\r\n');
        assert.deepEqual(plan.placements,[0,2,3,5]);assert.equal(result.verifiedNativeLines,true);
        assert.ok(result.html.includes('head<br/>🦉same<br/><span id="L2"'));
    });
    test('native proof refuses raw-identical moved note or renamed structural line during preparation',()=>{
        const next='head\nrepeat\nrepeat\nrepeat\nend',{plan,result}=reconcile(old,html,next,[insertion(5,'repeat\n')]);
        assert.throws(()=>P.verifyLiveNativeLineMarkup(old,html,next,result.html.replace(note,'').replace('id="L3" class="spectral-line">repeat','id="L3" class="spectral-line">repeat'+note),plan),/identity/);
        assert.throws(()=>P.verifyLiveNativeLineMarkup(old,html,next,result.html.replace('id="L2"','id="wrong"'),plan),/identity/);
    });
    test('native origin plan fails closed for forged replay, version gaps, overlapping edits and within-line edits',()=>{
        const next='head\nrepeat\nrepeat\nrepeat\nend';
        assert.equal(evidence(old,[insertion(5,'other\n')],next),null);
        assert.equal(evidence(old,[insertion(5,'repeat\n')],next,4),null);
        assert.equal(evidence(old,[insertion(5,'repeat\n'),insertion(5,'repeat\n')],next),null);
        const all=evidence(old,[{rangeOffset:0,rangeLength:old.length,text:next}],next);
        assert.equal(O.wholeLinePlan(all,old,next,2),null); // whole-document legacy replacement has no retained run
        const mid=old.slice(0,7)+'!'+old.slice(7),e=evidence(old,[insertion(7,'!')],mid);
        assert.equal(O.wholeLinePlan(e,old,mid,2),null);
    });
    test('native point anchor at an edited line boundary is not arbitrarily assigned a side',()=>{
        const markup='head<br>'+note+'repeat<br>repeat<br>end',next='head\nrepeat\nrepeat\nrepeat\nend';
        const {plan,result}=reconcile(old,markup,next,[insertion(5,'repeat\n')]);
        assert.ok(plan);assert.equal(result.html,null);assert.match(result.reason,/boundary/);
    });
    test('exact single source-container shell retains verified original line anchors',()=>{
        const wrapped='<span id="s" class="spectral-source">'+html+'</span>',next='head\nrepeat\nrepeat\nrepeat\nend';
        const {result}=reconcile(old,wrapped,next,[insertion(5,'repeat\n')]);
        assert.equal(result.verifiedNativeLines,true);assert.ok(result.html.startsWith('<span id="s" class="spectral-source">'));
    });
    test('new local declared annotation context drift is refused even when its anchored line survives exactly',()=>{
        const {createHash}=require('crypto'),{declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
        const base='head\nfirst\nmark\nafter\ntail',point=base.indexOf('mark')+4,id='captured',content='Check mark';
        const global=declareNoteContext(createHash('sha256').update(base).digest('hex'),id,content);
        const local=declareNoteAnchorContext(global,base,point),n=nativeNoteMarkup(id,content,global,local);
        const markup='head<br>first<br>mark'+n+'<br>after<br>tail';
        const at=base.indexOf('mark'),next=base.slice(0,at)+'inserted\n'+base.slice(at);
        const result=reconcile(base,markup,next,[insertion(at,'inserted\n')]).result;
        assert.equal(result.html,null);assert.match(result.reason,/context/);
        const far=base+'\nnew'; // adjacent source line to mark and its raw neighborhood remains fixed
        assert.equal(P.reconcileLiveSourcePreview(markup,base,far,'\n').unresolved,0);
    });
    test('native interior line proof does not supersede existing safe prepend and append paths',()=>{
        const base='head\nmark\ntail',markup='<span class="spectral-source" id="src">head<br>mark'+note+'<br>tail</span>';
        const next='prepended\n'+base,e=evidence(base,[insertion(0,'prepended\n')],next);
        assert.equal(O.wholeLinePlan(e,base,next,2),null);
        assert.equal(P.reconcileLiveSourcePreview(markup,base,next,'\n').unresolved,0);
        const after=base+'\nnew',a=evidence(base,[insertion(base.length,'\nnew')],after);
        assert.equal(O.wholeLinePlan(a,base,after,2),null);
    });
    test('35k-line exact native replay preserves the original duplicate note without a textual ordinal guess',()=>{
        const lines=['head',...Array(35000).fill('repeat'),'tail'];
        const source=lines.join('\r\n'),noteLine=18000,cutLine=17000;
        const markup=lines.map((line,i)=>i===noteLine?'re'+note+'peat':line).join('<br>');
        const cut=lines.slice(0,cutLine).join('\r\n').length+2;
        const insert='repeat\r\n',next=source.slice(0,cut)+insert+source.slice(cut);
        const e=evidence(source,[insertion(cut,insert)],next),plan=O.wholeLinePlan(e,source,next,2);
        assert.ok(plan);assert.equal(plan.placements[noteLine],noteLine+1);
        const result=P.reconcileLiveSourcePreview(markup,source,next,'\r\n',false,plan);
        assert.equal(result.verifiedNativeLines,true,result.reason);
        assert.equal(result.unresolved,0);
        assert.equal(result.html.split('<br/>')[noteLine+1],'re'+note+'peat');
        assert.equal(P.verifyLiveNativeLineMarkup(source,markup,next,result.html,plan),1);
        const ambiguous=P.reconcileLiveSourcePreview(markup,source,next,'\r\n');
        assert.ok(ambiguous.unresolved>0,'text alone must not license occurrence identity');
        // Deleting the actual annotated occurrence cannot be rescued by a
        // surviving equal line, even at this enlarged bounded source size.
        const at=lines.slice(0,noteLine).join('\r\n').length+2;
        const deleted=source.slice(0,at)+source.slice(at+'repeat\r\n'.length);
        const lost=evidence(source,[deletion(at,'repeat\r\n'.length)],deleted),lostPlan=O.wholeLinePlan(lost,source,deleted,2);
        assert.equal(lostPlan.placements[noteLine],null);
        assert.equal(P.reconcileLiveSourcePreview(markup,source,deleted,'\r\n',false,lostPlan).html,null);
    });
    test('expanded native line proof retains explicit line count and work limits',()=>{
        const source='head\n'+'x\n'.repeat(50000)+'tail',next='head\nnew\n'+source.slice(5),e=evidence(source,[insertion(5,'new\n')],next);
        assert.ok(e);assert.equal(O.wholeLinePlan(e,source,next,2),null);
        const bounded='head\n'+'x\n'.repeat(40000)+'tail';
        const changes=Array.from({length:40},(_,i)=>insertion(5+2*(i+1)*900,'n\n'));
        let target='',cursor=0;
        for(const c of changes){target+=bounded.slice(cursor,c.rangeOffset)+c.text;cursor=c.rangeOffset;}
        target+=bounded.slice(cursor);
        const busy=evidence(bounded,changes,target);
        assert.ok(busy&&busy.runs.length>50);assert.equal(O.wholeLinePlan(busy,bounded,target,2),null);
    });

    test('native evidence rejects split CRLF and scalar boundaries, and can replay independent version steps',()=>{
        const base='a\r\n🦉\r\nend',v=O.capture(base,1);
        assert.equal(O.replay(v,[insertion(2,'x')],base.slice(0,2)+'x'+base.slice(2),2),null);
        assert.equal(O.replay(v,[insertion(4,'x')],base.slice(0,4)+'x'+base.slice(4),2),null);
        const first='a\r\nnew\r\n🦉\r\nend',e=O.replay(v,[insertion(3,'new\r\n')],first,2);
        const second=first.slice(0,3)+first.slice(8),f=O.replay(e,[deletion(3,5)],second,3);
        assert.equal(second,base);assert.deepEqual(O.mapRange(f,0,base.length),{start:0,end:base.length});
    });
};
