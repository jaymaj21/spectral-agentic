'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {readHistoryTriples}=require('../lib/gitReviewObjects');
const {reviewHistoricalMerge}=require('../lib/historicalMergeReview');
const {prepareHistoricalExport,previewHistoricalExport}=require('../lib/historicalMergeExport');
const {writePair}=require('../lib/semanticMergeExport');
const cli=path.join(__dirname,'..','spectral-git-merge-export.cjs'),hash=x=>createHash('sha256').update(x).digest('hex');
const source=['x=1;y=2;','x=3;y=2;','x=4;y=5;'];
const note=t=>'<button class="note-button" id="note" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const svg='<svg id="diagram" viewBox="0 0 40 20"><rect width="20" height="10"/></svg>';
const html=(s,t)=>'<html><body><div id="editor" data-source-file="example.js">'+s+note(t)+svg+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',plainText:s})+'</script></body></html>';
function fixture(fn){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-history-export-')),repo=path.join(dir,'repo'),parent=path.join(dir,'exports');
    fs.mkdirSync(repo);fs.mkdirSync(parent);
    const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const S=path.join(repo,'example.js'),H=S+'.html',write=i=>{fs.writeFileSync(S,source[i]);fs.writeFileSync(H,html(source[i],['base','left','right'][i]));git('add','.');git('commit','-qm','revision '+i);return git('rev-parse','HEAD').trim();};
        const base=write(0);git('checkout','-qb','left',base);const left=write(1);git('checkout','-qb','right',base);const right=write(2);
        fs.writeFileSync(S,'dirty source');fs.writeFileSync(H,'dirty companion');
        const opts={repo,base,left:'refs/heads/left',right:'refs/heads/right',source:'example.js',companion:'example.js.html'};
        const capture=readHistoryTriples(opts),p=reviewHistoricalMerge(capture),choose=(t,layer,side)=>({...t,choices:{...t.choices,[layer]:{...t.choices[layer],choices:t.choices[layer].choices.map(c=>({...c,choose:side}))}}});
        const q=reviewHistoricalMerge(capture,choose(p.choicesTemplate,'source','left')),final=reviewHistoricalMerge(capture,choose(q.choicesTemplate,'rich','right'));assert.equal(final.status,'verified-combined-preview');
        const index=fs.readFileSync(path.join(repo,'.git','index')),head=git('rev-parse','HEAD'),untouched=()=>{assert.deepEqual(fs.readFileSync(path.join(repo,'.git','index')),index);assert.equal(git('rev-parse','HEAD'),head);assert.equal(fs.readFileSync(S,'utf8'),'dirty source');assert.equal(fs.readFileSync(H,'utf8'),'dirty companion');};
        return fn({dir,repo,parent,git,base,left,right,opts,capture,final,choices:final.choicesTemplate,out:path.join(parent,'new-pair'),untouched});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const approve=p=>({...p.approvalTemplate,approved:true}),preview=(f,approval)=>previewHistoricalExport(f.capture,f.choices,f.out,'example.js',approval);
module.exports=test=>{
    test('historical export approval binds pinned history, exact decisions/output and destination, receipt last; originals untouched',()=>fixture(f=>{
        const p=preview(f);assert.equal(p.status,'approval-required');assert.equal(fs.existsSync(f.out),false);
        const a=p.approvalTemplate;assert.equal(a.format,'spectral-git-merge-export-approval-v1');assert.equal(a.historyBindingSha256,f.final.history.bindingSha256);
        assert.equal(a.historicalChoicesSha256,hash(JSON.stringify(f.choices)));assert.equal(a.annotationProvenanceSha256,f.final.review.outputAnnotationProvenance.evidenceSha256);
        for(const k of ['historyBindingSha256','historicalChoicesSha256','annotationProvenanceSha256','parentIdentitySha256','repositoryLocationSha256','reviewId','choicesSha256','sourceSha256','companionSha256','sourceName','directory']){
            assert.throws(()=>preview(f,{...approve(p),[k]:'wrong'}),/approval/);assert.equal(fs.existsSync(f.out),false);
        }
        assert.throws(()=>preview(f,{...approve(p),approved:'true'}),/approval/);
        const done=preview(f,approve(p));assert.equal(done.status,'exported');
        assert.equal(fs.readFileSync(path.join(f.out,'example.js'),'utf8'),'x=3;y=5;');assert.equal(fs.readFileSync(path.join(f.out,'example.js.html'),'utf8'),html('x=3;y=5;','right'));
        const r=JSON.parse(fs.readFileSync(path.join(f.out,done.receiptName),'utf8'));assert.equal(r.format,'spectral-git-merge-export-receipt-v1');
        assert.equal(r.gitHistory.left.commit,f.left);assert.equal(r.gitHistory.right.commit,f.right);assert.deepEqual(r.historicalChoices,f.choices);assert.equal(r.status,'complete');
        assert.equal(r.annotationProvenanceSha256,a.annotationProvenanceSha256);assert.throws(()=>preview(f,approve(p)),/already exists/);f.untouched();
    }));
    test('historical export refuses repository child, administrative/link paths, invalid name and replaced parent',()=>fixture(f=>{
        const p=preview(f);
        for(const out of [path.join(f.repo,'new'),path.join(f.repo,'.git','new')])assert.throws(()=>previewHistoricalExport(f.capture,f.choices,out,'example.js'),/outside/);
        if(process.platform!=='win32'){
            const link=path.join(f.dir,'repo-link');fs.symlinkSync(f.repo,link);
            assert.throws(()=>previewHistoricalExport(f.capture,f.choices,path.join(link,'new'),'example.js'),/outside/);
            const existing=path.join(f.parent,'existing');fs.mkdirSync(existing);const symlink=path.join(f.parent,'symlink');fs.symlinkSync(existing,symlink);
            assert.throws(()=>previewHistoricalExport(f.capture,f.choices,symlink,'example.js'),/already exists/);
        }
        assert.throws(()=>previewHistoricalExport(f.capture,f.choices,f.out,'../example.js'));assert.throws(()=>previewHistoricalExport(f.capture,f.choices,f.out,'renamed.js'),/source name/);
        fs.renameSync(f.parent,path.join(f.dir,'old-parent'));fs.mkdirSync(f.parent);
        assert.throws(()=>preview(f,approve(p)),/approval/);assert.equal(fs.existsSync(f.out),false);
        const worktree=path.join(f.dir,'linked');f.git('worktree','add','--detach',worktree,f.base);
        const linked=readHistoryTriples({...f.opts,repo:worktree});
        assert.throws(()=>previewHistoricalExport(linked,f.choices,path.join(f.repo,'new'),'example.js'),/outside/);
        assert.throws(()=>previewHistoricalExport(linked,f.choices,path.join(worktree,'new'),'example.js'),/outside/);
        f.untouched();
    }));
    test('immutable captured history may survive ref move; fresh re-resolved same-byte ref rejects approval; tamper midwrite rolls back',()=>fixture(f=>{
        const p=preview(f),tree=f.git('rev-parse',f.left+'^{tree}').trim(),later=f.git('commit-tree',tree,'-p',f.left,'-m','same bytes another commit').trim();
        f.git('update-ref','refs/heads/left',later);
        const moved=readHistoryTriples(f.opts);
        assert.deepEqual(moved.inputs.left,f.capture.inputs.left);assert.throws(()=>previewHistoricalExport(moved,f.choices,f.out,'example.js',approve(p)),/different pinned/);
        const pinned=readHistoryTriples({...f.opts,left:f.left,right:f.right});
        assert.deepEqual(previewHistoricalExport(pinned,f.choices,f.out,'example.js').approvalTemplate,p.approvalTemplate);
        const prepared=prepareHistoricalExport(f.capture,f.choices,f.out,'example.js');let writes=0;
        const io={...fs,writeFileSync(fd,bytes){fs.writeFileSync(fd,bytes);if(++writes===2)f.capture.inputs.left.source='tamper';}};
        assert.throws(()=>writePair(prepared,approve(p),io),/Captured historical inputs.*rolled back/);
        assert.equal(fs.existsSync(f.out),false);f.untouched();
    }));
    test('actual historical export CLI previews then accepts only exact approval, publishes new verified pair',()=>fixture(f=>{
        const choices=path.join(f.dir,'choices.json'),approval=path.join(f.dir,'approval.json');fs.writeFileSync(choices,JSON.stringify(f.choices));
        const args=['--repo',f.repo,'--base',f.base,'--left',f.left,'--right',f.right,'--source',f.opts.source,'--companion',f.opts.companion,'--output-dir',f.out,'--source-name','example.js','--choices',choices];
        const run=(...more)=>spawnSync(process.execPath,[cli,...args,...more],{encoding:'utf8',maxBuffer:32*1024*1024});
        const p=run();assert.equal(p.status,1,p.stderr);const request=JSON.parse(p.stdout);assert.equal(request.status,'approval-required');assert.equal(request.review,undefined);assert.equal(fs.existsSync(f.out),false);
        fs.writeFileSync(approval,JSON.stringify({...request.approvalTemplate,approved:false}));assert.equal(run('--approve',approval).status,2);assert.equal(fs.existsSync(f.out),false);
        fs.writeFileSync(approval,'\uFEFF'+JSON.stringify(approve(request)));const r=run('--approve',approval);assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).status,'exported');
        assert.equal(fs.readFileSync(path.join(f.out,'example.js'),'utf8'),'x=3;y=5;');assert.equal(run('--approve',approval).status,2);f.untouched();
    }));
};
