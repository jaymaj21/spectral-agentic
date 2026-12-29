'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createHash}=require('node:crypto');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{createEditorBoundaryIndex,inspectEditorHtml}=require('../lib/semanticRichDiff'),{extractEditorInnerHtml}=require('../lib/spectralwebCore'),{projectSource}=require('../lib/sourceProjection');
const {previewLiteralSourceBatch,undoLiteralSourcePreview}=require('../lib/sipLiteralSourcePreview');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const idx=(index,affinity='after-rich')=>({kind:'index',space:'source',index,affinity});
const item=(target,text,eol='verbatim')=>({target,payload:{kind:'source',text,eol}});
const code=c=>e=>e.code===c;
module.exports=test=>{
    test('legacy source proposal proves exact authority, raw editor and HTML insert streams while preserving hidden margins',()=>{
        const {previewLegacyLiteralSourceBatch}=require('../lib/sipLiteralSourcePreview'),note=nativeNoteMarkup('note','human'),source='  ab  \r\ncd \r\n',html='a'+note+'b<br>cd';
        const items=[item(idx('1.3'),'A'),item(idx('1.3','before-rich'),'B'),item(idx('1.3','before-rich'),'C'),item(idx('1.3'),'D')];
        assert.throws(()=>previewLiteralSourceBatch(source,html,items),code('UNMAPPABLE_TARGET'));
        const r=previewLegacyLiteralSourceBatch(source,html,items);
        assert.equal(r.mappingMode,'unique-normalized-origin');assert.equal(r.rawProjectionExact,false);assert.equal(r.rawEditorSpliceExact,true);assert.equal(r.normalizedProjectionVerified,true);
        assert.equal(r.sourceText,'  aBCADb  \r\ncd \r\n');assert.equal(r.editorHtml,'aBC'+note+'ADb<br>cd');
        assert.equal(r.editorRawAfter,'aBCADb\ncd');assert.equal(r.editorRawBeforeSha256,hash('ab\ncd'));
        assert.equal(r.editorRawAfterSha256,hash(r.editorRawAfter));assert.equal(projectSource(r.editorRawAfter),projectSource(r.sourceText));
        assert.deepEqual(r.plans.map(x=>x.ordinal),[1,2,0,3]);assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:html});
    });
    test('legacy source proposal catches hidden gap, unknown structure and CRLF exposure mismatch without normalizing unrelated source',()=>{
        const {previewLegacyLiteralSourceBatch}=require('../lib/sipLiteralSourcePreview'),source='  ab  \r\ncd \r\n',html='ab<br>cd';
        for(const target of [idx('1.0'),idx('1.2'),idx('1.end'),idx('end')])assert.throws(()=>previewLegacyLiteralSourceBatch(source,html,[item(target,'x')]),code('UNMAPPABLE_TARGET'));
        assert.throws(()=>previewLegacyLiteralSourceBatch('x\ry','x<br>y\n',[item(idx('2.0'),'\n')]),code('SOURCE_CONFLICT'));
        assert.throws(()=>previewLegacyLiteralSourceBatch(' x y','x<!-- opaque --> y',[item(idx('1.2'),'x')]),code('UNMAPPABLE_TARGET'));
        assert.throws(()=>previewLegacyLiteralSourceBatch('ab','xy',[item(idx('1.1'),'x')]),code('UNMAPPABLE_TARGET'));
        const same=previewLegacyLiteralSourceBatch('ab','ab',[item(idx('1.1'),'x')]);assert.equal(same.mappingMode,'exact-raw-eol');assert.equal(same.rawProjectionExact,true);
    });
    test('original shipped kdtree legacy preview safely inserts literal comment with all 24 original notes and 21 SVGs unchanged',()=>{
        const {previewLegacyLiteralSourceBatch}=require('../lib/sipLiteralSourcePreview'),root=path.resolve(__dirname,'../../../'),sourcePath=path.join(root,'kdtree.js'),htmlPath=sourcePath+'.html';
        const originalSource=fs.readFileSync(sourcePath),originalHtml=fs.readFileSync(htmlPath),source=originalSource.toString('utf8'),full=originalHtml.toString('utf8'),fragment=extractEditorInnerHtml(full);
        const literal='/* disposable preview */ ',r=previewLegacyLiteralSourceBatch(source,fragment,[item(idx('4.3'),literal)]);
        assert.equal(r.sourceText,source.slice(0,67)+literal+source.slice(67));assert.equal(r.sourceBytesAdded,Buffer.byteLength(literal));assert.equal(r.mappingMode,'unique-normalized-origin');
        assert.equal(r.editorRawAfter,createEditorBoundaryIndex(fragment).raw.slice(0,65)+literal+createEditorBoundaryIndex(fragment).raw.slice(65));
        new vm.Script(r.sourceText); // parse, not execute
        const before=inspectEditorHtml(full,{sourceText:source,sourceByteHash:hash(source)}),after=inspectEditorHtml(full.replace(fragment,()=>r.editorHtml),{sourceText:r.sourceText,sourceByteHash:hash(r.sourceText)});
        const atoms=x=>x.inventory.filter(a=>a.rawHashScope==='subtree').map(a=>[a.kind,a.id,a.rawHash]);
        assert.ok(after.projectionVerified&&after.sourceBytesVerified);assert.deepEqual(atoms(before),atoms(after));
        assert.equal(before.inventory.filter(a=>a.kind==='note').length,24);assert.equal(after.inventory.filter(a=>a.kind==='svg').length,21);
        assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:fragment});
        assert.deepEqual(fs.readFileSync(sourcePath),originalSource);assert.deepEqual(fs.readFileSync(htmlPath),originalHtml);
        for(const target of [idx('1.0'),idx('end')])assert.throws(()=>previewLegacyLiteralSourceBatch(source,fragment,[item(target,'x')]),code('UNMAPPABLE_TARGET'));
    });
};
