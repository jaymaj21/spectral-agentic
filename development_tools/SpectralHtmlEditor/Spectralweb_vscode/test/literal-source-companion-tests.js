'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {assembleLiteralSourceCompanion}=require('../lib/literalSourceCompanionCandidate'),{previewLiteralSourceBatch,literalMarkup}=require('../lib/sipLiteralSourcePreview');
const {splitEnvelope}=require('../lib/semanticCompanionEnvelope'),{inspectEditorHtml}=require('../lib/semanticRichDiff'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
const sha=b=>createHash('sha256').update(b).digest('hex'),cli=path.resolve(__dirname,'../spectral-source-insertion-preview.cjs');
const serialize=s=>JSON.stringify(s).replace(/[<>&]/g,x=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[x]));
const item=(index,text,eol='verbatim')=>({target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol}});
const stamp='2026-12-26T12:00:00.000Z',outer='<script>globalThis.FIXTURE_NOT_EXECUTED = 1;</script>';
function html(source,fragment,{metadata=source,name='fixture.js'}={}){
    return '<!doctype html>\r\n<html><body><div id="editor" data-source-file="'+name+'">\r\n'+fragment+'\r\n</div>\r\n'+
        '<script id="spectralweb-metadata" type="application/json">{\r\n  "format" : "spectralweb-vscode-html", "version":1, "plainText" : '+serialize(metadata)+',\r\n  "savedAt" : "'+stamp+'", "sourceFileName" : "'+name+'", "privateFlag" : true\r\n}</script>\r\n'+outer+'\r\n</body></html>';
}
function fixture(fn){const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-complete-literal-'));try{fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
function files(dir,source,companion,items){
    const S=path.join(dir,'fixture.js'),H=S+'.html',R=path.join(dir,'items.json');fs.writeFileSync(S,source);fs.writeFileSync(H,companion);fs.writeFileSync(R,JSON.stringify(items));
    return {S,H,R,args:['--source',S,'--companion',H,'--items',R],unchanged(){assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),companion);assert.equal(fs.readFileSync(R,'utf8'),JSON.stringify(items));}};
}
const run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:24*1024*1024});
function inventory(h,s){const i=inspectEditorHtml(h,{sourceText:s,sourceByteHash:sha(s)});assert.equal(i.metadataMatchesFile,true);assert.equal(i.projectionVerified,true);
    return i.inventory.map(x=>[x.ordinal,x.kind,x.category,x.id,x.rawHashScope,x.rawHash,x.semanticHash,x.rawHashScope==='subtree'?x.subtreeHash:null]);}
