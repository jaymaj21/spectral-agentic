'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const index=(index,affinity='after-rich')=>({kind:'index',space:'source',index,affinity});
const item=(target,text,eol='verbatim')=>({target,payload:{kind:'source',text,eol}});
const raw=s=>s.replace(/\r\n?/g,'\n');
const code=c=>e=>e.code===c;
module.exports=test=>{
    test('pure literal source preview preserves exact bytes, markup-looking text, Unicode, CRLF and rich atomic records with an exact inverse',()=>{
        const {previewLiteralSourceBatch,undoLiteralSourcePreview}=require('../lib/sipLiteralSourcePreview');
        const note=nativeNoteMarkup('prior','human note'),svg='<svg id="chart"><text>not source</text></svg>';
        const source='\tconst owl = "🦉";  \r\n\r\nlast',html='<span class="syntax">\tconst owl = "🦉";  </span>'+note+'<br><br>last'+svg;
        assert.equal(createEditorBoundaryIndex(html).raw,raw(source));
        const text=' /* <script>not executed</script> & "🐈"\u00a0 */\r\n\t';
        const r=previewLiteralSourceBatch(source,html,[item(index('1.end','before-rich'),text),item(index('end'),'\nnext')]);
        const expected=source.slice(0,source.indexOf('\r'))+text+source.slice(source.indexOf('\r'))+'\nnext';
        assert.equal(r.sourceText,expected);assert.equal(r.sourceBytesAdded,Buffer.byteLength(text+'\nnext','utf8'));
        assert.equal(r.sourceBeforeSha256,hash(source));assert.equal(r.sourceAfterSha256,hash(expected));
        assert.equal(createEditorBoundaryIndex(r.editorHtml).raw,raw(expected));
        assert.ok(r.editorHtml.includes('&lt;script&gt;not executed&lt;/script&gt; &amp; "🐈"&nbsp;'));
        assert.ok(!r.editorHtml.includes('<script>'));assert.ok(r.editorHtml.includes(note)&&r.editorHtml.includes(svg));
        assert.equal(r.editorBeforeSha256,hash(html));assert.equal(r.editorAfterSha256,hash(r.editorHtml));
        assert.equal(r.richInventoryPreserved,true);assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:html});
        assert.throws(()=>undoLiteralSourcePreview(r.sourceText+' ',r.editorHtml,r),code('SOURCE_CONFLICT'));
        assert.throws(()=>undoLiteralSourcePreview(r.sourceText,r.editorHtml.replace('not source','changed'),r),code('SOURCE_CONFLICT'));
    });
    test('source proposal orders shared coordinate by explicit rich affinity then request ordinal; document EOL normalizes only new text',()=>{
        const {previewLiteralSourceBatch,undoLiteralSourcePreview}=require('../lib/sipLiteralSourcePreview'),old='<span>ab</span>',note=nativeNoteMarkup('prior','note'),html=old+note+'cd<br>tail',source='abcd\r\ntail';
        const r=previewLiteralSourceBatch(source,html,[item(index('1.2'),'A\n','document'),item(index('1.2','before-rich'),'B'),item(index('1.2','before-rich'),'C'),item(index('1.2'),'D')],{documentEol:'\r\n'});
        assert.equal(r.sourceText,'abBCA\r\nDcd\r\ntail');assert.equal(r.editorHtml,old+'BC'+note+'A\nDcd<br>tail');
        assert.deepEqual(r.plans.map(x=>x.ordinal),[1,2,0,3]);assert.equal(r.sourceBytesAdded,6);
        assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:html});
    });
    test('literal proposal accepts exact byte targets and hidden but actually represented margins without normalization',()=>{
        const {previewLiteralSourceBatch,undoLiteralSourcePreview}=require('../lib/sipLiteralSourcePreview'),source='\t🦉x  \r\n\r\n\r\n\u200Btail  ',html=raw(source);
        const r=previewLiteralSourceBatch(source,html,[item({kind:'source-byte',offset:5,affinity:'after-rich'},'\tZ'),item(index('1.4'),'Q'),item(index('end'),'\r\n')]);
        assert.equal(r.sourceText,'\t🦉\tZx Q \r\n\r\n\r\n\u200Btail  \r\n');assert.equal(createEditorBoundaryIndex(r.editorHtml).raw,raw(r.sourceText));
        assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:html});
        const empty=previewLiteralSourceBatch('','',[item(index('end'),'x')]);assert.equal(empty.sourceText,'x');assert.equal(empty.editorHtml,'x');
    });
    test('literal proposal fails closed on normalized-only authority, split scalar/CRLF, opaque/blocked anchors and unsupported mutation',()=>{
        const {previewLiteralSourceBatch}=require('../lib/sipLiteralSourcePreview');
        const valid='x🦉\r\ny',html='x🦉<br>y';
        for(const target of [{kind:'source-byte',offset:2,affinity:'after-rich'},{kind:'source-byte',offset:6,affinity:'after-rich'},index('1.9'),{kind:'editor-edge',at:'end'},{kind:'index',space:'editor',index:'end',affinity:'after-rich'}])
            assert.throws(()=>previewLiteralSourceBatch(valid,html,[item(target,'a')]));
        assert.throws(()=>previewLiteralSourceBatch(' x ','x',[item(index('1.1'),'a')]),code('UNMAPPABLE_TARGET'));
        assert.throws(()=>previewLiteralSourceBatch('x','x<svg id="a"><text>\uD800</text></svg>',[item(index('end'),'a')]),code('UNMAPPABLE_TARGET'));
        assert.throws(()=>previewLiteralSourceBatch('xy','x<!--opaque-->y',[item(index('1.1'),'a')]),code('UNMAPPABLE_TARGET'));
        assert.throws(()=>previewLiteralSourceBatch('xy','<span contenteditable="false">xy</span>',[item(index('1.1'),'a')]),code('UNMAPPABLE_TARGET'));
        for(const p of [{kind:'source',text:'a',eol:'document'},{kind:'source',text:'a',eol:'verbatim',decorations:[]},{kind:'source',text:'a',eol:'verbatim',enrichments:[]},{kind:'source',text:'\0',eol:'verbatim'},{kind:'source',text:'\uD800',eol:'verbatim'},{kind:'source',text:'\f',eol:'verbatim'},{kind:'note',text:'a'}])
            assert.throws(()=>previewLiteralSourceBatch(valid,html,[{target:index('1.1'),payload:p}]));
        assert.throws(()=>previewLiteralSourceBatch('x\ry','x<br>y',[item(index('2.0'),'\n')]),code('SOURCE_CONFLICT'),'CR and inserted LF fuse across old boundary');
        assert.throws(()=>previewLiteralSourceBatch('x','x',[item(index('end'),'x'.repeat(262145))]),code('LIMIT'));
    });
    test('real kdtree legacy layout refuses source mutation; exact raw disposable representation retains rich bytes and compiler source',()=>{
        const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
        const {previewLiteralSourceBatch,undoLiteralSourcePreview,literalMarkup}=require('../lib/sipLiteralSourcePreview'),{extractEditorInnerHtml}=require('../lib/spectralwebCore');
        const dir=path.resolve(__dirname,'../../../'),source=fs.readFileSync(path.join(dir,'kdtree.js'),'utf8'),original=extractEditorInnerHtml(fs.readFileSync(path.join(dir,'kdtree.js.html'),'utf8'));
        assert.throws(()=>previewLiteralSourceBatch(source,original,[item(index('4.5'),' /* preview */ ')]),code('UNMAPPABLE_TARGET'));
        const note=nativeNoteMarkup('kd-note-preview','disposable prior explanation'),svg='<svg id="kd-diagram-preview"><text>prior diagram</text></svg>';
        const exact=literalMarkup(source)+note+svg;
        const r=previewLiteralSourceBatch(source,exact,[item(index('1.0'),'// disposable checked literal insertion\r\n')]);
        assert.equal(r.sourceText,'// disposable checked literal insertion\r\n'+source);
        assert.ok(r.editorHtml.endsWith(note+svg));assert.equal(createEditorBoundaryIndex(r.editorHtml).raw,raw(r.sourceText));
        new vm.Script(r.sourceText); // parse only; do not execute source
        assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:exact});
    });
    test('seeded exact literal source insertions retain original authority and independent inverse over Unicode and multiline',()=>{
        const {previewLiteralSourceBatch,undoLiteralSourcePreview}=require('../lib/sipLiteralSourcePreview');
        const source='alpha 🦉 beta\r\nsecond\nthird',html='alpha 🦉 beta<br>second<br>third';
        const offsets=[0,1,6,8,10,13,15,19,21,22,source.length];
        // Choose only valid Unicode/CRLF boundaries using independent character slicing.
        const safe=offsets.filter(i=>i<=source.length&&!(source.charCodeAt(i-1)>=0xd800&&source.charCodeAt(i-1)<=0xdbff)&&!(source[i-1]==='\r'&&source[i]==='\n'));
        const additions=['x','<tag>&','\t','🦉','\r\n','\u00a0','a\n\n','"q"'];
        for(let i=0;i<64;i++){
            const at=safe[(i*7)%safe.length],text=additions[i%additions.length],target={kind:'source-byte',offset:Buffer.byteLength(source.slice(0,at),'utf8'),affinity:'after-rich'};
            const expected=source.slice(0,at)+text+source.slice(at);
            const r=previewLiteralSourceBatch(source,html,[item(target,text)]);assert.equal(r.sourceText,expected);assert.equal(r.sourceAfterSha256,hash(expected));
            assert.equal(createEditorBoundaryIndex(r.editorHtml).raw,raw(expected));assert.deepEqual(undoLiteralSourcePreview(r.sourceText,r.editorHtml,r),{sourceText:source,editorHtml:html});
        }
    });
};
