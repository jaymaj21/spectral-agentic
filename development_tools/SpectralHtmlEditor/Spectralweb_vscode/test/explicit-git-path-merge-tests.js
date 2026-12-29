'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
const {readHistoryTriples}=require('../lib/gitReviewObjects'),{reviewHistoricalMerge}=require('../lib/historicalMergeReview'),{previewHistoricalExport}=require('../lib/historicalMergeExport');
const {runPage,unpack}=require('./semantic-review-page-tests');
const cli=path.join(__dirname,'..','spectral-git-merge-review.cjs'),exp=path.join(__dirname,'..','spectral-git-merge-export.cjs');
const source=['x=1;y=2;z=3;','x=4;y=2;z=5;','x=6;y=7;z=3;'];
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const notes=['base','left','right'].map(t=>note('a',t)),other=note('b','other'),changed=note('b','independent');
const svg='<svg id="chart" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>';
const html=(s,i,name)=>'<!doctype html><html><body><div id="editor">'+s+notes[i]+(i===2?changed:other)+svg+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s,...(name?{sourceFileName:name}:{})})+'</script></body></html>';
function fixture(fn,{renameMetadata=false}={}){
    const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'spectral-three-paths-'))),repo=path.join(dir,'repo');fs.mkdirSync(repo);
    const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    const paths=[['base folder/old.js','base folder/old.js.html'],['left folder/left.js','left folder/extra.html'],['right folder/right.js','right folder/right.js.html']];
    const absolute=p=>path.join(repo,p);
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const write=i=>{
            const [s,h]=paths[i];fs.mkdirSync(path.dirname(absolute(s)),{recursive:true});fs.mkdirSync(path.dirname(absolute(h)),{recursive:true});
            if(i){git('mv','--',paths[0][0],s);git('mv','--',paths[0][1],h);}
            fs.writeFileSync(absolute(s),source[i]);fs.writeFileSync(absolute(h),html(source[i],i,renameMetadata?path.basename(s):null));
            if(i===2){fs.copyFileSync(absolute(s),absolute('same-bytes.js'));fs.copyFileSync(absolute(h),absolute('same-bytes.html'));}
            git('add','--all');git('commit','-qm','mapped '+i);return git('rev-parse','HEAD').trim();
        };
        const base=write(0);git('checkout','-qb','left-side',base);const left=write(1);git('checkout','-qb','right-side',base);const right=write(2);
        const opts={repo,base,left,right,source:paths[0][0],companion:paths[0][1],leftSource:paths[1][0],leftCompanion:paths[1][1],rightSource:paths[2][0],rightCompanion:paths[2][1]};
        fs.writeFileSync(absolute(paths[2][0]),'dirty checkout');
        const state=()=>({head:git('rev-parse','HEAD'),refs:git('show-ref'),index:fs.readFileSync(absolute('.git/index')),status:git('status','--porcelain=v1'),source:fs.readFileSync(absolute(paths[2][0])),html:fs.readFileSync(absolute(paths[2][1]))});
        const before=state(),unchanged=()=>assert.deepEqual(state(),before);
        const args=['--repo',repo,'--base',base,'--left',left,'--right',right,'--source',opts.source,'--companion',opts.companion,'--left-source',opts.leftSource,'--left-companion',opts.leftCompanion,'--right-source',opts.rightSource,'--right-companion',opts.rightCompanion];
        return fn({dir,repo,git,opts,paths,args,unchanged});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const choose=(t,layer,side)=>({...t,choices:{...t.choices,[layer]:{...t.choices[layer],choices:t.choices[layer].choices.map(c=>({...c,choose:side}))}}});
