'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {prepareInlinePng}=require('../lib/sipInlinePng'),{prepareStagedWav}=require('../lib/sipInlineWav'),{png}=require('./review-png-thumbnail-tests'),{wav,payload}=require('./sip-inline-wav-tests');
const {declareMediaContext,capturedMediaMarkup,declareMediaAnchorContext}=require('../lib/mediaContextEvidence');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{renderSingleExplanationContextHtml}=require('../lib/singleNoteContextPage'),{runPage,unpack}=require('./semantic-review-page-tests');
const {buildSingleExplanationContextAudit,explanationContextAuditView,buildSingleNoteContextAudit}=require('../lib/singleNoteContextAudit');
const hash=v=>createHash('sha256').update(v).digest('hex'),source='alpha;\nbeta;';
const pair=(fragment)=>{const html='<html><body><div id="editor" data-source-file="x.js">\n'+fragment+'\n</div></body></html>';return {source,html,sourceSha256:hash(source),htmlSha256:hash(html)};};
function typed(){
 const bytes=png(),p=prepareInlinePng({kind:'media',presentation:'image',id:'pic',alt:'Picture <literal>'.replace(/[<>]/g,''),asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:hash(bytes)}},'pic');
 const w=prepareStagedWav(payload(wav({sampleRate:16000,frames:480000}),'sound','long PCM'),'sound');
 const stamp=(q,k,id,src=source)=>{const d=declareMediaContext(hash(src),id,k,q.markup);return capturedMediaMarkup(q.markup,d,src===source?declareMediaAnchorContext(d,src,source.length):undefined);};
 return source+nativeNoteMarkup('n','note')+stamp(p,'png','pic','older;')+stamp(w,'wav','sound').replace('aria-label="long PCM"','aria-label="changed PCM"')+
 '<img id="legacy" src="data:image/png;base64,AAAA"><audio id="legacySound" controls=""></audio><svg id="legacySvg"></svg><video id="excluded"></video>';
}
module.exports=test=>{
 test('combined inspector v2 includes all note/SVG/image/audio kinds and exact advisory evidence without media bytes',()=>{
   const a=buildSingleExplanationContextAudit(pair(typed())),v=explanationContextAuditView(a);
   assert.equal(a.format,'spectral-single-captured-explanations-audit-v2');assert.equal(v.format,'spectral-single-captured-explanations-view-v2');
   assert.equal(a.binding.recordCount,6);assert.equal(a.diagnostics.annotationRecords,7);assert.equal(a.diagnostics.excludedAnnotationRecords,1);
   assert.equal(v.mediaQueue.summary.mediaAnnotations,5);assert.equal(v.mediaQueue.summary.svgAnnotations,1);assert.equal(v.mediaQueue.summary.imageAnnotations,2);assert.equal(v.mediaQueue.summary.audioAnnotations,2);
   assert.equal(v.mediaQueue.summary.noDeclaration,3);assert.equal(v.mediaQueue.summary.sourceDrift,1);assert.equal(v.mediaQueue.summary.identityPayloadDrift,1);
   assert.deepEqual(v.mediaQueue.rows.map(r=>r.kind).sort(),['audio','img']);
   assert.ok(!JSON.stringify(a).includes('data:audio/wav')&&!JSON.stringify(a).includes('data:image/png'));
   assert.deepEqual(a.allRecords.filter(x=>x.evidence.kind==='note').map(x=>x.evidence),buildSingleNoteContextAudit(pair(typed())).allRecords.map(x=>x.evidence));
   const page=renderSingleExplanationContextHtml(a),u=runPage(page);assert.ok(u.find('summary','Current captured media context · 2 flagged'));
   assert.equal(u.all().filter(x=>['img','audio','svg'].includes(x.tagName)).length,0);assert.ok(!unpack(page).raw.includes('<'));
 });
 test('combined inspector v2 accepts old v1 report for exact view and rejects modified current kind/count/digest',()=>{
   const {buildSingleExplanationContextAuditV1}=require('../lib/singleNoteContextAudit'),a=buildSingleExplanationContextAudit(pair(typed())),old=buildSingleExplanationContextAuditV1(pair(typed()));
   assert.equal(old.format,'spectral-single-captured-explanations-audit-v1');assert.equal(old.binding.recordCount,2);assert.equal(explanationContextAuditView(old).format,'spectral-single-captured-explanations-view-v1');
   for(const change of [x=>x.summary.mediaContextSummary.audioAnnotations++,x=>x.allRecords.find(r=>r.evidence.kind==='img').evidence.kind='audio',x=>x.diagnostics.excludedAnnotationRecords=0]){
      const b=JSON.parse(JSON.stringify(a));change(b);assert.throws(()=>explanationContextAuditView(b));
   }
 });
};
module.exports.typedFixture={source,typed,pair};
