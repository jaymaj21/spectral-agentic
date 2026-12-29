'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),{execFileSync,spawnSync}=require('node:child_process');
const {readHistoryPairs,makeReader,literalPath,revision,verifyHistoryCapture}=require('../lib/gitReviewObjects');
const {review}=require('../spectral-git-review.cjs');
const cli=path.join(__dirname,'..','spectral-git-review.cjs');
const hash=x=>createHash('sha256').update(x).digest('hex');
function layer(source,body,note){
    const m=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    return '<html><body><div id="editor">'+body+'<button class="note-button" id="n" data-message="'+Buffer.from(note).toString('base64')+'">N</button></div><script id="spectralweb-metadata" type="application/json">'+m+'</script></body></html>';
}
function fixture(fn,format='sha1'){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-history-'));
    const git=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q','--object-format='+format);git('config','user.name','Spectral disposable');git('config','user.email','fixture@example.invalid');
        // Deliberately disable fixture autocrlf to test exact stored bytes.
        git('config','core.autocrlf','false');return fn(dir,git);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const commit=(git,msg)=>{git('add','--all');git('commit','-qm',msg);return git('rev-parse','HEAD').trim();};
module.exports=test=>{
    test('historical Git review pairs exact committed source and rich data without consulting dirty worktree',()=>fixture((dir,git)=>{
        const source='nested dir/[literal] - π.js',companion=source+'.html',S=path.join(dir,source),H=path.join(dir,companion);
        fs.mkdirSync(path.dirname(S));const old='let x=1;\r\n',changed='let x=2;\r\n';
        fs.writeFileSync(S,old);fs.writeFileSync(H,layer(old,'let x=1;<br>','before'));const a=commit(git,'base');
        fs.writeFileSync(H,layer(old,'let x=1;<br>','after'));const b=commit(git,'note only');git('tag','review-base',a);
        git('branch','review-note',b);
        fs.writeFileSync(S,changed);fs.writeFileSync(H,layer(changed,'let x=2;<br>','after'));const c=commit(git,'source only');
        fs.writeFileSync(S,'dirty current source');fs.writeFileSync(H,'dirty current companion');
        const index=fs.readFileSync(path.join(dir,'.git','index')),refs=git('show-ref'),head=git('rev-parse','HEAD');
        const args={repo:dir,left:'refs/tags/review-base',right:'refs/heads/review-note',source,companion,audit:true};
        const r=review(args);
        assert.equal(r.evidence.left.commit,a);assert.equal(r.evidence.right.commit,b);assert.equal(r.evidence.left.source.sha256,hash(old));
        assert.equal(r.diff.source.changed,false);assert.equal(r.diff.rich.changes.length,1);assert.ok(r.audit);
        const two=review({...args,left:b,right:'HEAD',audit:false});
        assert.equal(two.evidence.right.commit,c);assert.equal(two.diff.source.changed,true);
        assert.deepEqual(fs.readFileSync(path.join(dir,'.git','index')),index);assert.equal(git('show-ref'),refs);assert.equal(git('rev-parse','HEAD'),head);
        assert.equal(fs.readFileSync(S,'utf8'),'dirty current source');assert.equal(fs.readFileSync(H,'utf8'),'dirty current companion');
        const out=JSON.parse(execFileSync(process.execPath,[cli,'--repo',dir,'--left',a,'--right',b,'--source',source,'--companion',companion,'--audit'],{encoding:'utf8'}));
        assert.equal(out.evidence.right.commit,b);assert.equal(out.diff.source.changed,false);
    }));
    test('captured UTF-8 proof refuses a lone surrogate even when replacement-byte hash is identical',()=>fixture((dir,git)=>{
        fs.writeFileSync(path.join(dir,'program.js'),'\ufffd');fs.writeFileSync(path.join(dir,'program.js.html'),layer('\ufffd','\ufffd','note'));
        const a=commit(git,'valid replacement character'),capture=readHistoryPairs({repo:dir,left:a,right:a,source:'program.js',companion:'program.js.html'});
        assert.equal(verifyHistoryCapture(capture,['left','right']),true);
        capture.inputs.left.source='\ud800';assert.equal(hash(capture.inputs.left.source),capture.inputs.left.sourceSha256);
        assert.equal(verifyHistoryCapture(capture,['left','right']),false);
    }));
    test('historical reader pins once, preserves BOM/CRLF and accepts literal punctuation with no filters',()=>fixture((dir,git)=>{
        const names=process.platform==='win32'?['--leading.js','[unmatched].js','odd space.js']:['--leading.js','[unmatched}.js','colon:entry.js','quote"and\'single.js','newline\nname.js','$(touch NO).js'];
        const bytes=Buffer.from('\ufeffα\r\n末\rfinal');
        for(const n of names)fs.writeFileSync(path.join(dir,n),bytes);
        const a=commit(git,'bytes');const reader=makeReader(dir),pin=reader.pin('HEAD');
        fs.writeFileSync(path.join(dir,names[0]),'different new commit');const later=commit(git,'moved HEAD');assert.notEqual(a,later);assert.equal(reader.pin('HEAD').commit,later);
        const marker=path.join(dir,'no-filter-marker');
        fs.writeFileSync(path.join(dir,'.gitattributes'),'*.js filter=forbidden diff=forbidden\n');
        git('config','filter.forbidden.smudge',`echo no > "${marker}"`);git('config','diff.forbidden.textconv',`echo no > "${marker}"`);
        git('config','core.fsmonitor',`echo no > "${marker}"`);
        for(const n of names){
            const e=reader.readBlob(pin.commit,n,'source');assert.equal(e.sha256,hash(bytes));assert.equal(e.text,bytes.toString('utf8'));assert.equal(e.bytes,bytes.length);
        }
        assert.equal(pin.commit,a);assert.ok(!fs.existsSync(marker));
        const prev=process.env.GIT_DIR;try{process.env.GIT_DIR=path.join(dir,'no-such-git-dir');assert.equal(makeReader(dir).pin('HEAD').commit,later);}finally{if(prev===undefined)delete process.env.GIT_DIR;else process.env.GIT_DIR=prev;}assert.ok(!fs.existsSync(path.join(dir,'NO')));
        assert.throws(()=>makeReader(dir).readBlob(a,names[0],'source'),/immutable/);
    }));
    test('history refuses nonliteral/unsupported refs and paths, symlink, missing and oversized blobs',()=>fixture((dir,git)=>{
        for(const x of ['../evil','/root','nest/../a','x//a','a\\b','x\0a','C:/root',''])assert.throws(()=>literalPath(x));
        for(const x of ['main','HEAD~1','HEAD:path','--help','refs/heads/a..b','refs/heads/a@{1}','refs/heads/a^','refs/heads/x.lock'])assert.throws(()=>revision(x));
        fs.writeFileSync(path.join(dir,'good'),'x');fs.writeFileSync(path.join(dir,'large'),Buffer.alloc(2*1024*1024+1));fs.writeFileSync(path.join(dir,'invalid'),Buffer.from([0xff]));
        if(process.platform!=='win32')fs.symlinkSync('good',path.join(dir,'symlink'));
        const a=commit(git,'rejections'),reader=makeReader(dir);reader.pin(a);
        assert.throws(()=>reader.readBlob(a,'missing','source'),/tree entry/);
        assert.throws(()=>reader.readBlob(a,'large','source'),/budget/);
        assert.throws(()=>reader.readBlob(a,'invalid','source'));
        if(process.platform!=='win32')assert.throws(()=>reader.readBlob(a,'symlink','source'),/regular committed blob/);
        assert.throws(()=>reader.pin('refs/heads/not-present'));
        const obj=git('rev-parse','HEAD:good').trim();assert.throws(()=>reader.pin(obj));
        const result=spawnSync(process.execPath,[cli,'--repo',dir,'--left','HEAD~1','--right','HEAD','--source','good','--companion','large'],{encoding:'utf8'});
        assert.equal(result.status,2);assert.equal(result.stdout,'');
    }));
    test('actual kdtree historical note-only audit and explicit bare repository review',()=>fixture((dir,git)=>{
        const root=path.resolve(__dirname,'..','..','..'),source='kdtree.js',companion='kdtree.js.html';
        fs.copyFileSync(path.join(root,source),path.join(dir,source));
        fs.copyFileSync(path.join(root,companion),path.join(dir,companion));
        const a=commit(git,'walkthrough baseline'),p=path.join(dir,companion);
        const original=fs.readFileSync(p,'utf8'),updated=original.replace(/(<button class="note-button"[^>]*?data-message=")([^"]+)(")/,(_,x,y,z)=>x+Buffer.from(Buffer.from(y,'base64').toString('utf8')+' Historical review example.').toString('base64')+z);
        assert.notEqual(original,updated);fs.writeFileSync(p,updated);const b=commit(git,'walkthrough note');
        const result=review({repo:dir,left:a,right:b,source,companion,audit:true});
        assert.equal(result.diff.source.changed,false);assert.equal(result.diff.rich.changes.length,1);
        assert.equal(result.diff.rich.changes[0].kind,'note');assert.ok(result.audit);
        const bare=path.join(dir,'bare copy with space.git');git('clone','-q','--bare','.',bare);
        const other=review({repo:bare,left:a,right:b,source,companion,audit:true});
        assert.deepEqual(other,result);
    }));
    test('SHA-256 Git objects use independently verified blob IDs and fail closed on missing promisor object',()=>fixture((dir,git)=>{
        fs.writeFileSync(path.join(dir,'plain'),'exact');const a=commit(git,'SHA256'),reader=makeReader(dir);
        assert.equal(reader.format,'sha256');assert.equal(a.length,64);reader.pin(a);
        const blob=reader.readBlob(a,'plain','source');assert.equal(blob.blob,git('rev-parse','HEAD:plain').trim());
        assert.equal(blob.sha256,hash('exact'));git('config','extensions.partialClone','origin');git('config','remote.origin.promisor','true');
        git('config','remote.origin.url','ext::echo forbidden');git('config','protocol.ext.allow','always');
        fs.unlinkSync(path.join(dir,'.git','objects',blob.blob.slice(0,2),blob.blob.slice(2)));
        assert.throws(()=>reader.readBlob(a,'plain','source'),/failed\/refused/);
    },'sha256'));
};
