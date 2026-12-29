'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{inspectEditorHtml}=require('../lib/semanticRichDiff'),{extractEditorInnerHtml}=require('../lib/spectralwebCore');
const hash=b=>createHash('sha256').update(b).digest('hex'),cli=path.join(__dirname,'../spectral-source-insertion-preview.cjs');
function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-source-preview-'));try{fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
const run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:12*1024*1024});
const request=(index,text,eol='verbatim')=>[{target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol}}];
const args=(s,h,r)=>['--source',s,'--companion',h,'--items',r];
const wrap=f=>'<html><body><div id="editor" data-source-file="preview">\n'+f+'\n</div></body></html>';
module.exports=test=>{
    test('read-only source preview CLI preserves exact UTF8 BOM CRLF file bytes and existing rich markup, default summary and explicit candidate',()=>fixture(dir=>{
        const s=path.join(dir,'my source.js'),h=path.join(dir,'my source.js.html'),r=path.join(dir,'items.json');
        const source='x🦉\r\nz',original=Buffer.from('\uFEFF'+source,'utf8'),note=nativeNoteMarkup('prior','existing note'),html=wrap('x🦉'+note+'<br>z'),items=JSON.stringify(request('1.end','\n&<>','document'));
        fs.writeFileSync(s,original);fs.writeFileSync(h,html);fs.writeFileSync(r,items);
        const a=args(s,h,r).concat('--document-eol','crlf'),sum=run(a);assert.equal(sum.status,0,sum.stderr);const p=JSON.parse(sum.stdout);
        assert.equal(p.status,'verified-preview');assert.equal(p.sourceEncoding,'utf8-bom');assert.equal(p.sourceBeforeFileSha256,hash(original));assert.ok(!p.candidate);
        assert.equal(p.insertions[0].sourceByteOffset,5);assert.equal(p.insertions[0].fileByteOffset,8);assert.equal(p.sourceBytesAdded,5);
        const full=run([...a,'--candidate']);assert.equal(full.status,0,full.stderr);const q=JSON.parse(full.stdout),expected=Buffer.from('\uFEFFx🦉\r\n&<>\r\nz','utf8');
        assert.deepEqual(Buffer.from(q.candidate.sourceFileBase64,'base64'),expected);assert.equal(q.sourceCandidateFileSha256,hash(expected));assert.ok(q.candidate.editorFragment.includes(note));
        assert.equal(q.candidate.editorFragment,'x🦉'+note+'\n&amp;&lt;&gt;<br>z');assert.deepEqual(fs.readFileSync(s),original);assert.equal(fs.readFileSync(h,'utf8'),html);assert.equal(fs.readFileSync(r,'utf8'),items);
    }));
    test('read-only source preview CLI verifies exact actual legacy kdtree candidate while original files remain unchanged',()=>fixture(dir=>{
        const root=path.resolve(__dirname,'../../../'),s=path.join(root,'kdtree.js'),h=s+'.html',r=path.join(dir,'items.json');
        const rawSource=fs.readFileSync(s),rawHtml=fs.readFileSync(h),source=rawSource.toString('utf8'),full=rawHtml.toString('utf8');fs.writeFileSync(r,JSON.stringify(request('4.3','/* preview */ ')));
        const refused=run(args(s,h,r));assert.equal(refused.status,1,refused.stderr);assert.equal(refused.stdout,'');
        const ok=run([...args(s,h,r),'--legacy','--candidate']);assert.equal(ok.status,0,ok.stderr);const p=JSON.parse(ok.stdout);
        assert.equal(p.mappingMode,'unique-normalized-origin');assert.equal(p.rawProjectionExact,false);assert.equal(p.normalizedProjectionVerified,true);
        const candidate=Buffer.from(p.candidate.sourceFileBase64,'base64').toString('utf8');assert.equal(candidate,source.slice(0,67)+'/* preview */ '+source.slice(67));
        const before=inspectEditorHtml(full,{sourceText:source,sourceByteHash:hash(rawSource)}),after=inspectEditorHtml(wrap(p.candidate.editorFragment),{sourceText:candidate,sourceByteHash:hash(candidate)});
        const atom=o=>o.inventory.filter(a=>a.rawHashScope==='subtree').map(a=>[a.kind,a.id,a.rawHash]);
        assert.deepEqual(atom(after),atom(before));assert.equal(after.inventory.filter(a=>a.kind==='note').length,24);assert.equal(after.inventory.filter(a=>a.kind==='svg').length,21);
        assert.deepEqual(fs.readFileSync(s),rawSource);assert.deepEqual(fs.readFileSync(h),rawHtml);
        fs.writeFileSync(r,JSON.stringify(request('end','x')));const hidden=run([...args(s,h,r),'--legacy']);assert.equal(hidden.status,1);assert.equal(hidden.stdout,'');
    }));
    test('source preview CLI refuses malformed JSON, duplicate keys, bad targets, same file, symlink/UNC, invalid encoding and extra options without output',()=>fixture(dir=>{
        const s=path.join(dir,'s.js'),h=path.join(dir,'s.js.html'),r=path.join(dir,'items.json');fs.writeFileSync(s,'abc');fs.writeFileSync(h,wrap('abc'));fs.writeFileSync(r,JSON.stringify(request('1.1','x')));
        const badArgs=[[],[...args(s,h,r),'--other'],args(s,s,r),args(s,h,s),args('\\\\server\\s.js',h,r),args(s,h,path.join(dir,'missing'))];
        if(process.platform!=='win32'){const link=path.join(dir,'link.js');fs.symlinkSync(s,link);badArgs.push(args(link,h,r));}
        for(const a of badArgs){const out=run(a);assert.notEqual(out.status,0);assert.equal(out.stdout,'');assert.ok(!out.stderr.includes(dir));}
        for(const content of ['[{"target":{"kind":"index","kind":"source","index":"1.1"},"payload":{"kind":"source","text":"x","eol":"verbatim"}}]',JSON.stringify(request('1.99','x')),JSON.stringify([{target:{kind:'editor-edge',at:'end'},payload:{kind:'source',text:'x',eol:'verbatim'}}]),'not JSON']){
            fs.writeFileSync(r,content);const out=run(args(s,h,r));assert.notEqual(out.status,0);assert.equal(out.stdout,'');assert.ok(!out.stderr.includes(dir));
        }
        fs.writeFileSync(r,JSON.stringify(request('1.1','x')));fs.writeFileSync(s,Buffer.from([0xc0,0xaf]));const bad=run(args(s,h,r));assert.notEqual(bad.status,0);assert.equal(bad.stdout,'');assert.ok(!bad.stderr.includes(dir));
    }));
    test('static source proposal page shows complete escaped literal, physical byte evidence and clipped original context, with no active controls',()=>fixture(dir=>{
        const s=path.join(dir,'src.js'),h=s+'.html',r=path.join(dir,'items.json');
        const source='a'.repeat(170)+'🦉'+'b'.repeat(170),note=nativeNoteMarkup('private-note','private rich note must not be displayed');
        const before=Buffer.from('\uFEFF'+source,'utf8'),html=wrap(source+note);
        const literal='\t<scr'+'ipt>alert(1)</script>\r\n<img src=x onerror=evil>&\u202e';
        fs.writeFileSync(s,before);fs.writeFileSync(h,html);fs.writeFileSync(r,JSON.stringify(request('1.171',literal)));
        const a=args(s,h,r),summary=run(a);assert.equal(summary.status,0,summary.stderr);const proof=JSON.parse(summary.stdout);
        const page=run([...a,'--page']);assert.equal(page.status,0,page.stderr);
        assert.match(page.stdout,/<!doctype html>/);assert.match(page.stdout,/Read-only · not applied · no Save/);
        assert.match(page.stdout,/Content-Security-Policy/);assert.ok(page.stdout.includes(proof.sourceCandidateFileSha256));
        assert.ok(page.stdout.includes(hash(fs.readFileSync(r))));assert.ok(page.stdout.includes('clipped at left')&&page.stdout.includes('clipped at right'));
        assert.ok(page.stdout.includes('&lt;script&gt;alert(1)&lt;/script&gt;')&&page.stdout.includes('&lt;img src=x onerror=evil&gt;'));
        assert.ok(page.stdout.includes('\\u202e')&&page.stdout.includes('\\t')&&page.stdout.includes('\\r\\n'));
        assert.ok(!page.stdout.includes('\u202e')&&!page.stdout.includes('<script>')&&!page.stdout.includes('<img ')&&!page.stdout.includes('<button')&&!page.stdout.includes('<form'));
        assert.ok(!page.stdout.includes('private rich note')&&!page.stdout.includes(dir)&&!page.stdout.includes('sourceFileBase64'));
        assert.deepEqual(fs.readFileSync(s),before);assert.equal(fs.readFileSync(h,'utf8'),html);
        assert.equal(run([...a,'--page','--candidate']).status,2);
        fs.writeFileSync(r,JSON.stringify(request('1.9999','bad')));
        const refused=run([...a,'--page']);assert.equal(refused.status,1);assert.equal(refused.stdout,'');
    }));
    test('actual kdtree static source proposal distinguishes verified normalized origins from exact raw authority',()=>fixture(dir=>{
        const root=path.resolve(__dirname,'../../../'),s=path.join(root,'kdtree.js'),h=s+'.html',r=path.join(dir,'items.json');
        const original=fs.readFileSync(s),companion=fs.readFileSync(h),items=JSON.stringify(request('4.3','/* proposed explanation */ '));fs.writeFileSync(r,items);
        const a=args(s,h,r),page=run([...a,'--legacy','--page']);assert.equal(page.status,0,page.stderr);
        assert.match(page.stdout,/Legacy normalized projection; uniquely verified insertion origins, not exact raw authority/);
        assert.ok(page.stdout.includes('/* proposed explanation */ ')&&page.stdout.includes(hash(original))&&page.stdout.includes(hash(companion)));
        assert.ok(!page.stdout.includes('data:image/')&&!page.stdout.includes('data:audio/')&&!page.stdout.includes('<svg'));
        const exact=run([...a,'--page']);assert.equal(exact.status,1);assert.equal(exact.stdout,'');
        assert.deepEqual(fs.readFileSync(s),original);assert.deepEqual(fs.readFileSync(h),companion);assert.equal(fs.readFileSync(r,'utf8'),items);
    }));

};
