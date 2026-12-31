'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {prepareStaticSvg,parseStaticSvg,validatePreparedTree,recognizeCanonicalStaticSvg}=require('../lib/sipStaticSvg');
const {prepareStyledText}=require('../lib/sipStyledText');
const {nativeNoteMarkup}=require('../lib/sipNativeNote');
const {recognizeStyledExplanation}=require('../lib/styledExplanationReview');
const {ATTR,VERSION,declareMediaContext,parseMediaContext,capturedMediaMarkup,stripMediaContextSuffix,inspectMediaContext}=require('../lib/mediaContextEvidence');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const {previewSvgThumbnail}=require('../lib/mergeSvgThumbnail');
const {buildDiffAnnotationAudit}=require('../lib/diffAnnotationReviewAudit');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {buildAnnotationReviewAudit}=require('../lib/annotationReviewAudit');
const {buildMediaContextQueue}=require('../lib/noteContextReview');
const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview');
const {renderReviewHtml}=require('../lib/semanticReviewPage');
const {runPage}=require('./semantic-review-page-tests');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const s='code;',diagramPayload=id=>({kind:'svg',id,svg:'<svg viewBox="0 0 40 20"><text x="2" y="6">A &amp; B 🦉</text></svg>',alt:'A & "B" <literal>'});
const d=prepareStaticSvg(diagramPayload('diagram'),'diagram'),p=prepareStyledText({kind:'styled-text',text:'Why A < B 🦉\nInvariant',style:{bold:true,underline:true},id:'card'},'card');
const declaration=(p,kind,source=s)=>declareMediaContext(sha(source),p.id,kind,p.markup);
const stamp=(p,kind,source=s)=>capturedMediaMarkup(p.markup,declaration(p,kind,source));
const wrap=(source,f)=>'<html><body><div id="editor" data-source-file="x.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source})+'</script></body></html>';
const input=(source,f)=>{const html=wrap(source,f);return {source,html,sourceSha256:sha(source),htmlSha256:sha(html)};};
const inspect=(source,f)=>{const i=input(source,f);return inspectEditorHtml(i.html,{sourceText:source,sourceByteHash:i.sourceSha256});};
const media=x=>x.inventory.filter(a=>a.kind==='svg');
const rec=(x,id)=>media(x).find(a=>a.id===id);
module.exports=test=>{
    test('canonical static SVG capture binds whole source, literal escaped label, stable ID and stripped exact payload without widening typed grammar',()=>{
        assert.ok(recognizeCanonicalStaticSvg(d.markup,d.id));assert.equal(recognizeCanonicalStaticSvg(d.markup,'other'),false);
        const a=declaration(d,'svg'),st=capturedMediaMarkup(d.markup,a),v=parseMediaContext(a);
        assert.equal(v.payloadSha256,sha(d.markup));assert.equal(v.bindingSha256,sha(JSON.stringify([VERSION,'svg',sha(s),d.id,sha(d.markup)])));
        assert.equal(stripMediaContextSuffix(st).markup,d.markup);assert.equal(recognizeCanonicalStaticSvg(st,d.id),false);
        assert.throws(()=>parseStaticSvg(st));const tree=JSON.parse(JSON.stringify(d.tree));tree.attrs.push([ATTR,a]);assert.throws(()=>validatePreparedTree(tree,d.id));
        assert.throws(()=>declareMediaContext(sha(s),d.id,'styled-text',d.markup));
        const x=rec(inspect(s,s+st),d.id);assert.equal(x.mediaContext.identityAndPayload,'matches-declaration');assert.equal(x.mediaContext.sourceText,'matches-declaration');
        assert.equal(x.mediaContext.canonicalPayloadVerified,true);assert.equal(createEditorBoundaryIndex(s+st).raw,createEditorBoundaryIndex(s).raw);
        const thumb=previewSvgThumbnail(s+st,x,'safe_preview');assert.equal(thumb.state,'static');assert.equal(thumb.sourceHash,x.rawHash);
    });
    test('expanded canonical output has its existing 2x read-only budget without widening remote SVG input budget',()=>{
        const rect='<rect x="1" y="2" width="3" height="4" rx="1" ry="1" fill="#123456" stroke="#223344" stroke-width="1" opacity="0.9"/>';
        const svg='<svg width="10" height="10">'+rect.repeat(1800)+'<text>'+'>'.repeat(30000)+'</text></svg>';
        const {LIMITS}=require('../lib/sipStaticSvg');
        assert.ok(Buffer.byteLength(svg)<LIMITS.bytes);
        const a=prepareStaticSvg({kind:'svg',id:'big',svg,alt:'large'},'big');
        assert.ok(Buffer.byteLength(a.markup)>LIMITS.bytes&&Buffer.byteLength(a.markup)<2*LIMITS.bytes);
        assert.equal(recognizeCanonicalStaticSvg(a.markup,'big'),true);
        const rootEnd=a.markup.indexOf('>'),root=a.markup.slice(0,rootEnd+1),
            inner=root.replace(/ id="big" role="img" aria-label="large" contenteditable="false">$/,'>')+a.markup.slice(rootEnd+1);
        assert.throws(()=>prepareStaticSvg({kind:'svg',id:'big',svg:inner,alt:'large'},'big'),/byte limit/);
        assert.ok(declareMediaContext(sha(s),'big','svg',a.markup).startsWith(VERSION));
    });
    test('styled capture strips only exact metadata suffix and keeps whole canonical literal/style recognition and safe thumbnail',()=>{
        const a=stamp(p,'styled-text'),x=rec(inspect(s,s+a),p.id);
        assert.deepEqual(recognizeStyledExplanation(a,p.id),recognizeStyledExplanation(p.markup,p.id));
        assert.equal(x.styledExplanation.text,'Why A < B 🦉\nInvariant');assert.equal(x.styledExplanation.style.underline,true);
        assert.equal(x.mediaContext.kind,'styled-text');assert.equal(x.mediaContext.identityAndPayload,'matches-declaration');
        assert.equal(previewSvgThumbnail(s+a,x,'preview').state,'static');
        const changed=prepareStyledText({kind:'styled-text',text:'Changed',id:p.id},p.id);
        const b=capturedMediaMarkup(changed.markup,declaration(p,'styled-text')),y=rec(inspect(s,s+b),p.id);
        assert.equal(y.styledExplanation.text,'Changed');assert.equal(y.mediaContext.canonicalPayloadVerified,true);
        assert.equal(y.mediaContext.identityAndPayload,'differs-from-declaration');assert.equal(y.mediaContext.sourceText,'matches-declaration');
        const broken=a.replace('Invariant</text>','Other</text>'),z=rec(inspect(s,s+broken),p.id);
        assert.equal(z.styledExplanation,undefined);assert.equal(z.mediaContext.canonicalPayloadVerified,false);assert.equal(z.mediaContext.identityAndPayload,'differs-from-declaration');
    });
    test('hostile lookalike with reproducible forged declaration cannot become canonical or executable; malformed suffix refuses recognition',()=>{
        const raw=d.markup.replace('</svg>','<script>bad()</script></svg>'),payload=sha(raw),g=VERSION+':svg:'+sha(s)+':'+payload+':'+sha(JSON.stringify([VERSION,'svg',sha(s),d.id,payload]));
        const forged=capturedMediaMarkup(raw,g),x=rec(inspect(s,s+forged),d.id);
        assert.equal(x.mediaContext.identityAndPayload,'unverified');assert.equal(x.mediaContext.canonicalPayloadVerified,false);
        assert.equal(previewSvgThumbnail(s+forged,x,'preview').state,'unavailable');
        const st=stamp(p,'styled-text'),bad=st.replace(declaration(p,'styled-text'),'bad'),y=rec(inspect(s,s+bad),p.id);
        assert.equal(y.styledExplanation,undefined);assert.equal(y.mediaContext.declared,false);assert.equal(previewSvgThumbnail(s+bad,y,'preview').state,'unavailable');
        const moved=st.replace(' contenteditable="false" '+ATTR,' '+ATTR).replace('">','" contenteditable="false">'),z=rec(inspect(s,s+moved),p.id);
        assert.equal(z.mediaContext.identityAndPayload,'unverified');assert.equal(z.styledExplanation,undefined);
        assert.throws(()=>capturedMediaMarkup(p.markup,'<script>'));
    });
    test('source drift, payload drift, and exact physical BOM ambiguity are separate from canonical media status',()=>{
        const a=stamp(d,'svg'),x=rec(inspect('other;','other;'+a),d.id);
        assert.equal(x.mediaContext.sourceText,'differs-from-declaration');assert.equal(x.mediaContext.identityAndPayload,'matches-declaration');
        const disk='\uFEFF'+s,y=rec(inspect(disk,s+a),d.id);assert.equal(y.mediaContext.sourceText,'unverified');assert.equal(y.mediaContext.sourceTextObservation,'leading-utf8-bom-ambiguous');
        assert.equal(rec(inspect(s,s+d.markup),d.id).mediaContext,undefined);
        const changed=a.replace('x="2"','x="3"'),z=rec(inspect(s,s+changed),d.id);assert.equal(z.mediaContext.identityAndPayload,'differs-from-declaration');
        assert.equal(z.mediaContext.canonicalPayloadVerified,true);
        const renamed=a.replace('id="diagram"','id="newid"'),w=rec(inspect(s,s+renamed),'newid');
        assert.equal(w.mediaContext.identityAndPayload,'differs-from-declaration');assert.equal(w.mediaContext.canonicalPayloadVerified,true);
    });
    test('visual layout exports only bounded capture observations, standalone never claims independent source context',()=>{
        const {createFidelityReviewTree,createFidelityReviewPair}=require('../lib/fidelityReviewTree'),{standaloneLayout}=require('../lib/vscodeStandaloneHtmlDiff');
        const {declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext');
        const {declareMediaAnchorContext}=require('../lib/mediaContextEvidence');
        const g=declareNoteContext(sha(s),'note','explain'),local=declareNoteAnchorContext(g,s,s.length),
            note=nativeNoteMarkup('note','explain',g,local);
        const m=declaration(d,'svg'),ml=declareMediaAnchorContext(m,s,s.length),media=capturedMediaMarkup(d.markup,m,ml);
        const original=wrap(s,s+note+media),left=createFidelityReviewTree(s,original);
        assert.ok(left.verified);
        const noteEvidence=left.records.find(r=>r.kind==='note').captureEvidence;
        assert.deepEqual(noteEvidence,{kind:'note',sourceAuthority:'verified-source-file',declaration:'present',sourceText:'matches-declaration',identityPayload:'matches-declaration',
            local:{declaration:'present',binding:'matches-declaration',neighborhood:'matches-declaration',shifted:false}});
        const mediaEvidence=left.records.find(r=>r.kind==='svg').captureEvidence;
        assert.equal(mediaEvidence.label,diagramPayload('diagram').alt);assert.equal(mediaEvidence.canonicalPayload,'verified');assert.equal(mediaEvidence.local.neighborhood,'matches-declaration');
        const changed='other;',right=createFidelityReviewTree(changed,wrap(changed,changed+note+media));
        assert.equal(right.records.find(r=>r.kind==='svg').captureEvidence.sourceText,'differs-from-declaration');
        assert.equal(right.records.find(r=>r.kind==='svg').captureEvidence.identityPayload,'matches-declaration');
        assert.doesNotMatch(JSON.stringify(left.records.map(r=>r.captureEvidence)),/Sha256|bindingSha256|capturedUtf16Offset|data-spectral/);
        const standalone=standaloneLayout(original);
        const pair=createFidelityReviewPair(standalone.source,original,standalone.source,original,{left:standalone,right:standalone});
        assert.ok(pair.verifiedCorrespondence);
        for(const e of pair.left.records.map(r=>r.captureEvidence)){assert.equal(e.sourceAuthority,'derived-logical-text');assert.equal(e.sourceText,'unverified');assert.equal(e.local.neighborhood,'unverified');assert.equal(e.identityPayload,'matches-declaration');}
        const malformed=createFidelityReviewTree(s,wrap(s,s+note.replace(g,'bad')+d.markup));
        assert.equal(malformed.records.find(r=>r.kind==='note').captureEvidence.declaration,'malformed');
        assert.equal(malformed.records.find(r=>r.kind==='svg').captureEvidence.declaration,'absent');
    });
    test('visual capture advisories expose new whole-source drift with local match without counting unchanged rich content as changes',()=>{
        const {createFidelityReviewPair}=require('../lib/fidelityReviewTree'),{declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext'),{standaloneLayout}=require('../lib/vscodeStandaloneHtmlDiff');
        const base='start;\nmid1;\nmid2;\nmid3;\nend;',next=base.replace('start','START');
        const g=declareNoteContext(sha(base),'same-note','Explanation'),local=declareNoteAnchorContext(g,base,base.length),n=nativeNoteMarkup('same-note','Explanation',g,local);
        const m=declareMediaContext(sha(base),d.id,'svg',d.markup),l=require('../lib/mediaContextEvidence').declareMediaAnchorContext(m,base,base.length);
        const material=n+capturedMediaMarkup(d.markup,m,l)+nativeNoteMarkup('manual','No declaration');
        const L=wrap(base,base+material),R=wrap(next,next+material),p=createFidelityReviewPair(base,L,next,R);
        assert.ok(p.verifiedCorrespondence);assert.equal(p.totalCaptureReviewStops,2);assert.equal(p.omittedCaptureReviewStops,0);
        assert.equal(p.reviewStops.filter(s=>s.kind==='rich').length,0);assert.equal(p.totalStops,1);
        for(const stop of p.captureReviewStops){
            assert.equal(stop.advisory,'capture');assert.match(stop.navigation.label,/capture review \(advisory\)/);
            const a=p.left.records.find(r=>r.ordinal===stop.left),b=p.right.records.find(r=>r.ordinal===stop.right);
            assert.equal(a.rawHash,b.rawHash);assert.equal(b.captureEvidence.sourceText,'differs-from-declaration');
            assert.equal(b.captureEvidence.local.neighborhood,'matches-declaration');assert.equal(b.captureEvidence.identityPayload,'matches-declaration');
        }
        assert.equal(createFidelityReviewPair(next,R,next,R).totalCaptureReviewStops,0,'same risk does not become a fresh advisory');
        const left=standaloneLayout(L),right=standaloneLayout(R);
        assert.equal(createFidelityReviewPair(left.source,L,right.source,R,{left,right}).totalCaptureReviewStops,0,'standalone derived source cannot prove new independent capture risk');
    });
    test('capture advisory cap is independent from actual changes and truthfully accounts omitted exact pairs',()=>{
        const {createFidelityReviewPair}=require('../lib/fidelityReviewTree'),{declareNoteContext}=require('../lib/noteContextEvidence');
        const base='start;\nmid1;\nmid2;\nmid3;\nend;',next=base.replace('start','START');
        const many=Array.from({length:1002},(_,i)=>{const id='capture-'+i,t='n';return nativeNoteMarkup(id,t,declareNoteContext(sha(base),id,t));}).join('');
        const p=createFidelityReviewPair(base,wrap(base,base+many),next,wrap(next,next+many));
        assert.ok(p.verifiedCorrespondence);assert.equal(p.totalCaptureReviewStops,1002);assert.equal(p.captureReviewStops.length,1000);assert.equal(p.omittedCaptureReviewStops,2);
        assert.equal(p.totalStops,1);assert.equal(p.reviewStops[0].kind,'source');assert.equal(p.omittedStops,0);
        assert.equal(new Set(p.captureReviewStops.map(x=>x.right)).size,1000);
    });
    test('complete diff/merge media capture observations bind records, retain exact source projection and count only SVG/styled annotations',()=>{
        const f=stamp(d,'svg')+stamp(p,'styled-text')+'<svg id="legacy" width="1" height="1"></svg>'+nativeNoteMarkup('note','manual');
        const l=input(s,s+f),r=input('changed;','changed;'+f),a=buildDiffAnnotationAudit({left:l,right:r});
        assert.equal(a.summary.rows,4);assert.equal(a.mediaContextSummary.left.bothMatch,2);assert.equal(a.mediaContextSummary.right.sourceDrift,2);assert.equal(a.mediaContextSummary.right.noDeclaration,1);
        assert.equal(a.noteContextSummary.right.notes,1);assert.equal(a.noteContextSummary.right.sourceDrift,0);
        const z=a.allRecords.find(x=>x.evidence.right.id===p.id).evidence;assert.equal(z.right.styledExplanation.text,'Why A < B 🦉\nInvariant');assert.equal(z.right.mediaContext.sourceText,'differs-from-declaration');assert.equal(z.flags.payloadChanged,false);
        const m=reviewCombined(r.html,r.html,r.html,{baseSource:r.source,leftSource:r.source,rightSource:r.source,baseSourceHash:r.sourceSha256,leftSourceHash:r.sourceSha256,rightSourceHash:r.sourceSha256},undefined,{includeAllOutputAnnotations:true});
        assert.equal(m.status,'verified-combined-preview',m.reason);assert.equal(m.companionHtml,r.html);
        const audit=buildAnnotationReviewAudit(m);assert.deepEqual(audit.mediaContextSummary,a.mediaContextSummary.right);
        assert.equal(m.outputAnnotationProvenance.mediaContextReview.rows.length,2);
        const u=runPage(renderReviewHtml(m)),filter=u.all().find(x=>x['aria-label']==='Filter Selected output captured SVG/styled context');
        assert.ok(filter);filter.value='source';filter.change();assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.startsWith('2 of 2 displayed match filter')));
        assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.includes('media identity/payload matches declaration')));
    });
    test('bounded media queue retains rare edited canonical card despite whole-source drift volume and literal preview',()=>{
        const many=Array.from({length:205},(_,i)=>{const q=prepareStaticSvg(diagramPayload('v'+i),'v'+i);return stamp(q,'svg','before;');}).join('');
        const actual=prepareStyledText({kind:'styled-text',text:'Changed',id:p.id},p.id),edited=capturedMediaMarkup(actual.markup,declaration(p,'styled-text'));
        const inv=inspect(s,s+many+edited+d.markup),q=buildMediaContextQueue(inv.inventory);
        assert.equal(q.summary.svgAnnotations,207);assert.equal(q.summary.needsInspection,206);assert.equal(q.summary.sourceDrift,205);assert.equal(q.summary.identityPayloadDrift,1);
        assert.equal(q.summary.noDeclaration,1);assert.equal(q.rows.length,120);assert.equal(q.omitted,86);
        assert.ok(q.rows.some(x=>x.id===p.id&&x.mediaPreview==='Changed'));assert.equal(q.summary.canonicalUnverified,0);
    });
    test('static mixed preview carries exact media suffix with canonical tree unchanged and rejects remote-like attr or wrong syntax',()=>{
        const target={kind:'index',space:'source',index:'1.2',affinity:'after-rich'},item={target,payload:diagramPayload('diagram'),mediaContext:declaration(d,'svg')};
        const r=previewStaticRichBatch(s,s,[item]);assert.ok(r.editorHtml.includes(stamp(d,'svg')));assert.deepEqual(r.plans[0].tree,d.tree);
        assert.equal(createEditorBoundaryIndex(r.editorHtml).raw,s);
        assert.throws(()=>previewStaticRichBatch(s,s,[{...item,mediaContext:'bad'}]));
    });
};
