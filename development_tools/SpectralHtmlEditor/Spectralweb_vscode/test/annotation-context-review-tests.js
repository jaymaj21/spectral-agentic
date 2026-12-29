'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {rebaseCompanion}=require('../lib/semanticCombinedReview');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {compareAnnotationContexts}=require('../lib/annotationContextReview');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const html=(s,f)=>'<html><body><div id="editor" data-source-file="x">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const note=id=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="bm90ZQ==">N</button>';
const source='first=1;\nsecond=2;\nthird=3;\nfourth=4;\nlast=5;';
const base=html(source,source.replace(/\n/g,'<br>').replace('second=2;','second=2;'+note('near')).replace('last=5;','last=5;'+note('far')));
const byId=(p,id)=>p.records.find(r=>r.id===id);
module.exports=test=>{
    test('context evidence distinguishes nearby code edits and distant offset shifts',()=>{
        const p=rebaseCompanion(base,source,source.replace('first=1','first=100')).annotationContext;
        const n=byId(p,'near'),f=byId(p,'far');
        assert.equal(n.status,'context-changed');assert.equal(n.before.preview,'first=1;\nsecond=2;\nthird=3;\n');
        assert.equal(n.after.preview,'first=100;\nsecond=2;\nthird=3;\n');assert.equal(n.flags.rawChanged,true);
        assert.equal(f.status,'shift-only');assert.equal(f.before.sha256,f.after.sha256);
        assert.equal(f.after.sourceStartRange[0]-f.before.sourceStartRange[0],2);
        assert.equal(n.payloadUnchanged,true);assert.equal(p.summary.contextChanged,1);assert.equal(p.summary.shiftOnly,1);
        assert.equal(p.originalSourceSha256,hash(source));assert.equal(p.candidateSourceSha256,hash(source.replace('first=1','first=100')));
        assert.equal(p.evidenceSha256,rebaseCompanion(base,source,source.replace('first=1','first=100')).annotationContext.evidenceSha256);
        const q=rebaseCompanion(base,source,source.replace('first=1','first=9')).annotationContext;
        assert.notEqual(q.evidenceSha256,p.evidenceSha256);assert.equal(byId(q,'far').status,'local-unchanged');
    });
    test('styled explanation literal evidence stays exact when its nearby raw source context changes',()=>{
        const {prepareStyledText}=require('../lib/sipStyledText');
        const text='  Explain the invariant <b> & 🦉  \nSecond line.';
        const card=prepareStyledText({kind:'styled-text',text,style:{bold:true,foreground:'#004488',background:'#FFEEDD'}},'styled-near').markup;
        const H=html(source,source.replace(/\n/g,'<br>').replace('second=2;','second=2;'+card));
        const current=source.replace('first=1','first=100'),p=rebaseCompanion(H,source,current).annotationContext,r=byId(p,'styled-near');
        assert.equal(r.status,'context-changed');assert.equal(r.payloadUnchanged,true);
        assert.equal(r.payloadSha256,hash(card));assert.equal(r.styledExplanation.text,text);
        assert.equal(r.styledExplanation.style.bold,true);
        assert.match(r.before.preview,/first=1;/);assert.match(r.after.preview,/first=100;/);
        assert.notEqual(r.before.sha256,r.after.sha256);
    });
    test('raw-only CRLF and trailing whitespace change is flagged despite unchanged renderer projection',()=>{
        const target=source.replace('second=2;\n','second=2;  \r\n');
        const p=rebaseCompanion(base,source,target).annotationContext,n=byId(p,'near');
        assert.equal(n.status,'context-changed');assert.equal(n.flags.projectedChanged,false);
        assert.equal(n.flags.rawChanged,true);assert.equal(n.after.mappingUnique,false);
        assert.equal(n.after.preview,'first=1;\nsecond=2;  \r\nthird=3;\n');
        assert.equal(byId(p,'far').status,'shift-only');
    });
    test('same source and annotation-only edit do not invent staleness or compare different payloads',()=>{
        const p=rebaseCompanion(base,source,source).annotationContext;
        assert.equal(p.summary.sourceUnchanged,2);assert.equal(p.summary.contextChanged,0);
        const a=inspectEditorHtml(base,{sourceText:source,sourceByteHash:hash(source)});
        const changed=inspectEditorHtml(base.replace('bm90ZQ==','bmV3'),{sourceText:source,sourceByteHash:hash(source)});
        assert.throws(()=>compareAnnotationContexts(a,changed),/payload identity changed/);
    });
    test('identical anonymous notes are paired by proven order, and bounded display reports omissions',()=>{
        const s='x=1;',f='x=1;'+note('')+note(''),h=html(s,f);
        const p=rebaseCompanion(h,s,'x=2;').annotationContext;
        assert.equal(p.records.length,2);assert.deepEqual(p.records.map(x=>x.ordinal),[1,2]);assert.ok(p.records.every(x=>x.status==='context-changed'));
        const big=html(s,'x=1;'+note('').repeat(200));
        const b=rebaseCompanion(big,s,'x=2;').annotationContext;
        assert.equal(b.summary.annotations,200);assert.equal(b.summary.contextChanged,200);assert.equal(b.records.length,180);assert.equal(b.omitted,20);
    });
    test('oversized and nonunique raw contexts never receive a local unchanged claim',()=>{
        const s='a=1;\n'+('x'.repeat(8200))+'\nnear;\nfar;',h=html(s,s.replace(/\n/g,'<br>').replace('near;','near;'+note('near')));
        const p=rebaseCompanion(h,s,s.replace('a=1','a=2')).annotationContext,n=byId(p,'near');
        assert.equal(n.status,'mapping-uncertain');assert.equal(n.before,null);assert.equal(n.after,null);
        const t='a=1;\nb=2;\nc=3;\nd=4;  \ne=5;',H=html(t,t.replace(/\n/g,'<br>').replace('d=4;','d=4;'+note('amb')));
        const q=rebaseCompanion(H,t,t.replace('a=1','a=2')).annotationContext;
        assert.equal(byId(q,'amb').status,'mapping-uncertain');assert.equal(byId(q,'amb').flags.mappingUncertain,true);
    });
    test('remote caller contract change can leave reviewed midpoint local context unchanged; no correctness claim',()=>{
        const s='int mid = lo + (hi - lo) / 2;\nint selected = mid;\nint audit = 0;\nint padding = 0;\nint callerLo = 0;\nint callerHi = 100;';
        const reviewed='Reviewed at base: avoids lo + hi overflow for nonnegative array indices.';
        const annotation='<button class="note-button" id="midpoint" data-message="'+Buffer.from(reviewed).toString('base64')+'">N</button>';
        const H=html(s,s.replace(/\n/g,'<br>').replace(';',';'+annotation));
        const current=s.replace('callerLo = 0','callerLo = -1');
        const p=rebaseCompanion(H,s,current).annotationContext,r=byId(p,'midpoint');
        assert.equal(r.status,'local-unchanged');assert.equal(r.payloadUnchanged,true);
        assert.equal(r.notePreview,reviewed);assert.equal(r.before.sha256,r.after.sha256);
        assert.notEqual(p.originalSourceSha256,p.candidateSourceSha256);
        // Local evidence cannot tell whether the changed caller breaks
        // the note's stated nonnegative-index assumption.
    });
    test('formatting own-tag evidence does not imply unchanged source within its range',()=>{
        const h=html('x=1;','<b id="bold">x=1;</b>');
        const p=rebaseCompanion(h,'x=1;','x=2;').annotationContext,b=byId(p,'bold');
        assert.equal(b.payloadScope,'own-tags');assert.equal(b.status,'context-changed');assert.equal(b.payloadUnchanged,true);
    });
};
