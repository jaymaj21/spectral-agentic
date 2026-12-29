'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {buildDiffAnnotationAudit,checkDiffAnnotationReview}=require('../lib/diffAnnotationReviewAudit');
const {checkAnnotationReview,parseAnnotationReview}=require('../lib/annotationReviewAudit');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const note=(id,t)=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f,metadata=true)=>'<html><body><div id="editor" data-source-file="sample.js">\n'+f+'\n</div>'+(metadata?'<script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script>':'')+'</body></html>';
const input=(s,h)=>({source:s,html:h,sourceSha256:hash(s),htmlSha256:hash(h)});
const audit=(sL,sR,fL,fR)=>buildDiffAnnotationAudit({left:input(sL,html(sL,fL)),right:input(sR,html(sR,fR))});
const clone=JSON.parse;
const copy=x=>clone(JSON.stringify(x));
const rows=a=>a.allRecords.map(x=>x.evidence);
const STATUS=r=>r.status;
const defaultAudit=()=>audit('x;','x;','x;'+note('same','before')+note('old','gone'),'x;'+note('same','after')+note('new','added'));
module.exports=test=>{
    test('two-way complete audit has changed, added, removed records with exact four-file binding and full digest',()=>{
        const a=defaultAudit(),r=rows(a);
        assert.equal(a.summary.leftAnnotations,2);assert.equal(a.summary.rightAnnotations,2);
        assert.equal(a.summary.rows,3);assert.equal(a.summary.pairedAnnotations,1);
        assert.deepEqual(r.map(STATUS),['payload-changed','added','removed']);
        assert.equal(r[0].left.id,'same');assert.equal(r[0].right.id,'same');assert.equal(r[0].correspondence.method,'stable-id');
        assert.equal(r[1].left,null);assert.equal(r[2].right,null);
        const {evidenceSha256,...binding}=a.binding;
        assert.equal(evidenceSha256,hash(JSON.stringify({binding,metadata:a.metadata,diagnostics:a.diagnostics,summary:a.summary,groups:a.ambiguityGroups,records:r})));
        assert.equal(a.binding.comparisonId,hash(JSON.stringify([binding.leftSourceSha256,binding.leftCompanionSha256,binding.rightSourceSha256,binding.rightCompanionSha256])));
        assert.ok(a.allRecords.every(x=>x.recordId===hash(JSON.stringify(['spectral-diff-annotation-record-v1',evidenceSha256,x.evidence]))));
        assert.ok(a.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));
    });
    test('exact same rich fragment with CRLF source-only change flags raw context without inventing payload change',()=>{
        const f='x;<br>y;'+note('equal','same'),a=audit('x;\r\ny;','x;\ny;',f,f),r=rows(a)[0];
        assert.equal(r.status,'context-review');assert.equal(r.correspondence.method,'identical-fragment');
        assert.equal(r.flags.rawChanged,true);assert.equal(r.flags.projectedChanged,false);
        assert.equal(r.flags.payloadChanged,false);assert.equal(r.flags.serializationChanged,false);
    });
    test('duplicate anonymous notes remain unpaired with exact complete shared ambiguity group',()=>{
        const a=audit('x','x','x'+note(null,'old')+note(null,'old'),'x'+note(null,'new')+note(null,'new'));
        const r=rows(a);assert.equal(a.summary.leftAnnotations,2);assert.equal(a.summary.rightAnnotations,2);
        assert.equal(a.summary.rows,4);assert.equal(a.summary.pairedAnnotations,0);
        assert.deepEqual(r.map(STATUS),['ambiguous-right','ambiguous-right','ambiguous-left','ambiguous-left']);
        assert.equal(a.ambiguityGroups.length,1);
        assert.ok(r.every(x=>x.correspondence.kind==='unpaired-ambiguity'&&x.correspondence.groupId===a.ambiguityGroups[0].groupId));
        assert.ok(r.every(x=>!x.left||!x.right));assert.equal(new Set(a.allRecords.map(x=>x.recordId)).size,4);
    });
    test('category-changing stable ID represented once with both exact sides, not dropped from annotation checklist',()=>{
        const a=audit('x','x','x'+note('move','old'),'<span id="move">x</span>');
        const r=rows(a);
        assert.equal(a.summary.leftAnnotations,1);assert.equal(a.summary.rightAnnotations,0);
        assert.equal(a.summary.rows,1);assert.equal(a.summary.categoryTransitions,1);
        assert.equal(r[0].status,'kind-or-category-changed');assert.equal(r[0].left.id,'move');assert.equal(r[0].right.id,'move');
        assert.equal(r[0].right.category,'structure');assert.equal(r[0].left.category,'annotation');
        const b=audit('x','x','<span id="move">x</span>','x'+note('move','new'));
        assert.equal(b.summary.categoryTransitions,1);assert.equal(rows(b)[0].status,'kind-or-category-changed');
    });
    test('weak correspondence is a candidate and independent flags survive status precedence',()=>{
        const n=note(null,'same'),a=audit('a\nb','changed\nb','a'+n+'<br>b','changed<br>b'+n),r=rows(a)[0];
        assert.equal(r.correspondence.strength,'candidate');assert.equal(r.flags.candidateCorrespondence,true);
        assert.ok(r.flags.projectedChanged||r.flags.rawChanged||r.status==='uncertain');
        const p=audit('x','x','x'+note('n','before'),'x'+note('n','after')),m=rows(p)[0];
        assert.equal(m.status,'payload-changed');assert.equal(m.flags.payloadChanged,true);
    });
    test('complete diff audit has >180 rows, identical anonymous repeats keep ordinal binding',()=>{
        const s='x',f=s+note(null,'repeat').repeat(200),a=audit(s,s,f,f);
        assert.equal(a.summary.rows,200);assert.equal(a.summary.pairedAnnotations,200);
        assert.equal(a.allRecords.length,200);assert.equal(new Set(a.allRecords.map(x=>x.recordId)).size,200);
        assert.ok(rows(a).every(x=>x.correspondence.method==='identical-fragment'&&x.left.ordinal===x.right.ordinal));
    });
    test('whole shell and other structural changes are not silently certified by annotation-only checklist',()=>{
        const s='x',f=s+note('n','same'),l=html(s,f),r=l.replace('</body>','<script>inert data</script></body>');
        const a=buildDiffAnnotationAudit({left:input(s,l),right:input(s,r)});
        assert.equal(a.diagnostics.companionBytesChanged,true);assert.equal(a.diagnostics.editorMarkupChanged,false);
        assert.equal(a.summary.rows,1);assert.match(a.notice,/not a certification of all structural/);
    });
    test('two-way checklist validates all declarations, separate binding schema and exact stale/forged refusal',()=>{
        const a=defaultAudit(),d=copy(a.reviewTemplate);
        d.decisions[0].status='reviewed';d.decisions[1].status='needs-rework';
        const r=checkDiffAnnotationReview(a,d);assert.equal(r.status,'needs-rework');
        assert.deepEqual(r.summary,{reviewed:1,needsRework:1,unreviewed:1});
        const {notice,receiptSha256,...core}=r;assert.equal(receiptSha256,hash(JSON.stringify(core)));
        assert.equal(r.format,'spectral-diff-annotation-review-receipt-v1');
        assert.throws(()=>checkAnnotationReview(a,d),/merge/);
        for(const mutate of [x=>x.decisions.pop(),x=>x.decisions.reverse(),x=>{x.decisions[1]=x.decisions[0];},x=>{x.binding.comparisonId='0'.repeat(64);},x=>{x.decisions[0].status='approved';}]){
            const bad=copy(d);mutate(bad);assert.throws(()=>checkDiffAnnotationReview(a,bad));
        }
        const changed=audit('x;','x=2;','x;'+note('n','same'),'x=2;'+note('n','same'));
        assert.throws(()=>checkDiffAnnotationReview(changed,d),/stale/);
        const source='x',h=html(source,source),sha=hash(source);
        const merged=reviewCombined(h,h,h,{baseSource:source,leftSource:source,rightSource:source,baseSourceHash:sha,leftSourceHash:sha,rightSourceHash:sha},undefined,{includeAllOutputAnnotations:true});
        const mergeAudit=require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(merged);
        assert.throws(()=>checkDiffAnnotationReview(a,mergeAudit.reviewTemplate),/stale/);
        assert.throws(()=>checkDiffAnnotationReview(mergeAudit,d),/two-way/);
    });
    test('audit refuses stale metadata, unverified projection, duplicate explicit IDs and mismatched bytes; absent metadata explicit',()=>{
        const good=input('x',html('x','x'+note('id','good')));
        assert.throws(()=>buildDiffAnnotationAudit({left:good,right:input('y',html('x','x'))}),/verified source projection/);
        assert.throws(()=>buildDiffAnnotationAudit({left:good,right:input('x',html('y','x'))}),/non-stale metadata/);
        assert.throws(()=>buildDiffAnnotationAudit({left:good,right:input('x',html('x','x'+note('dup','a')+note('dup','b')))}),/unique IDs/);
        assert.throws(()=>buildDiffAnnotationAudit({left:good,right:{...good,htmlSha256:'0'.repeat(64)}}),/fingerprints/);
        const noMeta=input('x',html('x','x'+note('id','good'),false));
        const accepted=buildDiffAnnotationAudit({left:noMeta,right:good});
        assert.equal(accepted.metadata.leftDeclaredSourceMatches,null);assert.equal(accepted.metadata.rightDeclaredSourceMatches,true);
    });
    test('actual four-file CLI recomputes exact comparison, validates declaration, never writes original files',()=>{
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-diff-annotation-'));
        try{
            const paths=['l.html','r.html','l.js','r.js'].map(n=>path.join(dir,n));
            const s='x',raw=[html(s,s+note('n','old')),html(s,s+note('n','new')),s,s];
            paths.forEach((x,i)=>fs.writeFileSync(x,raw[i]));
            const args=[paths[0],paths[1],'--left-source',paths[2],'--right-source',paths[3]];
            const invoke=(...extra)=>spawnSync(process.execPath,[path.join(__dirname,'..','spectral-diff-annotation-audit.cjs'),...args,...extra],{encoding:'utf8',maxBuffer:4*1024*1024});
            const first=invoke();assert.equal(first.status,0,first.stderr);
            const a=JSON.parse(first.stdout);assert.equal(a.summary.rows,1);
            const file=path.join(dir,'review.json');fs.writeFileSync(file,JSON.stringify(a.reviewTemplate));
            assert.equal(invoke('--review-file',file).status,1);
            a.reviewTemplate.decisions[0].status='reviewed';
            fs.writeFileSync(file,'\ufeff'+JSON.stringify(a.reviewTemplate));
            const checked=invoke('--review-file',file);assert.equal(checked.status,0,checked.stderr);
            assert.equal(JSON.parse(checked.stdout).status,'all-records-marked-reviewed');
            assert.deepEqual(paths.map(p=>fs.readFileSync(p,'utf8')),raw);assert.equal(fs.readdirSync(dir).length,5);
            fs.writeFileSync(paths[1],html(s,s+note('n','again')));
            const stale=invoke('--review-file',file);assert.equal(stale.status,2);assert.match(stale.stderr,/stale/);assert.equal(stale.stdout,'');
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
};
