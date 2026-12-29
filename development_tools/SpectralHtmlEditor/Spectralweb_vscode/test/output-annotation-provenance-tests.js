'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {reviewCombined,rebaseCompanion}=require('../lib/semanticCombinedReview');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {traceOutputAnnotations}=require('../lib/outputAnnotationProvenance');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const note=(id,t)=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const svg=(id,w)=>'<svg id="'+id+'" width="'+w+'"><text>diagram</text></svg>';
const html=(s,f)=>'<html><body><div id="editor" data-source-file="x">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const opts=(b,l=b,r=b)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const run=(S,F,m)=>reviewCombined(...S.map((s,i)=>html(s,F[i])),opts(...S),m);
const pick=(p,side)=>({...p.choicesTemplate,rich:{...p.choicesTemplate.rich,choices:p.choicesTemplate.rich.choices.map(c=>({...c,choose:side}))}});
const rec=(p,id)=>p.outputAnnotationProvenance.records.find(x=>x.id===id);
const verify=p=>{assert.equal(p.status,'verified-combined-preview',p.reason);const q=p.outputAnnotationProvenance;
    assert.equal(q.reviewId,p.reviewId);assert.equal(q.choicesSha256,hash(JSON.stringify(p.choicesTemplate)));assert.equal(q.sourceSha256,p.sourceSha256);assert.equal(q.companionSha256,p.companionSha256);return q;};
