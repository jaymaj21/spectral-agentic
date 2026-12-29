'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {reviewRich}=require('../lib/semanticRichReview');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const hash=x=>createHash('sha256').update(x).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const opts=(b,l=b,r=b)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const old=note('a','old'),L=note('a','left'),R=note('a','right'),c=note('b','other'),C=note('b','independent');
const b=html('x;y;','x;'+old+'y;'+c),l=b.replace(old,L),r=b.replace(old,R).replace(c,C);
const run=(manifest,B=b,A=l,D=r,o=opts('x;y;'))=>reviewRich(B,A,D,o,manifest);
const select=(p,choice)=>({...p.choicesTemplate,choices:p.choicesTemplate.choices.map(x=>({...x,choose:choice}))});
module.exports=function(test){
    test('rich choices are explicit, hash-bound and each alternative preserves independent notes',()=>{
        const p=run();assert.equal(p.status,'needs-rich-choices',JSON.stringify(p));assert.equal(p.groups.length,1);
        assert.equal(p.companionHtml,undefined);
        for(const [choice,expected] of [['base',old],['left',L],['right',R]]){
            const q=run(select(p,choice));
            assert.equal(q.status,'verified-rich-choice-preview',JSON.stringify(q));
            assert.equal(q.companionHtml,b.replace(old,expected).replace(c,C));
            assert.equal(q.sourceCandidate,'x;y;');assert.equal(q.companionSha256,hash(q.companionHtml));
            assert.equal(q.proof.explicitRichChoicesVerified,true);assert.equal(q.mergeReady,false);
        }
    });
    test('multiple competing records can be chosen independently',()=>{
        const a=l.replace(c,note('b','left other'));
        const p=run(undefined,b,a,r);assert.equal(p.groups.length,2);
        const m={...p.choicesTemplate,choices:p.groups.map(g=>({id:g.id,choose:g.recordId==='a'?'right':'base'}))};
        const q=run(m,b,a,r);assert.equal(q.status,'verified-rich-choice-preview',JSON.stringify(q));assert.equal(q.companionHtml,b.replace(old,R));
    });
    test('missing, stale, duplicate, unknown, invalid and extra manifest fields cannot assemble',()=>{
        const p=run(),m=select(p,'left');
        assert.equal(run({...m,choices:[]}).status,'needs-rich-choices');
        for(const bad of [{...m,reviewId:'stale'},{...m,choices:[...m.choices,...m.choices]},{...m,choices:[{id:'unknown',choose:'left'}]},
            {...m,choices:[{...m.choices[0],choose:'both'}]},{...m,unexpected:true}]){
            assert.throws(()=>run(bad));
        }
        assert.throws(()=>run(m,b,l,r.replace(C,note('b','changed again'))),/different input bytes/);
    });
    test('anonymous, moved or duplicate identities and source divergence are refused',()=>{
        const strip=h=>h.replace(' id="a"','');
        for(const [B,A,D] of [[strip(b),strip(l),strip(r)],[b,l,r.replace(R,'').replace(C,C+R)],[b,l,r.replace(R,R+R)]]){
            const q=run(undefined,B,A,D);assert.equal(q.status,'blocked',JSON.stringify(q));assert.equal(q.companionHtml,undefined);
        }
        const B=html('x','x'+old),A=html('y','y'+L),D=html('x','x'+R);
        assert.equal(run(undefined,B,A,D,opts('x','y','x')).code,'source-differs');
    });
    test('delete-versus-change supports all three explicit atomic alternatives and original ordinal provenance',()=>{
        const D=b.replace(old,'').replace(c,C),o={...opts('x;y;'),traceAnnotationOrigins:true};
        const p=run(undefined,b,l,D,o);assert.equal(p.status,'needs-rich-choices');assert.equal(p.groups[0].type,'deletion-versus-change');
        assert.equal(p.groups[0].alternatives.right.deleted,true);assert.equal(p.groups[0].choose,null);
        for(const [choice,expected] of [['base',old],['left',L],['right','']]){
            const q=run(select(p,choice),b,l,D,o);assert.equal(q.status,'verified-rich-choice-preview',q.reason);
            assert.equal(q.companionHtml,b.replace(old,expected).replace(c,C));assert.equal(q.sourceCandidate,'x;y;');
            assert.equal(q.proof.explicitDeletionChoicesVerified,true);assert.deepEqual(q.proof.selectedDeletedIds,choice==='right'?['a']:[]);
            const last=q.annotationOrigins.at(-1);assert.equal(last.side,'right');assert.equal(last.ordinal,1,'independent retained annotation points to original missing-branch ordinal');
            if(choice!=='right'){assert.equal(q.annotationOrigins[0].side,choice);assert.equal(q.annotationOrigins[0].rule,'explicit-rich-choice');}
        }
    });
    test('same annotation deletion conflict works with sides swapped and stable SVG',()=>{
        const baseSvg='<svg id="chart" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>',changedSvg=baseSvg.replace('L10 10','L5 5'),src='let exact = 1;';
        const B=html(src,src+baseSvg),A=html(src,src),D=html(src,src+changedSvg),o=opts(src);
        const p=run(undefined,B,A,D,o);assert.equal(p.status,'needs-rich-choices',p.reason);
        for(const [choice,wanted] of [['left',''],['base',baseSvg],['right',changedSvg]]){
            const q=run(select(p,choice),B,A,D,o);assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.companionHtml,html(src,src+wanted));
        }
    });
    test('repeated raw restoration gap is refused but explicit deletion needs no guessed anchor',()=>{
        const src='x;'.repeat(700),at=700,frag=(t,tail)=>src.slice(0,at)+t+src.slice(at)+tail,B=html(src,frag(old,c)),A=html(src,frag(L,c)),D=html(src,frag('',C)),o=opts(src);
        const p=run(undefined,B,A,D,o);assert.equal(p.status,'needs-rich-choices');
        assert.equal(run(select(p,'left'),B,A,D,o).status,'blocked');
        assert.match(run(select(p,'left'),B,A,D,o).reason,/gap.*unique/);
        const q=run(select(p,'right'),B,A,D,o);assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.companionHtml,D);
        // An exact whole-fragment inverse is stronger than local context
        // even with repeated text; no ambiguous mapping is needed.
        const exact=html(src,frag('',c)),v=run(undefined,B,A,exact,o);
        assert.equal(run(select(v,'left'),B,A,exact,o).companionHtml,A);
    });
    test('multiple distinct deletion groups and independent rich payload remain exact',()=>{
        const src='begin;'+('q=123456789;'.repeat(10))+'middle;'+('z=987654321;'.repeat(10))+'end;';
        const at=6,bt=src.indexOf('end;'),O2=note('z','old z'),A2=note('z','changed z');
        const frag=(a,z)=>src.slice(0,at)+a+src.slice(at,bt)+z+src.slice(bt)+c;
        const B=html(src,frag(old,O2)),A=html(src,frag(L,A2)),D=html(src,frag('','')),o=opts(src),p=run(undefined,B,A,D,o);
        assert.equal(p.status,'needs-rich-choices',p.reason);assert.equal(p.groups.length,2);
        const m={...p.choicesTemplate,choices:p.groups.map(g=>({id:g.id,choose:g.recordId==='a'?'left':'right'}))},q=run(m,B,A,D,o);
        assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.companionHtml,html(src,frag(L,'')));assert.deepEqual(q.proof.selectedDeletedIds,['z']);
    });
    test('adjacent removed annotations restore in verified ancestor order, empty source remains valid',()=>{
        const src='',B=html(src,old+c),A=html(src,L+C),D=html(src,''),o=opts(src);
        const p=run(undefined,B,A,D,o);assert.equal(p.status,'needs-rich-choices',p.reason);assert.equal(p.groups.length,2);
        const q=run(select(p,'left'),B,A,D,o);assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.companionHtml,A);
        const z=run(select(p,'right'),B,A,D,o);assert.equal(z.status,'verified-rich-choice-preview',z.reason);assert.equal(z.companionHtml,D);
    });
    test('bounded bulk restoration refuses more than 32 records while explicit bulk deletion stays exact',()=>{
        const s='x;',base=Array.from({length:33},(_,i)=>note('n'+i,'old '+i)).join(''),changed=Array.from({length:33},(_,i)=>note('n'+i,'new '+i)).join('');
        const B=html(s,s+base),A=html(s,s+changed),D=html(s,s),o=opts(s),p=run(undefined,B,A,D,o);
        assert.equal(p.status,'needs-rich-choices');assert.equal(p.groups.length,33);
        const refused=run(select(p,'left'),B,A,D,o);assert.equal(refused.status,'blocked');assert.match(refused.reason,/more than 32/);
        const q=run(select(p,'right'),B,A,D,o);assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.companionHtml,D);assert.equal(q.proof.selectedDeletedIds.length,33);
    });
    test('delete conflict visual page explicitly labels removed alternative and combined trace binds exact retained ordinals',()=>{
        const D=b.replace(old,'').replace(c,C),{reviewCombined}=require('../lib/semanticCombinedReview'),{renderReviewHtml}=require('../lib/semanticReviewPage'),{runPage}=require('./semantic-review-page-tests');
        const o=opts('x;y;'),p=reviewCombined(b,l,D,o);assert.equal(p.status,'needs-rich-choices',p.reason);
        const ui=runPage(renderReviewHtml(p));assert.ok(ui.find('pre','Annotation deleted in this branch.'));
        ui.radio('rich-0','right').change();ui.find('button','Download choices.json').click();
        const q=reviewCombined(b,l,D,o,ui.downloads[0].data,{includeAllOutputAnnotations:true});assert.equal(q.status,'verified-combined-preview',q.reason);
        assert.equal(q.companionHtml,b.replace(old,'').replace(c,C));assert.equal(q.outputAnnotationProvenance.summary.annotations,1);assert.deepEqual(q.proof.selectedDeletedIds,['a']);
        const audit=require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(q);assert.equal(audit.binding.recordCount,1);
        assert.equal(audit.explicitDeletionEvidence.decisions[0].recordId,'a');assert.equal(audit.explicitDeletionEvidence.decisions[0].outcome,'delete');
        const v=runPage(renderReviewHtml(q));assert.ok(v.find('p','a · delete · right branch'));
        const bad=JSON.parse(JSON.stringify(q));bad.proof.explicitDeletionDecisions[0].recordId='b';
        assert.throws(()=>require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(bad),/deletion choice evidence/);
    });
    test('same stable ID competing additions exact ancestor gap support explicit omit or either payload and preserve independent trace',()=>{
        const B=b.replace(old,''),A=B.replace('x;','x;'+L),D=B.replace('x;','x;'+R).replace(c,C),o={...opts('x;y;'),traceAnnotationOrigins:true};
        const p=run(undefined,B,A,D,o);assert.equal(p.status,'needs-rich-choices',p.reason);assert.equal(p.groups.length,1);assert.equal(p.groups[0].alternatives.base.notAdded,true);
        for(const [side,wanted] of [['base',''],['left',L],['right',R]]){
            const q=run(select(p,side),B,A,D,o);assert.equal(q.status,'verified-rich-choice-preview',q.reason);
            assert.equal(q.companionHtml,B.replace('x;','x;'+wanted).replace(c,C));assert.equal(q.sourceCandidate,'x;y;');
            assert.equal(q.proof.explicitAdditionDecisions[0].outcome,side==='base'?'omit':'retain');
            assert.equal(q.annotationOrigins.at(-1).side,'right');assert.equal(q.annotationOrigins.at(-1).ordinal,2);
            if(side!=='base')assert.equal(q.annotationOrigins[0].side,side);
        }
        assert.throws(()=>run(select(p,'left'),B,A,D.replace(R,note('a','newer')),o),/different input bytes/);
    });
    test('distinct IDs require an explicit ordering group; same ID at different raw/source gap or extra colliding sibling remain unsupported',()=>{
        const B=b.replace(old,''),A=B.replace('x;','x;'+L),o=opts('x;y;');
        const ordered=run(undefined,B,A,B.replace('x;','x;'+note('other-id','right')),o);
        assert.equal(ordered.status,'needs-rich-choices');assert.equal(ordered.groups[0].type,'ordered-distinct-additions');
        for(const D of [B.replace(c,R+c),B.replace('x;','x;'+R+note('extra','also new'))]){
            const p=run(undefined,B,A,D,o);assert.equal(p.status,'blocked',JSON.stringify(p));assert.equal(p.companionHtml,undefined);
        }
        // Same projected source point but opposite sides of a retained
        // note are distinct raw ancestor gaps.
        const S=html('x;','x;'+c),M=html('x;','x;'+L+c),N=html('x;','x;'+c+R);
        assert.equal(run(undefined,S,M,N,opts('x;')).status,'blocked');
    });
    test('same-ID additions at ambiguous repeated raw gap with independent changed tail refuse rather than infer it',()=>{
        const src='x;'.repeat(700),at=700,frag=(t,tail)=>src.slice(0,at)+t+src.slice(at)+tail;
        const B=html(src,frag('',c)),A=html(src,frag(L,c)),D=html(src,frag(R,C));
        const p=run(undefined,B,A,D,opts(src));assert.equal(p.status,'blocked');assert.equal(p.companionHtml,undefined);
    });
    test('actual combined view labels absent ancestor, exact omit evidence audit and new-only publication binding',async()=>{
        const B=b.replace(old,''),A=B.replace('x;','x;'+L),D=B.replace('x;','x;'+R).replace(c,C),o=opts('x;y;');
        const {reviewCombined}=require('../lib/semanticCombinedReview'),{renderReviewHtml}=require('../lib/semanticReviewPage'),{runPage}=require('./semantic-review-page-tests');
        const p=reviewCombined(B,A,D,o);assert.equal(p.status,'needs-rich-choices',p.reason);
        const u=runPage(renderReviewHtml(p));assert.ok(u.find('pre','No annotation in the ancestor.'));u.radio('rich-0','base').change();u.find('button','Download choices.json').click();
        const m=u.downloads[0].data,q=reviewCombined(B,A,D,o,m,{includeAllOutputAnnotations:true});assert.equal(q.status,'verified-combined-preview',q.reason);
        assert.equal(q.companionHtml,B.replace(c,C));const audit=require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(q);
        assert.equal(audit.binding.recordCount,1);assert.equal(audit.explicitAdditionEvidence.decisions[0].outcome,'omit');
        const v=runPage(renderReviewHtml(q));assert.ok(v.find('p','a · omit · base branch'));
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-new-note-export-'));
        try{
            const files={},out=path.join(dir,'new');
            for(const [i,side] of ['base','left','right'].entries()){
                const source=path.join(dir,side+'.js'),html=source+'.html';await fs.writeFile(source,'x;y;');await fs.writeFile(html,[B,A,D][i]);files[side]={source,html};
            }
            const {previewExport}=require('../lib/semanticMergeExport'),p=previewExport(files,m,out,'example.js');assert.equal(p.status,'approval-required');
            assert.equal(p.approvalTemplate.explicitAdditionEvidenceSha256,q.proof.explicitAdditionEvidenceSha256);
            assert.throws(()=>previewExport(files,m,out,'example.js',{...p.approvalTemplate,approved:true,explicitAdditionEvidenceSha256:'wrong'}),/approval/);
            const done=previewExport(files,m,out,'example.js',{...p.approvalTemplate,approved:true}),receipt=JSON.parse(await fs.readFile(path.join(out,done.receiptName),'utf8'));
            assert.equal(receipt.explicitAdditionEvidence.decisions[0].outcome,'omit');for(const [i,side] of ['base','left','right'].entries())assert.equal(await fs.readFile(files[side].html,'utf8'),[B,A,D][i]);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
    test('actual kdtree same-ID competing new explanations preserve 24 original notes and 21 SVGs; keep at most one exact addition',async()=>{
        const root=path.resolve(__dirname,'../../../'),src=await fs.readFile(path.join(root,'kdtree.js'),'utf8'),B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8');
        const marker='result.nearestNode = root;</span><br>',A=B.replace(marker,'result.nearestNode = root;'+note('new-kdtree-conflict','left')+'</span><br>'),
            D=B.replace(marker,'result.nearestNode = root;'+note('new-kdtree-conflict','right')+'</span><br>'),o=opts(src),p=reviewRich(B,A,D,o);
        assert.equal(p.status,'needs-rich-choices',p.reason);
        for(const [side,expected,count] of [['base',B,24],['left',A,25],['right',D,25]]){
            const q=reviewRich(B,A,D,o,select(p,side));assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.companionHtml,expected);assert.equal(q.sourceCandidate,src);
            assert.equal((q.companionHtml.match(/class="note-button"/g)||[]).length,count);assert.equal((q.companionHtml.match(/<svg\b/g)||[]).length,21);
        }
    });
    test('outer shell drift and untracked donor changes are not silently accepted',()=>{
        const q=run(undefined,b,l,r.replace('<head>','<head><style>body{color:red}</style>'));
        assert.equal(q.code,'unverified-input');assert.equal(q.companionHtml,undefined);
        const a=l.replace('x;','<!--left wrapper-->x;'),d=r.replace('y;','<!--right wrapper-->y;');
        const p=run(undefined,b,a,d);
        if(p.status==='needs-rich-choices'){
            const result=run(select(p,'left'),b,a,d);assert.equal(result.status,'blocked',JSON.stringify(result));assert.equal(result.companionHtml,undefined);
        }else assert.equal(p.status,'blocked');
    });
    test('explicit deletion evidence is bound to new-only approval and receipt without touching original source or rich files',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-deletion-export-'));
        try{
            const D=b.replace(old,'').replace(c,C),o=opts('x;y;'),{reviewCombined}=require('../lib/semanticCombinedReview'),{previewExport}=require('../lib/semanticMergeExport');
            const p=reviewCombined(b,l,D,o),m={...p.choicesTemplate,rich:{...p.choicesTemplate.rich,choices:p.choicesTemplate.rich.choices.map(x=>({...x,choose:'right'}))}};
            const q=reviewCombined(b,l,D,o,m),files={};
            for(const [i,side] of ['base','left','right'].entries()){
                const source=path.join(dir,side+'.js'),html=source+'.html';await fs.writeFile(source,'x;y;');await fs.writeFile(html,[b,l,D][i]);files[side]={source,html};
            }
            const out=path.join(dir,'output'),preview=previewExport(files,m,out,'example.js');assert.equal(preview.status,'approval-required');
            assert.equal(preview.approvalTemplate.explicitDeletionEvidenceSha256,q.proof.explicitDeletionEvidenceSha256);
            assert.throws(()=>previewExport(files,m,out,'example.js',{...preview.approvalTemplate,approved:true,explicitDeletionEvidenceSha256:'wrong'}),/approval/);
            await assert.rejects(fs.stat(out),e=>e.code==='ENOENT');
            const done=previewExport(files,m,out,'example.js',{...preview.approvalTemplate,approved:true}),receipt=JSON.parse(await fs.readFile(path.join(out,done.receiptName),'utf8'));
            assert.equal(receipt.explicitDeletionEvidence.evidenceSha256,q.proof.explicitDeletionEvidenceSha256);assert.equal(receipt.explicitDeletionEvidence.decisions[0].recordId,'a');
            assert.equal(await fs.readFile(path.join(out,'example.js.html'),'utf8'),q.companionHtml);
            for(const [i,side] of ['base','left','right'].entries()){assert.equal(await fs.readFile(files[side].source,'utf8'),'x;y;');assert.equal(await fs.readFile(files[side].html,'utf8'),[b,l,D][i]);}
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
    test('actual kdtree note conflict resolves with all original multimedia retained',async()=>{
        const root=path.resolve(__dirname,'../../../'),src=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const original=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8');
        const B=original.replace(/<button\b(?=[^>]*class="note-button")/,'<button id="review-probe"');
        const A=B.replace(/(id="review-probe"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('left explanation').toString('base64'));
        const D=B.replace(/(id="review-probe"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('right explanation').toString('base64'));
        assert.notEqual(A,B);assert.notEqual(D,B);
        const p=reviewRich(B,A,D,opts(src));assert.equal(p.status,'needs-rich-choices',JSON.stringify(p));
        const q=reviewRich(B,A,D,opts(src),select(p,'right'));assert.equal(q.status,'verified-rich-choice-preview',JSON.stringify(q));
        assert.equal(q.companionHtml,D);
        const inv=inspectEditorHtml(q.companionHtml,{sourceText:src,sourceByteHash:hash(src)});
        assert.equal(inv.inventory.filter(x=>x.kind==='note').length,24);
        assert.equal((q.companionHtml.match(/<svg\b/g)||[]).length,(original.match(/<svg\b/g)||[]).length);
        assert.equal(q.sourceCandidate,src);
    });
    test('actual kdtree delete-versus-edit explicitly retains 24 or removes exactly one note, all 21 SVGs and source preserved',async()=>{
        const root=path.resolve(__dirname,'../../../'),src=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const original=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8'),B=original.replace(/<button\b(?=[^>]*class="note-button")/,'<button id="delete-probe"');
        const env=require('../lib/semanticCompanionEnvelope').splitEnvelope(B,src),inv=inspectEditorHtml(B,{sourceText:src,sourceByteHash:hash(src)}),a=inv.inventory.find(x=>x.id==='delete-probe');
        const f=env.fragment.slice(0,a.editorRange.start)+env.fragment.slice(a.editorRange.end),D=B.slice(0,env.editor.start)+f+B.slice(env.editor.end);
        const A=B.replace(/(id="delete-probe"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('left explanation').toString('base64'));
        const o={...opts(src),traceAnnotationOrigins:true},p=reviewRich(B,A,D,o);assert.equal(p.status,'needs-rich-choices',p.reason);
        for(const [side,notes] of [['left',24],['right',23]]){
            const q=reviewRich(B,A,D,o,select(p,side));assert.equal(q.status,'verified-rich-choice-preview',q.reason);assert.equal(q.sourceCandidate,src);
            assert.equal((q.companionHtml.match(/class="note-button"/g)||[]).length,notes);assert.equal((q.companionHtml.match(/<svg\b/g)||[]).length,21);
            assert.equal(q.companionHtml,side==='left'?A:D);assert.equal(q.proof.explicitDeletionChoicesVerified,true);
        }
    });
    test('rich conflict review CLI returns pending then inert verified choice without changing inputs',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-rich-review-'));
        try{
            const H=[],S=[];for(const [i,h] of [b,l,r].entries()){H.push(path.join(dir,i+'.html'));S.push(path.join(dir,i+'.js'));await fs.writeFile(H[i],h);await fs.writeFile(S[i],'x;y;');}
            const all=[...H,...S],before=await Promise.all(all.map(f=>fs.readFile(f)));
            const args=[path.resolve(__dirname,'../spectral-merge-rich-review.cjs'),...H,'--base-source',S[0],'--left-source',S[1],'--right-source',S[2],'--json'];
            const p=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(p.status,1,p.stdout+p.stderr);
            const m=path.join(dir,'choices.json');await fs.writeFile(m,JSON.stringify(select(JSON.parse(p.stdout),'left')));
            const q=spawnSync(process.execPath,[...args,'--choices',m],{encoding:'utf8'});assert.equal(q.status,0,q.stdout+q.stderr);
            assert.equal(JSON.parse(q.stdout).companionHtml,b.replace(old,L).replace(c,C));
            assert.deepEqual(await Promise.all(all.map(f=>fs.readFile(f))),before);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
