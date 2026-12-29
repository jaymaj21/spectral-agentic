'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {generate,parseArgs}=require('../spectral-git-visual-diff-page.cjs');
const {runPage,unpack}=require('./semantic-review-page-tests');
const {readHistoryPairs,readHistoryBaseline}=require('../lib/gitReviewObjects');
const {buildHistoricalVisualDiff}=require('../lib/vscodeHistoricalDiff');
const {readWorkingPairFromDisk,buildWorkingVisualDiff}=require('../lib/vscodeWorkingDiffInputs');
const cli=path.join(__dirname,'..','spectral-git-visual-diff-page.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const note=t=>'<button class="note-button" id="n" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const layer=(s,t)=>'<html><body><div id="editor">'+s+note(t)+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
function fixture(fn){
    const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'spectral-offline-git-'))),repo=path.join(dir,'repo');fs.mkdirSync(repo);
    const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const source='file space.js',companion=source+'.html',S=path.join(repo,source),H=path.join(repo,companion);
        fs.writeFileSync(S,'x=1;');fs.writeFileSync(H,layer('x=1;','base'));git('add','.');git('commit','-qm','base');const left=git('rev-parse','HEAD').trim();
        fs.writeFileSync(S,'x=2;');fs.writeFileSync(H,layer('x=2;','second'));git('add','.');git('commit','-qm','second');const right=git('rev-parse','HEAD').trim();
        git('branch','review',left);
        const output=path.join(dir,'new report.html'),o={repo,source,companion,left,right,output};
        const run=(...more)=>spawnSync(process.execPath,[cli,'--repo',repo,'--source',source,'--companion',companion,...more],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
        const state=()=>({src:fs.readFileSync(S),html:fs.readFileSync(H),index:fs.readFileSync(path.join(repo,'.git','index')),head:git('rev-parse','HEAD'),refs:git('show-ref')});
        return fn({dir,repo,git,S,H,o,left,right,output,run,state});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    test('Git historical offline report pins both committed revisions and ignores dirty checkout',()=>fixture(f=>{
        fs.writeFileSync(f.S,'dirty');fs.writeFileSync(f.H,'dirty companion');const before=f.state();
        const r=f.run('--left',f.left,'--right',f.right,'--output',f.output);assert.equal(r.status,0,r.stderr);
        const receipt=JSON.parse(r.stdout),page=fs.readFileSync(f.output,'utf8'),d=unpack(page).data,u=runPage(page);
        const native=buildHistoricalVisualDiff(readHistoryPairs(f.o));assert.equal(receipt.inputId,native.inputId);assert.equal(receipt.sha256,sha(page));
        assert.equal(d.history.left.commit,f.left);assert.equal(d.history.right.commit,f.right);assert.equal(d.branches.right.sourcePreview,'x=2;');assert.equal(d.session,null);assert.ok(u.find('h2','Pinned Git history'));assert.match(page,/Offline committed-blob snapshot/);assert.equal(u.messages.length,0);assert.ok(!page.includes(f.repo));assert.deepEqual(f.state(),before);
    }));
    test('Git saved-working offline report excludes staged and unsaved contents, preserves index and exact evidence',()=>fixture(f=>{
        fs.writeFileSync(f.H,layer('x=2;','staged distinct'));f.git('add',f.o.companion);fs.writeFileSync(f.H,layer('x=2;','saved current note'));
        const before=f.state(),r=f.run('--working','--baseline',f.right,'--output',f.output);assert.equal(r.status,0,r.stderr);
        const receipt=JSON.parse(r.stdout),page=fs.readFileSync(f.output,'utf8'),d=unpack(page).data,u=runPage(page);
        const c=readHistoryBaseline({...f.o,left:f.right}),w=readWorkingPairFromDisk(c),native=buildWorkingVisualDiff(c,w);
        assert.equal(receipt.evidenceSha256,native.workingComparison.bindingSha256);assert.equal(d.inputId,native.inputId);assert.equal(d.branches.right.sourceName,f.o.source);
        assert.ok(u.find('h2','Committed baseline and saved working copy'));assert.match(page,/Offline pinned baseline and saved working-copy snapshot/);assert.ok(!page.includes('staged distinct'));assert.ok(!page.includes(f.repo));assert.deepEqual(f.state(),before);
    }));
    test('Git visual report rejects output in worktree or metadata, existing output and aliases',()=>fixture(f=>{
        const before=f.state();for(const output of [path.join(f.repo,'new.html'),path.join(f.repo,'.git','new.html')])assert.throws(()=>generate({...f.o,output}),/outside the repository/);
        generate(f.o);const bytes=fs.readFileSync(f.output);
        assert.throws(()=>generate(f.o),/already exists/);assert.deepEqual(fs.readFileSync(f.output),bytes);
        if(process.platform!=='win32'){const link=path.join(f.dir,'link');fs.symlinkSync(f.repo,link);assert.throws(()=>generate({...f.o,output:path.join(link,'new.html')}),/canonical/);}
        assert.deepEqual(f.state(),before);
    }));
    test('Git working report late saved input change refuses receipt and leaves only explicit uncertain report',()=>fixture(f=>{
        const before=f.state(),io=Object.create(fs);io.writeFileSync=(fd,b)=>{fs.writeFileSync(fd,b);fs.writeFileSync(f.S,'late');};
        assert.throws(()=>generate({...f.o,left:undefined,right:undefined,working:true,baseline:f.right},io),/Report was not verified/);
        assert.ok(fs.existsSync(f.output));assert.equal(fs.readFileSync(f.S,'utf8'),'late');
        assert.deepEqual(fs.readFileSync(f.H),before.html);assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git','index')),before.index);assert.equal(f.git('rev-parse','HEAD'),before.head);
    }));
    test('committed report remains pinned if local ref moves after capture',()=>fixture(f=>{
        const io=Object.create(fs);io.writeFileSync=(fd,b)=>{fs.writeFileSync(fd,b);f.git('update-ref','refs/heads/review',f.right);};
        const receipt=generate({...f.o,left:'refs/heads/review'},io),d=unpack(fs.readFileSync(f.output,'utf8')).data;
        assert.equal(d.history.left.commit,f.left);assert.equal(receipt.classificationVerified,true);assert.equal(f.git('rev-parse','refs/heads/review').trim(),f.right);
    }));
    test('Git report accepts literal leading-hyphen repository paths without command interpretation',()=>fixture(f=>{
        const source='--literal file.js',companion=source+'.html';
        fs.writeFileSync(path.join(f.repo,source),'z=1;');fs.writeFileSync(path.join(f.repo,companion),layer('z=1;','literal'));
        f.git('add','--',source,companion);f.git('commit','-qm','literal paths');const ref=f.git('rev-parse','HEAD').trim();
        const args=['--repo',f.repo,'--source',source,'--companion',companion,'--left',ref,'--right',ref,'--output',f.output];
        const r=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
        assert.equal(r.status,0,r.stderr);const d=unpack(fs.readFileSync(f.output,'utf8')).data;
        assert.equal(d.history.left.source.path,source);assert.equal(d.branches.left.sourcePreview,'z=1;');
    }));
    test('Git offline modes reject conflicting options and preserve provisional projection diagnostics',()=>fixture(f=>{
        assert.throws(()=>parseArgs(['--repo',f.repo,'--source',f.o.source,'--companion',f.o.companion,'--output',f.output,'--working','--right',f.right]),/Choose two/);
        assert.throws(()=>parseArgs(['--repo',f.repo,'--repo',f.repo]),/Duplicate/);
        fs.writeFileSync(f.S,'x=9;');const receipt=generate({...f.o,left:undefined,right:undefined,working:true});
        assert.equal(receipt.classificationVerified,false);const d=unpack(fs.readFileSync(f.output,'utf8')).data;assert.equal(d.diagnostics.right.metadataMatchesFile,false);
    }));
};
