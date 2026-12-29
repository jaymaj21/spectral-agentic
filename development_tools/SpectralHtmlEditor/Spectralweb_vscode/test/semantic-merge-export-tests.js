'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {previewExport,prepare,writePair}=require('../lib/semanticMergeExport');
const hash=x=>createHash('sha256').update(x).digest('hex');
const source='const n=1;\r\n// α😀\r\n';
const html='<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\nconst n=1;<br>// α😀<br>\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',plainText:source})+'</script></body></html>';
function fixture(fn){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-export-'));
    try{
        const files={};for(const s of ['base','left','right']){
            files[s]={source:path.join(dir,s+'.js'),html:path.join(dir,s+'.html')};
            fs.writeFileSync(files[s].source,source);fs.writeFileSync(files[s].html,html);
        }
        const originals=Object.values(files).flatMap(x=>[x.source,x.html]),before=originals.map(p=>fs.readFileSync(p));
        const out=path.join(dir,'merged');fn({dir,files,out,originals,before});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const plan=(files,out,approval)=>previewExport(files,undefined,out,'example.js',approval);
const approve=p=>({...p.approvalTemplate,approved:true});
module.exports=function(test){
    test('guarded export preview is read-only; explicit approval writes exact paired files and receipt',()=>fixture(({files,out,originals,before})=>{
        const p=plan(files,out);assert.equal(p.status,'approval-required',JSON.stringify(p));assert.equal(fs.existsSync(out),false);
        assert.equal(p.approvalTemplate.approved,false);
        const r=plan(files,out,approve(p));assert.equal(r.status,'exported');
        assert.deepEqual(fs.readFileSync(path.join(out,'example.js')),Buffer.from(source));
        assert.equal(hash(fs.readFileSync(path.join(out,'example.js.html'))),p.approvalTemplate.companionSha256);
        const receipt=JSON.parse(fs.readFileSync(path.join(out,r.receiptName),'utf8'));
        assert.equal(receipt.status,'complete');assert.deepEqual(receipt.inputs,p.review.inputs);
        assert.equal(receipt.approval.sourceSha256,hash(source));
        assert.equal(receipt.annotationProvenanceSha256,p.review.outputAnnotationProvenance.evidenceSha256);
        assert.deepEqual(originals.map(x=>fs.readFileSync(x)),before);
        assert.throws(()=>plan(files,out,approve(p)),/already exists/);
    }));
    test('approval must match every hash, choice digest, name, directory and true boolean',()=>fixture(({files,out,dir})=>{
        const p=plan(files,out),a=approve(p);
        for(const bad of [{...a,approved:false},{...a,approved:'true'},{...a,reviewId:'wrong'},{...a,choicesSha256:'wrong'},
            {...a,sourceSha256:'wrong'},{...a,companionSha256:'wrong'},{...a,sourceName:'other.js'},
            {...a,directory:dir},{...a,extra:true}]){
            assert.throws(()=>plan(files,out,bad),/approval/);assert.equal(fs.existsSync(out),false);
        }
        assert.throws(()=>plan(files,path.join(dir,'other'),a),/approval/);
    }));
    test('stale or changed inputs cannot reuse export approval, even when final source text unchanged',()=>fixture(({files,out})=>{
        const p=plan(files,out);fs.writeFileSync(files.left.html,html.replace('<head>','<head> '));
        const r=plan(files,out,approve(p));assert.equal(r.status,'blocked');assert.equal(fs.existsSync(out),false);
    }));
    test('existing destinations, symlink, name traversal, reserved filenames and mismatched metadata refuse',()=>fixture(({files,out,dir})=>{
        fs.mkdirSync(out);fs.writeFileSync(path.join(out,'sentinel'),'keep');
        assert.throws(()=>plan(files,out),/already exists/);assert.equal(fs.readFileSync(path.join(out,'sentinel'),'utf8'),'keep');
        if(process.platform!=='win32'){
            const symlink=path.join(dir,'link');fs.symlinkSync(out,symlink);assert.throws(()=>plan(files,symlink),/already exists/);
            const dangling=path.join(dir,'dangling');fs.symlinkSync(path.join(dir,'missing'),dangling);assert.throws(()=>plan(files,dangling),/already exists/);
        }
        for(const bad of ['../example.js','a/b','CON.js','name.','name:ads','spectral-merge-receipt.json','other.js'])
            assert.throws(()=>previewExport(files,undefined,path.join(dir,'new'),bad));
    }));

    test('prepared merge destination cannot diverge from unchanged approval before new directory creation',()=>fixture(({files,out,dir})=>{
        const p=prepare(files,undefined,out,'example.js'),a=approve(p),other=path.join(dir,'unapproved');
        p.dst.directory=other;assert.throws(()=>writePair(p,a),/destination.*approval/);
        assert.equal(fs.existsSync(other),false);assert.equal(fs.existsSync(out),false);
    }));
    test('late input change between review and export refuses before output creation',()=>fixture(({files,out})=>{
        const p=prepare(files,undefined,out,'example.js');fs.writeFileSync(files.right.source,source+' ');
        assert.throws(()=>writePair(p,approve(p)),/original input changed/);assert.equal(fs.existsSync(out),false);
    }));
    test('injected partial write failure rolls back only newly created output; originals untouched',()=>fixture(({files,out,originals,before})=>{
        const p=prepare(files,undefined,out,'example.js');let writes=0;
        const io={...fs,writeFileSync(fd,bytes){if(++writes===2){fs.writeFileSync(fd,bytes.subarray(0,7));throw Error('injected disk fault');}return fs.writeFileSync(fd,bytes);}};
        assert.throws(()=>writePair(p,approve(p),io),/new output rolled back/);
        assert.equal(fs.existsSync(out),false);assert.deepEqual(originals.map(x=>fs.readFileSync(x)),before);
    }));
    test('an external edit during export is retained and new output rolled back',()=>fixture(({files,out})=>{
        const p=prepare(files,undefined,out,'example.js');let writes=0;
        const updated=source+'// outside edit';
        const io={...fs,writeFileSync(fd,bytes){fs.writeFileSync(fd,bytes);if(++writes===2)fs.writeFileSync(files.right.source,updated);}};
        assert.throws(()=>writePair(p,approve(p),io),/original input changed.*rolled back/);
        assert.equal(fs.existsSync(out),false);assert.equal(fs.readFileSync(files.right.source,'utf8'),updated);
    }));
    test('export rollback never deletes a replacement file from another process',()=>fixture(({files,out,dir,originals,before})=>{
        const p=prepare(files,undefined,out,'example.js');let writes=0;
        const sourcePath=path.join(out,'example.js'),moved=path.join(dir,'moved-original');
        const io={...fs,writeFileSync(fd,bytes){
            fs.writeFileSync(fd,bytes);
            if(++writes===2){fs.renameSync(sourcePath,moved);fs.writeFileSync(sourcePath,'foreign replacement');throw Error('injected replacement and fault');}
        }};
        assert.throws(()=>writePair(p,approve(p),io),/export failed/);
        assert.equal(fs.readFileSync(sourcePath,'utf8'),'foreign replacement');assert.equal(fs.readFileSync(moved,'utf8'),source);
        assert.equal(fs.existsSync(path.join(out,'spectral-merge-receipt.json')),false);assert.deepEqual(originals.map(x=>fs.readFileSync(x)),before);
    }));
    test('export detects a replaced output directory and leaves the foreign directory untouched',()=>fixture(({files,out,dir})=>{
        const p=prepare(files,undefined,out,'example.js');let writes=0;const moved=path.join(dir,'moved-output');
        const io={...fs,writeFileSync(fd,bytes){
            fs.writeFileSync(fd,bytes);
            if(++writes===1){fs.renameSync(out,moved);fs.mkdirSync(out);fs.writeFileSync(path.join(out,'example.js'),'foreign source');fs.writeFileSync(path.join(out,'sentinel'),'keep');}
        }};
        assert.throws(()=>writePair(p,approve(p),io),/export failed/);
        assert.equal(fs.readFileSync(path.join(out,'example.js'),'utf8'),'foreign source');assert.equal(fs.readFileSync(path.join(out,'sentinel'),'utf8'),'keep');
        assert.equal(fs.existsSync(path.join(moved,'spectral-merge-receipt.json')),false);
        assert.equal(fs.existsSync(path.join(out,'spectral-merge-receipt.json')),false);
    }));
    test('export rollback preserves a newly created output subsequently edited in-place by another process',()=>fixture(({files,out})=>{
        const p=prepare(files,undefined,out,'example.js');let writes=0;const target=path.join(out,'example.js');
        const io={...fs,writeFileSync(fd,bytes){fs.writeFileSync(fd,bytes);if(++writes===3)fs.writeFileSync(target,'external edit after verification');}};
        assert.throws(()=>writePair(p,approve(p),io),/export failed/);
        assert.equal(fs.readFileSync(target,'utf8'),'external edit after verification');
        assert.equal(fs.existsSync(path.join(out,'spectral-merge-receipt.json')),false);
    }));
    test('verification mismatch during write preserves uncertain output instead of deleting foreign bytes',()=>fixture(({files,out})=>{
        const p=prepare(files,undefined,out,'example.js');let writes=0;const target=path.join(out,'example.js');
        const io={...fs,writeFileSync(fd,bytes){fs.writeFileSync(fd,bytes);if(++writes===1)fs.writeFileSync(target,'foreign content during write');}};
        assert.throws(()=>writePair(p,approve(p),io),/export failed/);
        assert.equal(fs.readFileSync(target,'utf8'),'foreign content during write');assert.equal(fs.existsSync(path.join(out,'spectral-merge-receipt.json')),false);
    }));
    test('guarded export CLI requires explicit approval and refuses stale reuse',()=>fixture(({files,out,dir,originals,before})=>{
        const args=[path.resolve(__dirname,'../spectral-merge-export.cjs'),...['base','left','right'].map(s=>files[s].html),
            ...['base','left','right'].flatMap(s=>['--'+s+'-source',files[s].source]),'--output-dir',out,'--source-name','example.js','--json'];
        const go=more=>spawnSync(process.execPath,[...args,...more],{encoding:'utf8'});
        const p=go([]);assert.equal(p.status,1,p.stdout+p.stderr);assert.equal(fs.existsSync(out),false);
        const a=path.join(dir,'approve.json');fs.writeFileSync(a,JSON.stringify(approve(JSON.parse(p.stdout))));
        const q=go(['--approve',a]);assert.equal(q.status,0,q.stdout+q.stderr);
        assert.equal(JSON.parse(q.stdout).status,'exported');assert.deepEqual(originals.map(x=>fs.readFileSync(x)),before);
        assert.equal(go(['--approve',a]).status,2);
    }));
};
