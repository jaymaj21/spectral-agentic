'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const {projectSource}=require('../lib/sourceProjection');
const {createLiveMergePlan,resolveLiveMerge,sourceReview,checkedHunks,nativeEolCompatible,verifyLiveCandidateMarkup}=require('../lib/liveRichThreeWay');
const note='<button class="note-button" data-message="bmV3">N</button>';
const svg='<svg id="diagram"><text x="2" y="3">Illustration</text></svg>';
const base='first();\nlet n = 1;\nlast();',plain=base.replace('1','2'),rich=base.replace('last','done'),markup='first();'+note+svg+'<br/>let n = 1;<br/>done();';
const plan=(overrides={})=>createLiveMergePlan({base,plain,richProjection:rich,richHtml:markup,eol:'\n',...overrides});
const choose=(p,choice)=>({format:'spectral-source-choices-v1',reviewId:p.reviewId,choices:p.groups.map(g=>({id:g.id,choose:choice}))});
module.exports=test=>{
    test('prepared candidate rich atom inventory and native EOL are independently checked before adoption',()=>{
        const p=plan(),r=resolveLiveMerge(p);assert.equal(r.status,'verified-preview');
        assert.equal(verifyLiveCandidateMarkup(r.source,r.editorHtml,r.editorHtml.replaceAll('<br/>','<br>')),2);
        assert.throws(()=>verifyLiveCandidateMarkup(r.source,r.editorHtml,r.editorHtml.replace('bmV3','bm90ZQ==')),/inventory/);
        const atom='<button class="note-button" data-message="bm90ZQ==">N</button>';
        // Both paths project the same exact source and contain the same
        // raw note bytes; the second moved it to a different code line.
        assert.throws(()=>verifyLiveCandidateMarkup('one;\ntwo;','one;'+atom+'<br/>two;','one;<br/>two;'+atom),/moved.*anchor/);
        assert.throws(()=>verifyLiveCandidateMarkup('one;\ntwo;','one;'+atom+'<br/>two;','on'+atom+'e;<br/>two;'),/moved.*anchor/);
        assert.equal(nativeEolCompatible('a\r\nb','\r\n'),true);assert.equal(nativeEolCompatible('a\nb','\n'),true);
        assert.equal(nativeEolCompatible('a\r\nb\nc','\r\n'),false);
        assert.equal(nativeEolCompatible('a\rb','\r\n'),false);assert.equal(nativeEolCompatible('a\r\nb','\n'),false);
        assert.equal(nativeEolCompatible('a','\r\n'),true);
    });
    test('live three-way disjoint raw source and independent note/SVG edits compose into verified isolated candidate',()=>{
        const p=plan(),r=resolveLiveMerge(p);
        assert.equal(p.status,'source-candidate');assert.equal(r.status,'verified-preview');assert.equal(r.source,plain.replace('last','done'));
        assert.equal(r.annotationAndOpaqueCount,2);assert.ok(r.editorHtml.includes(note)&&r.editorHtml.includes(svg));
        assert.equal(p.rich,rich);assert.equal(p.richHtml,markup);
    });
    test('live three-way identical source changes deduplicate and disjoint same-line changes combine',()=>{
        let p=plan({plain:rich}),r=resolveLiveMerge(p);
        assert.equal(p.independent.length,1);assert.equal(r.source,rich);assert.equal(r.editorHtml,markup);
        p=plan({base:'alpha=1; beta=2;',plain:'alpha=3; beta=2;',richProjection:'alpha=1; beta=4;',richHtml:'alpha=1; beta=4;'});
        r=resolveLiveMerge(p);assert.equal(r.status,'verified-preview');assert.equal(r.source,'alpha=3; beta=4;');
    });
    test('live three-way source conflict requires bound explicit ancestor/plain/rich choices',()=>{
        const own=base.replace('1','9'),p=plan({richProjection:own,richHtml:'first();'+note+'<br/>let n = 9;<br/>last();'});
        assert.equal(p.status,'source-conflicts');assert.equal(resolveLiveMerge(p).status,'source-conflicts');
        const report=sourceReview(p);assert.deepEqual(report.conflicts[0].alternatives,{base:'1',left:'2',right:'9'});
        for(const [choice,expected] of [['base',base],['left',plain],['right',own]])assert.equal(resolveLiveMerge(p,choose(p,choice)).source,expected);
        assert.throws(()=>resolveLiveMerge(p,{...choose(p,'left'),reviewId:'forged'}),/different input bytes/);
        const forged=choose(p,'left');forged.choices.push(forged.choices[0]);assert.throws(()=>resolveLiveMerge(p,forged),/duplicate/);
        const missing=choose(p,'left');missing.choices=[];assert.equal(resolveLiveMerge(p,missing).status,'source-conflicts');
    });
    test('live three-way refuses repeated alignments and unsafe hidden source reconstruction',()=>{
        assert.throws(()=>checkedHunks('a','aa'),/ambiguous/);
        const p=plan({base:'repeat\nrepeat',plain:'repeat',richProjection:'repeat\nchanged',richHtml:'repeat<br/>changed'});
        assert.equal(p.status,'blocked');assert.equal(resolveLiveMerge(p).status,'blocked');
        assert.throws(()=>plan({base:'x\u200by\nlast',plain:'x\u200by\nnew',richProjection:'xy\nlast',richHtml:'xy<br/>last'}),/hidden|mapped|projection/);
        assert.throws(()=>plan({richHtml:'unrelated source'}),/verified source projection/);
        assert.throws(()=>plan({plain:base+'\ud800'}),/UTF-8/);
    });
    test('live three-way exact CRLF, hidden tabs/trailing whitespace and supplementary Unicode retained',()=>{
        const b='\tvar α = 1;  \r\nlast = "🦉";',left=b.replace('1','2'),own=b.replace('🦉','🦋');
        const p=plan({base:b,plain:left,richProjection:projectSource(own),richHtml:'var α = 1;<br/>last = "🦋";',eol:'\r\n'});
        assert.equal(p.rich,own);const r=resolveLiveMerge(p);assert.equal(r.status,'verified-preview');assert.equal(r.source,left.replace('🦉','🦋'));
    });
    test('live three-way changed/deleted decorated source blocks any partial rich candidate',()=>{
        const p=plan({base:'start;\nvalue=1;\nend;',plain:'start;\nvalue=2;\nend;',richProjection:'start;\nvalue=1;\nfinish;',richHtml:'start;<br/><b>value=1;</b>'+note+'<br/>finish;'});
        const r=resolveLiveMerge(p);assert.equal(r.status,'rich-review-required');assert.equal(r.editorHtml,undefined);
        assert.ok(r.reason);assert.equal(p.richHtml.includes(note),true);
    });
    test('actual kdtree walkthrough live divergent source, independent note and all 24 notes/21 SVGs/322 atoms preserved',()=>{
        const b=fs.readFileSync(path.resolve(__dirname,'../../../kdtree.js'),'utf8'),original=extractEditorInnerHtml(fs.readFileSync(path.resolve(__dirname,'../../../kdtree.js.html'),'utf8'));
        const own=b.replace('test1();','test2();'),prefix='// saved plain source Y\r\n',left=prefix+b,edited=original.replace('class="kd-line">test1();</span>','class="kd-line">test2();</span>')
            .replace(/data-message="([^"]+)"/,()=> 'data-message="'+Buffer.from('New note from live draft').toString('base64')+'"');
        assert.notEqual(edited,original);assert.notEqual(own,b);
        const p=plan({base:b,plain:left,richProjection:projectSource(own),richHtml:edited,eol:'\r\n'}),r=resolveLiveMerge(p);
        assert.equal(r.status,'verified-preview');assert.equal(r.source,prefix+own);assert.equal(r.annotationAndOpaqueCount,322);
        assert.equal((r.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((r.editorHtml.match(/<svg\b/g)||[]).length,21);
        assert.ok(r.editorHtml.includes(Buffer.from('New note from live draft').toString('base64')));
        const tags=(s,re)=>Array.from(s.matchAll(re),m=>m[0]);
        assert.deepEqual(tags(r.editorHtml,/<svg\b[\s\S]*?<\/svg>/g),tags(edited,/<svg\b[\s\S]*?<\/svg>/g));
        assert.deepEqual(tags(r.editorHtml,/<button\b[^>]*class="note-button"[^>]*>/g),tags(edited,/<button\b[^>]*class="note-button"[^>]*>/g));
    });
};
