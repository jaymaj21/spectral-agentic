'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {orderedAdditionReview}=require('../lib/semanticOrderedAdditions');
const hash=x=>createHash('sha256').update(x).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f)=>'<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const opts=s=>Object.fromEntries(['base','left','right'].flatMap(x=>[[x+'Source',s],[x+'SourceHash',hash(s)]]));
const src='x;y;',l1=note('left1','left 1'),l2=note('left2','left 2'),r1=note('right1','right 1'),r2=note('right2','right 2'),other=note('other','old'),changed=note('other','independent');
const B=html(src,'x;y;'+other),L=html(src,'x;'+l1+l2+'y;'+other),R=html(src,'x;'+r1+r2+'y;'+changed);
const pick=(p,choose)=>({...p.choiceTemplate,choose});
module.exports=test=>{
    test('distinct contiguous new groups at one exact ancestor gap support five explicit orders and retain independent original ordinal',()=>{
        const p=orderedAdditionReview(B,L,R,opts(src));assert.equal(p.status,'needs-order-choice',p.reason);assert.equal(p.choiceTemplate.choose,null);
        for(const [choice,expected,ids] of [['left-then-right',l1+l2+r1+r2,['left1','left2','right1','right2']],['right-then-left',r1+r2+l1+l2,['right1','right2','left1','left2']],['left-only',l1+l2,['left1','left2']],['right-only',r1+r2,['right1','right2']],['omit-both','',[]]]){
            const q=orderedAdditionReview(B,L,R,opts(src),pick(p,choice));assert.equal(q.status,'verified-ordered-addition-preview',q.reason);
            assert.equal(q.sourceCandidate,src);assert.equal(q.companionHtml,html(src,'x;'+expected+'y;'+changed));
            assert.deepEqual(q.selectedOrder,ids);assert.equal(q.omittedIds.length,4-ids.length);
            assert.equal(q.originalAnnotationOrigins.at(-1).side,'right');assert.equal(q.originalAnnotationOrigins.at(-1).ordinal,3);
            assert.ok(q.originalAnnotationOrigins.slice(0,-1).every(x=>x.rule==='explicit-rich-choice'));
        }
    });
    test('ordered choice bound to exact six original inputs; missing, extra, invented and stale choices refused',()=>{
        const p=orderedAdditionReview(B,L,R,opts(src));
        for(const m of [p.choiceTemplate,{...pick(p,'left-then-right'),extra:1},pick(p,'both'),{...pick(p,'left-only'),bindingSha256:'0'.repeat(64)}])
            assert.throws(()=>orderedAdditionReview(B,L,R,opts(src),m),/explicit|Explicit/);
        assert.throws(()=>orderedAdditionReview(B,L,R.replace(r1,note('right1','new')),opts(src),pick(p,'left-then-right')),/different exact inputs/);
    });
    test('distinct raw gaps at same projected point, overlapping IDs and multiple collision groups refuse',()=>{
        const S=html(src,'x;'+other+'y;'),A=html(src,'x;'+l1+other+'y;'),D=html(src,'x;'+other+r1+'y;');
        assert.equal(orderedAdditionReview(S,A,D,opts(src)).status,'blocked');
        assert.equal(orderedAdditionReview(B,L,R.replace(r1,note('left1','collision')),opts(src)).status,'blocked');
        const multiL=html(src,'x;'+l1+'y;'+l2+other),multiR=html(src,'x;'+r1+'y;'+r2+other);
        assert.equal(orderedAdditionReview(B,multiL,multiR,opts(src)).status,'blocked');
        const changedSource=html('x;y=2;','x;'+r1+'y=2;'+other),o={...opts(src),rightSource:'x;y=2;',rightSourceHash:hash('x;y=2;')};
        assert.equal(orderedAdditionReview(B,L,changedSource,o).status,'blocked');
    });
    test('ambiguous repeated raw gap with change elsewhere is blocked; exact whole-strip case can select order',()=>{
        const s='x;'.repeat(700),at=700,f=(t,end)=>s.slice(0,at)+t+s.slice(at)+end;
        const B=html(s,f('',other)),A=html(s,f(l1,other)),D=html(s,f(r1,changed));
        assert.equal(orderedAdditionReview(B,A,D,opts(s)).status,'blocked');
        const exact=html(s,f(r1,other)),p=orderedAdditionReview(B,A,exact,opts(s));assert.equal(p.status,'needs-order-choice',p.reason);
        const q=orderedAdditionReview(B,A,exact,opts(s),pick(p,'right-then-left'));assert.equal(q.status,'verified-ordered-addition-preview',q.reason);
        assert.equal(q.companionHtml,html(s,f(r1+l1,other)));
    });
    test('combined visual order choices bind exact output audit and separately approved isolated receipt',()=>{
        const {reviewCombined}=require('../lib/semanticCombinedReview'),{renderReviewHtml}=require('../lib/semanticReviewPage'),{runPage}=require('./semantic-review-page-tests');
        const p=reviewCombined(B,L,R,opts(src));assert.equal(p.status,'needs-rich-choices',p.reason);assert.match(p.richReview.groups[0].id,/^rich-order-/);
        const ui=runPage(renderReviewHtml(p));assert.ok(ui.find('legend','Independent new annotations · explicit order'));
        ui.radio('rich-0','right-then-left').change();ui.find('button','Download choices.json').click();const m=ui.downloads[0].data;
        const q=reviewCombined(B,L,R,opts(src),m,{includeAllOutputAnnotations:true});assert.equal(q.status,'verified-combined-preview',q.reason);
        assert.equal(q.companionHtml,html(src,'x;'+r1+r2+l1+l2+'y;'+changed));assert.deepEqual(q.proof.explicitOrderedAdditionDecision.selectedOrder,['right1','right2','left1','left2']);
        const v=runPage(renderReviewHtml(q));assert.ok(v.find('p','Verified explicit new annotation order: right-then-left'));
        const audit=require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(q);assert.equal(audit.binding.recordCount,5);assert.equal(audit.explicitOrderedAdditionEvidence.decision.chosenOrder,'right-then-left');
        const os=require('node:os'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-ordered-export-'));
        try{
            const files={},out=path.join(dir,'new');
            for(const [i,side] of ['base','left','right'].entries()){
                const source=path.join(dir,side+'.js'),html=source+'.html';fs.writeFileSync(source,src);fs.writeFileSync(html,[B,L,R][i]);files[side]={source,html};
            }
            const {previewExport}=require('../lib/semanticMergeExport'),p=previewExport(files,m,out,'example.js');assert.equal(p.status,'approval-required');
            assert.equal(p.approvalTemplate.explicitOrderedAdditionEvidenceSha256,q.proof.explicitOrderedAdditionEvidenceSha256);
            assert.throws(()=>previewExport(files,m,out,'example.js',{...p.approvalTemplate,approved:true,explicitOrderedAdditionEvidenceSha256:'wrong'}),/approval/);
            const done=previewExport(files,m,out,'example.js',{...p.approvalTemplate,approved:true}),receipt=JSON.parse(fs.readFileSync(path.join(out,done.receiptName),'utf8'));
            assert.deepEqual(receipt.explicitOrderedAdditionEvidence.decision.selectedOrder,['right1','right2','left1','left2']);
            assert.equal(fs.readFileSync(path.join(out,'example.js.html'),'utf8'),q.companionHtml);
            for(const [i,side] of ['base','left','right'].entries())assert.equal(fs.readFileSync(files[side].html,'utf8'),[B,L,R][i]);
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
    test('actual kdtree distinct note additions preserve all original notes/SVGs and exact explicit order',()=>{
        const root=path.resolve(__dirname,'../../../'),src=fs.readFileSync(path.join(root,'kdtree.js'),'utf8'),B=fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8');
        const marker='result.nearestNode = root;</span><br>',s='result.nearestNode = root;',tail='</span><br>',A=B.replace(marker,s+l1+tail),D=B.replace(marker,s+r1+tail);
        const p=orderedAdditionReview(B,A,D,opts(src));assert.equal(p.status,'needs-order-choice',p.reason);
        for(const [c,expected,count] of [['left-then-right',l1+r1,26],['right-then-left',r1+l1,26],['omit-both','',24]]){
            const q=orderedAdditionReview(B,A,D,opts(src),pick(p,c));assert.equal(q.status,'verified-ordered-addition-preview',q.reason);assert.equal(q.sourceCandidate,src);
            assert.equal(q.companionHtml,B.replace(marker,s+expected+tail));assert.equal((q.companionHtml.match(/class="note-button"/g)||[]).length,count);assert.equal((q.companionHtml.match(/<svg\b/g)||[]).length,21);
        }
    });
};
if(require.main===module){let n=0;module.exports((l,f)=>{f();n++;console.log('ok - '+l)});console.log(n+' ordered-addition proof tests passed');}