module.exports=test=>{
    test('complete source candidate preserves exact original shell and full rich inventory through two-span inverse, BOM/EOL/Unicode and literal script-looking text',()=>fixture(dir=>{
        for(const eol of ['\n','\r\n','\r'])for(const bom of ['', '\uFEFF']){
            const source='α🦉'+eol+'tail',original=bom+source,note=nativeNoteMarkup('prior','preserved explanation'),svg='<svg id="diagram"><text>diagram</text></svg>';
            const fragment='α🦉'+note+'<br>tail'+svg,companion=html(original,fragment),addition=' /* </script> <tag>& */'+eol;
            const items=[item('1.end',addition)],p=previewLiteralSourceBatch(source,fragment,items),full=assembleLiteralSourceCompanion(original,companion,p);
            const expected=bom+'α🦉'+addition+eol+'tail';
            assert.equal(full.sourceCandidate,expected);assert.equal(full.sourceSha256,sha(expected));assert.equal(full.companionSha256,sha(full.companionHtml));
            assert.equal(full.status,'verified-complete-candidate');assert.equal(full.proof.notSaved,true);assert.equal(full.proof.savedAtInherited,stamp);
            assert.ok(full.proof.fullCompanionInverseVerified&&full.proof.literalInverseVerified&&full.proof.richInventoryPreserved);
            const prior=splitEnvelope(companion,original),next=splitEnvelope(full.companionHtml,expected);
            assert.equal(prior.shellHash,next.shellHash);assert.equal(next.fragment,p.editorHtml);assert.equal(next.metadata.privateFlag,true);
            // Independent exact outer segment check including original savedAt raw token.
            assert.equal(companion.slice(0,prior.editor.start),full.companionHtml.slice(0,next.editor.start));
            assert.equal(companion.slice(prior.editor.end,prior.plain.start),full.companionHtml.slice(next.editor.end,next.plain.start));
            assert.equal(companion.slice(prior.plain.end),full.companionHtml.slice(next.plain.end));
            assert.ok(next.fragment.includes(note)&&next.fragment.includes(svg)&&!next.fragment.includes('</script>'));
            assert.ok(full.companionHtml.includes('\\u003c/script\\u003e')&&full.companionHtml.includes(outer));
            assert.deepEqual(inventory(companion,original),inventory(full.companionHtml,expected));
            const f=files(dir,original,companion,items),cliResult=run([...f.args,'--complete-candidate']);assert.equal(cliResult.status,0,cliResult.stderr);
            const c=JSON.parse(cliResult.stdout).completeCandidate;assert.equal(Buffer.from(c.sourceFileBase64,'base64').toString(),expected);assert.equal(Buffer.from(c.companionFileBase64,'base64').toString(),full.companionHtml);f.unchanged();
        }
    }));
    test('complete candidate refuses stale/missing/malformed metadata, duplicate IDs and unverifiable envelope; old fragment preview remains separate',()=>fixture(dir=>{
        const source='abc',items=[item('1.end','x')],valid=html(source,source),cases=[
            html(source,source,{metadata:'stale'}),
            valid.replace(/<script id="spectralweb-metadata"[^]*?<\/script>/,''),
            valid.replace('"privateFlag" : true','"privateFlag" : {"nested":true}'),
            valid.replace('"privateFlag" : true','"plainText":"abc"'),
            valid.replace('</body>','<div id="editor">other</div></body>'),
            html(source,'abc'+nativeNoteMarkup('dup','one')+nativeNoteMarkup('dup','two')),
            valid.replace(outer,'<p>unexpected companion trailer</p>'),
        ];
        for(const h of cases){const f=files(dir,source,h,items),out=run([...f.args,'--complete-candidate']);assert.notEqual(out.status,0);assert.equal(out.stdout,'');assert.ok(!out.stderr.includes(dir));f.unchanged();}
        const stale=files(dir,source,cases[0],items),fragment=run([...stale.args,'--candidate']);assert.equal(fragment.status,0,fragment.stderr);assert.equal(JSON.parse(fragment.stdout).completeCandidate,undefined);
        const bom=files(dir,'\uFEFFabc',html('abc','abc'),items),rejected=run([...bom.args,'--complete-candidate']);assert.equal(rejected.status,1);assert.match(rejected.stderr,/UNVERIFIED_COMPANION_ENVELOPE/);
        const validFiles=files(dir,source,valid,items);
        for(const other of ['--page','--candidate']){const out=run([...validFiles.args,'--complete-candidate',other]);assert.equal(out.status,2);assert.equal(out.stdout,'');}
        const normal=run(validFiles.args);assert.equal(normal.status,0);assert.equal(JSON.parse(normal.stdout).completeCandidate,undefined);validFiles.unchanged();
    }));
    test('actual kdtree legacy complete companion candidate preserves exact shell, all rich payloads and explicit annotation context diagnostics',()=>fixture(dir=>{
        const root=path.resolve(__dirname,'../../../'),S=path.join(root,'kdtree.js'),H=S+'.html',R=path.join(dir,'items.json');
        const original=fs.readFileSync(S),companion=fs.readFileSync(H),items=JSON.stringify([item('4.3','/* left */ '),item('5.3','/* right */ ')]);fs.writeFileSync(R,items);
        const a=['--source',S,'--companion',H,'--items',R],refused=run([...a,'--complete-candidate']);assert.equal(refused.status,1);assert.equal(refused.stdout,'');
        const out=run([...a,'--legacy','--complete-candidate']);assert.equal(out.status,0,out.stderr);const p=JSON.parse(out.stdout),c=p.completeCandidate;
        const source=Buffer.from(c.sourceFileBase64,'base64'),h=Buffer.from(c.companionFileBase64,'base64');
        let expected=original;for(const e of p.insertions.slice().reverse())expected=Buffer.concat([expected.subarray(0,e.fileByteOffset),Buffer.from(e.insertedText),expected.subarray(e.fileByteOffset)]);
        assert.deepEqual(source,expected);assert.equal(sha(h),c.companionFileSha256);assert.equal(c.itemsFileSha256,sha(items));assert.equal(sha(source),p.sourceCandidateFileSha256);
        const before=splitEnvelope(companion.toString(),original.toString()),after=splitEnvelope(h.toString(),source.toString());
        assert.equal(before.shellHash,after.shellHash);assert.deepEqual(inventory(companion.toString(),original.toString()),inventory(h.toString(),source.toString()));
        assert.equal(c.annotationContext.byKind.note,24);assert.equal(c.annotationContext.byKind.svg,21);assert.equal(c.annotationContext.byKind.audio,1);assert.equal(c.annotationContext.byKind.img,1);
        assert.ok(c.annotationContext.summary.contextChanged>0);assert.equal(c.proof.rawProjectionExact,false);assert.ok(c.proof.notSaved);
        assert.deepEqual(fs.readFileSync(S),original);assert.deepEqual(fs.readFileSync(H),companion);assert.equal(fs.readFileSync(R,'utf8'),items);
    }));
};
