'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {reviewMultiOrderedAdditions}=require('../lib/semanticMultiOrderedAdditions');
const hash=x=>createHash('sha256').update(x).digest('hex'),note=(id,t=id)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const opts=s=>Object.fromEntries(['base','left','right'].flatMap(x=>[[x+'Source',s],[x+'SourceHash',hash(s)]])),src='first;second;third;',old=note('other','old'),changed=note('other','new'),l1=note('l1'),l2=note('l2'),r1=note('r1'),r2=note('r2');
const B=html(src,src+old),L=html(src,'first;'+l1+'second;'+l2+'third;'+old),R=html(src,'first;'+r1+'second;'+r2+'third;'+changed);
const choose=(p,...values)=>({...p.choiceTemplate,choices:p.choiceTemplate.choices.map((c,i)=>({...c,choose:values[i]}))});
module.exports=test=>{
    test('two independently identified raw gaps, independent order choices and retained original ordinal',()=>{
        const p=reviewMultiOrderedAdditions(B,L,R,opts(src));assert.equal(p.status,'needs-order-choices',p.reason);assert.equal(p.groups.length,2);
        assert.equal(p.groups[0].ancestorRawGap,6);assert.equal(p.groups[1].ancestorRawGap,13);
        const partial=reviewMultiOrderedAdditions(B,L,R,opts(src),choose(p,'right-then-left',null));assert.equal(partial.status,'needs-order-choices');assert.equal(partial.companionHtml,undefined);
        const q=reviewMultiOrderedAdditions(B,L,R,opts(src),choose(p,'right-then-left','right-only'));assert.equal(q.status,'verified-multi-ordered-addition-preview',q.reason);
        assert.equal(q.companionHtml,html(src,'first;'+r1+l1+'second;'+r2+'third;'+changed));assert.deepEqual(q.decisions.map(d=>d.selectedOrder),[['r1','l1'],['r2']]);
        assert.equal(q.originalAnnotationOrigins.at(-1).side,'right');assert.equal(q.originalAnnotationOrigins.at(-1).ordinal,3);assert.equal(q.sourceCandidate,src);
    });
    test('multi-group choices bind complete ordered identities and all original bytes; missing, duplicate or cross-group retargeting refused',()=>{
        const p=reviewMultiOrderedAdditions(B,L,R,opts(src)),m=choose(p,'left-only','omit-both');
        for(const bad of [{...m,choices:[m.choices[0]]},{...m,choices:[m.choices[1],m.choices[0]]},{...m,choices:[m.choices[0],m.choices[0]]},{...m,choices:[{...m.choices[0],choose:'both'},m.choices[1]]},{...m,extra:true}]){
            assert.throws(()=>reviewMultiOrderedAdditions(B,L,R,opts(src),bad),/choice/i);
        }
        assert.throws(()=>reviewMultiOrderedAdditions(B,L,R.replace(r1,note('r1','newer')),opts(src),m),/stale/);
    });
    test('same projected point with distinct raw anchor placement or mixed existing payload conflict remains blocked',()=>{
        const a=html(src,'first;'+old+'second;third;'),l=html(src,'first;'+l1+old+'second;'+l2+'third;'),r=html(src,'first;'+old+r1+'second;'+r2+'third;');
        assert.equal(reviewMultiOrderedAdditions(a,l,r,opts(src)).status,'blocked');
        const conflicted=L.replace(old,note('other','left changed'));
        assert.equal(reviewMultiOrderedAdditions(B,conflicted,R,opts(src)).status,'blocked');
        assert.equal(reviewMultiOrderedAdditions(B,L,R.replace(r2,note('l2','ID overlap')),opts(src)).status,'blocked');
    });
    test('combined visual independent group choices require completion and bind complete ordered audit/new-only receipt',()=>{
        const {reviewCombined}=require('../lib/semanticCombinedReview'),{renderReviewHtml}=require('../lib/semanticReviewPage'),{runPage}=require('./semantic-review-page-tests');
        const p=reviewCombined(B,L,R,opts(src));assert.equal(p.status,'needs-rich-choices',p.reason);assert.equal(p.richReview.groups.length,2);
        const u=runPage(renderReviewHtml(p));u.radio('rich-0','right-then-left').change();u.find('button','Download choices.json').click();
        const partial=reviewCombined(B,L,R,opts(src),u.downloads[0].data);assert.equal(partial.status,'needs-rich-choices');assert.equal(partial.companionHtml,undefined);
        const v=runPage(renderReviewHtml(partial));v.radio('rich-1','right').change();v.find('button','Download choices.json').click();
        const m=v.downloads[0].data,q=reviewCombined(B,L,R,opts(src),m,{includeAllOutputAnnotations:true});assert.equal(q.status,'verified-combined-preview',q.reason);
        assert.equal(q.companionHtml,html(src,'first;'+r1+l1+'second;'+r2+'third;'+changed));
        assert.deepEqual(q.proof.explicitOrderedAdditionDecisions.map(d=>d.selectedOrder),[['r1','l1'],['r2']]);
        const audit=require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(q);assert.equal(audit.explicitOrderedAdditionEvidence.decisions.length,2);assert.equal(audit.binding.recordCount,4);
        const tampered=JSON.parse(JSON.stringify(q));tampered.proof.explicitOrderedAdditionDecisions[0].multiGroupBindingSha256='0'.repeat(64);
        tampered.proof.explicitOrderedAdditionEvidenceSha256=hash(JSON.stringify(tampered.proof.explicitOrderedAdditionDecisions));
        assert.throws(()=>require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(tampered),/digest does not match/);
        const os=require('node:os'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-multi-order-export-'));
        try{
            const files={},out=path.join(dir,'new');for(const [i,side] of ['base','left','right'].entries()){
                const source=path.join(dir,side+'.js'),html=source+'.html';fs.writeFileSync(source,src);fs.writeFileSync(html,[B,L,R][i]);files[side]={source,html};
            }
            const {previewExport}=require('../lib/semanticMergeExport'),p=previewExport(files,m,out,'example.js');assert.equal(p.status,'approval-required');assert.equal(p.approvalTemplate.explicitOrderedAdditionEvidenceSha256,q.proof.explicitOrderedAdditionEvidenceSha256);
            const done=previewExport(files,m,out,'example.js',{...p.approvalTemplate,approved:true}),receipt=JSON.parse(fs.readFileSync(path.join(out,done.receiptName),'utf8'));
            assert.deepEqual(receipt.explicitOrderedAdditionEvidence.decisions.map(d=>d.selectedOrder),[['r1','l1'],['r2']]);
            for(const [i,side] of ['base','left','right'].entries())assert.equal(fs.readFileSync(files[side].html,'utf8'),[B,L,R][i]);
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
    test('actual kdtree two independent addition collisions select three notes in exact groups while retaining all original media',()=>{
        const root=path.resolve(__dirname,'../../../'),s=fs.readFileSync(path.join(root,'kdtree.js'),'utf8'),B=fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'),a='medianNode = nodes_arr[m];</span><br>',b='result.nearestNode = root;</span><br>';
        const add=(h,marker,notes)=>h.replace(marker,marker.replace('</span>',notes+'</span>')),L=add(add(B,a,l1),b,l2),R=add(add(B,a,r1),b,r2);
        assert.notEqual(L,B);assert.notEqual(R,B);
        const p=reviewMultiOrderedAdditions(B,L,R,opts(s));assert.equal(p.status,'needs-order-choices',p.reason);assert.equal(p.groups.length,2);
        const q=reviewMultiOrderedAdditions(B,L,R,opts(s),choose(p,'right-then-left','left-only'));assert.equal(q.status,'verified-multi-ordered-addition-preview',q.reason);assert.equal(q.sourceCandidate,s);
        assert.equal(q.companionHtml,add(add(B,a,r1+l1),b,l2));assert.equal((q.companionHtml.match(/class="note-button"/g)||[]).length,27);assert.equal((q.companionHtml.match(/<svg\b/g)||[]).length,21);
    });
};
if(require.main===module){let n=0;module.exports((l,f)=>{f();n++;console.log('ok - '+l)});console.log(n+' multiple order-group proof tests passed');}
