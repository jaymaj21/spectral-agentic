'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {previewThreeWay,replaceVerified}=require('../lib/semanticMergePreview');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {reconcileRichLayer}=require('../lib/reconcileRichLayer');
const hash=s=>createHash('sha256').update(s).digest('hex');
const note=(id,text)=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(text).toString('base64')+'">N</button>';
const svg=(id,width)=>'<svg id="'+id+'" width="'+width+'"><text>diagram</text></svg>';
function html(source,fragment){
    const metadata=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    return '<html><body><div id="editor" data-source-file="test">\n'+fragment+'\n</div><script id="spectralweb-metadata" type="application/json">'+metadata+'</script></body></html>';
}
const options=(b,l,r)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const preview=(b,l,r,B,L,R)=>previewThreeWay(html(b,B),html(l,L),html(r,R),options(b,l,r));
module.exports=function(test){
    test('bounded preview combines distinct independently edited atomic notes with exact untouched bytes',()=>{
        const a=note('a','old A'),b=note('b','old B'),A=note('a','new A'),B=note('b','new B');
        const base='x'+a+'<!--keep this byte-for-byte-->'+b;
        const left=base.replace(a,A),right=base.replace(b,B);
        const p=preview('x','x','x',base,left,right);
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,left.replace(b,B));assert.equal(p.proof.transplanted,1);
        assert.equal(p.editorSha256,hash(p.editorFragment));assert.equal(p.mergeReady,false);
        assert.equal(p.sourceSha256,hash('x'));
    });
    test('bounded preview uses source-changing carrier and transplants independent diagram change',()=>{
        const diagram=svg('d',20),updated=svg('d',42),b='x=1;',l='x=2;';
        const p=preview(b,l,b,b+diagram,l+diagram,b+updated);
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,l+updated);assert.equal(p.sourceSha256,hash(l));
        assert.equal(p.selections[0].anchorReview,true);
        const reverse=preview(b,b,l,b+diagram,b+updated,l+diagram);
        assert.equal(reverse.status,'verified-preview');assert.equal(reverse.carrier,'right');
        assert.equal(reverse.editorFragment,l+updated);
    });
    test('identical annotation modification is not duplicated',()=>{
        const a=note('a','old'),A=note('a','new');
        const p=preview('x','x','x','x'+a,'x'+A,'x'+A);
        assert.equal(p.status,'verified-preview',JSON.stringify(p));
        assert.equal(p.proof.transplanted,0);assert.equal(p.selections[0].action,'already-present');
        assert.equal(p.editorFragment,'x'+A);
    });
    test('overlapping source and annotation changes are blocked before assembly',()=>{
        const a=note('a','base');
        assert.equal(preview('x=1','x=2','x=3','x=1'+a,'x=2'+a,'x=3'+a).status,'blocked');
        assert.equal(preview('x','x','x','x'+a,'x'+note('a','left'),'x'+note('a','right')).status,'blocked');
    });
    test('disjoint literal source changes compose with exact reversible source mapping',()=>{
        const p=preview('a=1;b=2','a=3;b=2','a=1;b=4','a=1;b=2','a=3;b=2','a=1;b=4');
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));assert.equal(p.editorFragment,'a=3;b=4');
        assert.equal(p.sourceCandidate,'a=3;b=4');assert.equal(p.proof.literalSourceRebaseReversible,true);
    });
    test('unexplained donor markup cannot be discarded even with verified source projection',()=>{
        const a=note('a','old'),A=note('a','new'),base='x<br>y'+a;
        const left='z<br>y'+a,right='x<br/>y'+A;
        const p=preview('x\ny','z\ny','x\ny',base,left,right);
        assert.equal(p.status,'blocked');assert.ok(p.refusals.some(x=>x.code==='unexplained-donor-bytes'));
    });
    test('donor insertion, deletion at a changed anchor or visible style change cannot be guessed',()=>{
        const a=note('a','old'),B='x'+a;
        for(const d of ['x'+a+note('b','added'),'x','<b>x</b>'+a]){
            const p=preview('x','y','x',B,'y'+a,d);
            assert.equal(p.status,'blocked',JSON.stringify(p));
        }
    });
    test('stale projections, duplicate identities, malformed HTML and missing byte hashes refuse',()=>{
        const a=note('a','old'),b=note('a','duplicate');
        assert.equal(preview('x','y','x','x'+a,'y'+a+b,'x'+note('a','new')).status,'blocked');
        assert.equal(preview('x','y','x','x'+a,'<span>y'+a,'x'+note('a','new')).status,'blocked');
        const B=html('x','x'+a),R=html('x','x'+note('a','new'));
        assert.equal(previewThreeWay(B,B,R).code,'unverified-source');
        assert.equal(preview('x','y','x','x'+a,'x'+a,'x'+note('a','new')).status,'blocked');
    });
    test('fragment edit verifier rejects wrong digests and overlapping replacements',()=>{
        assert.throws(()=>replaceVerified('abcdef',[{start:0,end:2,beforeHash:hash('xx'),text:'X'}]),/digest/);
        assert.throws(()=>replaceVerified('abcdef',[{start:0,end:3,beforeHash:hash('abc'),text:'X'},{start:2,end:4,beforeHash:hash('cd'),text:'Y'}]),/overlap/);
    });
    test('actual kdtree carrier receives independent note payload while retaining every other raw byte',async()=>{
        const root=path.resolve(__dirname,'../../../');
        const B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const l=b.replace('   this.left = null;','   this.left = undefined;');
        const carrier=reconcileRichLayer(extractEditorInnerHtml(B),b,l);assert.ok(carrier.html);
        const regex=/(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+/;
        const payload=Buffer.from('Independent note change').toString('base64');
        const R=B.replace(regex,'$1'+payload);
        const p=previewThreeWay(B,html(l,carrier.html),R,options(b,l,b));
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,carrier.html.replace(regex,'$1'+payload));
        assert.equal(p.proof.transplanted,1);assert.equal(p.sourceSha256,hash(l));
        const a=inspectEditorHtml(html(l,p.editorFragment),{sourceText:l});
        assert.equal(a.projectionVerified,true);
        assert.equal(a.inventory.filter(x=>x.kind==='note').length,24);
        assert.equal(a.inventory.filter(x=>x.kind==='svg').length,21);
    });
    test('stable new note uses unique exact two-sided gap after a distant source edit',()=>{
        const b='start=1;\nunique long anchor statement;\nend',l=b.replace('1','2');
        const B='start=1;<br/>unique long anchor statement;<br/>end';
        const L=B.replace('1','2'),A=note('new','explanation');
        const R=B.replace('statement;','statement;'+A);
        const p=preview(b,l,b,B,L,R);
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,L.replace('statement;','statement;'+A));
        assert.equal(p.proof.inserted,1);assert.equal(p.selections[0].action,'inserted');
        assert.equal(p.sourceSha256,hash(l));assert.equal(p.mergeReady,false);
    });
    test('two adjacent new stable annotations preserve donor order and exact bytes',()=>{
        const b='start=1;\nunique long anchor statement;\nend',l=b.replace('1','2');
        const B='start=1;<br/>unique long anchor statement;<br/>end',L=B.replace('1','2');
        const a=note('new-a','one'),d=svg('new-d',42);
        const R=B.replace('statement;','statement;'+a+d);
        const p=preview(b,l,b,B,L,R);
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,L.replace('statement;','statement;'+a+d));assert.equal(p.proof.inserted,2);
    });
    test('stable deletion on unchanged distant anchor preserves every surviving carrier byte',()=>{
        const b='start=1;\nsecond line;\nthird line;\nlast',l=b.replace('1','2');
        const a=note('remove','old'),other=svg('retain',30);
        const B='start=1;<br/>second line;<br/>third line;'+a+'<br/>last'+other;
        const L=B.replace('1','2'),R=B.replace(a,'');
        const p=preview(b,l,b,B,L,R);
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,L.replace(a,''));assert.equal(p.proof.removed,1);
        assert.equal(p.selections[0].action,'removed');assert.equal(p.sourceSha256,hash(l));
    });
    test('both branches adding or removing the same stable annotation deduplicate',()=>{
        const a=note('same','note'),b='text';
        const added=preview(b,b,b,b,b+a,b+a);
        assert.equal(added.status,'verified-preview',JSON.stringify(added.refusals));
        assert.equal(added.editorFragment,b+a);assert.equal(added.proof.inserted,0);
        const removed=preview(b,b,b,b+a,b,b);
        assert.equal(removed.status,'verified-preview',JSON.stringify(removed.refusals));
        assert.equal(removed.editorFragment,b);assert.equal(removed.proof.removed,0);
    });
    test('anonymous addition and deletion with conflicting source context are refused',()=>{
        const b='start=1;\nunique long anchor statement;\nend',l=b.replace('1','2');
        const B='start=1;<br/>unique long anchor statement;<br/>end',L=B.replace('1','2');
        const R=B.replace('statement;','statement;'+note('','anonymous'));
        assert.equal(preview(b,l,b,B,L,R).status,'blocked');
        const a=note('a','old');
        const x=preview('x','y','x','x'+a,'y'+a,'x');
        assert.equal(x.status,'blocked');
    });
    test('new note with unaccounted donor markup is refused despite exact matching anchor',()=>{
        const b='start=1;\nunique long anchor statement;\nend',l=b.replace('1','2');
        const B='start=1;<br/>unique long anchor statement;<br/>end',L=B.replace('1','2');
        const R=B.replace('statement;','statement;'+note('new','note')).replace('<br/>','<br>');
        const p=preview(b,l,b,B,L,R);
        assert.equal(p.status,'blocked');assert.ok(p.refusals.some(x=>x.code==='unexplained-donor-bytes'));
    });
    test('actual kdtree independent source edit and new stable explanatory note preserve all existing enrichments',async()=>{
        const root=path.resolve(__dirname,'../../../');
        const B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const l=b.replace('   this.left = null;','   this.left = undefined;');
        const carrier=reconcileRichLayer(extractEditorInnerHtml(B),b,l);assert.ok(carrier.html);
        const marker='result.nearestNode = root;</span><br>';
        const replacement='result.nearestNode = root;'+note('new-kdtree-review-note','Explain when nearest node changes.')+'</span><br>';
        const R=B.replace(marker,replacement);assert.notEqual(R,B);
        const p=previewThreeWay(B,html(l,carrier.html),R,options(b,l,b));
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.editorFragment,carrier.html.replace(marker,replacement));assert.equal(p.proof.inserted,1);
        const a=inspectEditorHtml(html(l,p.editorFragment),{sourceText:l});assert.equal(a.projectionVerified,true);
        assert.equal(a.inventory.filter(x=>x.kind==='note').length,25);
        assert.equal(a.inventory.filter(x=>x.kind==='svg').length,21);
    });
    test('two independent literal source and note edits compose without changing rich markup elsewhere',()=>{
        const b='alpha=1;\r\nbeta=2;\r\nlast',l=b.replace('1','3'),r=b.replace('2','4');
        const a=note('a','A'),d=note('b','B'),A=note('a','A changed'),D=note('b','B changed');
        const B='alpha=<b>1</b>;'+a+'<br/>beta=<i>2</i>;'+d+'<br/>last';
        const L=B.replace('>1<','>3<').replace(a,A),R=B.replace('>2<','>4<').replace(d,D);
        const p=preview(b,l,r,B,L,R);
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.sourceCandidate,'alpha=3;\r\nbeta=4;\r\nlast');
        assert.equal(p.editorFragment,L.replace('>2<','>4<').replace(d,D));
        assert.equal(p.proof.literalSourceRebaseReversible,true);assert.ok(p.sourceRebase.base.length===2);
        assert.ok(p.selections.every(s=>s.anchorReview));
    });
    test('source edit crossing a rich text-node boundary refuses rather than dropping formatting',()=>{
        const p=preview('ABCD; x=1','AXD; x=1','ABCD; x=2','A<b>B</b><i>C</i>D; x=1','A<b>X</b><i></i>D; x=1','A<b>B</b><i>C</i>D; x=2');
        assert.equal(p.status,'blocked');assert.ok(p.refusals.some(x=>x.code==='literal-rebase-refused'));
    });
    test('entity or line break edits in dual-source rebase are refused',()=>{
        const p=preview('a < b; x=1','a > b; x=1','a < b; x=2','a &lt; b; x=1','a &gt; b; x=1','a &lt; b; x=2');
        assert.equal(p.status,'blocked');
        const q=preview('a\nb; x=1','ab; x=1','a\nb; x=2','a<br/>b; x=1','ab; x=1','a<br/>b; x=2');
        assert.equal(q.status,'blocked');
    });
    test('actual kdtree disjoint literal code edits and independent note combine',async()=>{
        const root=path.resolve(__dirname,'../../../');
        const B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const l=b.replace('this.left = null;','this.left = true;'),r=b.replace('result.nearestNode = root;','result.nearestNode = node;');
        const markupL=extractEditorInnerHtml(B).replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">true</span>');
        const marker='result.nearestNode = root;',changed='result.nearestNode = node;';
        const payload=Buffer.from('Independent explanation').toString('base64');
        const regex=/(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+/;
        const markupR=extractEditorInnerHtml(B).replace(marker,changed).replace(regex,'$1'+payload);
        const p=previewThreeWay(B,html(l,markupL),html(r,markupR),options(b,l,r));
        assert.equal(p.status,'verified-preview',JSON.stringify(p.refusals));
        assert.equal(p.sourceCandidate,l.replace(marker,changed));
        assert.equal(p.editorFragment,markupL.replace(marker,changed).replace(regex,'$1'+payload));
        const a=inspectEditorHtml(html(p.sourceCandidate,p.editorFragment),{sourceText:p.sourceCandidate});
        assert.equal(a.projectionVerified,true);
        assert.equal(a.inventory.filter(x=>x.kind==='note').length,24);
        assert.equal(a.inventory.filter(x=>x.kind==='svg').length,21);
    });
    test('preview CLI leaves all six files untouched and returns the inert fragment only in JSON',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-preview-'));
        try{
            const a=note('a','old'),A=note('a','new'),src=['x','y','x'],fragments=['x'+a,'y'+a,'x'+A];
            const H=[],S=[];
            for(let i=0;i<3;i++){H.push(path.join(dir,i+'.html'));S.push(path.join(dir,i+'.js'));await fs.writeFile(H[i],html(src[i],fragments[i]));await fs.writeFile(S[i],src[i]);}
            const all=[...H,...S],before=await Promise.all(all.map(f=>fs.readFile(f)));
            const cli=path.resolve(__dirname,'../spectral-merge-preview.cjs');
            const args=[cli,...H,'--base-source',S[0],'--left-source',S[1],'--right-source',S[2]];
            const r=spawnSync(process.execPath,[...args,'--json'],{encoding:'utf8'});assert.equal(r.status,0,r.stderr+r.stdout);
            assert.equal(JSON.parse(r.stdout).editorFragment,'y'+A);
            const plain=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(plain.status,0);assert.ok(!plain.stdout.includes('<button'));
            assert.deepEqual(await Promise.all(all.map(f=>fs.readFile(f))),before);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