function resolve(capture){
    const p=reviewHistoricalMerge(capture);assert.equal(p.status,'needs-source-choices');
    const q=reviewHistoricalMerge(capture,choose(p.choicesTemplate,'source','left'));assert.equal(q.status,'needs-rich-choices',q.review.reason);
    const final=reviewHistoricalMerge(capture,choose(q.choicesTemplate,'rich','right'),{audit:true});assert.equal(final.status,'verified-combined-preview',final.review.reason);
    return {p,q,final};
}
module.exports=test=>{
    test('mapped three-way actual Git moved branches carry exact six paths, source/rich choices and independent edits',()=>fixture(f=>{
        const cap=readHistoryTriples(f.opts),{final}=resolve(cap);
        assert.equal(final.history.pathMapping,'explicitly-selected-three-pairs');
        for(const [i,s] of ['base','left','right'].entries()){assert.equal(final.history[s].source.path,f.paths[i][0]);assert.equal(final.history[s].companion.path,f.paths[i][1]);}
        assert.equal(final.review.sourceCandidate,'x=4;y=7;z=5;');assert.ok(final.review.companionHtml.includes(notes[2]));assert.ok(final.review.companionHtml.includes(changed));assert.ok(final.review.companionHtml.includes(svg));
        assert.equal(final.annotationAudit.gitHistory.bindingSha256,final.history.bindingSha256);assert.equal(final.annotationAudit.binding.recordCount,3);f.unchanged();
    }));
    test('mapped choices and approval cannot retarget an identically byte-valued same-commit alternate pair',()=>fixture(f=>{
        const cap=readHistoryTriples(f.opts),{p,final}=resolve(cap),alternate=readHistoryTriples({...f.opts,rightSource:'same-bytes.js',rightCompanion:'same-bytes.html'});
        assert.deepEqual(cap.inputs,alternate.inputs);assert.equal(cap.evidence.right.commit,alternate.evidence.right.commit);
        assert.notEqual(reviewHistoricalMerge(alternate).history.bindingSha256,final.history.bindingSha256);
        assert.throws(()=>reviewHistoricalMerge(alternate,choose(p.choicesTemplate,'source','left')),/different pinned/);
        const out=path.join(f.dir,'output'),request=previewHistoricalExport(cap,final.choicesTemplate,out,'output.js');
        assert.equal(request.status,'approval-required');assert.equal(fs.existsSync(out),false);
        const alternateFinal=resolve(alternate).final;assert.throws(()=>previewHistoricalExport(alternate,alternateFinal.choicesTemplate,out,'output.js',{...request.approvalTemplate,approved:true}),/approval/);
        assert.equal(fs.existsSync(out),false);f.unchanged();
    }));
    test('actual mapped CLI page/choices and new-only export bind all paths, reject in-repository output',()=>fixture(f=>{
        const p=spawnSync(process.execPath,[cli,...f.args,'--page'],{encoding:'utf8',maxBuffer:32*1024*1024});
        assert.equal(p.status,0,p.stderr);const d=unpack(p.stdout).data,u=runPage(p.stdout);
        assert.equal(d.history.pathMapping,'explicitly-selected-three-pairs');
        assert.ok(u.all().some(x=>x.textContent.includes('All three source/companion pairs selected explicitly')));
        u.radio('source-0','left').change();u.find('button','Download historical choices.json').click();
        const choice=path.join(f.dir,'choices.json');fs.writeFileSync(choice,JSON.stringify(u.downloads[0].data));
        const q=spawnSync(process.execPath,[cli,...f.args,'--choices',choice,'--page'],{encoding:'utf8',maxBuffer:32*1024*1024});assert.equal(q.status,0,q.stderr);
        const v=runPage(q.stdout);v.radio('rich-0','right').change();v.find('button','Download historical choices.json').click();fs.writeFileSync(choice,JSON.stringify(v.downloads[0].data));
        const run=(out,...extra)=>spawnSync(process.execPath,[exp,...f.args,'--output-dir',out,'--source-name','output.js','--choices',choice,...extra],{encoding:'utf8',maxBuffer:32*1024*1024});
        assert.equal(run(path.join(f.repo,'no')).status,2);const out=path.join(f.dir,'new'),r=run(out);assert.equal(r.status,1,r.stderr);
        const request=JSON.parse(r.stdout);assert.equal(fs.existsSync(out),false);
        const approval=path.join(f.dir,'approval.json');fs.writeFileSync(approval,JSON.stringify({...request.approvalTemplate,approved:true}));
        const result=run(out,'--approve',approval);assert.equal(result.status,0,result.stderr);const done=JSON.parse(result.stdout);
        assert.equal(fs.readFileSync(path.join(out,'output.js'),'utf8'),'x=4;y=7;z=5;');const receipt=JSON.parse(fs.readFileSync(path.join(out,done.receiptName),'utf8'));
        assert.equal(receipt.gitHistory.pathMapping,'explicitly-selected-three-pairs');assert.equal(receipt.gitHistory.right.source.path,f.opts.rightSource);
        assert.equal(run(out,'--approve',approval).status,2);f.unchanged();
    }));
    test('mapped Git three-way validates all four explicit paths, verified ancestry and exact entries',()=>fixture(f=>{
        assert.throws(()=>readHistoryTriples({...f.opts,leftSource:undefined}),/both explicit/);
        assert.throws(()=>readHistoryTriples({...f.opts,leftSource:undefined,leftCompanion:undefined}),/both complete explicit/);
        assert.throws(()=>readHistoryTriples({...f.opts,rightCompanion:f.opts.rightSource}),/distinct/);
        assert.throws(()=>readHistoryTriples({...f.opts,rightSource:'../outside'}),/traversal/);
        assert.throws(()=>readHistoryTriples({...f.opts,rightCompanion:'missing.html'}),/exact tree entry/);
        assert.throws(()=>readHistoryTriples({...f.opts,base:f.opts.left}),/common ancestor/);
        f.unchanged();
    }));
    test('explicit moved pair with conflicting outer sourceFileName metadata remains blocked, no automatic shell rebind',()=>fixture(f=>{
        const cap=readHistoryTriples(f.opts),p=reviewHistoricalMerge(cap);
        // Existing shell checks may block before or after source resolution.
        const q=p.status==='needs-source-choices'?reviewHistoricalMerge(cap,choose(p.choicesTemplate,'source','left')):p;
        assert.equal(q.status,'blocked');assert.match(q.review.reason,/shell|envelope/i);
        const out=path.join(f.dir,'blocked'),r=previewHistoricalExport(cap,q.choicesTemplate??undefined,out,'output.js');assert.equal(r.status,'blocked');
        assert.equal(fs.existsSync(out),false);f.unchanged();
    },{renameMetadata:true}));
};
if(require.main===module){let n=0;module.exports((l,f)=>{f();n++;console.log('ok - '+l);});console.log(n+' explicit Git three-way path tests passed');}
