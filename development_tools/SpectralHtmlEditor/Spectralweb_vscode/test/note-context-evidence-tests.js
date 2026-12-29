'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {ATTR,VERSION,declareNoteContext,parseNoteContext,inspectNoteContext}=require('../lib/noteContextEvidence');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const {reconcileRichLayer}=require('../lib/reconcileRichLayer');
const {buildDiffAnnotationAudit}=require('../lib/diffAnnotationReviewAudit');
const {compareAnnotationContexts}=require('../lib/annotationContextReview');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {buildAnnotationReviewAudit}=require('../lib/annotationReviewAudit');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const msg='Line \t <script> 🦉\n日本語';
const encoded=Buffer.from(msg).toString('base64');
const src='head\r\nmark\r\ntail';
const tag=declareNoteContext(hash(src),'n',msg);
const attrs={id:'n','data-message':encoded,[ATTR]:tag};
const markup=(value=tag,id='n',text=encoded)=>'<button type="button" class="note-button" id="'+id+'" data-message="'+text+'" '+ATTR+'="'+value+'">N</button>';
const fragment='head<br/><b>mark</b>'+markup()+'<br/>tail';
const html=(s,f)=>'<html><body><div id="editor" class="editor" data-source-file="x.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const inspect=(s,f=fragment)=>inspectEditorHtml(html(s,f),{sourceText:s,sourceByteHash:hash(s)});
const note=x=>x.inventory.find(a=>a.kind==='note');
module.exports=test=>{
    test('note context declaration binds exact source text, identity and Unicode payload',()=>{
        assert.equal(tag,VERSION+':'+hash(src)+':'+hash(JSON.stringify([VERSION,hash(src),'n',msg])));
        assert.equal(inspectNoteContext(attrs,{currentSourceTextSha256:hash(src)}).identityAndPayload,'matches-declaration');
        assert.equal(note(inspect(src)).noteContext.sourceText,'matches-declaration');
        assert.equal(createEditorBoundaryIndex(fragment).raw,createEditorBoundaryIndex(fragment.replace(markup(), '')).raw);
    });
    test('source drift and payload or ID drift are separate advisory observations',()=>{
        assert.equal(inspectNoteContext(attrs,{currentSourceTextSha256:hash(src.replace(/\r/g,''))}).sourceText,'differs-from-declaration');
        for(const a of [{...attrs,id:'other'},{...attrs,'data-message':Buffer.from(msg+'!').toString('base64')}]){
            const d=inspectNoteContext(a,{currentSourceTextSha256:hash(src)});assert.equal(d.identityAndPayload,'differs-from-declaration');assert.equal(d.sourceText,'matches-declaration');
        }
        assert.equal(inspectNoteContext({...attrs,[ATTR]:declareNoteContext(hash('other'),'n',msg)},{currentSourceTextSha256:hash(src)}).sourceText,'differs-from-declaration');
    });
    test('malformed or unknown declarations and noncanonical UTF8/base64 never report matched',()=>{
        for(const value of ['',tag+'\n',tag.replace(VERSION,'future'),'x'.repeat(400),tag.toUpperCase()]){
            assert.equal(parseNoteContext(value),null);assert.equal(inspectNoteContext({...attrs,[ATTR]:value}).declared,false);
        }
        for(const b of ['%%%=', 'YQ', 'YR==', '/w==','AA==','7aCA','']){
            assert.equal(inspectNoteContext({...attrs,'data-message':b}).identityAndPayload,'unverified');
        }
        for(const s of ['', '\0','\ud800'])assert.throws(()=>declareNoteContext(hash(src),'n',s));
        assert.equal(inspectNoteContext({id:'n','data-message':encoded}),null);
        assert.equal(inspectNoteContext({...attrs,id:''}).identityAndPayload,'unverified');
    });
    test('metadata-only or mismatched projection cannot verify current note source text',()=>{
        assert.equal(note(inspectEditorHtml(html(src,fragment))).noteContext.sourceText,'unverified');
        assert.equal(note(inspect('different',fragment)).noteContext.sourceText,'unverified');
        const duplicate=fragment.replace(ATTR+'="',ATTR+'="x" '+ATTR+'="');
        assert.equal(inspect(src,duplicate).analysisAvailable,false);
    });
    test('reconciliation preserves context bytes and flags source drift without claiming a changed payload',()=>{
        const changed='new header\n'+src, r=reconcileRichLayer(fragment,src,changed);
        assert.ok(r.html,r.reason);assert.ok(r.html.includes(markup()));assert.ok(inspect(changed,r.html).projectionVerified);
        const original=inspect(src),next=inspect(changed,r.html),a=note(original),b=note(next);
        assert.equal(a.rawHash,b.rawHash);assert.equal(b.noteContext.sourceText,'differs-from-declaration');
        assert.equal(b.noteContext.identityAndPayload,'matches-declaration');
        // Context rebase may also contain structural differences; use unchanged
        // fragment and only line-ending drift for the exact ordinal contract.
        const lf=src.replace(/\r/g,''),after=inspect(lf),c=compareAnnotationContexts(original,after,{includeAll:true}).allRecords.find(x=>x.id==='n');
        assert.equal(c.noteContextBefore.sourceText,'matches-declaration');assert.equal(c.noteContextAfter.sourceText,'differs-from-declaration');
    });
    test('complete two-way audit binds both sides of declared note evidence, legacy absence stays unknown',()=>{
        const lf=src.replace(/\r/g,''),input=(s,f)=>{const h=html(s,f);return {source:s,html:h,sourceSha256:hash(s),htmlSha256:hash(h)};};
        const audit=buildDiffAnnotationAudit({left:input(src,fragment),right:input(lf,fragment)}),r=audit.allRecords.find(x=>x.evidence.left.id==='n').evidence;
        assert.equal(r.left.noteContext.sourceText,'matches-declaration');assert.equal(r.right.noteContext.sourceText,'differs-from-declaration');
        assert.equal(r.flags.payloadChanged,false);
        const legacy=fragment.replace(' '+ATTR+'="'+tag+'"',''),l=buildDiffAnnotationAudit({left:input(src,legacy),right:input(src,fragment)});
        assert.equal(l.allRecords.find(x=>x.evidence.left.id==='n').evidence.left.noteContext,undefined);
    });
    test('merge output audit includes current captured source diagnosis and original digest-bound evidence',()=>{
        const lf=src.replace(/\r/g,''),base=html(src,fragment),left=html(lf,fragment);
        const review=reviewCombined(base,left,base,{baseSource:src,leftSource:lf,rightSource:src,
            baseSourceHash:hash(src),leftSourceHash:hash(lf),rightSourceHash:hash(src)},undefined,{includeAllOutputAnnotations:true});
        assert.equal(review.status,'verified-combined-preview',review.reason);
        const row=review.outputAnnotationProvenance.records.find(x=>x.id==='n');
        assert.equal(row.noteContext.sourceText,'differs-from-declaration');
        assert.equal(row.noteContext.identityAndPayload,'matches-declaration');
        const audit=buildAnnotationReviewAudit(review);
        assert.deepEqual(audit.allRecords.find(x=>x.evidence.id==='n').evidence.noteContext,row.noteContext);
    });

};