module.exports=test=>{
    test('output trace follows explicit original selection, never substituted normalized branch',()=>{
        const s='x;y;',a=note('a','base'),l=note('a','left'),r=note('a','right'),S=[s,s,s],F=['x;'+a+'y;','x;'+l+'y;','x;'+r+'y;'];
        const p=run(S,F);assert.equal(p.status,'needs-rich-choices');assert.equal(p.outputAnnotationProvenance,undefined);
        const digests=[];
        for(const [side,raw] of [['base',a],['left',l],['right',r]]){
            const q=run(S,F,pick(p,side)),v=verify(q),x=rec(q,'a');
            assert.equal(x.origin.side,side);assert.equal(x.origin.rule,'explicit-rich-choice');assert.equal(x.payloadSha256,hash(raw));
            assert.equal(x.compatibleCount,1);assert.equal(x.origin.ordinal,1);assert.equal(v.summary.explicitChoices,1);digests.push(v.evidenceSha256);
        }
        assert.equal(new Set(digests).size,3);
    });
    test('retained carrier and exact donor replacement trace distinct branch ordinals',()=>{
        const s='x;y;',a=note('a','old A'),b=note('b','old B'),A=note('a','new A'),B=note('b','new B'),
            p=run([s,s,s],['x;'+a+'y;'+b,'x;'+A+'y;'+b,'x;'+a+'y;'+B]);
        const q=verify(p),x=rec(p,'a'),y=rec(p,'b');
        assert.equal(x.origin.rule,'carrier-retained');assert.equal(x.origin.side,'left');assert.equal(x.payloadSha256,hash(A));
        assert.equal(y.origin.rule,'donor-replacement');assert.equal(y.origin.side,'right');assert.equal(y.origin.ordinal,2);assert.equal(y.payloadSha256,hash(B));
        assert.equal(q.summary.carrierRetained,1);assert.equal(q.summary.donorReplacement,1);
    });
    test('inserted adjacent notes and media have exact donor order and removed records have no output row',()=>{
        const b='start=1;\nunique long anchor statement;\nend',l=b.replace('1','2'),
            B='start=1;<br/>unique long anchor statement;<br/>end',L=B.replace('1','2'),a=note('new-a','one'),d=svg('new-d',42),
            R=B.replace('statement;','statement;'+a+d),p=run([b,l,b],[B,L,R]),q=verify(p);
        assert.equal(q.summary.donorInsertion,2);
        for(const [id,ordinal,raw] of [['new-a',1,a],['new-d',2,d]]){
            const x=rec(p,id);assert.equal(x.origin.rule,'donor-insertion');assert.equal(x.origin.side,'right');assert.equal(x.origin.ordinal,ordinal);
            assert.equal(x.outputOrdinal,ordinal);assert.equal(x.payloadSha256,hash(raw));
        }
        const s='start=1;\nsecond line;\nthird line;\nlast',S=s.replace('1','2'),z=note('remove','old'),keep=svg('retain',30);
        const base='start=1;<br/>second line;<br/>third line;'+z+'<br/>last'+keep;
        const t=run([s,S,s],[base,base.replace('1','2'),base.replace(z,'')]);verify(t);
        assert.equal(rec(t,'remove'),undefined);assert.equal(rec(t,'retain').origin.rule,'carrier-retained');
        assert.equal(rec(t,'retain').origin.ordinal,2);assert.equal(rec(t,'retain').outputOrdinal,1);
    });
    test('compatible identical anonymous records retain proven assembly order without fabricating authorship',()=>{
        const s='x',a=note('','identical'),f=s+a.repeat(12),p=run([s,s,s],[f,f,f]),q=verify(p);
        assert.equal(q.summary.annotations,12);assert.equal(q.summary.multipleCompatible,12);
        assert.deepEqual(q.records.map(x=>x.origin.ordinal),Array.from({length:12},(_,i)=>i+1));
        for(const x of q.records){
            assert.equal(x.origin.side,'left');assert.equal(x.compatibleCount,36);
            assert.ok(x.compatible.every(g=>g.count===12&&g.ordinals.length===8&&g.omittedOrdinals===4));
        }
    });
    test('compatible original branches with changed context remain visible even for unchanged carrier source',()=>{
        const b='x=1;',l='x=2;',a=note('a','same'),p=run([b,l,b],[b+a,l+a,b+a]),q=verify(p),x=rec(p,'a');
        assert.equal(x.origin.side,'left');assert.equal(x.status,'source-unchanged');assert.equal(x.alternativeContextRisk,true);
        assert.equal(x.compatibleCount,3);assert.equal(q.summary.alternativeContextRisk,1);
        assert.equal(x.compatible.find(g=>g.side==='base').changedContext,1);
        assert.equal(x.compatible.find(g=>g.side==='right').changedContext,1);
    });
    test('trace rejects forged output ordinal/payload and repeated source record routes',()=>{
        const s='x',a=note('','same'),H=html(s,s+a+a),b=rebaseCompanion(H,s,s,{includeTrace:true});
        const final=inspectEditorHtml(H,{sourceText:s,sourceByteHash:hash(s)});
        const branches=Object.fromEntries(['base','left','right'].map(k=>[k,{context:b.annotationContext,rebased:b.rebasedInventory}]));
        const routes=[1,2].map(i=>({side:'left',ordinal:i,outputOrdinal:i,rule:'carrier-retained',payloadSha256:hash(a)}));
        const input={reviewId:'test',choicesSha256:hash('choices'),sourceSha256:hash(s),companionSha256:hash(H),final,branches,routes};
        assert.equal(traceOutputAnnotations(input).summary.annotations,2);
        assert.throws(()=>traceOutputAnnotations({...input,routes:[{...routes[0],outputOrdinal:2},routes[1]]}),/ordinal/);
        assert.throws(()=>traceOutputAnnotations({...input,routes:[{...routes[0],payloadSha256:hash('fake')},routes[1]]}),/payload/);
        assert.throws(()=>traceOutputAnnotations({...input,routes:[routes[0],{...routes[1],ordinal:1}]}),/multiple output/);
        assert.throws(()=>traceOutputAnnotations({...input,routes:[{...routes[0],ordinal:99},routes[1]]}),/not proven/);
    });
    test('bounded output display accounts for every annotation without certifying omitted context',()=>{
        const s='x',f=s+Array.from({length:200},(_,i)=>note('n'+i,'note')).join(''),p=run([s,s,s],[f,f,f]),q=verify(p);
        assert.equal(q.summary.annotations,200);assert.equal(q.records.length,180);assert.equal(q.omitted,20);assert.equal(q.byKind.note,200);
        const q2=verify(run([s,s,s],[f,f,f.replace(note('n199','note'),note('n199','changed'))]));
        assert.notEqual(q.evidenceSha256,q2.evidenceSha256);assert.equal(q2.summary.annotations,200);
    });
};
