'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process');
const cli=path.join(__dirname,'..','spectral-textconv.cjs');
function layer(source,body,outside=''){
    const meta=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    return '<html><body>'+outside+'<div id="editor">'+body+'</div><script id="spectralweb-metadata" type="application/json">'+meta+'</script></body></html>';
}
const note=s=>'<button id="n" class="note-button" data-message="'+Buffer.from(s).toString('base64')+'">N</button>';
function temp(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-textconv-'));try{return fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
function convert(p){return execFileSync(process.execPath,[cli,p],{encoding:'utf8',maxBuffer:32*1024*1024});}
const sourceLines=s=>s.split('\n').filter(x=>x.startsWith('S '));
module.exports=test=>{
    test('Git textconv is deterministic, separates source from rich differences and retains raw change evidence',()=>temp(dir=>{
        const a=path.join(dir,'one.js.html'),b=path.join(dir,'two.js.html');
        const source='let x=1;\r\n',body='let x=1;<br>';
        fs.writeFileSync(a,layer(source,body+note('old')+'<svg id="img"><text>old</text></svg>'));
        fs.writeFileSync(b,layer(source,body+note('new')+'<svg id="img"><text>new</text></svg>'));
        const A=convert(a),B=convert(b);
        assert.equal(A,convert(a));assert.deepEqual(sourceLines(A),sourceLines(B));assert.ok(A.includes('old'));assert.ok(B.includes('new'));
        assert.ok(!A.includes('data-message=')&&!A.includes('<svg'));assert.match(A,/R .*"note"/);assert.match(A,/R .*"svg"/);
        assert.notEqual(A,B);assert.match(A,/declared/);assert.ok(A.includes('\\r\\n'));
        fs.writeFileSync(b,layer(source,body+note('old')+'<svg id="img"><text>old</text></svg>','<p>outside</p>'));
        const C=convert(b);assert.deepEqual(sourceLines(A),sourceLines(C));assert.notEqual(A,C);
        assert.equal(fs.readFileSync(a,'utf8'),layer(source,body+note('old')+'<svg id="img"><text>old</text></svg>'));
    }));
    test('Git textconv flags unsupported/mismatched layouts, escapes controls and rejects invalid UTF-8',()=>temp(dir=>{
        const p=path.join(dir,'odd.html');
        fs.writeFileSync(p,'<html><p>not Spectral</p></html>');assert.match(convert(p),/unavailable/);
        fs.writeFileSync(p,layer('different','actual'+note('bad\x1b\u202etest')));const out=convert(p);
        assert.match(out,/mismatch/);assert.ok(out.includes('different')&&out.includes('actual'));
        assert.ok(!out.includes('\x1b')&&!out.includes('\u202e'));assert.ok(out.includes('\\u001b')&&out.includes('\\u202e'));
        fs.writeFileSync(p,Buffer.from([0xff]));const fail=spawnSync(process.execPath,[cli,p],{encoding:'utf8'});
        assert.equal(fail.status,2);assert.equal(fail.stdout,'');
    }));
    test('real k-d tree textconv retains all notes and diagrams without raw multimedia',()=>{
        const fixture=path.resolve(__dirname,'..','..','..','kdtree.js.html');
        const out=convert(fixture),rows=out.split('\n').filter(x=>x.startsWith('R ')).map(x=>JSON.parse(x.slice(2)));
        assert.equal(rows.filter(x=>x.kind==='note').length,24);
        assert.equal(rows.filter(x=>x.kind==='svg').length,21);
        assert.ok(!out.includes('data-message=')&&!out.includes('<svg'));
        assert.ok(rows.every(x=>/^[a-f0-9]{64}$/.test(x.rawSha256)));
    });
    test('actual local Git textconv displays rich-only edits without modifying source or repository index',()=>temp(dir=>{
        const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Spectral fixture');git('config','user.email','fixture@example.invalid');
        const name='program space.js.html',p=path.join(dir,name),source='let x=1;',before=layer(source,source+note('before')),after=layer(source,source+note('after'));
        fs.writeFileSync(path.join(dir,'.gitattributes'),'*.js.html diff=spectral\n');
        // Trusted absolute command path, no file-derived shell syntax.
        const quote=x=>"'"+x.replace(/'/g,"'\\''")+"'";
        git('config','diff.spectral.textconv',quote(process.execPath)+' '+quote(cli));
        fs.writeFileSync(p,before);git('add','.');git('commit','-qm','fixture');const index=git('write-tree'),head=git('rev-parse','HEAD');
        fs.writeFileSync(p,after);const d=git('diff','--textconv','--',name);
        assert.match(d,/^-R .*before/m);assert.match(d,/^\+R .*after/m);assert.doesNotMatch(d,/^[+-]S /m);
        assert.equal(git('write-tree'),index);assert.equal(git('rev-parse','HEAD'),head);assert.equal(fs.readFileSync(p,'utf8'),after);
        assert.match(git('diff','--no-textconv','--',name),/data-message=/);
        assert.match(git('show','--textconv','HEAD:'+name),/R .*before/);
    }));
};
