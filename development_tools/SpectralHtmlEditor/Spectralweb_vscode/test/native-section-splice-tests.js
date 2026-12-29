'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore'),O=require('../lib/nativeEditOrigins');
const {spliceInterior,verifySplice}=require('../lib/nativeSectionSplice'),P=require('../lib/liveRichThreeWay');
const source=fs.readFileSync(path.resolve(__dirname,'../../../kdtree.js'),'utf8'),fragment=extractEditorInnerHtml(fs.readFileSync(path.resolve(__dirname,'../../../kdtree.js.html'),'utf8'));
const at=source.indexOf('            return;');
const fixture=(inserted='            return;\r\n')=>{
    const current=source.slice(0,at)+inserted+source.slice(at),e=O.replay(O.capture(source,1),[{rangeOffset:at,rangeLength:0,text:inserted}],current,2);
    return {current,e,plan:O.wholeLinePlan(e,source,current,2)};
};
const starts=[0];for(const m of source.matchAll(/\r\n|\r|\n/g))starts.push(m.index+m[0].length);
const multiFixture=(edits)=>{
    const changes=edits.map(([line,text])=>({rangeOffset:starts[line-1],rangeLength:0,text:text??source.slice(starts[line-1],starts[line])})).sort((a,b)=>a.rangeOffset-b.rangeOffset);
    let cursor=0,current='';for(const c of changes){current+=source.slice(cursor,c.rangeOffset)+c.text;cursor=c.rangeOffset;}current+=source.slice(cursor);
    const e=O.replay(O.capture(source,1),[...changes].reverse(),current,2);
    return {current,e,plan:O.wholeLinePlan(e,source,current,2),changes};
};
module.exports=test=>{
    test('multisection native disjoint insertions use independently proved original cuts with all bytes and 483 identities preserved',()=>{
        const {current,e,plan}=multiFixture([[14],[90]]);
        const r=spliceInterior(source,fragment,current,e,2);
        assert.equal(r.identities,483);assert.equal(r.splices.length,2);
        let recovered=r.candidate;
        for(const cut of [...r.splices].reverse()){
            const earlier=r.splices.filter(s=>s.htmlOffset<cut.htmlOffset).reduce((n,s)=>n+s.insert.length,0),i=cut.htmlOffset+earlier;
            recovered=recovered.slice(0,i)+recovered.slice(i+cut.insert.length);
        }
        assert.equal(recovered,fragment);
        const preview=P.reconcileLiveSourcePreview(fragment,source,current,'\r\n',false,plan);
        assert.equal(preview.verifiedNativeSplice,true);assert.equal(preview.html,r.candidate);
        assert.throws(()=>verifySplice(source,fragment,current,r.candidate.replace('id="L95"','id="WRONG"'),e),/anchor identity/);
    });
    test('multi-section native proof never partially applies when another original cut is layout-ambiguous',()=>{
        const {current,e,plan}=multiFixture([[17,'// ambiguous blank row\r\n'],[90]]);
        assert.throws(()=>spliceInterior(source,fragment,current,e,2),/ambiguous/i);
        const preview=P.reconcileLiveSourcePreview(fragment,source,current,'\r\n',false,plan);
        assert.equal(preview.verifiedNativeSplice,undefined);assert.ok(preview.unresolved>0);
    });
    test('even an ordinary-clean multisection insertion prefers verified serialized-byte preservation',()=>{
        const {current,e,plan}=multiFixture([[7]]);
        const ordinary=P.reconcileLiveSourcePreview(fragment,source,current,'\r\n');
        assert.equal(ordinary.unresolved,0);
        const preview=P.reconcileLiveSourcePreview(fragment,source,current,'\r\n',false,plan);
        assert.equal(preview.verifiedNativeSplice,true);
        const actual=spliceInterior(source,fragment,current,e,2);
        assert.equal(preview.html,actual.candidate);
        assert.equal(actual.candidate.slice(0,actual.htmlOffset)+actual.candidate.slice(actual.htmlOffset+actual.insert.length),fragment);
    });
    test('resolved native section cut refuses local declared context drift rather than falling back to an ordinary clean guess',()=>{
        const {createHash}=require('crypto'),{declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
        const old='head\nfirst\nmark\nafter\ntail',point=old.indexOf('mark')+4,id='captured',payload='Check mark';
        const global=declareNoteContext(createHash('sha256').update(old).digest('hex'),id,payload),local=declareNoteAnchorContext(global,old,point),note=nativeNoteMarkup(id,payload,global,local);
        const markup='<span class="spectral-source" id="s1">head<br>first<br></span><span class="spectral-source" id="s2">mark'+note+'<br>after<br>tail</span>';
        const at=old.indexOf('after'),text='new context\n',current=old.slice(0,at)+text+old.slice(at),e=O.replay(O.capture(old,1),[{rangeOffset:at,rangeLength:0,text}],current,2),plan=O.wholeLinePlan(e,old,current,2);
        const ordinary=P.reconcileLiveSourcePreview(markup,old,current,'\n');assert.equal(ordinary.unresolved,0);
        const preview=P.reconcileLiveSourcePreview(markup,old,current,'\n',false,plan);
        assert.equal(preview.html,null);assert.match(preview.reason,/context/);
    });
    test('actual multi-section kdtree repeated-line insertion preserves original serialized HTML and all 483 anchored identities',()=>{
        const {current,e,plan}=fixture();
        assert.ok(P.reconcileLiveSourcePreview(fragment,source,current,'\r\n').unresolved>0);
        const result=P.reconcileLiveSourcePreview(fragment,source,current,'\r\n',false,plan);
        assert.equal(result.verifiedNativeSplice,true);assert.equal(result.unresolved,0);assert.equal(result.retained,483);
        const exact=spliceInterior(source,fragment,current,e,2);
        assert.equal(exact.candidate,result.html);
        assert.equal(result.html.slice(0,exact.htmlOffset)+result.html.slice(exact.htmlOffset+exact.insert.length),fragment);
        assert.equal((result.html.match(/class="note-button"/g)||[]).length,24);
        assert.equal((result.html.match(/<svg\b/g)||[]).length,21);
    });
    test('surgical native section splice refuses forged/no witness and a moved structural identity; literal inserted code is escaped',()=>{
        const {current,e}=fixture('            // <script>alert("x") & y</script>\r\n');
        const result=spliceInterior(source,fragment,current,e,2);
        assert.ok(result.insert.includes('&lt;script&gt;'));assert.ok(!result.insert.includes('<script>'));
        assert.throws(()=>verifySplice(source,fragment,current,result.candidate.replace('id="L95"','id="WRONG"'),e),/anchor identity/);
        assert.throws(()=>spliceInterior(source,fragment,current,null,2),/whole-line/);
        const removed=source.slice(0,at)+source.slice(at+'            return;\r\n'.length),deleted=O.replay(O.capture(source,1),[{rangeOffset:at,rangeLength:'            return;\r\n'.length,text:''}],removed,2);
        assert.throws(()=>spliceInterior(source,fragment,removed,deleted,2),/deletion or replacement/);
    });
};
