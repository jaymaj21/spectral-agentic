'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const {runPage,unpack}=require('./semantic-review-page-tests');
const cli=path.join(__dirname,'..','spectral-git-working-review.cjs');
const note=t=>'<button class="note-button" id="n" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const layer=(s,t)=>'<html><body><div id="editor">'+s+note(t)+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
function fixture(fn){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-working-cli-')),repo=path.join(dir,'repo');fs.mkdirSync(repo);
    const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const source='file space.js',companion=source+'.html',S=path.join(repo,source),H=path.join(repo,companion);
        fs.writeFileSync(S,'x=1;');fs.writeFileSync(H,layer('x=1;','base'));git('add','.');git('commit','-qm','baseline');const baseline=git('rev-parse','HEAD').trim();
        const args=['--repo',repo,'--source',source,'--companion',companion],run=(...more)=>spawnSync(process.execPath,[cli,...args,...more],{encoding:'utf8',maxBuffer:32*1024*1024});
        return fn({dir,repo,git,S,H,source,companion,baseline,run});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    test('actual saved working review CLI ignores staged content, supports full audit and offline visual page',()=>fixture(f=>{
        fs.writeFileSync(f.H,layer('x=1;','staged distinct'));f.git('add',f.companion);fs.writeFileSync(f.H,layer('x=1;','saved note'));
        const idx=fs.readFileSync(path.join(f.repo,'.git','index')),r=f.run('--json','--exit-code');assert.equal(r.status,1,r.stderr);
        const d=JSON.parse(r.stdout);assert.equal(d.evidence.baseline.commit,f.baseline);assert.equal(d.diff.source.changed,false);assert.equal(d.diff.rich.changes.length,1);
        assert.equal(d.diff.rich.changes[0].after.notePreview,'saved note');assert.ok(!r.stdout.includes('staged distinct'));
        const a=f.run('--audit');assert.equal(a.status,0,a.stderr);assert.equal(JSON.parse(a.stdout).audit.gitWorkingComparison.bindingSha256,d.evidence.bindingSha256);
        const p=f.run('--page');assert.equal(p.status,0,p.stderr);const u=runPage(p.stdout);assert.ok(u.find('h2','Committed baseline and saved working copy'));assert.equal(unpack(p.stdout).data.source.status,'unchanged');assert.equal(u.messages.length,0);
        assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git','index')),idx);assert.equal(f.git('rev-parse','HEAD').trim(),f.baseline);assert.equal(fs.readFileSync(f.H,'utf8'),layer('x=1;','saved note'));
    }));
    test('working CLI stale companion emits diagnostic status 2, refuses complete audit and allows inert stale page',()=>fixture(f=>{
        fs.writeFileSync(f.S,'x=2;');const r=f.run('--json');assert.equal(r.status,2,r.stderr);const d=JSON.parse(r.stdout);assert.equal(d.diff.source.changed,true);assert.equal(d.diff.projectionsVerified,false);
        const a=f.run('--audit');assert.equal(a.status,2);assert.equal(a.stdout,'');
        const page=f.run('--page');assert.equal(page.status,0,page.stderr);assert.equal(unpack(page.stdout).data.diagnostics.classificationVerified,false);
        assert.equal(fs.readFileSync(f.H,'utf8'),layer('x=1;','base'));assert.equal(fs.readFileSync(f.S,'utf8'),'x=2;');
    }));
    test('working CLI exit-code detects any companion byte change, even outside editor; unchanged is zero',()=>fixture(f=>{
        const a=f.run('--json','--exit-code');assert.equal(a.status,0,a.stderr);
        fs.writeFileSync(f.H,layer('x=1;','base').replace('<body>','<body><!-- shell change -->'));
        const b=f.run('--json','--exit-code');assert.equal(b.status,1,b.stderr);const d=JSON.parse(b.stdout);assert.equal(d.diff.source.changed,false);assert.equal(d.diff.editorMarkupChanged,false);
        assert.notEqual(d.evidence.baseline.companion.sha256,d.evidence.working.companion.sha256);
        assert.equal(f.run('--page','--exit-code').status,2);
    }));
};
