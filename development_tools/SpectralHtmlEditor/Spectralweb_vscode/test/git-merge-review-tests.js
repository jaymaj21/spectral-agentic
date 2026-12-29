'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {readHistoryTriples}=require('../lib/gitReviewObjects');
const {reviewHistoricalMerge}=require('../lib/historicalMergeReview');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const cli=path.join(__dirname,'..','spectral-git-merge-review.cjs');
const hash=x=>createHash('sha256').update(x).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const encode=x=>JSON.stringify(x).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
const html=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+encode({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const src=['x=1;y=2;z=3;','x=4;y=2;z=5;','x=6;y=7;z=3;'];
const [old,L,R]=['base','left','right'].map(s=>note('a',s)),other=note('b','other'),changed=note('b','independent');
const docs=src.map((s,i)=>html(s,s+[old,L,R][i]+(i===2?changed:other)));
function fixture(fn,{S=src,H=docs,source='example space.js'}={}){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-git-merge-'));
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Spectral fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const companion=source+'.html',write=i=>{fs.writeFileSync(path.join(dir,source),S[i]);fs.writeFileSync(path.join(dir,companion),H[i]);git('add','--all');git('commit','-qm','revision '+i);return git('rev-parse','HEAD').trim();};
        const base=write(0);git('checkout','-qb','spectral-left',base);const left=write(1);
        git('checkout','-qb','spectral-right',base);const right=write(2);git('tag','spectral-base',base);
        fs.writeFileSync(path.join(dir,source),'dirty-source');fs.writeFileSync(path.join(dir,companion),'dirty-html');
        const opts={repo:dir,base:'refs/tags/spectral-base',left:'refs/heads/spectral-left',right:'refs/heads/spectral-right',source,companion};
        const index=fs.readFileSync(path.join(dir,'.git','index')),head=git('rev-parse','HEAD');
        const unchanged=()=>{assert.deepEqual(fs.readFileSync(path.join(dir,'.git','index')),index);assert.equal(git('rev-parse','HEAD'),head);assert.equal(fs.readFileSync(path.join(dir,source),'utf8'),'dirty-source');assert.equal(fs.readFileSync(path.join(dir,companion),'utf8'),'dirty-html');};
        return fn({dir,git,base,left,right,opts,unchanged});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function choose(t,layer,side){
    return {...t,choices:{...t.choices,[layer]:{...t.choices[layer],choices:t.choices[layer].choices.map(c=>({...c,choose:side}))}}};
}
module.exports=test=>{
    test('historical three-way source then rich decisions compose independent edits and exact committed output audit',()=>fixture(f=>{
        const cap=readHistoryTriples(f.opts),p=reviewHistoricalMerge(cap);
        assert.equal(p.status,'needs-source-choices');assert.equal(p.choicesTemplate.choices.rich,null);assert.equal(p.history.base.commit,f.base);
        assert.equal(p.history.ancestry.baseAncestorOfLeft,true);assert.equal(p.history.ancestry.baseAncestorOfRight,true);
        const q=reviewHistoricalMerge(cap,choose(p.choicesTemplate,'source','left'));assert.equal(q.status,'needs-rich-choices',q.review.reason);
        const final=reviewHistoricalMerge(cap,choose(q.choicesTemplate,'rich','right'),{audit:true});
        assert.equal(final.status,'verified-combined-preview',final.review.reason);assert.equal(final.review.sourceCandidate,'x=4;y=7;z=5;');
        assert.equal(final.review.companionHtml,html(final.review.sourceCandidate,final.review.sourceCandidate+R+changed));
        assert.equal(final.review.companionSha256,hash(final.review.companionHtml));assert.equal(final.review.mergeReady,false);
        assert.equal(final.annotationAudit.gitHistory.bindingSha256,final.history.bindingSha256);assert.equal(final.annotationAudit.binding.recordCount,2);assert.ok(final.annotationAudit.reviewTemplate.decisions.every(x=>x.status==='unreviewed'));
        assert.equal(final.annotationAudit.historicalChoices.historyBindingSha256,p.history.bindingSha256);
        f.unchanged();
    }));
    test('historical choice wrapper accepts equivalent pinned IDs but refuses moved same-byte ref and unrelated base',()=>fixture(f=>{
        const cap=readHistoryTriples(f.opts),p=reviewHistoricalMerge(cap),choices=choose(p.choicesTemplate,'source','left');
        const exact=readHistoryTriples({...f.opts,base:f.base,left:f.left,right:f.right});
        assert.equal(reviewHistoricalMerge(exact,choices).status,'needs-rich-choices');
        assert.throws(()=>readHistoryTriples({...f.opts,base:f.left}),/common ancestor/);
        assert.throws(()=>reviewHistoricalMerge(cap,{...choices,extra:true}),/different pinned/);
        const tree=f.git('rev-parse',f.left+'^{tree}').trim(),later=f.git('commit-tree',tree,'-p',f.left,'-m','same bytes new commit').trim();
        f.git('update-ref','refs/heads/spectral-left',later);
        const moved=readHistoryTriples(f.opts);
        assert.deepEqual(moved.inputs.left,cap.inputs.left);assert.throws(()=>reviewHistoricalMerge(moved,choices),/different pinned/);
        cap.inputs.right.html='tampered';assert.throws(()=>reviewHistoricalMerge(cap),/byte evidence/);
        f.unchanged();
    }));
    test('actual historical merge CLI two-round choices and audit-only output, no candidate payload or writes',()=>fixture(f=>{
        const args=['--repo',f.dir,'--base',f.base,'--left',f.left,'--right',f.right,'--source',f.opts.source,'--companion',f.opts.companion];
        const run=(expected,...extra)=>{const r=spawnSync(process.execPath,[cli,...args,...extra],{encoding:'utf8',maxBuffer:32*1024*1024});assert.equal(r.status,expected,r.stderr);return JSON.parse(r.stdout);};
        const p=run(1,'--json'),file=path.join(f.dir,'choices.json');
        fs.writeFileSync(file,JSON.stringify(choose(p.choicesTemplate,'source','left')));const q=run(1,'--choices',file,'--json');
        fs.writeFileSync(file,'\uFEFF'+JSON.stringify(choose(q.choicesTemplate,'rich','right')));const oldChoices=fs.readFileSync(file),r=run(0,'--choices',file,'--audit');
        assert.equal(r.status,'verified-combined-preview');assert.equal(r.annotationAudit.binding.recordCount,2);
        assert.equal(r.review.sourceCandidate,undefined);assert.equal(r.review.companionHtml,undefined);
        assert.deepEqual(fs.readFileSync(file),oldChoices);f.unchanged();
        fs.writeFileSync(file,'{"format":"spectral-git-merge-choices-v1","format":"duplicate"}');
        const bad=spawnSync(process.execPath,[cli,...args,'--choices',file,'--audit'],{encoding:'utf8'});assert.equal(bad.status,2);assert.equal(bad.stdout,'');
    }));
    test('actual historical offline conflict pages download outer history-bound manifests in two visual rounds',()=>fixture(f=>{
        const {runPage,unpack}=require('./semantic-review-page-tests');
        const args=['--repo',f.dir,'--base',f.base,'--left',f.left,'--right',f.right,'--source',f.opts.source,'--companion',f.opts.companion];
        const page=(...a)=>execFileSync(process.execPath,[cli,...args,'--page',...a],{encoding:'utf8',maxBuffer:32*1024*1024});
        const first=page(),d=unpack(first).data,u=runPage(first),file=path.join(f.dir,'historical-choices.json');
        assert.ok(u.find('h2','Pinned Git merge history'));assert.equal(d.history.base.commit,f.base);assert.equal(d.history.left.commit,f.left);assert.equal(d.history.right.commit,f.right);
        assert.equal(d.status,'needs-source-choices');assert.ok(!unpack(first).raw.includes('<'));
        u.radio('source-0','left').change();u.find('button','Download historical choices.json').click();
        const m=u.downloads[0];assert.equal(m.name,'historical-choices.json');assert.equal(m.data.historyBindingSha256,d.history.bindingSha256);assert.equal(m.data.choices.rich,null);
        fs.writeFileSync(file,JSON.stringify(m.data));
        const second=page('--choices',file),v=runPage(second);assert.equal(unpack(second).data.status,'needs-rich-choices');
        v.radio('rich-0','right').change();v.find('button','Download historical choices.json').click();
        fs.writeFileSync(file,JSON.stringify(v.downloads[0].data));const final=page('--choices',file),r=unpack(final).data,w=runPage(final);
        assert.equal(r.status,'verified-combined-preview');assert.equal(r.complete.source,'x=4;y=7;z=5;');assert.equal(r.complete.companion,html(r.complete.source,r.complete.source+R+changed));
        assert.ok(!w.all().some(n=>n.tagName==='button'&&/export|approval/i.test(n.textContent)));assert.equal(w.messages.length,0);f.unchanged();
    }));
    test('actual kdtree committed branches retain independent source changes and all multimedia in historical preview',()=>{
        const root=path.resolve(__dirname,'..','..','..'),b=fs.readFileSync(path.join(root,'kdtree.js'),'utf8');
        const B=fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8').replace(/<button\b(?=[^>]*class="note-button")/,'<button id="combined-probe"');
        const l=b.replace('this.left = null;','this.left = true;'),r=b.replace('this.left = null;','this.left = false;').replace('result.nearestNode = root;','result.nearestNode = node;');
        const edit=(h,s,t,n)=>h.replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">'+t+'</span>')
            .replace(/(id="combined-probe"[^>]*data-message=")[^"]+/,'$1'+Buffer.from(n).toString('base64'))
            .replace(/(<script id="spectralweb-metadata" type="application\/json">)([\s\S]*?)(<\/script>)/,(_,a,m,z)=>a+JSON.stringify({...JSON.parse(m),plainText:s},null,2).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]))+z);
        const A=edit(B,l,'true','left payload'),D=edit(B,r,'false','right payload').replace('result.nearestNode = root;','result.nearestNode = node;');
        return fixture(f=>{
            const cap=readHistoryTriples(f.opts),p=reviewHistoricalMerge(cap);
            assert.equal(p.status,'needs-source-choices');const q=reviewHistoricalMerge(cap,choose(p.choicesTemplate,'source','left'));
            assert.equal(q.status,'needs-rich-choices',q.review.reason);const v=reviewHistoricalMerge(cap,choose(q.choicesTemplate,'rich','right'),{audit:true});
            assert.equal(v.status,'verified-combined-preview',v.review.reason);assert.equal(v.review.sourceCandidate,l.replace('result.nearestNode = root;','result.nearestNode = node;'));
            assert.equal(extractEditorInnerHtml(v.review.companionHtml),extractEditorInnerHtml(D).replace('.left = <span style="color:#614395">false</span>','.left = <span style="color:#614395">true</span>'));
            assert.ok(v.annotationAudit.binding.recordCount>=47);f.unchanged();
        },{S:[b,l,r],H:[B,A,D],source:'kdtree.js'});
    });
};
