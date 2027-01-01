'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {reversibleLiteralRebase,inspectFragment}=require('../lib/literalSourceRebase');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview');
const {nativeNoteMarkup}=require('../lib/sipNativeNote');
const hash=x=>createHash('sha256').update(x).digest('hex');
const wrap=(s,f)=>'<html><body><div id="editor" data-source-file="fixture.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
const options=(b,l,r)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const note=nativeNoteMarkup('note','original literal 🦉');
module.exports=test=>{
    test('ordinary identifier rebase across a document containing immutable escaped operators preserves every unrelated serialized byte',()=>{
        const tokens=[['&amp;','&'],['&lt;','<'],['&gt;','>'],['&#38;','&'],['&#x26;','&'],['&copy;','©'],['&#x1f989;','🦉'],['&nbsp;','\u00a0']];
        for(const [encoded,decoded] of tokens){
            const body='int foo(int '+encoded+'alpha);',raw='int foo(int '+decoded+'alpha);',
                f='<span style="color:blue">'+body+'</span>'+note,target=raw.replace('foo','fooL');
            const x=reversibleLiteralRebase(inspectFragment(f,raw),target);
            assert.equal(x.value.fragment,f.replace('foo','fooL'));
            assert.equal(x.value.authority,target);assert.equal(reversibleLiteralRebase(x.value,raw).value.fragment,f);
            assert.equal(x.value.inventory.find(r=>r.kind==='note').rawHash,hash(note));
            assert.equal(require('../lib/semanticRichDiff').literalSourceNodes(f).nodes.length,0,'default map not expanded');
        }
    });
    test('entity-separated raw offsets agree with decoded projection after CRLF, LF, invisible and supplementary scalar barriers',()=>{
        const separators=[['\r\n','\r\n'],['\n','\n'],['\r','\r'],['\u200b','\u200b'],['🦉','🦉'],['&#13;','\r'],['&#x1f989;','🦉']];
        for(const [encoded,raw] of separators){
            const src='prefix;'+raw+'int foo(int &a);',fragment='prefix;'+encoded+'int foo(int &amp;a);'+note;
            const target=src.replace('foo','fooL'),result=reversibleLiteralRebase(inspectFragment(fragment,src),target);
            assert.equal(result.value.fragment,fragment.replace('foo','fooL'));
            assert.equal(result.value.authority,target);assert.equal(reversibleLiteralRebase(result.value,src).value.fragment,fragment);
        }
        const f='x &amp; foo;<br>y &lt; bar;'+note,s='x & foo;\r\ny < bar;',t='x & fooL;\r\ny < barR;';
        assert.equal(reversibleLiteralRebase(inspectFragment(f,s),t).value.fragment,'x &amp; fooL;<br>y &lt; barR;'+note);
    });
    test('entity and markup boundaries refuse insertion or removal crossing immutable barriers; adjacent literal replacement is exact only',()=>{
        for(const [f,s,t] of [
            ['a&amp;b','a&b','aX&b'],['a&amp;b','a&b','a&Xb'],['a&amp;b','a&b','a+b'],
            ['a&amp;b','a&b','ab'],['x&#x1f989;y','x🦉y','x🐈y'],
            ['x&#10;y','x\ny','xy'],['x\r\ny','x\r\ny','xy'],
            ['a &amp; b','a & b','a &\n b'],['a &amp; b','a & b','a & \u200b b'],
            ['a &amp; <span>b</span>','a & b','a & zb'],
            ['a &amp; '+note+'b','a & b','a & zb'],
            ['a &amp; b','a & b','a & '],
            ['a &amp; b','a & b','a & <b>']
        ])assert.throws(()=>reversibleLiteralRebase(inspectFragment(f,s),t),JSON.stringify([s,t]));
        assert.equal(reversibleLiteralRebase(inspectFragment('a&amp;foo','a&foo'),'a&bar').value.fragment,'a&amp;bar');
        for(const f of ['a&bogus; foo','a&amp foo','a& foo','a&#xD800; foo']){
            assert.throws(()=>reversibleLiteralRebase(inspectFragment(f,'a& foo'),'a& fooL'));
        }
    });
    test('hidden authoritative gaps never become an entity-run insertion address; BOM and CRLF remain byte exact',()=>{
        const s='\uFEFFprefix;\r\nint foo(int &a);\r\n',f='prefix;<br>int foo(int &amp;a);<br>'+note,t=s.replace('foo','fooL');
        assert.equal(reversibleLiteralRebase(inspectFragment(f,s),t).value.authority,t);
        assert.equal(reversibleLiteralRebase(inspectFragment(f,s),t).value.fragment,f.replace('foo','fooL'));
        const src='a & foo\u200bbar;',target='a & fooXbar;',frag='a &amp; foo bar;';
        assert.throws(()=>reversibleLiteralRebase(inspectFragment(frag,src),target));
    });
    test('bounded entity run mapping preserves multiple exact serialized spellings and refuses over-budget maps',()=>{
        const {literalSourceNodes}=require('../lib/semanticRichDiff');
        const f='literal &AMP; &#x3c; written &#62; then &copy; end';
        const proof=literalSourceNodes(f,{allowEntitySeparatedLiteralRuns:true});
        assert.equal(proof.raw,'literal & < written > then © end');
        assert.equal(proof.nodes.length,5);
        for(const r of proof.nodes)assert.equal(f.slice(r.start,r.end),proof.raw.slice(r.pStart,r.pEnd));
        assert.equal(literalSourceNodes('literal & more',{allowEntitySeparatedLiteralRuns:true}).nodes.length,0);
        assert.throws(()=>literalSourceNodes('a&amp;'.repeat(150001),{allowEntitySeparatedLiteralRuns:true}),/run budget/);
        let state=0x41523910;
        for(let i=0;i<64;i++){
            state=(Math.imul(state,1664525)+1013904223)>>>0;
            const old=state.toString(16),src='int p & q; '+old+'; < n',raw='int p &amp; q; '+old+'; &lt; n',target=src.replace(old,old+'Q');
            const x=reversibleLiteralRebase(inspectFragment(raw,src),target);
            assert.equal(x.value.fragment,raw.replace(old,old+'Q'));
            assert.equal(reversibleLiteralRebase(x.value,src).value.fragment,raw);
        }
    });
    test('literal LF insertion and deletion strictly inside a source text node reverse exactly and retain annotations',()=>{
        const s='alpha;beta;',target='alpha;\r\ninserted;\r\nbeta;',f='<span data-spectral-role="source-line">alpha;beta;</span>'+note;
        const x=reversibleLiteralRebase(inspectFragment(f,s),target);
        assert.equal(x.value.fragment,'<span data-spectral-role="source-line">alpha;\ninserted;\nbeta;</span>'+note);
        assert.equal(x.value.authority,target);assert.equal(x.value.sourceBytesVerified,true);
        assert.equal(reversibleLiteralRebase(x.value,s).value.fragment,f);
        assert.equal(x.value.inventory.find(r=>r.kind==='note').rawHash,hash(note));
        const cr=target.replace(/\r\n/g,'\r');
        assert.equal(reversibleLiteralRebase(inspectFragment(f,s),cr).value.fragment,x.value.fragment);
    });
    test('line ending inside a raw text node can be deleted but explicit BR, entities and markup transitions still refuse',()=>{
        const f='<span>alpha;\nbeta;</span>'+note,s='alpha;\r\nbeta;',target='alpha;beta;';
        assert.equal(reversibleLiteralRebase(inspectFragment(f,s),target).value.fragment,'<span>alpha;beta;</span>'+note);
        for(const markup of ['alpha;<br>beta;'+note,'alpha;<span>\n</span>beta;'+note,'alpha;<i>\nbe</i>ta;'+note,'alpha;&#10;beta;'+note]){
            assert.throws(()=>reversibleLiteralRebase(inspectFragment(markup,s),target));
        }
        const escaped='<span>alpha &amp; beta;</span>'+note;
        assert.throws(()=>reversibleLiteralRebase(inspectFragment(escaped,'alpha & beta;'),'alpha &\n beta;'));
    });
    test('document-leading and trailing literal LF edits require a unique interior node boundary, retain hidden literal prefix/suffix exactly',()=>{
        const f='<span style="color:#123456">\nalpha;beta;\n</span>'+note,s='alpha;beta;',target='// head\r\nalpha;beta;\r\n// tail';
        const x=reversibleLiteralRebase(inspectFragment(f,s),target);
        assert.equal(x.value.fragment,'<span style="color:#123456">\n// head\nalpha;beta;\n// tail\n</span>'+note);
        assert.equal(reversibleLiteralRebase(x.value,s).value.fragment,f);
        // At a raw text-node edge there may be zero-width rich objects;
        // no arbitrary choice of side or style inheritance.
        for(const f of [note+'alpha;beta;', '<span>alpha;beta;</span>'+note,'alpha;beta;'+note])
            assert.throws(()=>reversibleLiteralRebase(inspectFragment(f,s),'// head\n'+s));
    });
    test('combined review composes independent native PNG annotation and literal multiline source edit with exact selected source',()=>{
        const b='alpha;beta;',r='alpha;\r\ninserted;\r\nbeta;',f='<span data-spectral-role="source-line">alpha;beta;</span>'+note,rf=f.replace('alpha;beta;','alpha;\ninserted;\nbeta;');
        const png=require('./review-png-thumbnail-tests').png();
        const left=previewStaticRichBatch(b,f,[{target:{kind:'index',space:'source',index:'1.3',affinity:'after-rich'},payload:{kind:'media',presentation:'image',id:'disposable-image',alt:'literal',asset:{kind:'inline',mime:'image/png',base64:png.toString('base64'),sha256:hash(png)}}}]);
        const p=reviewCombined(wrap(b,f),wrap(b,left.editorHtml),wrap(r,rf),options(b,b,r),undefined,{includeAllOutputAnnotations:true});
        assert.equal(p.status,'verified-combined-preview',JSON.stringify({code:p.code,reason:p.reason}));assert.equal(p.sourceCandidate,r);
        assert.ok(p.proof.allSourceRebasesReversible);assert.ok(p.companionHtml.includes('id="disposable-image"'));
        assert.equal(createEditorBoundaryIndex(extractEditorInnerHtml(p.companionHtml)).raw,r.replace(/\r\n/g,'\n'));
    });
    test('shipped kdtree whole-line prepend and independently inserted actual PNG compose through verified reversible review',()=>{
        const root=path.resolve(__dirname,'../../../'),src=path.join(root,'kdtree.js'),companion=src+'.html';
        const original=fs.readFileSync(src),originalHtml=fs.readFileSync(companion),b=original.toString('utf8'),h=originalHtml.toString('utf8'),f=extractEditorInnerHtml(h);
        const inv=inspectEditorHtml(h,{sourceText:b,sourceByteHash:hash(original)}),image=inv.inventory.find(x=>x.kind==='img');
        const bytes=Buffer.from(f.slice(image.editorRange.start,image.editorRange.end).match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)[1],'base64');
        const target={kind:'index',space:'source',index:'4.5',affinity:'after-rich'},id='disposable-kdtree-png';
        const items=[{target,payload:{kind:'media',presentation:'image',id,asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:hash(bytes)},alt:'Disposable existing raster'}}];
        const preview=previewStaticRichBatch(b,f,items),r='// A distant comment\r\n'+b;
        const ordinary=require('../lib/reconcileRichLayer').reconcileRichLayer(f,b,r);assert.equal(ordinary.unresolved,0);
        const p=reviewCombined(wrap(b,f),wrap(b,preview.editorHtml),wrap(r,ordinary.html),options(b,b,r),undefined,{includeAllOutputAnnotations:true});
        assert.equal(p.status,'verified-combined-preview',JSON.stringify({code:p.code,reason:p.reason}));assert.equal(p.sourceCandidate,r);
        assert.ok(p.proof.allSourceRebasesReversible);
        const final=inspectEditorHtml(p.companionHtml,{sourceText:r,sourceByteHash:hash(r)});
        assert.ok(final.projectionVerified&&final.sourceBytesVerified);
        const kinds=['note','svg','img'],existing=inv.inventory.filter(x=>kinds.includes(x.kind)).map(x=>[x.id,x.rawHash]);
        assert.deepEqual(final.inventory.filter(x=>kinds.includes(x.kind)&&x.id!==id).map(x=>[x.id,x.rawHash]),existing);
        const expected=require('../lib/sipInlinePng').prepareInlinePng(items[0].payload,id);
        assert.equal(final.inventory.find(x=>x.id===id).rawHash,hash(expected.markup));
        const ledger=require('../lib/annotationReviewAudit').buildAnnotationReviewAudit(p);
        assert.ok(ledger.allRecords.some(x=>x.evidence.id===id&&x.evidence.kind==='img'));
        assert.deepEqual(fs.readFileSync(src),original);assert.deepEqual(fs.readFileSync(companion),originalHtml);
    });
    test('bounded randomized literal LF roundtrips preserve exact raw HTML and compiler authority; hidden-gap/active delimiter refusal',()=>{
        let random=0x12345678;const rnd=()=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return random;};
        for(let i=0;i<96;i++){
            const a='a'+rnd().toString(16)+'🦉;',b='b'+rnd().toString(16)+';',s=a+b,body='\n'+s+'\n',f='<span class="spectral-source">'+body+'</span>'+note;
            const insertion='// unique '+rnd().toString(16)+'\r\n',target=i%3===0?insertion+s:i%3===1?a+'\r\n'+b:s+'\r\n'+insertion.trimEnd();
            const x=reversibleLiteralRebase(inspectFragment(f,s),target);
            assert.equal(x.value.authority,target);assert.equal(reversibleLiteralRebase(x.value,s).value.fragment,f);
            assert.equal(x.value.inventory.find(r=>r.kind==='note').rawHash,hash(note));
        const cr=target.replace(/\r\n/g,'\r');
        assert.equal(reversibleLiteralRebase(inspectFragment(f,s),cr).value.fragment,x.value.fragment);
        }
        // Contiguous source origins are mandatory, even if normalization
        // might otherwise allow a visually similar replacement.
        const f='<span>alpha;  \nbeta;</span>'+note;
        assert.throws(()=>reversibleLiteralRebase(inspectFragment(f,'alpha;  \nbeta;'),'alpha;beta;'));
        for(const target of ['alpha;\n<script>beta;','alpha;\n&beta;', 'alpha;\n\u200bbeta;','alpha;\n\n\nbeta;','alpha;  \nbeta;'])
            assert.throws(()=>reversibleLiteralRebase(inspectFragment('<span>alpha;beta;</span>'+note,'alpha;beta;'),target));
    });
};
