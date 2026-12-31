'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {png}=require('./review-png-thumbnail-tests'),{wav,payload}=require('./sip-inline-wav-tests');
const {prepareInlinePng}=require('../lib/sipInlinePng'),{prepareInlineWav,prepareStagedWav}=require('../lib/sipInlineWav');
const {declareMediaContext,declareMediaAnchorContext,capturedMediaMarkup,stripMediaContextSuffix}=require('../lib/mediaContextEvidence');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const hash=s=>createHash('sha256').update(s).digest('hex'),source='alpha;\nbeta;\ngamma;',at=9;
const pngBytes=png(),pngPayload={kind:'media',presentation:'image',id:'image',alt:'Literal &quot; " 🦉',asset:{kind:'inline',mime:'image/png',base64:pngBytes.toString('base64'),sha256:hash(pngBytes)}};
const image=prepareInlinePng(pngPayload,'image'),audio=prepareInlineWav(payload(wav(),'audio'),'audio'),large=prepareStagedWav(payload(wav({sampleRate:16000,frames:480000}),'large'),'large');
const wrap=(src,fragment)=>inspectEditorHtml('<html><body><div id="editor" data-source-file="x.js">\n'+fragment+'\n</div></body></html>',{sourceText:src,sourceByteHash:hash(src)});
module.exports=test=>{
 test('typed PNG and WAV context captures exact canonical payload and local source; editing payload/source independently exposes drift',()=>{
    for(const [p,kind,id] of [[image,'png','image'],[audio,'wav','audio'],[large,'wav','large']]){
      const d=declareMediaContext(hash(source),id,kind,p.markup),local=declareMediaAnchorContext(d,source,at),stamped=capturedMediaMarkup(p.markup,d,local);
      assert.equal(stripMediaContextSuffix(stamped).markup,p.markup);
      const fragment=source.slice(0,at)+stamped+source.slice(at),inv=wrap(source,fragment),a=inv.inventory.find(r=>r.id===id);
      assert.equal(a.mediaContext.kind,kind);assert.equal(a.mediaContext.canonicalPayloadVerified,true);assert.equal(a.mediaContext.identityAndPayload,'matches-declaration');
      assert.equal(a.mediaContext.sourceText,'matches-declaration');assert.equal(a.mediaContext.localAnchor.sourceNeighborhood,'matches-declaration');
      assert.equal(createEditorBoundaryIndex(fragment).raw,source);
      const changed=source.replace('beta','zeta'),edited=wrap(changed,changed.slice(0,at)+stamped+changed.slice(at)).inventory.find(x=>x.id===id);
      assert.equal(edited.mediaContext.sourceText,'differs-from-declaration');assert.equal(edited.mediaContext.identityAndPayload,'matches-declaration');
      assert.equal(edited.mediaContext.localAnchor.sourceNeighborhood,'differs-from-declaration');
      const tampered=stamped.replace('id="'+id+'"','id="different"'),b=wrap(source,source.slice(0,at)+tampered+source.slice(at)).inventory.find(r=>r.id==='different');
      assert.equal(b.mediaContext.identityAndPayload,'differs-from-declaration');
      assert.equal(wrap(source,source+p.markup).inventory.find(r=>r.id===id).mediaContext,undefined);
      if(kind==='png')assert.equal(require('../lib/reviewPngThumbnail').previewPngThumbnail(fragment,a).state,'raster');
    }
 });
 test('visual review PNG and WAV capture evidence is bounded literal metadata, no raw payload or authority',()=>{
    const {createFidelityReviewTree}=require('../lib/fidelityReviewTree'),s='x;';
    const h=(t,f)=>'<html><body><div id="editor">'+f+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:t})+'</script></body></html>';
    const im=capturedMediaMarkup(image.markup,declareMediaContext(hash(s),'image','png',image.markup)),au=capturedMediaMarkup(audio.markup,declareMediaContext(hash(s),'audio','wav',audio.markup));
    const original=createFidelityReviewTree(s,h(s,s+im+au));assert.ok(original.verified);
    const captures=original.records.map(r=>r.captureEvidence);assert.deepEqual(captures.map(c=>c.kind),['img','audio']);
    for(const c of captures){assert.equal(c.canonicalPayload,'verified');assert.equal(c.sourceText,'matches-declaration');assert.equal(c.identityPayload,'matches-declaration');}
    assert.doesNotMatch(JSON.stringify(captures),/base64|SHA|data:image|data:audio/);
    const next='y;',changed=createFidelityReviewTree(next,h(next,next+im+au));assert.ok(changed.verified);
    for(const r of changed.records){assert.equal(r.captureEvidence.sourceText,'differs-from-declaration');assert.equal(r.captureEvidence.identityPayload,'matches-declaration');}
 });
 test('separate raster/audio review queue accounts every flag and rare payload drift; complete diff and disjoint merge retain exact captures',()=>{
    const {buildRasterAudioContextQueue}=require('../lib/noteContextReview'),{buildDiffAnnotationAudit}=require('../lib/diffAnnotationReviewAudit'),
      {reviewCombined}=require('../lib/semanticCombinedReview'),{buildAnnotationReviewAudit}=require('../lib/annotationReviewAudit');
    const stamp=(p,id,kind,src)=>capturedMediaMarkup(p.markup,declareMediaContext(hash(src),id,kind,p.markup));
    const small=Array.from({length:130},(_,i)=>{const id='aud'+i,p=prepareInlineWav(payload(wav(),id),id);return stamp(p,id,'wav','older;');}).join('');
    const corrupt=stamp(image,'image','png',source).replace('alt="Literal','alt="Edited');
    const q=buildRasterAudioContextQueue(wrap(source,source+small+corrupt).inventory);
    assert.equal(q.summary.mediaAnnotations,131);assert.equal(q.summary.audioAnnotations,130);assert.equal(q.summary.sourceDrift,130);
    assert.equal(q.summary.identityPayloadDrift,1);assert.equal(q.rows.length,120);assert.equal(q.omitted,11);assert.ok(q.rows.some(r=>r.id==='image'));
    const base='a;b;c;',left=base.slice(0,2)+stamp(image,'image','png',base)+base.slice(2),right=base+stamp(audio,'audio','wav',base);
    const html=(s,f)=>'<html><body><div id="editor" data-source-file="x.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
    const pair=(s,f)=>{const h=html(s,f);return {source:s,html:h,sourceSha256:hash(s),htmlSha256:hash(h)};};
    const l=pair(base,left),newSource='a;b;z;',r=pair(newSource,left.replace('b;c;','b;z;')),diff=buildDiffAnnotationAudit({left:l,right:r});
    assert.equal(diff.mediaContextSummary.right.svgAnnotations,0);assert.equal(diff.allMediaContextSummary.left.bothMatch,1);assert.equal(diff.allMediaContextSummary.right.sourceDrift,1);
    const originalImage=stamp(image,'image','png',base),originalAudio=stamp(audio,'audio','wav',base);
    const original=base+originalImage+originalAudio,editedImage=originalImage.replace('alt="Literal','alt="Edited'),editedAudio=originalAudio.replace('aria-label="Audio','aria-label="Edited audio');
    const mergedLeft=base+editedImage+originalAudio,mergedRight=base+originalImage+editedAudio;
    const combined=reviewCombined(html(base,original),html(base,mergedLeft),html(base,mergedRight),{baseSource:base,leftSource:base,rightSource:base,baseSourceHash:hash(base),leftSourceHash:hash(base),rightSourceHash:hash(base)},undefined,{includeAllOutputAnnotations:true});
    assert.equal(combined.status,'verified-combined-preview',combined.reason);assert.equal(combined.sourceCandidate,base);
    assert.ok(combined.companionHtml.includes(editedImage+editedAudio));
    const audit=buildAnnotationReviewAudit(combined),queue=combined.outputAnnotationProvenance.rasterAudioContextReview;
    assert.equal(audit.allMediaContextSummary.identityPayloadDrift,2);assert.equal(queue.summary.identityPayloadDrift,2);
    assert.equal(audit.mediaContextSummary.svgAnnotations,0);
    assert.ok(audit.allRecords.every(x=>x.evidence.mediaContext.canonicalPayloadVerified===true));
    assert.ok(!JSON.stringify(audit).includes('data:audio/wav'));
 });
 test('typed media source capture refuses mismatched native kind, noncanonical attributes, damaged data and alternate escaping',()=>{
    for(const [p,kind,id] of [[image,'png','image'],[audio,'wav','audio'],[large,'wav','large']]){
      assert.throws(()=>declareMediaContext(hash(source),id,kind==='png'?'wav':'png',p.markup));
      for(const bad of [p.markup.replace(' contenteditable',' onerror="x" contenteditable'),p.markup.replace('base64,','base64,!'),p.markup.replace('id="'+id+'"','id="wrong"'),p.markup.replace(' contenteditable="false"',' contenteditable="true"')])
        assert.throws(()=>declareMediaContext(hash(source),id,kind,bad));
      const d=declareMediaContext(hash(source),id,kind,p.markup),stamped=capturedMediaMarkup(p.markup,d);
      const corrupted=stamped.replace('base64,','base64,!'),r=wrap(source,source+corrupted).inventory.find(a=>a.id===id);
      assert.equal(r.mediaContext.identityAndPayload,'differs-from-declaration');assert.equal(r.mediaContext.canonicalPayloadVerified,false);
      const malformed=stamped.replace('sip-media-context-v1:'+kind,'sip-media-context-v1:bad'),m=wrap(source,source+malformed).inventory.find(x=>x.id===id);
      assert.equal(m.mediaContext.declared,false);
    }
 });
};
