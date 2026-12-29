'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {buildAnnotationReviewAudit,checkAnnotationReview,parseAnnotationReview,serializeAudit,MAX_RECORDS,MAX_COMMENT}=require('../lib/annotationReviewAudit');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const note=(id,label)=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(label).toString('base64')+'">N</button>';
const html=(source,fragment)=>'<html><body><div id="editor" data-source-file="sample.js">\n'+fragment+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source})+'</script></body></html>';
const opts=(b,l=b,r=b)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const run=(S,F,m,full=true)=>reviewCombined(...S.map((s,i)=>html(s,F[i])),opts(...S),m,{includeAllOutputAnnotations:full});
const clone=x=>JSON.parse(JSON.stringify(x));
const baseline=()=>{const s='x;y;',a=note('','same'),b=note('n','other'),f='x;'+a+a+'y;'+b;return run([s,s,s],[f,f,f]);};
module.exports=test=>{
    test('complete annotation audit includes all 200 records, default webview still bounded and exact trace digest independently recomputes',()=>{
        const s='x;',f=s+Array.from({length:200},(_,i)=>note('n'+i,'note '+i)).join('');
        const regular=run([s,s,s],[f,f,f],undefined,false);
        const full=run([s,s,s],[f,f,f]);
        const p=full.outputAnnotationProvenance;
        assert.equal(regular.status,'verified-combined-preview');assert.equal(p.records.length,180);assert.equal(p.omitted,20);
        assert.equal(regular.outputAnnotationProvenance.allRecords,undefined);
        assert.equal(regular.outputAnnotationProvenance.evidenceSha256,p.evidenceSha256);
        const {reviewData}=require('../lib/semanticReviewPage');
        assert.equal(reviewData(full,{boundedNative:true}).outputAnnotationProvenance.allRecords,undefined);
        assert.equal(reviewData(full,{boundedNative:true}).outputAnnotationProvenance.records.length,180);
        assert.throws(()=>buildAnnotationReviewAudit(regular),/Complete/);
        const audit=buildAnnotationReviewAudit(full);
        assert.equal(audit.summary.annotations,200);assert.equal(audit.allRecords.length,200);
        assert.equal(audit.reviewTemplate.decisions.length,200);assert.equal(audit.displayOmitted,20);
        assert.deepEqual(audit.allRecords.map(x=>x.evidence),p.allRecords);
        assert.deepEqual(audit.inputFingerprints,full.inputs);assert.deepEqual(audit.choicesManifest,full.choicesTemplate);assert.deepEqual(audit.branchEvidence,p.branchEvidence);
        assert.equal(audit.binding.evidenceSha256,hash(JSON.stringify({reviewId:p.reviewId,choicesSha256:p.choicesSha256,sourceSha256:p.sourceSha256,companionSha256:p.companionSha256,branchEvidence:p.branchEvidence,records:p.allRecords})));
        assert.equal(new Set(audit.reviewTemplate.decisions.map(x=>x.recordId)).size,200);
        assert.ok(audit.reviewTemplate.decisions.every(x=>x.status==='unreviewed'&&x.comment===''));
    });
    test('identical anonymous notes have separate exact ordinal identities; template starts entirely unreviewed',()=>{
        const audit=buildAnnotationReviewAudit(baseline()),rows=audit.allRecords;
        assert.equal(rows.length,3);assert.equal(rows[0].evidence.payloadSha256,rows[1].evidence.payloadSha256);
        assert.notEqual(rows[0].recordId,rows[1].recordId);assert.equal(rows[0].evidence.outputOrdinal,1);
        const receipt=checkAnnotationReview(audit,audit.reviewTemplate);
        assert.equal(receipt.status,'review-incomplete');assert.deepEqual(receipt.summary,{unreviewed:3,reviewed:0,needsRework:0});
        assert.match(receipt.notice,/not|No claim/i);
    });
    test('review declaration receipt records statuses and comments but does not certify correctness or authorize export',()=>{
        const audit=buildAnnotationReviewAudit(baseline()),d=clone(audit.reviewTemplate);
        d.decisions[0].status='reviewed';d.decisions[0].comment='Checked exact source against note.';
        d.decisions[1].status='needs-rework';d.decisions[1].comment='<script>not executable</script>';
        let r=checkAnnotationReview(audit,d);
        assert.equal(r.status,'needs-rework');assert.deepEqual(r.summary,{unreviewed:1,reviewed:1,needsRework:1});
        const {notice,receiptSha256,...core}=r;assert.equal(receiptSha256,hash(JSON.stringify(core)));
        assert.equal(r.decisions[1].comment,'<script>not executable</script>');
        for(const e of d.decisions)e.status='reviewed';
        r=checkAnnotationReview(audit,d);assert.equal(r.status,'all-records-marked-reviewed');
        assert.match(r.notice,/No claim of authorship, correctness/);
        assert.equal(r.approved,undefined);assert.ok(!Object.keys(r).includes('exportPermission'));
    });
    test('strict complete checklist rejects forged, duplicate, missing, reordered, stale, extra and invalid comment fields',()=>{
        const audit=buildAnnotationReviewAudit(baseline());
        const bad=[
            x=>{x.decisions.pop();},x=>{x.decisions.push(clone(x.decisions[0]));},
            x=>{x.decisions[1]=clone(x.decisions[0]);},x=>{x.decisions.reverse();},
            x=>{x.decisions[0].recordId='f'.repeat(64);},x=>{x.decisions[0].outputOrdinal=2;},
            x=>{x.binding.sourceSha256='f'.repeat(64);},x=>{x.binding.evidenceSha256='a'.repeat(64);},
            x=>{x.binding.choicesSha256='b'.repeat(64);},x=>{x.binding.recordCount=2;},
            x=>{x.decisions[0].status='approved';},x=>{x.decisions[0].comment='x'.repeat(MAX_COMMENT+1);},
            x=>{x.decisions[0].comment='bad\0';},x=>{x.decisions[0].comment='\uD800';},
            x=>{x.decisions[0].extra=true;},x=>{x.extra=true;},x=>{delete x.decisions[0].comment;},
            x=>{x.decisions[0].recordId=null;},
        ];
        for(const corrupt of bad){const x=clone(audit.reviewTemplate);corrupt(x);assert.throws(()=>checkAnnotationReview(audit,x));}
        const input=JSON.stringify(audit.reviewTemplate).replace('"status":"unreviewed"','"status":"unreviewed","statu\\u0073":"reviewed"');
        assert.throws(()=>parseAnnotationReview(input),/duplicate/);
        assert.deepEqual(parseAnnotationReview(JSON.stringify(audit.reviewTemplate)),audit.reviewTemplate);
    });
    test('source revision or annotation payload changes invalidate previous checklist even when local IDs repeat',()=>{
        const a=buildAnnotationReviewAudit(baseline());
        const s='x=1;y;',t='x=2;y;',n=note('n','same');
        const b=buildAnnotationReviewAudit(run([s,s,s],[s+n,s+n,s+n]));
        const c=buildAnnotationReviewAudit(run([s,t,s],[s+n,t+n,s+n]));
        assert.throws(()=>checkAnnotationReview(c,b.reviewTemplate),/stale/);
        const d=buildAnnotationReviewAudit(run([s,s,s],[s+n,s+n,s+note('n','changed')]));
        assert.throws(()=>checkAnnotationReview(d,b.reviewTemplate),/stale/);
        assert.throws(()=>checkAnnotationReview(b,a.reviewTemplate),/stale/);
    });
    test('forged full provenance or omitted record list cannot be accepted as a complete audit',()=>{
        const p=baseline();
        const incomplete=clone(p);incomplete.outputAnnotationProvenance.allRecords.pop();
        assert.throws(()=>buildAnnotationReviewAudit(incomplete),/Incomplete/);
        const changed=clone(p);changed.outputAnnotationProvenance.allRecords[0].payloadSha256='f'.repeat(64);
        assert.throws(()=>buildAnnotationReviewAudit(changed),/digest mismatch/);
        const changedInputs=clone(p);changedInputs.inputs.left.sourceSha256="a".repeat(64);
        assert.throws(()=>buildAnnotationReviewAudit(changedInputs),/input fingerprints/);
        const changedSource=clone(p);changedSource.sourceCandidate+='injected';
        assert.throws(()=>buildAnnotationReviewAudit(changedSource),/does not verify/);
        const changedCompanion=clone(p);changedCompanion.companionHtml+='injected';
        assert.throws(()=>buildAnnotationReviewAudit(changedCompanion),/does not verify/);
        const changedChoices=clone(p);changedChoices.choicesTemplate.reviewId='injected';
        assert.throws(()=>buildAnnotationReviewAudit(changedChoices),/does not verify/);
        const unresolved=run(['x','l','r'],['x'+note('n','a'),'l'+note('n','b'),'r'+note('n','c')]);
        assert.notEqual(unresolved.status,'verified-combined-preview');
        assert.throws(()=>buildAnnotationReviewAudit(unresolved),/complete verified/);
    });
    test('explicit competing payload choices produce distinct exact reusable audit manifests, never transferable review declarations',()=>{
        const s='x;',S=[s,s,s],F=[s+note('n','base'),s+note('n','left'),s+note('n','right')];
        const p=run(S,F);
        assert.equal(p.status,'needs-rich-choices');
        const choice=side=>({...p.choicesTemplate,rich:{...p.choicesTemplate.rich,choices:p.choicesTemplate.rich.choices.map(c=>({...c,choose:side}))}});
        const a=buildAnnotationReviewAudit(run(S,F,choice('left')));
        const b=buildAnnotationReviewAudit(run(S,F,choice('right')));
        assert.equal(a.allRecords[0].evidence.origin.side,'left');
        assert.equal(b.allRecords[0].evidence.origin.side,'right');
        assert.notEqual(a.binding.choicesSha256,b.binding.choicesSha256);
        assert.throws(()=>checkAnnotationReview(b,a.reviewTemplate),/stale/);
    });
    test('complete audit refuses excessive record count rather than offering partial checkbox approval',()=>{
        const p=baseline(),n=MAX_RECORDS+1;
        p.outputAnnotationProvenance.allRecords=Array(n).fill(p.outputAnnotationProvenance.allRecords[0]);
        p.outputAnnotationProvenance.summary.annotations=n;
        p.outputAnnotationProvenance.omitted=n-p.outputAnnotationProvenance.records.length;
        assert.throws(()=>buildAnnotationReviewAudit(p),/exceeds complete record limit/);
    });
    test('verified output with no annotation records does not claim human review',()=>{
        const s='x;',review=run([s,s,s],[s,s,s]),audit=buildAnnotationReviewAudit(review);
        assert.equal(audit.binding.recordCount,0);
        assert.equal(checkAnnotationReview(audit,audit.reviewTemplate).status,'no-annotation-records');
    });
    test('annotation audit CLI recomputes exact six-file preview, verifies declarations and leaves every input unchanged',()=>{
        const dir=fs.mkdtempSync(path.join(__dirname,'annotation-audit-'));
        try{
            const s='let x=1;',f=s+note('n','explanation'),names=['base','left','right'];
            const files=names.flatMap(n=>[path.join(dir,n+'.html'),path.join(dir,n+'.js')]);
            names.forEach((n,i)=>{fs.writeFileSync(files[i*2],html(s,f));fs.writeFileSync(files[i*2+1],s);});
            const original=files.map(x=>hash(fs.readFileSync(x)));
            const args=[files[0],files[2],files[4],...names.flatMap((n,i)=>['--'+n+'-source',files[i*2+1]])];
            const invoke=(...extra)=>spawnSync(process.execPath,[path.join(__dirname,'..','spectral-merge-annotation-audit.cjs'),...args,...extra],{encoding:'utf8',maxBuffer:4*1024*1024});
            const first=invoke();assert.equal(first.status,0,first.stderr);
            const audit=JSON.parse(first.stdout);assert.equal(audit.binding.recordCount,1);
            assert.equal(audit.reviewTemplate.decisions[0].status,'unreviewed');
            const reviewFile=path.join(dir,'review.json');fs.writeFileSync(reviewFile,JSON.stringify(audit.reviewTemplate));
            const incomplete=invoke('--review-file',reviewFile);assert.equal(incomplete.status,1,incomplete.stderr);
            assert.equal(JSON.parse(incomplete.stdout).status,'review-incomplete');
            const d=clone(audit.reviewTemplate);d.decisions[0].status='reviewed';d.decisions[0].comment='reviewer statement';
            fs.writeFileSync(reviewFile,JSON.stringify(d));
            const done=invoke('--review-file',reviewFile);assert.equal(done.status,0,done.stderr);
            const receipt=JSON.parse(done.stdout);assert.equal(receipt.status,'all-records-marked-reviewed');
            assert.equal(receipt.binding.sourceSha256,hash(s));
            assert.deepEqual(files.map(x=>hash(fs.readFileSync(x))),original);
            assert.equal(fs.readdirSync(dir).length,7);
            for(let i=0;i<files.length;i+=2)fs.writeFileSync(files[i],html(s,s+note('n','different')));
            const stale=invoke('--review-file',reviewFile);assert.equal(stale.status,2);assert.match(stale.stderr,/stale/);
            assert.equal(stale.stdout,'');
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
};
