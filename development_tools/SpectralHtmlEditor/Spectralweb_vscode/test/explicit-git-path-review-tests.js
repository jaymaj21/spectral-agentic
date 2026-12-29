'use strict';
// Actual local disposable Git rename/move and explicit path comparison.
// No automatic rename inference, no original repository writes by review.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {generate,parseArgs}=require('../spectral-git-visual-diff-page.cjs');
const {readHistoryPairs,readHistoryBaseline,verifyHistoryCapture}=require('../lib/gitReviewObjects');
const {readWorkingPairFromDisk,verifyWorkingPairOnDisk,buildWorkingVisualDiff}=require('../lib/vscodeWorkingDiffInputs');
const {runPage,unpack}=require('./semantic-review-page-tests');
const sha=b=>createHash('sha256').update(b).digest('hex');
const note=t=>'<button class="note-button" id="same-note" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const layer=(s,t)=>'<html><body><div id="editor">'+s+note(t)+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const cli=path.join(__dirname,'..','spectral-git-visual-diff-page.cjs');
function fixture(fn){
    const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'spectral-explicit-pair-'))),repo=path.join(dir,'repo');fs.mkdirSync(repo);
    const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const source='old folder/file space.js',companion=source+'.html',rightSource='new folder/renamed.js',rightCompanion=rightSource+'.html';
        fs.mkdirSync(path.join(repo,'old folder'));fs.mkdirSync(path.join(repo,'new folder'));
        const S=path.join(repo,source),H=path.join(repo,companion),R=path.join(repo,rightSource),Q=path.join(repo,rightCompanion);
        fs.writeFileSync(S,'x=1;');fs.writeFileSync(H,layer('x=1;','old note'));git('add','--',source,companion);git('commit','-qm','base');const left=git('rev-parse','HEAD').trim();
        git('mv','--',source,rightSource);git('mv','--',companion,rightCompanion);
        fs.writeFileSync(R,'x=2;');fs.writeFileSync(Q,layer('x=2;','renamed note'));git('add','--',rightSource,rightCompanion);git('commit','-qm','rename');const right=git('rev-parse','HEAD').trim();
        const output=path.join(dir,'mapped review.html'),o={repo,source,companion,rightSource,rightCompanion,left,right,output};
        const state=()=>({old:fs.existsSync(S),oldCompanion:fs.existsSync(H),src:fs.readFileSync(R),html:fs.readFileSync(Q),index:fs.readFileSync(path.join(repo,'.git','index')),head:git('rev-parse','HEAD'),refs:git('show-ref')});
        const run=(...more)=>spawnSync(process.execPath,[cli,'--repo',repo,'--source',source,'--companion',companion,'--right-source',rightSource,'--right-companion',rightCompanion,...more],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
        return fn({dir,repo,git,S,H,R,Q,o,left,right,output,state,run});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    test('Explicit mapped historical pair reads exact renamed blobs without guessing',()=>fixture(f=>{
        const before=f.state(),c=readHistoryPairs(f.o);
        assert.ok(verifyHistoryCapture(c,['left','right']));assert.equal(c.evidence.pathMapping,'explicitly-selected-right-pair');
        assert.equal(c.evidence.left.source.path,f.o.source);assert.equal(c.evidence.right.source.path,f.o.rightSource);
        assert.equal(c.evidence.right.companion.path,f.o.rightCompanion);
        assert.equal(c.inputs.left.source,'x=1;');assert.equal(c.inputs.right.source,'x=2;');assert.deepEqual(f.state(),before);
        assert.throws(()=>readHistoryPairs({...f.o,rightSource:undefined,rightCompanion:undefined}),/exact tree entry/);
    }));
    test('Mapped historical offline page carries exact relative path evidence, explicit label and no absolute checkout',()=>fixture(f=>{
        const before=f.state(),r=f.run('--left',f.left,'--right',f.right,'--output',f.output);assert.equal(r.status,0,r.stderr);
        const receipt=JSON.parse(r.stdout),page=fs.readFileSync(f.output,'utf8'),d=unpack(page).data,u=runPage(page);
        assert.equal(receipt.sha256,sha(page));assert.equal(d.history.right.source.path,f.o.rightSource);assert.equal(d.history.left.companion.path,f.o.companion);
        assert.ok(u.find('p','Paths selected independently; no automatic rename detection.'));
        assert.equal(d.branches.right.sourcePreview,'x=2;');assert.equal(d.session,null);assert.ok(!page.includes(f.repo));
        assert.deepEqual(f.state(),before);
    }));
    test('Explicit mapped saved-working comparison verifies a renamed path and excludes staged content',()=>fixture(f=>{
        fs.writeFileSync(f.Q,layer('x=2;','staged private note'));f.git('add','--',f.o.rightCompanion);
        fs.writeFileSync(f.R,'x=3;');fs.writeFileSync(f.Q,layer('x=3;','saved new note'));
        const before=f.state(),r=f.run('--working','--baseline',f.left,'--output',f.output);assert.equal(r.status,0,r.stderr);
        const page=fs.readFileSync(f.output,'utf8'),d=unpack(page).data,u=runPage(page),w=d.workingComparison;
        assert.equal(w.pathMapping,'explicitly-selected-working-pair');assert.equal(w.baseline.source.path,f.o.source);assert.equal(w.working.source.path,f.o.rightSource);
        assert.equal(w.working.companion.path,f.o.rightCompanion);assert.equal(d.branches.right.sourcePreview,'x=3;');
        assert.ok(u.find('p','Paths selected independently; no automatic rename detection.'));assert.ok(!page.includes('staged private note'));assert.ok(!page.includes(f.repo));
        const c=readHistoryBaseline({...f.o,left:f.left}),m=readWorkingPairFromDisk(c,{source:f.o.rightSource,companion:f.o.rightCompanion}),native=buildWorkingVisualDiff(c,m);
        assert.equal(JSON.parse(r.stdout).evidenceSha256,native.workingComparison.bindingSha256);verifyWorkingPairOnDisk(c,m);assert.deepEqual(f.state(),before);
    }));
    test('Explicit map requires both literal distinct paths, not traversal, duplicate or alias',()=>fixture(f=>{
        const partial=['--repo',f.repo,'--source',f.o.source,'--companion',f.o.companion,'--left',f.left,'--right',f.right,'--output',f.output,'--right-source',f.o.rightSource];
        assert.throws(()=>parseArgs(partial),/both explicit/);assert.throws(()=>parseArgs([...partial,'--right-companion',f.o.rightSource]),/distinct/);
        assert.throws(()=>parseArgs([...partial,'--right-companion','../escape']),/path/i);
        assert.throws(()=>parseArgs([...partial,'--right-source','other','--right-companion',f.o.rightCompanion]),/Duplicate/);
        const c=readHistoryBaseline({...f.o,left:f.left});
        if(process.platform!=='win32'){
            const alias='hard link.html';fs.linkSync(f.R,path.join(f.repo,alias));
            assert.throws(()=>readWorkingPairFromDisk(c,{source:f.o.rightSource,companion:alias}),/aliases/);
            const sym='symlink.html';fs.symlinkSync(f.Q,path.join(f.repo,sym));
            assert.throws(()=>readWorkingPairFromDisk(c,{source:f.o.rightSource,companion:sym}),/symlinks/);
        }
    }));
    test('Mapped saved-working late input replacement refuses receipt without touching Git',()=>fixture(f=>{
        const baseline=f.state(),io=Object.create(fs);io.writeFileSync=(fd,b)=>{fs.writeFileSync(fd,b);fs.writeFileSync(f.R,'late');};
        assert.throws(()=>generate({...f.o,left:undefined,right:undefined,working:true,baseline:f.left},io),/Report was not verified/);
        assert.ok(fs.existsSync(f.output));assert.equal(fs.readFileSync(f.R,'utf8'),'late');
        assert.deepEqual(fs.readFileSync(f.Q),baseline.html);assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git','index')),baseline.index);assert.equal(f.git('rev-parse','HEAD'),baseline.head);
    }));
    test('Same-path historical default evidence unchanged and missing explicit pair refused',()=>fixture(f=>{
        const c=readHistoryPairs({repo:f.repo,left:f.right,right:f.right,source:f.o.rightSource,companion:f.o.rightCompanion});
        assert.equal(c.evidence.pathMapping,undefined);assert.equal(c.evidence.left.source.path,f.o.rightSource);
        assert.throws(()=>readHistoryPairs({...f.o,rightCompanion:'absent.html'}),/exact tree entry/);
        assert.throws(()=>generate({...f.o,output:path.join(f.repo,'output.html')}),/outside the repository/);
    }));
};
if(require.main===module){let n=0;module.exports((label,fn)=>{fn();n++;console.log('ok - '+label);});console.log(n+' explicit Git path review tests passed');}
